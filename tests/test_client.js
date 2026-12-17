'use strict';
// Run directly with node --test tests/test_client.js. No browser, network, or dependencies.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const scripts = ['board','companion','main'].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname,'../web',name+'.js'),'utf8'),{filename:name+'.js'}));

class Storage extends Map {
  get length(){return this.size}
  key(i){return Array.from(this.keys())[i]}
  getItem(k){return this.get(k)??null}
  setItem(k,v){this.set(k,String(v))}
  removeItem(k){this.delete(k)}
}
const noReply = () => new Promise(()=>{});
const flush = () => new Promise(resolve=>setImmediate(resolve));
const response = (data,status=200) => ({
  ok:status<400,status,json:async()=>data,text:async()=>JSON.stringify(data)
});
function tab(localStorage=new Storage(),sessionStorage=new Storage(),fetch=noReply) {
  const elements=new Map(),timers=new Map();
  let seq=0;
  function element(id) {
    if(!elements.has(id))elements.set(id,{
      style:{setProperty(){}},classList:{toggle(){}},setAttribute(){},
      querySelector(){return null},querySelectorAll(){return []},close(){},showModal(){},
    });
    return elements.get(id);
  }
  const context=vm.createContext({
    window:{matchMedia:()=>({matches:false}),innerWidth:1080,addEventListener(){},scrollTo(){}},
    document:{getElementById:element,querySelector:element,querySelectorAll:()=>[],addEventListener(){},hidden:false},
    navigator:{},localStorage,sessionStorage,fetch,AbortController,URLSearchParams,
    crypto:require('node:crypto'),
    setTimeout(fn,delay){timers.set(++seq,{fn,delay});return seq},
    clearTimeout(id){timers.delete(id)}
  });
  for (const script of scripts)script.runInContext(context);
  return {run:src=>vm.runInContext(src,context),element,sessionStorage,timers};
}
const id='offball-'+'a'.repeat(32);
function complete(id) {
  return {id,build:'2',rev:'123',pid:3,clips:[],score:[1,0],base:{Ruiz:6,Olmo:2,Morata:2},
    session:{id,phase:'done',sent:15,pick:'Olmo',coach:'Olmo',chaos:true,logs:[],
      result:{winner:'Olmo',counts:{Olmo:4,Ruiz:1,Morata:3},fanRight:true,duplicates:1},proof:{signals:16}}};
}
const frames=[5147,5149,5152,5153,5155,5156].map((t,i)=>({
  t,pos:[65,38],end:[81,39],who:'Olmo',to:i<5?'Cucurella':'',outcome:i===5?'Goal':undefined
}));
function savedLesson() {
  const local=new Storage(),session=new Storage();
  session.setItem('offball.v1',id);
  session.setItem('ob3.'+id+'.lessonFrame','3');
  local.setItem('ob3.'+id+'.snapshot',JSON.stringify(complete(id)));
  const data={frames,result:{pick:'Ruiz',correct:false,previous:true}};
  local.setItem('ob3.'+id+'.lesson',JSON.stringify({id,data,pending:false}));
  return {local,session,data};
}

test('different tabs and reloads keep separate picks, pause flags and lesson caches',()=>{
  const local=new Storage(),a=tab(local),b=tab(local);
  a.run("cut();chosen='Olmo';begin();vault.set('lesson',{id:key,pick:'Ruiz'})");
  assert.equal(b.run('paused'),false);
  b.run("cut();chosen='Ruiz';begin();vault.set('lesson',{id:key,pick:'Olmo'})");
  assert.notEqual(a.run('key'),b.run('key'));
  a.run("clearPending();vault.set('lesson',null)");
  const reload=tab(local,b.sessionStorage);
  assert.equal(reload.run('key'),b.run('key'));
  assert.equal(reload.run('paused'),true);
  assert.equal(reload.run('pending.pick'),'Ruiz');
  assert.equal(reload.run("vault.get('lesson').pick"),'Olmo');
  const fresh=tab(local);
  assert.equal(fresh.run('key'),'');
  assert.equal(fresh.run('paused'),false);
  assert.equal(fresh.run('savedChoices().length'),1);
  fresh.run('resumeSaved(savedChoices()[0].id)');
  assert.equal(fresh.run('pending.pick'),'Ruiz');
});

test('new tabs never silently attach to another replay returned by the old API',async()=>{
  const b=tab(undefined,undefined,async()=>response(complete(id)));
  await flush();
  assert.equal(b.run('key'),'');
  assert.equal(b.run('session()'),null);
  assert.equal(b.run('state.score[0]'),0);
  assert.match(b.element('coach').innerHTML,/Who finds space/);
});

