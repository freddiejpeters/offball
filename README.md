# OFFBALL

**A football guide for the moment you think “Why did they do that?”** Pick something you’ve just seen. OFFBALL shows one possible explanation and gives you one player or space to watch on the next move.

## Try it at any game

1. Open [OFFBALL-My-Game.html](OFFBALL-My-Game.html). On GitHub choose **Download raw file** above the code. Double-click the saved HTML file to open it in a browser.
2. Pick **Why do they keep passing backwards?** and press **Play move**. Green is your team. Watch the white defender chase the orange ball and leave a gap.
3. Look up from the screen. Next time the ball goes back, does a defender follow? Tap what you saw. If they follow, look for a runner in the gap. If they stay put, look for space on the other side.

For a first try away from a match, choose **See a real example** and follow the green ring. It illustrates the move that won Spain the Euro 2024 final. The positions are drawn to explain the play.

The single file works offline. Six questions lead to twelve follow-up tips. It uses your observations and has no live scores, camera access or automatic match analysis. **My notes** keeps up to 150 observations in this browser when local storage is available. Browsers may limit storage for downloaded files.

## Explore the recorded replay

**[Run the full Temporal demo](#run-on-a-mac)** · **[Two-minute walkthrough](#a-two-minute-demonstration)** · **[How recovery works](#what-runs-where)** · **[Design and evidence](EVIDENCE.md)**

At half-time in the Euro 2024 final, Rodri goes off and Ruiz moves back. Who gets the ball in the space ahead of him? Pick a player, then compare your prediction with the next 15 minutes of recorded passes. Temporal keeps the replay’s progress while a worker stops and restarts.

The guide and the replay run independently. Only the replay needs the local server. The guide’s optional laptop links use the Mac launcher on port 8797. For the standard launch use the links below.

This is a local prototype for [Cottage Clásico · Build a coach](https://github.com/malgamves/cottage-classico). GitHub hosts the code. Links to 127.0.0.1 below open services on your own computer after setup.

## Four views in the local app

| View | What to try |
| --- | --- |
| [Challenge](http://127.0.0.1:8787/) | Pick Ruiz. See why he leads on the whole pitch but falls behind in the target zone. Follow the passer in a second decision at 85:53. |
| [Matchday](http://127.0.0.1:8787/matchday.html) | Choose Spain v France at 20′. Decide whether Spain will shoot over the next ten minutes, then refresh. Open the result, see Yamal’s first shot, and check the two-goal turnaround. In Netherlands v England, compare 90′ with full-time. |
| [At the ground](http://127.0.0.1:8787/ground.html) | For a match without a data feed, choose **We can’t play out**. Follow a midfielder off the ball. Report what the marker did and take the next cue back to the pitch. Four illustrated patterns lead to twelve possible observations. The last 100 stay on this device. |
| [Practice](http://127.0.0.1:8787/practice.html) | Read 603 first-half decisions from the three recordings. Guess whether the next pass goes back to the original passer. Every fourth answer gives advice based on the last eight reads or fewer. The order mixes return passes and alternatives for practice, so it should not be used to estimate match frequencies. |

Matchday compares two ten-minute windows once 20 minutes are available. Entries are completed passes across a boundary. Carries are excluded. A shot at exactly 90:00 appears after the 90′ cursor. First-half added time is excluded from tactical windows. Team attacks are always shown left to right. **Key moments → Review shots so far** opens the shot list up to the displayed clock. Select one for its final pass when recorded, then the shot. Save an action with its bookmark. The match library contains 10,137 source events, 8,795 source frames and 55 shots. The offline files hold selected projections.

### Take it offline

- **At the ground** · [OFFBALL.html](OFFBALL.html) is the separate four-pattern exercise. Run `python3 tools/stands.py` to regenerate the included `OFFBALL.html` from source. Its connection policy blocks network requests. Local storage for file URLs depends on the browser.
- **Practice** · After setup, `.venv/bin/python tools/portable.py` creates a private `.state/OFFBALL-Practice.html`. The file includes the recorded decisions. Keep this copy local. Gold rings show visible opponents whose depth at release fell between the starting and ending positions of the pass. An opponent can be far from the actual passing lane.
- **Full replay** · Keep the local stack running for Temporal confirmations. Load each view once while connected to the local server. A cached page can show an earlier state, and queued decisions need the server again for verification.

## Run on a Mac

Use Python 3.11–3.14, the Temporal CLI, curl and either uv or Python venv with pip. The tested development environment uses Python 3.14.7, Temporal CLI 1.10.2, Temporal Python SDK 1.38.0 and aiohttp 3.14.5.

```bash
git clone https://github.com/freddiejpeters/offball.git
cd offball
brew install temporal  # if the CLI is missing
bash prepare.sh
bash run.sh
```

Setup only needs the network once. The launcher uses a private local directory for both databases and binds to loopback. It starts an actual Temporal development server and runs a recovery check before opening the match service. Wait for PASS, then open [the match](http://127.0.0.1:8787). [Temporal UI](http://127.0.0.1:8326) shows the underlying workflow.

For a second local copy on a Mac, double-click [Start-OFFBALL.command](Start-OFFBALL.command) in Finder after setup. It opens [the challenge](http://127.0.0.1:8797/) after checking recovery, with Temporal on 7336 and [its UI](http://127.0.0.1:8336/) on 8336. Run only one launcher per project folder. Use separate folders if both demos must run together. To audit this copy use `OFFBALL_PREVIEW=1 .venv/bin/python tools/audit.py`.

Leave Terminal running. Ctrl-C stops the local stack. Relaunch with the same command. If another application occupies 7326, 8326 or 8787, the launcher stops without touching that application.

## A two-minute demonstration

| Time | What to show |
| --- | --- |
| 0–20s | “Spain play in red. When Ruiz moves back, who gets the most passes in the stripes?” Compare **First half** with **Second half**. Show **How to play** for an illustrated example if useful. |
| 20–40s | Tap the connection icon and **Pause connection**. Let the judge lock in a player. Reload, then **Reconnect & send**. The worker crash test is on by default. The switch is in **Temporal** before the first pick. |
| 40–55s | At 48′ the driver kills the dedicated coach worker. Temporal accepts six further match minutes and one duplicate. At 54′ the driver launches a replacement. The same workflow finishes. |
| 55–75s | Choose **Pass map**. Ruiz received 16 passes but just one in the zone. Switch to **Target zone**. Olmo received four of his five there. Return to the debrief. |
| 75–95s | **Watch the move**. Follow Olmo after he releases the ball. Then **Test yourself at 85′**. Who reaches the cross? Let the judge pick and see Oyarzabal score. |
| 95–115s | **First debrief → View proof**. Show the six striped bars while the worker was down, the replacement process ID and the run ID. Expand **View code** or **Open Temporal UI**. |
| 115–120s | “We paused this tab, stopped the worker and sent the same minute twice. The fan still got one answer they could check, pass by pass.” |

For questions after the demo try **Ask coach** and “What could Southgate do to stop this?” **Go deeper** changes the level of detail. **Play again** resets the onscreen choice while retaining the prior run in local history.

## What runs where

```mermaid
flowchart TD
    A["Fan locks a choice"] --> B["Browser stores a pending request"]
    B -->|Repeat the same ID| C["Local Python API and match driver"]
    C -->|Persist cursor| D["App SQLite"]
    C -->|Start and signal| E["Temporal service and durable history"]
    E -->|Replay accepted events| F["Replaceable Python worker"]
    F -->|Retry the receipt activity| D
    D --> G["Driver checks result against receipt and history"]
    E --> G
    G --> H["Browser displays a verified debrief"]
```

- The match driver reads local StatsBomb events in 15 one-minute batches. It persists an acknowledgement cursor in SQLite. Resending a batch after an ambiguous response is safe.
- A Python SDK workflow owns the fan pick, the coach’s pick, the next expected match minute, seen event IDs, the counts and the outcome. The browser can disappear and rejoin by workflow ID.
- Each accepted signal is durable on the local Temporal service. The application restarts its own worker. Temporal replays history on that worker. The interrupted execution keeps its run ID.
- The workflow buffers out-of-order packets. A 25-second durable wait detects a stalled feed. Missing data never becomes a negative prediction. A receipt is only released once all 15 batches have been processed.
- The app can retry the activity. A primary key on workflow ID protects the SQLite debrief from repeat delivery. The driver compares the result with the committed receipt and checks every signal against the actual recorded minute. It requires full coverage of all 15 minutes, even when a retry produces a duplicate.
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

The connection control gates this tab’s API requests. It leaves Wi-Fi and the local service running. The crash control actually stops the dedicated process. Six match minutes are compressed into seconds. A disconnected device cannot receive new live match information. The replay demonstration uses historical fixtures. Your personal notes and unsent choices depend on browser storage. At the ground and Practice work locally. Matchday can display saved recordings while the backend is down. Pending predictions wait for a connection and an open page to settle.

## Workflows and APIs

| Route | Responsibility |
| --- | --- |
| `POST /api/start` | Starts or rejoins a single **MatchCoach** by fan request ID. The first accepted selection is locked. |
| `GET /api/state` | Read the acknowledged match cursor, current board, last known worker and proof. A matching revision returns HTTP 204. The UI polls the driver without issuing a Temporal query for every repaint. |
| `POST /api/lesson` | Starts **ReadTheRun** after the debrief. It waits up to two hours for the first valid choice. Only four actions are returned before the fan picks. The two closing actions and feedback follow a confirmed result. |
| `POST /api/watch` | Starts **MatchWatch** with a unique browser request ID. A memo fingerprint rejects conflicting choices. The five-second Temporal timer represents ten recorded match minutes. Only then does a read-only activity check the selected team's shots against the fixture. It gets up to three attempts within 20 seconds. |
| `GET /api/watch?id=…` | Reads the run status and returns the pinned result and history URL. The client verifies the match, side, minute and choice before displaying it. |
| `GET /api/capabilities` | Reports whether the server supports prediction checks. |
| `POST /api/ask` | **CoachQuestion** uses a hash of the normalised question to reuse prior routing decisions within history retention. The optional local model runs inside an activity. A recent repeated question can therefore reuse the guide even after the model warms up. |

**Ask coach** computes player comparisons and timestamps in the browser from the confirmed reception data. Try “Compare Ruiz and Olmo in the zone before and after half-time”. For qualitative questions it uses short authored answers grounded in the replay. A local Ollama service on 127.0.0.1:11434 with Qwen 3 8B installed can classify wording into a fixed topic list via `/api/chat`. Warm-up runs separately. The activity sets a 3.8-second request deadline and Temporal caps transient retries at two attempts. A rule can override a conflicting model choice. The UI only displays approved lesson text. Late-move hints work entirely in the browser.

The match needs no AI key, hosted service or network model. No model download is triggered. To disable the optional model run `OFFBALL_AI=off bash run.sh`. Free text sent to the service is stored in local Temporal history. Use football questions only. The coach adapts the next clue based on the first result and remembers the preferred depth on this device. There is no automatic model training.

**Inspect the implementation** in [coach.py](coach.py), [model.py](model.py), [engine.py](engine.py), [worker.py](worker.py), [assist.py](assist.py) and [web/main.js](web/main.js). The reception map is gated by a Temporal patch marker to keep older histories replayable. [tools/evidence.py](tools/evidence.py) generates the excerpts in the proof panel. A test checks them against the current files.

## Test and diagnose

```bash
.venv/bin/python -m unittest discover -s tests -v
# Optional client and offline cache tests with Node 22+
node --test tests/*.test.cjs tests/test_client.js
# With the service running and local histories retained
.venv/bin/python tools/audit.py
```

The tests include 972 possible Matchday calls across three fixtures, both teams, every valid minute and both choices. They also include 1,000 seeded delivery simulations with reordered and repeated minutes. Tests also cover event boundaries, missing and reordered minutes, idempotency, the HTTP handlers, the real fixture and a synthetic history through Temporal’s SDK Replayer. A separate live test runs during normal startup. It requires a newly started process ID, six match minutes accepted while the worker is down, 16 signals, 674 unique events, one duplicate minute and one recorded debrief. A successful test saves local evidence in `.state/check.json`. Check `.state/app.log` and `.state/temporal.log` on failure.

The optional `.venv/bin/python tools/film.py` export is an offline rehearsal of the football only. It has no Temporal connection. Use the normal server for judging.

## How the coaching works

An authored coaching read for the historical match backs Olmo based on the midfield reorganisation described in [UEFA’s technical analysis](https://www.uefa.com/uefaeuro/history/news/028f-1b61d5b4684d-b749da0e172a-1000--spain-2-1-england-uefa-euro-2024-final-analysis/). This is a teaching replay. It makes no claim to have forecast the original match.

The scoring rule is specific to this app. Count completed Spain passes to Olmo, Ruiz or Morata whose endpoint is in the attacking half and middle 50% of the pitch width, including boundaries. In StatsBomb coordinates, x ≥ 60 and 20 ≤ y ≤ 60. Compare 30:00–44:59 with 45:00–59:59 on the match clock, excluding first-half added time. Zone counts alone cannot establish that a player was unmarked or that a pass broke a defensive line.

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

<img src="web/statsbomb.png" alt="StatsBomb" width="150">

[StatsBomb Open Data](https://github.com/hudl/open-data) matches 3943043, 3942819 and 3942752. The setup script fetches the events and three-sixty files. Raw match files and local databases are excluded from the source. Follow the [data terms](https://github.com/hudl/open-data/blob/master/LICENSE.pdf) and keep the attribution and logo on shared analysis. StatsBomb logo from the [media pack](https://statsbomb.com/media-pack/) via [this asset mirror](https://github.com/AlexandreMorel/Football-Analytics/tree/main/assets). Inter and Geist Mono ship with their font licences. Temporal is used through its Python SDK and CLI.
