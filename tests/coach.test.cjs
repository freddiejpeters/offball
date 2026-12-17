// No network dependencies. Run after prepare.sh with node --test tests/*.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const reads = require('../web/analysis.js');
const drill = require('../web/practice.js');
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/events.json')));
const names = { 'Daniel Olmo Carvajal':'Olmo', 'Fabián Ruiz Peña':'Ruiz','Álvaro Borja Morata Martín':'Morata' };
function points(period, minute) {
  return raw.filter(e => e.period === period && e.minute >=minute && e.minute < minute+15 &&
    e.team.name === 'Spain' && e.type.name === 'Pass' && !e.pass.outcome && names[e.pass.recipient?.name])
    .map(e=>[e.minute*60+e.second, names[e.pass.recipient.name],...e.pass.end_location]);
}
const state = {base:{Ruiz:6,Olmo:2,Morata:2}, beforePoints:points(1,30),session:{phase:'done',result:{receptions:points(2,45)}}};
const get = text => reads.answer(text,state);
const values = text => get(text).rows.map(r=>[r.name,r.n]);
const input = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/drills.js'),'utf8'),input);
const cards = input.window.practicePack.cards;
test('regression: compare two named players, not the winner of a different stat',()=>{
  assert.deepEqual(values('How many passes did Morata get compared with Ruiz across the whole pitch?'),[['Morata',7],['Ruiz',16]]);
  assert.deepEqual(values('How many passes did Fabián Ruiz receive in his own half?'),[['Ruiz',9]]);
  assert.deepEqual(values('How many passes did Olmo receive overall?'),[['Olmo',5]]);
  assert.deepEqual(values('Compare Ruiz versus Olmo in the zone'),[['Ruiz',1],['Olmo',4]]);
  assert.deepEqual(get('Compare Olmo and Ruiz in the zone before and after half-time').rows.map(r=>[r.from,r.n]),[[2,4],[6,1]]);
  assert.equal(get('What percentage of passes did Olmo receive in the target zone?').short.includes('80%'),true);
});
test('only the right window, and no forecast from future receptions',()=>{
 const opening={...state,session:null};
 assert.equal(reads.answer('Who got the most overall?',opening).title,'Before the restart');
 assert.equal(reads.answer('Who got the most overall?',{...state,session:{...state.session,phase:'playing'}}).title,'Before the restart');
 assert.equal(get('How many passes did Ruiz receive before half time in the zone?').rows[0].n,6);
 assert.equal(get('How many passes did Ruiz make?').rows,undefined);
 assert.equal(get('Was he injured?'),null);
 assert.equal(get('How far did he sprint?').rows,undefined);
 assert.equal(get('How many passes did Yamal receive?').rows,undefined);
 assert.equal(get('What is the xG?').rows,undefined);
 const different = {...state,session:{phase:'done',result:{receptions:[[2799,'Ruiz',90,25]]}}};
 assert.equal(reads.answer('How many passes reached Ruiz in the zone?',different).rows[0].n,1);
 assert.equal(reads.answer('How many passes reached Olmo in the zone?',different).rows[0].n,0);
});
test('all pitch filters are bounded and timestamps agree with counts',()=>{
 for(const area of ['all','zone','high','deep','box','third','wide']){
  for(const r of reads.breakdown(points(2,45),Object.values(names),area)){
    assert.equal(r.n,r.times.length);
    assert.ok(r.n<=r.total && r.times.every(t=>t>=2700&&t<3600));
  }
 }
});
test('a complete practice cycle is repeat-free and records both types of error',()=>{
 const h=[],seen=new Set();
 for(let i=0;i<cards.length;i++){
   const card=drill.nextCard(cards,h,()=>.33);
   assert.ok(!seen.has(card.id));seen.add(card.id);
   h.push({id:card.id,choice:!card.back,back:card.back});
   assert.equal(drill.coaching(card,h.at(-1)).right,false);
 }
 assert.ok(drill.nextCard(cards,h));
 assert.match(drill.advice([{back:true,choice:false}]),/missed more returns/);
 assert.match(drill.advice([{back:false,choice:true}]),/too many returns/);
 assert.equal(drill.escape('<img>'),'&lt;img&gt;');
});
test('one tap, one persisted answer, no network and safe reload',()=>{
 const memory=new Map();
 const elements = {};
 const options = ['yes','no'].map(answer=>({dataset:{answer},isConnected:true}));
 function elem(id) { return elements[id] ||= {classList:{toggle(){}},focus(){},querySelectorAll(){return options}};}
 global.document = {getElementById:elem};
 global.localStorage = {setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)};
 global.xy = ([x,y])=>[x,y]; global.turf = ()=>'';
 global.line = ()=>'<path/>';global.MatchReads=reads;
 global.fetch = ()=>{throw Error('No network permitted')};
 drill.install(input.window.practicePack);
 assert.equal(elem('score').textContent,'0 / 0');
 const handler=options[0].onclick;
 handler();handler();
 assert.match(elem('score').textContent,/\/ 1$/);
 const answer=elem('drillPanel').innerHTML;
 drill.install(input.window.practicePack);
 assert.equal(elem('drillPanel').innerHTML,answer);
 elem('drillNext').onclick();
 assert.notEqual(elem('drillPanel').innerHTML,answer);
 global.localStorage.setItem=()=>{throw Error('Storage disabled')};
 options[1].onclick();
 assert.match(elem('localStatus').textContent,/This tab only/);
});

test('a shot question respects the named player and the scoring window',()=>{
 const shots=raw.filter(e=>e.type.name==='Shot' && e.period===2 && e.minute<60).map(e=>({
   who:names[e.player.name]||e.player.name.split(' ')[1],team:e.team.name,
   outcome:e.shot.outcome.name,t:e.minute*60+e.second
 }));
 const ask=q=>reads.answer(q,{...state,session:{phase:'done',result:{shots}}});
 assert.match(ask('How many shots did Morata have?').short,/^2 recorded/);
 assert.match(ask('How many shots did Kane have?').short,/None/);
 assert.match(ask('Who scored?').short,/Williams at 46:09/);
 assert.match(ask('How many goals did Williams score before half-time?').title,/only/);
 assert.match(ask('How many shots did Spain have in the whole game?').title,/windows/);
 assert.equal(ask('How many passes did Palmer receive?').rows,undefined);
 assert.equal(ask('How many passes did Spain receive?').rows,undefined);
});
test('only visible opponents strictly between the two depths earn a ring',()=>{
 let cues=0;
 for(const c of cards){
   const {text,marked}=drill.depthCue(c);
   if(text)cues++;
   assert.equal(marked.length,c.dots.filter(([x,y,m])=>m===0&&x>c.ball[0]&&x<c.end[0]).length);
   assert.equal(Boolean(text),marked.length>0);
 }
 assert.ok(cues>0 && cues<cards.length);
 assert.equal(drill.depthCue({ball:[1,2],end:[5,2],dots:[[1,2,0],[2,2,1],[5,2,0]]}).marked.length,0);
});
