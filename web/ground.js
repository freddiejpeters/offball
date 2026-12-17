'use strict';
// A fan-led read of the match in front of them. No scores, fixture API or
// tracking data. An observation changes the next cue, never the match record.
const lenses=[
 {title:'Follow the passer', situation:'We keep passing sideways',
  cue:'After the ball goes wide, keep watching the player who passed it.',
  ask:'Where did the passer go?',focus:'Passer',target:'Gap',
  origin:[74,42],ball:[91,66],run:[104,42],
  own:[[28,18],[43,51],[57,26],[104,15]],opp:[[86,13],[81,32],[89,47],[103,28],[100,57]],
  paths:[
   ['Through the gap','The pass can draw a defender wide. The runner can use the space left inside.','Watch whether the winger returns it first time or waits for a defender to step out.',1],
   ['Stayed behind the ball','Staying back offers a safe way out. It may also free someone else to run beyond the winger.','Next time, check the full-back outside the winger. Is there an overlap?',2],
   ['Dropped towards our goal','Moving away can pull a marker out and help the team start again.','Look for the spare player on the other side of the pitch.',3]]},
 {title:'Find the blind side',situation:'Our crosses go nowhere',
  cue:'As the winger looks up, watch the defender furthest from the ball.',
  ask:'Who was at the far post?',focus:'Far winger',target:'Far post',
  origin:[89,12],ball:[108,62],run:[111,33],
  own:[[86,40],[109,48],[66,57],[69,24]],opp:[[99,25],[106,38],[106,53],[102,65],[118,40]],
  paths:[
   ['Our runner arrived free','The defender may have lost the runner while following the ball. The timing of the cross matters now.','Look for an earlier delivery before the defender can turn.',0],
   ['A defender stayed with them','Cover at the far post can leave room behind the first wave of attackers.','Check the edge of the box for a late arrival and a cutback.',0],
   ['Nobody made the run','An empty far post takes one option away. The winger may need support closer to the ball.','Watch for someone coming short to combine with the winger.',2]]},
 {title:'Escape the press',situation:'We can’t play out',
  cue:'When your centre-back gets the ball, watch the nearest midfielder move away from their marker.',
  ask:'What did the marker do?',focus:'Midfielder',target:'Outlet',
  origin:[42,40],ball:[20,57],run:[32,29],
  own:[[20,19],[42,72],[63,19],[69,49]],opp:[[31,51],[47,36],[52,58],[55,17],[72,43]],
  paths:[
   ['Followed the midfielder','That movement can drag a defender out of the middle. Someone else can use the gap.','Look past the first two players. Can a forward drop into the gap?',0],
   ['Held their position','A free midfielder can turn if the first presser fails to block the passing lane.','Watch the angle of the first presser. Can they shut off the pass while closing the ball?',3],
   ['Cut off the pass','The marker may be screening the pass instead of chasing the player. The other side could be open.','Look for a quick switch through the goalkeeper.',3]]},
 {title:'Look across the pitch',situation:'One wing looks crowded',
  cue:'When three players bunch up near one touchline, look across to the opposite wing.',
  ask:'What happened on the far side?',focus:'Winger',target:'Width',
  origin:[65,21],ball:[74,67],run:[88,6],
  own:[[44,35],[96,47],[61,57],[87,70]],opp:[[71,38],[74,53],[93,41],[95,64],[81,60]],
  paths:[
   ['Our winger had space','A crowded near side can leave a spare player across the pitch. Getting the ball there quickly is the challenge.','Look for a midfielder facing both wings who can switch play in one touch.',2],
   ['Their full-back stayed wide','The full-back protected the touchline. There could be space between them and the centre-back.','Watch for a midfielder running through that channel.',0],
   ['Our winger came inside','Coming inside can create an extra passing option in midfield but gives up width.','Watch whether the full-back takes over the wide lane.',1]]}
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
function showBoard(d){
 const a=xy(d.origin), b=xy(d.run), c=xy(d.ball);
 let art=turf(false);
 for(const p of d.own)art+=marker(...xy(p),'',true);
 for(const p of d.opp)art+=marker(...xy(p),'',false);
 art+=line(a,b)+marker(...a,'',true,true,20)+marker(...c,'',true);
 art+='<circle cx="'+(c[0]+17)+'" cy="'+(c[1]+10)+'" r="9" stroke="#11221a" stroke-width="3" fill="white"/>';
 art+=label(a[0],a[1]+47,d.focus,true)+label(b[0],b[1]-35,d.target);
 pitch.innerHTML=art;
 pitch.setAttribute('aria-label','Tactical illustration. Your team attack to the right. '+d.cue);
 $('clue').textContent=d.cue;
 $('topic').textContent=d.title;
}
function choice(i,attr,text){
 return '<button class="pick" data-'+attr+'="'+i+'"><span>0'+(i+1)+'</span><b>'+text+'</b><em>→</em></button>';
}
function draw(){
 const d=lenses[round.topic],answer=d?.paths[round.answer];
 try{localStorage.setItem(storageKey, JSON.stringify(round))}
 catch{$('saved').textContent='Storage unavailable · this tab only'}
 $('total').textContent=round.history.length;
 $('topics').hidden=!d;
 const panel=$('groundCoach');
 showBoard(d||lenses[0]);
 if(!d){
  panel.innerHTML='<h1>What are you seeing?</h1><p>Pick a pattern. Watch the next attack, then tell the coach what you saw.</p><div class="list">'+lenses.map((l,i)=>choice(i,'focus',l.situation)).join('')+'</div>';
 }else if(!answer){
  panel.innerHTML='<div class="eyebrow">Watch the next attack</div><h1>'+d.ask+'</h1><div class="list">'+d.paths.map((a,i)=>choice(i,'answer',a[0])).join('')+'</div><button class="link" data-again>Missed it? Show the cue again</button>';
 }else{
  panel.innerHTML='<div class="eyebrow">Your read</div><h1>'+answer[0]+'</h1><p>'+answer[1]+'</p><div class="item"><b>On the next attack</b>'+answer[2]+'</div><button class="primary" data-focus="'+answer[3]+'">'+lenses[answer[3]].title+' →</button><button class="link" data-edit>Change my answer</button>';
 }
}
function choose(t){
 if(t!==null&&!lenses[t])return;
 round.topic=t;round.answer=null;draw();
 pitch.scrollIntoView({block:'nearest'});
}
$('topics').onclick=()=>choose(null);
$('groundCoach').onclick=ev=>{
 const btn=ev.target.closest('button');
 if(!btn||!btn.isConnected)return;
 const {focus,answer,edit,again}=btn.dataset;
 if(focus!==undefined)choose(+focus);
 if(again!==undefined){showBoard(lenses[round.topic]);pitch.scrollIntoView({block:'nearest'})}
 if(edit!==undefined&&round.answer!==null){
  round.history.pop();round.answer=null;draw();
 }
 if(answer!==undefined&&round.answer===null&&lenses[round.topic]?.paths[+answer]){
  round.answer=+answer;
  round.history.push({match:round.match,topic:round.topic,answer:round.answer});
  round.history=round.history.slice(-100);
  draw();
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
