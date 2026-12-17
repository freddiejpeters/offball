// Exercise the shipped service worker and portable scripts with the network disabled.
// This checks the application code, not a particular browser's eviction policy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const web = path.join(__dirname, '../web');
const root = path.dirname(web);
const origin = 'http://127.0.0.1:8787';

function worker(fail) {
  const listeners = {}, managed = new Map([['offball-ui-old',new Map()],['other',new Map()]]);
  const caches = {
    keys:async()=>[...managed.keys()],
    delete:async k=>managed.delete(k),
    open:async key=>{
      if (!managed.has(key)) managed.set(key,new Map());
      const cache = managed.get(key);
      return {
        async addAll(requests){
          const next = requests.map(({url})=>{
            if (url===fail) throw Error('missing file');
            return [url,fs.readFileSync(path.join(web,url==='/'?'index.html':url))];
          });
          next.forEach(([url,bytes])=>cache.set(url,bytes));
        },
        match:async url=>cache.has(url)?new Response(cache.get(url)):null
      };
    }
  };
  let activated=false, waiting=true;
  vm.runInNewContext(fs.readFileSync(path.join(web,'sw.js'),'utf8'),{
    self:{addEventListener:(type,f)=>{listeners[type]=f},skipWaiting:async()=>{waiting=false},
      clients:{claim:async()=>{activated=true}}},
    caches,location:{origin}, Request:class {constructor(url){this.url=url}},
    URL,Response,AbortSignal,fetch:async()=>{throw Error('network offline')}
  });
  function event(type,params={}){
    let result;
    listeners[type]({...params,waitUntil:p=>{result=p},respondWith:p=>{result=p}});
    return result;
  }
  return {managed, event, active:()=>activated&&!waiting,
    request:(url,method='GET')=>event('fetch',{request:{url:new URL(url,origin).href,method}})};
}

test('every local resource serves the exact cached bytes without a network',async()=>{
  const w=worker();
  await w.event('install');
  await w.event('activate');
  assert.ok(w.active());
  assert.ok(w.managed.has('other'));
  assert.ok(!w.managed.has('offball-ui-old'));
  const paths=[...w.managed.values()].find(v=>v.size>0);
  for(const file of ['/','/matchday.html','/practice.html','/ground.html','/fixtures.js','/opening.js','/drills.js']){
    assert.ok(paths.has(file),file);
  }
  for(const [url,bytes] of paths){
    const response=await w.request(url+'?offline=yes');
    assert.equal(response.status,200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
  }
  for(const file of ['/api/state','/api/watch','/api/lesson','/api/ask','/api/start','https://other.invalid/index.html']){
    assert.equal(w.request(file),undefined);
  }
  assert.equal(w.request('/index.html','POST'),undefined);
});

test('a missing drill pack never displaces the previous offline version',async()=>{
  const w=worker('/drills.js');
  await assert.rejects(w.event('install'),/missing file/);
  assert.equal(w.active(),false);
  assert.ok(w.managed.has('offball-ui-old'));
});

function openFile(name, memory, deny=false) {
  const html = execFileSync(process.env.PY || path.join(root,'.venv/bin/python'),
    ['-c','from tools.portable import build; print(build("'+name+'"))'],{cwd:root,encoding:'utf8',maxBuffer:4000000});
  assert.ok(html.includes("connect-src 'none'"));
  assert.doesNotMatch(html,/<(?:script|img|link|a)\b[^>]*(?:src|href)="(?!data:)/i);
  assert.doesNotMatch(html,/url\((?!data:|#)/i);
  if (name==='ground') assert.doesNotMatch(html,/window\.practicePack\s*=|const fixtures\s*=|openingPoints\s*=/);
  const els = new Map();
  const options=['yes','no'].map(answer=>({dataset:{answer},isConnected:true}));
  function element(id){
    if(!els.has(id))els.set(id,{setAttribute(){},scrollIntoView(){},focus(){},showModal(){},close(){},
      classList:{toggle(){}}, querySelectorAll(){return options}});
    return els.get(id);
  }
  const context=vm.createContext({
    location:{protocol:'file:'}, window:{matchMedia:()=>({matches:false})},navigator:{},
    document:{querySelector:id=>element(id.slice(1)),getElementById:element},
    localStorage:{getItem:k=>{if(deny)throw Error();return memory.get(k)},
      setItem:(k,v)=>{if(deny)throw Error();memory.set(k,v)}}
  });
  for(const [,source] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){
    vm.runInContext(source,context);
  }
  return {element,options,html,act:dataset=>element('groundCoach').onclick({
    target:{closest:()=>({isConnected:true,dataset})}})};
}

test('At the ground runs in one file, corrects observations and survives reload',()=>{
  const storage=new Map();
  const g=openFile('ground',storage);
  assert.match(g.element('groundCoach').innerHTML,/What are you seeing/);
  for(let i=0;i<4;i++){
    for(let j=0;j<3;j++){
      g.act({focus:String(i)}); g.act({answer:String(j)});
      assert.match(g.element('groundCoach').innerHTML,/On the next attack/);
      g.act({edit:''});
      assert.equal(g.element('total').textContent,0);
    }
  }
  g.act({answer:'1'});
  const saved=openFile('ground',storage);
  assert.equal(saved.element('total').textContent,1);
  assert.equal(g.element('groundCoach').innerHTML,saved.element('groundCoach').innerHTML);
  saved.element('newGame').onclick();
  assert.equal(saved.element('total').textContent,1);
  const denied=openFile('ground',storage,true);
  assert.match(denied.element('saved').textContent,/tab only/i);
});

test('portable Practice works from a file with no service, storage or network',()=>{
  const p=openFile('practice',new Map(),true);
  assert.match(p.element('drillPanel').innerHTML,/data-answer/);
  p.options[0].onclick();
  assert.match(p.element('drillPanel').innerHTML,/Next move/);
  assert.match(p.element('surface').innerHTML,/<svg/);
  assert.match(p.element('localStatus').textContent,/tab only/i);
});
