from unittest import TestCase
from intelligence.external import evaluate_external


class ExternalTests(TestCase):
    def score(self, market="total", side="over", line=219, **updates):
        game = dict(date="2026-12-18", home="H", away="A", tip="2026-12-18T19:00:00-05:00",
                    result=dict(status="final", home=110, away=109, source="fixture"))
        game.update(updates)
        pick = dict(date=game["date"], home="H", away="A", source="test", market=market,
                    side=side, line=line, observed_at="2026-12-18T16:00:00Z")
        return evaluate_external({"observations": [pick]}, [game])["summary"]["test"][market]

    def test_totals(self):
        for side, line, expected in [("over", 218.5, "win"), ("under", 218.5, "loss"),
                                     ("over", 220, "loss"), ("under", 220, "win")]:
            self.assertEqual(self.score(side=side, line=line)[expected], 1)
        self.assertEqual(self.score()["push"], 1)
        self.assertEqual(self.score(side="under")["decided"], 0)

    def test_integrity(self):
        for line in (None, True, "219", -1, float("nan")):
            self.assertEqual(self.score(line=line)["unverified"], 1)
        self.assertEqual(self.score(side="home")["unverified"], 1)
        self.assertEqual(self.score(tip="2026-12-18T16:00:00Z")["unverified"], 1)
        self.assertEqual(self.score(contextConflict=True)["pending"], 1)
        self.assertEqual(self.score(result=dict(status="final", home=110, away=109))["pending"], 1)

    def test_team_markets(self):
        self.assertEqual(self.score("winner", "home", None)["win"], 1)
        self.assertEqual(self.score("spread", "away", 1)["push"], 1)
        self.assertEqual(self.score("spread", "away", 2)["win"], 1)
