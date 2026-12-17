"""Exercise the real SDK in-process against a synthetic, protocol-level event history.
The live worker death test lives separately in app.verify.
"""
import unittest
from temporalio.client import WorkflowHistory
from temporalio.worker import Replayer
from temporalio.converter import DataConverter
from temporalio.api.enums.v1 import EventType
from temporalio.api.history.v1 import HistoryEvent
from coach import MatchCoach
import football

async def trace():
    events=[]
    run='fccc9f79-f0ae-42ae-b295-25ba5ebcaad5'
    queue={'name':'offball-euro-final-v1','kind':1}
    async def encode(obj):
        return {'payloads':await DataConverter.default.encode([obj])}
    def add(kind,**attrs):
        i=len(events)+1
        attr=kind+'_event_attributes'
        v=HistoryEvent(event_id=i,event_time={'seconds':1790000000+i//5},
            event_type=getattr(EventType,'EVENT_TYPE_'+kind.upper()),**{attr:attrs})
        events.append(v)
        return i
    def task():
        sch=add('workflow_task_scheduled',task_queue=queue,start_to_close_timeout={'seconds':5},attempt=1)
        started=add('workflow_task_started',scheduled_event_id=sch,identity='offball')
        return add('workflow_task_completed',scheduled_event_id=sch,started_event_id=started,identity='offball')
    add('workflow_execution_started',workflow_type={'name':'MatchCoach'},task_queue=queue,
        input=await encode({'pick':'Ruiz','coach':'Olmo','baseline':{'Ruiz':6,'Olmo':2,'Morata':2}}),
        original_execution_run_id=run,first_execution_run_id=run,workflow_task_timeout={'seconds':5},attempt=1)
    started=task()
    timer=add('timer_started',timer_id='1',start_to_fire_timeout={'seconds':25},workflow_task_completed_event_id=started)
    _,chunks,_=football.load()
    for i in [2,1,2,0]+list(range(3,15)):
        add('workflow_execution_signaled',signal_name='minute',input=await encode({'index':i,'events':chunks[i]}))
    done=task()
    add('timer_canceled',timer_id='1',started_event_id=timer,workflow_task_completed_event_id=done)
    scheduled=add('activity_task_scheduled',activity_id='1',activity_type={'name':'record_debrief'},task_queue=queue,
                  start_to_close_timeout={'seconds':5},workflow_task_completed_event_id=done)
    started=add('activity_task_started',scheduled_event_id=scheduled,attempt=1)
    add('activity_task_completed',scheduled_event_id=scheduled,started_event_id=started,result=await encode(1))
    finished=task()
    add('workflow_execution_completed',workflow_task_completed_event_id=finished)
    return WorkflowHistory('offball-test',events)

class Replay(unittest.IsolatedAsyncioTestCase):
    async def test_sdk_replay(self):
        history=await trace()
        result=await Replayer(workflows=[MatchCoach]).replay_workflow(history)
        self.assertIsNone(result.replay_failure)
