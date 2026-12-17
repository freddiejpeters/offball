// Exercise the downloadable file itself, including its reduced-motion controls.
// This is a DOM simulation. Browser layout and the separate replay server are outside its scope.
'use strict';
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'..','OFFBALL-My-Game.html'),'utf8');
const source=page.split('<script>')[1].split('</script>')[0];

function boot(raw,blocked=false,reduced=false){
 const nodes={}, events={}, frames=new Map(), stored={raw};
 const ids=new Set();
 function register(html){for(const m of html.matchAll(/\bid="([^"]+)"/g))ids.add(m[1])}
 register(page.split('<script>')[0]);
 let time=0,n=0;
 function el(id){
   if(!nodes[id])nodes[id]={id,attr:{},dataset:{},open:false,_html:'',get innerHTML(){return this._html},
      set innerHTML(v){register(v);this._html=v},textContent:'',setAttribute(k,v){this.attr[k]=v},close(){this.open=false},showModal(){this.open=true},querySelector:()=>el('first'),getBoundingClientRect(){return {top:30}},focus(){},addEventListener(k,fn){events[id+k]=fn}};
   return nodes[id];
 }
 const document={getElementById(id){
   if(!ids.has(id))throw Error("Missing element "+id);
   return el(id);
 },addEventListener:(k,fn)=>{events[k]=fn}};
 const window={matchMedia:()=>({matches:reduced}),scrollTo(){}};
 const localStorage={
  getItem:()=>{if(blocked)throw Error("private");return stored.raw},
  setItem:(k,v)=>{if(blocked)throw Error("private");stored.raw=v}
 };
 const performance={now:()=>time};
 function requestAnimationFrame(fn){frames.set(++n,fn);return n}
 function cancelAnimationFrame(id){frames.delete(id)}
 function tick(ms){time+=ms;for(const [i,fn] of Array.from(frames)){frames.delete(i);fn(time)}}
 function dispatch(d){events.click({target:{closest:()=>({dataset:d})}})}
 const src=source;
 const api=new Function('document','window','localStorage','performance','requestAnimationFrame','cancelAnimationFrame',src+'\nreturn {guides,state,boardMarkup,drawPlay,finalMove,checkedNotes};')(document,window,localStorage,performance,requestAnimationFrame,cancelAnimationFrame);
 return {...api,el,stored,tick,dispatch,frames};
}

test('My game follows the fan’s choices and retains only valid observations',() => {

 const {ok}=require('node:assert/strict');
 for(let reduced of [false,true]){
   const {state,guides,el,stored,dispatch,tick,frames,checkedNotes}=boot('not-json',false,reduced);
   ok(guides.length===6,'questions');
   ok((el('options').innerHTML.match(/data-pick=/g)||[]).length===6,'six choices');
   ok(!page.match(/<(?:script|img|link|iframe|audio|video)\b[^>]*(?:src|href)=/i),'no network dependencies');
   ok(checkedNotes([{game:1,i:0,a:1},null,{},[],{game:-1,i:3,a:1},{game:5,i:4,a:'1'}]).length===1,'corrupt html');
   ok(el('picker').innerHTML.includes(guides[0].q),'phone menu');
   el('picker').onclick();ok(el('sheet').innerHTML.includes(guides[5].q),'picker');
   for(const [i,g] of guides.entries()){
     dispatch({pick:String(i)});
     ok(!el('dialog').open,'dialog closed');
     ok(el('words').innerHTML.includes(g.why),'why');
     ok(el('check').innerHTML.includes(g.ask),'instruction');
     ok(el('play').innerHTML.includes(g.label)&&!(/NaN|undefined|Infinity/.test(el('play').innerHTML)),'diagram '+i);
     el('replay').onclick();
     if(reduced) el('replay').onclick();else {tick(1000);tick(2000)}
     ok(!frames.size,'no stuck frames');
     ok(el('playRun').attr.transform==='translate('+g.run[1][0]+'.0 '+g.run[1][1]+'.0)','run '+i);
     if(!reduced){el('replay').onclick();tick(500);el('replay').onclick();ok(frames.size===0,'reset')}
     for(const a of [0,1]){
       dispatch({pick:i});dispatch({answer:a});
       ok(el('check').innerHTML.includes(g.whyNext[a]),'response');
       ok(el('check').innerHTML.includes(guides[g.next[a]].q),'follow-up');
       const before=state.notes.length;
       dispatch({edit:''});ok(state.notes.length===before-1,'undo');
       dispatch({answer:a});dispatch({pick:g.next[a]});ok(state.question===g.next[a],'advance');
     }
   }
   const restored=boot(stored.raw);
   ok(restored.state.notes.length===12,'restored notes');
   el('notes').onclick();ok(el('sheet').innerHTML.includes('Game 1'),'notes');
   dispatch({new:''});ok(state.game===2&&state.notes.length===12,'new game');
   el('menu').onclick();ok(el('sheet').innerHTML.includes('How')||el('title').textContent.includes('How'),'about');
   dispatch({example:''});ok(el('final').innerHTML.includes('Oyarzabal'),'example');
   el('playFinal').onclick();if(reduced){el('playFinal').onclick();el('playFinal').onclick()}else{tick(1660);tick(1800)}
   ok(el('finalBall').attr.transform==='translate(624.0 155.0)','goal');
   dispatch({laptop:''});ok(el('sheet').innerHTML.includes('8797/'),'replay link');
   el('close').onclick();ok(!el('dialog').open,'dismiss');
   const hidden=boot(null,true);
   hidden.dispatch({answer:1});hidden.el('notes').onclick();ok(hidden.el('sheet').innerHTML.includes('until this page reloads'),'storage off still useful');
   const spoof=boot('{"notes":[{"game":2,"i":1,"a":"<img onerror=alert()>"}],"question":"2","game":"bad"}');
   ok(spoof.state.question===0&&spoof.state.notes.length===0&&spoof.state.game===1,'malformed state');
   for(let i=0;i<155;i++){dispatch({pick:0});dispatch({answer:i%2})}
   const restoredTip=boot(stored.raw);
   ok(restoredTip.el('check').innerHTML.includes(guides[0].whyNext[0]),'reload tip');
   restoredTip.dispatch({answer:1});
   ok(restoredTip.state.notes.length===150&&restoredTip.state.notes.at(-1).a===0,'double tap');
   restoredTip.dispatch({edit:''});
   ok(restoredTip.state.notes.length===149&&restoredTip.el('check').innerHTML.includes(guides[0].ask),'edit reloaded tip');
   ok(state.notes.length===150,'retention');
 }
});
