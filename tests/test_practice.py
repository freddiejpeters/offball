"""Check every practice answer against raw records, independently of the UI."""
import json
import re
import unittest
from pathlib import Path

from tools import practice

ROOT = Path(__file__).resolve().parents[1]


class PracticeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = practice.practice_library(practice.sources())
        cls.cards = cls.pack["cards"]
        cls.final = json.loads((ROOT / "data/events.json").read_text())

    def test_movements_match_recipients(self):
        indexed = {}
        for event_path, _ in practice.sources():
            if not event_path.is_file():
                continue
            previous = None
            for event in json.loads(event_path.read_text()):
                if event["type"]["name"] == "Pass":
                    indexed[event["id"]] = (previous, event)
                    previous = event
        for card in self.cards:
            first, second = indexed[card["id"]]
            self.assertEqual(first["period"], 1)
            self.assertEqual(second["period"], 1)
            self.assertEqual(first["team"]["id"], second["team"]["id"])
            self.assertEqual(first["possession"], second["possession"])
            self.assertEqual(first["pass"]["recipient"]["id"], second["player"]["id"])
            self.assertEqual(first["player"]["id"] == second["pass"]["recipient"]["id"], card["back"])
            self.assertNotIn("outcome", first["pass"])
            self.assertNotIn("outcome", second["pass"])
            self.assertLessEqual(card["dt"], 5)
            self.assertEqual(card["end"], second["pass"]["end_location"][:2])

    def test_unique_first_half_only(self):
        self.assertEqual(len(self.cards), len(set(c["id"] for c in self.cards)))
        expected = {3943043: 165, 3942819: 269, 3942752: 169}
        games = sum(expected[n] for (n, *_), (src, _) in zip(practice.GAMES, practice.sources()) if src.exists())
        self.assertEqual(len(self.cards), games)
        first = practice.make_pack(self.final, {})
        self.assertEqual(first, practice.make_pack(self.final[:100] + self.final, {}))

    def test_missing_camera_uses_no_dots(self):
        rows = practice.make_pack(self.final, {})["cards"]
        self.assertTrue(all(not c["dots"] and not c["area"] for c in rows))
        self.assertEqual(sum(c["back"] for c in rows), 26)

    def test_rejects_incomplete_or_other_team(self):
        ix = next(i for i,e in enumerate(self.final) if e["id"] == self.cards[0]["id"])
        second = self.final[ix]
        first = next(e for e in reversed(self.final[:ix]) if e["type"]["name"] == "Pass")
        self.assertIsNotNone(practice.pair(first, second, None))
        for changed in [
            {"team": {"name":"Unknown","id":-1}}, {"possession":-1}, {"period":2},
            {"pass":{**second["pass"],"outcome":{"name":"Incomplete"}}},
            {"player":{"id":-2}}, {"timestamp":"00:50:00.0"},
        ]:
            self.assertIsNone(practice.pair(first, {**second, **changed}, None))

    def test_output_has_no_inline_html(self):
        self.assertNotIn("</script>", practice.emit({"name":"</script>"}))

    def test_counts_have_no_fixture_leak(self):
        from model import fresh, apply
        import football
        before, minutes, _ = football.load()
        after = apply({**fresh(), "receptions":[]}, sum(minutes, []), set())
        opening = apply({**fresh(), "receptions":[]}, before, set())
        self.assertTrue(all(1800 <= r[0] < 2700 for r in opening["receptions"]))
        self.assertTrue(all(2700 <= r[0] < 3600 for r in after["receptions"]))

    def test_cache_covers_each_view(self):
        web = ROOT / "web"
        service = (web/"sw.js").read_text().split("const FILES = [")[1].split("]")[0]
        urls = set(re.findall(r"'(/[^']*)'",service))
        self.assertFalse(any(u.startswith('/api') for u in urls))
        for name in ("practice.html","index.html","matchday.html"):
            page = (web/name).read_text()
            for path in re.findall(r'(?:href|src)="([^"]+)"',page):
                self.assertIn('/'+path.lstrip('/'),urls,name)
        for path in urls-{'/','/fixtures.js','/drills.js'}:
            self.assertTrue((web / path[1:]).exists(), path)
