import unittest
from copy import deepcopy
from datetime import datetime
from intelligence.market import empirical, cached_reference, representative
from intelligence.publish import projection
from intelligence.postgame import fusion_audit, score_probabilities


class PrecisionTests(unittest.TestCase):
    def test_same_inputs_same_probability(self):
        form = {"10": {"pf": 110, "pa": 109, "diff": 1}, "memory_stale_ratings": ["10"]}
        model = dict(weights=[[110], [109]], errors=[[0,0], [-2,0], [-1,0], [0,0]])
        a, b = [projection(i, model, form, form, [1,1], 0) for i in ("a", "b")]
        self.assertEqual(a["distribution"]["empirical_shadow"], b["distribution"]["empirical_shadow"])
        from intelligence.history import simulate
        old = simulate((110,109),model["errors"],"a")
        self.assertEqual(a["distribution"]["home_win"], round(100*old["home_win"]/(1-old["tie"]),1))
        self.assertEqual(a["distribution"]["empirical_shadow"]["home_win"], 66.7)
        self.assertEqual(a["distribution"]["empirical_shadow"]["valid"], 3)
        self.assertEqual(a["hist"]["margin"], [(-1,1), (1,2)])
        self.assertIsNone(empirical(110, 109, [(-1,0)]))

    def test_margin_effects_match_rescoring(self):
        from intelligence.publish import margin_effects
        v = [1, 1, 1, 3, 114, 108, 110, 111]
        w = [[10, 2, .4, .1, .6, .1, .2, .3], [8, 0, .1, .3, .2, .4, .5, .1]]
        def margin(x):
            return sum(n*(a-b) for n,a,b in zip(x,*w))
        effects = margin_effects(v, w)
        for key, i, j in (("pf",4,6), ("pa",5,7), ("league_rest",2,3)):
            neutral = v.copy()
            neutral[i] = neutral[j] = (v[i]+v[j])/2
            self.assertAlmostEqual(effects[key], margin(v)-margin(neutral))
        self.assertLess(effects["league_rest"], 0)
        self.assertEqual(margin_effects(v, [[1],[2]]), {})

    def test_quote_median_unique_books(self):
        quotes = [dict(kind="h2h", book=b, point=None, fair=p, published=f"2026-12-17T1{i}:00Z")
                  for i,(b,p) in enumerate([("A",20),("B",80),("C",40),(" a ",60)])]
        opts = representative(quotes, "h2h")
        self.assertEqual([q["fair"] for q in opts], [40,60,80])

    def test_cached_prices_new_simulation_without_rewriting_history(self):
        card = dict(home="H", away="A", tip="2026-12-18T01:00Z",
                    hist=dict(total=[(201,2)], margin=[(-2,2)]))
        q = dict(published="2026-12-17T20:00Z", observed="2026-12-17T20:01Z",
                 simulation=[0,0,100])
        old = dict(card, market=dict(totals=dict(q,point=200), spreads=dict(q,point=2)))
        saved = deepcopy(old)
        now = datetime.fromisoformat("2026-12-17T21:00Z")
        result = cached_reference(card, old, now)
        self.assertEqual(result["totals"]["simulation"], [100,0,0])
        self.assertEqual(result["spreads"]["simulation"], [0,100,0])
        self.assertEqual(old, saved)
        self.assertFalse(cached_reference(card, old, now.replace(hour=23)))
        self.assertFalse(cached_reference(card, old, now.replace(hour=19)))
        self.assertFalse(cached_reference(card, dict(old,away="B"), now))

    def test_validated_only_same_line_and_cutoff(self):
        g = dict(home="H", away="A", tip="2026-12-18T01:00Z", date="2026-12-17")
        s = dict(g, id="1", revision=10, observed="2026-12-17T21:10Z", sourceUpdated="2026-12-17T21:00Z",
                 selections=dict(spread=dict(side="away", line=3, book="B", published="2026-12-17T20:55Z")),
                 fusion=dict(spread=dict(model=52,market=46,baseline=49,score=45,validated=True,side="away",line=-3)))
        g["result"] = dict(status="final",source="NBA",verified_at="2026-12-18T04:00Z",home=102,away=100)
        def check():
            return fusion_audit({"games":{"1":g}}, {"snapshots":{"1":s}})["spread"]
        self.assertEqual(check()["score"]["brier"], .2025)
        self.assertEqual(check()["model"]["hits"], 0)
        self.assertEqual(check()["adjusted"], 1)
        g["result"]["home"] = 103
        self.assertEqual(check()["pushes"], 1)
        g["result"]["home"] = 104
        s["selections"]["spread"]["line"] = -3
        self.assertEqual(check()["score"]["n"], 0)
        s["selections"]["spread"]["line"] = 3
        s["observed"] = g["tip"]
        self.assertEqual(check()["score"]["n"], 0)

    def test_no_pick_is_not_a_loss(self):
        self.assertEqual(score_probabilities([(50,True),(90,True)]),
                         dict(n=2,decided=1,hits=1,brier=.13))

    def test_season_comparison_uses_identical_games(self):
        from intelligence.validation import monitor
        season = {"calendar": {str(i):dict(status="final", date=f"2026-12-{i:02}", home="H", away="A",
                                         h=101, a=100) for i in range(1,14)}}
        config = dict(through="2026-04-12", n=10, scale=[0,1], joint=[0,1,0,0])
        model = dict(weights=[[101], [100]], errors=[[0,0], [-2,0]])
        result = monitor(season, model, config)
        self.assertEqual(result["n"], 3)
        self.assertEqual(result["empirical"]["brier"], .25)
        self.assertIn("raw", result)
        config["through"] = "2026-12-01"
        with self.assertRaises(ValueError):
            monitor(season, model, config)

    def test_reference_keeps_candidate_separate(self):
        from intelligence.market import reference
        now = datetime.fromisoformat("2026-12-17T21:00Z")
        card = dict(home="H", away="A", tip="2026-12-18T01:00Z")
        books = [dict(title=b, last_update=now.isoformat(), markets=[
            dict(key="h2h", outcomes=[dict(name="H",price=p),dict(name="A",price=2)])])
            for b,p in [("A",2), ("B",4), ("C",1.5)]]
        event = dict(sport_key="basketball_nba", home_team="H", away_team="A",
                     commence_time=card["tip"], bookmakers=books)
        q = reference(card, [event,event], now)["h2h"]
        self.assertEqual(q["books"],3)
        self.assertEqual(q["book"],"B")
        self.assertEqual(q["shadow_median"]["book"],"A")

    def test_first_paired_forecast_only(self):
        from intelligence.postgame import evaluate
        g = dict(home="H", away="A", tip="2026-12-18T01:00Z", date="2026-12-17")
        p = dict(g, published="2026-12-17T10:00Z", home_points=110, away_points=100,
                 total=210, margin=10, challengers=dict(joint=60))
        g["result"] = dict(status="final",source="NBA",verified_at="2026-12-18T04:00Z",home=102,away=100)
        ledger = {"1":[dict(observed=f"2026-12-17T{hour}:00Z",prediction=dict(p,
                  distribution=dict(home_win=70,empirical_shadow=dict(home_win=v))))
                  for hour,v in [(12,None),(14,40),(15,80)]]}
        scores = evaluate({"games":{"1":g}},ledger,{})["prospective_winner"]
        self.assertEqual(scores["empirical"]["n"],1)
        self.assertEqual(scores["empirical"]["hits"],0)
        self.assertEqual(scores["incumbent"]["hits"],1)
        self.assertEqual(scores["joint"]["brier"],.16)
