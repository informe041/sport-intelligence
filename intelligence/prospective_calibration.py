"""Paired, prospective evaluation; never promote on a tiny sample."""
import math
from datetime import datetime
from statistics import mean

def instant(value):
    try:
        return datetime.fromisoformat(value.replace("Z","+00:00"))
    except (AttributeError,ValueError,TypeError):
        return None

def probability(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and 0<=v<=100

def compare_frozen(ledger,calendar):
    rows=[]
    for gid, entries in ledger.items():
        final=calendar.get(gid,{})
        if final.get("status")!="final" or final.get("h")==final.get("a"):
            continue
        eligible=[]
        for e in entries:
            p=e.get("prediction",{})
            tip,observed=instant(p.get("tip")),instant(e.get("observed"))
            if not tip or not observed or observed>=tip or tip!=instant(final.get("tip")):
                continue
            if (p.get("home"),p.get("away"))!=(final.get("home_name"),final.get("away_name")):
                continue
            raw=p.get("distribution",{}).get("home_win")
            joint=p.get("challengers",{}).get("joint")
            if probability(raw) and probability(joint):
                eligible.append((observed,raw/100,joint/100))
        if eligible:
            _,raw,joint=min(eligible,key=lambda x:x[0])
            rows.append((int(final["h"]>final["a"]),raw,joint))
    def score(i):
        if not rows:return None
        vals=[(r[0],min(1-1e-6,max(1e-6,r[i]))) for r in rows]
        return dict(brier=round(mean((p-y)**2 for y,p in vals),5),
            log_loss=round(-mean(math.log(p if y else 1-p) for y,p in vals),5))
    return dict(n=len(rows),selection="first paired pre-tip forecast",raw=score(1),joint=score(2),
        promotion="shadow_only",minimum_future_holdout=200)
