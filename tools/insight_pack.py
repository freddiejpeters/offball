"""Generate two fan perspectives at each minute, including second-half added time.

Coordinates are StatsBomb's 120 × 80, with the team on the ball attacking right.
Minute m excludes events at m:00. The rolling ten minutes omit first-half added
time. That period's goals enter the score only after the second half starts.
A final partial minute closes at the next whole-minute boundary. Extra time and
shootouts are excluded.
Pass share is a count of completed passes, never possession time.
"""
from collections import Counter
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))

from football import name

WINDOW = 10
LANES = ("left", "centre", "right")
NICKNAMES = {
    "José Ignacio Fernández Iglesias": "Nacho",
    "Mikel Merino Zazón": "Merino",
    "Stefan de Vrij": "de Vrij",
    "Virgil van Dijk": "van Dijk",
    "Daniel Vivian Moreno": "Vivian",
    "Ferrán Torres García": "Torres",
    "Jesús Navas González": "Navas",
    "Kylian Mbappé Lottin": "Mbappé",
    "Randal Kolo Muani": "Kolo Muani",
}


def short(player):
    return NICKNAMES.get(player.get("name"), name(player))


def inside_box(point):
    return point[0] >= 102 and 18 <= point[1] <= 62


def lane(point):
    return LANES[min(2, int(point[1] * 3 / 80))]


def _event(row):
    """Project just a shot or completed pass. Never export the source event."""
    kind = row["type"]["name"]
    if kind not in ("Pass", "Shot"):
        return None
    play = row[kind.lower()]
    if kind == "Pass" and "outcome" in play:
        return None
    return {
        "id": row["id"], "t": row["minute"] * 60 + row["second"],
        "kind": kind, "team": row["team"]["name"],
        "who": short(row.get("player", {})), "to": short(play.get("recipient", {})),
        "pos": row["location"][:2], "end": play["end_location"][:2],
        "outcome": play.get("outcome", {}).get("name", ""),
    }


def _groups(plays, team):
    ours = [e for e in plays if e["team"] == team]
    passes = [e for e in ours if e["kind"] == "Pass"]
    shots = [e for e in ours if e["kind"] == "Shot"]
    entries = [e for e in passes if e["pos"][0] < 80 <= e["end"][0]]
    box = [e for e in passes if not inside_box(e["pos"]) and inside_box(e["end"])]
    return passes, shots, entries, box


def _counts(groups, share):
    passes, shots, entries, box = groups
    channels = Counter(lane(e["end"]) for e in entries)
    return {
        "passes": len(passes), "share": share, "entries": len(entries),
        "box": len(box), "shots": len(shots),
        **{side: channels[side] for side in LANES},
    }


def _start(text):
    return text[:1].upper() + text[1:]


def _number(n, noun):
    suffix = "" if n == 1 else "es" if noun.endswith("s") else "s"
    return f"{n} {noun}{suffix}"


def _buildup(shot, passes, links):
    """Return up to two known passes before a shot, from the same possession."""
    info = links[shot["id"]]
    feed_id = info["key_pass"]
    if not feed_id or info["possession"] is None:
        return []
    prior = []
    for p in passes:
        if p["t"] > shot["t"] or links[p["id"]]["possession"] != info["possession"]:
            continue
        if p["id"] == feed_id:
            if (prior and prior[-1]["to"] == p["who"]
                    and p["t"] - prior[-1]["t"] <= 8):
                return [prior[-1], p]
            return [p]
        prior.append(p)
    return []


