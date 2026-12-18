"""Optional reference prices; never expose provider URLs with credentials."""

from collections import Counter
from copy import deepcopy
from datetime import datetime, timedelta
from math import isfinite
from pathlib import Path
import json, os
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPRedirectHandler
from .feed import read, store

QUOTA = Path("state/odds-usage.json")
ENDPOINT = "https://api.the-odds-api.com/v4/sports/basketball_nba/odds/"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(key):
    params = urlencode(
        dict(
            apiKey=key, regions="us", markets="totals,spreads,h2h", oddsFormat="decimal"
        )
    )
    with build_opener(NoRedirect()).open(
        ENDPOINT + "?" + params, timeout=18
    ) as response:
        return json.load(response), int(response.headers["x-requests-remaining"])


def request(now, path=QUOTA, get=fetch, recovery=False):
    key = os.getenv("ODDS_API_KEY")
    if not key:
        return [], "Sin línea externa disponible. Se muestran referencias estadísticas del modelo."
    month = now.strftime("%Y-%m")
    state = read(path, {})
    if state.get("month") != month:
        state = dict(month=month, spent=0, remaining=500)
    if state.get("day") != str(now.date()):
        state.update(day=str(now.date()), calls=0)
    if state["calls"] >= (4 if recovery else 3) or state["spent"] + 3 > 279 or state["remaining"] < 3:
        return [], "Límite de consultas. Sin precios nuevos."
    state["calls"] += 1
    state["spent"] += 3
    state["remaining"] -= 3
    store(path, state)
    try:
        events, left = get(key)
        if not isinstance(events, list):
            raise ValueError()
        state["remaining"] = min(left, state["remaining"])
        store(path, state)
        return events, "The Odds API · US · partido completo · cuotas decimales."
    except Exception as exc:
        # HTTP exception strings may contain the secret query parameter.
        return (
            [],
            f"The Odds API · error {getattr(exc, 'code', 'de conexión o formato')}. Sin líneas nuevas.",
        )


def histogram(card, errors):
    """Paired out-of-sample errors. Exclude rounded ties for final-score markets."""
    totals, spreads = Counter(), Counter()
    for x, y in errors:
        h, a = round(card["home_points"] + x), round(card["away_points"] + y)
        if h != a and min(h, a) > 0:
            totals[h + a] += 1
            spreads[h - a] += 1
    return dict(total=sorted(totals.items()), margin=sorted(spreads.items()))


def settle(hist, point):
    n = sum(count for _, count in hist)
    return [
        round(100 * sum(c for v, c in hist if (v > point) - (v < point) == sign) / n, 2)
        for sign in (1, 0, -1)
    ]


