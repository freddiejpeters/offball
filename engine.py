"""Local match driver. Only the Temporal workflow scores a call."""
import asyncio
import sys
import time
import traceback
from contextlib import suppress
from datetime import timedelta

from temporalio.api.enums.v1 import EventType
from temporalio.client import Client, WorkflowExecutionStatus, WorkflowFailureError
from temporalio.common import WorkflowIDReusePolicy
from temporalio.exceptions import WorkflowAlreadyStartedError
from temporalio.converter import DataConverter
from temporalio.service import RPCError, RPCStatusCode

from coach import MatchCoach
import football
import model
import storage

from ports import TEMPORAL_PORT, UI_URL

ADDRESS = f'127.0.0.1:{TEMPORAL_PORT}'
WEB = UI_URL + '/namespaces/default/workflows/'
QUEUE = 'offball-euro-final-v1'
RPC = timedelta(seconds=3)
ACTIVE = frozenset(('starting', 'playing', 'checking'))
CLOSED = frozenset((
    WorkflowExecutionStatus.TERMINATED,
    WorkflowExecutionStatus.FAILED,
    WorkflowExecutionStatus.CANCELED,
    WorkflowExecutionStatus.TIMED_OUT,
    WorkflowExecutionStatus.CONTINUED_AS_NEW,
))