def _goal_cue(shot, passes, links):
    who = shot["who"]
    info = links[shot["id"]]
    if info["type"] == "Penalty":
        return (
            f"{who} from the spot",
            f"{who} converted a penalty. It counts as a shot, even without a pass into the box.",
            "When judging open play, look at the other shots separately.",
            shot,
        )

    buildup = _buildup(shot, passes, links)
    if buildup:
        feed = buildup[-1]
        giver = feed["who"]
        if len(buildup) == 2:
            prior = buildup[0]
            elapsed = shot["t"] - prior["t"]
            if prior["who"] == who and 0 < elapsed <= 6:
                return (
                    "The passer became the runner",
                    f"{who} played to {giver}, got the ball back and scored in "
                    f"{_number(elapsed, 'second')}.",
                    f"Follow {who} after the first pass. Who can see both him and the ball?",
                    feed,
                )
            # The winger received on one side and found a player across the centre line.
            start, finish = prior["end"][1], feed["end"][1]
            if (lane(prior["end"]) != "centre" and (start - 40) * (finish - 40) < 0
                    and abs(start - finish) >= 24):
                return (
                    "Find the far side",
                    f"{_start(giver)} received on the {lane(prior['end'])}, then found {who} "
                    "across the box for the goal.",
                    f"Follow {who} while the ball is on the other wing. Who checks over a shoulder?",
                    feed,
                )
        if inside_box(feed["pos"]) and feed["end"][0] < 102:
            return (
                "A step back to shoot",
                f"{_start(giver)} laid the ball back from inside the box. {who} scored from outside it.",
                "Watch the edge of the box. Does a midfielder stay there to stop the return pass?",
                feed,
            )
        if links[feed["id"]]["cross"] and info["body"] == "Head":
            return (
                "Meet the cross",
                f"{_start(who)} headed in a cross from {giver} on the {lane(feed['pos'])}.",
                "Watch the striker before the cross. Does he start behind a defender or in front?",
                feed,
            )
        if not inside_box(feed["pos"]) and inside_box(feed["end"]):
            side = lane(feed["pos"])
            return (
                "Find the runner",
                f"From the {side}, {giver} picked out {who} in the box for the goal.",
                f"Watch {who} as the pass leaves {giver}’s boot. Which way does the defender turn?",
                feed,
            )

    if not inside_box(shot["pos"]):
        return (
            "Room to shoot?",
            f"{_start(who)} scored from outside the box. The danger started before the last line of defence.",
            "Check the gap between midfield and defence. Who can step out to block the shot?",
            shot,
        )
    return (
        f"{who} in the box",
        f"{_start(who)} scored from inside the area.",
        "Who is goal-side of the shooter when the ball arrives?",
        shot,
    )


def _cluster(shots, links):
    """One corner with several rebounds is not several separate attacks."""
    for i in range(len(shots) - 1, 0, -1):
        end = shots[i]
        pid = links[end["id"]]["possession"]
        if pid is None:
            continue
        nearby = [s for s in shots[:i+1]
                  if links[s["id"]]["possession"] == pid and end["t"] - s["t"] <= 6]
        if len(nearby) >= 2:
            return nearby
    return []


def _lane_cue(side):
    if side == "centre":
        return "If a centre-back steps out, look for a run into the space he leaves."
    other = "left" if side == "right" else "right"
    return f"Look away from the ball. Is the {other} winger free if the defence shifts across?"


def _shot_cue(shot, passes, links):
    """Use the recorded outcome without guessing placement from a two-dimensional end point."""
    shooter = shot["who"]
    setup = _buildup(shot, passes, links)
    area = "inside" if inside_box(shot["pos"]) else "outside"
    outcome = {
        "Saved": "was saved", "Blocked": "was blocked", "Post": "hit the woodwork",
        "Wayward": "went off target", "Off T": "went off target", "Goal": "went in",
    }.get(shot["outcome"])
    action = "header" if links[shot["id"]]["body"] == "Head" else "shot"
    fact = (f"{_start(shooter)}’s {action} from {area} the box {outcome}." if outcome
            else f"{shooter} shot from {area} the box.")
    if setup and links[setup[-1]["id"]]["cross"]:
        return (
            "Watch the cross",
            f"{_start(setup[-1]['who'])} crossed. {fact}",
            "Look for the defender at the far post. Can he see the runner behind him?",
            setup[-1],
        )
    if area == "outside":
        return (
            "A shot from distance", fact,
            "Watch the nearest midfielder. Can he close the shooter down without opening a pass?",
            shot,
        )
    return (
        "Inside the area", fact,
        "As the shot comes in, who moves first towards a possible rebound?",
        shot,
    )


