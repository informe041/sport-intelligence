"""Fixed logistic challengers. Fit once on 2025-26, then monitor on later seasons."""

import math
from datetime import date
from pathlib import Path
from statistics import mean
from .feed import ROOT, read, store
from .history import walk, simulate
from .market import empirical
from . import opponents

PARAMS = Path("state/challengers.json")


def probability(weights, features):
    z = sum(a * b for a, b in zip(weights, features, strict=True))
    return 1 / (1 + math.exp(-max(-30, min(30, z))))


def inputs(margin, elo, rest):
    return [1, margin / 10, elo / 100, (rest[0] - rest[1]) / 3]


def train(records):
    if not records or any(not r["id"].startswith("225") for r in records):
        raise ValueError("Solo se admite 2025-26 para el ajuste")
    rows = [
        (
            inputs(r["ridge"]["margin"], r["elo_diff"], r["rest"]),
            int(r["actual"][0] > r["actual"][1]),
        )
        for r in records
    ]

    def fit(size):
        w = [0.0] * size
        for _ in range(250):
            grad = [0.0] * size
            for x, y in rows:
                err = probability(w, x[:size]) - y
                for i in range(size):
                    grad[i] += err * x[i]
            w = [v - (grad[i] + (v if i else 0)) / len(rows) for i, v in enumerate(w)]
        return w

    return dict(
        n=len(rows), through=max(r["date"] for r in records), scale=fit(2), joint=fit(4)
    )


def compare(config, margin, elo, rest):
    x = inputs(margin, elo, rest)
    return dict(
        scale=probability(config["scale"], x[:2]), joint=probability(config["joint"], x)
    )


def monitor(season, model, config):
    games = sorted(
        [
            dict(
                id=k,
                home=g["home"],
                away=g["away"],
                date=date.fromisoformat(g["date"]),
                h=g["h"],
                a=g["a"],
                neutral=False,
            )
            for k, g in season["calendar"].items()
            if g["status"] == "final"
        ],
        key=lambda g: g["date"],
    )
    if str(games[0]["date"]) <= config["through"]:
        raise ValueError("Solapamiento de temporadas")
    rows = []
    paired = {}
    for s in walk(games)[0]:
        g = s["game"]
        h, a = [
            round(sum(x * w for x, w in zip(s["x"], weights)), 1)
            for weights in model["weights"]
        ]
        if h == a:
            continue
        sim = empirical(h, a, model["errors"])
        if not sim:
            continue
        raw = sim["home_win"] / 100
        old = simulate((h, a), model["errors"], g["id"])
        if old["tie"] == 1:
            continue
        legacy = round(100 * old["home_win"] / (1 - old["tie"]), 1) / 100
        paired[g["id"]] = legacy
        rows.append(
            (
                int(g["h"] > g["a"]),
                dict(raw=legacy, empirical=raw, **compare(config, h - a, s["elo"], s["rest"])),
            )
        )

    def scores(key):
        pairs = [(y, min(1 - 1e-6, max(1e-6, p[key]))) for y, p in rows]
        return dict(
            brier=round(mean((y - v) ** 2 for y, v in pairs), 4),
            loss=round(-mean(math.log(v if y else 1 - v) for y, v in pairs), 4),
        )

    bins = []
    for low in range(50, 100, 10):
        group = [
            (max(p["raw"], 1 - p["raw"]), int((p["raw"] > 0.5) == bool(y)))
            for y, p in rows
            if low
            <= round(max(p["raw"], 1 - p["raw"]) * 100, 1)
            < (101 if low == 90 else low + 10)
            and p["raw"] != 0.5
        ]
        if group:
            bins.append(
                dict(
                    low=low,
                    n=len(group),
                    wins=sum(w for _, w in group),
                    expected=round(100 * mean(p for p, _ in group), 1),
                )
            )
    return dict(
        n=len(rows),
        training=config["n"],
        opponent_test=opponents.replay(games, paired, model),
        bins=bins,
        **{k: scores(k) for k in ("raw", "scale", "joint", "empirical")},
    )


if __name__ == "__main__":
    source = read(ROOT / "modern-replay.json")
    store(PARAMS, dict(**train(source["held"]), release=source["source"]["version"]))
