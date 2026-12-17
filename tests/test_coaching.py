import asyncio, json, unittest, tempfile
from unittest.mock import patch, AsyncMock
from pathlib import Path
from types import SimpleNamespace
from temporalio.worker.workflow_sandbox import SandboxedWorkflowRunner
from temporalio import workflow
from coach import ReadTheRun, CoachQuestion
from temporalio.exceptions import ActivityError
from assist import fallback, validated
import companion, football, model, app, storage

class CoachingTests(unittest.IsolatedAsyncioTestCase):
    async def test_sandbox(self):
        for cls in [ReadTheRun, CoachQuestion]:
            SandboxedWorkflowRunner().prepare_workflow(workflow._Definition.must_from_class(cls))
    async def test_no_invented_detail(self):
        self.assertEqual(fallback('Was he tired?'),'injury')
        self.assertEqual(validated('{"topic":"result"}','Was he tired?'),('injury','rule'))
        self.assertEqual(validated('{"topic":"press"}','How could England respond?'),('press','local'))
        for value in ['{}','{"topic":"Brazil"}','bad','null','{"topic":null}']:
            with self.assertRaises(ValueError):validated(value,'Example')
    async def test_offline_no_call(self):
        with patch('companion.once',new_callable=AsyncMock) as m:
            r=await companion.ask(SimpleNamespace(pid=None),'Why watch Ruiz?')
            self.assertEqual(r['topic'],'ruiz')
            m.assert_not_awaited()
    async def test_offline_timeout(self):
        with patch('companion.once',side_effect=TimeoutError):
            r=await companion.ask(SimpleNamespace(pid=1),'How can England press?')
            self.assertEqual((r['topic'],r['source']),('press','guide'))
    async def test_first_answer_wins(self):
        w=ReadTheRun()
        w.choose('bogus')
        self.assertIsNone(w.pick)
        w.choose('Ruiz')
        w.choose('Oyarzabal')
        with patch('coach.workflow.wait_condition',new_callable=AsyncMock):
            r=await w.run({'next':'Oyarzabal','previous':True})
            self.assertEqual(r,{'correct':False,'answer':'Oyarzabal','pick':'Ruiz','previous':True})
    async def test_no_lesson_future_reveal(self):
        f=football.later_move(football.load()[2])
        self.assertEqual([x['t'] for x in f],[5147,5149,5152,5153,5155,5156])
        self.assertEqual(f[-1]['outcome'],'Goal')
        self.assertEqual(f[4]['to'],'Oyarzabal')
        engine=SimpleNamespace(review_lock=asyncio.Lock(),late=f)
        h=SimpleNamespace(describe=AsyncMock(return_value=SimpleNamespace(run_id='exam')),
            signal=AsyncMock(),result=AsyncMock(return_value={'correct':True,'pick':'Oyarzabal'}))
        engine.client=SimpleNamespace(get_workflow_handle=lambda k:h)
        s={'id':'offball-'+'d'*32,'result':{'fanRight':False},'logs':[]}
        with patch('companion.once',new_callable=AsyncMock,return_value=h) as once,patch('storage.put'):
            start=await companion.lesson(engine,s,None)
            self.assertEqual(len(start['frames']),4)
            self.assertNotIn('result',start)
            for pick in ['Oyarzabal','Olmo',None]:
                read=await companion.lesson(engine,s,pick)
                self.assertEqual(read['result']['pick'],'Oyarzabal')
                self.assertEqual(len(read['frames']),6)
            h.signal.assert_awaited_once()
            once.assert_awaited_once()
    async def test_expiry(self):
        w=ReadTheRun()
        with patch('coach.workflow.wait_condition',side_effect=TimeoutError):
            self.assertEqual(await w.run({}),{'expired':True})
    async def test_smaller_live_payload(self):
        tmp=self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, 'DB', Path(tmp)/'test.db'))
        engine=app.Engine()
        session={'id':'a','run':'b','sent':14,'logs':[],'phase':'playing','problem':None}
        self.assertLess(len(json.dumps(engine.view(session)['clips'])),len(json.dumps(engine.clips[14]))/4)
        self.assertNotEqual(engine.revision(session),engine.revision({**session,'sent':15}))
