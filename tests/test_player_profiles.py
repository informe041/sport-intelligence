import unittest
from intelligence.player_profiles import profiles

class PlayerProfilesTest(unittest.TestCase):
    def test_appearance_sample_and_pra(self):
        events=[]
        for i in range(10):
            p=dict(name="Player",position="G",minutes=30,pts=20,reb=5,ast=4,threes=2)
            if i==0:
                p=dict(name="Player",position=None,minutes=0,dnp=True,pts=0,reb=0,ast=0)
            events.append(dict(date=f"2026-12-{i+1:02d}",home="H",away="A",h=110,a=100,players={"home":{"1":p},"away":{}}))
        r=profiles(events,"H")[0]
        self.assertEqual(r["n"],9)
        self.assertEqual(len(r["series"]),9)
        self.assertEqual(r["series"][-1]["pts"],20)
        self.assertEqual(r["series"][-1]["date"],"2026-12-10")
        self.assertEqual(r["values"]["pra"]["mean"],29)
        self.assertEqual(r["values"]["threes"]["n"],9)
        self.assertEqual(r["split"]["dnp"]["n"],1)
    def test_small_sample_does_not_invent(self):
        p=dict(name="Player",position="G",minutes=30,pts=20,reb=5,ast=4)
        events=[dict(date="2026-12-01",home="H",away="A",h=110,a=100,players={"home":{"1":p},"away":{}})]
        self.assertEqual(profiles(events,"H")[0]["values"],{})
    def test_missing_triples_not_zero(self):
        p=dict(name="Player",position="G",minutes=30,pts=20,reb=5,ast=4)
        events=[dict(date=f"2026-12-{i+1:02d}",home="H",away="A",h=110,a=100,players={"home":{"1":p},"away":{}}) for i in range(5)]
        r=profiles(events,"H")[0]
        self.assertNotIn("threes",r["values"])
        self.assertEqual(r["values"]["pts"]["mean"],20)
