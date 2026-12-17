import asyncio, os, sys
from temporalio import activity
from temporalio.client import Client
from temporalio.worker import Worker
from coach import MatchCoach, CoachQuestion, ReadTheRun
from assist import route_question, warm_in_background
import storage

@activity.defn
async def record_debrief(report:dict)->int:
    # Retries after the commit cannot deliver a second debrief.
    key=activity.info().workflow_id
    return await asyncio.to_thread(storage.record,key,report)

async def main():
    parent=os.getppid()
    client=await Client.connect(sys.argv[1],identity=f"coach-{os.getpid()}")
    async with Worker(client,task_queue=sys.argv[2],workflows=[MatchCoach, CoachQuestion, ReadTheRun],
                      activities=[record_debrief, route_question]):
        print('READY',flush=True)
        warm_in_background()
        while os.getppid()==parent:
            await asyncio.sleep(.5)
        os._exit(0)
if __name__=='__main__': asyncio.run(main())
