"""Replay-safe workflows. File access and model inference belong in activities."""
from datetime import timedelta

from temporalio import workflow
from temporalio.common import RetryPolicy
from temporalio.exceptions import ActivityError

from model import apply, fresh, verdict

MINUTES = 15
GAP_TIMEOUT = timedelta(seconds=25)


@workflow.defn
class MatchCoach:
    """Score one decision from a stream of acknowledged match minutes."""

    def __init__(self):
        self.next = 0
        self.pending = {}
        self.seen = set()
        self.state = fresh()
        self.state.update(duplicates=0, late=False, processed=0)

    @workflow.signal
    def minute(self, packet: dict):
        index = packet["index"]
        if index < self.next or index in self.pending:
            self.state["duplicates"] += 1
        elif 0 <= index < MINUTES:
            self.pending[index] = packet["events"]

    @workflow.query
    def progress(self) -> dict:
        return self.state

    @workflow.run
    async def run(self, call: dict) -> dict:
        self.state.update(
            pick=call["pick"], coach=call["coach"], baseline=call["baseline"]
        )
        # Replaying a pre-map history must reproduce its original receipt.
        if workflow.patched("reception-map-v1"):
            self.state["receptions"] = []

        while self.next < MINUTES:
            try:
                await workflow.wait_condition(
                    lambda: self.next in self.pending, timeout=GAP_TIMEOUT
                )
            except TimeoutError:
                # A feed gap is not evidence against a player. Keep waiting.
                self.state["late"] = True
                continue

            while self.next in self.pending:
                apply(self.state, self.pending.pop(self.next), self.seen)
                self.next += 1
            self.state.update(processed=self.next, late=False)

        report = verdict(self.state)
        await workflow.execute_activity(
            "record_debrief",
            report,
            start_to_close_timeout=timedelta(seconds=5),
            retry_policy=RetryPolicy(
                initial_interval=timedelta(milliseconds=300),
                maximum_interval=timedelta(seconds=4),
            ),
        )
        return report


@workflow.defn
class CoachQuestion:
    """The question has its own deadline, independent of the match."""

    @workflow.run
    async def run(self, req: dict) -> dict:
        try:
            return await workflow.execute_activity(
                "route_question",
                req["text"],
                start_to_close_timeout=timedelta(seconds=5),
                schedule_to_close_timeout=timedelta(seconds=7),
                retry_policy=RetryPolicy(
                    maximum_attempts=2, initial_interval=timedelta(milliseconds=300)
                ),
            )
        except ActivityError:
            return {"topic": req["fallback"], "source": "guide", "attempt": 0}


@workflow.defn
class ReadTheRun:
    """The fan can close the tab while the second decision is pending."""

    def __init__(self):
        self.pick = None

    @workflow.signal
    def choose(self, option: str):
        if not self.pick and option in ("Olmo", "Oyarzabal", "Ruiz"):
            self.pick = option

    @workflow.run
    async def run(self, lesson: dict) -> dict:
        try:
            await workflow.wait_condition(
                lambda: self.pick is not None, timeout=timedelta(hours=2)
            )
        except TimeoutError:
            return {"expired": True}

        candidate = lesson["next"]
        return {
            "pick": self.pick,
            "correct": self.pick == candidate,
            "answer": candidate,
            "previous": lesson["previous"],
        }
