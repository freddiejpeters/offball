"""Fixture checks and replay invariants for the two-sided fan companion."""
import gzip
import json
from pathlib import Path
import unittest

from tools.insight_pack import build_pack, inside_box, lane


DATA = Path(__file__).resolve().parents[1] / "data"


def fixture(name):
    return json.loads((DATA / (name + ".json")).read_text())


class InsightPackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = fixture("events")
        cls.data = build_pack(cls.raw)
        cls.minutes = cls.data["minutes"]

    def test_no_future_leak_even_just_before_the_winner(self):
        for minute in [1, 44, 45, 46, 72, 85, 86, 90]:
            truncated = [e for e in self.raw if e["minute"] < minute]
            replay = build_pack(truncated)
            self.assertEqual(replay["minutes"][minute], self.minutes[minute])

    def test_scoring_and_the_second_run(self):
        self.assertEqual(self.data["teams"], ["Spain", "England"])
        for minute, score in [(0,[0,0]), (46,[0,0]), (47,[1,0]), (72,[1,0]),
                              (73,[1,1]), (85,[1,1]), (86,[2,1]), (95,[2,1])]:
            self.assertEqual(self.minutes[minute]["score"], score)
        report = self.minutes[86]["teams"][0]
        self.assertEqual(report["evidence"]["who"], "Cucurella")
        self.assertEqual(report["evidence"]["to"], "Oyarzabal")
        self.assertIn("3 seconds", report["why"])
        self.assertEqual(self.minutes[-1]["minute"], 95)

    def test_mirrored_recent_baseline_and_evidence(self):
        source = {e["id"]: e for e in self.raw}
        for i, minute in enumerate(self.minutes):
            self.assertEqual(i, minute["minute"])
            shares = [r["now"]["share"] for r in minute["teams"]]
            if shares[0] is not None:
                self.assertEqual(sum(shares), 100)
            for side, report in enumerate(minute["teams"]):
                self.assertEqual(report["opponent"], self.data["teams"][1-side])
                self.assertEqual(report["team"], self.data["teams"][side])
                now = report["now"]
                self.assertEqual(now["left"] + now["centre"] + now["right"], now["entries"])
                if i >= 10:
                    self.assertEqual(report["before"], self.minutes[i-10]["teams"][side]["now"])
                recent = report["recent"]
                self.assertLessEqual(len(recent), 3)
                self.assertEqual(len({e["id"] for e in recent}), len(recent))
                if report["evidence"]:
                    self.assertIn(report["evidence"], recent)
                self.assertEqual([e["t"] for e in recent], sorted((e["t"] for e in recent), reverse=True))
                for action in recent:
                    raw = source[action["id"]]
                    self.assertEqual(raw["team"]["name"], report["team"])
                    self.assertEqual(raw["location"][:2], action["pos"])
                    self.assertEqual(raw[action["kind"].lower()]["end_location"][:2], action["end"])
                    self.assertGreaterEqual(action["t"], (i-10)*60)
                    self.assertLess(action["t"], i*60)
                    self.assertFalse(raw["minute"] >= 45 and raw["period"] == 1)
                    if action["kind"] == "Shot":
                        self.assertEqual(action["outcome"], raw["shot"]["outcome"]["name"])
                    else:
                        self.assertNotIn("outcome", raw["pass"])

    def test_match_counts_against_the_source(self):
        for minute in [5, 10, 20, 45, 49, 55, 60, 70, 82, 85, 90, 95]:
            current = [e for e in self.raw
                       if minute - 10 <= e["minute"] < minute
                       and (e["period"] == 2 or e["minute"] < 45)]
            for team in self.minutes[minute]["teams"]:
                rows = [e for e in current if e["team"]["name"] == team["team"]]
                passes = [e for e in rows if "pass" in e and "outcome" not in e["pass"]]
                entries = [e for e in passes if e["location"][0] < 80 <= e["pass"]["end_location"][0]]
                self.assertEqual(len(passes), team["now"]["passes"])
                self.assertEqual(len(entries), team["now"]["entries"])
                self.assertEqual(sum(1 for e in rows if "shot" in e), team["now"]["shots"])
        self.assertEqual(self.minutes[85]["teams"][0]["now"]["right"], 6)
        self.assertEqual(self.minutes[85]["teams"][0]["now"]["entries"], 8)

    def test_first_half_stoppage_never_overlaps_the_restart(self):
        goal = next(e for e in self.raw if e.get("shot", {}).get("outcome", {}).get("name") == "Goal")
        interruption = {**goal, "period": 1, "minute": 46}
        pack = build_pack(self.raw[:2] + [interruption])
        self.assertEqual(pack["minutes"][45]["score"], [0,0])
        self.assertEqual(pack["minutes"][46]["score"], [1,0])
        self.assertEqual(pack["minutes"][47]["teams"][0]["now"]["shots"], 0)

    def test_duplicates_do_not_change_score_or_counts(self):
        self.assertEqual(build_pack(self.raw + self.raw), self.data)

    def test_boundaries_and_size(self):
        self.assertTrue(inside_box([102,18]))
        self.assertTrue(inside_box([120,62]))
        self.assertFalse(inside_box([101.9,40]))
        self.assertFalse(inside_box([110,62.1]))
        self.assertEqual([lane([100,y]) for y in [0, 25, 40, 55, 80]],
                         ["left", "left", "centre", "right", "right"])
        encoded = json.dumps(self.data, separators=(",", ":")).encode()
        self.assertLess(len(encoded), 250_000)
        self.assertLess(len(gzip.compress(encoded)), 30_000)

    @unittest.skipUnless((DATA / "3942819.json").is_file(), "Optional Netherlands match absent")
    def test_netherlands_england_added_time(self):
        pack = build_pack(fixture("3942819"))
        self.assertEqual(pack["teams"], ["Netherlands", "England"])
        self.assertEqual(pack["minutes"][90]["score"], [1,1])
        self.assertEqual(pack["minutes"][91]["score"], [1,2])
        self.assertEqual(pack["minutes"][-1]["score"], [1,2])
        self.assertEqual(pack["minutes"][-1]["minute"], 96)
        report = pack["minutes"][91]["teams"][1]
        self.assertEqual(report["evidence"]["to"], "Watkins")
        self.assertIn("Watkins", report["why"])
        self.assertIn("penalty", pack["minutes"][18]["teams"][1]["why"])

    @unittest.skipUnless((DATA / "3942752.json").is_file(), "Optional France match absent")
    def test_spain_france(self):
        pack = build_pack(fixture("3942752"))
        self.assertEqual(pack["teams"], ["Spain", "France"])
        self.assertEqual(pack["minutes"][9]["score"], [0,1])
        self.assertEqual(pack["minutes"][21]["score"], [1,1])
        self.assertEqual(pack["minutes"][-1]["score"], [2,1])
        self.assertEqual(pack["minutes"][-1]["minute"], 96)
        assist = pack["minutes"][9]["teams"][1]["evidence"]
        self.assertEqual((assist["who"], assist["to"]), ("Mbappé", "Kolo Muani"))

    def test_ten_minute_changes_use_only_full_windows(self):
        for minute in self.minutes[:20]:
            for report in minute["teams"]:
                self.assertNotIn("previous ten", report["why"])
                self.assertNotIn("fell from", report["why"])
                self.assertNotIn("rose from", report["why"])
        at_half_time = self.minutes[45]["teams"][0]
        self.assertIn("rose from 3 to 6", at_half_time["why"])
        self.assertIn("Shots fell from 2 to 1", at_half_time["why"])
        second_half = self.minutes[55]["teams"][0]
        self.assertIn("fell from 6 to 3", second_half["why"])
        self.assertIn("Shots rose from 1 to 4", second_half["why"])

    def test_all_three_headers_belong_to_the_same_corner(self):
        report = self.minutes[90]["teams"][1]
        self.assertEqual(report["headline"], "3 headers, one corner")
        self.assertEqual(report["now"]["shots"], 3)
        actions = list(reversed(report["recent"]))
        self.assertEqual([e["who"] for e in actions], ["Rice", "Guehi", "Rice"])
        self.assertEqual([e["outcome"] for e in actions], ["Saved", "Blocked", "Off T"])
        raw = {e["id"]: e for e in self.raw}
        self.assertEqual(len({raw[e["id"]]["possession"] for e in actions}), 1)
        self.assertTrue(all(raw[e["id"]]["play_pattern"]["name"] == "From Corner" for e in actions))
        self.assertTrue(all(raw[e["id"]]["shot"]["body_part"]["name"] == "Head" for e in actions))

    def test_sequence_before_each_goal_is_available_in_order(self):
        for minute, side, expected in [
            (47, 0, ["Carvajal", "Yamal", "Williams"]),
            (73, 1, ["Saka", "Bellingham", "Palmer"]),
            (86, 0, ["Oyarzabal", "Cucurella", "Oyarzabal"]),
        ]:
            report = self.minutes[minute]["teams"][side]
            actions = list(reversed(report["recent"]))
            self.assertEqual([e["who"] for e in actions], expected)
            self.assertEqual(actions[0]["to"], expected[1])
            self.assertEqual(actions[1]["to"], expected[2])
            self.assertEqual(actions[-1]["outcome"], "Goal")
        self.assertIn("far side", self.minutes[47]["teams"][0]["headline"])
        self.assertIn("laid the ball back", self.minutes[73]["teams"][1]["why"])

    def test_incomplete_and_empty_samples_do_not_infer_a_defensive_pattern(self):
        empty = build_pack(self.raw[:2])["minutes"]
        for m in [0, 1, 20, 60]:
            for r in empty[m]["teams"]:
                self.assertIsNone(r["now"]["share"])
                self.assertIsNone(r["evidence"])
                self.assertEqual(r["recent"], [])
                self.assertNotIn("0%", r["why"])
                self.assertNotIn("previous", r["why"])
        self.assertIn("no completed minutes", empty[0]["teams"][0]["why"])
        self.assertIn("no completed passes", empty[1]["teams"][0]["why"])

    def test_unrelated_shots_cannot_be_called_one_attack(self):
        headers = [x for x in self.raw if x["minute"] == 89 and "shot" in x]
        changed = [{**s, "possession": i} for i, s in enumerate(headers)]
        with_separate_attacks = build_pack(self.raw[:2] + changed)
        report = with_separate_attacks["minutes"][90]["teams"][1]
        self.assertEqual(report["now"]["shots"], 3)
        self.assertNotIn("one corner", report["headline"])
        self.assertNotIn("one attack", report["headline"])

    @unittest.skipUnless((DATA / "3942819.json").is_file(), "Optional Netherlands match absent")
    def test_change_of_flank(self):
        report = build_pack(fixture("3942819"))["minutes"][85]["teams"][1]
        self.assertEqual(report["headline"], "A change of route")
        self.assertEqual(report["before"]["right"], 3)
        self.assertEqual(report["now"]["left"], 4)
        self.assertEqual(lane(report["evidence"]["end"]), "left")
        self.assertIn("right winger", report["watch"])
