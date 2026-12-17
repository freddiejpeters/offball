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
    const shown = withFrame.length ? withFrame : pool;
    return shown[Math.floor(random()*shown.length)];
  }

  function coaching(card, record) {
    const right = record.choice === card.back;
    const gain = card.end[0] - card.start[0];
    const sideChange = Math.abs(card.end[1] - card.start[1]) >= 30;
    const [a,b,c] = card.via;
    const outcome = card.back
      ? (gain > 7 ? a+' got it back further upfield. Track the passer after release.'
        : gain < -7 ? a+' received it deeper. A return pass can reset an attack.'
        : a+' got the ball back at a similar depth. A short exchange can change the passing angle.')
      : sideChange ? 'The move switched across the pitch. Scan the far side as the ball travels.'
        : gain > 12 ? 'The next pass took the move forward. Check the passing lane beyond '+b+'.'
        : 'A different player received it. Look for a supporting angle before expecting a return.';
    return {right, title: (right?'You read it. ':'') + b+' found '+c+'.', outcome};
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
    const text = n ? 'The pass ended beyond '+n+' visible opponent'+(n===1?'':'s')+
      ' who started ahead of the ball. Look for the gold rings.' : '';
    return {marked,text};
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
    svg += '<path d="'+angle+'" fill="none" stroke="white" stroke-width="4" stroke-dasharray="9 7"/>';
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
    svg += '<g font-size="20" fill="#fff" font-weight="650"><text x="45" y="509">Attack →</text></g>';
    return '<svg viewBox="0 0 900 550" role="img" aria-label="Attacking right. Dashed line shows the last pass. Lime ring shows the ball." class="training-field">'+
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
    const history = Array.isArray(saved?.history) ? saved.history.filter(r =>
      typeof r?.choice === 'boolean' && typeof r.back === 'boolean' && typeof r.id === 'string') : [];
    let card = cards.find(c => c.id === saved?.current);
    let choice = typeof saved?.choice === 'boolean' ? saved.choice : null;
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
      byId('ballTeam').textContent = card.team+' in possession';
      byId('localStatus').textContent = (persisted?'Saved on this device':'This tab only')+' · '+cards.length+' moves';
      byId('caption').textContent = card.via[0]+' → '+card.via[1]+(answered?' → '+card.via[2]:'')+
          (card.dots.length?' · Camera view at release':' · Pass locations only');
      byId('surface').innerHTML = field(card,answered);
      byId('surface').previousElementSibling?.classList.toggle('revealed',answered);
      const key = answered ? (tip.right?'Correct':'Watch again') : 'Follow the passer';
      const title = answered ? escape(tip.title) : 'Back to '+a+'?';
      const cue = answered ? depthCue(card).text : '';
      const feedback = answered && history.length%4===0 ? '<p class="drill-tip">'+advice(history)+'</p>' : '';
      const text = answered
        ? '<p>'+escape(tip.outcome)+'</p>'+(cue?'<p class="depth-cue">'+cue+'</p>':'')+
          '<div class="item">You picked '+(choice?'a return pass':'another player')+'. The passes were '+card.dt+' seconds apart.</div>'+feedback+
          '<button class="primary" id="drillNext">Next move <span>→</span></button>'
        : '<p>'+a+' found '+b+'. The dashed line shows that pass. Who gets the next one?</p>'+
          '<div class="list"><button class="secondary" data-answer="yes">Back to '+a+'<span>↩</span></button>'+
          '<button class="secondary" data-answer="no">Another player<span>→</span></button></div>';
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
        byId('drillNext').onclick = () => {card=null;display(true);};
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
