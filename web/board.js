'use strict';
const pitch=document.querySelector('#pitch');
const lime='#c4fb59', ink='#0e1c17';
const person={Olmo:['Dani Olmo',10,'Attacking midfield'],Ruiz:['Fabián Ruiz',8,'Central midfield'],Morata:['Álvaro Morata',7,'Centre forward']};
const no={Oyarzabal:21,Olmo:10,Ruiz:8,Morata:7,Carvajal:2,Simón:23,Cucurella:24,'Le Normand':3,Laporte:14,Williams:17,Yamal:19,Zubimendi:18,Rodri:16};
const xy=([x,y])=>[31+x*838/120,26+y*498/80];
const reduced=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
function turf(zone=true){
 const stripes=Array.from({length:12},(_,i)=>i%2?'':`<rect x="${31+838*i/12}" y="0" width="69.84" height="550" fill="#b0ffb1" opacity=".045"/>`).join('');
 const end=`<path d="M31 125H162V425H31M31 206H75V344H31M162 218A69 69 0 0 1 162 332M31 35q9 0 9-9M31 515q9 0 9 9"/><circle cx="120" cy="275" r="3" fill="#fff" stroke="none"/><path d="M31 245H15V305H31" stroke-width="3" fill="url(#net)"/>`;
 return `<defs>
 <linearGradient id="grass" x1=".1" y1=".1" x2=".85" y2="1"><stop stop-color="#21704c"/><stop offset="1" stop-color="#12543d"/></linearGradient>
 <radialGradient id="shade" r=".71"><stop offset=".4" stop-color="#021e14" stop-opacity="0"/><stop offset="1" stop-color="#031d17" stop-opacity=".63"/></radialGradient>
 <radialGradient id="shine" cx=".4" cy=".2" r=".88"><stop stop-color="white" stop-opacity=".24"/><stop offset=".6" stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="#171a18" stop-opacity=".19"/></radialGradient>
 <pattern id="net" width="4" height="4" patternUnits="userSpaceOnUse"><path stroke="white" stroke-width=".7" d="M0 0h4v4" fill="none"/></pattern>
 <pattern id="cut" width="15" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="4" height="15" fill="#d1ff61" opacity=".13"/></pattern>
 <marker id="arrow" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0 10 5 0 10 2.5 5Z" fill="${lime}"/></marker>
 <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/></filter>
 </defs>
 <rect width="900" height="550" fill="url(#grass)"/>${stripes}<rect width="900" height="550" filter="url(#grain)" opacity=".065"/>
 <rect width="900" height="550" fill="url(#shade)"/>
 <g fill="none" stroke="#d0f8df" stroke-width="2.1" opacity=".62">
 <rect x="31" y="26" width="838" height="498"/><circle cx="450" cy="275" r="69"/><circle cx="450" cy="275" r="3" fill="white"/><path d="M450 26V524"/>${end}<g transform="translate(900 0) scale(-1 1)">${end}</g></g>
 ${zone?'<rect x="450" y="150.5" width="419" height="249" fill="#d3fd5630" stroke="#d0fc6a" stroke-dasharray="8 7" stroke-width="2.2" rx="3"/><rect x="450" y="150.5" width="419" height="249" fill="url(#cut)"/>':''}`;
}
function label(x,y,str,hot=false){
 const scale=window.innerWidth<=620?1.48:1.08;
 const w=(str.length*9.4+24)*scale;
 x=Math.max(w/2+6,Math.min(894-w/2,x)); y=Math.max(23,Math.min(527,y));
 return `<g transform="translate(${x},${y}) scale(${scale})"><rect x="${-w/(2*scale)}" y="-14" width="${w/scale}" height="28" fill="${hot?lime:'#0d231dee'}" rx="7"/><text y="6" font-size="17" fill="${hot?ink:'white'}" text-anchor="middle" font-weight="660">${str}</text></g>`;
}
function marker(x,y,num,esp,hot=false,r=18){
 const fill=esp?'#f03143':'#fafbf8';
 return `<g transform="translate(${x} ${y})">
 ${hot?`<circle r="${r+13}" fill="#c4fb5930">${reduced?'':`<animate attributeName="r" values="${r+6};${r+21};${r+6}" dur="2.4s" repeatCount="indefinite"/>`}</circle><circle r="${r+6}" fill="none" stroke="${lime}" stroke-width="3"/>`:''}
 <ellipse rx="${r+1}" ry="${r}" cy="4" fill="#001a1790"/>
 <circle r="${r}" fill="${fill}" stroke="${esp?'#ff9297':'#fff'}" stroke-width="1.6"/><circle r="${r}" fill="url(#shine)"/>
 <text text-anchor="middle" y="5.9" font-size="17" font-weight="760" fill="${esp?'white':'#192720'}">${num}</text></g>`;
}
function line(a,b,anim=false){
 const d=`M${a.join(' ')} L${b.join(' ')}`;
 return `<path d="${d}" stroke="#17361980" stroke-width="7" fill="none"/><path d="${d}" stroke="${lime}" stroke-width="4" stroke-dasharray="${anim?'none':'9 7'}" fill="none" marker-end="url(#arrow)"/>
 ${anim&&!reduced?`<circle r="7" fill="white" stroke="#081e11" stroke-width="2"><animateMotion path="${d}" dur=".85s" fill="freeze"/></circle>`:''}`;
}
function drawShape(after,chosen){
 let esp=[[74,275,23],[245,84,24],[187,193,14],[187,350,3],[248,461,2],
  [after?368:325,after?343:275,after?18:16,after?'Zubimendi':'Rodri'],
  [after?368:513,after?191:203,8,'Ruiz'],[after?602:516,after?274:342,10,'Olmo'],
  [624,70,17],[623,469,19],[706,327,7,'Morata']];
 let eng=[[823,275,1],[718,95,2],[748,216,5],[774,376,6],[715,451,3],
  [after?455:570,after?157:210,26],[after?491:566,after?320:351,4],[418,83,7],[after?414:386,after?281:265,11],[407,449,10],[274,272,9]];
 let art=turf()+(after?`<g fill="${lime}" opacity=".1"><path d="M368 191L368 343L602 274Z"/></g>`:'');
 if(after) art+=`<path d="M368 191L368 343L602 274Z" fill="none" stroke="#c4fa59" stroke-width="2.5" opacity=".55" stroke-dasharray="6 6"/>`+line([511,201],[397,191])+line([514,344],[574,295]);
 else art+=`<path d="M325 275L513 203L516 342Z" fill="#c4fa5920" stroke="#c4fa59" stroke-width="2.5" stroke-dasharray="6 6"/>`;
 for(const [x,y,n] of eng) art+=marker(x,y,n,false);
 for(const [x,y,n,s] of esp) art+=marker(x,y,n,true,s===chosen,s===chosen?21:18);
 for(const [x,y,n,s] of esp) if(s) art+=label(x,y+(s===chosen?46:39),s,s===chosen);
 if(!session()&&!pending){
  for(const [x,y,n,s] of esp) if(person[s]) art+='<rect data-player="'+s+'" x="'+(x-43)+'" y="'+(y-36)+'" width="86" height="96" rx="20" fill="transparent" style="cursor:pointer"/>';
 }
 art+=`<g transform="translate(52 498)" fill="#e7fff3" opacity=".87"><path d="M0 0h58l-8 -6m8 6 -8 6" stroke="#e7fff3" stroke-width="2.5" fill="none"/><text x="69" y="5" font-size="14" letter-spacing="1.5" font-weight="640">SPAIN</text></g>`;
 pitch.innerHTML=art;
 pitch.setAttribute('aria-label',`Illustration of Spain attacking right. ${after?'Ruiz sits deeper alongside Zubimendi.':'Rodri at the base of midfield.'} ${chosen||'No player'} highlighted. The shaded area is the middle half of the pitch width in England’s half.`);
}
function kitMarker(teamName,x,y,n,ours,hot,r){
 const colour={Spain:'#ee354a',England:'#f7f7f7',Netherlands:'#ffa83e',France:'#4084ff'}[teamName]||'#ee354a';
 const dark=teamName==='England'||teamName==='Netherlands';
 const piece=marker(x,y,n,ours,hot,r);
 if(teamName==='Spain')return piece;
 if(!ours)return piece.replace('#fafbf8','#eb4f62').replace('#192720','white');
 return piece.replace('#f03143',colour).replace('#ff9297','#f8ffef').replace('fill="white"','fill="'+(dark?'#192720':'white')+'"');
}
function drawFrame(e,number=no[e.who]||'',teamName='Spain'){
 const player=(...args)=>kitMarker(teamName,...args);
 const a=xy(e.pos), b=xy(e.end);
 let art=turf(false);
 if(e.area){
  const points=[];for(let j=0;j<e.area.length;j+=2)points.push(xy(e.area.slice(j,j+2)).join(' '));
  art+=`<path d="M0 0H900V550H0Z M${points.join(' L')}Z" fill="#07151285" fill-rule="evenodd"/><polygon points="${points.join(' ')}" fill="none" stroke="#e7ffe980" stroke-dasharray="7 7" stroke-width="2"/>`;
 }
 for(const [px,py,team,actor,gk] of e.dots||[]){
   if(!actor)art+=player(...xy([px,py]),gk?'G':'',team,false,13);
 }
 art+=line(a,b,true)+player(...a,number,true,true,19);
 const actorDy=a[1]>450?-46:a[1]<80?46:b[1]>a[1]?-46:46;
 art+=label(a[0],a[1]+actorDy,e.who,true);
 art+=`<circle cx="${b[0]}" cy="${b[1]}" r="9" stroke="${lime}" stroke-width="3" fill="#102415"/>`;
 art+=label(b[0],b[1]+(b[1]>470?-34:b[1]<60?34:actorDy>0?-34:34),e.to||outcome(e));
 pitch.innerHTML=art;
 pitch.setAttribute('aria-label',`${time(e.t)} · ${e.who} ${e.to?'passes to '+e.to:outcome(e)}. ${e.dots?'Recorded snapshot':'Action coordinates only'}.`);
}

