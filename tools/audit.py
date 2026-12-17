"""Read-only verification using the public Temporal client while OFFBALL is running."""
import asyncio
import sys
from pathlib import Path

from temporalio.api.enums.v1 import EventType
from temporalio.client import Client
from temporalio.worker import Replayer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from coach import CoachQuestion, MatchCoach, ReadTheRun
from engine import ADDRESS, RPC
import storage


async def check(client, sessions):
    replayer = Replayer(workflows=[MatchCoach, ReadTheRun, CoachQuestion])
    completed = 0
    for session in sessions:
        if session["phase"] != "done":
            continue
        key = session["id"]
        handle = client.get_workflow_handle(key, run_id=session["run"])
        history = await handle.fetch_history(rpc_timeout=RPC)
        await replayer.replay_workflow(history)
        signal_ids = [
            e.event_id for e in history.events
            if e.event_type == EventType.EVENT_TYPE_WORKFLOW_EXECUTION_SIGNALED
        ]
        if signal_ids != session["proof"]["signalIDs"]:
            raise ValueError(f"Signal history mismatch for {key}")
        result = await asyncio.wait_for(handle.result(), 5)
        if not (storage.read_receipt(key) == session["result"] == result):
            raise ValueError(f"Receipt mismatch for {key}")
        if result["read"] != 674 or result["processed"] != 15:
            raise ValueError(f"Incomplete fixture for {key}")
        print(f"{key} · {len(signal_ids)} signals · {result['read']} events · receipt matched")
        completed += 1
        lesson = session.get("lesson")
        if lesson and lesson.get("result"):
            follow = client.get_workflow_handle(lesson["id"])
            await replayer.replay_workflow(await follow.fetch_history(rpc_timeout=RPC))
            if await asyncio.wait_for(follow.result(), 5) != lesson["result"]:
                raise ValueError(f"Follow-up mismatch for {key}")
    if not completed:
        raise RuntimeError("No completed matches. Run a match first.")
    print(f"Verified {completed} completed matches and their saved follow-ups.")


async def main():
    client = await Client.connect(ADDRESS, identity="offball-review", connect_timeout=RPC)
    await check(client, storage.all_sessions().values())


if __name__ == "__main__":
    asyncio.run(main())
