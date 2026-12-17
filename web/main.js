'use strict';
const $=id=>document.getElementById(id);
const icons={wifi:'M2 8q10-9 20 0M5 12q7-6 14 0M8.5 16q3.5-3 7 0M12 20h.01',off:'M2 2l20 20M2 8q1-1 3-2M9 4q7-1 13 4M5 12q3-3 5-2M16 10q1 0 3 2M8 16q4-3 7 0M12 20h.01',audio:'M3 9v6h4l5 4V5L7 9H3z M16 8q4 4 0 8M19 5q7 7 0 14',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14M12 17h.01',down:'m6 9 6 6 6-6',x:'M6 6l12 12M18 6 6 18',trophy:'M7 3h10v6a5 5 0 0 1-10 0V3M7 5H3q0 6 4 6M17 5h4q0 6-4 6M12 14v6m-4 1h8',pitch:'M2 4h20v16H2zM12 4v16M2 9h3v6H2m20-6h-3v6h3M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3',coach:'M3 10v4m4-8v12m5-16v20m5-15v10m4-8v6',right:'M4 12h16m-6-6 6 6-6 6',switch:'M3 8h17l-4-4M21 16H4l4 4',bolt:'M14 2 3 14h8l-1 8 11-13h-8z',check:'m5 12 5 5L20 6',shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',play:'M7 4v16l13-8z',pause:'M8 5v14M16 5v14',prev:'M6 5v14m13-14v14L8 12z',next:'M18 5v14M5 5v14l11-7z',again:'M4 5v6h6 M4 11a8.5 8.5 0 1 1 1.5 6',external:'M6 18 18 6M7 6h11v11',eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'};
const ic=(id,w=18)=>`<i aria-hidden="true"><svg width="${w}" height="${w}" viewBox="0 0 24 24"><path d="${icons[id]}" fill="${id==='play'?'currentColor':'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg></i>`;
document.querySelectorAll('[data-icon]').forEach(x=>x.outerHTML=ic(x.dataset.icon,x.dataset.icon==='down'?14:18));
const sec=n=>String(n).padStart(2,'0');
const time=n=>sec(Math.floor(n/60))+':'+sec(n%60);
const outcome=e=>({Goal:'Goal',Blocked:'Blocked','Off T':'Off target',Wayward:'Off target',Post:'Woodwork',Saved:'Saved'}[e.outcome]||'Shot');
const shirt=n=>`<svg class="jersey" viewBox="0 0 40 38" aria-hidden="true"><path d="M13 3 4 7 1 16l7 3 2-3v19h20V16l2 3 7-3-3-9-9-4q-7 8-14 0Z" fill="#de3043" stroke="#f76067" stroke-width="1.2"/><path d="m3 16 5 2m24 0 5-2M13 3q7 9 14 0" stroke="#ffbe69" stroke-width="2" fill="none"/><text x="20" y="26" font-size="14" text-anchor="middle" font-weight="800" fill="#fff">${n}</text></svg>`;
const display={Olmo:'Olmo stays near England’s goal. If the white shirts chase Ruiz, who stays with Olmo?',Ruiz:'Ruiz moves closer to his own goal. Can he still get forward into the stripes?',Morata:'Morata can move back to get the ball. Will a defender follow and leave a gap?'};
let state,chosen='',chaos=true,after=true,mode='',index=0,playing=false,interval,showing='',speech=false,latest='',waiting=false,failed=0,lastKey='',version=0;
const sessionKey='offball.v1';
const replayID=id=>typeof id==='string'&&/^offball-[0-9a-f]{32}$/.test(id);

// The active replay and simulated connection belong to this tab. Durable votes are
// addressed by their request ID, so clearing one cannot clear another tab's choice.
function saved(){
 try{
  const id=sessionStorage.getItem(sessionKey);
  if(id!==null)return replayID(id)?id:'';
  // One-time upgrade from the v2 single replay store.
  const outbox=JSON.parse(localStorage.getItem('ob2.outbox')||'null');
  const old=outbox?.id||localStorage.getItem(sessionKey);
  if(!replayID(old))return '';
  for(const name of ['outbox','snapshot','lesson']){
   const value=JSON.parse(localStorage.getItem('ob2.'+name)||'null');
   if((name==='snapshot'?value?.session?.id:value?.id)===old)
    localStorage.setItem('ob3.'+old+'.'+name,JSON.stringify(value));
  }
  if(localStorage.getItem('ob2.paused')==='true')sessionStorage.setItem('ob3.paused','true');
  sessionStorage.setItem(sessionKey,old);
  for(const name of ['outbox','snapshot','lesson','paused'])localStorage.removeItem('ob2.'+name);
  localStorage.removeItem(sessionKey);
  return old;
 }catch{return ''}
}
function remember(id){
 try{sessionStorage.setItem(sessionKey,id)}catch{}
}
let key=saved();
const session=()=>state?.session;
const done=()=>session()?.phase==='done';
const interrupted=()=>session()?.phase==='interrupted';
function flag(msg=''){$('warning').textContent=msg;$('warning').hidden=!msg}
function status(){
 const healthy=state?.pid&&!failed&&!paused;
 $('status').style.setProperty('--led',healthy?'var(--mint)':'var(--amber)');
 $('status').setAttribute('aria-label',healthy?'Temporal history':paused||failed?'Last saved history':'Worker offline history');
 $('statusText').textContent=paused||failed?'Last saved':healthy?'Temporal':'Worker offline';
}
function voice(msg,force=false){
 if(!window.speechSynthesis||!speech||!msg||(!force&&msg===latest))return;
 latest=msg; speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(msg);u.lang='en-GB';u.rate=1.03;
 const local=speechSynthesis.getVoices().filter(v=>v.localService&&v.lang.startsWith('en'));
 if(local.length)u.voice=local.find(v=>v.lang==='en-GB')||local[0];
 u.onerror=()=>{speech=false;$('audio').innerHTML=ic('audio')};
 u.onend=()=>{if(!speechSynthesis.speaking){speech=false;$('audio').innerHTML=ic('audio')}};
 speechSynthesis.speak(u);
}
function narration(){return [...$('coach').querySelectorAll('h1,p')].slice(0,2).map(n=>n.textContent).join('. ')}
$('audio').hidden=!window.speechSynthesis;
$('audio').onclick=()=>{speech=!speech;$('audio').innerHTML=ic(speech?'pause':'audio');if(speech)voice(narration(),true);else speechSynthesis.cancel()};
const eye=t=>`<div class="eyebrow">${ic('coach',20)}${t}</div>`;
function showChoice(name,fromBoard){
 chosen=name;choices();board();
 const button=document.querySelector('[data-pick="'+name+'"]');
 button?.focus({preventScroll:true});
 const action=document.querySelector('[data-act="start"]');
 if(action?.getBoundingClientRect && window.innerWidth<=900 &&
    (fromBoard || action.getBoundingClientRect().bottom>window.innerHeight-12)){
   action.scrollIntoView({block:'nearest',behavior:reduced?'instant':'smooth'});
 }
}
function choices(){
 const list=['Ruiz','Olmo','Morata'].map(n=>`<button class="pick ${n===chosen?'selected':''}" data-pick="${n}" aria-label="${person[n][0]}, ${person[n][2]}, ${state.base[n]} passes received in the zone before half-time" aria-pressed="${n===chosen}">${shirt(person[n][1])}<span class="name"><strong><span class="forename">${person[n][0].split(" ")[0]} </span>${n}</strong><small>${person[n][2]}</small></span><span class="prev">${state.base[n]}<span class="mobile-count"> passes</span></span><span class="ring"></span></button>`).join('');
 const rest=typeof resumeSaved==='function'?savedChoices():[];
 const recover=rest.length?'<button class="link" data-act="recover">Resume saved replay'+(rest.length>1?'s':'')+'</button>':'';
 $('coach').innerHTML=eye('Half-time challenge · 15 sec replay')+`<div class="row intro-question"><h1>Who finds space?</h1><button aria-label="How to play" class="link quick-guide" data-act="guide">How to play</button></div>
 <p>Rodri goes off. Ruiz moves back. Which of these three gets the most passes in the <b>striped area</b> over the next 15 minutes?</p>
 <div class="choices"><div class="row smallcaps"><span>Pick one</span><span>Zone passes · 30′–45′</span></div><div class="list">${list}</div></div>
 <button class="primary" data-act="start" ${waiting||!chosen?'disabled':''}>${!chosen?'Choose a player above':waiting?'Locking your call…':'Lock in '+chosen+' '+ic('right',20)}</button>${recover}`;
}
function film(){
 if(lessonMode)return lessonData.frames;
 if(!done())return [];
 if(mode==='goal')return state.clips.filter(e=>e.t>=2762&&e.t<=2769);
 if(mode==='move')return state.clips.filter(e=>e.t>=2889&&e.t<=2899);
 if(mode==='passes')return state.clips.filter(e=>session().result.hits.some(h=>h.id===e.id));
 return [];
}
const lessons={
 move:['Le Normand skips England’s midfield and finds Morata on the right.','Morata sets the ball back. Watch the space inside Carvajal.','There’s Olmo. Carvajal finds him in the middle, facing goal.','Olmo gives it to Williams. Keep your eyes on the passer.','Williams returns the pass. Olmo has moved into the box.','Olmo shoots wide. Two central receptions in four seconds created this chance.'],
 goal:['Ruiz stays deep and releases Carvajal on the right.','Carvajal sends Yamal forward. Look across to the far side.','Yamal draws attention inside. Williams is now the outlet on the left.','Williams finishes across Pickford. Spain lead 1–0.']
};
function stopFilm(){clearTimeout(interval);playing=false}
function startFilm(){
 clearTimeout(interval);const all=film(); if(!all.length)return;
 if(index>=all.length-1)index=0;
 playing=true;board();
 const tick=()=>{if(!playing)return;index++;if(index>=film().length-1)stopFilm();board();if(playing)interval=setTimeout(tick,2200)};
 interval=setTimeout(tick,2200);
}
function board(){
 if(lessonMode){drawLesson();return}
 const s=session(),locked=!!s, clips=film(), e=clips[index];
 const running=locked&&!done(), screen=running?(state.highlight||state.clips.at(-1)):e;
 const label=running?'Match replay':e?'Event replay':window.innerWidth<=620?'Replay · 15s':'Tactical board';
 $('boardLabel').textContent=label;
 $('mode').innerHTML=running?`<span class="smallcaps" style="padding:6px 9px">45′ → 60′</span>`:done()?
 [['move','Olmo'],['goal','Goal'],['passes','Passes']].map(([k,n])=>`<button data-film="${k}" class="${mode===k?'sel':''}">${n}</button>`).join(''):
 `<button data-view="before" class="${!after?'sel':''}" aria-pressed="${!after}">First half</button><button data-view="after" class="${after?'sel':''}" aria-pressed="${after}">Second half</button>`;
 if(screen)drawFrame(screen);else drawShape(after,chosen);
 let text='';
 if(!locked){
   text=`<div class="row"><div class="legend"><span><b class="swatch" style="--sw:#f0404c"></b>Spain</span><span><b class="swatch"></b>England</span><span><b class="zone"></b>Target zone</span></div><span class="smallcaps">Illustration</span></div>
   <div class="cue"><button data-act="flip" aria-label="Compare formations">${ic('switch')}</button><span>${after?(display[chosen]||'Spain play in red and attack to the right. Pick a shirt.'):'Rodri sits behind Ruiz and Olmo. Choose Second half to see who moves.'}</span></div>`;
 }else if(running){
   text=`<div class="ticker">45′ <div class="track"><b style="width:${100*s.sent/15}%"></b></div>60′</div>
   <div class="row"><div class="cue"><span>${screen?time(screen.t)+' &nbsp; '+screen.who+(screen.to?' → '+screen.to:' · '+outcome(screen)):'Waiting for the first key action'}</span></div><span class="smallcaps">${state.read} events</span></div>`;
 }else if(e){
   const say=lessons[mode]?.[index]||e.who+' finds '+e.to+' inside the target zone.';
   text=`<div class="row"><div class="actions"><button class="step" data-act="prev" aria-label="Previous event">${ic('prev',15)}</button><button data-act="play" aria-label="${playing?'Pause':'Play'} replay" class="step main">${ic(playing?'pause':'play',17)}</button><button class="step" data-act="next" aria-label="Next event">${ic('next',15)}</button></div>
    <div class="framebar">${clips.map((a,i)=>`<button aria-label="Event ${i+1} at ${time(a.t)}" data-frame="${i}" class="${i<=index?'lit':''}"></button>`).join('')}</div><span class="smallcaps">${time(e.t)}</span></div>
   <div class="row"><div class="cue"><span>${say}</span></div><button data-act="source" aria-label="About these event snapshots" class="link">${ic('info',17)}</button></div>`;
 }
 $('lower').innerHTML=text;
}
function underway(s){
 const down=!state.pid&&s.killed;
 const headline=s.problem?'Reconnecting…':down?'Your pick is safe.':s.after?'Catching up.':s.phase==='checking'?'Checking the call…':'Watch the gap.';
 const reason=down?'Crash test in progress. We stopped the coach worker. Temporal is still saving the match.':s.after?'A new worker is running. Temporal can replay the missed minutes so your pick still counts.':'If England follow Ruiz back, Olmo could have room to receive the ball behind them.';
 $('coach').innerHTML=eye('Call locked · 45:00')+`<h1>${headline}</h1><p>${reason}</p>
 <div class="block"><div class="row"><b>Your pick</b><b>Coach’s pick</b></div><div class="row item"><div class="row">${shirt(person[s.pick][1])}<b>${s.pick}</b><span class="smallcaps" style="margin:auto">/</span><b>Olmo</b>${shirt(10)}</div></div>
 <div class="item"><div class="blockhead"><span class="${down?'amber':''}">${down?'Worker stopped':state.pid?'Worker '+state.pid:'Starting worker'}</span><span class="smallcaps">${s.sent}/15 MIN</span></div>
 <div class="track"><b style="width:${s.sent*100/15}%"></b></div>
 <p>${down?s.down+' match minute'+(s.down===1?'':'s')+' accepted while offline.':s.phase==='checking'?'Comparing the debrief with Temporal history.':s.chaos&&!s.killed?'Crash test at 48′. Your pick is already saved.':'Checking completed passes into the zone.'}</p></div></div>
 <button data-act="proof" class="secondary">${ic('eye')}View workflow</button>`;
}
function result(s){
 const r=s.result,win=r.winner;
 let title=r.fanRight?'You read it.':win==='Olmo'?'Olmo found it.':win?win+' led.':'A split decision.';
 const hint={Ruiz:'Ruiz still received 16 passes, but only one in the zone. He had six there before the break.',Morata:'Morata got three, but Olmo found the space behind him.',Olmo:'Olmo doubled his count from two to four.'};
 let summary=win==='Olmo'?hint[s.pick]+' <b>Watch Olmo after he passes.</b> Does he stop or keep running?':'See how the movement changed the next pass.';
 const compare=r.receptions?.length?'<button class="showMap" data-act="map">Pass map '+ic('right',14)+'</button>':'<span>45′–60′</span>';
 const rows=Object.keys(r.counts).sort((a,b)=>r.counts[b]-r.counts[a]).map(n=>`<div class="res ${n===win?'top':''}">${shirt(person[n][1])}<div class="name"><div class="row"><strong>${n}</strong><small>${[n===s.pick?'You':'',n===s.coach?'Coach':''].filter(Boolean).join(' + ')}</small></div><div class="track"><b style="width:${100*r.counts[n]/Math.max(1,...Object.values(r.counts))}%"></b></div></div><span class="count" aria-label="${state.base[n]} before, ${r.counts[n]} after"><span class="then">${state.base[n]} → </span>${r.counts[n]}</span></div>`).join('');
 $('coach').innerHTML=eye('The debrief · 60:00')+`<h1>${title}</h1><p>${summary}</p><div class="block"><div class="row smallcaps"><span>Zone passes · Before → After</span>${compare}</div>${rows}</div>
 <button class="primary" data-act="watch">${ic('play',16)}Watch the move</button>
 ${state.build==='2'?'<button class="secondary follow" data-act="lesson">Test yourself at 85′ →</button>':''}
 <div class="row"><button class="link" data-act="proof">${ic('shield',16)}View proof</button><button class="quiet" data-act="reset">${ic('again',16)}Play again</button></div>`;
}
function interruptedView(s){
 const reasons={
  missing_run:'This replay is missing from local history.',
  workflow_closed:'The workflow closed before the coach could finish.',
  receipt_mismatch:'The saved debrief could not be verified.',
  history_mismatch:'The recorded match and workflow history disagree.',
  pick_locked:'Another choice was already locked for this replay.',
  invalid_pick:'The service could not accept this choice.'
 };
 const reason=reasons[s.failureCode]||'This replay could not be verified.';
 $('phase').textContent='Interrupted';
 $('coach').innerHTML=eye('Replay interrupted')+'<h1>Let’s try again.</h1><p>'+reason+
  ' No result was awarded.</p><button class="primary" data-act="reset">'+ic('again')+
  'Start a fresh replay</button>'+(s.run?'<button class="link" data-act="proof">View history</button>':'');
}
function draw(){
 status();

 const s=session();
 const hash=JSON.stringify([state.build,s?.id,s?.sent,s?.phase,state.pid,s?.problem,s?.logs.length]);
 if(hash===lastKey)return;
 lastKey=hash;
 if(s){chosen=s.pick;chaos=s.chaos}
 $('home').textContent=state.score[0];$('away').textContent=state.score[1];
 $('phase').textContent=!s?'Half-time':done()?'Debrief':'Replay';
 $('clock').textContent=time((45+(s?.sent||0))*60);
 if(!s)choices();else if(interrupted())interruptedView(s);else if(!done())underway(s);else if(lessonMode){drawLesson();return}else{mode='move';index=0;result(s)}
 board();
 $('evidence').innerHTML=!s||interrupted()?'':`<div class="ledger ${!state.pid?'down':''}">${ic(done()?'shield':'bolt',24)}<div><strong>${done()?(s.down?'Same workflow · Worker '+s.before+' → '+s.after:'Workflow verified'):!state.pid?s.killed?'Crash test · match still running':'Worker offline · match still running':'Temporal event history'}</strong><p>${done()?`${s.down?s.down+' match minutes offline · ':''}${s.proof.signals} signals · ${s.result.duplicates} duplicate${s.result.duplicates===1?'':'s'} ignored · 1 debrief`:s.logs.at(-1).detail}</p></div></div>`;
 if(showing==='proof')modal('proof',false);
}
function modal(type,open=true){
 showing=type;
 const s=session();
 const tabs={
 guide:['How to play',`<div class="zone-guide">
 <p>Spain are in red, playing towards the right. At half-time, one of their players comes off and Ruiz moves closer to his own goal.</p>
 <div class="example-board">
 <svg viewBox="0 0 420 202" role="img" aria-label="Two example passes. Only the lower one ends inside the striped area and counts.">
 <defs>
 <pattern id="sample-stripes" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="3" height="9" fill="#d1ff61" opacity=".14"/></pattern>
 </defs>
 <rect width="420" height="202" fill="#164731"/>
 <g fill="none" stroke="#f2fff981" stroke-width="1.4"><path d="M-1 9h409v184H-1M134 9v184M408 40h-83v122h83M408 71h-26v60h26"/><circle cx="134" cy="101" r="35"/></g>
 <rect x="134" y="55" width="274" height="92" fill="#c4fb5920"/>
 <rect x="134" y="55" width="274" height="92" stroke="#c4fb59" stroke-dasharray="5 4" fill="url(#sample-stripes)"/>
 <g stroke="white" stroke-width="2.4" fill="#f03143">
 <path d="M57 133L206 32M55 160L245 111" fill="none"/>
 <circle cx="57" cy="133" r="9"/><circle cx="55" cy="160" r="9"/>
 <circle cx="206" cy="32" r="9"/><circle cx="245" cy="111" r="9"/></g>
 <g fill="white"><path d="M194 40l-8 1 5 7Z"/><path d="M232 114l-8 -2 2 8Z"/></g>
 <circle cx="245" cy="111" r="15" fill="none" stroke="#c4fb59" stroke-width="2"/>
 <g font-size="17" font-weight="650"><rect x="224" y="17" width="88" height="29" rx="6" fill="#0b1d18"/><text x="268" y="38" text-anchor="middle" fill="white">Outside</text><rect x="268" y="96" width="82" height="29" rx="6" fill="#c4fb59"/><text x="309" y="117" text-anchor="middle" fill="#0b1d18">Counts</text></g></svg></div>
 <p><b>Only the end of the pass counts.</b> A player scores one point each time a team-mate passes to them inside the stripes.</p>
 <p>Pick who’ll get the most in the next 15 minutes. The numbers show the previous 15. Lock in to watch the replay in about 15 seconds.</p></div>
 <button class="primary" data-act="close">Got it</button>`],
 source:['About this replay',`<p><b>Spain v England · EURO 2024 final</b><br>14 July 2024, Berlin. A historical replay using <a href="https://github.com/hudl/open-data" target="_blank" rel="noopener">StatsBomb Open Data</a> match 3943043. The clock advances in one-minute batches.</p><p>Opening formations are tactical illustrations based on <a href="https://www.uefa.com/uefaeuro/history/news/028f-1b61d5b4684d-b749da0e172a-1000--spain-2-1-england-uefa-euro-2024-final-analysis/" target="_blank" rel="noopener">UEFA’s technical review</a>. Olmo is a pre-written coaching hypothesis for this replay. The app calculates the result as the events arrive.</p>
 <p>Each reception is a completed Spain pass to one of the three candidates ending in England’s half, inside the middle 50% of pitch width. A reception here can still happen under pressure.</p>
 <p>Arrows join recorded start and end coordinates. Dots are players visible in a StatsBomb 360 snapshot. The dashed boundary marks camera coverage. Without a snapshot only the event is shown. The animated ball illustrates the pass direction.</p>`],
 testinfo:['The worker crash test',`<p>When enabled, OFFBALL stops its own coach worker after three match minutes. The feed and local Temporal service keep running. The feed also sends one minute twice.</p><p>A new worker starts after six more minutes. The result is released only once the stored debrief and Temporal workflow agree. Open the Temporal button to inspect the history.</p><p>Only this demo’s worker is stopped. Turn the switch off for an uninterrupted replay.</p><button class="primary" data-act="close">Understood</button>`]
 };
 if(type==='proof'){
 const settings=!s&&!pending?` <div class="toggle"><button data-act="testinfo" class="link">${ic('bolt',16)}Worker crash test ${ic('info',14)}</button>
 <button aria-label="Worker crash test" role="switch" data-act="chaos" aria-checked="${chaos}"><span class="switch"></span></button></div>
`:'';
 tabs.proof=['Temporal history',settings+showRecovery(s)];

 }
 const live=type==='proof'&&!open;
 const wasExpanded=live?$('content').querySelector('details.history[open]'):null;
 const previousScroll=wasExpanded?.querySelector('.log')?.scrollTop||0;
 $('title').textContent=tabs[type][0];$('content').innerHTML=tabs[type][1];
 if(wasExpanded){
   const next=$('content').querySelector('details.history');
   if(next){next.open=true;next.querySelector('.log').scrollTop=previousScroll}
 }
 if(open&&!$('modal').open)$('modal').showModal();
 if(open)$('modal').scrollTop=0;
}
$('guide').onclick=()=>modal('guide');
$('status').onclick=()=>modal('proof');
$('source').onclick=()=>modal('source');
$('close').onclick=()=>$('modal').close();
$('modal').onclose=()=>showing='';
$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').close()};
const tabMemory=new Map();
function storagePath(name,id){
 if(name==='paused')return 'ob3.paused';
 if(name==='deep'||name==='kickoff')return 'ob2.'+name;
 return replayID(id)?'ob3.'+id+'.'+name:null;
}
const tabLocal=name=>['paused','lessonFrame','lessonHidden'].includes(name);
const vault={
 get(name,id=key){
  const path=storagePath(name,id);
  if(!path)return null;
  if(tabMemory.has(path))return tabMemory.get(path);
  try{
   const store=tabLocal(name)?sessionStorage:localStorage;
   return JSON.parse(store.getItem(path)||'null');
  }catch{return null}
 },
 set(name,value,id=key){
  const path=storagePath(name,id);
  if(!path)return false;
  try{
   const store=tabLocal(name)?sessionStorage:localStorage;
   if(value===null)store.removeItem(path);
   else store.setItem(path,JSON.stringify(value));
   tabMemory.delete(path);
   return true;
  }catch{tabMemory.set(path,value);return false}
 }
};
function validPick(pick,id){
 return replayID(id)&&pick?.id===id&&Object.hasOwn(person,pick.pick)&&typeof pick.chaos==='boolean';
}
function savedChoices(){
 const ids=new Set();
 try{
  for(let i=0;i<localStorage.length;i++){
   const match=/^ob3\.(offball-[0-9a-f]{32})\.(outbox|snapshot|lesson)$/.exec(localStorage.key(i));
   if(match&&match[1]!==key)ids.add(match[1]);
  }
 }catch{}
 return [...ids].map(id=>{
  const vote=vault.get('outbox',id),s=vault.get('snapshot',id)?.session;
  if(validPick(vote,id))return {id,pick:vote.pick,detail:'Pending pick'};
  if(!s||s.id!==id||!Object.hasOwn(person,s.pick))return null;
  const lesson=vault.get('lesson',id);
  if(lesson?.pending)return {id,pick:s.pick,detail:'Pending follow-up'};
  if(s.phase==='done')return {id,pick:s.pick,detail:lesson?.data?'Saved follow-up':'Saved debrief'};
  if(s.phase==='interrupted')return null;
  return {id,pick:s.pick,detail:'Replay at '+(45+s.sent)+'′'};
 }).filter(Boolean);
}
let pending=vault.get('outbox'),paused=!!vault.get('paused'),timer,offlineReady=false;
if(!validPick(pending,key))pending=null;
let lessonMode=false,lessonData=null,lessonBusy=false,lessonRetry,askSeq=0;
let syncing=0;
const requests=new Set();
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready)
 .then(()=>{offlineReady=true;$('link').title='Offline files ready · test a lost connection'}).catch(()=>{offlineReady=false});
}
async function request(path,body){
 if(paused)throw Error('Feed disconnected');
 const ctr=new AbortController(),cancel=setTimeout(()=>ctr.abort(),path==='/api/ask'?6000:5500);
 requests.add(ctr);
 try{
  const r=await fetch(path,{cache:'no-store',signal:ctr.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Offball':'1'},body:JSON.stringify(body)}:{})});
  if(!r.ok){
   const message=await r.text();
   let detail={};
   try{detail=JSON.parse(message)}catch{}
   const busy=r.status===409&&(detail.code==='busy'||/already running/i.test(message));
   const retry=detail.retryable??(busy||r.status===408||r.status===429||r.status>=500);
   throw Object.assign(new Error('HTTP '+r.status),{code:r.status,reason:detail.code,retryable:retry});
  }
  return r.status===204?null:await r.json();
 }finally{clearTimeout(cancel);requests.delete(ctr)}
}
function schedule(delay){clearTimeout(timer);if(!paused)timer=setTimeout(sync,delay)}
function network(){
 const offline=paused||failed>0;
 $('link').classList.toggle('cut',offline);
 $('link').innerHTML=ic(offline?'off':'wifi',17)+(offline?'<span>Reconnect</span>':'');
 $('link').setAttribute('aria-label',offline?'Reconnect':'Test connection loss');
 if(offline||pending){
   flag(pending?(pending.persisted?'Pick saved on this device. ':'Pick waiting in this tab. ')+(paused?'Reconnect to submit.':'Waiting for confirmation…'):
     (paused?'Feed paused on this device. ':'Connection lost. ')+(session()?'Showing the last saved minute.':'Tactical board available offline.'));
 }else flag();
 status();
}
function kickoff(){
 return vault.get('kickoff')||{base:{Ruiz:6,Olmo:2,Morata:2},session:null,score:[0,0],clips:[]};
}
function accept(s){
 failed=0;waiting=false;
 if(s){
  if(!key&&s.session){
   // An unscoped state request may return a different tab's running replay.
   // Keep this fan on the opening board until they explicitly choose to rejoin.
   state={...kickoff(),base:s.base,build:s.build,pid:s.pid,rev:null};
  }else{
   state=s;
   if(session())vault.set('snapshot',s);
   else vault.set('kickoff',s);
  }
 }
 if(!state)return;
 network();draw();
 if(!done()&&!interrupted())schedule(session()?520:15000);
 const savedLesson=vault.get('lesson');
 if(done()&&savedLesson?.id===key&&savedLesson.pending&&!lessonBusy)startLesson(savedLesson.pick,true);
}
function closedConnection(){
 waiting=false;failed++;network();
 if(pending)queued();
 if(!state){state=kickoff();draw()}
 schedule(Math.min(8000,600*2**Math.min(4,failed-1)));
}
function queued(){
 chosen=pending.pick;chaos=pending.chaos;after=true;
 if(!state)state=kickoff();
 board();
 $('coach').innerHTML=eye('Pending confirmation')+'<h1>'+chosen+' selected.</h1><p>'+
  (pending.persisted?'Your pick is stored on this device.':'Keep this tab open to retain your pick.')+
  ' The same request will be retried when you reconnect.</p><div class="item"><div class="row">'+shirt(no[chosen])+
  '<b>'+person[chosen][0]+'</b><span class="smallcaps">45′</span></div><p>No score will be shown until Temporal confirms the call.</p></div><button class="primary" data-act="resume">Reconnect & send '+ic('right')+'</button>';
}
function clearPending(){
 const saved=vault.get('outbox');
 if(saved?.id===pending.id&&saved.pick===pending.pick&&saved.chaos===pending.chaos)vault.set('outbox',null);
 pending=null;
}
function decline(code){
 const pick=pending?.pick||session()?.pick||'Olmo';
 if(pending)clearPending();
 const s={id:key,phase:'interrupted',failureCode:code,sent:0,pick,logs:[],chaos,proof:null,result:null};
 lessonMode=false;lessonData=null;stopFilm();
 vault.set('lesson',null);
 lastKey='';
 accept({...kickoff(),pid:null,rev:null,read:0,session:s});
}
async function sync(){
 if(paused||waiting||lessonBusy||interrupted()||(syncing!==0&&syncing===version))return;
 clearTimeout(timer);
 const round=++version;
 syncing=round;
 try{
  if(pending){
   const {id,pick,chaos}=pending;
   const response=await request('/api/start',{id,pick,chaos});
   if(round!==version)return;
   if(response?.session?.id!==id||response.session.pick!==pick)throw Error('Unconfirmed replay');
   clearPending();lastKey='';accept(response);return;
  }
  const params=new URLSearchParams();
  if(key)params.set('id',key);
  if(state?.rev&&!failed&&(state?.session?.id||'')===key)params.set('rev',state.rev);
  const r=await request('/api/state?'+params);
  if(round!==version)return;
  if(r&&key&&r.session?.id!==key)throw Error('Unexpected replay');
  accept(r);
 }catch(err){
  if(round!==version)return;
  if(err.code===409&&pending&&err.retryable){
   queued();flag('Another replay is in progress. Your pick will follow when it finishes.');schedule(1800);return;
  }
  if(err.retryable===false){
   if(err.code===404&&done()){
    if(vault.get('lesson')?.pending){lessonUnavailable();return}
    flag('This debrief is saved on your device. The original workflow is unavailable.');return;
   }
   decline(err.code===409?'pick_locked':err.code===404?'missing_run':'invalid_pick');return;
  }
  closedConnection();
 }finally{if(syncing===round)syncing=0}
}
function resumeSaved(id){
 if(key||pending||!replayID(id)||!savedChoices().some(x=>x.id===id))return;
 stopFilm();version++;clearTimeout(timer);
 key=id;remember(key);lastKey='';
 const savedVote=vault.get('outbox');
 pending=validPick(savedVote,key)?savedVote:null;
 $('modal').close();
 boot();
}
function begin(){
 if(waiting||pending||session()||key||!chosen)return;
 version++;clearTimeout(timer);
 key='offball-'+crypto.randomUUID().replaceAll('-','');
 pending={id:key,pick:chosen,chaos};
 pending.persisted=vault.set('outbox',{...pending,persisted:true});
 remember(key);network();queued();
 if(!paused)sync();
}
function resetMatch(){
 if(lessonBusy||(vault.get('lesson')?.pending&&vault.get('lesson').pick)){
  flag('Reconnect to confirm your saved follow-up before starting again.');return;
 }
 stopFilm();version++;clearTimeout(timer);clearTimeout(lessonRetry);
 if(done()||interrupted()){
  for(const name of ['lesson','snapshot','lessonFrame','lessonHidden'])vault.set(name,null);
 }
 lastKey='';key='';remember('');after=true;mode='';chosen='';lessonMode=false;lessonData=null;
 if(window.speechSynthesis)speechSynthesis.cancel();
 state=kickoff();
 draw();network();if(!paused)sync();window.scrollTo({top:0});
}
function reconnect(){
 paused=false;vault.set('paused',null);failed=0;network();sync();
}
function cut(){
 paused=true;version++;clearTimeout(timer);clearTimeout(lessonRetry);vault.set('paused',true);
 if(playing){stopFilm();board()}
 for(const request of requests)request.abort();
 if(pending)queued();network();$('modal').close();
}
function boot(){
 const snapshot=vault.get('snapshot');
 if(pending){state=kickoff();queued()}
 else if(key&&snapshot?.session?.id===key){
  state=snapshot;draw();
  // Do not wait for an API call to fail before showing the saved second read.
  if(done())restoreLesson();
 }else if(key){
  state=kickoff();board();
  $('coach').innerHTML=eye('Reconnecting')+'<h1>Restoring your pick…</h1><p>Waiting for the saved replay.</p><button class="primary" data-act="resume">Reconnect</button>';
 }else{state=kickoff();draw()}
 network();
 if(!paused)sync();
}
document.addEventListener('click',evt=>{
 const player=evt.target.closest('[data-player]')?.dataset.player;
 if(player&&person[player]&&!session()&&!pending&&!key){showChoice(player,true);return}
 const b=evt.target.closest('button');if(!b||b.disabled)return;
 const {pick,act,view,film:clip,frame}=b.dataset;
 if(pick&&!session()&&!waiting&&!pending&&!key){showChoice(pick,false);return}
 if(view||act==='flip'){
   after=view?view==='after':!after;board();
   document.querySelector('[data-view="'+(after?'after':'before')+'"]')?.focus({preventScroll:true});return
 }
 if(clip){stopFilm();index=0;mode=clip;board();return}
 if(frame!==undefined&&Number.isInteger(+frame)&&+frame>=0&&+frame<film().length){stopFilm();index=+frame;board();return}
 switch(act){
 case 'recover':pop('recover','Saved replays',savedChoices().map(x=>'<button class="secondary" data-act="restore" data-id="'+x.id+'">'+x.pick+' · '+x.detail+'</button>').join('')||'<p>These picks were already confirmed.</p>');break;
 case 'restore':resumeSaved(b.dataset.id);break;
 case 'close':$('modal').close();break;
 case 'guide':case 'source':case 'proof':case 'testinfo':modal(act);break;
 case 'chaos':if(!waiting){chaos=!chaos;b.setAttribute('aria-checked',chaos)}break;
 case 'start':begin();break;
 case 'map':receptionMap();$('pitch').scrollIntoView({block:'nearest',behavior:reduced?'instant':'smooth'});break;
 case 'watch':stopFilm();mode='move';index=0;startFilm();$('pitch').scrollIntoView({block:'nearest',behavior:reduced?'instant':'smooth'});break;
 case 'play':if(playing){stopFilm();board()}else startFilm();break;
 case 'prev':case 'next':stopFilm();index=(index+(act==='next'?1:-1)+film().length)%film().length;board();break;
 case 'reset':resetMatch();break;
 }
});
$('link').onclick=disconnectPrompt;
$('ask').onclick=openCoach;
window.addEventListener('online',()=>{if(!paused)sync()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){stopFilm();board()}else if(!document.hidden&&!paused&&(!done()||vault.get('lesson')?.pending))sync()});
boot();
