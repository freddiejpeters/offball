"""A deliberately small, deterministic reader for StatsBomb open data."""
import json
from pathlib import Path

DATA = Path(__file__).parent / "data"
NAMES = {
    "Mikel Oyarzabal Ugarte":"Oyarzabal",
    "Daniel Olmo Carvajal":"Olmo", "Fabián Ruiz Peña":"Ruiz", "Álvaro Borja Morata Martín":"Morata",
    "Daniel Carvajal Ramos":"Carvajal", "Unai Simón Mendibil":"Simón", "Marc Cucurella Saseta":"Cucurella",
    "Robin Aime Robert Le Normand":"Le Normand", "Aymeric Laporte":"Laporte",
    "Nicholas Williams Arthuer":"Williams", "Lamine Yamal Nasraoui Ebana":"Yamal",
    "Martín Zubimendi Ibáñez":"Zubimendi", "Rodrigo Hernández Cascante":"Rodri"
}

def name(person):
    raw=person.get('name','')
    return NAMES.get(raw,raw.split(' ')[-1])

def compact(event):
    row = dict(id=event['id'], t=event['minute']*60+event['second'], team=event['team']['name'],
               kind=event['type']['name'], who=name(event.get('player',{})), pos=event.get('location',[])[:2])
    if 'pass' in event:
        p=event['pass']
        row.update(to=name(p.get('recipient',{})), end=p['end_location'][:2], completed='outcome' not in p)
    if 'shot' in event:
        p=event['shot']
        row.update(end=p['end_location'][:2], outcome=p['outcome']['name'])
    return row

def load():
    events=json.loads((DATA/'events.json').read_text())
    assert len(events)==3304 and events[0]['team']['name']=='Spain' and events[1]['team']['name']=='England', 'Unexpected fixture'
    frames={}
    if (DATA/'three-sixty.json').exists():
        frames={f['event_uuid']:f for f in json.loads((DATA/'three-sixty.json').read_text())}
    before=[compact(e) for e in events if e['period']==1 and 30<=e['minute']<45]
    chunks=[[] for _ in range(15)]
    for e in events:
        if e['period']==2 and 45<=e['minute']<60:
            chunks[e['minute']-45].append(compact(e))
    return before,chunks,frames

def from_frame(frame):
    if not frame: return {}
    return dict(area=[round(x,2) for x in frame['visible_area']],
                dots=[[round(p['location'][0],2),round(p['location'][1],2),p['teammate'],p['actor'],p['keeper']] for p in frame['freeze_frame']])

def minute_highlight(events,frames):
    # Use the biggest attacking advance if this minute contains no featured sequence.
    featured=showcase(events,frames)
    if featured: return featured[-1]
    options=[e for e in events if e['team']=='Spain' and e['kind']=='Pass' and e['completed'] and e['to']]
    if not options: return None
    e=max(options,key=lambda row:row['end'][0]-row['pos'][0])
    return {**e,**from_frame(frames.get(e['id']))}

def showcase(events,frames):
    """Only actions a fan has already reached, with true per-event snapshots."""
    out=[]
    for e in events:
        if e['team']!='Spain' or e['kind'] not in ('Shot','Pass'): continue
        if e['kind']=='Shot' or 46*60+2<=e['t']<=46*60+9 or 48*60+9<=e['t']<=48*60+19 or qualifies(e):
            out.append({**e,**from_frame(frames.get(e['id']))})
    return out

def qualifies(e):
    return (e['team']=='Spain' and e['kind']=='Pass' and e['completed']
            and e['to'] in ('Olmo','Ruiz','Morata') and e['end'][0]>=60 and 20<=e['end'][1]<=60)

def later_move(frames):
    events=json.loads((DATA/'events.json').read_text())
    seq=[compact(e) for e in events if e['period']==2 and e['minute']==85 and e['second']>=47
        and e['team']['name']=='Spain' and e['type']['name'] in ('Pass','Shot')]
    assert len(seq)==6 and seq[3]['to']=='Cucurella' and seq[4]['to']==seq[5]['who'] and seq[5]['outcome']=='Goal'
    return [{**e,**from_frame(frames.get(e['id']))} for e in seq]
