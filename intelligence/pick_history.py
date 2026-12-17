"""Keep first actually generated pre-tip AI selections, never reconstruct old picks."""
from datetime import datetime
from pathlib import Path
from math import isfinite
from .feed import read, store

START = "2026-12-17"
HISTORY = Path("site/pick-history.json")

def instant(v):
    try:
        x=datetime.fromisoformat(v)
        return x if x.tzinfo else None
    except (TypeError, ValueError):
        return None

def number(v):
    return type(v) in (int,float) and isfinite(v)

def update_history(previous, report, games):
    snapshots=dict(previous.get("snapshots",{}))
    by_id={str(g["id"]):g for g in games}
    if (report.get("researchRevision"),report.get("recommendationSchema")) in ((7,1),(8,2),(9,2)) and report.get("openai",{}).get("status")=="ok":
        for key,s in (report.get("pickSnapshots") or {}).items():
            g=by_id.get(str(key))
            if not g or g.get("date","")<START or str(s.get("id"))!=str(key) or s.get("revision") not in (7,8,9):
                continue
            if any(s.get(k)!=g.get(k) for k in ("tip","home","away")):
                continue
            observed,tip,source=map(instant,(s.get("observed"),s.get("tip"),s.get("sourceUpdated")))
            if not observed or not tip or not source or not source<=observed<tip:
                continue
            choices={}
            for kind,allowed in (("winner",("home","away")),("total",("over","under")),("spread",("home","away"))):
                q=s.get("selections",{}).get(kind)
                if not isinstance(q,dict) or q.get("side") not in allowed:
                    continue
                if kind!="winner":
                    stamp=instant(q.get("published"))
                    if not number(q.get("line")) or not stamp or not stamp<=observed or not q.get("book"):
                        continue
                choices[kind]=q
            if choices and str(key) not in snapshots:
                snapshots[str(key)]={k:s[k] for k in ("id","tip","home","away","observed","revision","sourceUpdated")}|{"selections":choices}|({"fusion":s["fusion"]} if s.get("revision") in (8,9) and isinstance(s.get("fusion"),dict) else {})
    # Preserve settled results after the game leaves the 30-day published slate.
    rows=[r for r in previous.get("rows",[]) if str(r.get("id")) not in by_id and r.get("status") in ("win","loss","push")]
    for key,s in snapshots.items():
        g=by_id.get(str(key))
        if not g or any(s.get(k)!=g.get(k) for k in ("tip","home","away")):
            continue
        r=g.get("result") or {}
        verified,tip=instant(r.get("verified_at")),instant(g.get("tip"))
        final=not g.get("contextConflict") and not g.get("conflict") and r.get("status")=="final" and r.get("source") and verified and tip and verified>=tip and all(type(r.get(k)) is int and r[k]>0 for k in ("home","away")) and r["home"]!=r["away"]
        for kind,q in s["selections"].items():
            status="pending"
            if final:
                h,a=r["home"],r["away"]
                if kind=="winner": diff=(h-a)*(1 if q["side"]=="home" else -1)
                elif kind=="total": diff=(h+a-q["line"])*(1 if q["side"]=="over" else -1)
                else: diff=(h-a)*(1 if q["side"]=="home" else -1)+q["line"]
                status="win" if diff>0 else "loss" if diff<0 else "push"
            rows.append({"id":key,"date":g["date"],"kind":kind,"status":status})
    return {"schema":1,"snapshots":snapshots,"rows":rows}

def main():
    data=read(Path("site/data.json"),{})
    report=read(Path("site/ai-report.json"),{})
    previous=read(HISTORY,{})
    result=update_history(previous,report,data.get("games",[]))
    store(HISTORY,result)
    print("AI first pregame snapshots:",len(result["snapshots"]),"selections:",len(result["rows"]))

if __name__=="__main__":
    main()
