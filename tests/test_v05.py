import json
from datetime import datetime, timedelta, UTC
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from intelligence import market, validation
from intelligence.feed import read

NOW = datetime(2026, 12, 13, 12, tzinfo=UTC)
TIP = (NOW + timedelta(hours=3)).isoformat()


def game():
    return dict(
        home="A",
        away="B",
        tip=TIP,
        home_points=100,
        away_points=99,
        hist=dict(
            total=[[198, 1], [199, 2], [200, 1]], margin=[[-1, 1], [1, 2], [3, 1]]
        ),
    )


def event():
    totals = dict(
        key="totals",
        outcomes=[
            dict(name="Over", point=199, price=1.91),
            dict(name="Under", point=199, price=1.91),
        ],
    )
    spread = dict(
        key="spreads",
        outcomes=[
            dict(name="A", point=-1, price=2),
            dict(name="B", point=1, price=1.9),
        ],
    )
    return dict(
        sport_key="basketball_nba",
        home_team="A",
        away_team="B",
        commence_time=TIP,
        bookmakers=[
            dict(title="fixture", last_update=NOW.isoformat(), markets=[totals, spread])
        ],
    )


class Markets(TestCase):
    def test_pairing_and_push(self):
        result = market.reference(game(), [event()], NOW)
        self.assertEqual(result["totals"]["simulation"], [25, 50, 25])
        self.assertEqual(result["totals"]["fair"], 50)
        self.assertEqual(result["spreads"]["simulation"], [25, 50, 25])
        self.assertEqual(result["home_spread"], -1)
        row = dict(observed=NOW.isoformat(), prediction=dict(tip=TIP, market=result))
        scores = market.outcomes([row], dict(tip=TIP, h=100, a=99))
        self.assertTrue(
            all(x["actual"] == "push" and x["hit"] is None for x in scores.values())
        )
        row["observed"] = TIP
        self.assertFalse(market.outcomes([row], dict(tip=TIP, h=100, a=99)))

    def test_reject_other_event(self):
        for patch_data in [
            dict(home_team="B"),
            dict(sport_key="other"),
            dict(commence_time=NOW.isoformat()),
        ]:
            self.assertFalse(market.reference(game(), [event() | patch_data], NOW))

    def test_stale_and_mismatched(self):
        data = event()
        data["bookmakers"][0]["last_update"] = (NOW - timedelta(hours=3)).isoformat()
        self.assertFalse(market.reference(game(), [data], NOW))
        data = event()
        data["bookmakers"][0]["markets"][0]["outcomes"][0]["point"] = 201
        self.assertNotIn("total", market.reference(game(), [data], NOW))

    def test_no_credentials(self):
        with patch.dict("os.environ", {"ODDS_API_KEY": ""}):
            self.assertFalse(market.request(NOW, get=lambda key: self.fail())[0])

    def test_limit_including_failed_requests(self):
        with (
            TemporaryDirectory() as tmp,
            patch.dict("os.environ", {"ODDS_API_KEY": "secret_test_value"}),
        ):
            path = Path(tmp) / "quota.json"

            def failure(key):
                raise OSError(key)

            for _ in range(3):
                self.assertNotIn(
                    "secret_test_value", str(market.request(NOW, path, failure))
                )
            self.assertEqual(read(path)["spent"], 9)
            self.assertIn(
                "Límite", market.request(NOW, path, lambda key: self.fail())[1]
            )
            self.assertNotIn("secret_test_value", path.read_text())

    def test_rounded_ties(self):
        data = market.histogram(game(), [(0, 1), (0, 0), (0, 2)])
        self.assertEqual(data["margin"], [(-1, 1), (1, 1)])


class Validation(TestCase):
    def test_future_rejected(self):
        with self.assertRaises(ValueError):
            validation.train([dict(id="22600001")])

    def test_challengers(self):
        config = read(validation.PARAMS)
        self.assertEqual(config["n"], 1075)
        a = validation.compare(config, 7, 100, [2, 1])
        b = validation.compare(config, -7, -100, [1, 2])
        self.assertTrue(all(0 < b[k] < a[k] < 1 for k in a))

    def test_live_payload(self):
        data = read(Path("site/data.json"))
        v = data["audit"]["validation"]
        self.assertLessEqual(sum(b["n"] for b in v["bins"]), v["n"])
        for g in data["games"]:
            for side in ["home", "away"]:
                group = g[side + "_rotation"]
                self.assertLess(group["date"], g["date"])
                self.assertEqual(sum(bool(p["pos"]) for p in group["players"]), 5)
            if "margin" in g:
                self.assertEqual(g["evidence"]["status"], "limited")
                self.assertEqual(
                    sum(x[1] for x in g["hist"]["total"]),
                    sum(x[1] for x in g["hist"]["margin"]),
                )
                self.assertTrue(g["hist"]["margin"])
        self.assertNotIn("apiKey=", json.dumps(data))


class BenchSummaryTest(__import__("unittest").TestCase):
    def test_complete_box_scores_only(self):
        from intelligence.publish import bench_summary
        starters = {str(i): {"position": "G", "pts": 10} for i in range(5)}
        full = dict(home="A", away="B", h=70, a=90,
                    players={"home": {**starters, "6": {"position": None, "pts": 20}}})
        invalid = dict(full, h=71)
        self.assertEqual(bench_summary([full, invalid], "A"),
                         {"bench_pts": 20, "bench_n": 1})
        self.assertEqual(bench_summary([invalid], "A"),
                         {"bench_pts": None, "bench_n": 0})
        self.assertEqual(bench_summary([full]*12, "A")["bench_n"], 10)
