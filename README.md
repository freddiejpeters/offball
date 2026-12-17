# OFFBALL

**Can you see the next run before the pass?** A matchday companion built with Temporal for the EURO 2024 final. The fan picks a player. The coach commits to a tactical read, waits for match events and returns a verdict the fan can inspect, pass by pass.

At half-time in Berlin, Spain lose Rodri. Fans see the substitution. OFFBALL shows them how a player moving backwards can open space for a team-mate. It asks for a prediction, follows the real match and tests the same idea on the winning goal. The entire replay can run on one prepared laptop without venue internet.

## Run on a Mac

Use Python 3.11–3.14, the Temporal CLI, curl and either uv or Python venv with pip. The tested development environment uses Python 3.14.7, Temporal CLI 1.10.2, Temporal Python SDK 1.38.0 and aiohttp 3.14.5.

```bash
brew install temporal
bash prepare.sh
bash run.sh
```

Setup only needs the network once. The launcher uses a private local directory for both databases and binds to loopback. It starts an actual Temporal development server and runs a recovery check before opening the match service. Wait for PASS, then open [the match](http://127.0.0.1:8787). [Temporal UI](http://127.0.0.1:8326) shows the underlying workflow.

Leave Terminal running. Ctrl-C stops the local stack. Relaunch with the same command. If another application occupies 7326, 8326 or 8787, the launcher stops without touching that application.

## A two-minute demonstration

| Time | What to show |
| --- | --- |
| 0–20s | “Everybody saw Rodri go off. Who saw the space it opened?” Compare **First half** with **Second half**. Ask the judge who gets more passes in the shaded zone. |
| 20–40s | Tap the connection icon and **Pause connection**. Let the judge lock in a player. Reload, then **Reconnect & send**. Leave **Worker crash test** enabled. |
| 40–55s | At 48′ the driver kills the dedicated coach worker. Temporal accepts six further match minutes and one duplicate. At 54′ the driver launches a replacement. The same workflow finishes. |
| 55–75s | Choose **Pass map**. Ruiz received 16 passes but just one in the zone. Switch to **Target zone**. Olmo received four of his five there. Return to the debrief. |
| 75–95s | **Watch the move**. Follow Olmo after he releases the ball. Then **Test yourself at 85′**. Who reaches the cross? Let the judge pick and see Oyarzabal score. |
| 95–115s | **First debrief → View proof**. Show the changed process IDs, the preserved run ID and the actual signal IDs. Expand **View code** or **Open Temporal UI**. |
| 115–120s | “We lost the connection, killed the coach and sent the same minute twice. The fan still got one answer they could check, pass by pass.” |

For questions after the demo try **Ask coach** and “What could Southgate do to stop this?” **Go deeper** changes the level of detail. **Play again** resets the onscreen choice while retaining the prior run in local history.

## What runs where

- The match driver reads local StatsBomb events in 15 one-minute batches. It persists an acknowledgement cursor in SQLite. Resending a batch after an ambiguous response is safe.
- A Python SDK workflow owns the fan pick, the coach’s pick, the next expected match minute, seen event IDs, the counts and the outcome. The browser can disappear and rejoin by workflow ID.
- Each accepted signal is durable on the local Temporal service. The application restarts its own worker. Temporal replays history on that worker. The interrupted execution keeps its run ID.
- The workflow buffers out-of-order packets. A 25-second durable wait detects a stalled feed. Missing data never becomes a negative prediction. A receipt is only released once all 15 batches have been processed.
- The activity is retriable. A primary key on workflow ID protects the SQLite debrief from repeat delivery. The driver compares the result with the committed receipt and fetches Temporal history before claiming verification.
- The local supervisor restarts the application or Temporal service if the process exits. Both stores must remain on disk. This is a single-machine competition build, with one active replay, no production authentication and no protection against host or disk loss. Do not expose its ports publicly.

## Matchday failure modes

| Failure | What the fan gets |
| --- | --- |
| No venue internet | Everything needed for the replay is local after setup. The model is optional. |
| Browser loses the app service | After first load a service worker caches the interface. A local snapshot preserves the last acknowledged state. Unsynced choices keep their request ID. Reconnect with the page open to retry. |
| Page reloads while a pick is pending | The browser restores the pending request from local storage when enabled. Disabled storage or eviction can lose an unsent pick. The app never awards a result for an unconfirmed pick. |
| Worker exits | The driver starts another worker and Temporal replays the workflow. Duplicate minutes and repeated event IDs are handled separately. |
| One minute is missing | Later minutes wait in a buffer. A durable timer marks the gap. The main execution has a seven-day limit. |
| Model times out, is absent or answers with invalid JSON | The local topic guide provides a bounded answer. The match and its scoring proceed independently. |
| A session has no 360 snapshot for an event | The pitch still shows the recorded pass endpoints. The app draws no invented tracking dots. |

The connection control gates this tab’s API requests. It leaves Wi-Fi and the local service running. The crash control actually stops the dedicated process. Six match minutes are compressed into seconds. A disconnected device cannot receive new live match information. This demonstration uses a historical fixture.

## Workflows and APIs

| Route | Responsibility |
| --- | --- |
| `POST /api/start` | Starts or rejoins a single **MatchCoach** by fan request ID. The first accepted selection is locked. |
| `GET /api/state` | Read the acknowledged match cursor, current board, last known worker and proof. A matching revision returns HTTP 204. The UI polls the driver without issuing a Temporal query for every repaint. |
| `POST /api/lesson` | Starts **ReadTheRun** after the debrief. It waits up to two hours for the first valid choice. Only four actions are returned before the fan picks. The two closing actions and feedback follow a confirmed result. |
| `POST /api/ask` | **CoachQuestion** uses a hash of the normalised question to reuse prior routing decisions within history retention. The optional local model runs inside an activity. A recent repeated question can therefore reuse the guide even after the model warms up. |

**Ask coach** uses short authored answers grounded in the replay. A local Ollama service on 127.0.0.1:11434 with Qwen 3 8B installed can classify wording into a fixed topic list via `/api/chat`. Warm-up runs separately. The activity sets a 3.8-second request deadline and Temporal caps transient retries at two attempts. A rule can override a conflicting model choice. The UI only displays approved lesson text. Late-move hints work entirely in the browser.

The match needs no AI key, hosted service or network model. No model download is triggered. To disable the optional model run `OFFBALL_AI=off bash run.sh`. Free text sent to the service is stored in local Temporal history. Use football questions only. The coach adapts the next clue based on the first result and remembers the preferred depth on this device. There is no automatic model training.

**Inspect the implementation** in [coach.py](coach.py), [model.py](model.py), [engine.py](engine.py), [worker.py](worker.py), [assist.py](assist.py) and [web/main.js](web/main.js). The reception map is gated by a Temporal patch marker to keep older histories replayable. [tools/evidence.py](tools/evidence.py) generates the excerpts in the proof panel. A test checks them against the current files.

## Test and diagnose

```bash
.venv/bin/python -m unittest discover -s tests -v
# With the service running and local histories retained
.venv/bin/python tools/audit.py
```

The suite includes 1,000 seeded delivery simulations with reordered and repeated minutes. Tests also cover event boundaries, missing and reordered minutes, idempotency, the HTTP handlers, the real fixture and a synthetic history through Temporal’s SDK Replayer. A separate live test runs during normal startup. It requires a newly started process ID, six minutes delivered offline, 16 signals, 674 unique events, one duplicate minute and one recorded debrief. A successful test saves local evidence in `.state/check.json`. Check `.state/app.log` and `.state/temporal.log` on failure.

The optional `.venv/bin/python tools/film.py` export is an offline rehearsal of the football only. It has no Temporal connection. Use the normal server for judging.

## How the coaching works

An authored coaching read for the historical match backs Olmo based on the midfield reorganisation described in [UEFA’s technical analysis](https://www.uefa.com/uefaeuro/history/news/028f-1b61d5b4684d-b749da0e172a-1000--spain-2-1-england-uefa-euro-2024-final-analysis/). This is a teaching replay. It makes no claim to have forecast the original match.

The scoring rule is specific to this app. Count completed Spain passes to Olmo, Ruiz or Morata whose endpoint is in the attacking half and middle 50% of the pitch width, including boundaries. In StatsBomb coordinates, x ≥ 60 and 20 ≤ y ≤ 60. Compare 30:00–44:59 with 45:00–59:59 on the match clock, excluding first-half added time. These are receptions in a zone, not official line-breaking passes or proof a player was unmarked.

| Player | Before | After |
| --- | ---: | ---: |
| Ruiz | 6 | 1 |
| Olmo | 2 | 4 |
| Morata | 2 | 3 |

The second-half pass map includes all 28 completed passes to these three players. Ruiz leads 16–7–5 across the entire pitch, ahead of Morata and Olmo. Changing the area changes the leader. The coach explains why Ruiz can be important deeper on the field and still appear less often in central attack.

The opening formations are illustrations. Event screens show recorded start and end points with available 360 snapshots. Dots show players in camera view. Ball motion illustrates direction between endpoints. There is no continuous tracking, medical inference, live feed or external AI call.

## Engineering references

- [Cottage Clásico kit](https://github.com/malgamves/cottage-classico) and its football data catalogue
- [Temporal AI Cookbook](https://github.com/temporalio/ai-cookbook) for bounded model calls and human input
- [Temporal Python SDK](https://github.com/temporalio/sdk-python), [testing](https://docs.temporal.io/develop/python/testing-suite) and [workflow versioning](https://docs.temporal.io/develop/python/versioning)
- [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) and [model warm-up](https://docs.ollama.com/faq)

## Credits

[StatsBomb Open Data](https://github.com/hudl/open-data) match 3943043. The setup script fetches the events and three-sixty files. Raw match files and local databases are excluded from the source. Follow the [data terms](https://github.com/hudl/open-data/blob/master/LICENSE.pdf) and keep the attribution and logo on shared analysis. StatsBomb logo from the [media pack](https://statsbomb.com/media-pack/) via [this asset mirror](https://github.com/AlexandreMorel/Football-Analytics/tree/main/assets). Inter and Geist Mono ship with their font licences. Temporal is used through its Python SDK and CLI.
