import unittest
from intelligence.prospective_calibration import compare_frozen

class TestProspectiveCalibration(unittest.TestCase):
    def test_first_pair_and_no_leakage(self):
        tip="2026-12-17T19:00:00-05:00"
        p=dict(tip=tip,home="H",away="A",distribution={"home_win":60},challengers={"joint":70})
        f=dict(status="final",tip=tip,home_name="H",away_name="A",h=110,a=100)
        rows=[dict(observed="2026-12-18T01:00:00Z",prediction={**p,"challengers":{"joint":100}}),
              dict(observed="2026-12-17T15:00:00Z",prediction=p),
              dict(observed="2026-12-17T16:00:00Z",prediction={**p,"challengers":{"joint":90}})]
        x=compare_frozen({"1":rows},{"1":f})
        self.assertEqual(x["n"],1)
        self.assertEqual(x["raw"]["brier"],.16)
        self.assertEqual(x["joint"]["brier"],.09)
        self.assertEqual(x["promotion"],"shadow_only")
        self.assertEqual(compare_frozen({"1":rows[:1]},{"1":f})["n"],0)
