"""Offline library integrity against original events and deployable browser files."""
import json
from pathlib import Path
import re
import unittest

from tools import cache_match, matchday, stands

ROOT = Path(__file__).resolve().parents[1]


class LibraryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.games = [g for args in matchday.GAMES if (g := matchday.compile_game(*args))]

    def test_projected_shots_and_goal_times(self):
        for g in self.games:
            rows = json.loads((ROOT / 'data' / cache_match.FIXTURES[g['id']][0]).read_bytes())
            shots = {r['id']: r for r in rows if r['type']['name']=='Shot' and
                     r['period'] == (1 if r['minute'] < 45 else 2)}
            self.assertEqual(set(shots),set(g['shots']))
            for k, raw in shots.items():
                shot = g['events'][k]
                self.assertEqual(shot['t'], raw['minute']*60+raw['second'])
                self.assertEqual(shot['outcome'], raw['shot']['outcome']['name'])
                if 'setup' in shot:
                    self.assertEqual(shot['setup'],raw['shot']['key_pass_id'])
                    linked = g['events'][shot['setup']]
                    self.assertEqual(linked['team'], shot['team'])
                    self.assertLessEqual(linked['t'], shot['t'])
            for goal in g['goals']:
                self.assertEqual(g['events'][goal['id']]['outcome'], 'Goal')

    def test_each_visible_action_belongs_to_the_window_and_side(self):
        for game in self.games:
            for minute, card in enumerate(game['minutes']):
                for n, report in enumerate(card['teams']):
                    if report['evidence']:
                        self.assertIn(report['evidence'], report['recent'])
                    for k in report['recent']:
                        act=game['events'][k]
                        self.assertTrue((minute-10)*60 <= act['t'] < minute*60)
                        self.assertEqual(act['team'],game['teams'][n])
                    shots=[game['events'][i] for i in game['shots']]
                    self.assertEqual(report['now']['shots'],sum(
                        (minute-10)*60 <= e['t'] < minute*60 and e['team']==game['teams'][n] for e in shots))

    def test_portable_mode_has_no_external_file_dependency(self):
        html=stands.export()
        self.assertNotIn('<script src=',html)
        self.assertNotIn('rel="stylesheet"',html)
        self.assertNotIn('fixtures.js',html)
        self.assertTrue(all(url.startswith('data:') for url in re.findall(r'(?:src|href)="([^"]+)"', html)
                            if not url.startswith('#')))

    def test_cached_files_match_the_expected_fixture(self):
        for match,(filename,_) in cache_match.FIXTURES.items():
            path=ROOT/'data'/filename
            if path.exists():
                self.assertTrue(cache_match.verified(path,match,False))
                for other in cache_match.FIXTURES:
                    if other!=match:
                        self.assertFalse(cache_match.verified(path,other,False))