// Only replayed endpoints from the completed workflow are available here.
const mapColours={Ruiz:'#8fddff',Olmo:'#d3fc6d',Morata:'#ffd0b1'};
function receptionMap(area='all',focus=''){
 const s=session(),points=s?.result?.receptions;
 if(!points||!done())return;
 stopFilm();mode='map';
 const inside=([t,n,x,y])=>x>=60&&y>=20&&y<=60;
 const show=p=>area==='all'||inside(p);
 const count=n=>points.filter(p=>p[1]===n&&show(p)).length;
 const rows=Object.keys(mapColours).sort((a,b)=>count(b)-count(a));
 const number=points.filter(show).length;
 const zone=area==='zone';
 $('mode').innerHTML=['all','zone'].map(k=>'<button data-area="'+k+'" aria-pressed="'+(area===k)+'" class="'+(area===k?'sel':'')+'">'+(k==='zone'?'Target zone':'Whole pitch')+'</button>').join('');
 $('boardLabel').textContent='Pass map';
 const dots=points.map(p=>{
   const [t,n]=p,[x,y]=xy(p.slice(2));
   const on=(!focus||focus===n)&&show(p);
   return '<g transform="translate('+x+' '+y+')" opacity="'+(on?1:.15)+'"><title>'+n+' · '+time(t)+'</title><circle r="16" fill="'+mapColours[n]+'" stroke="#102223" stroke-width="2"/><text font-size="16" font-weight="800" fill="#101a1d" y="5.5" text-anchor="middle">'+no[n]+'</text></g>';
 }).join('');
 pitch.innerHTML=turf(zone)+dots;
 pitch.setAttribute('aria-label','Spain attack right. '+rows.map(n=>n+' received '+count(n)).join(', ')+'. '+(focus?focus+' highlighted.':''));
 $('lower').innerHTML='<div class="row"><div class="legend mapLegend">'+rows.map(n=>'<span><b class="swatch" style="--sw:'+mapColours[n]+'"></b>'+n+'</span>').join('')+'</div><span class="smallcaps">Spain →</span></div><div class="cue">Each dot marks where a completed pass ended. Select a player to isolate his receptions.</div>';
 $('coach').innerHTML=eye('45′–60′ · '+number+' receptions')+'<h1>'+(zone?'Olmo leads here.':'Ruiz saw more ball.')+'</h1><p>'+(zone?'Four of Olmo’s five receptions came here. Ruiz received just one of his 16 in this zone.':'Ruiz was still vital to Spain. Switch to the target zone to see where his role changed.')+'</p><div class="block">'+rows.map(n=>'<button class="pick mapPick '+(focus===n?'selected':'')+'" data-isolate="'+n+'" data-scope="'+area+'" aria-pressed="'+(focus===n)+'">'+shirt(no[n])+'<b>'+n+'</b><span class="track"><b style="background:'+mapColours[n]+';width:'+100*count(n)/count(rows[0])+'%"></b></span><b>'+count(n)+'</b></button>').join('')+'</div><button class="primary" data-area="'+(zone?'all':'zone')+'">'+(zone?'Show whole pitch':'Show target zone')+' '+ic('switch')+'</button><button class="secondary" data-act="back">Back to debrief</button>';
 document.querySelectorAll('[data-isolate]').forEach(btn=>btn.onclick=()=>receptionMap(area,focus===btn.dataset.isolate?'':btn.dataset.isolate));
 document.querySelectorAll('[data-area]').forEach(btn=>btn.onclick=()=>receptionMap(btn.dataset.area,focus));
}