def empirical(h, a, errors):
    """Use every valid paired score once, identically for all three markets."""
    hist = histogram(dict(home_points=h, away_points=a), errors)
    n = sum(c for _, c in hist["margin"])
    if not n:
        return None

    def interval(key):
        # Order statistics at the inner edges of the central 80%.
        values = [v for v, count in hist[key] for _ in range(count)]
        return [values[n // 10], values[-1 - n // 10]]

    wins = sum(c for margin, c in hist["margin"] if margin > 0)
    return dict(hist=hist, n=n, home_win=round(100 * wins / n, 1),
                total80=interval("total"), margin80=interval("margin"))


def representative(quotes, kind):
    latest = {}
    for q in quotes:
        if q["kind"] != kind or not isinstance(q["book"], str) or not q["book"].strip():
            continue
        key = q["book"].strip().casefold()
        if key not in latest or datetime.fromisoformat(q["published"]) > datetime.fromisoformat(latest[key]["published"]):
            latest[key] = q
    # Select a real quote. With even counts use the lower median.
    return sorted(latest.values(), key=lambda q: (q["point"] or 0, q["fair"], q["book"]))


def cached_reference(card, prior, now):
    """Keep source timestamps. Never modify a prediction already archived."""
    if any(prior.get(k) != card[k] for k in ("tip", "home", "away")):
        return {}
    result = {}
    for kind in ("h2h", "totals", "spreads"):
        q = deepcopy(prior.get("market", {}).get(kind))
        if not q:
            continue
        try:
            pub, seen = (datetime.fromisoformat(q[k]) for k in ("published", "observed"))
            if not pub <= seen <= now or now - pub > timedelta(hours=2):
                continue
            if kind != "h2h":
                total = kind == "totals"
                point = q["point"]
                if not isfinite(point):
                    continue
                q["simulation"] = settle(card["hist"]["total" if total else "margin"],
                                         point if total else -point)
                result["total" if total else "home_spread"] = point
            result[kind] = q
        except (KeyError, ValueError, TypeError):
            continue
    return result


def reference(card, events, now):
    def norm(team):
        return team.replace("Los Angeles Clippers", "LA Clippers").casefold()

    quotes = []
    for event in events:
        try:
            if event["sport_key"] != "basketball_nba":
                continue
            tip = datetime.fromisoformat(event["commence_time"])
            if tip <= now or abs(tip - datetime.fromisoformat(card["tip"])) > timedelta(
                minutes=15
            ):
                continue
            h, a = event["home_team"], event["away_team"]
            if (norm(h), norm(a)) != (norm(card["home"]), norm(card["away"])):
                continue
            for book in event["bookmakers"]:
                markets = {m["key"]: m for m in book["markets"]}
                for kind in ("totals", "spreads", "h2h"):
                    if kind not in markets:
                        continue
                    market = markets[kind]
                    stamp = datetime.fromisoformat(
                        market.get("last_update") or book.get("last_update")
                    )
                    if not timedelta(0) <= now - stamp <= timedelta(hours=2):
                        continue
                    pair = {o["name"]: o for o in market["outcomes"]}
                    names = ("Over", "Under") if kind == "totals" else (h, a)
                    if set(pair) != set(names):
                        continue
                    first, second = [pair[k] for k in names]
                    prices = [float(o["price"]) for o in (first, second)]
                    if not all(isfinite(p) and p > 1 for p in prices):
                        continue
                    point = None
                    if kind != "h2h":
                        point = float(first["point"])
                        if not isfinite(point) or not (point * 2).is_integer():
                            continue
                        if kind == "totals" and point <= 0:
                            continue
                        if float(second["point"]) != (
                            point if kind == "totals" else -point
                        ):
                            continue
                    quotes.append(
                        dict(
                            kind=kind,
                            book=book["title"],
                            point=point,
                            prices=prices,
                            published=stamp.isoformat(),
                            observed=now.isoformat(),
                            fair=round(100 * prices[1] / sum(prices), 2),
                        )
                    )
        except (KeyError, ValueError, AttributeError, TypeError):
            continue
    result = {}
    for kind in ("totals", "spreads", "h2h"):
        options = representative(quotes, kind)
        if not options:
            continue
        # Pick an actual quoted line, never interpolate prices between books.
        middle = (len(options) - 1) // 2
        candidate = options[middle]
        # Preserve the historical benchmark until a prospective comparison supports a switch.
        choice = sorted(options, key=lambda q: (q["point"] or 0, q["book"]))[middle]
        if kind == "h2h":
            choice["shadow_median"] = {k: candidate[k] for k in ("book", "fair", "published", "observed")}
        choice["books"] = len(options)
        # Keep a bounded, alphabetical sample of contemporaneous public references.
        choice["comparables"] = [
            {k: q[k] for k in ("book", "point", "prices", "published", "observed")}
            for q in sorted(options, key=lambda q: q["book"])[:12]
        ]
        if kind != "h2h":
            total = kind == "totals"
            result["total" if total else "home_spread"] = choice["point"]
            choice["simulation"] = settle(
                card["hist"]["total" if total else "margin"],
                choice["point"] if total else -choice["point"],
            )
        result[kind] = choice
    return result


def outcomes(versions, game):
    results = {}
    for kind in ("totals", "spreads"):
        for row in versions:
            p = row["prediction"]
            q = p.get("market", {}).get(kind)
            if (
                not q
                or p["tip"] != game["tip"]
                or datetime.fromisoformat(row["observed"])
                >= datetime.fromisoformat(game["tip"])
            ):
                continue
            diff = (
                game["h"] + game["a"] - q["point"]
                if kind == "totals"
                else game["h"] - game["a"] + q["point"]
            )
            first, push, second = q["simulation"]
            results[kind] = dict(
                point=q["point"],
                actual="push" if diff == 0 else "first" if diff > 0 else "second",
                hit=None
                if diff == 0 or first == second
                else diff * (first - second) > 0,
            )
            break
    return results


def observed_movement(current, previous):
    """Compare observed quotes from the same operator, never interpolate prices."""
    observations = {}
    for q in [*previous, current]:
        if q.get("book") != current.get("book"):
            continue
        stamp = q.get("published")
        prices = q.get("prices")
        if not stamp or not isinstance(prices, list) or len(prices) != 2:
            continue
        observations[(stamp, q.get("point"), tuple(prices))] = {
            "published": stamp, "point": q.get("point"), "prices": prices
        }
    rows = sorted(observations.values(), key=lambda q: q["published"])
    points = [q["point"] for q in rows if q["point"] is not None]
    same = [q["prices"] for q in rows if q["point"] == current.get("point")]
    return dict(n=len(rows), first=rows[0] if rows else None, last=rows[-1] if rows else None,
                line_span=round(max(points)-min(points),2) if len(points)>1 else None,
                same_line_n=len(same),
                price_span=[round(max(v[i] for v in same)-min(v[i] for v in same),3) for i in (0,1)]
                if len(same)>1 else None)
