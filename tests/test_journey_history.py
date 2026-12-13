import unittest
from datetime import datetime
from unittest.mock import patch

from intelligence.publish import retain_journey


class JourneyHistoryTests(unittest.TestCase):
    def setUp(self):
        self.tip = "2026-12-13T15:00:00-05:00"
        self.stamp = "2026-12-13T13:00:00+00:00"
        self.now = datetime.fromisoformat("2026-12-13T23:00:00+00:00")
        self.card = dict(id="test", date="2026-12-13", tip=self.tip,
                         home="Local", away="Visita", total=220, margin=4,
                         summary="Resumen original", players=[], details=[])
        self.old = dict(updated=self.stamp, games=[self.card])
        self.data = dict(games=[], origin=dict(provider="Test"))
        self.final = dict(status="final", tip=self.tip, home_name="Local",
                          away_name="Visita", h=108, a=110)

    @patch("intelligence.publish.read", return_value={})
    def test_keep_original_and_attach_result(self, _):
        out = retain_journey(self.data, self.old, {}, {"test": self.final}, self.now)
        card = out["games"][0]
        self.assertEqual(card["summary"], self.card["summary"])
        self.assertEqual(card["total"], 220)
        self.assertEqual(card["snapshot_at"], self.stamp)
        self.assertEqual(card["result"]["away"], 110)
        self.assertEqual(card["result"]["home"], 108)
        self.assertNotIn("result", self.card)
        second = retain_journey(dict(games=[], origin=dict(provider="Test")),
                               out, {}, {}, self.now)
        self.assertEqual(second["games"][0]["result"]["away"], 110)

    @patch("intelligence.publish.read", return_value={})
    def test_no_final_if_unverified_or_wrong_identity(self, _):
        final = dict(self.final, home_name="Otro")
        out = retain_journey(self.data, self.old, {}, {"test": final}, self.now)
        self.assertNotIn("result", out["games"][0])

    @patch("intelligence.publish.read", return_value={})
    def test_no_postgame_reconstruction(self, _):
        late = dict(self.old, updated=self.now.isoformat())
        out = retain_journey(self.data, late, {}, {}, self.now)
        self.assertEqual(out["games"], [])

    @patch("intelligence.publish.read", return_value={})
    def test_partial_ledger_recovery(self, _):
        entry = dict(observed=self.stamp, prediction=dict(self.card))
        out = retain_journey(self.data, {}, {"test":[entry]}, {}, self.now)
        self.assertTrue(out["games"][0]["archive_partial"])
        self.assertEqual(out["games"][0]["total"], 220)

    @patch("intelligence.publish.read", return_value={})
    def test_current_fixture_preserved(self, _):
        future = dict(self.card, id="next", tip="2026-12-14T15:00:00-05:00")
        self.data["games"] = [future]
        out = retain_journey(self.data, self.old, {}, {}, self.now)
        self.assertEqual([g["id"] for g in out["games"]], ["test", "next"])
