"""Offline research on two regular seasons, independent of the partial daily feed."""

import csv
import hashlib
import io
import itertools
import random
from collections import Counter, defaultdict
from datetime import UTC, datetime
from statistics import mean
from urllib.request import urlopen

from .feed import ROOT, read, store

URL = "https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-elo/nbaallelo.csv"
SHA = "d46ed3540ee8d9eca31b3e94cc8c777e0be5156173d814ebf65b8195e8d616bc"


def archive():
    ROOT.mkdir(exist_ok=True)
    path = ROOT / "nba.csv"
    if not path.exists():
        with urlopen(URL, timeout=60) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != SHA:
            raise ValueError("Nueva versión del archivo: revisar antes de importar")
        path.write_bytes(data)
        store(
            ROOT / "origin.json",
            dict(
                provider="FiveThirtyEight / Basketball Reference",
                url=URL,
                license="https://creativecommons.org/licenses/by/4.0/",
                observed=datetime.now(UTC).isoformat(),
                published=None,
                sha256=SHA,
                verification="checksum_and_schedule_counts",
            ),
        )
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHA or not read(ROOT / "origin.json"):
        raise ValueError("Caché histórica inválida")
    return io.StringIO(data.decode())


def seasons(file):
    games = {2014: [], 2015: []}
    seen = set()
    for row in csv.DictReader(file):
        year = int(row["year_id"])
        if year not in games or row["_iscopy"] != "0" or row["is_playoffs"] != "0":
            continue
        gid = row["game_id"]
        home, away = row["team_id"], row["opp_id"]
        h, a = int(row["pts"]), int(row["opp_pts"])
        if gid.endswith(away):
            home, away, h, a = away, home, a, h
        if (
            not gid.endswith(home)
            or gid in seen
            or home == away
            or h == a
            or min(h, a) <= 0
        ):
            raise ValueError(gid)
        seen.add(gid)
        games[year].append(
            dict(
                id=gid,
                date=datetime.strptime(row["date_game"], "%m/%d/%Y").date(),
                home=home,
                away=away,
                h=h,
                a=a,
                neutral=row["game_location"] == "N",
            )
        )
    for season in games.values():
        counts = Counter(g[k] for g in season for k in ("home", "away"))
        if len(counts) != 30 or set(counts.values()) != {82}:
            raise ValueError("Temporada incompleta")
        season.sort(key=lambda g: g["date"])
    return games


def stats(rows):
    if not rows:
        return None
    pf, pa = (mean(r[k] for r in rows) for k in ("pf", "pa"))
    return dict(
        n=len(rows),
        wins=sum(r["pf"] > r["pa"] for r in rows),
        pf=round(pf, 2),
        pa=round(pa, 2),
        diff=round(pf - pa, 2),
    )


def profile(rows, histories):
    result = {str(n): stats(rows[-n:]) if len(rows) >= n else None for n in (5, 10, 20)}
    result["season"] = stats(rows)
    for venue in ("home", "away", "neutral"):
        result[venue] = stats([r for r in rows if r["venue"] == venue])
    result["opponent_win_rate"] = round(
        mean(
            stats(histories[r["opp"]])["wins"] / len(histories[r["opp"]]) for r in rows
        ),
        4,
    )
    result["trend_5_vs_previous_5"] = round(
        result["5"]["diff"] - stats(rows[-10:-5])["diff"], 2
    )
    return result


def features(history, g):
    before = g["date"]
    sides = [[r for r in history[g[k]] if r["date"] < before] for k in ("home", "away")]
    if min(map(len, sides)) < 10:
        return None
    rest = [(before - rows[-1]["date"]).days - 1 for rows in sides]
    home, away = (stats(rows[-10:]) for rows in sides)
    recent = ((home["pf"] + away["pa"]) / 2, (away["pf"] + home["pa"]) / 2)
    vector = [
        1,
        int(not g["neutral"]),
        *rest,
        home["pf"],
        home["pa"],
        away["pf"],
        away["pa"],
    ]
    return dict(recent=recent, x=vector, rest=rest, back_to_back=[v == 0 for v in rest])


def walk(games):
    history = defaultdict(list)
    elo = defaultdict(lambda: 1500.0)
    samples = []
    for _, group in itertools.groupby(games, key=lambda g: g["date"]):
        batch = list(group)
        for g in batch:
            f = features(history, g)
            if f:
                samples.append(dict(**f, game=g, elo=elo[g["home"]] - elo[g["away"]]))
        for g in batch:
            home, away = g["home"], g["away"]
            expected = 1 / (1 + 10 ** ((elo[away] - elo[home]) / 400))
            delta = 20 * (int(g["h"] > g["a"]) - expected)
            elo[home] += delta
            elo[away] -= delta
            for team, opp, pf, pa, venue in [
                (home, away, g["h"], g["a"], "home"),
                (away, home, g["a"], g["h"], "away"),
            ]:
                history[team].append(
                    dict(
                        date=g["date"],
                        opp=opp,
                        pf=pf,
                        pa=pa,
                        venue="neutral" if g["neutral"] else venue,
                    )
                )
    return samples, history


