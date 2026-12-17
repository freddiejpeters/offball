const {test}=require('node:test');
const assert=require('node:assert/strict');
const {answer}=require('../web/analysis.js');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const [beforePoints,after]=vm.runInNewContext(
  fs.readFileSync(path.join(__dirname,'../web/opening.js'),'utf8')+'; receptionLinks'
).map(spell=>spell.map(([t,,name,x,y])=>[t,name,x,y]));
const opening={base:{Ruiz:6,Olmo:2,Morata:2},beforePoints};
const result={receptions:after,winner:'Olmo'};
const done={...opening,session:{phase:'done',pick:'Ruiz',result}};
const ask=q=>answer(q,done);

test('first-time fan gets a concrete next action as the match changes',()=>{
  const q='I’m new to football';
  assert.match(answer(q,opening).short,/lock in/);
  assert.match(answer(q,{...opening,session:{phase:'playing'}}).short,/Count each/);
  assert.match(ask(q).short,/Watch the move/);
  assert.match(answer('What counts?',opening).short,/inside the stripes/);
  assert.match(answer('What do the arrows mean?',opening).short,/illustrations/);
  assert.match(ask('What do the arrows mean?').short,/kicked the ball/);
  assert.equal(ask('Was he injured?'),null);
  assert.equal(ask('How could England respond?'),null);
});

test('plain English explanations do not reveal the result',()=>{
  for(const [q,pattern] of [
    ['What do the stripes mean?',/England/],['What is the striped area?',/England/],
    ['What does drops deeper mean?',/defenders/],['What is a centre-back?',/defender/],
    ['Who is #8?',/Ruiz/],['Who’s number 7?',/Morata/],['Who is #10?',/Olmo/],
    ['What is the final third?',/three equal/],['What is a reception?',/receiver/],
    ['Why was Rodri sent off?',/eleven/],['Who is in red?',/Spain/],
    ['How can I compare player roles?',/three different jobs/i],
    ['What is pressing?',/defender/],['What does between the lines mean?',/white shirts/]
  ]){
    const r=answer(q,opening);
    assert.ok(r,q);
    assert.match(r.title+' '+r.short,pattern,q);
    assert.equal(r.rows,undefined);
    assert.doesNotMatch(r.short,/winner|won|led the zone|Williams/);
  }
});

test('the new debrief uses only verified counts and adapts to a changed recording',()=>{
  const q='How can Ruiz lead but lose?';
  for(const phase of ['starting','playing','checking','interrupted']){
    const early=answer(q,{...opening,session:{phase,result}});
    assert.equal(early.rows,undefined);
    assert.doesNotMatch(early.short,/Olmo|16/);
  }
  const r=ask(q);
  assert.match(r.short,/Ruiz received 16 passes overall and 1 in the stripes/);
  assert.match(r.short,/Olmo received 5 passes overall and 4 in the stripes/);
  assert.equal(r.area,'zone');
  const replacement={...done,session:{phase:'done',result:{receptions:[[2800,'Ruiz',64,25]]}}};
  assert.match(answer(q,replacement).title,/Ruiz led/);
  assert.match(ask('Why did Olmo win?').title,/Olmo led/);
  assert.match(ask('Why did my pick lose?').short,/1 of 16/);
  assert.deepEqual(ask('Compare Ruiz and Olmo in the striped area before and after half-time').rows.map(r=>[r.from,r.n]),[[6,1],[2,4]]);
  assert.equal(ask('How many passes did Ruiz receive outside the striped area?').rows[0].n,15);
  assert.equal(ask('How many completed passes did Ruiz receive?').rows[0].n,16);
  assert.equal(ask('How many did #8 receive in the stripes from 30 to 45?').rows[0].n,6);
});

test('reject requests that could be mistaken for a different stat or time period',()=>{
  for(const q of [
    'How many passes did Fabián Ruiz make?', 'Who did Ruiz pass to?',
    'Who had the most yellow cards?', 'Who scored the winner?',
    'Did England really follow Ruiz?', 'How many times was Olmo unmarked?',
    'Who received the most in the last 20 minutes?', 'How many times did Olmo touch the ball?',
    'Who had the most passes from 50 to 60?', 'Who had the most passes in the first 15 minutes?',
    'How many passes did Olmo get outside the box?'
  ]) {
    const r=ask(q);
    assert.ok(r?.short,q);
    assert.equal(r.rows,undefined,q);
    assert.doesNotMatch(r.short,/Olmo led|Ruiz received 16|Williams at/);
  }
});

test('the coach explains worker recovery using the current receipt only',()=>{
  const q='What did Temporal do?';
  assert.doesNotMatch(answer(q,opening).short,/674|verified/);
  assert.match(answer('What if I lose signal?',opening).short,/local service/);
  assert.match(answer('What does the worker do?',{session:{phase:'playing',killed:true}}).short,/counts the passes/);
  const state={session:{phase:'done',down:6,after:3123,proof:{verifiedMinutes:15,signals:16},result:{duplicates:1,read:674}}};
  assert.match(answer(q,state).short,/6 match minutes.*16 deliveries.*1 duplicate.*674 unique events/);
  assert.equal(answer(q,state).history,true);
  delete state.session.proof.verifiedMinutes;
  assert.doesNotMatch(answer(q,state).short,/674|verified/);
});
