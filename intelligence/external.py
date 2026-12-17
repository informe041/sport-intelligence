"""Score dated external observations against verified finals, not against SI forecasts."""
from datetime import datetime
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
        if not prior or obs.get("side") not in ("home","away") or obs.get("market") not in ("winner","spread"):
            status = "unverified"
        elif g.get("result",{}).get("status")=="final" and not g.get("contextConflict"):
            result = g["result"]
            side = obs["side"]
            other = "away" if side=="home" else "home"
            line = 0 if obs["market"]=="winner" else obs.get("line")
            if all(type(v) in (int,float) for v in (result.get(side),result.get(other),line)) and result.get("source"):
                diff = result[side]-result[other]+line
                status = "win" if diff>0 else "loss" if diff<0 else "push"
        counts[obs["source"]][obs["market"]][status] += 1
        out.append(dict(obs,status=status))
    summary={}
    for source, markets in counts.items():
        summary[source]={}
        for market,c in markets.items():
            n=c["win"]+c["loss"]
            summary[source][market]=dict(c,decided=n,accuracy=round(100*c["win"]/n,1) if n else None)
    return {"sources":registry.get("sources",[]),"observations":out,"summary":summary,"policy":registry.get("policy")}
