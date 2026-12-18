"""Score dated external observations against verified finals, not against SI forecasts."""
from datetime import datetime
from math import isfinite
from collections import defaultdict

def evaluate_external(registry, games):
    out = []
    counts = defaultdict(lambda: defaultdict(lambda: dict(win=0,loss=0,push=0,pending=0,unverified=0)))
    for obs in registry.get("observations", []):
        g = next((x for x in games if all(x.get(k)==obs.get(k) for k in ("date","home","away"))), None)
        status = "pending"
        try:
            prior = g and datetime.fromisoformat(obs["observed_at"].replace("Z","+00:00")) < datetime.fromisoformat(g["tip"])
        except (KeyError, ValueError, TypeError):
            prior = False
        market, side = obs.get("market"), obs.get("side")
        line = 0 if market == "winner" else obs.get("line")
        valid_line = type(line) in (int, float) and isfinite(line)
        valid_pick = (
            (market in ("winner", "spread") and side in ("home", "away"))
            or (market == "total" and side in ("over", "under") and valid_line and line > 0)
        )
        if not prior or not valid_pick or not valid_line:
            status = "unverified"
        elif g.get("result", {}).get("status") == "final" and not g.get("contextConflict"):
            result = g["result"]
            home, away = result.get("home"), result.get("away")
            if result.get("source") and all(type(v) in (int, float) and isfinite(v) for v in (home, away)):
                if market == "total":
                    diff = (home + away - line) * (1 if side == "over" else -1)
                else:
                    diff = (home - away if side == "home" else away - home) + line
                status = "win" if diff > 0 else "loss" if diff < 0 else "push"
        counts[obs["source"]][obs["market"]][status] += 1
        out.append(dict(obs,status=status))
    summary={}
    for source, markets in counts.items():
        summary[source]={}
        for market,c in markets.items():
            n=c["win"]+c["loss"]
            summary[source][market]=dict(c,decided=n,accuracy=round(100*c["win"]/n,1) if n else None)
    return {"sources":registry.get("sources",[]),"observations":out,"summary":summary,"policy":registry.get("policy")}
