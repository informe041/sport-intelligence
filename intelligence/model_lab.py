"""NBA paired score projections. Never used as an input to the official verdict."""
import csv
import hashlib
import itertools
from collections import defaultdict
from datetime import date, datetime, UTC
from math import isfinite
from statistics import mean

from .feed import ROOT, read, store
from .history import fit, walk
from .replay import efficiency, modern
from .season import CACHE, DATASET, BASE, metrics, request, require

CACHE_FILE = CACHE / "paired-lab-v1.json"
KEYS = "ABCDE"
SIDES = ("home", "away")


def features(rates, rest):
    return [1, *rest] + [r[k] for r in rates for k in
                         ("off", "defense", "pace", "efg", "three", "tov", "orb")]


def predict(weights, vector):
    return [sum(w * x for w, x in zip(row, vector, strict=True)) for row in weights]


def compare(recent, rates, rest, incumbent, tactical):
    if not tactical or not all(r and r.get("n") == 10 and r.get("pace_n", 0) > 0 for r in rates):
        return None
    vector = features(rates, rest)
    if not all(type(x) in (int, float) and isfinite(x) for x in vector + list(recent) + list(incumbent)):
        return None
    pace = mean(r["pace"] for r in rates)
    if pace <= 0:
        return None
    original = [v * pace / 100 for v in recent]
    corrected = efficiency(*rates)
    # Fixed equal-weight blend. The pace double count is a negative control only.
    blend = [mean(parts) for parts in zip(corrected, recent, incumbent, predict(tactical, vector))]
    models = dict(zip(KEYS, (original, corrected, recent, incumbent, blend)))
    if any(v <= 0 or not isfinite(v) for pair in models.values() for v in pair):
        return None
    return {k: [round(v, 4) for v in pair] for k, pair in models.items()}


def samples(games):
    ordered = sorted(games, key=lambda g: g["date"])
    candidates = {s["game"]["id"]: s for s in walk(ordered)[0]}
    history = defaultdict(list)
    for _, group in itertools.groupby(ordered, key=lambda g: g["date"]):
        batch = list(group)
        for g in batch:
            s = candidates.get(g["id"])
            if not s:
                continue
            windows = [history[g[side]][-10:] for side in SIDES]
            if not all(all(w) for w in windows):
                continue
            rates = [metrics(w) for w in windows]
            if None not in features(rates, s["rest"]):
                yield s, rates
        for g in batch:
            b = g.get("boxes") or {}
            for side, other in (SIDES, SIDES[::-1]):
                pair = (b.get(side), b.get(other))
                history[g[side]].append(pair if all(pair) else None)


def summary(rows):
    rows = list(rows)
    result = {"n": len(rows), "models": {}}
    if not rows:
        return result
    for k in KEYS:
        diffs, totals, team_errors, hits = [], [], [], []
        lines = {"spread": [], "total": []}
        for picks, h, a, quotes in rows:
            ph, pa = picks[k]
            margin, total = round(ph - pa, 4), round(ph + pa, 4)
            if margin:
                hits.append(int(margin * (h - a) > 0))
            diffs.append(abs(margin - (h - a)))
            totals.append(abs(total - (h + a)))
            team_errors.extend([abs(ph - h), abs(pa - a)])
            for kind, line in quotes.items():
                actual, projected = (h - a + line, margin + line) if kind == "spread" else (h + a - line, total - line)
                lines[kind].append("push" if not actual else "pass" if not projected else
                                   "win" if projected * actual > 0 else "loss")
        result["models"][k] = dict(
            wins=sum(hits), decisions=len(hits), accuracy=round(100 * mean(hits), 2) if hits else None,
            margin=round(mean(diffs), 3), total=round(mean(totals), 3), team=round(mean(team_errors), 3),
            lines={kind: {x: vals.count(x) for x in ("win", "loss", "push", "pass")}
                   for kind, vals in lines.items() if vals})
    return result


def replay(games, weights, tactical):
    for s, rates in samples(games):
        g = s["game"]
        incumbent = [round(v, 1) for v in predict(weights, s["x"])]
        if incumbent[0] == incumbent[1]:
            continue
        result = compare(s["recent"], rates, s["rest"], incumbent, tactical)
        if result:
            yield result, g["h"], g["a"], {}


