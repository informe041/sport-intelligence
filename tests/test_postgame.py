import unittest
from intelligence.postgame import evaluate
from intelligence.pick_history import update_history

class PostgameTests(unittest.TestCase):
    def setUp(self):
        self.g={"id":"1","date":"2026-12-17","tip":"2026-12-18T00:00:00Z","home":"Indiana","away":"Portland",
                "result":{"status":"final","source":"NBA","verified_at":"2026-12-18T03:00:00Z","home":100,"away":108}}
        self.p={"tip":self.g["tip"],"home":"Indiana","away":"Portland","published":"2026-12-17T05:00:00Z",
                "home_points":115.5,"away_points":110.1,"margin":5.4,"total":225.6,"distribution":{"home_win":63.7},
                "home_form":{"rest":0},"away_form":{"rest":1},"market":{"h2h":{"fair":45.74,"books":9,"published":"2026-12-17T21:04:00Z","observed":"2026-12-17T21:04:59Z"}}}
        self.obs="2026-12-17T21:05:00Z"
    def test_real_errors_and_disagreement(self):
        ledger={"1":[{"observed":self.obs,"prediction":self.p},{"observed":"2026-12-18T01:00:00Z","prediction":dict(self.p,total=208)}]}
        x=evaluate({"games":{"1":self.g}},ledger,{})
        r=x["games"][0]
        self.assertEqual(r["total_error"],-17.6)
        self.assertEqual(r["margin_error_home"],-13.4)
        self.assertEqual(r["team_errors"]["home"],-15.5)
        self.assertFalse(r["model_hit"])
        self.assertTrue(r["market_hit"])
        self.assertIn("back_to_back",r["segments"])
        self.assertEqual(x["shadow"]["n"],0)
        self.g["conflict"]=True
        self.assertEqual(evaluate({"games":{"1":self.g}},ledger,{})["summary"]["n"],0)
    def test_provisional_archive_legacy_independent_from_official(self):
        report={"researchRevision":9,"recommendationSchema":2,"openai":{"status":"ok","webVerified":False},
                "date":"2026-12-17","gameIds":["1"],"updated":self.obs,"sourceUpdated":"2026-12-17T20:55:00Z","pickSnapshots":{},
                "consolidated":[{"id":"1","coverage":"limited","provisionalSelections":{
                    "winner":{"side":"home","validated":False},"total":{"side":"under","published":"2026-12-17T21:04:00Z","book":"A","line":227.5},"spread":None}}]}
        x=update_history({},report,[self.g])
        self.assertEqual(x["rows"],[])
        self.assertEqual({r["kind"]:r["status"] for r in x["provisionalRows"]},{"winner":"loss","total":"win","spread":"missing"})
        report["consolidated"][0]["provisionalSelections"]["winner"]["side"]="away"
        self.assertEqual(update_history(x,report,[self.g])["provisionalSnapshots"]["1"]["selections"]["winner"]["side"],"home")
        report["updated"]="2026-12-18T01:00:00Z"
        self.assertEqual(update_history({},report,[self.g])["provisionalRows"],[])
    def test_late_official_observation_is_not_pretip_forecast_input(self):
        self.g["injury_history"]=[{"report":"2026-12-17T22:00:00Z","observed":"2026-12-17T22:01:00Z","clubs":{"home":{"status":"listed","players":[{"name":"Guard","status":"Out"}]},"away":{"status":"nothing_reported","players":[]}}}]
        r=evaluate({"games":{"1":self.g}},{"1":[{"observed":self.obs,"prediction":self.p}]},{})["games"][0]
        self.assertFalse(r["injuries"]["known"])
        self.assertEqual(r["lateAvailability"][0]["name"],"Guard")
        self.assertIn("late_availability_change",r["segments"])
