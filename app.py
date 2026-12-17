"""Loopback HTTP service and a bounded, live Temporal startup probe."""
import asyncio
import json
import re
import signal
import sys
import uuid

from aiohttp import web

from engine import ACTIVE, Engine, ReplayConflict
import companion
import model
import storage
import watch_api

from ports import APP_PORT as PORT

HOST = f'127.0.0.1:{PORT}'
WEB = storage.ROOT / 'web'
PATTERN = re.compile('offball-[0-9a-f]{32}')


def problem(error, code, message, *, retryable=False):
    return error(
        text=json.dumps(dict(code=code, message=message, retryable=retryable)),
        content_type='application/json', headers={'Cache-Control': 'no-store'},
    )


async def body(req):
    try:
        data = await req.json()
    except (ValueError, LookupError, TypeError):
        data = None
    if not isinstance(data, dict):
        raise problem(web.HTTPBadRequest, 'invalid_json', 'Expected a JSON object.')
    return data


def valid_id(key):
    return isinstance(key, str) and PATTERN.fullmatch(key) is not None


@web.middleware
async def local(req, handler):
    if req.host not in {HOST, f'localhost:{PORT}'}:
        raise web.HTTPForbidden()
    if req.method != 'GET' and (req.headers.get('Origin') != f'http://{req.host}'
                                or req.headers.get('X-Offball') != '1'):
        raise web.HTTPForbidden()
    response = await handler(req)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Content-Security-Policy'] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "frame-ancestors 'none'; base-uri 'none'"
    )
    return response


def make_app(engine):
    routes = web.RouteTableDef()
    watch_api.add_routes(routes, engine, body, problem)

    @routes.get('/api/state')
    async def read(req):
        key = req.query.get('id')
        s = engine.sessions.get(key)
        if key and not s:
            raise problem(web.HTTPNotFound, 'missing_session', 'No such session.')
        if not s:
            s = next((v for v in engine.sessions.values()
                      if v['phase'] in ACTIVE and not v['check']), None)
        if req.query.get('rev') == engine.revision(s):
            return web.Response(status=204)
        return web.json_response(engine.view(s))

    @routes.post('/api/start')
    async def start(req):
        data = await body(req)
        if (not valid_id(data.get('id')) or data.get('pick') not in model.CANDIDATES
                or type(data.get('chaos')) is not bool):
            raise problem(web.HTTPBadRequest, 'invalid_pick', 'Check the match ID and choice.')
        try:
            s = engine.create(data['id'], data['pick'], data['chaos'])
        except ReplayConflict as exc:
            raise problem(web.HTTPConflict, exc.code, str(exc), retryable=exc.code == 'busy')
        return web.json_response(engine.view(s))

    @routes.post('/api/ask')
    async def ask(req):
        text = (await body(req)).get('text')
        if (not isinstance(text, str) or not 1 <= len(text.strip()) <= 180
                or re.search(r'[\ud800-\udfff]', text)):
            raise problem(web.HTTPBadRequest, 'invalid_text', 'Use 1 to 180 characters.')
        return web.json_response(await companion.ask(engine, ' '.join(text.split())))

    @routes.post('/api/lesson')
    async def lesson(req):
        data = await body(req)
        if (not valid_id(data.get('id'))
                or data.get('pick') not in (None, 'Olmo', 'Oyarzabal', 'Ruiz')):
            raise problem(web.HTTPBadRequest, 'invalid_pick', 'Check the match ID and choice.')
        s = engine.sessions.get(data['id'])
        if s and s['phase'] == 'interrupted':
            raise problem(web.HTTPConflict, 'interrupted', 'Start a fresh replay first.')
        if not s or s['phase'] != 'done' or s['check']:
            raise problem(web.HTTPConflict, 'not_ready', 'This replay has no verified debrief.')
        try:
            async with asyncio.timeout(5):
                return web.json_response(await companion.lesson(engine, s, data.get('pick')))
        except companion.LessonInterrupted as exc:
            raise problem(web.HTTPConflict, 'interrupted', str(exc))
        except Exception:
            raise problem(web.HTTPServiceUnavailable, 'temporarily_unavailable',
                          'The follow-up is reconnecting.', retryable=True)

    @routes.get('/{file:.*}')
    async def files(req):
        name = req.match_info['file'] or 'index.html'
        if name == 'statsbomb.png' and (storage.ROOT / 'data' / name).is_file():
            return web.FileResponse(storage.ROOT / 'data' / name)
        if (not re.fullmatch('[a-zA-Z0-9_-]+[.](js|css|html|svg|woff2|png|txt)', name)
                or not (WEB / name).is_file()):
            raise web.HTTPNotFound()
        return web.FileResponse(WEB / name)

    app = web.Application(middlewares=[local], client_max_size=1024)
    app.add_routes(routes)
    return app


async def verify(engine):
    from temporalio.worker import Replayer
    from coach import MatchCoach

    key = 'offball-' + uuid.uuid4().hex
    s = engine.create(key, 'Ruiz', True, check=True)
    await asyncio.shield(engine.tasks[key])
    if not (
        s['phase'] == 'done' and s['down'] == 6 and s['before'] and s['after']
        and s['before'] != s['after'] and s['result']['counts'] == {'Olmo': 4, 'Morata': 3, 'Ruiz': 1}
        and s['result']['duplicates'] == 1 and s['proof']['signals'] == 16
        and s['result']['read'] == 674 and not s['result']['fanRight']
        and storage.read_receipt(key) == s['result']
    ):
        raise RuntimeError('The crash probe did not produce a verified result.')
    history = await engine.client.get_workflow_handle(key, run_id=s['run']).fetch_history()
    await Replayer(workflows=[MatchCoach]).replay_workflow(history)
    (storage.STATE / 'check.json').write_text(json.dumps(s, indent=2))
    print('PASS · SDK replay of completed live history', flush=True)
    print('PASS · worker crash, 6 offline minutes, duplicate signal, 674 events, one debrief', flush=True)


async def main():
    engine = Engine()
    runner = web.AppRunner(make_app(engine), shutdown_timeout=0.8)
    try:
        # The supervisor allows 55 seconds. A stale replay must never block HTTP startup.
        async with asyncio.timeout(47):
            await engine.start(resume=False)
            if '--check' in sys.argv or '--check-only' in sys.argv:
                await verify(engine)
                if '--check-only' in sys.argv:
                    return
            engine.resume()
            await runner.setup()
            await web.TCPSite(runner, '127.0.0.1', PORT).start()
        print('OFFBALL v3 ready · http://' + HOST, flush=True)
        stop = asyncio.Event()
        for sig in (signal.SIGTERM, signal.SIGINT):
            asyncio.get_running_loop().add_signal_handler(sig, stop.set)
        await stop.wait()
    finally:
        try:
            await asyncio.wait_for(runner.cleanup(), 1.5)
        finally:
            await engine.close()


if __name__ == '__main__':
    asyncio.run(main())