class ReplayConflict(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


class Interrupted(RuntimeError):
    """A condition that will not improve by sending another signal."""
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def note(s, kind, detail):
    s['logs'].append(dict(kind=kind, detail=detail, at=round(time.time() * 1000)))
    s['logs'] = s['logs'][-45:]
    storage.put(s)


def interrupt(s, reason):
    s.update(phase='interrupted', problem=str(reason), failureCode=reason.code,
             result=None, proof=None)
    note(s, 'Replay interrupted', str(reason))


async def terminal_reason(handle, exc):
    """Confirm closure with the pinned run. A timed-out transport is recoverable."""
    if isinstance(exc, Interrupted):
        return exc
    if isinstance(exc, WorkflowFailureError):
        return Interrupted('workflow_closed', 'The workflow ended before the debrief.')
    try:
        desc = await handle.describe(rpc_timeout=RPC)
    except RPCError as error:
        if error.status == RPCStatusCode.NOT_FOUND:
            return Interrupted('missing_run', 'This replay is missing from local history.')
    except TimeoutError:
        pass
    else:
        if desc.status in CLOSED:
            return Interrupted('workflow_closed', 'The workflow ended before the debrief.')
    return None


async def verify_packets(history, chunks):
    """Check every delivered minute against the recording, including retries.

    Counts alone cannot distinguish an omitted packet from a repeated one.
    Keep this I/O-side audit out of the deterministic workflow.
    """
    signals = []
    covered = set()
    for event in history.events:
        if event.event_type != EventType.EVENT_TYPE_WORKFLOW_EXECUTION_SIGNALED:
            continue
        attrs = event.workflow_execution_signaled_event_attributes
        if attrs.signal_name != "minute":
            raise Interrupted("history_mismatch", "Unexpected signal in this replay.")
        try:
            packet, = await DataConverter.default.decode(attrs.input.payloads)
        except Exception as exc:
            raise Interrupted("history_mismatch", "A minute could not be decoded.") from exc
        offset = packet.get("index") if isinstance(packet, dict) else None
        if (type(offset) is not int or not 0 <= offset < len(chunks)
                or packet.get("events") != chunks[offset]):
            raise Interrupted("history_mismatch", "A minute differs from the recording.")
        signals.append(event.event_id)
        covered.add(offset)
    if len(covered) != len(chunks):
        raise Interrupted("history_mismatch", "One or more match minutes are missing.")
    return signals


class Engine:
    def __init__(self):
        storage.init()
        self.sessions = storage.all_sessions()
        self.worker = self.client = None
        self.tasks = {}
        self.gate = asyncio.Lock()
        self.review_lock = asyncio.Lock()
        self.driver_lock = asyncio.Lock()
        self.stopping = self.ready = self.paused = False
        before, self.chunks, self.frames = football.load()
        self.late = football.later_move(self.frames)
        self.baseline = model.apply(model.fresh(), before, set())['counts']
        self.lens = [sum(map(len, self.chunks[:i])) for i in range(16)]
        self.highlights = [None] + [football.minute_highlight(c, self.frames) for c in self.chunks]
        self.clips = [football.showcase(sum(self.chunks[:i], []), self.frames) for i in range(16)]

    @property
    def pid(self):
        if self.worker and self.worker.returncode is None and self.ready:
            return self.worker.pid
        return None

    async def launch(self):
        async with self.gate:
            if self.pid or self.stopping:
                return
            self.ready = False
            self.worker = await asyncio.create_subprocess_exec(
                sys.executable, '-u', 'worker.py', ADDRESS, QUEUE, cwd=storage.ROOT,
                stdout=asyncio.subprocess.PIPE,
            )
            try:
                result = await asyncio.wait_for(self.worker.stdout.readline(), 10)
                if result.strip() != b'READY':
                    raise RuntimeError('Coach worker failed to initialise. Check .state/app.log.')
                self.ready = True
            except BaseException:
                await self._stop_worker()
                raise

    async def _stop_worker(self):
        self.ready = False
        worker = self.worker
        if worker and worker.returncode is None:
            with suppress(ProcessLookupError):
                worker.kill()
            await asyncio.wait_for(worker.wait(), 2)

    async def kill(self):
        async with self.gate:
            await self._stop_worker()

    async def start(self, *, resume=True):
        self.client = await Client.connect(
            ADDRESS, identity='offball-match-feed', connect_timeout=RPC
        )
        await self.launch()
        self.guard = asyncio.create_task(self.watch())
        if resume:
            self.resume()

    def resume(self):
        # The startup probe must finish before resuming any earlier crash tests.
        for s in list(self.sessions.values()):
            if s['phase'] in ACTIVE and s['id'] not in self.tasks:
                self.schedule(s)

    async def watch(self):
        while True:
            await asyncio.sleep(.5)
            if not self.paused and not self.pid:
                try:
                    await self.launch()
                except Exception:
                    traceback.print_exc()
                    await asyncio.sleep(1)

    async def close(self):
        self.stopping = True
        jobs = [*self.tasks.values()]
        if hasattr(self, 'guard'):
            jobs.append(self.guard)
        for job in jobs:
            job.cancel()
        if jobs:
            await asyncio.wait(jobs, timeout=1)
        # Kill only the child created by this driver. Do not wait indefinitely on shutdown.
        with suppress(TimeoutError):
            await self._stop_worker()

    def create(self, key, pick, chaos, check=False):
        if key in self.sessions:
            s = self.sessions[key]
            if s['pick'] != pick or s['chaos'] != chaos:
                raise ReplayConflict('pick_locked', 'This replay already has a locked choice.')
            return s
        if not check and any(v['phase'] in ACTIVE for v in self.sessions.values()):
            raise ReplayConflict('busy', 'A replay is already running. Refresh to rejoin.')
        s = dict(id=key, pick=pick, chaos=chaos, check=check, phase='starting', sent=0,
                 logs=[], run='', before=self.pid, after=None, down=0, duplicate=False,
                 proof=None, baseline=self.baseline, coach='Olmo', result=None, problem=None)
        note(s, 'Call locked', f"Fan · {pick}   /   Coach · Olmo")
        self.sessions[key] = s
        self.schedule(s)
        return s

    def schedule(self, s):
        self.tasks[s['id']] = asyncio.create_task(self.drive(s))

    def revision(self, s):
        if not s:
            return 'ready-' + str(self.pid)
        return f"{s['id']}-{s['sent']}-{len(s['logs'])}-{s['phase']}-{self.pid}-{int(bool(s['problem']))}"

    def view(self, s=None):
        sent = s['sent'] if s else 0
        score = [sum(e.get('outcome') == 'Goal' for e in self.clips[sent]), 0]
        return dict(
            build='2', rev=self.revision(s), session=s, pid=self.pid, base=self.baseline,
            read=self.lens[sent], score=score,
            clips=self.clips[sent] if sent == 15 else self.clips[sent][-1:],
            highlight=self.highlights[sent],
            url=WEB+s['id']+'/'+s['run']+'/history' if s and s['run'] else WEB,
            total=self.lens[-1], frames=len(self.frames),
            hasLogo=(storage.ROOT / 'web' / 'statsbomb.png').is_file()
                or (football.DATA / 'statsbomb.png').is_file(),
        )

    async def _open(self, s):
        key = s['id']
        if not s['run']:
            try:
                await self.client.start_workflow(
                    MatchCoach.run, {k: s[k] for k in ('pick', 'baseline', 'coach')},
                    id=key, task_queue=QUEUE, rpc_timeout=RPC,
                    id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE,
                    task_timeout=timedelta(seconds=5), execution_timeout=timedelta(days=7),
                )
            except WorkflowAlreadyStartedError:
                pass
            desc = await self.client.get_workflow_handle(key).describe(rpc_timeout=RPC)
            s['run'] = desc.run_id
            note(s, 'Temporal started', s['run'][:13])
        # Never substitute a different run with a recycled workflow ID.
        return self.client.get_workflow_handle(key, run_id=s['run'])

    async def _feed(self, s, handle):
        tick = .12 if s['check'] else .84
        if not s['sent']:
            await handle.query(MatchCoach.progress, rpc_timeout=RPC)
        s.update(problem=None, phase='playing')
        storage.put(s)
        while s['sent'] < 15:
            i = s['sent']
            await asyncio.sleep(tick)
            if s['chaos'] and i == 3 and not s.get('killed'):
                p = await handle.query(MatchCoach.progress, rpc_timeout=RPC)
                if p['processed'] != 3:
                    raise RuntimeError('Waiting for the first three minutes')
                self.paused = True
                s['before'] = self.pid
                await self.kill()
                s['killed'] = True
                note(s, 'Worker stopped', f"PID {s['before']} exited · {p['read']} events processed")
            if s['chaos'] and i >= 9 and not s['after']:
                self.paused = False
                await self.launch()
                s['after'] = self.pid
                note(s, 'Worker restarted', f"PID {self.pid} · same workflow")
            packet = dict(index=i, events=self.chunks[i])
            offline = self.pid is None and self.paused
            try:
                await handle.signal(MatchCoach.minute, packet, rpc_timeout=RPC)
            except Exception:
                # A final Signal can commit right before a lost acknowledgement.
                if i != 14 or (await handle.describe(rpc_timeout=RPC)).status != WorkflowExecutionStatus.COMPLETED:
                    raise
            if offline:
                s['down'] += 1
            s['sent'] = i + 1
            note(s, 'Signal accepted', f"{46+i}′ · {len(self.chunks[i])} events" + (' · worker offline' if offline else ''))
            if s['chaos'] and i == 5 and not s['duplicate']:
                await handle.signal(MatchCoach.minute, packet, rpc_timeout=RPC)
                s['duplicate'] = True
                note(s, 'Duplicate sent', '51′ · same event IDs')

    async def _finish(self, s, handle):
        self.paused = False
        s['phase'] = 'checking'
        storage.put(s)
        result = await asyncio.wait_for(handle.result(follow_runs=False), timeout=16)
        if not isinstance(result, dict) or storage.read_receipt(s['id']) != result:
            raise Interrupted('receipt_mismatch', 'The saved debrief could not be verified.')
        history = await handle.fetch_history(rpc_timeout=RPC)
        signals = await verify_packets(history, self.chunks)
        if (len(signals) < 15 or result.get('read') != self.lens[-1]
                or result.get('processed') != 15 or result.get('pick') != s['pick']
                or result.get('coach') != s['coach']):
            raise Interrupted('history_mismatch', 'The replay and match history disagree.')
        proof = dict(signals=len(signals), events=len(history.events), receipts=1,
                     run=s['run'], signalIDs=signals, verifiedMinutes=len(self.chunks))
        s.update(proof=proof, result=result, phase='done', problem=None)
        note(s, 'Debrief verified', f"{len(signals)} signals · {result['read']} unique events · 1 debrief")

    async def drive(self, s):
        """Advance only after each signal acknowledgement. Never score an incomplete run."""
        try:
            async with self.driver_lock:
                while not self.stopping and s['phase'] in ACTIVE:
                    handle = None
                    try:
                        handle = await self._open(s)
                        if s['sent'] < 15:
                            await self._feed(s, handle)
                        await self._finish(s, handle)
                    except Exception as exc:
                        self.paused = False
                        reason = await terminal_reason(handle, exc) if handle else None
                        if reason:
                            interrupt(s, reason)
                            break
                        s['problem'] = 'Reconnecting to Temporal'
                        storage.put(s)
                        print('Recovering', s['id'], repr(exc), flush=True)
                        await asyncio.sleep(1.2)
        finally:
            self.tasks.pop(s['id'], None)
