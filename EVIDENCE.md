# What OFFBALL can prove

**The test for a fan** is whether they can put the phone away, watch the next attack and explain the run they just saw. That is why the app asks them to commit to a read before it reveals the move.

## A repeatable live check

Start with a fresh challenge on the prepared laptop. Open **Temporal** to check the crash test switch. Choose the connection icon, pause the tab, make a pick and reload. The choice should remain pending. Reconnect and wait for the debrief.

| Check | Inspect | Failure would look like |
| --- | --- | --- |
| Does the choice survive? | The same player appears after reload and in the debrief. | A fresh choice or a score while the pick is unconfirmed. |
| Did the process really stop? | Under **View proof**, compare worker IDs and the six match minutes accepted during downtime. | A cosmetic spinner with the same process throughout. |
| Did the same execution finish? | Open its history and compare the run ID and signal event IDs with the proof panel. | A new run created after the interruption. |
| Did a duplicate change the score? | In the standard crash test, 16 messages cover 15 unique minutes. The app checks 674 events and one stored debrief. | A second receipt, duplicated receptions or a missing minute. |
| Are the numbers interpretable? | Compare the whole pitch and target zone. Ask “How many passes did Morata get compared with Ruiz across the whole pitch?” | Answering with the winner of a different measurement. |
| Does it work on another match? | Pick the Spain v France semi-final at 20′, predict a Spain shot, reload, and review the first shot. | A result for the wrong team, a future event before the cursor or a second prediction after retry. |
| Can I use it at my local ground? | Open the downloaded OFFBALL.html. Choose a pattern, record an observation and change the answer. | Requiring a match ID, sign-in, model, data feed or server. |

The optional connection switch affects this tab’s API requests. The crash test stops the separate worker process. These are different failures. Host loss, browser eviction and production failover are outside this demonstration.

## Repeat the lesson at another match

**How to play** shows one pass ending inside the stripes and one outside. After the first read, ask **How can Ruiz lead but lose?** or **Who supplied Ruiz?** The app checks a local list of passers against the confirmed reception times, players and coordinates before naming them. In the second lesson, follow the player who passed wide. Use **Try it at your match** after the finish. It opens the same observation in the device-only companion. No live data provider is involved.

## Why Temporal matters

The driver can stop knowing whether a request was accepted, and a worker can die before its next task. [MatchCoach](coach.py) receives numbered minute signals. The driver persists acknowledgements, so a retry may repeat a minute. The workflow holds future minutes until a gap fills, ignores duplicate minutes, then deduplicates event IDs before scoring. A timer marks a stall. Finishing with a silent gap would produce an untrustworthy score.

[Temporal history](https://docs.temporal.io/encyclopedia/event-history) lets a replacement worker rebuild workflow state. External effects still need their own protection. [The local receipt store](storage.py) uses a unique workflow key, and [the driver](engine.py) compares the result with the persisted row and the history. Delivery can repeat. The observable result should remain one debrief.

The chart shows the driver’s acknowledgements, one bar per match minute. Height is the number of events. Stripes mark minutes acknowledged while the driver had stopped the worker. The word **verified** requires an independent check of each signal payload against the local recording and a match with the saved result. The chart alone cannot prove that a worker processed an event.

The local worker uses a one-second sticky queue timeout. A task assigned to a dead worker returns to the shared task queue so a replacement can process it before this compressed match ends. A task timeout is distinct from a failed workflow. Check the identities on the workflow task start events in Temporal to see which worker actually ran each task.

- [ReadTheRun](coach.py) waits for a human to choose who will attack the cross, then unlocks the final two actions.
- [MatchWatch](match_watch.py) uses a durable timer, then a retriable read of recorded shots. [The HTTP boundary](watch_api.py) binds the request ID to fixture, side, minute and prediction.
- [CoachQuestion](coach.py) isolates optional model routing in an [activity](assist.py). The number of passes never depends on a language model. [The comparison engine](web/analysis.js) counts recorded endpoints and exposes their timestamps. It handles a defined set of English question forms and can misinterpret unfamiliar wording.
- [Practice](tools/practice.py) and [At the ground](web/ground.js) can work entirely on the device. They have no power to create a verified Temporal result.

## What the data supports

<img src="web/statsbomb.png" alt="StatsBomb" width="144">

[StatsBomb events and 360 snapshots](https://github.com/hudl/open-data) supply observations. [UEFA’s technical analysis](https://www.uefa.com/uefaeuro/history/news/028f-1b61d5b4684d-b749da0e172a-1000--spain-2-1-england-uefa-euro-2024-final-analysis/) informs the authored explanation. Moving Ruiz deeper is consistent with more central attacking receptions for Olmo. Two short windows cannot prove causality, diagnose an injury or measure fatigue.

There are 603 eligible pairs in the complete three-match practice pack. The two passes are open play, completed in one possession and at most five seconds apart. The next passer must be the previous recipient. Each pass covers at least six provider units. The second starts at x ≥ 35. Of these moves 525 have player dots, 78 show endpoints alone, and 111 return to the original passer. The deck deliberately mixes outcomes. A practice score describes this exercise only.

A gold ring compares the pitch depth of a visible opponent at release with two x coordinates. On 215 moves at least one opponent lies strictly between the ball and the next endpoint. Movement after release, off-camera players and the defender’s ability to intervene remain unknown.

## Design decisions and references

| Reference | Decision |
| --- | --- |
| [FotMob](https://www.fotmob.com/en-GB/topnews/28453-how-follow-world-cup-fotmob) and [Football IQ](https://www.footballiq.app/) | Match maps and short tactical lessons already exist. The test here is whether the same cue carries from a historical example to an unfamiliar game in the stands. |
| [Football anticipation research](https://pubmed.ncbi.nlm.nih.gov/36438631/) | Pause before the outcome, ask a question and show the evidence. Research on football players watching video does not validate learning from this particular app. |
| [Temporal Python examples](https://github.com/temporalio/samples-python), [developer guidance](https://github.com/temporalio/skill-temporal-developer), [AI Cookbook](https://github.com/temporalio/ai-cookbook) and [replay tests](https://docs.temporal.io/develop/python/best-practices/testing-suite) | Keep workflow code deterministic, put I/O in activities, bound retries and replay saved histories. The actual runtime uses the Python SDK and CLI. |
| [StatsBombPy](https://github.com/hudl/statsbombpy), [Kloppy](https://github.com/PySport/kloppy) and [socceraction](https://github.com/ML-KULeuven/socceraction) | A local reader is enough for this single format. Consider Kloppy for a second licensed provider. Evaluating expected threat needs a larger separate training and evaluation set. None is a runtime dependency. |

## Before a commercial release

The [data agreement](https://github.com/hudl/open-data/blob/master/LICENSE.pdf) restricts redistribution and commercial exploitation, including derived analysis. Keep recordings and generated packs private. Obtain suitable rights or replace the source before commercial use. The portable At the ground page uses authored illustrations and contains no fixture pack.

The [development server](https://docs.temporal.io/production-deployment) runs on one computer. Public service would require authenticated sessions, isolated storage, a production Temporal service, independent workers, observability and tested backups. Review [browser storage eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) and the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) on functionality, privacy and rights. Test airplane mode, app termination, unsent actions and reconnection on physical devices.

A useful next study is to have fans try one unfamiliar passage with the app, put it away and describe the next run without prompting. Compare with a replay-only group, log errors, and measure voluntary return at a second match before inferring demand.
