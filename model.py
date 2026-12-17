"""Pure match state transitions. No clocks, file access or model calls."""

CANDIDATES = ("Olmo", "Ruiz", "Morata")


def fresh():
    return dict(counts={n: 0 for n in CANDIDATES}, goals=[0, 0], hits=[], shots=[], read=0)


def apply(state, events, seen):
    for event in events:
        if event["id"] in seen:
            continue
        seen.add(event["id"])
        state["read"] += 1

        if event["kind"] == "Shot":
            state["shots"].append(event)
            if event["outcome"] == "Goal":
                state["goals"][0 if event["team"] == "Spain" else 1] += 1

        if (
            event["team"] != "Spain"
            or event["kind"] != "Pass"
            or not event["completed"]
            or event["to"] not in CANDIDATES
        ):
            continue

        if "receptions" in state:
            # The map only needs the endpoint, match time and recipient.
            state["receptions"].append([event["t"], event["to"], *event["end"]])

        x, y = event["end"]
        if x >= 60 and 20 <= y <= 60:
            state["counts"][event["to"]] += 1
            state["hits"].append(event)

    return state


def verdict(state):
    top = max(state["counts"].values())
    winners = [name for name, count in state["counts"].items() if count == top]
    leader = winners[0] if len(winners) == 1 else None
    return {
        **state,
        "winner": leader,
        "coachRight": leader == state["coach"] if leader else None,
        "fanRight": leader == state["pick"] if leader else None,
    }
