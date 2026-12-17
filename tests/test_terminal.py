"""Failure boundaries for the HTTP driver. Every test uses a private database."""
import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from aiohttp import web
from aiohttp.test_utils import make_mocked_request
from temporalio.api.enums.v1 import EventType
from temporalio.client import WorkflowExecutionStatus as Status, WorkflowFailureError
from temporalio.service import RPCError, RPCStatusCode

import app
import companion
import engine
import storage

KEY = 'offball-' + 'a' * 32
SECOND = 'offball-' + 'b' * 32
BODY = {'id': KEY, 'pick': 'Olmo', 'chaos': False}


class FailureBoundaries(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(storage, 'DB', Path(folder) / 'local.db'))
        self.driver = engine.Engine()
        self.driver.schedule = Mock()
        self.site = app.make_app(self.driver)
        self.handle = SimpleNamespace(
            describe=AsyncMock(return_value=SimpleNamespace(run_id='original', status=Status.RUNNING)),
            signal=AsyncMock(), result=AsyncMock(), fetch_history=AsyncMock(),
        )
        self.driver.client = SimpleNamespace(get_workflow_handle=Mock(return_value=self.handle))

    def saved(self, sent=15):
        s = self.driver.create(KEY, 'Olmo', False)
        s.update(run='original', sent=sent)
        storage.put(s)
        return s

    async def call(self, path, body=None):
        req = make_mocked_request(
            'GET' if body is None else 'POST', path, app=self.site,
            headers={'Host': app.HOST, 'Origin': 'http://' + app.HOST, 'X-Offball': '1'},
        )
        req.json = AsyncMock(side_effect=body) if isinstance(body, Exception) else AsyncMock(return_value=body)
        route = await self.site.router.resolve(req)
        req._match_info = route
        try:
            response = await app.local(req, route.handler)
        except web.HTTPException as exc:
            response = exc
        return response.status, json.loads(response.body)

    async def test_repost_busy_and_locked_are_distinct(self):
        self.assertEqual((await self.call('/api/start', BODY))[0], 200)
        self.assertEqual((await self.call('/api/start', BODY))[0], 200)
        self.driver.schedule.assert_called_once()
        for delta, code, retry in [
            ({'id': SECOND}, 'busy', True),
            ({'pick': 'Ruiz'}, 'pick_locked', False),
            ({'chaos': True}, 'pick_locked', False),
        ]:
            status, error = await self.call('/api/start', {**BODY, **delta})
            self.assertEqual((status, error['code'], error['retryable']), (409, code, retry))

    async def test_invalid_body_does_not_create_work(self):
        for invalid in [False, [], ValueError(), {**BODY, 'id': []}, {**BODY, 'chaos': 1}]:
            status, error = await self.call('/api/start', invalid)
            self.assertEqual((status, error['retryable']), (400, False))
        for text in ['  ', 'X' * 181, chr(0xD800)]:
            self.assertEqual((await self.call('/api/ask', {'text': text}))[0], 400)
        self.driver.schedule.assert_not_called()

    async def test_terminated_run_stops_retries_and_unblocks_new_match(self):
        s = self.saved()
        self.handle.result.side_effect = WorkflowFailureError(cause=RuntimeError('closed'))
        await asyncio.wait_for(self.driver.drive(s), 1)
        self.assertEqual(storage.all_sessions()[KEY]['failureCode'], 'workflow_closed')
        self.driver.client.get_workflow_handle.assert_called_once_with(KEY, run_id='original')
        self.driver.schedule.reset_mock()
        self.driver.resume()
        self.driver.schedule.assert_not_called()
        self.assertIsNone((await self.call('/api/state'))[1]['session'])
        stored = (await self.call('/api/state?id=' + KEY))[1]['session']
        self.assertEqual(stored['phase'], 'interrupted')
        self.assertIsNone(stored['result'])
        self.assertIsNone(stored['proof'])
        self.assertEqual((await self.call('/api/lesson', BODY))[1]['code'], 'interrupted')
        self.assertEqual((await self.call('/api/start', BODY))[1]['session']['phase'], 'interrupted')
        self.assertEqual((await self.call('/api/start', {**BODY, 'id': SECOND}))[0], 200)

    async def test_confirm_missing_history_before_interrupt(self):
        s = self.saved()
        failure = RPCError('gone', RPCStatusCode.NOT_FOUND, b'')
        self.handle.result.side_effect = failure
        self.handle.describe.side_effect = failure
        await asyncio.wait_for(self.driver.drive(s), 1)
        self.assertEqual(s['failureCode'], 'missing_run')
        self.handle.describe.assert_awaited_once()

    async def test_remote_closure_vs_network(self):
        for status in (Status.FAILED, Status.TIMED_OUT, Status.CANCELED, Status.TERMINATED):
            self.handle.describe.return_value.status = status
            reason = await engine.terminal_reason(self.handle, TimeoutError())
            self.assertEqual(reason.code, 'workflow_closed')
        self.handle.describe.side_effect = RPCError('unavailable', RPCStatusCode.UNAVAILABLE, b'')
        self.assertIsNone(await engine.terminal_reason(self.handle, TimeoutError()))

    async def test_bad_receipt_cannot_be_verified(self):
        s = self.saved()
        self.handle.result.return_value = {'read': 674}
        await asyncio.wait_for(self.driver.drive(s), 1)
        self.assertEqual(s['failureCode'], 'receipt_mismatch')
        self.assertIsNone(s['proof'])
        self.handle.fetch_history.assert_not_awaited()

    async def receipt(self, count=15):
        report = {'processed': 15, 'read': 674, 'pick': 'Olmo', 'coach': 'Olmo'}
        storage.record(KEY, report)
        self.handle.result.return_value = report
        self.handle.fetch_history.return_value = SimpleNamespace(events=[
            SimpleNamespace(
                event_type=EventType.EVENT_TYPE_WORKFLOW_EXECUTION_SIGNALED, event_id=i+3,
                workflow_execution_signaled_event_attributes=SimpleNamespace(
                    signal_name='minute',
                    input=SimpleNamespace(payloads=await engine.DataConverter.default.encode(
                        [dict(index=i, events=self.driver.chunks[i])]))))
            for i in range(count)
        ])
        return report

    async def test_equal_signal_count_cannot_hide_a_missing_minute(self):
        await self.receipt()
        history = self.handle.fetch_history.return_value
        history.events[5] = history.events[6]
        with self.assertRaisesRegex(engine.Interrupted, 'missing'):
            await engine.verify_packets(history, self.driver.chunks)

    async def test_altered_packet_refuses_a_verdict(self):
        await self.receipt()
        history = self.handle.fetch_history.return_value
        packet = history.events[1].workflow_execution_signaled_event_attributes
        packet.input.payloads = await engine.DataConverter.default.encode(
            [dict(index=1, events=self.driver.chunks[1][1:])])
        with self.assertRaisesRegex(engine.Interrupted, 'differs'):
            await engine.verify_packets(history, self.driver.chunks)

    async def test_delayed_and_duplicate_packets_are_verified(self):
        await self.receipt()
        history = self.handle.fetch_history.return_value
        history.events.reverse()
        history.events.append(history.events[4])
        self.assertEqual(len(await engine.verify_packets(history, self.driver.chunks)), 16)

    async def test_incomplete_history_never_claims_success(self):
        s = self.saved()
        await self.receipt(count=14)
        await asyncio.wait_for(self.driver.drive(s), 1)
        self.assertEqual(s['failureCode'], 'history_mismatch')
        self.assertIsNone(s['proof'])

    async def test_final_signal_accepted_before_response_lost(self):
        s = self.saved(sent=14)
        await self.receipt()
        self.handle.signal.side_effect = TimeoutError()
        self.handle.describe.return_value.status = Status.COMPLETED
        with patch('engine.asyncio.sleep', new_callable=AsyncMock):
            await asyncio.wait_for(self.driver.drive(s), 1)
        self.assertEqual(s['phase'], 'done')
        self.assertEqual(s['proof']['signals'], 15)
        self.handle.signal.assert_awaited_once()

    async def test_transient_timeout_retries_same_run(self):
        s = self.saved()
        self.handle.result.side_effect = [TimeoutError(), await self.receipt()]
        with patch('engine.asyncio.sleep', new_callable=AsyncMock):
            await asyncio.wait_for(self.driver.drive(s), 1)
        self.assertEqual(s['phase'], 'done')
        self.assertEqual(self.handle.result.await_count, 2)
        self.handle.signal.assert_not_awaited()

    async def test_interrupted_probe_does_not_block_readiness_check(self):
        s = self.saved(sent=5)
        self.driver.schedule.reset_mock()
        self.driver.create(SECOND, 'Ruiz', True, check=True)
        self.driver.schedule.assert_called_once()
        self.assertEqual(s['sent'], 5)
        self.assertEqual(s['run'], 'original')

    async def test_expired_lesson_reopens_with_first_choice(self):
        s = self.saved()
        s.update(phase='done', result={'fanRight': False})
        self.handle.result.side_effect = [{'expired': True}, {'pick': 'Olmo', 'correct': False}]
        with patch('companion.once', new_callable=AsyncMock, return_value=self.handle) as start:
            reply = await companion.lesson(self.driver, s, 'Olmo')
        self.assertEqual(reply['result']['pick'], 'Olmo')
        self.assertEqual(start.await_count, 2)
        self.assertEqual(s['round'], 1)
        self.assertEqual(self.handle.signal.await_count, 2)

    async def test_lesson_network_and_closed_responses(self):
        s = self.saved()
        s.update(phase='done', result={'fanRight': True}, lesson={'id':'run-one'})
        self.handle.result.side_effect = [TimeoutError(), WorkflowFailureError(cause=RuntimeError())]
        for expected in [(503, 'temporarily_unavailable', True), (409, 'interrupted', False)]:
            status, error = await self.call('/api/lesson', BODY)
            self.assertEqual((status, error['code'], error['retryable']), expected)

    async def test_shutdown_cancels_only_owned_tasks(self):
        own = asyncio.create_task(asyncio.sleep(10))
        other = asyncio.create_task(asyncio.sleep(10))
        self.driver.tasks['owned'] = own
        try:
            await asyncio.wait_for(self.driver.close(), 1)
            self.assertTrue(own.cancelled())
            self.assertFalse(other.done())
        finally:
            other.cancel()
            await asyncio.gather(other, return_exceptions=True)

    def watch_client(self, *, drop_ack=False):
        """Temporal accepts one start. Its first HTTP response may never reach the tab."""
        from temporalio.common import WorkflowIDConflictPolicy, WorkflowIDReusePolicy
        from temporalio.exceptions import WorkflowAlreadyStartedError
        from match_watch import MatchWatch

        accepted = {}
        desc = self.handle.describe.return_value
        desc.memo_value = AsyncMock(side_effect=lambda key, default: accepted['memo'].get(key, default))

        async def start(run, call, **kwargs):
            self.assertIs(run, MatchWatch.run)
            self.assertEqual(kwargs['id_reuse_policy'], WorkflowIDReusePolicy.REJECT_DUPLICATE)
            self.assertEqual(kwargs['id_conflict_policy'], WorkflowIDConflictPolicy.FAIL)
            if accepted:
                self.assertEqual(accepted['id'], kwargs['id'])
                raise WorkflowAlreadyStartedError(kwargs['id'], 'MatchWatch')
            accepted.update(kwargs, call=call)
            if drop_ack:
                raise TimeoutError()

        self.driver.client.start_workflow = AsyncMock(side_effect=start)
        return accepted

    async def test_capabilities_and_watch_validation(self):
        self.assertEqual(await self.call('/api/capabilities'), (200, {'watch':True}))
        self.watch_client()
        for invalid in [
            {'id':KEY}, {'match':999}, {'match':3943043.0}, {'side':True},
            {'minute':False}, {'minute':-1}, {'minute':81}, {'pick':0},
            {'pick':'true'}, {'side':-1}, {'unexpected':0},
        ]:
            status, error = await self.call('/api/watch', {**WATCH, **invalid})
            self.assertEqual((status, error['retryable']), (400, False))
        self.driver.client.start_workflow.assert_not_awaited()
        self.assertEqual((await self.call('/api/watch?id=' + KEY))[0], 400)

    async def test_watch_lost_ack_repost_and_poll(self):
        accepted = self.watch_client(drop_ack=True)
        status, error = await self.call('/api/watch', WATCH)
        self.assertEqual((status, error['retryable']), (503, True))
        self.assertEqual(accepted['id'], WATCH['id'])
        self.assertEqual(accepted['call'], {k:v for k,v in WATCH.items() if k != 'id'})
        status, waiting = await self.call('/api/watch', WATCH)
        self.assertEqual((status, waiting['phase'], waiting['result']), (200, 'waiting', None))
        self.assertIn('/original/history', waiting['url'])
        self.handle.result.assert_not_awaited()
        self.handle.describe.return_value.status = Status.COMPLETED
        report = {**accepted['call'], 'shots':4, 'team':'Spain', 'correct':True}
        self.handle.result.return_value = report
        status, done = await self.call('/api/watch?id=' + WATCH['id'])
        self.assertEqual(done, {**waiting, 'phase':'done', 'result':report})
        self.driver.client.get_workflow_handle.assert_called_with(WATCH['id'], run_id='original')
        self.assertEqual((await self.call('/api/watch', WATCH))[1], done)

    async def test_watch_never_replaces_a_choice(self):
        accepted = self.watch_client()
        self.assertEqual((await self.call('/api/watch', WATCH))[0], 200)
        for delta in [{'pick':False}, {'side':1}, {'match':3942819}, {'minute':46}]:
            status, issue = await self.call('/api/watch', {**WATCH, **delta})
            self.assertEqual((status, issue['code'], issue['retryable']), (409, 'pick_locked', False))
        self.assertEqual(accepted['call'], {k:v for k,v in WATCH.items() if k != 'id'})

    async def test_watch_missing_closed_and_transient_cases(self):
        url = '/api/watch?id=' + WATCH['id']
        for state in (Status.TIMED_OUT, Status.FAILED, Status.TERMINATED):
            self.handle.describe.return_value.status = state
            status, watch = await self.call(url)
            self.assertEqual((status, watch['phase'], watch['result']), (200, 'interrupted', None))
        self.handle.result.assert_not_awaited()
        for grpc_status, expected in [(RPCStatusCode.NOT_FOUND, 404), (RPCStatusCode.UNAVAILABLE, 503)]:
            self.handle.describe.side_effect = RPCError('unknown', grpc_status, b'')
            status, error = await self.call(url)
            self.assertEqual((status, error['retryable']), (expected, expected == 503))


WATCH = dict(id='watch-' + 'd'*32, match=3943043, side=0, minute=45, pick=True)
