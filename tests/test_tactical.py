import unittest
from intelligence.tactical import matchup
from intelligence.external import evaluate_external

class TacticalTests(unittest.TestCase):
    def test_pair_and_missing_paint(self):
        a=dict(paint=48,threes=12,tpa=30,orb=10,drb=30,tov=12)
        b=dict(paint=52,threes=10,tpa=40,orb=8,drb=32,tov=15)
        e=dict(date="2026-12-16",home="a",away="b",boxscores={"home":a,"away":b})
        x=matchup([e],"a")
        self.assertEqual((x["paint_for"],x["paint_against"],x["three_pct"],x["opp_three_pct"]),(48,52,40,25))
        self.assertEqual((x["three_points"],x["opp_three_points"],x["off_rebounds"]),(36,30,10))
        self.assertEqual(matchup([e],"b")["paint_for"],52)
        del b["paint"]
        self.assertIsNone(matchup([e],"a")["paint_against"])
        self.assertEqual(matchup([dict(e,boxscores={})],"a")["n"],0)

    def test_external_spread_and_timing(self):
        o=dict(source="x",date="2026-12-17",home="h",away="a",side="away",market="spread",line=11,observed_at="2026-12-17T18:52:00Z")
        g=dict(date=o["date"],home="h",away="a",tip="2026-12-17T19:00:00-05:00",result=dict(status="final",source="NBA",home=110,away=99))
        self.assertEqual(evaluate_external({"observations":[o]},[g])["observations"][0]["status"],"push")
        g["result"]["away"]=100
        self.assertEqual(evaluate_external({"observations":[o]},[g])["summary"]["x"]["spread"]["accuracy"],100)
        o["observed_at"]="2026-12-18T01:00:00Z"
        self.assertEqual(evaluate_external({"observations":[o]},[g])["observations"][0]["status"],"unverified")
