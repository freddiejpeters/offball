import asyncio, json, random, tempfile, unittest, concurrent.futures
from pathlib import Path
from unittest.mock import patch,AsyncMock
from temporalio import workflow
from temporalio.worker.workflow_sandbox import SandboxedWorkflowRunner
import storage, football, model
from coach import MatchCoach
import app

BEFORE,CHUNKS,FRAMES=football.load()
ALL=sum(CHUNKS,[])
BASE=model.apply(model.fresh(),BEFORE,set())['counts']
class DataTests(unittest.TestCase):
    def test_zone(self):
        self.assertEqual(BASE,{'Ruiz':6,'Olmo':2,'Morata':2})
        after=model.apply(model.fresh(),ALL,set())
        self.assertEqual(after['counts'],{'Ruiz':1,'Olmo':4,'Morata':3})
        self.assertEqual([e['id'] for e in after['hits']],[e['id'] for e in ALL if football.qualifies(e)])
        self.assertEqual(after['goals'],[1,0])
        self.assertEqual(len(after['shots']),5)
        self.assertEqual(after['read'],674)
    def test_negative_examples(self):
        event=next(e for e in ALL if football.qualifies(e))
        for i,wrong in enumerate([{'completed':False},{'end':[60,19.99]},{'end':[59.99,40]},{'end':[60,60.01]},{'team':'England'},{'to':'Yamal'}]):
            self.assertFalse(football.qualifies({**event,**wrong}))
        self.assertTrue(football.qualifies({**event,'end':[60,20]}))
        self.assertTrue(football.qualifies({**event,'end':[120,60]}))
    def test_dedup(self):
        state=model.apply(model.fresh(),ALL*10,set())
        self.assertEqual(state['read'],674)
        self.assertEqual(state['counts']['Olmo'],4)
    def test_no_forward_leak(self):
        for i in range(16):
            clip=football.showcase(sum(CHUNKS[:i],[]),FRAMES)
            self.assertTrue(all(e['t']<(45+i)*60 for e in clip))
        seq=[e for e in clip if 2889<=e['t']<=2899]
        self.assertEqual([e['who'] for e in seq],['Le Normand','Morata','Carvajal','Olmo','Williams','Olmo'])
        self.assertEqual(seq[-1]['outcome'],'Off T')
        if FRAMES: self.assertTrue(all(e['dots'] for e in seq))
    def test_commit_once(self):
        with tempfile.TemporaryDirectory() as d,patch.object(storage,'DB',Path(d)/'checks.db'):
            storage.init()
            with concurrent.futures.ThreadPoolExecutor(5) as pool:
                self.assertEqual(list(pool.map(lambda _:storage.record('same',{'ok':True}),range(40))),[1]*40)
            storage.record('same',{'ok':False})
            self.assertEqual(storage.read_receipt('same'),{'ok':True})
    def test_tie_and_loss(self):
        s=model.fresh();s.update(pick='Olmo',coach='Ruiz')
        self.assertIsNone(model.verdict(s)['winner'])
        s['counts']['Morata']=3
        self.assertFalse(model.verdict(s)['coachRight'])
    def test_sql_resume(self):
        with tempfile.TemporaryDirectory() as d,patch.object(storage,'DB',Path(d)/'checks.db'):
            storage.init()
            storage.put({'id':'one','sent':3})
            storage.put({'id':'one','sent':4})
            self.assertEqual(storage.all_sessions()['one']['sent'],4)

class WorkflowTests(unittest.IsolatedAsyncioTestCase):
    async def test_load_in_sdk(self):
        SandboxedWorkflowRunner().prepare_workflow(workflow._Definition.must_from_class(MatchCoach))
    async def test_order_and_repeats(self):
        for seed in range(32):
            coach=MatchCoach()
            order=list(range(15))*2
            random.Random(seed).shuffle(order)
            for x in order: coach.minute({'index':x,'events':CHUNKS[x]})
            with patch('coach.workflow.patched', return_value=True), patch('coach.workflow.execute_activity',new_callable=AsyncMock) as act,patch('coach.workflow.wait_condition',new_callable=AsyncMock):
                r=await coach.run(dict(pick='Olmo',coach='Olmo',baseline=BASE))
                act.assert_awaited_once()
                self.assertEqual(r['duplicates'],15)
                self.assertEqual(len(r['receptions']),28)
                self.assertEqual(r['read'],674)
                self.assertTrue(r['fanRight'])
    async def test_gap_holds_result(self):
        coach=MatchCoach()
        for x in range(15):
            if x!=7: coach.minute({'index':x,'events':CHUNKS[x]})
        async def wait(pred,**kwargs):
            if not pred():raise asyncio.CancelledError
        with patch('coach.workflow.patched', return_value=True), patch('coach.workflow.execute_activity',new_callable=AsyncMock) as act,patch('coach.workflow.wait_condition',wait):
            with self.assertRaises(asyncio.CancelledError):
                await coach.run(dict(pick='Ruiz',coach='Olmo',baseline=BASE))
            self.assertEqual(coach.next,7)
            act.assert_not_awaited()

class ClientTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from aiohttp.test_utils import make_mocked_request
        tmp=self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(storage, 'DB', Path(tmp)/'test.db'))
        self.engine=app.Engine()
        self.site=app.make_app(self.engine)
        self.req=make_mocked_request

    async def call(self,method,url,body=None,host='127.0.0.1:8787',origin='http://127.0.0.1:8787'):
        headers={'Host':host,'Origin':origin,'X-Offball':'1'}
        req=self.req(method,url,headers=headers,app=self.site)
        req.json=AsyncMock(return_value=body)
        match=await self.site.router.resolve(req)
        req._match_info=match
        return await app.local(req,match.handler)

    async def test_no_future_clip(self):
        resp=await self.call('GET','/api/state')
        js=json.loads(resp.body)
        self.assertEqual(js['clips'],[])
        self.assertEqual(js['score'],[0,0])
        self.assertIsNone(js['session'])

    async def test_no_untrusted_page(self):
        from aiohttp.web import HTTPForbidden,HTTPNotFound
        with self.assertRaises(HTTPForbidden): await self.call('POST','/api/start',origin='https://untrusted.invalid')
        with self.assertRaises(HTTPForbidden): await self.call('GET','/',host='untrusted.invalid')
        with self.assertRaises(HTTPNotFound): await self.call('GET','/.state/app.log')

    async def test_bad_pick(self):
        from aiohttp.web import HTTPBadRequest
        with self.assertRaises(HTTPBadRequest):
            await self.call('POST','/api/start',{'id':'offball-'+'a'*32,'pick':'Goal','chaos':True})

    async def test_repost(self):
        from aiohttp.web import HTTPConflict
        with patch.object(self.engine,'schedule') as schedule,patch.object(storage,'put'):
            body={'id':'offball-'+'b'*32,'pick':'Olmo','chaos':True}
            for _ in range(3): await self.call('POST','/api/start',body)
            schedule.assert_called_once()
            with self.assertRaises(HTTPConflict): await self.call('POST','/api/start',{**body,'pick':'Morata'})
