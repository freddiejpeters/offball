'use strict';

// Practice is deliberately separate from the live match. Each move is a
// previously completed pair of passes. No network, clocks or AI are required.
const Practice = (() => {
  const escape = s => String(s).replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[ch]);

  function nextCard(cards, history, random = Math.random) {
    if (!cards.length) return null;
    const counts = new Map();
    for (const row of history) counts.set(row.id, (counts.get(row.id) || 0) + 1);
    // Avoid repeats until the pack is exhausted. Mix both outcomes early so
    // that always choosing 'another player' is a poor learning strategy.
    const minimum = Math.min(...cards.map(c=>counts.get(c.id) || 0));
    const available = cards.filter(c=>(counts.get(c.id)||0) === minimum);
    const wantReturn = random() < 0.5;
    const same = available.filter(c=>c.back === wantReturn);
    const pool = same.length ? same : available;
    const withFrame = pool.filter(c=>c.dots.length);
    // Start with a long, easy-to-see pass and little movement on reception.
    // Use only information available before the next pass.
    const starters = history.length ? [] : withFrame.filter(c =>
      c.dots.length >= 8 &&
      Math.hypot(c.received[0]-c.start[0],c.received[1]-c.start[1]) >= 18 &&
      Math.hypot(c.received[0]-c.ball[0],c.received[1]-c.ball[1]) <= 2);
    const shown = starters.length ? starters : withFrame.length ? withFrame : pool;
    return shown[Math.floor(random()*shown.length)];
  }

  function coaching(card, record) {
    const right = record.choice === card.back;
    // Measure the returner's change of position across both passes. For a
    // different receiver, describe the actual direction of the second pass.
    const gain = card.end[0] - (card.back ? card.start[0] : card.ball[0]);
    const sideChange = Math.abs(card.end[1] - card.ball[1]) >= 30;
    const [a,b,c] = card.via;
    const outcome = card.back
      ? (gain > 7 ? a+' got it back further up the pitch. Watch where the passer runs after the first pass.'
        : gain < -7 ? a+' got it back further down the pitch. Going backwards can give the team room to start again.'
        : a+' got it back about as far up the pitch as before. A quick exchange can open up a new angle.')
      : sideChange ? 'The ball went across the pitch. Watch the players on the other side as the ball travels.'
        : gain > 12 ? b+' passed forward. Look ahead of the player with the ball for a teammate in space.'
        : 'The ball went to a third player. Look to either side of the player with the ball for another option.';
    return {right, title: b+' passed to '+c+'.', outcome};
  }

  function advice(history) {
    const recent = history.slice(-8);
    const missed = recent.filter(r=>!r.choice && r.back).length;
    const forced = recent.filter(r=>r.choice && !r.back).length;
    if (missed > forced) return 'You missed more returns. Keep the original passer in view for another two steps.';
    if (forced > missed) return 'You expected too many returns. Scan the far side for a third player.';
    return 'Keep both the original passer and the next open lane in view.';
  }

  // Compare depth at release only. Off-camera players and movement are unknown.
  function depthCue(card) {
    const start = card.ball[0], end = card.end[0];
    const marked = card.dots.filter(([x,,mate]) => !mate && start < x && x < end);
    const n = marked.length;
    const text = n ? 'The pass finished further up the pitch than '+(n===1?'the player with a gold ring.': 'the '+n+' players with gold rings.') : '';
    return {marked,text};
  }

  // Labels name the endpoints of a pass. No inference about the passer's
  // present location is needed, even if they ran out of the camera frame.
  function labels(names,points,markers,small) {
    const font=small?28:21, height=font+14, used=[];
    return points.map(([x,y],i)=>{
      const w=names[i].length*font*.58+30;
      const candidates=[27,45,66,99].flatMap(gap=>[-1,1].flatMap(sign=>[
        [x,y+sign*(height/2+gap)], [x+sign*(w/2+gap),y],
        [x+sign*w*.38,y+height/2+gap], [x+sign*w*.38,y-height/2-gap]
      ]));
      let best=null;
      for (const [u,v] of candidates) {
        const cx=Math.max(w/2+8,Math.min(892-w/2,u));
        const cy=Math.max(height/2+8,Math.min(542-height/2,v));
        const covers=([a,b],dx,dy)=>Math.abs(cx-a)<w/2+dx && Math.abs(cy-b)<height/2+dy;
        const score=used.some(r=>covers(r,r[2]/2+5,height/2+5))?Infinity:
          points.filter(p=>covers(p,22,22)).length*100 +
          markers.filter(p=>covers(p,15,15)).length + Math.hypot(cx-x,cy-y)/46;
        if(!best||score<best.score)best={cx,cy,score};
      }
      const {cx,cy,score}=best;
      if(score>=100)return '';
      used.push([cx,cy,w]);
      const dx=Math.max(-w/2,Math.min(w/2,x-cx))+cx-x;
      const dy=Math.max(-height/2,Math.min(height/2,y-cy))+cy-y;
      const length=Math.hypot(dx,dy);
      const leader=length>34 ? '<path d="M'+(x+dx*19/length)+' '+(y+dy*19/length)+' L'+(x+dx)+' '+(y+dy)+'" stroke="#ecffe3" stroke-opacity=".6" stroke-width="2"/>' : '';
      return leader+'<g transform="translate('+cx+' '+cy+')"><rect x="'+(-w/2)+'" y="'+(-height/2)+'" width="'+w+'" height="'+height+'" rx="9" fill="'+(i?'#c7ff65':'#0c1f1ef5')+'"/>'+
        '<text y="'+font*.35+'" text-anchor="middle" font-size="'+font+'" font-weight="670" fill="'+(i?'#102216':'#fff')+'">'+escape(names[i])+'</text></g>';
    }).join('');
  }

  function field(card, revealed) {
    const [ax,ay] = xy(card.start), [rx,ry] = xy(card.received);
    const [x,y] = xy(card.ball);
    const mask = [];
    for (let i=0;i<card.area.length;i+=2) mask.push(xy(card.area.slice(i,i+2)).join(' '));
    const angle = 'M'+ax+' '+ay+' L'+rx+' '+ry;
    let svg = turf(false);
    if(mask.length) svg += '<path fill-rule="evenodd" d="M0 0H900V550H0Z M'+mask.join(' L')+'Z" fill="#04181291"/>';
    for(const [px,py,mate] of card.dots) {
      const [cx,cy] = xy([px,py]);
      svg += '<circle cx="'+cx+'" cy="'+cy+'" r="11" fill="'+(mate?'#cefb75':'#fcfcff')+'" stroke="#122e20" stroke-width="3"/>';
    }
    const moved = Math.hypot(card.ball[0]-card.received[0],card.ball[1]-card.received[1])>3;
    svg += '<path d="'+angle+'" fill="none" stroke="white" stroke-width="4" stroke-dasharray="9 7"/>';
    if(moved)svg+='<circle cx="'+rx+'" cy="'+ry+'" r="6" fill="white"/>';
    svg += '<circle cx="'+ax+'" cy="'+ay+'" r="16" fill="none" stroke="#fff" stroke-width="3"/>';
    if(revealed) {
      for(const point of depthCue(card).marked){
        const [dx,dy] = xy(point);
        svg += '<circle cx="'+dx+'" cy="'+dy+'" r="17" stroke="#ffd365" stroke-width="4" fill="none"/>';
      }
      const end = xy(card.end);
      svg += line([x,y],end,true);
      svg += '<circle cx="'+end[0]+'" cy="'+end[1]+'" r="10" fill="#d1ff6b" stroke="#132917" stroke-width="3"/>';
    }
    svg += '<circle cx="'+x+'" cy="'+y+'" r="19" fill="#c7ff65" stroke="#152816" stroke-width="5"/>';
    svg += '<circle cx="'+x+'" cy="'+y+'" r="6" fill="#152816"/>';
    const small=typeof window!=='undefined'&&window.innerWidth<=620;
    const points = revealed ? [[x,y],xy(card.end)] : [[ax,ay],[x,y]];
    const names = revealed ? card.via.slice(1) : card.via.slice(0,2);
    const markers=card.dots.map(point=>xy(point));
    for(let n=0;n<=10;n++)markers.push([ax+(rx-ax)*n/10,ay+(ry-ay)*n/10]);
    if(revealed)for(let n=0;n<=10;n++)markers.push([x+(points[1][0]-x)*n/10,y+(points[1][1]-y)*n/10]);
    svg += labels(names,points,markers,small);
    const [a,b,c]=card.via;
    const description=card.team+' attack to the right. '+a+' passed to '+b+'. '+
      (revealed?b+' passed to '+c+'.':b+' has the ball. The hollow circle shows where '+a+' passed from.');
    return '<svg viewBox="0 0 900 550" role="img" aria-label="'+escape(description)+'" class="training-field">'+
      svg.replaceAll('id="','id="train-').replaceAll('url(#','url(#train-')+'</svg>';
  }

  function install(pack) {
    const byId = id => document.getElementById(id);
    const panel = byId('drillPanel');
    byId('explain').onclick = () => byId('how').showModal();
    byId('exit').onclick = () => byId('how').close();
    if (!pack?.cards?.length) {
      panel.innerHTML = '<h2>Practice needs a match.</h2><p>Run bash prepare.sh and reopen the page.</p>';
      return;
    }
    const cards = pack.cards;
    const storeKey = 'offball.practice.' + pack.signature;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storeKey)); } catch {}
    const byCard = new Map(cards.map(c=>[c.id,c]));
    const history = Array.isArray(saved?.history) ? saved.history.filter(r =>
      typeof r?.choice === 'boolean' && byCard.has(r.id) && byCard.get(r.id).back === r.back) : [];
    let card = byCard.get(saved?.current);
    // A damaged score must never reveal a move the fan has yet to play.
    const last = history.at(-1);
    let choice = card && last?.id === card.id && saved.choice === last.choice ? last.choice : null;
    byId('historyInfo').textContent = cards.length+' decisions across '+new Set(cards.map(c=>c.game)).size+
      ' fixtures. Your results stay on this device. Play four moves for feedback.';
    function display(focus = false) {
      if (!card) {card=nextCard(cards,history);choice=null;}
      let persisted = false;
      try {
        localStorage.setItem(storeKey, JSON.stringify({history,current:card.id,choice}));
        persisted = true;
      } catch {}
      const answered = choice !== null;
      const tip = answered ? coaching(card, {choice}) : null;
      const score = history.filter(r=>r.choice === r.back).length;
      const [a,b] = card.via.map(escape);
      byId('round').textContent = 'First half · Move '+(history.length+(answered?0:1));
      byId('score').textContent = score+' / '+history.length;
      byId('gameTitle').textContent = card.game;
      byId('stamp').textContent = MatchReads.stamp(card.t);
      byId('ballTeam').textContent = card.team+' attack →';
      byId('localStatus').textContent = (persisted?'Saved on this device':'This tab only')+' · '+cards.length+' moves';
      const moved = Math.hypot(card.ball[0]-card.received[0],card.ball[1]-card.received[1])>3;
      byId('caption').textContent = answered
        ? card.via.join(' → ')+' · '+card.dt+' s between passes'
        : (moved?'After the dashed pass, '+card.via[1]+' moved to the lime ring.':'Follow the dashed pass to the lime ring.');
      byId('surface').innerHTML = field(card,answered);
      byId('surface').previousElementSibling?.classList.toggle('revealed',answered);
      byId('surface').nextElementSibling?.classList.toggle('no-snapshot',!card.dots.length);
      if(!card.dots.length)byId('caption').textContent+=' · Pass locations only';
      const untilTip = 4-history.length%4;
      const key = answered ? (tip.right?'Correct':'Not quite')+' · You picked '+(choice?a:'someone else')
        : history.length===0?'Follow the passer':'Coach’s tip in '+untilTip+(untilTip===1?' move':' moves');
      const title = answered ? escape(tip.title) : 'Who gets the next pass?';
      const cue = answered ? depthCue(card).text : '';
      const feedback = answered && history.length%4===0 ? '<p class="drill-tip"><b>Coach’s tip</b> '+advice(history)+'</p>' : '';
      const text = answered
        ? '<p>'+escape(tip.outcome)+'</p>'+(cue?'<p class="depth-cue">'+cue+'</p>':'')+
          feedback+
          '<button class="primary" id="drillNext">Next move <span>→</span></button>'
        : '<p><b>'+a+'</b> passed to <b>'+b+'</b>. Will '+b+' pass straight back or find someone else?</p>'+
          '<div class="list"><button class="secondary" data-answer="yes">Back to '+a+'<span>↩</span></button>'+
          '<button class="secondary" data-answer="no">Someone else<span>→</span></button></div>';
      panel.innerHTML = '<div class="eyebrow">'+key+'</div><h2 tabindex="-1" id="drillTitle">'+title+'</h2>'+text;
      if (focus) byId('drillTitle').focus({preventScroll:true});
      if (!answered) {
        for (const node of panel.querySelectorAll('[data-answer]')) {
          node.onclick = () => {
            if (choice !== null || !node.isConnected) return;
            choice = node.dataset.answer === 'yes';
            history.push({id:card.id,back:card.back,choice});
            display(true);
          };
        }
      } else {
        byId('drillNext').onclick = () => {
          card=null;
          display(true);
          byId('surface').scrollIntoView?.({block:'nearest'});
        };
      }
    }
    display();
  }
  return {nextCard,advice,coaching,install,escape,depthCue};
})();
if (typeof module !== 'undefined') module.exports=Practice;
else {
  Practice.install(window.practicePack);
  if ('serviceWorker' in navigator && location.protocol!=='file:')
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
}
