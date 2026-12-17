"""Durable companion interactions independent of the timed match workflow."""
import asyncio, hashlib
from datetime import timedelta
from temporalio.common import WorkflowIDReusePolicy
from temporalio.exceptions import WorkflowAlreadyStartedError
from assist import fallback
from coach import CoachQuestion,ReadTheRun
from engine import WEB,QUEUE,RPC,note
import football, storage

async def once(engine,key,workflow,arg):
    h=engine.client.get_workflow_handle(key)
    try:
        await engine.client.start_workflow(workflow,arg,id=key,task_queue=QUEUE,
            id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE,rpc_timeout=RPC)
    except WorkflowAlreadyStartedError: pass
    return h

async def ask(engine,text):
    topic=fallback(text)
    key='question-'+hashlib.sha256(('v2-'+text.lower()).encode()).hexdigest()[:24]
    default={'topic':topic,'source':'guide','attempt':0}
    if not engine.pid:return default
    try:
        async with asyncio.timeout(5.3):
            handle=await once(engine,key,CoachQuestion.run,dict(text=text,fallback=topic))
            reply=await handle.result()
            return {**reply,'url':WEB+key}
    except Exception: return default

async def lesson(engine,s,pick):
    async with engine.review_lock:
        if not s.get('lesson') or s['lesson'].get('expired'):
            key='run-'+s['id'][8:]+'-'+str(s.get('round',0))
            handle=await once(engine,key,ReadTheRun.run,dict(next=engine.late[4]['to'],previous=s['result']['fanRight']))
            desc=await handle.describe(rpc_timeout=RPC)
            s['lesson']=dict(id=key,url=WEB+key+'/'+desc.run_id+'/history')
            note(s,'Follow-up started','Waiting for your read at 85:53')
        info=s['lesson']
        handle=engine.client.get_workflow_handle(info['id'])
        if pick and not info.get('result'):
            try:
                await handle.signal(ReadTheRun.choose,pick,rpc_timeout=RPC)
            except Exception:
                # Client may have missed an ACK for a completed lesson.
                pass
            result=await asyncio.wait_for(handle.result(),5)
            if result.get('expired'):
                info['expired']=True
                s['round']=s.get('round',0)+1
                storage.put(s)
                raise TimeoutError('Refresh follow-up')
            info['result']=result
            note(s,'Follow-up saved',result['pick'])
        return {**info,'frames':engine.late if info.get('result') else engine.late[:4]}