def build(train, held):
    require(all(g["id"].startswith("224") for g in train) and
            all(g["id"].startswith("225") for g in held) and
            max(g["date"] for g in train) < min(g["date"] for g in held), "Temporadas solapadas")
    weights = fit(walk(train)[0])
    tactical = fit([dict(x=features(r, s["rest"]), game=s["game"]) for s, r in samples(train)])
    return dict(weights=weights, tactical=tactical, held=summary(replay(held, weights, tactical)))


def prepare(source):
    """Use existing release. Backfill only two manifest-verified CSVs within the daily quota."""
    if CACHE_FILE.exists():
        return
    attempt = CACHE / "lab-attempt.json"
    today = datetime.now(UTC).date().isoformat()
    if read(attempt, {}).get("day") == today:
        return
    store(attempt, {"day": today})
    try:
        version = int(source["version"])
        folder = ROOT / str(version)
        folder.mkdir(parents=True, exist_ok=True)
        for name in ("Games", "TeamStatistics"):
            meta = source["files"][name]
            path = folder / (name + ".csv")
            if not path.exists():
                require(0 < meta["size"] < 600_000_000, "Tamaño inválido")
                url = BASE + "download/" + DATASET + "/" + path.name + "?datasetVersionNumber=" + str(version)
                temp = path.with_suffix(".part")
                with request(url) as response, temp.open("wb") as dest:
                    while chunk := response.read(1048576):
                        require(dest.tell() + len(chunk) <= meta["size"], "Exceso de tamaño")
                        dest.write(chunk)
                temp.replace(path)
            with path.open("rb") as stream:
                require(hashlib.file_digest(stream, "sha256").hexdigest() == meta["sha256"], "CSV distinto")
        train, held, _ = modern(folder)
        lab = build(train, held)
        require(lab["held"]["n"] >= 500, "Muestra insuficiente")
        store(CACHE_FILE, dict(lab, version=version))
        print("LAB_HIST", lab["held"])
    except (ValueError, OSError, KeyError, TypeError, csv.Error, IndexError, ArithmeticError) as exc:
        print("Comparación histórica pendiente", type(exc).__name__, getattr(exc, "code", ""))


def current(card, tactical):
    if any(card.get(side + "_advanced_stale") for side in SIDES):
        return None
    forms = [card[side + "_form"] for side in SIDES]
    recent = [(x["pf"] + y["pa"]) / 2 for x, y in (forms, forms[::-1])]
    return compare(recent, [card.get(k + "_advanced") for k in SIDES],
                   [x["league_rest"] for x in forms], [card[k + "_points"] for k in SIDES], tactical)


def frozen(ledger, calendar):
    for gid, versions in ledger.items():
        g = calendar.get(gid)
        if not g or g["status"] != "final" or g.get("contextConflict"):
            continue
        for entry in sorted(versions, key=lambda v: datetime.fromisoformat(v["observed"])):
            p = entry["prediction"]
            if not p.get("lab_v1") or (p["tip"], p["home"], p["away"]) != (g["tip"], g["home_name"], g["away_name"]):
                continue
            at = datetime.fromisoformat(entry["observed"])
            if at >= datetime.fromisoformat(g["tip"]):
                continue
            quotes = {}
            for kind in ("spread", "total"):
                q = p.get("market", {}).get(kind + "s") or {}
                line = q.get("point")
                if type(line) not in (float, int) or not isfinite(line) or (q.get("books") or 0) < 3:
                    continue
                try:
                    if all(0 <= (at - datetime.fromisoformat(q[key])).total_seconds() <= 7200
                           for key in ("observed", "published")):
                        quotes[kind] = line
                except (KeyError, ValueError, TypeError):
                    continue
            yield p["lab_v1"], g["h"], g["a"], quotes
            break


def report(lab, calendar, model, ledger):
    games = [dict(id=gid, date=date.fromisoformat(g["date"]), home=g["home"], away=g["away"],
                  h=g["h"], a=g["a"], neutral=False, boxes=g.get("boxscores"))
             for gid, g in calendar.items() if g["status"] == "final" and gid.startswith("226")]
    now = summary(replay(games, model["weights"], lab["tactical"]))
    return dict(version=lab["version"], held=lab["held"], season=now, live=summary(frozen(ledger, calendar)))