def _read(minute, team, opponent, groups, now, before, links):
    """Prioritise linked actions, then shifts supported by two complete windows."""
    passes, shots, entries, box = groups
    team = "The Netherlands" if team == "Netherlands" else team
    midfield = "the Dutch midfield" if opponent == "Netherlands" else f"{opponent}’s midfield"
    if minute == 0:
        return ("Read the opening shape", "Kick-off. There are no completed minutes yet.",
                "Watch the two full-backs. Do both push up or does one stay back?", None)

    goals = [s for s in shots if s["outcome"] == "Goal"
             and (minute * 60 - s["t"] <= 120 or minute >= 90)]
    if goals:
        return _goal_cue(goals[-1], passes, links)

    cluster = _cluster(shots, links)
    if cluster:
        headers = all(links[s["id"]]["body"] == "Head" for s in cluster)
        corner = links[cluster[0]["id"]]["pattern"] == "From Corner"
        action = "headers" if headers else "shots"
        origin = "one corner" if corner else "one attack"
        detail = (f"{team} had {len(cluster)} {action} in one possession. "
                  "Look at how little time separated the attempts.")
        if len(cluster) == 3 and cluster[0]["who"] == cluster[-1]["who"]:
            detail = (f"{cluster[0]['who']} tried first, {cluster[1]['who']} followed up, "
                      f"then {cluster[-1]['who']} tried again. All three came from {origin}.")
        return (
            f"{len(cluster)} {action}, {origin}",
            detail,
            "After the first effort, follow the second ball. Who picks up the next runner?",
            cluster[0],
        )

    if not passes and not shots:
        return (
            "Look for the outlet",
            f"{team} have no completed passes or shots in this spell.",
            "When the ball changes hands, who makes himself available for the first pass?",
            None,
        )

    third, previous = len(entries), before["entries"]
    attempts, prior_attempts = len(shots), before["shots"]
    side = max(LANES, key=now.get)
    wide = now[side] >= 3 and now[side] * 5 >= third * 3
    if wide:
        feed = next(p for p in reversed(entries) if lane(p["end"]) == side)

    if minute >= 2 * WINDOW:
        if third < previous and attempts > prior_attempts and attempts >= 2:
            return (
                "Fewer entries, more shots",
                f"Passes into the final third fell from {previous} to {third}. "
                f"Shots rose from {prior_attempts} to {attempts}.",
                "Where did the move start? Winning the ball high can skip the entry pass.",
                shots[-1],
            )
        if third > previous and attempts < prior_attempts and third >= 3:
            return (
                "More entries, fewer shots",
                f"Passes into the final third rose from {previous} to {third}. "
                f"Shots fell from {prior_attempts} to {attempts}.",
                (f"{now[side]} went to the {side}. Watch for a run inside the full-back."
                 if wide and side != "centre" else
                 "Check the receiver’s first touch. Can he turn or must he play backwards?"),
                feed if wide else entries[-1],
            )
        if attempts >= prior_attempts + 2:
            close = sum(inside_box(s["pos"]) for s in shots)
            location = ("All came from inside the box." if close == attempts else
                        "All came from outside the box." if close == 0 else
                        f"{close} came from inside the box.")
            return (
                "More shots at goal",
                f"{team} had {_number(attempts, 'shot')}, up from {prior_attempts} "
                f"in the previous ten minutes. {location}",
                "Watch which defender steps towards the shooter and which covers the next pass.",
                shots[-1],
            )
        if third == 0 and previous >= 2 and not attempts and not box:
            return (
                "A missing forward pass",
                f"{team} completed {previous} passes into the final third in the previous "
                "ten minutes and none in this spell.",
                "Check for a carry down the wing. A player running the ball in won’t add to this count.",
                passes[-1],
            )

    if wide:
        route = "through the middle" if side == "centre" else f"on the {side}"
        old_side = max(LANES, key=before.get)
        if (minute >= 2 * WINDOW and old_side != side and before[old_side] >= 3
                and before[old_side] * 5 >= previous * 3):
            return (
                "A change of route",
                f"{before[old_side]} of {previous} entry passes went to the {old_side} "
                f"in the previous ten. Now {now[side]} of {third} go to the {side}.",
                _lane_cue(side),
                feed,
            )
        return (
            "Through the middle" if side == "centre" else f"Down the {side}",
            f"{now[side]} of {third} completed passes into the final third arrived {route}.",
            _lane_cue(side),
            feed,
        )

    if minute >= 2 * WINDOW and len(box) >= 2 and len(box) > before["box"]:
        return (
            "Finding the penalty area",
            f"{team} completed {len(box)} passes into the box, "
            f"up from {before['box']} in the previous ten minutes.",
            "As the ball comes in, watch the runner behind the first defender.",
            box[-1],
        )

    if (minute >= 2 * WINDOW and before["share"] is not None and now["share"] is not None
            and now["share"] - before["share"] >= 15 and len(passes) >= 10):
        return (
            "A shift in passing",
            f"{team} accounted for {now['share']}% of completed passes, up from "
            f"{before['share']}% in the previous ten minutes.",
            "Watch the direction of the next pass. Does it take an opponent out of play?",
            (entries or passes)[-1],
        )

    targets = Counter(p["to"] for p in entries if p["to"])
    if targets and max(targets.values()) >= 2:
        receiver, count = targets.most_common(1)[0]
        example = next(p for p in reversed(entries) if p["to"] == receiver)
        return (
            f"Follow {receiver}",
            f"{_start(receiver)} received {count} of {third} passes into the final third.",
            f"Does {receiver} come short for the ball or run beyond the nearest defender?",
            example,
        )
    if third >= 3 and not box and not attempts:
        return (
            "Up the pitch, no shot yet",
            f"{team} completed {third} passes into the final third. None entered the box.",
            "Look for a late run from midfield when a winger receives the ball.",
            entries[-1],
        )

    if shots:
        return _shot_cue(shots[-1], passes, links)
    if box:
        feed = box[-1]
        return (
            "A route into the box",
            f"{_start(feed['who'])} found {feed['to'] or 'a team-mate'} in the area. "
            "There was no shot in this spell.",
            "Can the receiver shoot on the turn or set up a team-mate facing goal?",
            feed,
        )

    if entries:
        feed = entries[-1]
        side = lane(feed["end"])
        return (
            "Through the middle" if side == "centre" else f"Down the {side}",
            f"{_start(feed['who'])} picked out {feed['to'] or 'a team-mate'} in the final third.",
            _lane_cue(side),
            feed,
        )

    return (
        "Where is the way forward?",
        f"{team} completed {_number(len(passes), 'pass')} without passing into the final third.",
        f"Can someone receive behind {midfield}, turn and run at the defence?",
        max(passes, key=lambda p: p["end"][0] - p["pos"][0]),
    )


