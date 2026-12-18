"""Paired, pre-tip NBA experiment. Isolated from picks, notifications and OpenAI."""
from bisect import bisect_right
from collections import Counter, defaultdict
from datetime import datetime
from itertools import groupby
from math import isfinite, log
from statistics import mean
from random import Random

VERSION = "schedule-1"
SHRINK = 8  # prior equivalent to eight league-average games, fixed before replay


def ratings(history):
    """Season scoring margin net of venue. Adjust only the second arm for opponents."""
    home = mean(g["h"] - g["a"] for g in history) if history else 0
    net, opponents = Counter(), defaultdict(Counter)
    for g in history:
        h, a = g["home"], g["away"]
        delta = g["h"] - g["a"] - home
        net[h] += delta
        net[a] -= delta
        opponents[h][a] += 1
        opponents[a][h] += 1
    count = {k: sum(v.values()) for k, v in opponents.items()}
    plain = {k: net[k] / (count[k] + SHRINK) for k in count}
    adjusted = plain.copy()
    for _ in range(100):
        nxt = {k: (net[k] + sum(n * adjusted[o] for o, n in rivals.items())) /
               (count[k] + SHRINK) for k, rivals in opponents.items()}
        gap = max((abs(nxt[k] - adjusted[k]) for k in count), default=0)
        adjusted = nxt
        if gap < 1e-6:
            break
    return home, count, plain, adjusted


def residuals(model):
    # Production residuals come exclusively from the previous season.
    return sorted(a - h for h, a in model["errors"])


def forecast(state, home, away, baseline, errors):
    venue, count, plain, adjusted = state
    if min(count.get(home, 0), count.get(away, 0)) < 10 or not errors:
        return None
    def estimate(r):
        margin = venue + r[home] - r[away]
        # Symmetric smoothing keeps small samples away from absolute certainty.
        p = (bisect_right(errors, margin) + 0.5) / (len(errors) + 1)
        return round((p + baseline) / 2, 5)
    return dict(version=VERSION, base=baseline, season=estimate(plain), adjusted=estimate(adjusted))


def summarize(rows):
    result = dict(n=len(rows))
    if not rows:
        return result
    for k in ("base", "season", "adjusted"):
        prob = [(y, min(1-1e-6, max(1e-6, p[k]))) for day, y, p in rows]
        calls = [(p > .5) == bool(y) for y, p in prob if p != .5]
        result[k] = dict(wins=sum(calls), decisions=len(calls),
                         brier=round(mean((y-p)**2 for y,p in prob), 5),
                         loss=round(-mean(log(p if y else 1-p) for y,p in prob), 5))
    # Paired resampling by NBA day keeps all games on the same day together.
    days = defaultdict(list)
    for day,y,p in rows:
        days[day].append((y,p))
    if len(days) >= 10:
        for k in ("base", "season"):
            blocks = [(len(batch),sum((y-p["adjusted"])**2-(y-p[k])**2 for y,p in batch))
                      for batch in days.values()]
            rng = Random(501)
            draws = []
            for _ in range(2000):
                sample = rng.choices(blocks, k=len(blocks))
                draws.append(sum(d for n,d in sample)/sum(n for n,d in sample))
            draws.sort()
            result["vs_"+k] = [round(draws[i],5) for i in (49,1949)]
    return result


def replay(games, probabilities, model):
    errors = residuals(model)
    past, rows = [], []
    for day, group in groupby(sorted(games,key=lambda g:g["date"]),key=lambda g:g["date"]):
        batch = list(group)
        state = ratings(past)
        for g in batch:
            if g["id"] not in probabilities:
                continue
            row = forecast(state,g["home"],g["away"],probabilities[g["id"]],errors)
            if row:
                rows.append((day,int(g["h"]>g["a"]),row))
        past.extend(batch)
    return summarize(rows)


def capture(cards, calendar, model, now):
    finals = [g for g in calendar.values() if g["status"]=="final" and not g.get("contextConflict")
              and datetime.fromisoformat(g["tip"]) < now]
    errors = residuals(model)
    states = {}
    for c in cards:
        game = calendar[c["id"]]
        base = c.get("distribution",{}).get("home_win")
        if base is None or datetime.fromisoformat(c["tip"]) <= now:
            continue
        day = game["date"]
        if day not in states:
            states[day] = ratings([g for g in finals if g["date"] < day])
        p = forecast(states[day],game["home"],game["away"],base/100,errors)
        if p:
            c["schedule_trial"] = p


def prospective(ledger, calendar):
    rows = []
    for gid, entries in ledger.items():
        g = calendar.get(gid)
        if not g or g["status"]!="final" or g.get("contextConflict") or g["h"]==g["a"]:
            continue
        eligible = []
        for entry in entries:
            p = entry.get("prediction",{})
            test = p.get("schedule_trial") or {}
            if test.get("version")!=VERSION or (p.get("tip"),p.get("home"),p.get("away")) != (g["tip"],g["home_name"],g["away_name"]):
                continue
            if not all(type(test.get(k)) in (int,float) and isfinite(test[k]) and 0<=test[k]<=1
                       for k in ("base","season","adjusted")):
                continue
            if round(100*test["base"],6)!=p.get("distribution",{}).get("home_win"):
                continue
            try:
                at = datetime.fromisoformat(entry["observed"])
                if at < datetime.fromisoformat(g["tip"]):
                    eligible.append((at,test))
            except (KeyError,ValueError,TypeError):
                continue
        if eligible:
            rows.append((g["date"],int(g["h"]>g["a"]),min(eligible,key=lambda x:x[0])[1]))
    return summarize(rows)
