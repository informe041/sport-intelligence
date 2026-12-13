"""Recent walk-forward benchmark and model inputs from the same verified CSV release."""

import csv
import itertools
from collections import Counter, defaultdict
from datetime import datetime
from statistics import mean

from .feed import read, store
from .history import evaluate, fit, walk
from .season import CACHE, FIELDS, ROOT, metrics, require


def modern(folder):
    seasons = {prefix: {} for prefix in ("224", "225", "226")}
    with (folder / "Games.csv").open(newline="") as file:
        for r in csv.DictReader(file):
            gid = r["gameId"]
            if (
                len(gid) != 8
                or gid[:3] not in seasons
                or r["gameType"] != "Regular Season"
            ):
                continue
            season = seasons[gid[:3]]
            require(
                gid not in season and r["homeScore"] != r["awayScore"],
                "Resultado duplicado o empate",
            )
            season[gid] = dict(
                id=gid,
                date=datetime.fromisoformat(r["gameDateTimeEst"]).date(),
                home=r["hometeamId"],
                away=r["awayteamId"],
                h=int(r["homeScore"]),
                a=int(r["awayScore"]),
                neutral=False,
                boxes={},
            )
    with (folder / "TeamStatistics.csv").open(newline="") as file:
        for r in csv.DictReader(file):
            gid = r["gameId"]
            if (
                len(gid) != 8
                or gid[:3] not in seasons
                or r["gameType"] != "Regular Season"
            ):
                continue
            game = seasons[gid[:3]][gid]
            side = "home" if r["teamId"] == game["home"] else "away"
            require(
                game[side] == r["teamId"] and side not in game["boxes"],
                "Equipo duplicado",
            )
            b = {k: int(r[v]) for k, v in FIELDS.items()}
            require(b["pts"] == game[side[0]], "Puntos históricos")
            b["minutes"] = float(r["numMinutes"] or 0)
            b["poss"] = b["fga"] + 0.44 * b["fta"] - b["orb"] + b["tov"]
            require(b["poss"] > 0, "Posesiones históricas")
            game["boxes"][side] = b
    for prefix, group in seasons.items():
        require(all(len(g["boxes"]) == 2 for g in group.values()), "Sin box score")
        if prefix != "226":
            counts = Counter(g[k] for g in group.values() for k in ("home", "away"))
            require(
                len(counts) == 30 and set(counts.values()) == {82},
                "Temporada incompleta",
            )
    return [
        sorted(group.values(), key=lambda g: g["date"]) for group in seasons.values()
    ]


def efficiency(h, a):
    if not h["pace"] or not a["pace"]:
        return None
    pace = (h["pace"] + a["pace"]) / 2
    return [(x["off"] + y["defense"]) * pace / 200 for x, y in [(h, a), (a, h)]]


def extra(games, samples):
    previous = defaultdict(list)
    by_id = {s["game"]["id"]: s for s in samples}
    for _, batch in itertools.groupby(games, lambda g: g["date"]):
        day = list(batch)
        for g in day:
            if g["id"] in by_id:
                rates = [metrics(previous[g[k]][-10:]) for k in ("home", "away")]
                by_id[g["id"]]["efficiency"] = efficiency(*rates)
        for g in day:
            for side, other in [("home", "away"), ("away", "home")]:
                previous[g[side]].append((g["boxes"][side], g["boxes"][other]))


def benchmark(train, games):
    samples, _ = walk(games)
    extra(games, samples)
    ledger, scores = evaluate(train, samples)
    results = []
    for row, s in zip(ledger, samples):
        if not s["efficiency"]:
            continue
        h, a = s["efficiency"]
        x, y = row["actual"]
        results.append((h - a, x - y, abs(h + a - x - y)))
        row["efficiency"] = [h, a]
    hits = [v * actual > 0 for v, actual, _ in results if v]
    scores["efficiency"] = dict(
        n=len(hits),
        accuracy=round(mean(hits), 4),
        margin_error=round(mean(abs(v - actual) for v, actual, _ in results), 3),
        total_error=round(mean(t for _, _, t in results), 3),
    )
    return scores, ledger


def run(folder, source):
    base, held, current = modern(folder)
    train, _ = walk(base)
    scores, records = benchmark(train, held)
    latest, live = benchmark(train, current)
    elo = defaultdict(lambda: 1500.0)
    for g in current:
        h, a = g["home"], g["away"]
        delta = 20 * (int(g["h"] > g["a"]) - 1 / (1 + 10 ** ((elo[a] - elo[h]) / 400)))
        elo[h] += delta
        elo[a] -= delta
    weights = fit(train)
    errors = [
        [
            s["game"][k] - sum(x * w for x, w in zip(s["x"], weights[i]))
            for i, k in enumerate(("h", "a"))
        ]
        for s in walk(held)[0]
    ]
    store(ROOT / "modern-replay.json", dict(source=source, held=records, current=live))
    return dict(
        version=source["version"],
        scores=scores,
        n=len(records),
        current=latest,
        current_n=len(live),
        weights=weights,
        elo=elo,
        errors=errors,
        train_n=len(train),
    )


if __name__ == "__main__":
    source = read(CACHE / "season.json")["source"]
    state = run(ROOT / str(source["version"]), source)
    store(CACHE / "model.json", state)
    print(
        state["train_n"],
        state["n"],
        state["scores"],
        state["current_n"],
        state["current"],
    )
