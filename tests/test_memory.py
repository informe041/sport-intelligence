import unittest
from datetime import datetime
from intelligence.memory import ingest, valid_box, from_season

NOW=datetime.fromisoformat("2026-12-14T07:00:00+00:00")
RESULT=dict(status="final",away=106,home=111,source="Test",verified_at="2026-12-14T04:00:00+00:00")
ENTRY=dict(date="2026-12-13",tip="2026-12-14T00:00:00+00:00",away="Clippers",home="Spurs",result=RESULT)
class MemoryTests(unittest.TestCase):
    def test_persist_and_deduplicate(self):
        m=ingest({},{"games":{"123":ENTRY}},NOW)
        self.assertEqual(len(m["games"]),1)
        m=ingest(m,{"games":{"123":ENTRY}},NOW)
        m=ingest(m,{"games":{}},NOW)
        self.assertEqual(len(m["games"]),1)
    def test_reject_future_and_conflicts(self):
        future=dict(ENTRY,result=dict(RESULT,verified_at="2026-12-15T00:00:00+00:00"))
        self.assertEqual(ingest({},{"games":{"123":future}},NOW)["games"],{})
        m=ingest({},{"games":{"123":ENTRY}},NOW)
        ingest(m,{"games":{"123":dict(ENTRY,result=dict(RESULT,home=112))}},NOW)
        self.assertTrue(m["games"]["123"]["conflict"])
    def test_box_validation(self):
        box=dict(fgm=40,fga=90,threes=10,tpa=35,ftm=21,fta=24,orb=10,drb=30,tov=14)
        self.assertTrue(valid_box(box,111))
        self.assertFalse(valid_box(box,110))
        self.assertFalse(valid_box(dict(box,tpa=100),111))
    def test_periods_validate(self):
        details=dict(observed="2026-12-14T05:00:00+00:00",periods=[dict(period=i+1,away=a,home=h) for i,(a,h) in enumerate([(25,25),(25,25),(25,25),(25,25),(6,11)])])
        m=ingest({},{"games":{"123":dict(ENTRY,details=details)}},NOW)
        self.assertEqual(len(m["games"]["123"]["details"]["periods"]),5)
        self.assertNotIn("details",ingest({},{"games":{"123":dict(ENTRY,details=dict(details,periods=details["periods"][:-1]))}},NOW)["games"]["123"])
