import unittest
from datetime import datetime, timezone
from intelligence.learning import evaluate, weight, market
class LearningTests(unittest.TestCase):
    def test_no_future_leakage_or_unvalidated_candidate(self):
        tip="2026-12-14T20:00:00Z";now=datetime.fromisoformat("2026-12-15T10:00:00+00:00")
        g={"id":"1","date":"2026-12-14","home":"H","away":"A","tip":tip,"result":{"status":"final","home":110,"away":100,"verified_at":"2026-12-15T01:00:00Z"}}
        p={**g,"distribution":{"home_win":60},"margin":3,"total":220,"market":{"h2h":{"fair":40,"published":"2026-12-14T18:00:00Z","observed":"2026-12-14T18:01:00Z"}}}
        e={"observed":"2026-12-14T18:02:00Z","prediction":p}
        future={"observed":"2026-12-14T21:00:00Z","prediction":p}
        f={};r=evaluate({"1":[future,e]},{"games":{"1":g}},{"games":[]},f,now)
        self.assertEqual(r["base"]["n"],1);self.assertEqual(r["base"]["hits"],1);self.assertEqual(r["paired"]["opposite"],1);self.assertEqual(f,{})
        self.assertIsNone(weight([{"base":.6,"market":.4,"y":1}]*49))
        self.assertIsNone(market(e,now))
        g["result"]["verified_at"]="2026-12-16T01:00:00Z"
        self.assertEqual(evaluate({"1":[e]},{"games":{"1":g}},{},f,now)["base"]["n"],0)
    def test_weight_learned_not_assigned(self):
        self.assertAlmostEqual(weight([{"base":.2,"market":.8,"y":1}]*50),1)
        self.assertAlmostEqual(weight([{"base":.8,"market":.2,"y":1}]*50),0)
