"""A local match driver, independent of the worker. Only Temporal scores a call."""
import asyncio, os, time, sys, traceback, uuid
from datetime import timedelta
from contextlib import suppress
from temporalio.client import Client, WorkflowExecutionStatus
from temporalio.common import WorkflowIDReusePolicy
from temporalio.exceptions import WorkflowAlreadyStartedError
from temporalio.api.enums.v1 import EventType
from coach import MatchCoach
import football, model, storage

ADDRESS='127.0.0.1:7326'
WEB='http://127.0.0.1:8326/namespaces/default/workflows/'
QUEUE='offball-euro-final-v1'
RPC=timedelta(seconds=3)

def note(s,kind,detail):
    s['logs'].append(dict(kind=kind,detail=detail,at=round(time.time()*1000)))
    s['logs']=s['logs'][-45:]
    storage.put(s)

class Engine:
    def __init__(self):
        storage.init()
        self.sessions=storage.all_sessions()
        self.worker=None
        self.client=None
        self.tasks={}
        self.gate=asyncio.Lock()
        self.review_lock=asyncio.Lock()
        self.stopping=False
        before,self.chunks,self.frames=football.load()
        self.late=football.later_move(self.frames)
        self.baseline=model.apply(model.fresh(),before,set())['counts']
        self.ready=False
        self.paused=False
        self.lens=[sum(map(len,self.chunks[:i])) for i in range(16)]
        self.highlights=[None]+[football.minute_highlight(c,self.frames) for c in self.chunks]
        self.clips=[football.showcase(sum(self.chunks[:i],[]),self.frames) for i in range(16)]

    @property
    def pid(self):
        return self.worker.pid if self.worker and self.worker.returncode is None and self.ready else None

    async def launch(self):
        async with self.gate:
            if self.pid or self.stopping: return
            self.ready=False
            self.worker=await asyncio.create_subprocess_exec(sys.executable,'-u','worker.py',ADDRESS,QUEUE,
                  cwd=storage.ROOT,stdout=asyncio.subprocess.PIPE)
            try:
                if (await asyncio.wait_for(self.worker.stdout.readline(),10)).strip()!=b'READY':
                    raise RuntimeError('Coach worker failed to initialise. Check .state/app.log.')
                self.ready=True
            except BaseException:
                if self.worker.returncode is None:
                    with suppress(ProcessLookupError): self.worker.kill()
                await self.worker.wait()
                raise

    async def kill(self):
        async with self.gate:
            self.ready=False
            p=self.worker
            if p and p.returncode is None:
                with suppress(ProcessLookupError): p.kill()
                await p.wait()

    async def start(self):
        self.client=await Client.connect(ADDRESS,identity='offball-match-feed',connect_timeout=timedelta(seconds=3))
        await self.launch()
        self.guard=asyncio.create_task(self.watch())
        for s in list(self.sessions.values()):
            if s['phase']!='done': self.schedule(s)

    async def watch(self):
        while True:
            await asyncio.sleep(.5)
            if not self.paused and not self.pid:
                try: await self.launch()
                except Exception:
                    traceback.print_exc()
                    await asyncio.sleep(1)

    async def close(self):
        self.stopping=True
        jobs=[*self.tasks.values()]
        if hasattr(self,'guard'): jobs.append(self.guard)
        for job in jobs: job.cancel()
        await asyncio.gather(*jobs,return_exceptions=True)
        await self.kill()

    def create(self,key,pick,chaos,check=False):
        if key in self.sessions:
            s=self.sessions[key]
            if s['pick']!=pick or s['chaos']!=chaos: raise ValueError('Call already locked')
            return s
        if any(v['phase']!='done' for v in self.sessions.values()):
            raise ValueError('A replay is already running. Refresh to rejoin.')
        s=dict(id=key,pick=pick,chaos=chaos,check=check,phase='starting',sent=0,
               logs=[],run='',before=self.pid,after=None,down=0,duplicate=False,proof=None,
               baseline=self.baseline,coach='Olmo',result=None,problem=None)
        self.sessions[key]=s
        note(s,'Call locked',f"Fan · {pick}   /   Coach · Olmo")
        self.schedule(s)
        return s

    def schedule(self,s):
        self.tasks[s['id']]=asyncio.create_task(self.drive(s))

    def revision(self,s):
        if not s: return 'ready-'+str(self.pid)
        return f"{s['id']}-{s['sent']}-{len(s['logs'])}-{s['phase']}-{self.pid}-{int(bool(s['problem']))}"

    def view(self,s=None):
        sent=s['sent'] if s else 0
        score=[0,0]
        for e in self.clips[sent]:
            if e.get('outcome')=='Goal': score[0]+=1
        return dict(build='2',rev=self.revision(s),session=s,pid=self.pid,base=self.baseline,read=self.lens[sent],score=score,
            clips=self.clips[sent] if sent==15 else self.clips[sent][-1:],highlight=self.highlights[sent],url=WEB+s['id']+'/'+s['run']+'/history' if s and s['run'] else WEB,
            total=self.lens[-1],frames=len(self.frames),hasLogo=(football.DATA/'statsbomb.png').is_file())

    async def drive(self,s):
        """Advance only after each Signal ACK. Safe to re-send after any process exit."""
        tick=.12 if s['check'] else .84
        key=s['id']
        while not self.stopping and s['phase']!='done':
            try:
                handle=self.client.get_workflow_handle(key)
                if not s['run']:
                    try:
                        await self.client.start_workflow(MatchCoach.run,
                            {k:s[k] for k in ('pick','baseline','coach')},
                            id=key,task_queue=QUEUE,rpc_timeout=RPC,
                            id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE,
                            task_timeout=timedelta(seconds=5),execution_timeout=timedelta(days=7))
                    except WorkflowAlreadyStartedError: pass
                    desc=await handle.describe(rpc_timeout=RPC)
                    s['run']=desc.run_id
                    note(s,'Temporal started',s['run'][:13])
                if not s['sent']:
                    await handle.query(MatchCoach.progress,rpc_timeout=RPC)
                s['problem']=None
                s['phase']='playing'
                storage.put(s)
                while s['sent']<15:
                    i=s['sent']
                    await asyncio.sleep(tick)
                    if s['chaos'] and i==3 and not s.get('killed'):
                        # Prove the first batches actually reached this process.
                        p=await handle.query(MatchCoach.progress,rpc_timeout=RPC)
                        if p['processed']!=3: raise RuntimeError('Waiting for the first three minutes')
                        self.paused=True
                        s['before']=self.pid
                        await self.kill()
                        s['killed']=True
                        note(s,'Worker stopped',f"PID {s['before']} exited · {p['read']} events processed")
                    if s['chaos'] and i>=9 and not s['after']:
                        self.paused=False
                        await self.launch()
                        s['after']=self.pid
                        note(s,'Worker restarted',f"PID {self.pid} · same workflow")
                    packet=dict(index=i,events=self.chunks[i])
                    offline=self.pid is None and self.paused
                    try:
                        await handle.signal(MatchCoach.minute,packet,rpc_timeout=RPC)
                    except Exception:
                        # A final Signal can commit right before a lost ACK.
                        # Only recover by reading a confirmed completed workflow.
                        if i!=14 or (await handle.describe(rpc_timeout=RPC)).status!=WorkflowExecutionStatus.COMPLETED:
                            raise
                    if offline: s['down']+=1
                    s['sent']=i+1
                    note(s,'Signal accepted',f"{46+i}′ · {len(self.chunks[i])} events"+(' · worker offline' if offline else ''))
                    if s['chaos'] and i==5 and not s['duplicate']:
                        await handle.signal(MatchCoach.minute,packet,rpc_timeout=RPC)
                        s['duplicate']=True
                        note(s,'Duplicate sent','51′ · same event IDs')
                self.paused=False
                s['phase']='checking'
                storage.put(s)
                result=await asyncio.wait_for(handle.result(),timeout=16)
                if storage.read_receipt(key)!=result: raise RuntimeError('Checking durable receipt')
                history=await handle.fetch_history(rpc_timeout=RPC)
                signals=[e for e in history.events if e.event_type==EventType.EVENT_TYPE_WORKFLOW_EXECUTION_SIGNALED]
                if len(signals)<15 or result['read']!=self.lens[-1] or result['processed']!=15:
                    raise RuntimeError('Incomplete history')
                s['proof']=dict(signals=len(signals),events=len(history.events),receipts=1,run=s['run'],
                                signalIDs=[e.event_id for e in signals])
                s['result']=result
                s['phase']='done'
                s['problem']=None
                note(s,'Debrief verified',f"{len(signals)} signals · {result['read']} unique events · 1 debrief")
            except Exception as exc:
                self.paused=False
                s['problem']='Reconnecting to Temporal'
                storage.put(s)
                print('Recovering',key,repr(exc),flush=True)
                await asyncio.sleep(1.2)
        self.tasks.pop(key,None)
