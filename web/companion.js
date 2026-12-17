'use strict';
const guide={
 run:['Watch the second movement','Watch what the passer does as soon as the ball leaves his boot.','If the defender turns to face the ball, the runner can cross his blind side. Follow the shirt that keeps accelerating.'],
 cross:['Why play it low?','A fast ball across the grass can reach the runner before the defenders turn.','Look for the gap between the back line and the goalkeeper. The cross and the run have to arrive together.'],
 stop:['How could England stop it?','One defender can close down the cross. A second needs to stay with the runner.','Pause just as the ball goes wide. The inside defender needs to see both the ball and the player moving past his shoulder.'],
 shape:['Why did Spain change shape?','Rodri went off at half-time. Ruiz dropped next to Zubimendi, leaving Olmo higher on his own.','Imagine England’s midfielders following those two back towards the ball. Look over their shoulders. That’s the gap Olmo can use.'],
 zone:['What counts as a reception?','We count completed passes to the three players that end inside the striped area.','It covers the middle half of the width in England’s half. A reception tells us where the ball went. The player may still have had a defender tight to him.'],
 press:['How could England respond?','One midfielder could stay close to Olmo instead of following Ruiz up the pitch.','The trade-off is time for Ruiz. Watch the nearest England midfielder when Spain play out. Does he step forward or guard the pass behind him?'],
 olmo:['Why watch Olmo?','He can stand behind England’s midfield while his team-mates draw the pressure.','After he plays a short pass wide, follow his next two steps. If his marker turns to the ball, he can dart into the box for the return.'],
 ruiz:['What changes for Ruiz?','Ruiz goes deeper to help Spain pass around the first England player who closes them down.','That can reduce his touches near goal while making him vital to the attack. A player can create room for someone else by moving away.'],
 morata:['What does Morata do?','Morata can come away from the centre-backs to receive a longer ball, then set it back to a team-mate.','If the defender follows him, another runner can attack the gap. If the defender stays, Morata has time to turn.'],
 injury:['Was it fatigue?','The log confirms Rodri’s injury substitution. It cannot tell us if England were tired.','These event snapshots cannot tell us who is tired or diagnose an injury. A slower press can also be a tactical choice. Watch the space it leaves.'],
 result:['Who gets the most passes?','You’ve got the previous 15 minutes. Pick a player and follow what happens next.','The verdict waits for all 15 match minutes, even if the connection drops.'],
 goal:['How did Spain score?','Watch the winger furthest away from the ball.','When defenders shift towards the near side they can lose sight of someone coming in on the far side.'],
 unknown:['Stay with this match','I can explain the half-time change, the press and the players in this move.','Try “Why is Ruiz deeper?” or “What could England change?”']
};
function localTopic(q){
 const words={injury:/fatigue|injur|hurt|tired|fitness|strain|exhaust/,zone:/zone|count|measur|shad|highlight/,goal:/score|goal|williams|yamal/,result:/won|winner|right|wrong|result|most|how many/,olmo:/olmo|number ten|#10|one.two|between the lines|pocket/,ruiz:/ruiz|fabi.n/,morata:/morata|striker/,press:/press|england|southgate|mark|defend|foden|close down|track the|shut down|screen the|pick up|deal with/,shape:/rodri|zubimendi|pivot|formation|midfield|chang|tactic|spain|half|shape/};
 return Object.keys(words).find(k=>words[k].test(q.toLowerCase()))||'unknown';
}
function pop(kind,title,body){
 showing=kind;$('title').textContent=title;$('content').innerHTML=body;
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
}
function disconnectPrompt(){
 if(paused||failed){reconnect();return}
 pop('disconnect','Try losing signal',`<p>Pause this tab’s connection to the match service. The worker and match feed keep running. Your Mac’s Wi-Fi stays on.</p>
 <div class="item"><div class="row"><b>Offline files</b><span class="smallcaps">${offlineReady?'Cached':'Not confirmed'}</span></div>
 <p>Lock a pick while disconnected, then reconnect. OFFBALL will submit it with the original ID. During a replay, reconnect to catch up.</p></div>
 <button class="primary" data-act="cut">Pause connection</button>`);
}
let responseTopic=null,answerSource,answerLink;
function openCoach(){
 ++askSeq; if(playing){stopFilm();board()}
 const suggestions=lessonMode?['Give me a hint','Why a low cross?','Can England stop it?']:
   session()?.phase==='playing'&&typeof MatchReads!=='undefined'?['What should I watch?','What does the worker do?','What if I lose signal?','What counts?']:
   done()&&typeof receptionLinks!=='undefined'?['Why did my pick '+(session().result.fanRight?'win?':'lose?'),'Who supplied '+session().pick+'?','How can Ruiz lead but lose?','How could England respond?']:
   typeof MatchReads!=='undefined'?['I’m new to football','What should I watch?','Why did Ruiz drop deeper?','What counts?']:
   ['Why did Ruiz drop deeper?','What counts?','Was it fatigue?'];
 pop('ask','Ask the coach',`<div id="answer"><p>${lessonMode?'Ask about the run, the cross or how England could stop it.':'Ask about Spain’s shape, a player or how England could respond.'}</p></div>
 <div class="chips">${suggestions.map(q=>`<button data-query="${q}">${q}</button>`).join('')}</div>
 <form id="question"><input id="askText" placeholder="Ask about this match" aria-label="Question about this match" autocomplete="off" maxlength="180" required><button aria-label="Send question">${ic('right')}</button></form>
 <div class="minitext">Some questions are saved locally in Temporal.</div>`);
 $('question').onsubmit=ev=>{ev.preventDefault();queryCoach($('askText').value.trim())};
}
function answer(topic,source,busy=false,href=''){
 if(showing!=='ask')return;
 if(!Object.hasOwn(guide,topic))topic='unknown';
 responseTopic=topic;answerSource=source;answerLink=href;
 let [title,short,detail]=guide[topic];
 if(done()&&topic==='result'){
  title='Olmo moved ahead';short='Four passes reached Olmo in the zone, three reached Morata and one reached Ruiz.';
  detail='Olmo played the ball to Williams, kept moving and received the return in the box. Those two receptions were four seconds apart.';
 }
 if(done()&&session().result.receptions&&topic==='ruiz'){
  title='Where did Ruiz go?';short='Ruiz received 16 passes, more than either of the others. Just one reached him in the target zone.';
  detail='Nine came in his own half. Look how often he helped move the ball forward from deep.';
 }
 if(done()&&topic==='goal'){
  title='How Williams scored';short='Yamal drew attention on Spain’s right and found Williams arriving from the other side.';
  detail='Watch Williams on the left as the ball goes to Carvajal. He keeps his width before attacking the gap.';
 }
 if(lessonMode&&topic==='run'&&lessonData.result&&index===lessonData.frames.length-1){
  title='The passer became the runner';short='At 85:53 Oyarzabal played wide. At 85:56 he scored from Cucurella’s return ball.';
  detail='The pass made the defender look outside. The run attacked the space inside.';
 }
 const deep=vault.get('deep');
 const route=source==='local'?'Qwen 3 · topic matched':source==='rule'?'Match guide · rule checked':source==='lesson'?'Coach’s notes':'Offline guide';
 $('answer').innerHTML=`<div class="eyebrow">${busy?'Reading your question…':route}</div><h2>${title}</h2><p>${short}</p>${deep?'<p>'+detail+'</p>':''}
 <div class="row"><button data-act="depth" class="link">${deep?'Keep it simple':'Go deeper'}</button>
 ${done()&&['goal','olmo','result'].includes(topic)?'<button data-act="showclip" class="link">Show me '+ic('play',13)+'</button>':''}
 ${done()&&session().result.receptions&&['zone','ruiz'].includes(topic)?'<button data-act="askmap" class="link">Pass map →</button>':''}
 ${href?'<a href="'+href+'" target="_blank" rel="noopener" class="minitext">Trace ↗</a>':''}</div>`;
}
function calculatedAnswer(result) {
 const box = $('answer');
 if (!box || showing !== 'ask') return;
 const rows = result.rows || [];
 const safeText = value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const data = rows.map(r => '<div><span>'+safeText(r.name)+'</span><b>'+
   (r.from === undefined ? '' : r.from+' → ')+r.n+'</b></div>').join('');
 box.innerHTML = '<div class="eyebrow">'+(result.kicker?safeText(result.kicker):rows.length?'Match data · Receptions':'Coach')+'</div>'+
   '<h2>'+safeText(result.title)+'</h2><p>'+safeText(result.short)+'</p>'+
   (data?'<div class="answer-facts">'+data+'</div>':'')+
   (result.caption?'<span class="minitext">'+safeText(result.caption)+'</span>':'')+
   (result.detail?'<details><summary>Check the timestamps</summary><p class="numbers"></p></details>':'')+
   (result.history?'<button class="link" data-act="proof">View Temporal history →</button>':'')+
   (result.area?'<button class="link" id="answerMap">Show pass map →</button>':'');
 if (result.detail) box.querySelector('.numbers').textContent = result.detail;
 const dialog=$('modal');
 if(dialog)dialog.scrollTop=0;
 if (result.area) $('answerMap').onclick = () => {
   if (vault.get('lesson')?.pending) return;
   $('modal').close();
   if (lessonMode) backToMatch();
   receptionMap(result.area, rows.length===1?rows[0].name:'');
 };
}

async function queryCoach(q){
 if(!q||showing!=='ask')return;
 const id=++askSeq;
 $('askText').value=q;
 const topic=localTopic(q);
 if(!lessonMode && state && typeof MatchReads!=='undefined'){
   const beforePoints=state.beforePoints||(typeof openingPoints==='undefined'?null:openingPoints);
   const links=typeof receptionLinks==='undefined'?null:receptionLinks;
   const measured=MatchReads.answer(q,{...state,beforePoints,links,selected:chosen});
   if(measured){calculatedAnswer(measured);return}
 }
 if(lessonMode&&topic!=='injury'){
   const idea=/stop|england|defen|mark|southgate|press/i.test(q)?'stop':/cross|wide|low|cucurella/i.test(q)?'cross':/hint|run|finish|score|goal|winner|oyarzabal|return|pass|who|why|next/i.test(q)?'run':'';
   if(idea){answer(idea,'lesson');return}
 }
 if(paused||failed||state?.build!=='2'){answer(topic,'guide');return}
 answer(topic,'guide',true);
 try{
  const r=await request('/api/ask',{text:q});
  if(id===askSeq)answer(r.source==='guide'&&r.topic==='unknown'?topic:r.topic,r.source,false,r.url);
 }catch{if(id===askSeq)answer(topic,'guide')}
}
function drawLesson(){
 const s=session(),data=lessonData,solved=data?.result;
 if(!s||!data)return;
 const shots=data.frames;
 vault.set('lessonFrame',index);
 const e=shots[index]||shots.at(-1);
 $('phase').textContent='The next read';$('home').textContent=+(e.t>=5156)+1;$('away').textContent='1';$('clock').textContent=time(e.t);
 $('boardLabel').textContent='Watch the runner';
 $('mode').innerHTML='<button data-act="back">← Debrief</button>';
 drawFrame(e);
 const subtitles=['Laporte finds Ruiz. Look beyond the ball.','Ruiz finds Olmo between the lines.','Olmo plays into the striker’s feet.','The ball goes wide. Look inside the big rectangle by the goal.','Cucurella crosses first time. The passer is now the runner.','Oyarzabal finishes. Spain lead 2–1.'];
 $('lower').innerHTML=`<div class="row"><div class="actions"><button class="step" data-act="prev" aria-label="Previous event">${ic('prev',15)}</button><button class="step main" data-act="play" aria-label="${playing?'Pause':'Play'} replay">${ic(playing?'pause':'play',17)}</button><button class="step" data-act="next" aria-label="Next event">${ic('next',15)}</button></div>
 <div class="framebar">${shots.map((a,i)=>`<button class="${i<=index?'lit':''}" aria-label="Action ${i+1}" data-frame="${i}"></button>`).join('')}</div><span class="smallcaps">${time(e.t)}</span></div><div class="cue">${subtitles[index]}</div>`;
 const rec=vault.get('lesson');
 const pendingPick=rec?.id===key&&rec.pending&&rec.pick;
 const revealing=solved&&index<shots.length-1;
 $('coach').innerHTML=!solved?eye('Second read · 85:53')+`<h1>Who attacks the gap?</h1><p>${s.result.fanRight?'It’s 1–1. This time the ball goes left. Look at the space between the centre-backs.':'Try one change. Follow the passer for two more steps after he releases it.'} Who gets Cucurella’s next pass?</p><div class="list">${['Olmo','Oyarzabal','Ruiz'].map(n=>`<button class="pick ${n===pendingPick?'selected':''}" data-read="${n}" ${pendingPick?'disabled':''}>${shirt(no[n])}<span class="name"><strong>${n}</strong></span>${ic('right')}</button>`).join('')}</div>
 <p class="minitext">${pendingPick?'Pick saved. Waiting for confirmation.':'Choose a player to reveal the move.'}</p><button class="secondary" data-act="back">Back to the first read</button>`:
 revealing?eye('Second read · '+time(e.t))+`<h1>Follow the runner.</h1><p>You chose ${solved.pick}. Watch the gap as the ball goes wide.</p><button class="secondary" data-frame="5">Show the finish</button>`:
 eye('Second read · 85:56')+`<h1>${solved.correct?(solved.previous?'Two for two.':'You spotted it.'):'Watch the passer.'}</h1>
 <p>Oyarzabal plays wide, then beats his marker to the return. Three seconds after his pass, he scores the winner.</p>
 <div class="item"><div class="row"><span>Your reads</span><b>${Number(solved.previous)+Number(solved.correct)} / 2</b></div>
 <p>${solved.correct?'Next time, watch how the defender reacts as the ball goes wide.':'Look at the passer’s first two steps after he releases the ball. Does he slow down or sprint into the box?'}</p></div>
 <button class="primary" data-act="rerun">${ic('play')}Watch the winner</button>
 <a class="secondary follow" href="/ground.html#follow-the-passer">Try it at your match →</a>
 <div class="row"><button class="link" data-act="back">First debrief</button><a href="${data.url}" rel="noopener" target="_blank" class="link">Decision history ↗</a></div>`;
 $('evidence').innerHTML='';
}
function restoreLesson(){
 const saved=vault.get('lesson');
 if(!done()||saved?.id!==key||!saved.data?.frames?.length||vault.get('lessonHidden'))return false;
 stopFilm();lessonMode=true;lessonData=saved.data;
 const position=vault.get('lessonFrame'),length=lessonData.frames.length;
 index=Number.isInteger(position)&&position>=0&&position<length?position:Math.min(3,length-1);
 drawLesson();
 return true;
}
function lessonUnavailable(){
 clearTimeout(lessonRetry);
 vault.set('lesson',null);
 vault.set('lessonFrame',null);
 stopFilm();lessonMode=false;lessonData=null;lastKey='';draw();
 flag('This follow-up is unavailable. Your first debrief is still here.');
}
async function startLesson(pick=null,restore=false){
 if(!done()||lessonBusy)return;
 const prior=vault.get('lesson');
 if(restore&&!prior?.pending)return;
 if(!restore&&!pick){
   vault.set('lessonHidden',null);
   if(!prior?.pending&&restoreLesson())return;
 }
 clearTimeout(lessonRetry);
 stopFilm();
 const id=key;
 if(prior?.id===id&&prior.pending)pick=prior.pick;
 const saved={id,pick:pick||null,pending:true,data:lessonData};
 const persisted=vault.set('lesson',saved);
 lessonBusy=true;
 if(lessonData&&pick)drawLesson();
 const btn=$('coach').querySelector('[data-act="lesson"]');
 if(btn)btn.disabled=true;
 try{
  const data=await request('/api/lesson',{id,pick});
  if(!done()||key!==id)return;
  if(!data?.frames?.length||(pick&&!data.result))throw Error('Unconfirmed follow-up');
  const reveal=!!data.result;
  stopFilm();
  lessonData=data;lessonMode=true;
  index=reveal?Math.max(0,data.frames.length-3):data.frames.length-1;
  vault.set('lessonFrame',index);vault.set('lessonHidden',null);
  vault.set('lesson',{id,pick:data.result?.pick||null,data,pending:false});
  failed=0;network();
  if(reveal&&pick&&!reduced&&!paused&&!document.hidden)startFilm();
  else drawLesson();
 }catch(error){
  if(id!==key)return;
  if(error.retryable===false){
   lessonUnavailable();
   return;
  }
  if(!paused)failed++;
  network();
  flag(persisted?'Follow-up saved. Reconnect to finish the move.':'Keep this tab open. Reconnect to finish the move.');
  if(!paused){
   const delay=Math.min(8000,800*2**Math.min(failed,4));
   lessonRetry=setTimeout(()=>{
    if(key===id&&vault.get('lesson')?.pending&&!paused)startLesson(pick,true);
   },delay);
  }
 }finally{
  lessonBusy=false;
  if(btn)btn.disabled=false;
 }
}
function backToMatch(){
 if(lessonMode&&(lessonBusy||vault.get('lesson')?.pending)){
  flag('Reconnect to confirm your saved decision first.');return;
 }
 stopFilm();
 if(lessonMode)vault.set('lessonHidden',true);
 lessonMode=false;lastKey='';draw();
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button)return;
 const {act,query,read}=button.dataset;
 if(query)queryCoach(query);
 if(read)startLesson(read);
 if(act==='cut')cut();
 if(act==='resume')reconnect();
 if(act==='depth'){vault.set('deep',!vault.get('deep'));answer(responseTopic,answerSource,false,answerLink)}
 if(act==='askmap'&&!vault.get('lesson')?.pending){$('modal').close();if(lessonMode)backToMatch();receptionMap()}
 if(act==='showclip'&&!vault.get('lesson')?.pending){$('modal').close();if(lessonMode||mode==='map')backToMatch();stopFilm();mode=responseTopic==='goal'?'goal':'move';index=0;startFilm()}
 if(act==='lesson')startLesson();
 if(act==='rerun'){stopFilm();index=0;startFilm()}
 if(act==='back')backToMatch();
});
// The bars reflect acknowledgements in the local driver log. Only the
// verified history can certify completeness, even if a bar is present.
function recoveryBars(logs){
 const minutes=new Map();
 for(const row of logs){
   if(row.kind!=='Signal accepted')continue;
   const m=/^(\d+)′ · (\d+) events( · worker offline)?$/.exec(row.detail);
   if(!m||+m[1]<46||+m[1]>60)continue;
   minutes.set(+m[1],{n:+m[2],down:!!m[3]});
 }
 if(!minutes.size)return '';
 const peak=Math.max(1,...Array.from(minutes.values(),m=>m.n));
 const offline=Array.from(minutes.values()).filter(m=>m.down).length;
 let marks='';
 for(let minute=46;minute<=60;minute++){
   const sample=minutes.get(minute);
   const h=sample?Math.max(10,Math.round(100*sample.n/peak)):0;
   const label=minute+'′ · '+(sample?sample.n+' events'+(sample.down?' · worker stopped':''):'waiting');
   marks+='<span title="'+label+'"><i class="'+(sample?.down?'away':'')+'" style="height:'+h+'%"></i></span>';
 }
 return '<div class="signal-chart"><div class="blockhead"><span>Match events per minute</span><b>'+minutes.size+' / 15</b></div>'+
   '<div class="signal-bars" role="img" aria-label="'+minutes.size+(minutes.size===1?' minute':' minutes')+' acknowledged, including '+offline+' with the worker stopped.">'+marks+'</div>'+
   '<div class="blockhead"><span>45′</span>'+(offline?'<span class="away-key">Worker stopped · '+offline+' min</span>':'')+'<span>60′</span></div></div>';
}
function showRecovery(s){
 const safe=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const logs=Array.isArray(s?.logs)?s.logs:[],p=s?.proof;
 const server='http://127.0.0.1:'+(location.port==='8797'?'8336':'8326');
 const link=typeof state?.url==='string'&&state.url.startsWith(server+'/namespaces/default/workflows/')?encodeURI(state.url):server;
 const jump=`<a class="primary" target="_blank" rel="noopener" href="${link}">Open Temporal UI ${ic('external')}</a>`;
 const host=`<div class="row"><b>${state?.pid?'Worker '+safe(state.pid):'Worker offline'}</b><span class="smallcaps">Local · SQLite · v3.4</span></div>`;
 if(!s)return `<div class="item">${host}<p>Lock in a player to start. With the crash test on, we’ll stop the coach at 48′ and send one minute twice. Look here to check that your choice survives.</p></div>${jump}`;
 const verified=p&&p.verifiedMinutes===15;
 const title=verified?'All 15 minutes verified':p?'Debrief saved':s.phase==='interrupted'?'Replay interrupted':s.phase==='checking'?'Checking the recording':'Match in progress';
 const sub=p?`${safe(p.signals)} signals · ${safe(s.result.duplicates)} duplicate${s.result.duplicates===1?'':'s'} ignored<br>${safe(s.result.read)} unique events · 1 saved debrief`:
   'Temporal keeps accepted minutes even if the coach stops. We check every delivery against the recording before showing the result.';
 const handover=s.after?`<p>Worker <b>${safe(s.before)}</b> stopped. Temporal accepted <b>${safe(s.down)} match minutes</b> before worker <b>${safe(s.after)}</b> started.${verified?' The same run finished.':''}</p>`:'';
 const run=s.run?`<span class="code">Run &nbsp;${safe(s.run)}</span>`:'';
 const log=logs.length?`<details class="history"><summary>Match log · ${logs.length} ${logs.length===1?'entry':'entries'}</summary><div class="log">${[...logs].reverse().map(x=>`<div><span>${safe(x.kind)}</span><small>${safe(x.detail)}</small></div>`).join('')}</div></details>`:'';
 return `<div class="item recovery"><div class="row"><b>${title}</b><span class="smallcaps">Local · v3.4</span></div>
   ${recoveryBars(logs)}<p>${sub}</p>${run}</div>${handover}${jump}${p?proofCode(s):''}${log}`;
}
function proofCode(s){
 if(typeof evidenceCode==='undefined')return '';
 const steps=['Buffer each minute once','Ignore repeated event IDs','Count the central receptions','Save one debrief per workflow','Check the recording against every signal'];
 const ids=(s.proof.signalIDs||[]).filter(Number.isSafeInteger).join(' · ');
 return '<details><summary>How this run worked · View code</summary><p>Temporal recorded '+s.proof.events+' history events. We compare the contents of every minute with the recording and check for gaps before trusting the result. The numbers below are the signal event IDs from this run.</p><p class="code">'+ids+'</p>'+evidenceCode.slice(0,s.proof.verifiedMinutes?5:4).map((e,i)=>'<p><b>'+(i+1)+'. '+steps[i]+'</b></p><div class="minitext">'+e.path+' · line '+e.line+' · SHA256 '+e.sha+'</div><pre>'+e.snippet+'</pre>').join('')+'</details>';
}
