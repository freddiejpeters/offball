"""A durable ten-minute match prediction. No HTTP request waits for the clock."""
import asyncio
from datetime import timedelta
from hashlib import sha256
import json
import re

from aiohttp import web
from temporalio.client import WorkflowExecutionStatus as Status, WorkflowFailureError
from temporalio.common import WorkflowIDConflictPolicy, WorkflowIDReusePolicy
from temporalio.exceptions import WorkflowAlreadyStartedError
from temporalio.service import RPCError, RPCStatusCode

from engine import QUEUE, RPC, WEB
from match_watch import FIXTURES, MatchWatch


WATCH_ID = re.compile(r'watch-[0-9a-f]{32}')
MEMO_KEY = 'offball_watch_v1'


def valid_call(call):
    return (
        set(call) == {'match', 'side', 'minute', 'pick'}
        and type(call['match']) is int and call['match'] in FIXTURES
        and type(call['side']) is int and call['side'] in (0, 1)
        and type(call['minute']) is int and 0 <= call['minute'] <= 80
        and type(call['pick']) is bool
    )


def fingerprint(call):
    payload = json.dumps(call, sort_keys=True, separators=(',', ':')).encode()
    return sha256(payload).hexdigest()


class PickLocked(Exception):
    pass


async def resolve(client, key, call=None):
    """Use the same workflow ID and immutable input fingerprint across retries."""
    if call is not None:
        try:
            await client.start_workflow(
                MatchWatch.run, call, id=key, task_queue=QUEUE, rpc_timeout=RPC,
                memo={MEMO_KEY: fingerprint(call)},
                id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE,
                id_conflict_policy=WorkflowIDConflictPolicy.FAIL,
                execution_timeout=timedelta(days=7),
            )
        except WorkflowAlreadyStartedError:
            # The previous request may have succeeded immediately before a lost ACK.
            pass
    desc = await client.get_workflow_handle(key).describe(rpc_timeout=RPC)
    if call is not None and await desc.memo_value(MEMO_KEY, None) != fingerprint(call):
        raise PickLocked()
    reply = {
        'id': key, 'url': f'{WEB}{key}/{desc.run_id}/history',
        'phase': 'waiting', 'result': None,
    }
    if desc.status == Status.COMPLETED:
        pinned = client.get_workflow_handle(key, run_id=desc.run_id)
        try:
            result = await pinned.result(follow_runs=False, rpc_timeout=RPC)
        except WorkflowFailureError:
            reply['phase'] = 'interrupted'
        else:
            reply.update(phase='done', result=result)
    elif desc.status not in (Status.RUNNING, Status.PAUSED):
        reply['phase'] = 'interrupted'
    return reply


def add_routes(routes, engine, body, problem):
    @routes.get('/api/capabilities')
    async def capabilities(req):
        return web.json_response({'watch': True})

    async def watch(req):
        call = None
        if req.method == 'POST':
            data = await body(req)
            key = data.get('id')
            call = {k: v for k, v in data.items() if k != 'id'}
            if not valid_call(call):
                raise problem(web.HTTPBadRequest, 'invalid_pick', 'Check the match, team, minute and pick.')
        else:
            key = req.query.get('id')
        if not isinstance(key, str) or not WATCH_ID.fullmatch(key):
            raise problem(web.HTTPBadRequest, 'invalid_watch_id', 'Check the watch ID.')
        try:
            async with asyncio.timeout(4.5):
                return web.json_response(await resolve(engine.client, key, call))
        except PickLocked:
            raise problem(web.HTTPConflict, 'pick_locked', 'A different choice is already locked.')
        except (RPCError, TimeoutError) as exc:
            if call is None and isinstance(exc, RPCError) and exc.status == RPCStatusCode.NOT_FOUND:
                raise problem(web.HTTPNotFound, 'missing_watch', 'No matching prediction.')
            raise problem(web.HTTPServiceUnavailable, 'temporarily_unavailable',
                          'Reconnecting to the prediction.', retryable=True)

    routes.post('/api/watch')(watch)
    routes.get('/api/watch')(watch)
