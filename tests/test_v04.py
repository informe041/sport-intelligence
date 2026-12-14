import unittest
from datetime import datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from intelligence import feed, history, publish, season
from intelligence.feed import UTC, read, store


class DevelopmentFeed(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 13, 7, tzinfo=UTC)
        self.row = dict(
            idLeague="4387",
            strLeague="NBA",
            strSport="Basketball",
            strPostponed="no",
            idEvent="1",
            strSeason="test",
            strTimestamp="2026-12-13T03:00:00",
            dateEvent="2026-12-13",
            strHomeTeam="A",
            strAwayTeam="B",
            idHomeTeam="1",
            idAwayTeam="2",
            strStatus="FT",
            intHomeScore="114",
            intAwayScore="121",
        )

    def test_et(self):
        parsed = feed.parse({"events": [self.row]}, "last", self.now)
        self.assertEqual(parsed["date_et"], "2026-12-12")
        self.assertEqual(parsed["home_margin"], -7)

    def test_invalid(self):
        for change in [
            dict(intAwayScore=None),
            dict(strStatus="NS"),
            dict(idAwayTeam="1"),
            dict(strPostponed="yes"),
            dict(intAwayScore="114"),
        ]:
            with self.assertRaises(ValueError):
                feed.parse({"events": [self.row | change]}, "last", self.now)

    def test_failure_preserves_old(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp)
            original = dict(observed=(self.now - timedelta(hours=6)).isoformat())
            store(path / "snapshot.json", original)
            with patch("builtins.print"):
                self.assertFalse(
                    feed.refresh(path, lambda *_: {"events": []}, lambda: self.now)
                )
            self.assertEqual(read(path / "snapshot.json"), original)
            self.assertEqual(read(path / "status.json")["age_seconds"], 21600)

    def test_failed_calls_debited(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp)
            with self.assertRaises(OSError):
                feed.limited(path, "test", lambda _: (_ for _ in ()).throw(OSError()))
            self.assertEqual(read(path / "quota.json")["count"], 1)
            with patch("intelligence.feed.time.sleep"):
                with self.assertRaises(ValueError):
                    feed.limited(path, "test", lambda _: None)


class Research(unittest.TestCase):
    def test_prior_only(self):
        d = datetime(2025, 1, 12).date()
        prior = [
            dict(date=d - timedelta(days=i), pf=100, pa=90) for i in range(10, 0, -1)
        ]
        game = dict(home="A", away="B", date=d, neutral=False)
        expected = history.features(dict(A=prior, B=prior), game)
        self.assertTrue(all(expected["back_to_back"]))
        extended = prior + [dict(date=d, pf=999, pa=1)]
        self.assertEqual(history.features(dict(A=extended, B=extended), game), expected)
        with self.assertRaises(ValueError):
            history.evaluate([dict(game=game)], [dict(game=game)])

    def test_temporal_split(self):
        rows = [
            dict(
                date=datetime(2025, 1, 1).date() + timedelta(days=i),
                home="A",
                away="B",
                h=105,
                a=100,
                neutral=False,
            )
            for i in range(12)
        ]
        samples, _ = history.walk(rows)
        rows[-1] = rows[-1] | {"h": 12}
        other, _ = history.walk(rows)
        self.assertEqual(samples[-1]["x"], other[-1]["x"])
        self.assertEqual(samples[-1]["elo"], other[-1]["elo"])

    def test_rate_denominators(self):
        a = dict(
            fga=90,
            fgm=40,
            threes=10,
            tpa=25,
            fta=10,
            ftm=10,
            orb=10,
            drb=30,
            tov=12,
            pts=100,
            poss=96.4,
            minutes=240,
        )
        m = season.metrics([(a, a)])
        self.assertEqual((m["efg"], m["orb"], m["three"], m["net"]), (50, 25, 40, 0))
        self.assertEqual(m["pace"], 96.4)
        self.assertIsNone(season.metrics([(a, a | dict(minutes=60))])["pace"])

    def test_duplicate(self):
        with self.assertRaises(ValueError):
            season.insert({"g": 1}, "g", 2)

    def test_old_release_survives_error(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            old = dict(
                generated=(datetime.now(UTC) - timedelta(days=2)).isoformat(),
                through="2026-12-10",
            )
            store(root / "season.json", old)
            with (
                patch.object(season, "CACHE", root),
                patch.object(season, "REPORT", root / "season.json"),
                patch.object(season, "request", side_effect=OSError()),
                patch("builtins.print"),
            ):
                self.assertFalse(season.sync())
            self.assertEqual(read(root / "season.json"), old)
            self.assertEqual(read(root / "status.json")["state"], "stale")


class PublicData(unittest.TestCase):
    def setUp(self):
        self.data = read(publish.PUBLIC)

    def test_payload(self):
        d = self.data
        self.assertIs(d["demo"], False)
        self.assertEqual(d["schema"], 4)
        self.assertEqual(len(d["standings"]), 30)
        self.assertEqual(len({g["id"] for g in d["games"]}), len(d["games"]))
        self.assertEqual(len(d["origin"]["files"]), 4)
        for g in d["games"]:
            self.assertLess(
                datetime.fromisoformat(g.get("snapshot_at", d["updated"])), datetime.fromisoformat(g["tip"])
            )
            if "market" in g:
                self.assertIn("distribution", g)
                for kind in ("totals", "spreads", "h2h"):
                    q = g["market"].get(kind)
                    if q:
                        self.assertLess(
                            datetime.fromisoformat(q["observed"]),
                            datetime.fromisoformat(g["tip"]),
                        )
                        self.assertEqual(len(q["prices"]), 2)
            if g.get("archive_partial"):
                self.assertIn("snapshot_at", g)
            else:
                self.assertGreater(g["home_advanced"]["defense"], 0)
            if "margin" not in g:
                self.assertNotIn("distribution", g)
                continue
            self.assertAlmostEqual(g["home_points"] - g["away_points"], g["margin"])
            self.assertAlmostEqual(g["home_points"] + g["away_points"], g["total"])
            self.assertFalse(g["distribution"]["calibrated"])
            self.assertAlmostEqual(
                g["distribution"]["home_win"] + g["distribution"]["away_win"], 100
            )

    def test_freeze_and_reconcile(self):
        ledger = read(publish.LEDGER)
        for versions in ledger.values():
            for v in versions:
                self.assertLess(
                    datetime.fromisoformat(v["observed"]),
                    datetime.fromisoformat(v["prediction"]["tip"]),
                )
        gid = next(iter(ledger))
        row = ledger[gid][0]["prediction"]
        g = dict(
            home_name=row["home"],
            away_name=row["away"],
            tip=row["tip"],
            h=110,
            a=100,
            status="final",
        )
        self.assertEqual(publish.audit(ledger, {gid: g})["n"], 1)
        self.assertEqual(
            publish.audit(ledger, {gid: g | {"tip": "2026-01-02T03:00:00+00:00"}})["n"],
            0,
        )
        new = {}
        publish.freeze(
            new,
            [row | {"id": gid}],
            datetime.fromisoformat(row["tip"]),
            self.data["origin"],
        )
        self.assertFalse(new)
