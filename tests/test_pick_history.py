import unittest
from intelligence.pick_history import update_history

class PickHistoryTests(unittest.TestCase):
    def setUp(self):
        self.game={"id":"1","date":"2026-12-17","home":"Home","away":"Away","tip":"2026-12-18T00:00:00Z",
                   "result":{"status":"final","home":108,"away":102,"verified_at":"2026-12-18T03:00:00Z","source":"NBA"}}
        self.snapshot={"id":"1","tip":self.game["tip"],"home":"Home","away":"Away","observed":"2026-12-17T22:00:00Z","revision":7,"sourceUpdated":"2026-12-17T21:00:00Z",
                       "selections":{"winner":{"side":"home"},"total":{"side":"over","line":210,"book":"A","published":"2026-12-17T21:00:00Z"},"spread":{"side":"away","line":5.5,"book":"A","published":"2026-12-17T21:00:00Z"}}}
        self.report={"researchRevision":7,"recommendationSchema":1,"openai":{"status":"ok"},"pickSnapshots":{"1":self.snapshot}}

    def test_settlement_and_immutability(self):
        x=update_history({},self.report,[self.game])
        self.assertEqual({r["kind"]:r["status"] for r in x["rows"]},{"winner":"win","total":"push","spread":"loss"})
        self.snapshot["selections"]={"winner":{"side":"away"}}
        y=update_history(x,self.report,[self.game])
        self.assertEqual(y["snapshots"]["1"]["selections"]["winner"]["side"],"home")

    def test_reject_post_tip_and_old_revision(self):
        self.snapshot["observed"]="2026-12-18T01:00:00Z"
        self.assertEqual(update_history({},self.report,[self.game])["rows"],[])
        self.report["researchRevision"]=3
        self.assertEqual(update_history({},self.report,[self.game])["snapshots"],{})

    def test_conflict_is_pending(self):
        self.game["contextConflict"]=True
        self.assertTrue(all(r["status"]=="pending" for r in update_history({},self.report,[self.game])["rows"]))

    def test_revision_eight_preserves_fusion(self):
        self.report.update(researchRevision=8,recommendationSchema=2)
        self.snapshot.update(revision=8,fusion={"winner":{"score":60,"calibrated":False}})
        x=update_history({},self.report,[self.game])
        self.assertEqual(x["snapshots"]["1"]["fusion"]["winner"]["score"],60)
        self.assertEqual(len(x["rows"]),3)
