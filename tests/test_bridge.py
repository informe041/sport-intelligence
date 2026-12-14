import unittest
from datetime import datetime, timedelta, UTC
from intelligence.bridge import augment

NOW=datetime(2026,12,14,12,tzinfo=UTC)

class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.calendar={}
        for i in range(20):
            day=datetime(2026,11,20,tzinfo=UTC)+timedelta(days=i)
            self.calendar[str(i)]=dict(date=str(day.date()),tip=day.isoformat(),home="H",away="A",home_name="Home",away_name="Away",status="final",h=110,a=100)
        day=datetime(2026,12,13,20,tzinfo=UTC)
        self.calendar["new"]=dict(date=str(day.date()),tip=day.isoformat(),home="H",away="A",home_name="Home",away_name="Away",status="scheduled")
        self.season=dict(calendar=self.calendar,teams={k:dict(ratings={"10":{}},name=v) for k,v in [("H","Home"),("A","Away")]})
        self.model=dict(elo={"H":1500,"A":1500})
        self.memory={"games":{"new":dict(id="new",tip=day.isoformat(),home="Home",away="Away",result=dict(status="final",home=90,away=120,source="Test",verified_at=(day+timedelta(hours=3)).isoformat()))}}
    def test_final_used_exactly_once(self):
        s,m=augment(self.season,self.model,self.memory,NOW)
        self.assertEqual(s["memory_added"],["new"])
        self.assertEqual(s["teams"]["H"]["10"]["pf"],108)
        self.assertEqual(s["teams"]["H"]["10"]["wins"],9)
        self.assertEqual(s["teams"]["H"]["season"]["n"],21)
        self.assertEqual(self.calendar["new"]["status"],"scheduled")
        again,_=augment(s,m,self.memory,NOW)
        self.assertEqual(again["teams"]["H"]["season"]["n"],21)
        self.assertIn("10",s["teams"]["H"]["memory_stale_ratings"])
    def test_invalid_or_future_final_not_used(self):
        self.memory["games"]["new"]["result"]["verified_at"]=(NOW+timedelta(hours=1)).isoformat()
        s,_=augment(self.season,self.model,self.memory,NOW)
        self.assertEqual(s["calendar"]["new"]["status"],"scheduled")
