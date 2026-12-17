"""A fan's ten-minute shot prediction, independently settled by Temporal.

Five wall-clock seconds simulate a ten-minute window of a recorded match.
Only the activity can open the fixture, after the durable timer has fired.
"""
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.common import RetryPolicy
from temporalio.exceptions import ApplicationError


# Fixed fixture paths make a browser-supplied filename impossible.
FIXTURES = {
    3943043: ("events.json", ("Spain", "England")),
    3942819: ("3942819.json", ("Netherlands", "England")),
    3942752: ("3942752.json", ("Spain", "France")),
}


def _validate(call):
    if not (
        isinstance(call, dict)
        and set(call) == {"match", "side", "minute", "pick"}
        and type(call["match"]) is int and call["match"] in FIXTURES
        and type(call["side"]) is int and call["side"] in (0, 1)
        and type(call["minute"]) is int and 0 <= call["minute"] <= 80
        and type(call["pick"]) is bool
    ):
        raise ApplicationError(
            "Invalid match, side, minute or prediction",
            type="InvalidMatchWatch",
            non_retryable=True,
        )


def _read_result(call):
    """Read-only calculation. Repeated activity delivery has no side effects."""
    import json
    from pathlib import Path
    from tools.insight_pack import short

    filename, teams = FIXTURES[call["match"]]
    rows = json.loads((Path(__file__).resolve().parent / "data" / filename).read_bytes())
    lineups = tuple(e["team"]["name"] for e in rows if e["type"]["name"] == "Starting XI")
    if lineups != teams:
        raise ApplicationError("Unexpected fixture", type="WrongFixture", non_retryable=True)

    team = teams[call["side"]]
    start = call["minute"]
    shots = []
    seen = set()
    for e in rows:
        minute = e["minute"]
        if not (
            e["type"]["name"] == "Shot"
            and e["team"]["name"] == team
            and start <= minute < start + 10
            and e["period"] == (1 if minute < 45 else 2)
            and e["id"] not in seen
        ):
            continue
        seen.add(e["id"])
        shots.append({
            "who": short(e["player"]),
            "t": minute * 60 + e["second"],
            "outcome": e["shot"]["outcome"]["name"],
            "pos": e["location"][:2],
            "end": e["shot"]["end_location"][:2],
            "id": e["id"],
        })

    shots.sort(key=lambda shot: shot["t"])
    return {
        **call,
        "team": team,
        "shots": len(shots),
        "scorers": [s["who"] for s in shots if s["outcome"] == "Goal"],
        "first": shots[0] if shots else None,
        "correct": bool(shots) == call["pick"],
    }


@activity.defn
async def check_shots(call: dict) -> dict:
    import asyncio

    _validate(call)
    return await asyncio.to_thread(_read_result, call)


@workflow.defn
class MatchWatch:
    @workflow.run
    async def run(self, call: dict) -> dict:
        _validate(call)
        await workflow.sleep(timedelta(seconds=5))
        return await workflow.execute_activity(
            check_shots,
            call,
            start_to_close_timeout=timedelta(seconds=5),
            schedule_to_close_timeout=timedelta(seconds=20),
            retry_policy=RetryPolicy(
                maximum_attempts=3,
                initial_interval=timedelta(milliseconds=300),
            ),
        )
