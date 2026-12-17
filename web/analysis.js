'use strict';

// Only evaluate data available at the current match cursor. Named comparisons
// come from the confirmed receipt, never model output or a predicted total.
const MatchReads = (() => {
  const subjects = {
    Ruiz: /\b(?:ruiz|fabian)\b|#8\b/,
    Morata: /\b(?:morata|alvaro)\b|#7\b/,
    Olmo: /\b(?:olmo|dani(?! carvajal))\b|#10\b/,
  };
  const inZone = ([, , x, y]) => x >= 60 && y >= 20 && y <= 60;
  const areas = {
    all: ['Whole pitch', () => true],
    zone: ['Target zone', inZone],
    outside: ['Outside the striped area', p => !inZone(p)],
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

  // Short, device-local explanations. Define the term the fan asked about
  // without revealing a result, and leave tactical hypotheticals to the guide.
  const vocabulary = [
    [/\bthrough ball\b/, 'A pass into space', 'A teammate aims a pass through the defence for another player to run onto. Watch the runner as the pass leaves the player’s foot.'],
    [/\b(zone|strip\w*|shad\w*|highlighted area)\b/, 'Look for the stripes', 'The stripes mark the middle of England’s half. A pass counts if a teammate gets the ball to your player there. The start of the pass can be anywhere.'],
    [/\b(deeper|deep|drop\w* back|comes? short)\b/, 'Closer to his own goal', 'On this board Spain attack to the right. Ruiz moves left, towards Spain’s defenders, to offer them a short pass. Look for the space he leaves.'],
    [/\b(press|pressing|pressure)\b/, 'Making it hard to pass', 'A defender rushes towards the player with the ball. Watch the space that opens behind that defender.'],
    [/\b(final third|attacking third)\b/, 'The third nearest goal', 'Picture the pitch split into three equal lengths. For Spain, the final third is the one on the right, closest to England’s goal.'],
    [/\b(box|penalty area)\b/, 'The big rectangle by the goal', 'Players in the box are close enough to shoot quickly. Watch who runs into it just as a teammate looks up.'],
    [/\b(centre[- ]?back|center[- ]?back|defender)s?\b/, 'Protecting the goal', 'A centre-back is a defender in the middle. When a striker moves away from goal, the defender can follow him or stay to guard the gap.'],
    [/\b(midfield\w*|pivot)s?\b/, 'Linking defence and attack', 'A midfielder helps move the ball from the defenders to the attackers. Ruiz can do that by moving closer to his defenders to receive a pass.'],
    [/\b(mark\w*|unmarked)\b/, 'Keeping track of an opponent', 'A marker is a defender watching another player closely. Look away from the ball for a moment. Does the defender follow the runner?'],
    [/\b(striker|centre[- ]?forward|center[- ]?forward)s?\b/, 'Playing closest to goal', 'A striker usually plays near the opposing goal. Spain’s Morata can step away from it to give a teammate space to run past him.'],
    [/\b(wing\w*|wide)\b/, 'Near the sideline', 'Going wide means moving towards the edge of the pitch. Watch whether a defender follows and leaves room in the middle.'],
    [/\b(between the lines|pocket)\b/, 'A gap between two groups', 'Look at England’s white shirts. Can you spot space between their midfielders and the defenders closer to goal?'],
    [/\b(one[- ]two|return pass)\b/, 'Pass, move, get it back', 'One player passes to a teammate and immediately runs into space. The teammate passes back to where the runner is going.'],
    [/\b(off[- ]?ball)\b/, 'Watch the player without the ball', 'When someone passes, watch their next two steps. They may already be running to get it back.'],
    [/\b(passes|pass|receptions?|receiv\w*)\b/, 'One pass, two players', 'A player sends the ball to a teammate. The teammate who gets it is the receiver. In this challenge the receiver earns a point if the ball reaches them in the stripes.'],
    [/\bhalf[- ]?time\b/, 'The break in the middle', 'A match has two 45-minute halves, plus added time. Here you compare 15 minutes before the break with 15 minutes after it.'],
    [/\b(pitch|field)\b/, 'The playing field', 'The green rectangle is the pitch. Spain wear red and attack towards the goal on the right. England wear white.']
  ];

  function explain(text,s) {
    const active=s && s.phase!=='done';
    if (/what .*?(?:45|30).*?(?:60|45).*?mean/.test(text))
      return {title:'Minutes on the match clock',short:'30′ to 45′ is the last 15 minutes before half-time. 45′ to 60′ is the first 15 after the break. We skip first-half added time.'};
    if (/\b(beginner|what am i (?:meant|supposed) to do|new to (?:football|soccer|this)|never watched|know nothing|don'?t (?:know|understand) (?:football|soccer|this)|explain (?:it )?(?:simply|like)|how (?:does this|do i) (?:work|play))\b/.test(text)) {
      const next=s?.phase==='done'?'Watch the move and follow the red player after he passes.':
        active?'Follow your player. Count each pass that reaches him in the stripes.':
        'Pick the red player you think will get the most passes in the stripes. Then lock in your choice.';
      return {title:'Spain are in red',short:'They’re playing towards the goal on the right. '+next};
    }
    if (/what do (?:the )?shirts mean|who (?:does|do|are) (?:england|spain) play|who (?:is|are) (?:playing|the teams|in red|in white)|which (?:team|side) (?:is|are) (?:which|in red|in white)|which (?:way|direction).*attack/.test(text))
      return {title:'Spain against England',short:'Spain wear red and England wear white. On the opening board, the red team attack the goal on the right.'};
    if (/compare .*roles?|difference between .*players|what .*roles? |who (?:is|was) (?:the )?best player/.test(text))
      return {title:'Three different jobs',short:'Ruiz helps start attacks, Olmo connects midfield to attack and Morata plays closest to goal. This challenge only compares passes received in the stripes.'};
    if (/what (?:do|are|does) (?:the |these )?(?:numbers|digits)|what do .*numbers mean/.test(text))
      return {title:'Shirt numbers and pass counts',short:'The number on a shirt identifies the player. The numbers beside the names count passes received in the stripes during the 15 minutes '+(s?.phase==='done'?'after':'before')+' half-time.'};
    if (/\b(?:arrows?|dotted lines?)\b/.test(text) && /what|why|explain|mean/.test(text))
      return s?{title:'Follow the ball',short:'The line runs from where the player kicked the ball to where it went. The replay shows individual moments.'}:
        {title:'A change of position',short:'The arrows show how Spain could line up after half-time. Ruiz moves back and Olmo moves forward. The positions are illustrations.'};
    if (/\brodri\b/.test(text)&&/sent off|red card|substitut|went off|go off|come off|why .*off|replaced/.test(text))
      return {title:'A half-time substitution',short:'Spain replaced Rodri with Zubimendi at the break. The match record lists an injury. Spain still had eleven players.'};
    if (/^(?:who (?:is|are|was)|who'?s|which player is|where is) (?:spain'?s? )?(?:number |no\.? ?|#)?(?:8|10|7|ruiz|fabian ruiz|olmo|dani olmo|morata|alvaro morata|rodri|zubimendi)\b[?.! ]*$/.test(text)){
      if (/\b(?:8|ruiz)\b/.test(text)) return {title:'Fabián Ruiz · Red 8',short:'Spain’s midfielder helps the defenders move the ball forward. At half-time he moves closer to his own goal.'};
      if (/\b(?:10|olmo)\b/.test(text)) return {title:'Dani Olmo · Red 10',short:'Olmo plays behind Spain’s main attacker. Look for him in the gap between two rows of white shirts.'};
      if (/\b(?:7|morata)\b/.test(text)) return {title:'Álvaro Morata · Red 7',short:'Morata is Spain’s central attacker. Watch whether a defender follows him away from goal.'};
      return {title:'A change in midfield',short:'Rodri, Spain’s number 16, protects the defenders. Zubimendi, number 18, takes his place at half-time.'};
    }
    if (/^(?:please |can you |could you )?(?:explain|define|what (?:is|are|does|do)|what'?s|where (?:is|are)|what counts|how does .*count)\b/.test(text)
        && !/number of|most|least|total|percent|share|how many|difference|compare|why|score|result|record|winner/.test(text)) {
      if (/^what counts[?.! ]*$/.test(text))return {title:'One point per pass received',short:'Watch where the ball arrives. If your player gets a teammate’s pass inside the stripes, he earns a point. Passing the ball away earns him nothing.'};
      const term=vocabulary.find(([pattern])=>pattern.test(text));
      if(term)return {title:term[1],short:term[2]};
    }
    return null;
  }

  // Resolve the apparent contradiction by changing only the measured area.
  function explainLead(text,s,people) {
    if (!/\b(?:lead|leads|led|win|won|lose|lost|winner|loser|more passes|most passes)\b/.test(text) ||
        !/\b(?:why|how (?:can|could|did)|did .* (?:win|lose)|who won)\b/.test(text) ||
        /my (?:pick|choice|prediction)|before|first half|match|game|goals?|shots?|score|final/.test(text) ||
        (!people.length&&!/who won/.test(text)))return null;
    if(s?.phase!=='done')return {title:s?'Wait for the debrief':'Make your call first',short:'Only passes received inside the striped area count. The result unlocks after the replay.'};
    if(!Array.isArray(s.result?.receptions))return null;
    const rows=breakdown(s.result.receptions,Object.keys(subjects),'zone').sort((a,b)=>b.n-a.n);
    const leader=rows[0],whole=[...rows].sort((a,b)=>b.total-a.total)[0];
    const focus=rows.find(r=>r.name===people[0])||whole;
    const summary=r=>r.name+' received '+r.total+(r.total===1?' pass':' passes')+' overall and '+r.n+' in the stripes.';
    const compare=leader===focus?whole:leader;
    return {title:leader.n===rows[1].n?'Level in the striped area':leader.name+' led inside the stripes',
      short:summary(focus)+' '+(compare===focus?'':summary(compare)+' ')+'Only passes inside the stripes decide this challenge.',
      rows,area:'zone',caption:'Passes in the striped area · 45′–60′'};
  }

  function coachingCue(text, state) {
    const s = state?.session;
    const pick = s?.pick || state?.selected;
    const cues = {
      Ruiz: 'When Ruiz comes short, follow the England midfielder nearest him. Does he leave a gap behind?',
      Morata: 'Watch Morata come towards the ball. If a centre-back follows him, who can run through the gap?',
      Olmo: 'Watch Olmo after he makes a pass. Does he stand still or immediately offer a return option?'
    };
    if (/what (?:should|do|can|could) (?:i|we) (?:look|watch|notice|focus)|where (?:should|do|can) (?:i|we) look|how (?:do|can) i (?:start|play)|what (?:do i do|should i do|to watch)|give me a (?:hint|clue)|who (?:should|do) i (?:pick|choose|watch)/.test(text)) {
      if (s?.phase==='done') return {title:'Follow the passer',short:'Open Watch the move. Watch Olmo as he plays to Williams, then look for the return inside the box.'};
      if (s?.phase==='interrupted') return {title:'This replay stopped',short:'Start a fresh replay to make another prediction.'};
      if (pick && Object.hasOwn(cues,pick)) return {title:'Follow '+pick,short:cues[pick]};
      if (s) return {title:'Follow the ball',short:'Look where each pass ends. Does one of your three players receive it inside the stripes?'};
      return {title:'Watch England’s midfield', short:'Switch between First half and Second half. Ruiz moves back. Watch the white shirts nearest him, then pick the player most likely to receive the ball in the stripes.'};
    }
    if (/\b(my (?:choice|pick|prediction|answer|call)|was i (?:right|wrong)|why did i (?:lose|win)|why was i (?:right|wrong)|what did i miss)\b/.test(text)) {
      if(s?.phase!=='done')return {title:'Your call',short:pick?'Your result is available after the replay reaches 60′.':'Pick a player, then lock in your choice to start the replay.'};
      const stats=s.result, winner=stats?.winner;
      if(!Object.hasOwn(cues,pick)||!Array.isArray(stats?.receptions))return null;
      const people=Object.keys(cues);
      const rows=breakdown(stats.receptions,people,'zone').sort((a,b)=>b.n-a.n);
      const fan=rows.find(r=>r.name===pick);
      const why=pick==='Ruiz'?'Ruiz dropped deeper, so many of his receptions came outside the stripes.':
        pick==='Morata'?'Watch the space behind Morata as he comes towards the ball.':'Watch how Olmo passes, then runs ahead for the return.';
      const lead=winner===pick?'Your pick led the zone.':winner?winner+' led the zone.':'The leaders finished level.';
      return {kicker:'Your pick · '+pick, title:lead,
        short:fan.n+' of '+fan.total+' passes to '+pick+' reached him here. '+why,
        rows, area:'zone',caption:'Passes received in the target zone · 45′–60′'};
    }
    return null;
  }

  // Join the recorded passer to confirmed endpoints. Refuse stale local packs
  // rather than putting the wrong sender's name against a match observation.
  function suppliers(text,state,people) {
    if (!/who (?:supplied|passed (?:the ball )?to|found|fed|played (?:the ball )?to|set up)|(?:passes|pass) (?:to|into) .+ (?:from|come from)|who did .+ (?:get|receive) .+ from/.test(text))return null;
    if (people.length!==1 || /\b(goals?|shots?|assist|kane|foden|yamal|williams|rodri|saka|rice|carvajal|bellingham|zubimendi|pickford)\b/.test(text))
      return {title:'Choose one receiver',short:'Try “Who supplied Ruiz?” for the completed passes to one player in this challenge.'};
    const first=/before|first half|30.{0,3}45/.test(text);
    if (/whole game|whole match|full match|last (?:ten|10|five|5)|including stoppage/.test(text) || (first&&/after|second half/.test(text)))
      return {title:'Choose one spell',short:'Ask about either 30′–45′ or 45′–60′.'};
    if (!first && state?.session?.phase!=='done')return {title:'No spoilers',short:'The receivers and passers after half-time unlock with the debrief. Ask about the first half for now.'};
    const points=first?state.beforePoints:state.session.result?.receptions;
    const links=state.links?.[first?0:1];
    if(!Array.isArray(links)||!Array.isArray(points)||points.length!==links.length||
       !links.every(([time,,name,x,y],i)=>points[i]?.[0]===time&&points[i][1]===name&&points[i][2]===x&&points[i][3]===y)){
      return {title:'Passers unavailable',short:'The local passing list could not be matched to this replay. You can still check the individual reception totals.'};
    }
    const zone=/zone|shad|strip/.test(text);
    if(/box|third|wing|wide|own half|penalty|attacking half|outside/.test(text))return {title:'Two views of the passers',short:'Ask about the whole pitch or the shaded zone.'};
    const name=people[0], groups=new Map();
    for(const [t,who,to,x,y] of links){
      if(to!==name || (zone && !inZone([t,to,x,y])))continue;
      if(!groups.has(who))groups.set(who,{name:who,n:0,times:[]});
      const g=groups.get(who);
      g.n++; g.times.push(t);
    }
    const rows=[...groups.values()].sort((a,b)=>b.n-a.n);
    const count=rows.reduce((v,r)=>v+r.n,0);
    const leader=rows[0];
    const summary=rows.length===0?'No completed passes reached him here.':
      rows.length===1?'Only '+leader.name+' found '+name+' here.':
      leader.n===rows[1].n?count+' passes from '+rows.length+' different players.':
      leader.name+' supplied '+leader.n+' of the '+count+' completed passes to '+name+'.';
    return {title:'Passes to '+name,kicker: (zone?'Target zone':'Whole pitch')+' · '+(first?'30′–45′':'45′–60′'),
      short:summary,rows,detail:rows.map(r=>r.name+' · '+r.times.map(stamp).join('  ')).join('\n')};
  }


  function recoveryAnswer(text,state) {
    if (/\b(?:wi[- ]?fi|internet|phone signal|connection|airplane mode|no signal|lose signal)\b/.test(text))
      return {title:'Keep your pick on this device',short:'Once set up, this replay can run on the laptop without venue Wi-Fi. If the page loses the local service, leave it open. A saved pick retries with the same ID when you reconnect. Results wait for confirmation.'};
    if (!/\b(?:temporal|workflow|worker|crash\w*|offline|reconnect\w*|recovery|recover\w*|duplicate\w*|durab\w*)\b/.test(text))return null;
    const s=state?.session, proof=s?.proof;
    const base={kicker:'How OFFBALL works',history:true};
    if(s?.phase==='interrupted')return {...base,title:'This replay was interrupted',short:'We could not verify this run. Open the history to inspect it or start a fresh replay.'};
    if(s?.phase==='done'&&proof?.verifiedMinutes===15&&s.result){
      const gap=s.after&&s.down?'Temporal accepted '+s.down+' match minutes while the worker was stopped. ':'';
      const dup=s.result.duplicates;
      return {...base,title:'One result for your pick',short:gap+'We checked all 15 minutes against the recording. '+proof.signals+' deliveries included '+dup+' duplicate'+(dup===1?'':'s')+'. Only '+s.result.read+' unique events counted towards the replay.'};
    }
    if(s?.killed&&!s.after)return {...base,title:'Your choice is safe',short:'The worker is the program that counts the passes. The test stopped it. Temporal keeps the incoming minutes so another worker can carry on with your original choice.'};
    return {...base,title:'What happens if the coach stops?',short:'Temporal keeps a record of your pick and the match minutes. If the program counting the passes stops, a replacement can use that record to continue. Repeated minutes count once.'};
  }

  function answer(q, state) {
    const text = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[’‘]/g,"'").replace(/[–‑]/g,'-').replace(/\s+/g,' ').trim();
    const people = Object.keys(subjects).filter(n => subjects[n].test(text))
      .sort((a,b) => text.search(subjects[a]) - text.search(subjects[b]));
    const players = people.length ? people : Object.keys(subjects);
    const s = state?.session;
    const ready = s?.phase === 'done';
    if (/\b(injur\w*|tired|fatigue\w*|fitness|hurt|exhausted)\b/.test(text)) return null;
    const teaching = recoveryAnswer(text,state) || explain(text,s);
    if (teaching) return teaching;
    if (/\b(unmarked|marked|free|followed|follow|in space|open|alone|defenders? near|defenders? close|covering|tracked)\b/.test(text) &&
        /did .*follow|really|was |were |how many|how often|who (?:was|had|got)|prove|actually|most/.test(text))
      return {title:'A pass is a clue',short:'We know who received the ball and where. These snapshots cannot tell us who was free for the whole move. Watch the nearest defender as the pass starts.'};
    if (/who (?:won|wins|scored) .*(?:game|match|final|winner|winning goal)|(?:final|full[- ]?time) (?:score|result)|winning goal|deciding goal/.test(text))
      return {title:'Beyond the challenge',short:'This replay stops at 60′. For the full match, open Matchday and choose Full-time.'};
    if (/\b(xg|cards?|fouls?|corners?|saves?|crosses|clearances?|bookings?|blocks?|heading|headers?|yellow|red card|distance|sprint\w*|km|speed|miles|possession|offside\w*|touch(?:es|ed)?|assists?|tackles?|duels?|interception\w*|dribbl\w*|odds|predict the score)\b/.test(text)) {
      return { title: 'Outside this replay', short: 'I can compare passes received by Ruiz, Morata and Olmo. Try “Who received the most in the final third?”' };
    }
    const window = text.match(/\b(\d{1,2})[′']?\s*(?:-|to)\s*(\d{1,2})\b/);
    if ((window && !['30-45','45-60'].includes(window[1]+'-'+window[2])) ||
        (/first (?:15|fifteen) min/.test(text) && !/after|restart|second half/.test(text)) ||
        /\b(?:last|first|next|past|previous) (?!15\b|fifteen\b)(?:\d+|ten|five|twenty|thirty|forty)\s*(?:min\w*|seconds?)\b/.test(text))
      return {title:'Two windows available',short:'This challenge compares 30′–45′ with 45′–60′. Use Matchday to move to another minute.'};
    if (/\b(?:who did .+ pass (?:the ball )?to|how many (?:completed )?pass\w* did (?:[a-z]+ ){1,3}(?:pass|make|complete|play|send|attempt|give)\b)/.test(text))
      return {title:'Passes received only',short:'These counts are for the player getting the ball. Ask “Who supplied Ruiz?” to see his passers.'};
    const guided = coachingCue(text,state) || suppliers(text,state,people) || explainLead(text,s,people);
    if (guided) return guided;
    const quantitative = /how many|who (?:got|had|received|led|gets)|\bmost\b|total|fewer|more pass|number of|compare|versus|\bvs\b|breakdown|across the|whole pitch|overall|how often|which minute|what time|who scored|who shot|how much|what (?:share|percent)|\bwhen did\b/.test(text);
    const passQ = /pass|recept|receiv|given the ball|zone|shad|strip|box|third|pitch|half|overall/.test(text);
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

    if (/outside|excluding/.test(text) && !/zone|shad|strip/.test(text))
      return {title:'Choose an area',short:'I can count passes outside the striped area, or inside either half, the final third or the penalty area.'};
    const area = /outside|excluding/.test(text) && /zone|shad|strip/.test(text) ? 'outside'
      : /penalty|box/.test(text) ? 'box'
      : /final third|last third|attacking third/.test(text) ? 'third'
      : /own half|deeper|spain.?s half/.test(text) ? 'deep'
      : /opposition half|attacking half|england.?s half/.test(text) ? 'high'
      : /wide|wings?|flanks?/.test(text) ? 'wide'
      : /whole|overall|all over|everywhere|anywhere|entire|across the/.test(text) ? 'all'
      : /zone|shad|strip|middle|central|inside/.test(text) ? 'zone'
      : passQ ? 'all' : 'zone';
    const first = /before|first half|30[′']?\s*(?:-|to)\s*45|previous/.test(text);
    const both = first && /after|second half|since|change/.test(text);
    const pts = s?.result?.receptions;
    if (first && !both) {
      if (area !== 'zone' && !state?.beforePoints) return {title:'30′–45′',short:'Only target-zone totals are available for this older replay.'};
      const rows = state?.beforePoints ? breakdown(state.beforePoints,players,area) :
        players.map(name => ({name, n:state.base[name]}));
      return { title:areas[area][0]+' · 30′–45′', short:'Completed passes received before half-time.',rows };
    }
    if (!ready) return {title:'Before the restart',short:s?'The result unlocks when your replay is verified. These counts are from before half-time.':'Make a pick first. The next 15 minutes stay hidden until your debrief.',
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
      area === 'outside' ? 'Every completed pass received outside the striped area.' : area === 'wide' ? 'The two outer quarters of the pitch width.' : 'Completed passes received in this area.';
    return {title:areas[area][0]+(before?' · 30′–45′ → 45′–60′':' · 45′–60′'),short,rows,
      caption:(before ? where+' Timestamps and pass map cover 45′–60′.' : where), area: ['all','zone'].includes(area)?area:null, detail:rows.map(r=>
        r.name+' · '+(r.times.map(stamp).join('  ')||'None')).join('\n')};
  }
  function stamp(t) {return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');}
  return {answer,breakdown,stamp};
})();
if (typeof module !== 'undefined') module.exports = MatchReads;
