"""Make an on-device practice pack from first-half StatsBomb events.

The two consecutive passes must belong to the same possession. Both have to
have been completed. The second pass is concealed until the fan picks.
Nothing from this file is involved in scoring the Temporal replay.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import football
from tools.insight_pack import short
from tools.matchday import GAMES


def point(values):
    x, y = values[:2]
    if not (0 <= x <= 120 and 0 <= y <= 80):
        raise ValueError("Invalid pitch coordinates")
    return [round(x, 2), round(y, 2)]


def seconds(event):
    h, m, s = event["timestamp"].split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def completed(event):
    p = event.get("pass", {})
    return (
        "recipient" in p and "outcome" not in p and "type" not in p
        and p.get("length", 0) >= 6 and event.get("player", {}).get("id") is not None
    )


def pair(a, b, frame):
    if any(a[k] != b[k] for k in ("team", "period", "possession")):
        return
    if not (completed(a) and completed(b)):
        return
    if a["pass"]["recipient"]["id"] != b["player"]["id"]:
        return
    delta = seconds(b) - seconds(a)
    if not (0 < delta <= 5 and b["location"][0] >= 35):
        return
    attacker = a["player"]["id"]
    recipient = b["pass"]["recipient"]["id"]
    if not recipient or recipient == b["player"]["id"]:
        return
    # Use only the frame at the instant of release, never a later image.
    dots = []
    for player in (frame or {}).get("freeze_frame", []):
        x, y = player["location"][:2]
        if not player["actor"] and 0 <= x <= 120 and 0 <= y <= 80:
            dots.append([*point(player["location"]), int(player["teammate"])])
    return {
        "id": b["id"], "team": b["team"]["name"],
        "t": b["minute"] * 60 + b["second"],
        "via": [short(p) for p in
                (a["player"], b["player"], b["pass"]["recipient"])],
        "start": point(a["location"]), "received": point(a["pass"]["end_location"]),
        "ball": point(b["location"]), "end": point(b["pass"]["end_location"]),
        "back": recipient == attacker, "dt": round(delta, 1),
        "dots": dots,
        "area": [round(float(v), 2) for v in (frame or {}).get("visible_area", [])],
    }


def make_pack(events, frames):
    rows, seen, previous = [], set(), None
    for e in events:
        if e["period"] != 1 or e["id"] in seen:
            continue
        seen.add(e["id"])
        kind = e["type"]["name"]
        if kind in {"Shot", "Dispossessed", "Miscontrol", "Foul Committed", "Offside", "Half End"}:
            previous = None
        if kind != "Pass":
            continue
        if previous:
            row = pair(previous, e, frames.get(e["id"]))
            if row:
                rows.append(row)
        previous = e
    signature = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()[:16]
    return {"signature": signature, "cards": rows}


def practice_library(matches):
    packs = []
    for source, frame_path in matches:
        if not source.exists():
            continue
        events = json.loads(source.read_text())
        frames = {}
        if frame_path.is_file():
            frames = {row["event_uuid"]: row for row in json.loads(frame_path.read_text())}
        pack = make_pack(events, frames)
        title = " v ".join(row["team"]["name"] for row in events[:2])
        for row in pack["cards"]:
            row["game"] = title
        packs.extend(pack["cards"])
    signature = hashlib.sha256(json.dumps(packs, sort_keys=True).encode()).hexdigest()[:16]
    return {"signature": signature, "cards": packs}


def sources():
    yield football.DATA / "events.json", football.DATA / "three-sixty.json"
    for game, *_ in GAMES[1:]:
        yield football.DATA / f"{game}.json", football.DATA / f"{game}-360.json"


def emit(pack):
    raw = json.dumps(pack, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    return "window.practicePack = " + raw.replace("<", r"\u003c") + ";\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--events", type=Path)
    parser.add_argument("--frames", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "web" / "drills.js")
    args = parser.parse_args()
    if args.events:
        matches = [(args.events, args.frames or args.events.with_name("three-sixty.json"))]
    else:
        matches = sources()
    pack = practice_library(matches)
    output = emit(pack)
    temp = args.out.with_suffix(".tmp")
    temp.write_text(output)
    temp.replace(args.out)
    print(f"Practice ready · {len(pack['cards'])} decisions")
