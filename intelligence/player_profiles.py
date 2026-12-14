"""Descriptive player baselines, separate from the team forecast."""
from math import isfinite
from statistics import mean
from .advanced import matched_absences

FIELDS = ("pts", "reb", "ast", "threes", "minutes", "fgm", "fga", "tpa", "ftm", "fta", "stl", "blk", "tov")

def finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and isfinite(v) and v >= 0

def profiles(events, team):
    """Only use prior observed appearances; do not impute absent rows or minutes."""
    recent = events[-10:]
    if not recent:
        return []
    latest = recent[-1]
    side = "home" if latest["home"] == team else "away"
    roster = latest["players"][side]
    starters = [pid for pid,p in roster.items() if p.get("position")]
    reserves = sorted((pid for pid,p in roster.items() if not p.get("position") and finite(p.get("minutes")) and p["minutes"]>0), key=lambda pid:-roster[pid]["minutes"])[:3]
    out = []
    for pid in starters + reserves:
        samples, played, dnp, series = [], [], [], []
        for e in events:
            s = "home" if e["home"] == team else "away"
            p = e["players"][s].get(pid)
            if not p:
                continue
            margin=(e["h"]-e["a"])*(1 if s=="home" else -1)
            if finite(p.get("minutes")) and p["minutes"]>0:
                played.append(margin)
                if e in recent:
                    samples.append(p)
                    series.append(dict(date=e['date'], **{k:round(p[k],1) for k in ('pts','reb','ast','threes','minutes') if finite(p.get(k))}))
            elif p.get("dnp"):
                dnp.append(margin)
        values={}
        for k in FIELDS:
            vals=[p[k] for p in samples if finite(p.get(k))]
            if len(vals)>=5:
                values[k]=dict(mean=round(mean(vals),1),n=len(vals),low=min(vals),high=max(vals))
        pra=[p["pts"]+p["reb"]+p["ast"] for p in samples if all(finite(p.get(k)) for k in ("pts","reb","ast"))]
        if len(pra)>=5:
            values["pra"]=dict(mean=round(mean(pra),1),n=len(pra),low=min(pra),high=max(pra))
        for rate,made,attempt in (("fg_pct","fgm","fga"),("three_pct","threes","tpa"),("ft_pct","ftm","fta")):
            pairs=[(p[made],p[attempt]) for p in samples if finite(p.get(made)) and finite(p.get(attempt)) and 0<=p[made]<=p[attempt]]
            if len(pairs)>=5 and sum(b for _,b in pairs)>0:
                values[rate]=dict(mean=round(100*sum(a for a,_ in pairs)/sum(b for _,b in pairs),1),n=len(pairs))
        study=matched_absences(events,team,pid) if all("tip" in e for e in events) else None
        out.append(dict(study=study,name=roster[pid]["name"],nba_id=pid,role="starter" if pid in starters else "reserve",
                        last_roster=latest["date"],n=len(samples),values=values,series=series,
                        split={k:dict(n=len(v),margin=round(mean(v),1) if v else None) for k,v in (("played",played),("dnp",dnp))}))
    return out
