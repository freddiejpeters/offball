"""Create a private, self-contained football rehearsal when the server is unavailable."""
import sys,json,base64,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import football,model
web=root/'web'
def uri(name,kind):
    return 'data:'+kind+';base64,'+base64.b64encode((web/name).read_bytes()).decode('ascii')
html=(web/'index.html').read_text()
html=html.replace('<link rel="stylesheet" href="matchday.css">','')
html=re.sub(r'<nav class="routes".*?</nav>', '', html, flags=re.S)
html=html.replace('<link rel="stylesheet" href="practice.css">','')
html=html.replace('<script src="opening.js" defer></script>','').replace('<script src="analysis.js" defer></script>','')
before,minutes,frames=football.load()
data={"base":model.apply(model.fresh(),before,set())["counts"],
      "clips":football.showcase(sum(minutes,[]),frames),
      "result":model.apply(model.fresh(),sum(minutes,[]),set()),
      "highlight":[None]+[football.minute_highlight(batch,frames) for batch in minutes],
      "events":[sum(map(len,minutes[:i])) for i in range(16)]}
css=(web/'style.css').read_text()
for font in ('inter','geist-mono'):
    css=css.replace('url('+font+'.woff2)','url('+uri(font+'.woff2','font/woff2')+')')
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+' #link,.toggle,#evidence,[data-act="proof"]{display:none!important}</style>')
html=html.replace('src="mark.svg"','src="'+uri('mark.svg','image/svg+xml')+'"').replace('href="mark.svg"','href="'+uri('mark.svg','image/svg+xml')+'"').replace('src="statsbomb.png"','src="'+uri('statsbomb.png','image/png')+'"')
html=html.replace('Powered by <b>Temporal</b>','Offline rehearsal · No Temporal connection').replace('OFFBALL —','OFFBALL · Film only —')
html=html.replace('<script src="board.js" defer></script>','').replace('<script src="main.js" defer></script>','')
html=html.replace('<script src="proof.js" defer></script>','')
html=html.replace('<script src="companion.js" defer></script>','')
js=(web/'main.js').read_text()
js=js[:js.index('async function request(')]+"""
function resetMatch(){stopFilm();key="";chosen="";lastKey="";mode="";sync()}
function sync(){
  state={base:recording.base,score:[0,0],session:null,clips:[],read:0};
  $('statusText').textContent='Film only';
  $('status').style.setProperty('--led','#ffca72');
  $('status').onclick=()=>modal('source');
  draw();
}
function begin(){
 if(session()||!chosen)return;
 const s={pick:chosen,coach:'Olmo',chaos:false,phase:'playing',sent:0,logs:[]};
 state.session=s;
 function tick(){
  state.read=recording.events[s.sent];
  state.clips=recording.clips.filter(e=>e.t<(45+s.sent)*60);
  state.highlight=recording.highlight[s.sent];
  state.score=[state.clips.some(e=>e.outcome==='Goal')?1:0,0];
  if(s.sent===15){
   s.phase='done';s.result={...recording.result,winner:'Olmo',fanRight:s.pick==='Olmo'};
  }
  draw();
  if(s.sent<15)setTimeout(()=>{s.sent++;tick()},780);
 }
 tick();
}
"""+js[js.index("document.addEventListener('click'"):]
js=js[:js.index("$('link').onclick")]+"$('ask').onclick=openCoach;"+"sync();"
js=js.replace("if('serviceWorker' in navigator){","if(false){").replace("let pending=vault.get('outbox'),paused=!!vault.get('paused')","let pending=null,paused=false")
js=js.replace("typeof resumeSaved==='function'","false")
js=js.replace(" status();","").replace("let key=saved()","let key=''").replace("const sessionKey='offball.v1'","const sessionKey='offball.film'")
js=js[:js.index(" $('evidence').innerHTML")]+"\n}\n"+js[js.index("function modal(type"):]
js=js.replace("const down=!state.pid&&s.killed;","const down=false;").replace("state.pid?'Worker '+state.pid:'Starting worker'","'Recorded match'")
js=js.replace("s.logs.length","s.logs.length").replace("Open the Temporal button to inspect the history.","This standalone file shows the match only.")
js=js.replace("The coach’s pick is fixed before the feed starts.","This offline rehearsal uses the recorded result without Temporal.")
html=html.replace('</body>','<script>'+(web/'companion.js').read_text()+'</script><script>const recording='+json.dumps(data,separators=(',',':'))+';</script><script>'+(web/'board.js').read_text()+'</script><script>'+js+'</script></body>')
out=Path(sys.argv[1]) if len(sys.argv)>1 else root/'.state'/'OFFBALL-film.html'
out.parent.mkdir(exist_ok=True,parents=True)
out.write_text(html)
print('Offline rehearsal:',out)
