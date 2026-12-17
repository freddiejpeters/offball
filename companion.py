"""Durable companion interactions independent of the timed match workflow."""
import asyncio
import hashlib

from temporalio.client import WorkflowFailureError
from temporalio.common import WorkflowIDReusePolicy
from temporalio.exceptions import WorkflowAlreadyStartedError
from temporalio.service import RPCError, RPCStatusCode

from assist import fallback
from coach import CoachQuestion, ReadTheRun
from engine import WEB, QUEUE, RPC, note
import storage


class LessonInterrupted(RuntimeError):
    pass


async def once(engine, key, workflow, arg):
    handle = engine.client.get_workflow_handle(key)
    try:
        await engine.client.start_workflow(
            workflow, arg, id=key, task_queue=QUEUE,
            id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE, rpc_timeout=RPC,
        )
    except WorkflowAlreadyStartedError:
        pass
    return handle


async def ask(engine, text):
    topic = fallback(text)
    key = 'question-' + hashlib.sha256(('v2-' + text.lower()).encode()).hexdigest()[:24]
    default = {'topic': topic, 'source': 'guide', 'attempt': 0}
    if not engine.pid:
        return default
    try:
        async with asyncio.timeout(5.3):
            handle = await once(engine, key, CoachQuestion.run, dict(text=text, fallback=topic))
            reply = await handle.result()
            return {**reply, 'url': WEB + key}
    except Exception:
        return default


async def choose(handle, pick):
    try:
        await handle.signal(ReadTheRun.choose, pick, rpc_timeout=RPC)
    except (RPCError, TimeoutError):
        # An ACK may have been lost just as the workflow completed. Resolve the same ID.
        pass
    try:
        return await asyncio.wait_for(handle.result(), 5)
    except WorkflowFailureError as exc:
        raise LessonInterrupted('This follow-up has closed. Start a fresh replay.') from exc
    except RPCError as exc:
        if exc.status == RPCStatusCode.NOT_FOUND:
            raise LessonInterrupted('This follow-up is missing from local history.') from exc
        raise


async def lesson(engine, s, pick):
    async with engine.review_lock:
        # A timed-out two-hour wait may be renewed once with the same submitted pick.
        for _ in range(2):
            if not s.get('lesson') or s['lesson'].get('expired'):
                key = 'run-' + s['id'][8:] + '-' + str(s.get('round', 0))
                handle = await once(
                    engine, key, ReadTheRun.run,
                    dict(next=engine.late[4]['to'], previous=s['result']['fanRight']),
                )
                desc = await handle.describe(rpc_timeout=RPC)
                s['lesson'] = dict(id=key, url=WEB + key + '/' + desc.run_id + '/history')
                note(s, 'Follow-up started', 'Waiting for your read at 85:53')
            info = s['lesson']
            if pick and not info.get('result'):
                result = await choose(engine.client.get_workflow_handle(info['id']), pick)
                if result.get('expired'):
                    info['expired'] = True
                    s['round'] = s.get('round', 0) + 1
                    storage.put(s)
                    continue
                info['result'] = result
                note(s, 'Follow-up saved', result['pick'])
            return {**info, 'frames': engine.late if info.get('result') else engine.late[:4]}
    raise LessonInterrupted('The decision window expired. Reopen this follow-up.')
