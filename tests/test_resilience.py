"""Regression checks for the demo's measurable reliability claims."""
import json
import random
import unittest
from collections import Counter
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from temporalio import activity
from temporalio.exceptions import ApplicationError

import assist
import coach
import football
import model
from tools import evidence

BEFORE, CHUNKS, FRAMES = football.load()


class Reliability(unittest.TestCase):
    def test_1000_scrambled_signals(self):
        # Pure delivery simulations. SDK history replay and process death are separate tests.
        for seed in range(1000):
            rng = random.Random(seed)
            w = coach.MatchCoach()
            w.state["receptions"] = []
            extra = rng.randrange(1, 46)
            order = list(range(15)) + rng.choices(range(15), k=extra)
            rng.shuffle(order)
            for i in order:
                w.minute({"index": i, "events": CHUNKS[i]})
                # Interleave some arrivals before consuming any buffered signals.
                if rng.random() < 0.5:
                    continue
                self.drain(w)
            self.drain(w)
            self.assertEqual(w.state["duplicates"], extra, seed)
            self.assertEqual(w.state["read"], 674, seed)
            self.assertEqual(w.state["counts"], {"Olmo":4, "Ruiz":1, "Morata":3}, seed)
            self.assertEqual(len(w.state["receptions"]), 28, seed)

    def drain(self, w):
        while w.next in w.pending:
            model.apply(w.state, w.pending.pop(w.next), w.seen)
            w.next += 1

    def test_map_matches_raw_data_independently(self):
        raw = json.loads((football.DATA / "events.json").read_text())
        recipients = []
        zone = []
        for event in raw:
            if not (event["team"]["name"] == "Spain" and event["period"] == 2
                    and 45 <= event["minute"] < 60 and "pass" in event):
                continue
            p = event["pass"]
            if "outcome" in p or "recipient" not in p:
                continue
            who = football.name(p["recipient"])
            if who not in model.CANDIDATES:
                continue
            x, y = p["end_location"][:2]
            recipients.append([event["minute"] * 60 + event["second"], who, x, y])
            if x >= 60 and 20 <= y <= 60:
                zone.append(who)
        actual = model.apply({**model.fresh(), "receptions":[]}, sum(CHUNKS, []), set())
        self.assertEqual(actual["receptions"], recipients)
        self.assertEqual(Counter(zone), actual["counts"])
        self.assertEqual(Counter(e[1] for e in recipients), {"Olmo":5,"Morata":7,"Ruiz":16})
        self.assertEqual(sum(e[1] == "Ruiz" and e[2] < 60 for e in recipients), 9)

    def test_source_panel_is_current(self):
        self.assertEqual(evidence.generate(), (evidence.ROOT / "web/proof.js").read_text())

    def test_original_receipt_replays_without_map(self):
        state = model.apply(model.fresh(), sum(CHUNKS, []), set())
        self.assertNotIn("receptions", state)


class UnavailableAI(unittest.IsolatedAsyncioTestCase):
    async def answer(self, status=200, payload=None):
        response = AsyncMock(status=status)
        response.json.return_value = payload
        with patch("assist.aiohttp.ClientSession") as session, \
             patch.object(activity, "info", return_value=SimpleNamespace(attempt=1)), \
             patch.object(assist, "ENABLED", True):
            client = session.return_value.__aenter__.return_value
            client.post = unittest.mock.MagicMock()
            client.post.return_value.__aenter__.return_value = response
            return await assist.route_question("How could England respond?")

    async def test_no_model_installed(self):
        self.assertEqual((await self.answer(404))["source"], "guide")

    async def test_malformed_model(self):
        for bad in [None, {"message":{"content":"non-JSON"}}, {"message":{}}]:
            self.assertEqual((await self.answer(payload=bad))["topic"], "press")

    async def test_transient_errors_go_to_temporal(self):
        for code in [429, 500, 503]:
            with self.assertRaises(ApplicationError):
                await self.answer(code)

    async def test_validated_route(self):
        for topic, source in [("press","local"), ("injury","rule")]:
            r = await self.answer(payload={"message":{"content":json.dumps({"topic":topic})}})
            self.assertEqual((r["source"],r["topic"]), (source,"press"))

    async def test_warming_does_not_block(self):
        with patch.object(assist, "_warming", SimpleNamespace(done=lambda:False)), \
             patch.object(activity, "info", return_value=SimpleNamespace(attempt=1)), \
             patch("assist.aiohttp.ClientSession") as session:
            self.assertEqual((await assist.route_question("Was it fatigue?"))["topic"], "injury")
            session.assert_not_called()
