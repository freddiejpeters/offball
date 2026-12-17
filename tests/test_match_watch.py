"""MatchWatch replay compatibility, durable wait and fixture scoring."""
import asyncio
from datetime import timedelta
import json
from pathlib import Path
import unittest
from unittest.mock import AsyncMock, patch

from temporalio import workflow
from temporalio.api.enums.v1 import EventType
from temporalio.api.history.v1 import HistoryEvent
from temporalio.client import WorkflowHistory
from temporalio.converter import DataConverter
from temporalio.exceptions import ApplicationError
from temporalio.worker import Replayer
from temporalio.worker.workflow_sandbox import SandboxedWorkflowRunner

import match_watch
from match_watch import MatchWatch, check_shots

DATA = Path(__file__).resolve().parents[1] / "data"
CALL = {"match": 3943043, "side": 0, "minute": 45, "pick": True}


class ShotPrediction(unittest.IsolatedAsyncioTestCase):
    async def test_timer_before_any_match_read(self):
        # Run the workflow body with a controlled timer and real activity.
        started, release = asyncio.Event(), asyncio.Event()

        async def pause(duration):
            self.assertEqual(duration, timedelta(seconds=5))
            started.set()
            await release.wait()

        async def dispatch(fn, call, **kwargs):
            self.assertTrue(release.is_set())
            self.assertIs(fn, check_shots)
            self.assertEqual(kwargs["retry_policy"].maximum_attempts, 3)
            return await fn(call)

        with patch("match_watch.workflow.sleep", pause), \
             patch("match_watch.workflow.execute_activity", side_effect=dispatch) as scheduled, \
             patch("match_watch._read_result", wraps=match_watch._read_result) as reads:
            task = asyncio.create_task(MatchWatch().run(CALL))
            await asyncio.wait_for(started.wait(), 1)
            scheduled.assert_not_awaited()
            reads.assert_not_called()
            release.set()
            result = await asyncio.wait_for(task, 3)
            scheduled.assert_awaited_once()
            reads.assert_called_once_with(CALL)
        self.assertTrue(result["correct"])
        self.assertEqual(result["scorers"], ["Williams"])
        self.assertEqual(result["shots"], 4)
        self.assertEqual(result["first"]["t"], 46*60 + 9)
        self.assertEqual(len(result["first"]["end"]), 2)

    async def test_retries_and_duplicate_events(self):
        original = await check_shots(CALL)
        self.assertEqual(original, await check_shots(CALL))
        rows = json.loads((DATA / "events.json").read_bytes())
        replay = rows + [e for e in rows if "shot" in e]
        with patch.object(Path, "read_bytes", return_value=json.dumps(replay).encode()):
            self.assertEqual(original, await check_shots(CALL))

    async def test_half_time_boundary_and_wrong_pick(self):
        # Foden shoots at 45:41 in first-half added time. It cannot count again at the restart.
        call = {**CALL, "side": 1}
        report = await check_shots(call)
        self.assertEqual(report["team"], "England")
        self.assertFalse(report["correct"])
        self.assertEqual(report["shots"], 0)
        self.assertIsNone(report["first"])
        self.assertTrue((await check_shots({**call, "pick": False}))["correct"])
        self.assertEqual((await check_shots({**call, "minute": 40}))["shots"], 1)
        self.assertEqual((await check_shots({**call, "minute": 35}))["shots"], 1)

    async def test_end_exclusive(self):
        # Spain's first shot is at 11:13.
        self.assertEqual((await check_shots({**CALL, "minute": 1}))["shots"], 0)
        self.assertEqual((await check_shots({**CALL, "minute": 2}))["shots"], 1)

    async def test_no_timer_or_read_on_invalid_input(self):
        with patch("match_watch.workflow.sleep", new_callable=AsyncMock) as sleep, \
             patch("match_watch._read_result") as read:
            for delta in [dict(match=999), dict(side=True), dict(minute=81), dict(minute=-1),
                          dict(minute=4.5), dict(side=2), dict(pick=1), dict(filename="external")]:
                call = {**CALL, **delta}
                with self.assertRaises(ApplicationError) as failure:
                    await MatchWatch().run(call)
                self.assertTrue(failure.exception.non_retryable)
                with self.assertRaises(ApplicationError):
                    await check_shots(call)
            sleep.assert_not_awaited()
            read.assert_not_called()

    @unittest.skipUnless((DATA / "3942819.json").is_file(), "Optional Netherlands match absent")
    async def test_added_time_winner_is_outside_the_regulation_window(self):
        r = await check_shots({**CALL, "match": 3942819, "side": 1, "minute": 80})
        self.assertEqual(r["shots"], 1)
        self.assertEqual(r["scorers"], [])
        self.assertEqual(r["first"]["who"], "Palmer")

    @unittest.skipUnless((DATA / "3942752.json").is_file(), "Optional France match absent")
    async def test_two_goals(self):
        r = await check_shots({**CALL, "match": 3942752, "minute": 20})
        self.assertEqual(r["shots"], 2)
        self.assertEqual(r["scorers"], ["Yamal", "Olmo"])


