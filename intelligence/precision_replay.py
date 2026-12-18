"""Offline comparison using only complete pregame bookmaker panels."""
from pathlib import Path
from .feed import read
from .market import representative
from .pick_history import instant, is_final, number


def replay(memory, ledger):
    from .postgame import START, valid_forecasts, market_prob, score_probabilities
    samples = {k: [] for k in ("base", "archived_market", "median_book")}
    changed = 0
    for key, g in memory.get("games", {}).items():
        if g.get("date", "") < START or not is_final(g):
            continue
        choices = valid_forecasts(ledger.get(key, []), g)
        if not choices:
            continue
        obs, p = choices[-1]
        base = p.get("distribution", {}).get("home_win")
        old = market_prob(p, obs)
        if old is None or not number(base) or not 0 <= base <= 100:
            continue
        q = p["market"]["h2h"]
        panel = []
        for x in q.get("comparables", []):
            pub, seen = instant(x.get("published")), instant(x.get("observed"))
            prices = x.get("prices") or []
            if not pub or not seen or not pub <= seen <= obs or (obs-pub).total_seconds() > 7200:
                continue
            if len(prices) != 2 or not all(number(v) and v > 1 for v in prices) or not x.get("book"):
                continue
            panel.append(dict(x, kind="h2h", point=None, fair=round(100*prices[1]/sum(prices), 2)))
        options = representative(panel, "h2h")
        if len(options) != q["books"]:
            continue
        new = options[(len(options)-1)//2]["fair"]
        changed += old != new
        outcome = g["result"]["home"] > g["result"]["away"]
        for name, value in zip(samples, (base, old, new), strict=True):
            samples[name].append((value, outcome))
    return {"changed": changed, "scores": {k: score_probabilities(v) for k,v in samples.items()}}


if __name__ == "__main__":
    print(replay(read(Path("site/memory.json")), read(Path("state/ledger.json"))))
