import asyncio, json, re, sys, uuid, time, os, signal
from aiohttp import web
from pathlib import Path
from engine import Engine
import model,storage,companion
PORT=8787
HOST=f'127.0.0.1:{PORT}'
WEB=storage.ROOT/'web'
PATTERN=re.compile('offball-[0-9a-f]{32}')

@web.middleware
async def local(req,handler):
    if req.host not in {HOST,f'localhost:{PORT}'}: raise web.HTTPForbidden()
    if req.method!='GET' and (req.headers.get('Origin')!=f'http://{req.host}' or req.headers.get('X-Offball')!='1'):
        raise web.HTTPForbidden()
    response=await handler(req)
    response.headers['Cache-Control']='no-store'
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Content-Security-Policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
    return response

def make_app(engine):
    routes=web.RouteTableDef()

    @routes.get('/api/state')
    async def read(req):
        key=req.query.get('id')
        s=engine.sessions.get(key)
        if key and not s: raise web.HTTPNotFound(text='No such session')
        if not s:
            s=next((v for v in engine.sessions.values() if v['phase']!='done' and not v['check']),None)
        if req.query.get('rev')==engine.revision(s): return web.Response(status=204)
        return web.json_response(engine.view(s))

    @routes.post('/api/start')
    async def start(req):
        data=await req.json()
        if (not isinstance(data,dict) or not PATTERN.fullmatch(str(data.get('id',''))) or
             data.get('pick') not in model.CANDIDATES or type(data.get('chaos'))!=bool):
            raise web.HTTPBadRequest()
        try: s=engine.create(data['id'],data['pick'],data['chaos'])
        except ValueError as e: raise web.HTTPConflict(text=str(e))
        return web.json_response(engine.view(s))

    @routes.post('/api/ask')
    async def ask(req):
        data=await req.json()
        text=data.get('text') if isinstance(data,dict) else None
        if not isinstance(text,str) or not 1<=len(text.strip())<=180: raise web.HTTPBadRequest()
        return web.json_response(await companion.ask(engine,' '.join(text.split())))

    @routes.post('/api/lesson')
    async def lesson(req):
        data=await req.json()
        if not isinstance(data,dict) or not PATTERN.fullmatch(str(data.get('id',''))) or data.get('pick') not in (None,'Olmo','Oyarzabal','Ruiz'): raise web.HTTPBadRequest()
        s=engine.sessions.get(data['id'])
        if not s or s['phase']!='done' or s['check']: raise web.HTTPConflict()
        try: return web.json_response(await companion.lesson(engine,s,data.get('pick')))
        except Exception: raise web.HTTPServiceUnavailable()

    @routes.get('/{file:.*}')
    async def files(req):
        name=req.match_info['file'] or 'index.html'
        if name=='statsbomb.png' and (storage.ROOT/'data'/name).is_file():
            return web.FileResponse(storage.ROOT/'data'/name)
        if not re.fullmatch('[a-zA-Z0-9_-]+[.](js|css|html|svg|woff2|png|txt)',name) or not (WEB/name).is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(WEB/name)

    app=web.Application(middlewares=[local],client_max_size=1024)
    app.add_routes(routes)
    return app

async def verify(engine):
    key='offball-'+uuid.uuid4().hex
    s=engine.create(key,'Ruiz',True,check=True)
    await asyncio.wait_for(asyncio.shield(engine.tasks[key]),40)
    assert s['phase']=='done' and s['down']==6 and s['before']!=s['after']
    assert s['result']['counts']=={'Olmo':4,'Morata':3,'Ruiz':1}
    assert s['result']['duplicates']==1 and s['proof']['signals']==16
    assert s['result']['read']==674 and not s['result']['fanRight']
    assert storage.record(key,s['result'])==1
    (storage.STATE/'check.json').write_text(json.dumps(s,indent=2))
    from temporalio.worker import Replayer
    from coach import MatchCoach
    history=await engine.client.get_workflow_handle(key).fetch_history()
    await Replayer(workflows=[MatchCoach]).replay_workflow(history)
    print('PASS · SDK replay of completed live history',flush=True)
    print('PASS · worker crash, 6 offline minutes, duplicate signal, 674 events, one debrief',flush=True)

async def main():
    engine=Engine()
    await engine.start()
    try:
        if '--check' in sys.argv:
            for job in list(engine.tasks.values()): await asyncio.wait_for(asyncio.shield(job),40)
            await verify(engine)
            if '--check-only' in sys.argv: return
        runner=web.AppRunner(make_app(engine))
        await runner.setup()
        await web.TCPSite(runner,'127.0.0.1',PORT).start()
        print('OFFBALL v2 ready · http://'+HOST,flush=True)
        stop=asyncio.Event()
        for sig in (signal.SIGTERM,signal.SIGINT): asyncio.get_running_loop().add_signal_handler(sig,stop.set)
        await stop.wait()
        await runner.cleanup()
    finally: await engine.close()

if __name__=='__main__': asyncio.run(main())