def _recent(groups, evidence, links):
    """Keep the illustrative action and prioritise its own sequence of play."""
    passes, shots, entries, box = groups
    chosen = {evidence["id"]: evidence} if evidence else {}
    cluster = _cluster(shots, links)
    linked = []
    if evidence in cluster:
        linked = cluster
    elif evidence:
        for shot in reversed(shots):
            buildup = _buildup(shot, passes, links)
            if shot == evidence or evidence in buildup:
                linked = buildup + [shot]
                break
    for pool in (linked, sorted(shots + box + entries, key=lambda p: p["t"]), passes):
        for event in reversed(pool):
            if len(chosen) >= 3:
                break
            chosen[event["id"]] = event
    return sorted(chosen.values(), key=lambda p: -p["t"])


def build_pack(raw_events=None):
    """Return plain serialisable data for an ordered, two-team StatsBomb fixture."""
    if raw_events is None:
        raw_events = json.loads((ROOT / "data" / "events.json").read_text())
    teams = list(dict.fromkeys(row["team"]["name"] for row in raw_events))
    if len(teams) != 2:
        raise ValueError("A match requires exactly two teams")

    last = max(90, max((r["minute"] + 1 for r in raw_events if r["period"] == 2), default=0))
    buckets = [[] for _ in range(last)]
    goals = [[0, 0] for _ in range(last + 1)]
    links = {}
    seen = set()
    for row in raw_events:
        period, minute = row["period"], row["minute"]
        if period not in (1, 2) or minute < (period - 1) * 45:
            continue
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        side = teams.index(row["team"]["name"])
        if (row.get("shot", {}).get("outcome", {}).get("name") == "Goal"
                or row["type"]["name"] == "Own Goal For"):
            # Counting Own Goal For only avoids double-counting the paired Against row.
            goals[46 if period == 1 and minute >= 45 else minute + 1][side] += 1
        if period == 1 and minute >= 45:
            continue
        event = _event(row)
        if event:
            shot = row.get("shot", {})
            links[event["id"]] = {
                "key_pass": shot.get("key_pass_id"),
                "possession": row.get("possession"),
                "type": shot.get("type", {}).get("name"),
                "body": shot.get("body_part", {}).get("name"),
                "pattern": row.get("play_pattern", {}).get("name"),
                "cross": row.get("pass", {}).get("cross", False),
            }
            buckets[minute].append(event)

    series, score, plays = [], [0, 0], []
    zero = _counts(([], [], [], []), None)
    for minute in range(last + 1):
        if minute:
            plays.extend(buckets[minute - 1])
        plays = [p for p in plays if p["t"] >= (minute - WINDOW) * 60]
        score = [a + b for a, b in zip(score, goals[minute])]
        both = [_groups(plays, t) for t in teams]
        total = sum(len(group[0]) for group in both)
        share = round(len(both[0][0]) * 100 / total) if total else None
        reports = []
        for side, team in enumerate(teams):
            opponent, group = teams[1-side], both[side]
            now = _counts(group, 100 - share if side and total else share)
            before = (series[minute - WINDOW]["teams"][side]["now"].copy()
                      if minute >= WINDOW else zero.copy())
            headline, why, watch, evidence = _read(
                minute, team, opponent, group, now, before, links
            )
            reports.append({
                "team": team, "opponent": opponent, "now": now, "before": before,
                "headline": headline, "why": why, "watch": watch, "evidence": evidence,
                "recent": _recent(group, evidence, links),
            })
        series.append({"minute": minute, "score": score, "teams": reports})
    return {"teams": teams, "window": WINDOW, "minutes": series}


if __name__ == "__main__":
    print(json.dumps(build_pack(), ensure_ascii=False, separators=(",", ":")))
