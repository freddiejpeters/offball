'use strict';

// Only evaluate data available at the current match cursor. Named comparisons
// come from the confirmed receipt, never model output or a predicted total.
const MatchReads = (() => {
  const subjects = {
    Ruiz: /\b(?:ruiz|fabian)\b/,
    Morata: /\b(?:morata|alvaro)\b/,
    Olmo: /\b(?:olmo|dani)\b/,
  };
  const inZone = ([, , x, y]) => x >= 60 && y >= 20 && y <= 60;
  const areas = {
    all: ['Whole pitch', () => true],
    zone: ['Target zone', inZone],
    deep: ['Spain’s half', p => p[2] < 60],
    high: ['England’s half', p => p[2] >= 60],
    third: ['Final third', p => p[2] >= 80],
    wide: ['Wide areas', p => p[3] < 20 || p[3] > 60],
    box: ['Penalty area', p => p[2] >= 102 && p[3] >= 18 && p[3] <= 62],
  };

  function breakdown(points, names, area) {
    return names.map(name => {
      const all = points.filter(p => p[1] === name);
      const matching = all.filter(areas[area][1]);
      return { name, n: matching.length, total: all.length,
        times: matching.map(p => p[0]), zone: all.filter(inZone).length };
    });
  }

  function answer(q, state) {
    const text = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const people = Object.keys(subjects).filter(n => subjects[n].test(text))
      .sort((a,b) => text.search(subjects[a]) - text.search(subjects[b]));
    const players = people.length ? people : Object.keys(subjects);
    const s = state?.session;
    const ready = s?.phase === 'done';
    if (/\b(injur\w*|tired|fatigue\w*|fitness|hurt|exhausted)\b/.test(text)) return null;
    if (/\b(xg|distance|sprint\w*|km|speed|miles|possession|offside\w*|touches|assists?|tackles?|duels?|interception\w*|dribbl\w*|odds|predict the score)\b/.test(text)) {
      return { title: 'Outside this replay', short: 'I can compare passes received by Ruiz, Morata and Olmo. Try “Who received the most in the final third?”' };
    }
    const quantitative = /how many|who (?:got|had|received|led|gets)|\bmost\b|total|fewer|more pass|number of|compare|versus|\bvs\b|breakdown|across the|whole pitch|overall|how often|which minute|what time|who scored|who shot|how much|what (?:share|percent)|\bwhen did\b/.test(text);
    const passQ = /pass|recept|receiv|zone|box|third|pitch|half|overall/.test(text);
    if (!quantitative && !(people.length >= 2 && passQ)) return null;
    if (/full (?:match|game)|whole (?:match|game)|all game|first 30|extra time|last (?:ten|five|5|10)|since the start|entire (?:match|game)|90 min|stoppage/.test(text))
      return {title:'Two windows available',short:'We compare 30′–45′ and 45′–60′. Stoppage time is excluded.'};
    if (/\b(goal\w*|score\w*|shot\w*|attempts?)\b/.test(text)) {
      if (!ready) return {title:'Keep watching',short:'The scoring summary unlocks after the replay.'};
      if (/before|first half|30.{0,3}45|previous/.test(text) || !Array.isArray(s.result?.shots))
        return {title:'Shots · 45′–60′ only',short:'Use Matchday to see chances from the rest of this game.'};
      if (/on target|off target|blocked|outside|inside|open play|penalty|headers?|free kicks?|from the box/.test(text))
        return {title:'Shots or goals',short:'I can list every shot or goal in this window. For shot locations, open Matchday.'};
      const shooters = [...people];
      const extra = {Williams:/\b(?:williams|nico)\b/,Yamal:/\byamal\b/,Kane:/\bkane\b/,
        Bellingham:/\bbellingham\b/,Rodri:/\brodri\b/,Saka:/\bsaka\b/,Rice:/\brice\b/,
        Foden:/\bfoden\b/,Oyarzabal:/\boyarzabal\b/,Zubimendi:/\bzubimendi\b/};
      for (const [player,pattern] of Object.entries(extra)) if(pattern.test(text)) shooters.push(player);
      const shots = s.result.shots;
      const isGoal = /goals?|score/.test(text) && !/shots?|attempts?/.test(text);
      const teams = ['England','Spain'].filter(team=>text.includes(team.toLowerCase()));
      if (!shooters.length && !teams.length && /\bdid (?!they\b|we\b|the teams?\b|the game\b|it\b)[a-z]+/.test(text))
        return {title:'Which player?',short:'Try “How many shots did Spain take?” to see the names and times.'};
      const filtered = shots.filter(e=>(!shooters.length || shooters.includes(e.who))
        && (!teams.length || teams.includes(e.team)) && (!isGoal || e.outcome === 'Goal'));
      const scope = shooters.length ? shooters.join(' & ') : teams.length ? teams.join(' & ') : 'Both teams';
      return { title:scope+' · '+(isGoal?'goals':'shots')+' · 45′–60′', short: filtered.length
        ? filtered.length + ' recorded. ' + filtered.map(e=>e.who+' at '+stamp(e.t)).join(', ')+'.'
        : 'None in this 15-minute window.' };
    }
    if (!passQ && !people.length && !/compare|who (?:got|had|led)|most/.test(text)) return null;
    if (/made|played|completed by|did \w+ (?:pass|make|complete|play|send)\b|pass(?:es)? (?:from|by)|who (?:found|passed|fed)|to whom|pass accuracy/.test(text)) {
      return {title: 'Passes received only', short:'The comparison counts completed passes arriving at a player. It can’t rank the passers.'};
    }
    if (/yamal|carvajal|williams|cucurella|bellingham|rodri|zubimendi|oyarzabal|kane|rice|saka|foden|pickford|all players/.test(text))
      return {title:'Three players in this comparison', short:'Ask about passes to Ruiz, Morata or Olmo in the 15 minutes either side of half-time.'};
    if ((!people.length && /\bdid (?!they\b|each\b|the three\b)[a-z]+/.test(text)) ||
        /(?:team|spain|england) (?:make|receive|complete|get|as a whole)|in total for (?:spain|england)/.test(text))
      return {title:'Three players in this comparison',short:'I can count passes to Ruiz, Morata or Olmo. Team totals are outside this comparison.'};

    const area = /penalty|box/.test(text) ? 'box'
      : /final third|last third|attacking third/.test(text) ? 'third'
      : /own half|deeper|spain.?s half/.test(text) ? 'deep'
      : /opposition half|attacking half|england.?s half/.test(text) ? 'high'
      : /wide|wings?|flanks?/.test(text) ? 'wide'
      : /whole|overall|all over|everywhere|anywhere|entire|across the/.test(text) ? 'all'
      : /zone|shaded|middle|central|inside/.test(text) ? 'zone'
      : passQ ? 'all' : 'zone';
    const first = /before|first half|30.{0,3}45|previous/.test(text);
    const both = first && /after|second half|since|change/.test(text);
    const pts = s?.result?.receptions;
    if (first && !both) {
      if (area !== 'zone' && !state?.beforePoints) return {title:'30′–45′',short:'Only target-zone totals are available for this older replay.'};
      const rows = state?.beforePoints ? breakdown(state.beforePoints,players,area) :
        players.map(name => ({name, n:state.base[name]}));
      return { title:areas[area][0]+' · 30′–45′', short:'Completed passes received before half-time.',rows };
    }
    if (!ready) return {title:'Before the restart',short:'Make a pick first. The next 15 minutes stay hidden until your debrief.',
      rows:players.map(name=>({name,n:state.base[name]})),caption:'Target zone · 30′–45′'};
    if (!Array.isArray(pts)) return {title:'This run predates the map',short:'Play again for the full comparison.'};
    const rows = breakdown(pts,players,area);
    if (both && !state.beforePoints) return {title:'Missing first-half map',short:'Reload with the match pack to compare both periods.'};
    const before = both && state.beforePoints ? breakdown(state.beforePoints,players,area) : null;
    const sorted = [...rows].sort((a,b)=>b.n-a.n);
    const lead = sorted.filter(row=>row.n===sorted[0].n);
    let short = rows.length === 1
      ? rows[0].name+' received '+rows[0].n+' of '+rows[0].total+' passes here.'
      : lead.length > 1 ? lead.map(r=>r.name).join(' and ')+' finished level on '+lead[0].n+'.'
      : sorted[0].name+' led by '+(sorted[0].n-sorted[1].n)+' over '+sorted[1].name+'.';
    if (area==='all' && rows.length===1)
      short = rows[0].name+' received '+rows[0].n+' passes, '+rows[0].zone+' in the target zone.';
    if (before) {
      rows.forEach((row,i)=>{row.from = before[i].n;});
      short = 'Before and after half-time. Both windows last 15 minutes.';
    }
    if (!before && /percent|share|proportion/.test(text)) short = rows.map(r =>
      r.name+' '+(r.total?Math.round(100*r.n/r.total)+'%':'—')).join(' · ')+' of each player’s receptions.';
    const where = area === 'all' ? 'All completed passes received across the pitch.' :
      area === 'zone' ? 'The middle half of the pitch width in England’s half.' :
      area === 'wide' ? 'The two outer quarters of the pitch width.' : 'Completed passes received in this area.';
    return {title:areas[area][0]+(before?' · 30′–45′ → 45′–60′':' · 45′–60′'),short,rows,
      caption:(before ? where+' Timestamps and pass map cover 45′–60′.' : where), area: ['all','zone'].includes(area)?area:null, detail:rows.map(r=>
        r.name+' · '+(r.times.map(stamp).join('  ')||'None')).join('\n')};
  }
  function stamp(t) {return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');}
  return {answer,breakdown,stamp};
})();
if (typeof module !== 'undefined') module.exports = MatchReads;