async def recorded_commands():
    """Build an SDK history with a timer, an activity and a returned result."""
    queue = {"name": "offball-replay", "kind": 1}
    run_id = "84497142-bf0b-4701-a36e-f5484f39ca78"
    events = []

    def event(kind, **fields):
        index = len(events) + 1
        events.append(HistoryEvent(
            event_id=index, event_time={"seconds": 1797520000 + (5 if index >= 6 else 0)},
            event_type=getattr(EventType, "EVENT_TYPE_" + kind.upper()),
            **{kind + "_event_attributes": fields},
        ))
        return index

    def task():
        sch = event("workflow_task_scheduled", task_queue=queue, attempt=1,
                    start_to_close_timeout={"seconds": 10})
        start = event("workflow_task_started", scheduled_event_id=sch)
        return event("workflow_task_completed", scheduled_event_id=sch, started_event_id=start)

    async def payload(value):
        return {"payloads": await DataConverter.default.encode([value])}

    args = await payload(CALL)
    result = await payload(await check_shots(CALL))
    event("workflow_execution_started", workflow_type={"name": "MatchWatch"}, task_queue=queue,
          input=args, original_execution_run_id=run_id, first_execution_run_id=run_id,
          workflow_task_timeout={"seconds": 10}, attempt=1)
    begin = task()
    timer = event("timer_started", timer_id="1", start_to_fire_timeout={"seconds": 5},
                  workflow_task_completed_event_id=begin)
    event("timer_fired", timer_id="1", started_event_id=timer)
    ready = task()
    scheduled = event("activity_task_scheduled", activity_id="1",
                      activity_type={"name": "check_shots"}, task_queue=queue, input=args,
                      start_to_close_timeout={"seconds": 5}, schedule_to_close_timeout={"seconds": 20},
                      workflow_task_completed_event_id=ready)
    started = event("activity_task_started", scheduled_event_id=scheduled, attempt=1)
    event("activity_task_completed", scheduled_event_id=scheduled, started_event_id=started, result=result)
    finished = task()
    event("workflow_execution_completed", workflow_task_completed_event_id=finished, result=result)
    return WorkflowHistory("watch-test", events)


class WatchHistory(unittest.IsolatedAsyncioTestCase):
    async def test_replay_never_runs_activity(self):
        SandboxedWorkflowRunner().prepare_workflow(workflow._Definition.must_from_class(MatchWatch))
        history = await recorded_commands()
        with patch("match_watch._read_result") as reader:
            replay = await Replayer(workflows=[MatchWatch]).replay_workflow(history)
            self.assertIsNone(replay.replay_failure)
            reader.assert_not_called()
