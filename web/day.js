'use strict';
// Matchday uses time-indexed, device-local reports. Only the dedicated Temporal
// workflow is allowed to mark a ten-minute prediction correct.
const $ = id => document.getElementById(id);
const sec = n => String(n).padStart(2,'0');
const time = t => sec(Math.floor(t/60))+':'+sec(t%60);
const outcome = e => ({'Off T':'Off target','Saved':'Saved','Wayward':'Off target','Blocked':'Blocked','Goal':'Goal','Post':'Woodwork'}[e.outcome] || 'Shot');
const shirtColour=()=>({Spain:'red',England:'white',Netherlands:'orange',France:'blue'})[perspective()];
const flagOf = {Spain:'esp', England:'eng', Netherlands:'ned', France:'fra'};
const flag = team => '<span class="flag '+flagOf[team]+'"></span>';
const icon = (d,fill='none') => '<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="'+fill+'"><path d="'+d+'"/></svg>';
const arrow = icon('M4 12h16m-6-6 6 6-6 6');
const escapeHTML = value => String(value).replace(/[<>&"']/g, char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[char]));
const clamp = (n,top) => Math.max(0,Math.min(Number.isInteger(n)?n:0,top));
const memory = new Map();
function read(k,fallback=null){
 try {return memory.has(k)?memory.get(k):JSON.parse(localStorage.getItem('offball.day.'+k))??fallback}
 catch{return memory.get(k)??fallback}
}
function write(k,v){
 memory.set(k,v);
 try {localStorage.setItem('offball.day.'+k, JSON.stringify(v));return true}catch{return false}
}
function popup(title,body){
 clearTimeout(playingShot);
 $('title').textContent=title;$('content').innerHTML=body;
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
}
function closeDialog(){ $('modal').close() }
$('close').onclick=closeDialog;
$('modal').onclick=e=>{if(e.target===$('modal'))closeDialog()};
const games=typeof fixtures!=='undefined'?fixtures:[];
const gameById=id=>games.find(g=>g.id===id);
const savedGame=gameById(read('game'))||games[0];
let game,minute,side,eventId,shotId=null,playingShot;
let calls=[],busy=false,pollTimer,offline=false,backoff=1000;

let marks=read('marks',[]);
if(!Array.isArray(marks))marks=[];
marks=marks.filter(x=>x&&gameById(x.match)?.events[x.eventId]);
const mLabel=m=>m>90?'90+'+(m-90)+'′':m+'′';
const frame=()=>game.minutes[minute];
const report=()=>frame().teams[side];
const perspective=()=>game.teams[side];
const endMinute=()=>game.minutes.length-1;
function switchGame(g,explicit=null){
 clearTimeout(playingShot);game=g;
 const prior=read('at-'+game.id,{});
 const initial=g.id===3942752?20:g.id===3942819?55:45;
 minute=clamp(explicit?.minute??prior.minute??initial,endMinute());
 const preferred=game.teams.indexOf(read('team'));
 side=clamp(explicit?.side??(preferred>=0?preferred:prior.side??(g.id===3942819?1:0)),1);
 eventId=explicit?.eventId??(side===prior.side?prior.eventId:null);
 shotId=explicit?explicit.shotId:(side===prior.side?prior.shotId:null);
 if(!validShot(shotId))shotId=null;
 $('minute').max=endMinute();
 $('competition').textContent='EURO 2024 · '+game.stage;
 $('location').textContent=game.city+' · '+game.date+' 2024';
 document.title=game.teams.join(' v ')+' · OFFBALL';
 render();
}
function chooseSide(n){
 if(side===n)return;
 side=n;write('team',perspective());move(minute);
}
function move(m){
 clearTimeout(playingShot);minute=clamp(m,endMinute());eventId=shotId=null;render();
}
function stat(value,label,prior){
 const marker=prior===null?'':value>prior?'gain':value<prior?'loss':'';
 return '<div><small>'+label+'</small><b>'+value+'</b><small class="'+marker+'">'+(prior===null?'so far':(value===prior?'Same as before':'vs '+prior+' before'))+'</small></div>';
}
function render(){
 const r=report(),f=frame(),final=minute===endMinute();
 write('game',game.id);
 $('stage').textContent=final?'Full-time':minute===45?'Half-time':'Replay';
 $('moment').textContent=final?'FT':minute>90?mLabel(minute):time(minute*60);
 $('teams').innerHTML='<strong>'+game.teams[0]+'</strong>'+flag(game.teams[0])+'<div class="goals"><b>'+f.score[0]+'</b><em>–</em><b>'+f.score[1]+'</b></div>'+flag(game.teams[1])+'<strong>'+game.teams[1]+'</strong>';
 $('perspective').innerHTML=game.teams.map((team,i)=>'<button aria-pressed="'+(side===i)+'" data-side="'+i+'" class="'+(side===i?'sel':'')+'">'+team+'</button>').join('');
 $('minute').value=minute;
 $('minute').style.setProperty('--pct',(100*minute/endMinute())+'%');
 $('minute').setAttribute('aria-valuetext',final?'Full time':mLabel(minute));
 $('tickMarks').innerHTML=game.goals.filter(g=>g.t<minute*60).map(g=>'<i style="left:'+100*g.t/(endMinute()*60)+'%"></i>').join('');
 $('rewind').disabled=!minute;$('skip').disabled=final;
 const before=minute>=20?game.minutes[minute-10].teams[side].now:null;
 const n=r.now,from=Math.max(0,minute-10);
 const goals=game.goals.filter(g=>g.t>=from*60&&g.t<minute*60);
 const headline=r.headline.replace(/\.$/,'');
 const note=goals.length?'<div class="goalLine">'+goals.map(g=>'<span>'+flag(game.teams[g.side])+' '+g.who+' '+mLabel(Math.floor(g.t/60)+1)+'</span>').join('')+'</div>':'';
 const kicker='<div class="kicker"><div class="eyebrow">'+perspective()+' · '+(minute===0?'Kick-off':mLabel(from)+' – '+mLabel(minute))+'</div><button class="link tag" data-day="method">How it works</button></div>';
 $('report').innerHTML=minute===0
   ? '<div>'+kicker+'<h1>Watch the wide players</h1></div><p>'+perspective()+' attack to the right in '+shirtColour()+'. When the ball goes forward, who stays near the sideline?</p>'
   : '<div>'+kicker+'<h1>'+headline+'</h1></div><div><p>'+r.why+'</p>'+note+'</div>'+
     '<div class="reportStat">'+stat(n.entries,'Final-third entries',before?.entries??null)+stat(n.box,'Into the box',before?.box??null)+stat(n.shots,'Shots',before?.shots??null)+'</div>'+
     '<div class="tip"><div class="eyebrow">'+(final?'On the replay':'Watch next')+'</div><p>'+r.watch+'</p></div>';
 $('options').innerHTML=(minute===0
    ? '<button class="primary" data-jump="10">Jump to 10′ '+arrow+'</button>'
    : '<button class="primary" data-day="catchup">What did I miss? '+arrow+'</button>')+
 '<div class="row"><button class="link" data-day="predict">'+(minute<=80?'Predict the next 10′':'Try a 10′ prediction')+'</button><button class="link" data-day="moments">Key moments '+arrow+'</button></div>';
 if(!sequence().includes(eventId))eventId=shotId||r.evidence;
 showEvent();showWatch();
}
function validShot(id){
 const shot=game.events[id];
 return shot?.kind==='Shot'&&shot.team===perspective()&&shot.t<minute*60&&shot.t>=Math.max(0,minute-10)*60;
}
function sequence(){
 if(!validShot(shotId))return report().recent;
 const pass=game.events[shotId].setup;
 return pass?[shotId,pass]:[shotId];
}
function showChance(id){
 const shot=game.events[id];
 if(!shot||shot.kind!=='Shot'||shot.t>=minute*60)return;
 closeDialog();clearTimeout(playingShot);
 side=game.teams.indexOf(shot.team);
 if(shot.t<(minute-10)*60)minute=Math.floor(shot.t/60)+1;
 shotId=id;eventId=shot.setup||id;
 render();pitch.scrollIntoView({block:'nearest'});
 if(shot.setup&&!reduced)playingShot=setTimeout(()=>{eventId=id;showEvent()},2400);
}
// Illustration from the announced XI, with the selected side attacking right.
// The positions are diagram anchors. They are never used to compute a statistic.
const slots = {
 1:[6,40],2:[16,69],3:[15,52],4:[15,40],5:[15,28],6:[16,11],
 7:[29,71],8:[29,9],9:[29,53],10:[27,40],11:[29,27],13:[36,56],15:[36,24],
 17:[43,69],18:[42,52],19:[41,40],20:[42,28],21:[43,11],23:[53,40]
};
function formationAtKickoff(){
 const sides=[side,1-side].map(n=>game.lineups?.find(l=>l.team===game.teams[n]));
 if(sides.some(l=>!l||l.slots.length!==11||l.slots.some(([pos])=>!slots[pos])))return false;
 let art=turf(false);
 for(const [team,l] of sides.entries()){
   for(const [pos,number] of l.slots){
     const [x,y]=slots[pos];
     const point=xy(team?[120-x,80-y]:[x,y]);
     art+=kitMarker(perspective(),...point,number,!team,false,window.innerWidth<500?21:18);
   }
 }
 const name=sides[0].formation.split('').join('–');
 pitch.innerHTML=art;
 pitch.setAttribute('aria-label',perspective()+' start in a '+name+' formation. They attack to the right in '+shirtColour()+'. Illustrated positions.');
 $('filmTitle').textContent='Starting XI';
 $('caption').textContent=perspective()+' · '+name+' · Illustration →';
 return true;
}

function showEvent(){
 const seq=sequence(),event=game.events[eventId];
 write('at-'+game.id,{side,minute,eventId,shotId});
 $('filmTitle').textContent=shotId?'Shot replay':'Match replay';
 $('exitShot').hidden=!shotId;
 const empty=!event;
 $('later').disabled=$('earlier').disabled=seq.length<=1;
 $('bookmark').disabled=empty;
 for(const id of ['bookmark','earlier','later'])$(id).hidden=empty;
 if(empty){
   if(minute!==0 || !formationAtKickoff()){
     pitch.innerHTML=turf(false);pitch.setAttribute('aria-label','No recorded action in this window');
     $('caption').textContent='Move ahead to see the first action';
   }
 }else{
   drawFrame(event,game.numbers[event.who]||'',game.teams[side]);
   const line=event.kind==='Shot'?event.who+' · '+outcome(event):event.who+' → '+(event.to||'Team-mate');
   $('caption').innerHTML='<span>'+time(event.t)+'</span>'+escapeHTML(line)+'<small>'+(event.dots?'360 snapshot':'Event path')+' · '+(seq.length-seq.indexOf(eventId))+' / '+seq.length+'</small>';
 }
 const saved=marks.some(m=>m.eventId===eventId);
 $('bookmark').setAttribute('aria-pressed',saved);
 $('bookmark').setAttribute('aria-label',saved?'Remove saved moment':'Save this moment');
 $('bookmark').innerHTML=icon('M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z',saved?'currentColor':'none');
 $('savedCount').textContent=marks.length||'';
}
function showMatches(){
 const choices=games.map(g=>'<button class="choice" data-game="'+g.id+'" aria-pressed="'+(g===game)+'"><span>'+g.teams.map(flag).join('')+'</span><div><strong>'+g.teams.join(' v ')+'</strong><small>'+g.stage+' · '+g.city+' · '+g.date+'</small></div>'+arrow+'</button>');
 popup('Choose a match','<p>EURO 2024 · Recorded matches</p><div class="selection">'+choices.join('')+'</div><p>Your team and place in each replay are saved on this device.</p>');
}
function showMarks(){
 const items=marks.map((item,i)=>{
   const g=gameById(item.match),e=g.events[item.eventId];
   return '<button class="choice" data-mark="'+i+'"><div><strong>'+e.who+' '+(e.to?'→ '+e.to:'· '+outcome(e))+'</strong><small>'+g.teams.join(' v ')+' · '+time(e.t)+'</small></div>'+arrow+'</button>';
 });
 popup('Saved moments',items.length?'<div class="selection">'+items.join('')+'</div><p>Remove a moment by tapping its bookmark on the pitch.</p>':'<p>Tap the bookmark below a pass or shot to keep it here for later. Your list stays on this device.</p>');
}
function showMoments(){
 // No descriptions or scoring hints for actions beyond the replay cursor.
 const stops=[0,20,45,60,75,85,90,endMinute()];
 for(const g of game.goals)if(g.t<minute*60)stops.push(Math.floor(g.t/60)+1);
 const chips=[...new Set(stops)].sort((a,b)=>a-b).map(m=>{
   const g=game.goals.find(p=>p.t<minute*60&&Math.floor(p.t/60)+1===m);
   return '<button data-jump="'+m+'">'+(m===endMinute()?'Full-time':mLabel(m))+(g?' · '+g.who:'')+'</button>';
 });
 popup('Jump to a moment','<p>Choose a time in '+game.teams.join(' v ')+'. Scorers stay hidden until you reach their goal.</p><div class="chips">'+chips.join('')+'</div><button class="secondary" data-day="shots">Review shots so far '+arrow+'</button><button class="link" data-day="games">Change match</button>');
}
function chances(from=0){
 return (game.shots||[]).map(id=>game.events[id]).filter(e=>e.t>=from*60&&e.t<minute*60);
}
function chanceRow(e){
 const assist=game.events[e.setup];
 const line=assist?assist.who+' → '+e.who:e.who;
 return '<button class="choice" data-chance="'+e.id+'">'+flag(e.team)+'<div><strong>'+escapeHTML(line)+'</strong><small>'+time(e.t)+' · '+outcome(e)+(e.situation==='Penalty'?' · Penalty':'')+'</small></div>'+arrow+'</button>';
}
function shotList(){
 const all=chances().reverse();
 popup('Chances so far','<p>'+game.teams.join(' v ')+' · '+all.length+' shot'+(all.length===1?'':'s')+' by '+mLabel(minute)+'. Tap a shot to see the finish and its final pass where recorded.</p><div class="selection">'+all.map(chanceRow).join('')+'</div>');
}
function catchUp(){
 const r=report(),from=Math.max(0,minute-10);
 const old=game.minutes[from].score.join('–'),newScore=frame().score.join('–');
 const goals=game.goals.filter(g=>g.t>=from*60&&g.t<minute*60);
 const shots=chances(from);
 const line=goals.length?goals.map(g=>g.who+' scored for '+game.teams[g.side]+'.').join(' '):shots.length?shots.length+' shot'+(shots.length===1?'':'s')+', no goals.':'No shots for either side.';
 const picks=goals.length?goals.map(g=>game.events[g.id]).filter(Boolean):shots.slice(-2);
 const other=frame().teams[1-side];
 const news=old===newScore?'Still '+old:old+' → '+newScore;
 popup('What did I miss?',minute===0?'<p>The match is just starting. Skip ten minutes for the first briefing.</p><button class="primary" data-jump="10">Skip 10′</button>':
  '<div class="eyebrow">'+mLabel(from)+' – '+mLabel(minute)+' · '+news+'</div><h2>'+line+'</h2>'+
  (picks.length?'<div class="selection">'+picks.map(chanceRow).join('')+'</div>':'')+
  '<div class="item"><b>'+perspective()+'</b><p>'+r.why+'</p></div><div class="item"><b>'+game.teams[1-side]+'</b><p>'+other.why+'</p></div>'+
  '<div class="tip"><b>Look for this</b><p>'+r.watch+'</p></div><button class="primary" data-day="example">'+(r.evidence?'Show the tactical example':'Back to the match')+' '+arrow+'</button>');
}
function method(){
 popup('About Matchday','<p>Choose your side and move the match clock. OFFBALL compares the last ten minutes with the previous ten. The replay shows only actions that have happened by that minute.</p>'+
 '<div class="item"><b>Reading the numbers</b><p>The final third is the part of the pitch closest to the other team’s goal. The box is the large rectangle around that goal. We count passes into each area. Running in with the ball is excluded. No comparison appears until both ten-minute windows are complete.</p></div>'+
 '<p>Both teams attack to the right. The dashed line marks camera coverage. Dots show only visible players from a 360 snapshot. Without a snapshot you see the action alone.</p>'+
 '<p>First-half added time is excluded. The end of the second half includes added time. Only the full-time button marks the final result.</p>'+
 '<p>Data by <a href="https://github.com/hudl/open-data" target="_blank" rel="noopener">StatsBomb</a> · Match '+game.id+' · '+game.count.toLocaleString('en-GB')+' events. The coach uses match rules on this device. Temporal checks predictions separately.</p>');
}

// Session-independent request IDs keep an interrupted prediction recoverable.
// Store one item per request so different browser tabs never erase each other.
const watchKey='offball.watch.';
function validWatch(v){
 const b=v?.body,g=gameById(b?.match);
 if(!g||!/^watch-[0-9a-f]{32}$/.test(b.id)||![0,1].includes(b.side)||
    !Number.isInteger(b.minute)||b.minute<0||b.minute>80||typeof b.pick!=='boolean')return false;
 const r=v.result;
 if(v.phase!=='done')return ['queued','waiting','interrupted'].includes(v.phase)&&r==null;
 if(!r||!['match','side','minute','pick'].every(k=>r[k]===b[k]))return false;
 // A completed server receipt must agree with the fixture loaded on this device.
 const team=g.teams[b.side],start=b.minute*60;
 const shots=Object.values(g.events).filter(e=>e.kind==='Shot'&&e.team===team&&e.t>=start&&e.t<start+600)
    .sort((a,b)=>a.t-b.t);
 if(r.shots!==shots.length||r.correct!==(!!shots.length===b.pick))return false;
 if(!shots.length)return r.first===null;
 return ['id','who','t'].every(k=>r.first?.[k]===shots[0][k]);
}
function storedCalls(){
 try{
  const keys=Object.keys(localStorage).filter(k=>k.startsWith(watchKey));
  return keys.flatMap(k=>{try{
    const v=JSON.parse(localStorage.getItem(k));
    return validWatch(v)&&watchKey+v.body.id===k?[v]:[];
  }catch{return []}}).sort((a,b)=>b.time-a.time);
 }catch{return []}
}
function keep(v){
 try{localStorage.setItem(watchKey+v.body.id,JSON.stringify(v));return true}
 catch{return false}
}
const same=(b)=>b.match===game.id&&b.side===side&&b.minute===minute;
const pendingWatch=()=>calls.find(c=>['waiting','queued'].includes(c.phase));
function predict(){
 const active=pendingWatch();
 if(active){viewWatch(active);return}
 if(minute>80){
  popup('Pick a full ten minutes','<p>There are fewer than ten regulation minutes left. Try the spell from 80′ to 90′.</p><button class="primary" data-day="eight">Go to 80′</button>');return;
 }
 const previous=calls.find(c=>same(c.body)&&c.phase==='done');
 if(previous){viewWatch(previous);return}
 const r=report();
 const stat=r.now.shots;
 const missed=calls.filter(c=>c.result&&!c.result.correct&&c.body.pick===!!stat&&(c.body.match!==game.id||c.body.minute+10<=minute));
 const tip=missed.length?'<div class="tip"><b>From your last calls</b><p>'+(stat?'You’ve seen an attack go quiet before. Check whether passes into the box are keeping up.':'You’ve seen a quiet spell end suddenly. Check for runners getting in behind.')+'</p></div>':'';
 popup('Your call','<div class="eyebrow">'+perspective()+' · '+minute+'′ – '+(minute+10)+'′</div><h2>Will '+perspective()+' take a shot in the next ten minutes?</h2>'+
  '<p>'+(minute?'They had '+stat+' shot'+(stat===1?'':'s')+' in the last '+Math.min(10,minute)+' minutes. '+r.watch:'Count any shot, including blocked shots and penalties.')+'</p>'+
  tip+'<div class="chips"><button data-vote="yes">Yes, at least one</button><button data-vote="no">No shots</button></div><p>Temporal locks your choice and waits five seconds before checking the events. You can leave and come back.</p>');
}
function lockVote(pick){
 if(pendingWatch()||minute>80)return;
 const body={id:'watch-'+crypto.randomUUID().replaceAll('-',''),match:game.id,side,minute,pick};
 const call={body,time:Date.now(),phase:'queued'};
 calls.unshift(call);call.persisted=keep(call);closeDialog();showWatch();viewWatch(call);syncWatch();
}
function watchCopy(c){
 const b=c.body,r=c.result,team=gameById(b.match).teams[b.side];
 const title=team+' · '+b.minute+'′–'+(b.minute+10)+'′';
 if(c.phase==='interrupted')return [title+' · Interrupted','This check could not finish. Try a new prediction.'];
 if(!r)return [title+' · '+(c.phase==='queued'?'Pending':'Choice locked'),
    (b.pick?'At least one shot. ':'No shots. ')+(offline?(c.persisted===false?'Keep this tab open. ':'Saved locally. ')+'Reconnecting to Temporal…':'Waiting for Temporal to check the next ten minutes.')];
 const text=r.shots?r.shots+' shot'+(r.shots===1?'':'s')+'. '+r.first.who+' took the first at '+time(r.first.t)+'.':'No shots during this spell.';
 return [title+' · '+(r.correct?'You read it.':'The game changed.'),text];
}
function showWatch(){
 const box=$('watchCard'),c=pendingWatch()||calls.find(c=>same(c.body));
 box.hidden=!c;
 const predictButton=document.querySelector('[data-day="predict"]');
 if(predictButton)predictButton.textContent=minute<=80?'Predict the next 10′':'Try a 10′ prediction';
 if(!c){box.replaceChildren();return}
 const [title,detail]=watchCopy(c);
 box.innerHTML='<div><strong>'+escapeHTML(title)+'</strong><p>'+escapeHTML(detail)+'</p></div><button class="link" data-day="receipt">'+(c.result?'See result':'View call')+' '+arrow+'</button>';
 box.querySelector('button').onclick=()=>viewWatch(c);
 const button=document.querySelector('[data-day="predict"]');
 if(button&&c.phase==='done'&&same(c.body))button.textContent='See your result';
 if(button&&pendingWatch())button.textContent='View pending call';
}
function viewWatch(c){
 const [title,desc]=watchCopy(c),b=c.body;
 const finished=calls.filter(v=>v.result);
 const r=c.result;
 const learned=finished.filter(v=>v.result.correct).length;
 const link=typeof c.url==='string' && ['8326','8336'].some(port=>c.url.startsWith('http://127.0.0.1:'+port+'/'))?'<a href="'+escapeHTML(c.url)+'" target="_blank" rel="noopener">Temporal history ↗</a>':'';
 const g=gameById(b.match),shot=g.events[r?.first?.id],pass=g.events[shot?.setup];
 const before=g.minutes[b.minute].teams[b.side].now,after=g.minutes[b.minute+10].teams[b.side].now;
 const cue=!r?'':pass?'Watch '+escapeHTML(shot.who)+' as '+escapeHTML(pass.who)+' looks up. How much room is there to turn?':
  shot?shot.situation==='Penalty'?'The first attempt was a penalty. Watch for open-play chances separately.':'The first shot came from '+(shot.pos[0]>=102&&shot.pos[1]>=18&&shot.pos[1]<=62?'inside':'outside')+' the box. Look at the space around '+escapeHTML(shot.who)+'.':
  after.entries?'The ball still reached the final third through '+after.entries+' completed '+(after.entries===1?'pass':'passes')+'. Watch where the move breaks down.':'Watch for a player connecting midfield to attack. No passes entered the final third during the spell.';
 const compare=b.minute>=10?'Before your call, '+before.shots+' shot'+(before.shots===1?'':'s')+' in ten minutes. ':'';

 popup('Prediction','<div data-current-call="'+b.id+'" class="eyebrow">'+escapeHTML(title)+'</div><h2>'+escapeHTML(desc)+'</h2><p>You chose '+(b.pick?'at least one shot':'no shots')+'.</p>'+
   (r?'<div class="tip"><b>What to look for</b><p>'+compare+cue+'</p></div><div class="row"><b>Your record</b><b>'+learned+' / '+finished.length+'</b></div>'+(shot?'<button class="primary" id="firstShot">Watch the first shot '+arrow+'</button>':'')+'<button class="secondary" id="seeWatch">See the next ten minutes '+arrow+'</button>':'')+
   (link?'<div class="row">'+link+'</div>':''));
 if(shot&&$('firstShot'))$('firstShot').onclick=()=>{switchGame(g,{side:b.side,minute:b.minute+10});showChance(shot.id)};
 if(r)$('seeWatch').onclick=()=>{closeDialog();switchGame(gameById(b.match),{side:b.side,minute:b.minute+10});catchUp()};
}
async function syncWatch(){
 clearTimeout(pollTimer);
 const c=pendingWatch();
 if(!c||busy)return;
 busy=true;
 const send=c.phase==='queued';
 try{
   const res=await fetch(send?'/api/watch':'/api/watch?id='+c.body.id,
     {cache:'no-store',signal:AbortSignal.timeout(4500),...(send?{method:'POST',headers:{'Content-Type':'application/json','X-Offball':'1'},body:JSON.stringify(c.body)}:{})});
   if((res.status===404&&!send)||res.status===409||res.status===400){
     // The server previously accepted this call. Never silently place it again.
     c.phase='interrupted';c.persisted=keep(c);return;
   }
   if(!res.ok)throw Error('Service unavailable');
   const v=await res.json();
   if(v.id!==c.body.id||!['waiting','done','interrupted'].includes(v.phase))throw Error('Unconfirmed receipt');
   if(!validWatch({body:c.body,phase:v.phase,result:v.result})){
     c.phase='interrupted';c.persisted=keep(c);return;
   }
   Object.assign(c,{phase:v.phase,url:v.url,result:v.result});c.persisted=keep(c);
   offline=false;backoff=900;
 }catch{offline=true;backoff=Math.min(backoff*1.8,9000)}
 finally{
   busy=false;showWatch();
   if($('modal').open&&document.querySelector('[data-current-call]')?.dataset.currentCall===c.body.id&&
      (send||c.result||offline||c.phase==='interrupted'))viewWatch(c);
   if(pendingWatch())pollTimer=setTimeout(syncWatch,backoff);
 }
}
function initMatchday(){
 if(!games.length){$('missing').hidden=false;$('matchday').hidden=true;return}
 calls=storedCalls();
 $('exitShot').onclick=()=>move(minute);
 $('changeFixture').onclick=$('fixtures').onclick=showMatches;
 $('info').onclick=$('source').onclick=method;
 $('saved').onclick=showMarks;
 $('minute').oninput=()=>move(+$('minute').value);
 $('half').onclick=()=>move(45);$('full').onclick=()=>move(endMinute());
 $('skip').onclick=()=>move(minute+10);$('rewind').onclick=()=>move(minute-10);
 function step(delta){
   clearTimeout(playingShot);const seq=sequence();
   eventId=seq[(seq.indexOf(eventId)+delta+seq.length)%seq.length];showEvent();
 }
 $('earlier').onclick=()=>step(1);$('later').onclick=()=>step(-1);
 $('bookmark').onclick=()=>{
  clearTimeout(playingShot);if(!eventId)return;
  if(marks.some(m=>m.eventId===eventId))marks=marks.filter(m=>m.eventId!==eventId);
  else marks.unshift({match:game.id,side,minute,eventId,shotId});
  marks=marks.slice(0,60);if(!write('marks',marks))$('cacheLabel').textContent='Saved in this tab only';
  showEvent();
 };
 document.addEventListener('click',ev=>{
  const btn=ev.target.closest('button');
  if(!btn||btn.disabled)return;
  const d=btn.dataset;
  if(d.chance)showChance(d.chance);
  if(d.game){closeDialog();switchGame(gameById(+d.game))}
  if(d.side!==undefined)chooseSide(+d.side);
  if(d.mark!==undefined){const m=marks[+d.mark];closeDialog();switchGame(gameById(m.match),m)}
  if(d.jump!==undefined){closeDialog();move(+d.jump)}
  if(d.vote)lockVote(d.vote==='yes');
  if(d.day==='method')method();
  if(d.day==='games')showMatches();
  if(d.day==='moments')showMoments();
  if(d.day==='catchup')catchUp();
  if(d.day==='shots')shotList();
  if(d.day==='example'){closeDialog();clearTimeout(playingShot);shotId=null;eventId=report().evidence;showEvent();pitch.scrollIntoView({block:'nearest'})}
  if(d.day==='predict')predict();
  if(d.day==='eight'){move(80);predict()}
 });
 window.addEventListener('online',syncWatch);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncWatch()});
 switchGame(savedGame);syncWatch();
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})
   .then(()=>navigator.serviceWorker.ready).then(()=>{$('cacheLabel').textContent='Replay saved offline'}).catch(()=>{});
}
initMatchday();