test('a delayed start response is ignored after disconnect, then replayed with the same ID',async()=>{
  let release;
  const calls=[];
  const b=tab(undefined,undefined,async(url,options)=>{
    if(url!=='/api/start')return response(null,204);
    calls.push(JSON.parse(options.body));
    if(calls.length===1)await new Promise(resolve=>{release=resolve});
    return response(complete(calls[0].id));
  });
  b.run("chosen='Olmo';begin();cut()");
  release();await flush();
  assert.equal(b.run('pending.id'),calls[0].id);
  assert.equal(b.run('done()'),false);
  b.run('reconnect();sync()');await flush();
  assert.deepEqual(calls,[calls[0],calls[0]]);
  assert.equal(b.run('done()'),true);
  assert.equal(b.run("vault.get('outbox')"),null);
});

for(const [code,retryable] of [['busy',true],['pick_locked',false]]){
  test('409 '+code+' '+(retryable?'queues a retry':'stops retrying'),async()=>{
    const b=tab(undefined,undefined,async url=>url==='/api/start'?
      response({code,retryable},409):response(null,204));
    b.run("chosen='Olmo';begin()");await flush();
    assert.equal(!!b.run('pending'),retryable);
    assert.equal(b.run('interrupted()'),!retryable);
    assert.deepEqual([...b.timers.values()].map(x=>x.delay),retryable?[1800]:[]);
    if(!retryable)assert.match(b.element('coach').innerHTML,/Start a fresh replay/);
  });
}

test('an offline reload restores the saved frame immediately and avoids spoiling the finish',()=>{
  const {local,session}=savedLesson();
  const b=tab(local,session);
  assert.equal(b.run('lessonMode'),true);
  assert.equal(b.run('index'),3);
  assert.equal(+b.element('home').textContent,1);
  assert.doesNotMatch(b.element('coach').innerHTML,/scores the winner/);
  b.run("openCoach();answer('run','lesson')");
  assert.doesNotMatch(b.element('answer').innerHTML,/he scored/);
  b.run("index=5;drawLesson();answer('run','lesson')");
  assert.equal(+b.element('home').textContent,2);
  assert.match(b.element('coach').innerHTML,/scores the winner/);
  assert.match(b.element('answer').innerHTML,/he scored/);
  assert.equal(b.run("localTopic('What could Southgate do?')"),'press');
});

test('a queued follow-up is confirmed once after reloading and reconnecting',async()=>{
  const {local,session,data}=savedLesson();
  session.setItem('ob3.paused','true');
  local.setItem('ob3.'+id+'.lesson',JSON.stringify({id,data:{frames:frames.slice(0,4)},pending:false}));
  const first=tab(local,session);
  await first.run("startLesson('Ruiz')");
  const calls=[];
  const b=tab(local,session,async(url,options)=>{
    if(url!=='/api/lesson')return response(null,204);
    calls.push(JSON.parse(options.body));return response(data);
  });
  assert.equal(b.run("vault.get('lesson').pending"),true);
  assert.equal(b.run('lessonMode'),true);
  b.run('reconnect();sync()');await flush();
  assert.deepEqual(calls,[{id,pick:'Ruiz'}]);
  assert.equal(b.run("vault.get('lesson').pending"),false);
  assert.equal(b.run('playing'),true);
  assert.equal(b.run('index'),3);
  assert.doesNotMatch(b.element('coach').innerHTML,/scores the winner/);
});

test('a terminal conflict remains terminal after reload',async()=>{
  const local=new Storage();
  const b=tab(local,undefined,async url=>url==='/api/start'?
    response({code:'pick_locked',retryable:false},409):response(null,204));
  b.run("chosen='Olmo';begin()");await flush();
  const restarted=tab(local,b.sessionStorage);
  assert.equal(restarted.run('interrupted()'),true);
  assert.equal(restarted.timers.size,0);
});

test('a closed tab can reopen its saved lesson without network or spoiling the scorer',()=>{
  const {local}=savedLesson();
  const b=tab(local);
  b.run('resumeSaved(savedChoices()[0].id)');
  assert.equal(b.run('lessonMode'),true);
  b.run('startFilm();cut()');
  assert.equal(b.run('playing'),false);
  assert.equal(b.run('index'),3);
  assert.equal(+b.element('home').textContent,1);
  assert.doesNotMatch(b.element('coach').innerHTML,/scores the winner/);
});

test('a missing workflow frees a queued lesson without discarding the first debrief',async()=>{
  const {local,session}=savedLesson();
  local.setItem('ob3.'+id+'.lesson',JSON.stringify({id,pick:'Olmo',pending:true,data:{frames:frames.slice(0,4)}}));
  const b=tab(local,session,async()=>response({code:'missing_session',retryable:false},404));
  await flush();
  assert.equal(b.run('done()'),true);
  assert.equal(b.run("vault.get('lesson')"),null);
  assert.equal(b.run('lessonMode'),false);
  assert.equal(b.timers.size,0);
  b.run("resetMatch()");
  assert.equal(b.run('key'),'');
});
