import json, os, sqlite3
from pathlib import Path
from contextlib import closing
ROOT=Path(__file__).resolve().parent
STATE=Path(os.getenv('OFFBALL_STATE',str(ROOT/'.state')))
STATE.mkdir(exist_ok=True)
DB=STATE/'offball.db'

def connect():
    return sqlite3.connect(DB,timeout=4)

def init():
    with closing(connect()) as db,db:
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, state TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS debriefs (id TEXT PRIMARY KEY, report TEXT NOT NULL)')

def put(state):
    with closing(connect()) as db,db:
        db.execute('INSERT OR REPLACE INTO sessions VALUES (?,?)',(state['id'],json.dumps(state)))

def all_sessions():
    with closing(connect()) as db:
        return {key:json.loads(data) for key,data in db.execute('SELECT id,state FROM sessions')}

def record(key,result):
    with closing(connect()) as db,db:
        db.execute("INSERT OR IGNORE INTO debriefs VALUES (?,?)",(key,json.dumps(result,sort_keys=True)))
        return db.execute('SELECT count(*) FROM debriefs WHERE id=?',(key,)).fetchone()[0]

def read_receipt(key):
    with closing(connect()) as db:
        row=db.execute('SELECT report FROM debriefs WHERE id=?',(key,)).fetchone()
        return json.loads(row[0]) if row else None
