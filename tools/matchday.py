"""Compile local StatsBomb fixtures into a small offline coaching library.

No source file is served. Each replay carries one set of event coordinates,
referenced from the minute cards. Player dots only come from matching 360 frames.
"""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))

from tools.insight_pack import build_pack, short, _event

DATA = ROOT / "data"
GAMES = (
    (3943043, "Final", "Berlin", "14 Jul"),
    (3942819, "Semi-final", "Dortmund", "10 Jul"),
    (3942752, "Semi-final", "Munich", "9 Jul"),
)


def compile_game(match_id, stage, city, date):
    final = match_id == 3943043
    event_file = DATA / ("events.json" if final else f"{match_id}.json")
    frame_file = DATA / ("three-sixty.json" if final else f"{match_id}-360.json")
    if not event_file.is_file():
        return None
    rows = json.loads(event_file.read_text())
    pack = build_pack(rows)
    # Use the event provider's announced positions, never interpolated tracking.
    pack["lineups"] = [
        {"formation": str(e["tactics"]["formation"]),
         "team": e["team"]["name"],
         "slots": [[p["position"]["id"], p["jersey_number"]]
                   for p in e["tactics"]["lineup"]]}
        for e in rows if e["type"]["name"] == "Starting XI"
    ]
    numbers = {}
    for row in rows[:2]:
        for slot in row["tactics"]["lineup"]:
            numbers[short(slot["player"])] = slot["jersey_number"]
    frames = {}
    if frame_file.is_file():
        frames = {f["event_uuid"]: f for f in json.loads(frame_file.read_text())}
    events = {}
    def add_event(event):
        uid = event["id"]
        if uid in events:
            return
        item = dict(event)
        frame = frames.get(uid)
        if frame:
            item["area"] = [round(n, 1) for n in frame["visible_area"]]
            item["dots"] = [
                [round(p["location"][0], 1), round(p["location"][1], 1),
                 int(p["teammate"]), int(p["actor"]), int(p["keeper"])]
                for p in frame["freeze_frame"]
            ]
        events[uid] = item

    # A shot can leave the three illustrative actions before the ten-minute
    # briefing ends. Keep every shot and its actual recorded final pass.
    source = {row["id"]: row for row in rows}
    shots = []
    for row in rows:
        if row["type"]["name"] != "Shot" or row["period"] != (1 if row["minute"] < 45 else 2):
            continue
        shot = _event(row)
        add_event(shot)
        shots.append(shot["id"])
        key = source.get(row["shot"].get("key_pass_id"))
        if key and key["team"] == row["team"] and key["period"] == row["period"]:
            assist = _event(key)
            if assist and assist["kind"] == "Pass" and assist["t"] <= shot["t"]:
                add_event(assist)
                events[shot["id"]]["setup"] = assist["id"]
        events[shot["id"]]["situation"] = row["shot"]["type"]["name"]
    pack["shots"] = shots

    for minute in pack["minutes"]:
        for report in minute["teams"]:
            for event in report["recent"]:
                add_event(event)
            report["recent"] = [event["id"] for event in report["recent"]]
            report["evidence"] = (report["evidence"] or {}).get("id")
            del report["before"], report["team"], report["opponent"]
    goals = [
        {"id":e["id"], "t":e["minute"] * 60 + e["second"], "who":short(e["player"]),
         "side":pack["teams"].index(e["team"]["name"])}
        for e in rows if e.get("shot", {}).get("outcome", {}).get("name") == "Goal"
    ]
    pack.update(id=match_id, stage=stage, city=city, date=date,
                events=events, goals=goals, numbers=numbers, count=len(rows))
    return pack


def generate():
    games = [game for args in GAMES if (game := compile_game(*args))]
    if not games or games[0]["id"] != GAMES[0][0]:
        raise ValueError("Run prepare.sh to cache the EURO 2024 final.")
    encoded = json.dumps(games, ensure_ascii=False, separators=(",",":"), allow_nan=False)
    path = ROOT / "web" / "fixtures.js"
    temp = path.with_suffix(".tmp")
    temp.write_text("const fixtures = " + encoded.replace("<",r"\u003c") + ";\n")
    temp.replace(path)
    # Deliver verified first-half coordinates for questions asked without Wi-Fi.
    import football
    import model
    before, minutes, _ = football.load()
    # Who supplied each reception? The second set is gated by the completed
    # receipt in the UI and checked against its ordered reception coordinates.
    links = [
        [[e["t"], e["who"], e["to"], *e["end"]] for e in window
         if e["kind"] == "Pass" and e["team"] == "Spain" and e["completed"]
         and e["to"] in model.CANDIDATES]
        for window in (before, sum(minutes, []))
    ]
    opening = model.apply({**model.fresh(), "receptions":[]}, before, set())
    path = ROOT / "web" / "opening.js"
    temp = path.with_suffix(".tmp")
    temp.write_text("const openingPoints = " + json.dumps(opening["receptions"]) + ";\n"
                    + "const receptionLinks = " + json.dumps(links).replace("<", r"\u003c") + ";\n")
    temp.replace(path)
    print(f"Offline matchday library · {len(games)} matches · {sum(g['count'] for g in games):,} events")


if __name__ == "__main__":
    generate()
