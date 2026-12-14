"""Chronological player benchmarks and absence studies. Never replace the frozen model."""
from math import isfinite
from statistics import mean
from collections import defaultdict

FIELDS=("pts","reb","ast","threes","minutes","pra")
def valid(v):
    return type(v) in (int,float) and isfinite(v) and v>=0

def value(p,k):
    if k=="pra":
        return sum(p[x] for x in ("pts","reb","ast")) if all(valid(p.get(x)) for x in ("pts","reb","ast")) else None
    return p.get(k)

def evaluate_players(events):
    history=defaultdict(list)
    errors=defaultdict(list)
    for e in sorted(events,key=lambda x:x["tip"]):
        for side in ("home","away"):
            for pid,p in e.get("players",{}).get(side,{}).items():
                if not valid(p.get("minutes")) or p["minutes"]<=0:
                    continue
                previous=[roster for day,roster in history[e[side]] if day<e["date"]][-10:]
                prior=[roster[pid] for roster in previous if pid in roster and valid(roster[pid].get("minutes")) and roster[pid]["minutes"]>0]
                for field in FIELDS:
                    actual=value(p,field)
                    vals=[value(q,field) for q in prior if valid(value(q,field))]
                    if valid(actual) and len(vals)>=5:
                        baseline=mean(vals)
                        errors[field].append((abs(baseline-actual),min(vals)<=actual<=max(vals)))
            history[e[side]].append((e["date"],e.get("players",{}).get(side,{})))
    return {k:dict(n=len(v),mae=round(mean(x[0] for x in v),2),range_coverage=round(100*mean(x[1] for x in v),1)) for k,v in errors.items()}

def matched_absences(events,team,pid):
    """Compare recorded DNP vs appearances at similar pregame team form and venue.
    This is an observational association, never a causal or probability adjustment."""
    played,absent=[],[]
    recent=[]
    for e in sorted(events,key=lambda x:x["tip"]):
        if team not in (e["home"],e["away"]):
            continue
        side="home" if e["home"]==team else "away"
        p=e.get("players",{}).get(side,{}).get(pid)
        margin=(e["h"]-e["a"])*(1 if side=="home" else -1)
        before=[m for day,m in recent if day<e["date"]][-10:]
        if p and len(before)>=5:
            row=dict(date=e["date"],venue=side,form=mean(before),margin=margin)
            if valid(p.get("minutes")) and p["minutes"]>0:
                played.append(row)
            elif p.get("dnp"):
                absent.append(row)
        recent.append((e["date"],margin))
    differences=[]
    for a in absent:
        candidates=[p for p in played if p["date"]<a["date"] and p["venue"]==a["venue"] and abs(p["form"]-a["form"])<=5]
        if len(candidates)>=3:
            differences.append(a["margin"]-mean(p["margin"] for p in candidates[-5:]))
    return dict(n=len(differences),mean=round(mean(differences),1) if len(differences)>=5 else None,
                low=round(min(differences),1) if len(differences)>=5 else None,
                high=round(max(differences),1) if len(differences)>=5 else None,
                method="DNP frente a apariciones previas de localía y forma similares; asociación no causal")

def calibration_summary(rows):
    """First-published snapshots only; audit separately by probability band."""
    bands=[]
    for lower in (50,60,70,80,90):
        group=[r for r in rows if type(r.get("favorite_probability")) in (int,float) and lower<=r["favorite_probability"]<(101 if lower==90 else lower+10)]
        if not group:
            continue
        n=len(group); rate=mean(int(r["favorite_hit"]) for r in group)
        z=1.96; center=(rate+z*z/(2*n))/(1+z*z/n)
        half=z*(rate*(1-rate)/n+z*z/(4*n*n))**0.5/(1+z*z/n)
        bands.append(dict(low=lower,n=n,expected=round(mean(r["favorite_probability"] for r in group),1),actual=round(100*rate,1),interval=[round(100*max(0,center-half),1),round(100*min(1,center+half),1)]))
    return bands
