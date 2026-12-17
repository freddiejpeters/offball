'use strict';
// A fan-led read of the match in front of them. No scores, fixture API or
// tracking data. An observation changes the next cue, never the match record.
const lenses=[
 {title:'Follow the passer',
  cue:'When a player passes out to the side, keep watching that player for two more steps.',
  hint:'Pick one shirt number. When that player passes to the side, count their next two steps. Did they run towards goal, stay put or move back?',
  ask:'Where did the passer go?',focus:'Passer',target:'Gap',
  origin:[74,42],ball:[93,69],run:[104,42],
  own:[[28,18],[43,51],[57,26],[104,15]],opp:[[86,13],[81,32],[89,47],[103,28],[102,55]],
  paths:[
   ['Through the gap','The pass can pull a defender towards the side. That leaves a gap for the passer to run into.','Does the player out wide give the ball straight back or wait for a defender?',1],
   ['Stayed behind the ball','The player with the ball can pass back safely. A different team-mate may now run past them.','Look for a team-mate running past the player with the ball, close to the sideline.',2],
   ['Dropped towards our goal','The passer can draw an opponent away from the ball, giving a team-mate more room.','Look across to the other side. Has anyone been left alone?',3]]},
 {title:'Watch the far post',situation:'Our crosses go nowhere',
  cue:'When a player at the side looks up to pass across goal, watch the post furthest from the ball.',
  hint:'If the ball is on the left, look at the right goalpost. See who gets there before the ball arrives.',
  ask:'Who was at the far post?',focus:'Runner',target:'Far post',
  origin:[89,12],ball:[108,62],run:[111,33],
  own:[[86,40],[109,48],[66,57],[69,24]],opp:[[90,28],[102,42],[103,53],[98,64],[118,40]],
  paths:[
   ['Our runner was left alone','A defender looking towards the ball can lose sight of a runner behind them.','Can the pass reach that runner before the defender turns?',0],
   ['A defender followed our runner','Following one runner all the way to goal can leave space behind them.','Does a team-mate arrive a little later to take a pass back from the goal line?',0],
   ['Nobody made the run','With no one at the far post, the player on the ball may need help closer by.','See who moves towards the player with the ball to offer an easy pass.',2]]},
 {title:'Escape the press',situation:'We can’t play out',
  cue:'When a defender has the ball, find the nearest team-mate in midfield. Watch the opponent marking them.',
  hint:'A marker is an opponent staying close to your player. Watch whether they follow your player or stand between them and the ball.',
  ask:'What did that opponent do?',focus:'Midfielder',target:'Space',
  origin:[42,40],ball:[20,57],run:[32,25],
  own:[[20,19],[42,72],[63,19],[69,49]],opp:[[27,54],[49,36],[52,58],[55,17],[72,43]],
  paths:[
   ['Followed the midfielder','Following the midfielder can leave a gap in the middle for a team-mate.','Does an attacker come back to take a pass in that gap?',0],
   ['Stayed still','A midfielder with nobody close can turn and face the other goal if the pass gets through.','Can the nearest opponent block that pass while running towards the defender?',3],
   ['Cut off the pass','An opponent can stop a pass just by standing in its path. That can leave the other side open.','Watch for a pass back to the goalkeeper and out to the other side.',3]]},
 {title:'Look across the pitch',situation:'One side looks crowded',
  cue:'When players crowd around the ball near one sideline, look all the way across to the other side.',
  hint:'Start where the ball is and look straight across the pitch. Find the team-mate furthest from the ball. Is an opponent close to them?',
  ask:'What happened on the far side?',focus:'Team-mate',target:'Space',
  origin:[65,21],ball:[74,67],run:[88,6],
  own:[[44,35],[96,47],[61,57],[87,70]],opp:[[71,38],[74,53],[93,41],[95,64],[81,60]],
  paths:[
   ['Our player had space','Opponents may have followed the ball. A quick pass across the pitch could reach a free team-mate.','Look for a player in the middle who can see both sides and pass across quickly.',2],
   ['Their defender stayed wide','By staying near the sideline, the defender may leave a gap between them and the next defender.','Watch for a team-mate running through the gap between those defenders.',0],
   ['Our player moved towards the middle','Moving inside offers another passing option in the middle and leaves space near the sideline.','See if a team-mate runs into that empty space along the sideline.',1]]}
];
const $=id=>document.getElementById(id);
const storageKey='offball.stands.v1';
function loadRound(){
 const empty={topic:null,answer:null,history:[],match:1};
 try{
  const s=JSON.parse(localStorage.getItem(storageKey));
  const valid=(t,a)=>Number.isInteger(t)&&Number.isInteger(a)&&!!lenses[t]?.paths[a];
  if(!s||!Array.isArray(s.history)||!Number.isInteger(s.match)||s.match<1)return empty;
  if(!s.history.every(v=>valid(v.topic,v.answer)&&Number.isInteger(v.match)))return empty;
  return {...s,topic:lenses[s.topic]&&Number.isInteger(s.topic)?s.topic:null,answer:valid(s.topic,s.answer)?s.answer:null};
 }catch{return empty}
}
const round=loadRound();
// Open the same exercise a fan just tried in the replay. This is a new
// observation, never a prediction or a score imported from the match.
if(location.hash==='#follow-the-passer'){
 round.topic=0;
 round.answer=null;
 if(location.protocol==='http:'||location.protocol==='https:'){
   try{history.replaceState(history.state,'',location.pathname+location.search)}catch{}
 }
}
function showBoard(d){
 const a=xy(d.origin), b=xy(d.run), c=xy(d.ball);
 let art=turf(false);
 for(const p of d.own)art+=marker(...xy(p),'',true);
 for(const p of d.opp)art+=marker(...xy(p),'',false);
 art+=line(a,b)+marker(...a,'',true,true,20)+marker(...c,'',true);
 art+='<circle cx="'+(c[0]+19)+'" cy="'+(c[1]+9)+'" r="10" stroke="#11221a" stroke-width="3" fill="white"/>';
 art+=label(c[0],c[1]+46,'Ball');
 art+='<g transform="translate(55 493)" fill="#edfff4"><text font-size="20" font-weight="650">Attack</text><path d="M78 -7h57l-9 -8m9 8 -9 8" stroke="#edfff4" fill="none" stroke-width="3"/></g>';
 art+=label(a[0],a[1]+47,d.focus,true)+label(b[0],b[1]-35,d.target);
 pitch.innerHTML=art;
 pitch.setAttribute('aria-label','Tactical illustration. Your team attack to the right. '+d.cue);
 $('clue').textContent=d.cue;
 $('topic').textContent=d.title;
}
function choice(i,attr,text){
 const number=attr==='answer'?'<span aria-hidden="true">0'+(i+1)+'</span>':'';
 return '<button class="pick" data-'+attr+'="'+i+'">'+number+'<b>'+text+'</b><em aria-hidden="true">→</em></button>';
}
function matchCount(){
 // Only summarise this fan’s retained observations of this one pattern.
 const reads=round.history.filter(r=>r.match===round.match&&r.topic===round.topic);
 if(reads.length<2)return '';
 const same=reads.filter(r=>r.answer===round.answer).length;
 return '<p class="patternCount">This match · Same outcome on <b>'+same+' out of '+reads.length+'</b> checks.</p>';
}
function draw(moveFocus=false){
 const d=lenses[round.topic],answer=d?.paths[round.answer];
 try{localStorage.setItem(storageKey, JSON.stringify(round))}
 catch{$('saved').textContent='Storage unavailable · this tab only'}
 $('total').textContent=round.history.length;
 $('topics').hidden=!d;
 const panel=$('groundCoach');
 showBoard(d||lenses[0]);
 if(!d){
  panel.innerHTML='<h1>What are you seeing?</h1><p>New to football? Watch one team and start with the passer.</p>'+
   '<button class="primary" data-focus="0">Follow the passer →</button>'+
   '<div class="list">'+lenses.slice(1).map((l,i)=>choice(i+1,'focus',l.situation)).join('')+'</div>';
 }else if(!answer){
  panel.innerHTML='<div class="eyebrow">Watch the next attack</div><h1>'+d.ask+'</h1>'+
   '<p>Put your phone away. Tap what you saw when the move ends.</p>'+
   '<div class="list">'+d.paths.map((a,i)=>choice(i,'answer',a[0])).join('')+'</div>'+
   '<button class="link" data-again aria-controls="clue" aria-expanded="false">Missed it? Give me a hint</button>';
 }else{
  panel.innerHTML='<div class="eyebrow">Your observation</div><h1>'+answer[0]+'</h1><p>'+answer[1]+'</p>'+matchCount()+
   '<div class="item"><b>On the next attack</b>'+answer[2]+'</div>'+
   '<button class="primary" data-focus="'+round.topic+'">Watch the same pattern again</button>'+
   '<div class="row"><button class="link" data-edit>Change my answer</button>'+
   '<button class="link" data-focus="'+answer[3]+'">'+lenses[answer[3]].title+' →</button></div>';
 }
 if(moveFocus)panel.focus({preventScroll:true});
}
function choose(t){
 if(t!==null&&!lenses[t])return;
 round.topic=t;round.answer=null;draw(true);
 pitch.scrollIntoView({block:'nearest'});
}
$('topics').onclick=()=>choose(null);
$('groundCoach').onclick=ev=>{
 const btn=ev.target.closest('button');
 if(!btn||!btn.isConnected)return;
 const {focus,answer,edit,again}=btn.dataset;
 if(focus!==undefined)choose(+focus);
 if(again!==undefined){
  const hint=btn.getAttribute('aria-expanded')!=='true';
  const d=lenses[round.topic];
  $('clue').textContent=hint?d.hint:d.cue;
  btn.setAttribute('aria-expanded',String(hint));
  btn.textContent=hint?'Back to the short cue':'Missed it? Give me a hint';
  $('clue').scrollIntoView({block:'nearest'});
 }
 if(edit!==undefined&&round.answer!==null){
  round.history.pop();round.answer=null;draw(true);
 }
 if(answer!==undefined&&round.answer===null&&lenses[round.topic]?.paths[+answer]){
  round.answer=+answer;
  round.history.push({match:round.match,topic:round.topic,answer:round.answer});
  round.history=round.history.slice(-100);
  draw(true);
  $('groundCoach').scrollIntoView({block:'nearest'});
 }
};
$('openNotes').onclick=()=>{
 $('list').innerHTML=round.history.slice().reverse().map(v=>{
  const d=lenses[v.topic],a=d.paths[v.answer];
  return '<div class="item"><small>Match '+v.match+' · '+d.title+'</small><b>'+a[0]+'</b><p>'+a[2]+'</p></div>';
 }).join('')||'<p>Pick a pattern and record what happened. Your last 100 observations will appear here.</p>';
 $('newGame').hidden=!round.history.some(v=>v.match===round.match);
 $('notes').showModal();
};
$('newGame').onclick=()=>{round.match++;$('notes').close();choose(null)};
$('closeNotes').onclick=()=>$('notes').close();
draw();
if(location.protocol!=='file:'&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