def fit(samples):
    """Solve (X'X + I)B = X'Y with two outputs; unpenalized intercept."""
    n = len(samples[0]["x"])
    rows = [s["x"] + [s["game"]["h"], s["game"]["a"]] for s in samples]
    matrix = [
        [sum(r[i] * r[j] for r in rows) + int(i == j and i > 0) for j in range(n + 2)]
        for i in range(n)
    ]
    for i in range(n):
        pivot = matrix[i][i]
        matrix[i] = [v / pivot for v in matrix[i]]
        for j in range(n):
            if j != i:
                matrix[j] = [x - matrix[j][i] * y for x, y in zip(matrix[j], matrix[i])]
    return [list(col) for col in zip(*(r[-2:] for r in matrix))]


def simulate(scores, errors, game_id):
    # Bootstrap paired residuals preserves the association of both scores.
    rng = random.Random(game_id)
    h, a = scores
    trials = [(h + x, a + y) for x, y in rng.choices(errors, k=2000)]
    margins = sorted(x - y for x, y in trials)
    totals = sorted(x + y for x, y in trials)

    def interval(array):
        return [round(array[200], 2), round(array[1799], 2)]

    return dict(
        margin80=interval(margins),
        total80=interval(totals),
        home_win=sum(m > 0 for m in margins) / len(trials),
        tie=sum(m == 0 for m in margins) / len(trials),
        calibrated=False,
    )


def evaluate(train, test):
    if max(s["game"]["date"] for s in train) >= min(s["game"]["date"] for s in test):
        raise ValueError("Fuga temporal")
    weights = fit(train)
    errors = [
        (s["game"]["h"] - s["recent"][0], s["game"]["a"] - s["recent"][1])
        for s in train
    ]
    ledger = []
    for s in test:
        g = s["game"]
        actual, total = g["h"] - g["a"], g["h"] + g["a"]
        model = [sum(x * w for x, w in zip(s["x"], beta)) for beta in weights]
        row = dict(
            id=g["id"],
            date=str(g["date"]),
            actual=[g["h"], g["a"]],
            elo_diff=s["elo"],
            rest=s["rest"],
            back_to_back=s["back_to_back"],
        )
        for name, (h, a) in [("recent", s["recent"]), ("ridge", model)]:
            row[name] = dict(
                points=[h, a],
                margin=h - a,
                total=h + a,
                margin_error=abs(h - a - actual),
                total_error=abs(h + a - total),
            )
        row["simulation"] = simulate(s["recent"], errors, g["id"])
        ledger.append(row)
    metrics = {}
    for name in ("recent", "ridge", "elo"):
        values = [r["elo_diff"] if name == "elo" else r[name]["margin"] for r in ledger]
        hits = [
            v * (r["actual"][0] - r["actual"][1]) > 0
            for v, r in zip(values, ledger)
            if v != 0
        ]
        metrics[name] = dict(n=len(hits), accuracy=round(mean(hits), 4))
        if name != "elo":
            for key in ("margin_error", "total_error"):
                metrics[name][key] = round(mean(r[name][key] for r in ledger), 3)
    metrics["brier_home_uncalibrated"] = round(
        mean(
            (r["simulation"]["home_win"] - int(r["actual"][0] > r["actual"][1])) ** 2
            for r in ledger
        ),
        4,
    )
    return ledger, metrics


def main():
    games = seasons(archive())
    train, _ = walk(games[2014])
    test, history = walk(games[2015])
    ledger, metrics = evaluate(train, test)
    teams = {k: profile(rows, history) for k, rows in history.items()}
    order = sorted(teams, key=lambda k: (-teams[k]["season"]["wins"], k))
    report = dict(
        source=read(ROOT / "origin.json"),
        generated=datetime.now(UTC).isoformat(),
        status="historical_replay_only",
        training="2013-14",
        evaluation="2014-15",
        training_n=len(train),
        evaluation_n=len(test),
        teams=teams,
        by_wins=order,
        metrics=metrics,
        ledger=ledger,
    )
    store(ROOT / "research.json", report)
    print(len(train), len(test), order[:3], metrics)
    print("GSW", teams["GSW"])


if __name__ == "__main__":
    main()
