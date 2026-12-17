"""Fetch the three recordings once. A partial transfer never replaces a good file."""
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from match_watch import FIXTURES

DATA = ROOT / 'data'
EXPECTED = {3943043: (3304,2882), 3942819: (3503,2967), 3942752: (3330,2946)}


def verified(path, match, is_frame):
    try:
        rows = json.loads(path.read_bytes())
        if len(rows) != EXPECTED[match][int(is_frame)]:
            return False
        if is_frame:
            ids = {e['id'] for e in json.loads((DATA / FIXTURES[match][0]).read_bytes())}
            return all(frame['event_uuid'] in ids for frame in rows)
        return (tuple(e["team"]["name"] for e in rows if e["type"]["name"] == "Starting XI")
                == FIXTURES[match][1] and len({e["id"] for e in rows}) == len(rows))
    except (OSError, ValueError, KeyError, TypeError):
        return False


def cache(match, is_frame):
    family = 'three-sixty' if is_frame else 'events'
    filename = ('three-sixty.json' if match == 3943043 else f'{match}-360.json') if is_frame else FIXTURES[match][0]
    path = DATA / filename
    if not verified(path, match, is_frame):
        part = path.with_suffix('.json.part')
        for project in ('hudl', 'statsbomb'):
            url = f'https://raw.githubusercontent.com/{project}/open-data/master/data/{family}/{match}.json'
            result = subprocess.run(['curl','-fLsS','--retry','1','--connect-timeout','5','--max-time','35',url,'-o',str(part)])
            if result.returncode == 0 and verified(part, match, is_frame):
                part.replace(path)
                break
        else:
            part.unlink(missing_ok=True)
            if path.exists():
                raise SystemExit(f'Unverified {path.name}. Check your connection and rerun bash prepare.sh.')
            print(f'Unavailable: {filename}. Run bash prepare.sh when back online.')
            return False
    print(f'{filename} · {EXPECTED[match][int(is_frame)]:,} records verified')
    return True


if __name__ == '__main__':
    DATA.mkdir(exist_ok=True)
    for match in FIXTURES:
        if cache(match, False):
            cache(match, True)
        elif match == 3943043:
            sys.exit('EURO final events required. Run bash prepare.sh once online.')
