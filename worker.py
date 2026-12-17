"""Dedicated local Temporal worker, independently replaceable during a match."""
import asyncio
import os
import sys
from datetime import timedelta

from temporalio import activity
from temporalio.client import Client
from temporalio.worker import Worker

from assist import route_question, warm_in_background
from coach import MatchCoach, CoachQuestion, ReadTheRun
from match_watch import MatchWatch, check_shots
import storage


@activity.defn
async def record_debrief(report: dict) -> int:
    # Retries after the commit cannot deliver a second debrief.
    key = activity.info().workflow_id
    return await asyncio.to_thread(storage.record, key, report)


async def main():
    parent = os.getppid()
    client = await Client.connect(sys.argv[1], identity=f"coach-{os.getpid()}")
    async with Worker(
        client, task_queue=sys.argv[2],
        # This single local worker is deliberately stopped for part of a
        # 15-second replay. Release tasks from its private queue promptly.
        sticky_queue_schedule_to_start_timeout=timedelta(seconds=1),
        workflows=[MatchCoach, CoachQuestion, ReadTheRun, MatchWatch],
        activities=[record_debrief, route_question, check_shots],
    ):
        print('READY', flush=True)
        warm_in_background()
        while os.getppid() == parent:
            await asyncio.sleep(.5)
        os._exit(0)


if __name__ == '__main__':
    asyncio.run(main())
