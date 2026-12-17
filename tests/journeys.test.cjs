// Simulate fan choices against the same HTML scripts the browser executes.
// Network is denied, clocks are advanced by the tests. Visual checks are separate.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const reads=require('../web/analysis.js');
const web=name=>fs.readFileSync(path.join(root,'web',name),'utf8');

function browser(width=360,initial={}){
  const el=new Map(), callbacks={}, memory={...initial}, timers=new Map();
  let nextTimer=1;
  function get(id){
    if(!el.has(id))el.set(id,{
      style:{setProperty(){}},setAttribute(k,v){this[k]=v},hidden:false,
      scrollIntoView(){this.scrolled=true},focus(){},classList:{toggle(){}},
      replaceChildren(){this.innerHTML=""},showModal(){this.open=true},close(){this.open=false},
      querySelector:s=>get(s),querySelectorAll:()=>[]
    });
    return el.get(id);
  }
  function storage(data){
    return new Proxy(data,{get:(t,k)=>({
      getItem:key=>t[key]??null,setItem:(key,v)=>{t[key]=String(v)},removeItem:key=>delete t[key],
      key:i=>Object.keys(t)[i],length:Object.keys(t).length
    })[k]??t[k]});
  }
  const ctx=vm.createContext({
    location:{port:'8797',protocol:'http:'},navigator:{},crypto:require('node:crypto'),
    localStorage:storage(memory),sessionStorage:storage({}),
    window:{innerWidth:width,innerHeight:740,matchMedia:()=>({matches:true}),addEventListener(){},scrollTo(){}},
    document:{hidden:false,getElementById:get,querySelector:s=>get(s.replace(/^#/,'')),querySelectorAll:()=>[],
      addEventListener:(k,fn)=>{(callbacks[k]??=[]).push(fn)}},
    setTimeout(fn,delay){timers.set(++nextTimer,{fn,delay});return nextTimer},
    clearTimeout(id){timers.delete(id)},
    AbortController,URLSearchParams,fetch:()=>new Promise(()=>{})
  });
  function run(s){return vm.runInContext(s,ctx)}
  function load(page){
    for(const [,name] of web(page).matchAll(/<script src="(.*?)" defer>/g))run(web(name));
  }
  function press(dataset){
    const node={isConnected:true,dataset};
    for(const f of callbacks.click) f({target:{closest:s=>s==='button'?node:null}});
  }
  return {get,run,load,press,ctx,memory,timers};
}
test('first-use question and current pick yield different coaching cues with no future information',()=>{
  const a=browser();
  a.load('index.html');
  assert.match(a.get('coach').innerHTML,/Zone passes/);
  assert.match(a.get('coach').innerHTML,/Choose a player above/);
  a.run('openCoach();queryCoach("What should I look at?")');
  assert.match(a.get('answer').innerHTML,/white shirts/);
  a.press({pick:'Morata'});
  assert.match(a.get('coach').innerHTML,/Lock in Morata/);
  a.run('queryCoach("What should I watch?")');
  assert.match(a.get('answer').innerHTML,/centre-back/);
  a.run('queryCoach("Who supplied Olmo?")');
  assert.match(a.get('answer').innerHTML,/No spoilers/);
  assert.doesNotMatch(a.get('answer').innerHTML,/Williams/);
});

test('supplier names and totals agree with every selected pass in the two real windows',()=>{
  const a=browser();
  a.run(web('opening.js'));
  const links=JSON.parse(a.run('JSON.stringify(receptionLinks)'));
  const raw=JSON.parse(fs.readFileSync(path.join(root,'data/events.json')));
  const candidates={Ruiz:'Fabián Ruiz Peña',Olmo:'Daniel Olmo Carvajal',Morata:'Álvaro Borja Morata Martín'};
  const points=links.map(set=>set.map(([t,who,to,x,y])=>[t,to,x,y]));
  const state={links,beforePoints:points[0],session:{pick:'Ruiz',phase:'done',result:{winner:'Olmo',receptions:points[1]}}};
  for(const [half,set] of links.entries())for(const player of Object.keys(candidates)){
    const first=half===0,lo=first?30:45;
    const events=raw.filter(e=>e.type.name==='Pass'&&!e.pass.outcome&&e.period===half+1&&
      e.minute>=lo&&e.minute<lo+15&&e.pass.recipient?.name===candidates[player]);
    for(const zone of [false,true]){
      const question='Who supplied '+player+(first?' before half-time':' after the break')+(zone?' in the zone':'')+'?';
      const result=reads.answer(question,state);
      const count=events.filter(e=>{
        const [x,y]=e.pass.end_location;
        return !zone||(x>=60&&y>=20&&y<=60);
      }).length;
      assert.equal(result.rows.reduce((n,g)=>n+g.n,0),count);
      assert.ok(result.rows.every(g=>g.times.length===g.n));
    }
  }
  assert.match(reads.answer('Who supplied Ruiz?',state).short,/Zubimendi supplied 5 of the 16/);
  assert.match(reads.answer('Why did my pick lose?',state).short,/1 of 16/);
  state.links[1].pop();
  assert.match(reads.answer('Who supplied Ruiz?',state).title,/unavailable/);
});

test('each fixture opens with 22 shirts and a direct move to ten minutes on either side',()=>{
  const a=browser();
  a.load('matchday.html');
  const count=a.run('games.length');
  for(let i=0;i<count;i++)for(const side of [0,1]){
    a.run('switchGame(games['+i+'],{side:'+side+',minute:0})');
    assert.equal(a.get('filmTitle').textContent,'Starting XI');
    assert.equal((a.get('pitch').innerHTML.match(/<ellipse /g)||[]).length,22);
    assert.doesNotMatch(a.get('pitch').innerHTML,/undefined|NaN/);
    assert.match(a.get('options').innerHTML,/Jump to 10/);
    a.press({jump:'10'});
    assert.equal(a.run('minute'),10);
    assert.match(a.get('options').innerHTML,/What did I miss/);
  }
});

test('all minute and team views render and preserve the current cursor without a network',()=>{
  for(const width of [320,820,1366]){
    const a=browser(width);
    a.load('matchday.html');
    const result=a.run(String.raw`(()=>{
      let count=0;
      for(const g of games)for(const side of [0,1]){
        switchGame(g,{side,minute:0});
        for(let t=0;t<=endMinute();t++){
          move(t);
          if(/undefined|NaN/.test(pitch.innerHTML+$('report').innerHTML))return [g.id,t];
          if(eventId && game.events[eventId].t>=minute*60)return ['future',g.id,t];
          count++;
        }
      }
      return count;
    })()`);
    assert.equal(typeof result,'number',JSON.stringify(result));
    assert.ok(result>=182);
    const refreshed=browser(width,a.memory);
    refreshed.load('matchday.html');
    assert.equal(refreshed.run('minute'),a.run('minute'));
    assert.equal(refreshed.run('side'),a.run('side'));
  }
});

test('standalone rehearsal plays until the debrief without claiming proof',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'offball-film-'));
  const file=path.join(dir,'film.html');
  try{
    execFileSync(process.env.PY||path.join(root,'.venv/bin/python'),['tools/film.py',file],{cwd:root});
    const html=fs.readFileSync(file,'utf8');
    const a=browser(390);
    a.ctx.location.protocol='file:';
    for(const [,code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))a.run(code);
    a.press({pick:'Olmo'}); a.press({act:'start'});
    for(let n=0;n<15;n++){
      const [id,timer]=[...a.timers].find(([,v])=>v.delay===780);
      a.timers.delete(id);timer.fn();
    }
    assert.match(a.get('coach').innerHTML,/You read it/);
    assert.equal(a.get('statusText').textContent,'Film only');
    assert.equal(a.run('session().proof'),undefined);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('every ten-minute prediction agrees with the raw recording for both choices',()=>{
  const a=browser();
  a.load('matchday.html');
  const ids=JSON.parse(a.run('JSON.stringify(games.map(g=>g.id))'));
  assert.equal(ids.length,3);
  const id='watch-'+'a'.repeat(32);
  let tested=0;
  for(const match of ids){
    const raw=JSON.parse(fs.readFileSync(path.join(root,'data',match===3943043?'events.json':match+'.json')));
    const teams=raw.filter(e=>e.type.name==='Starting XI').map(e=>e.team.name);
    const shots=raw.filter(e=>e.type.name==='Shot'&&e.period===(e.minute<45?1:2));
    for(const side of [0,1])for(let minute=0;minute<=80;minute++)for(const pick of [true,false]){
      const window=shots.filter(e=>e.team.name===teams[side]&&e.minute>=minute&&e.minute<minute+10);
      const lead=window[0];
      const first=lead?{id:lead.id,t:lead.minute*60+lead.second,who:a.run('gameById('+match+').events["'+lead.id+'"].who')}:null;
      const body={id,match,side,minute,pick};
      const result={match,side,minute,pick,shots:window.length,correct:!!lead===pick,first};
      a.ctx.receipt={body,result,phase:'done'};
      assert.equal(a.run('validWatch(receipt)'),true,JSON.stringify(body));
      result.shots+=1;
      assert.equal(a.run('validWatch(receipt)'),false);
      tested++;
    }
  }
  assert.equal(tested,972);
});

test('invalid local calls are ignored and a missing locked prediction is never reissued',async()=>{
  const id='watch-'+'d'.repeat(32),key='offball.watch.'+id;
  const body={id,match:3942752,minute:20,side:0,pick:true};
  for(const patch of [{minute:-1},{minute:81},{side:3},{pick:'yes'}]){
    const a=browser(360,{[key]:JSON.stringify({body:{...body,...patch},phase:'waiting'})});
    a.load('matchday.html');
    assert.equal(a.run('calls.length'),0);
  }
  const a=browser(360,{[key]:JSON.stringify({body,phase:'waiting'})});
  const requests=[];
  a.ctx.AbortSignal=AbortSignal;
  a.ctx.fetch=async(url,opts)=>{requests.push(opts.method||'GET');return {status:404,ok:false}};
  a.load('matchday.html');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.run('calls[0].phase'),'interrupted');
  assert.equal(JSON.parse(a.memory[key]).phase,'interrupted');
  await a.run('syncWatch()');
  assert.deepEqual(requests,['GET']);
});

test('the proof chart uses accepted minutes only and never converts logs into verification',()=>{
  const a=browser();
  a.load('index.html');
  const logs=[{kind:'Worker stopped',detail:'PID 123 exited'},
    {kind:'Signal accepted',detail:'49′ · 43 events · worker offline'},
    {kind:'Duplicate sent',detail:'49′ · same event IDs'},
    {kind:'Signal accepted',detail:'49′ · 43 events · worker offline'},
    {kind:'Signal accepted',detail:'60′ · 21 events'},
    {kind:'Signal accepted',detail:'61′ · 40000 events'}];
  a.ctx.demo={logs,phase:'playing'};
  const live=a.run('showRecovery(demo)');
  assert.match(live,/2 minutes acknowledged, including 1 with the worker stopped/);
  assert.doesNotMatch(live,/All 15 minutes verified/);
  assert.match(live,/http:\/\/127\.0\.0\.1:8336/);
  a.ctx.demo={...a.ctx.demo,phase:'done',before:123,after:456,down:1,result:{read:674,duplicates:1},
    proof:{signals:16,events:81,signalIDs:[9,12],verifiedMinutes:15}};
  const end=a.run('showRecovery(demo)');
  assert.match(end,/All 15 minutes verified/);
  assert.match(end,/Check the recording against every signal/);
  assert.match(end,/674 unique events · 1 saved debrief/);
  assert.match(end,/Worker <b>123<\/b>/);
});

test('the beginner guide illustrates where the pass ends, without revealing the winner',()=>{
  const a=browser(320);
  a.load('index.html');
  a.press({act:'guide'});
  assert.equal(a.get('title').textContent,'How to play');
  assert.match(a.get('content').innerHTML,/Only the end of the pass counts/);
  assert.doesNotMatch(a.get('content').innerHTML,/Olmo/);
});
