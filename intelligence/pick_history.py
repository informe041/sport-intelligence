"""Preserve real pre-tip validated and provisional selections independently."""
from datetime import datetime, timedelta
from pathlib import Path
from math import isfinite
from zoneinfo import ZoneInfo
import json
import urllib.request
from .feed import read, store

START = "2026-12-17"
HISTORY = Path("site/pick-history.json")
KINDS = (("winner", ("home", "away")), ("total", ("over", "under")), ("spread", ("home", "away")))

def instant(v):
    try:
        x=datetime.fromisoformat(v)
        return x if x.tzinfo else None
    except (TypeError, ValueError):
        return None

def number(v):
    return type(v) in (int,float) and isfinite(v)

def is_final(g):
    r=g.get("result") or {}
    verified,tip=instant(r.get("verified_at")),instant(g.get("tip"))
    return bool(not any(g.get(k) for k in ("contextConflict","conflict","resultConflict")) and
        r.get("status")=="final" and r.get("source") and verified and tip and verified>=tip and
        all(type(r.get(k)) is int and r[k]>0 for k in ("home","away")) and r["home"]!=r["away"])

def settle(kind,q,r):
    h,a=r["home"],r["away"]
    if kind=="winner": diff=(h-a)*(1 if q["side"]=="home" else -1)
    elif kind=="total": diff=(h+a-q["line"])*(1 if q["side"]=="over" else -1)
    else: diff=(h-a)*(1 if q["side"]=="home" else -1)+q["line"]
    return "win" if diff>0 else "loss" if diff<0 else "push"

def capture(s,g,key,provisional):
    if not g or g.get("date","")<START or str(s.get("id"))!=str(key) or s.get("revision") not in (7,8,9,10):
        return None
    if any(s.get(k)!=g.get(k) for k in ("home","away")) or instant(s.get("tip"))!=instant(g.get("tip")):
        return None
    observed,tip,source=map(instant,(s.get("observed"),s.get("tip"),s.get("sourceUpdated")))
    if not observed or not tip or not source or not source<=observed<tip:
        return None
    choices={}
    for kind,allowed in KINDS:
        q=(s.get("selections") or {}).get(kind)
        if not isinstance(q,dict) or q.get("side") not in allowed: continue
        if kind!="winner":
            stamp=instant(q.get("published"))
            if not number(q.get("line")) or not stamp or not stamp<=observed or not q.get("book"): continue
        if not provisional and q.get("validated") is False: continue
        choices[kind]=dict(q)
    if not choices and not provisional: return None
    return {k:s[k] for k in ("id","tip","home","away","observed","revision","sourceUpdated")} | {
        "selections":choices,"captureBasis":s.get("captureBasis","worker_observed"),"coverage":s.get("coverage"),
        "webVerified":s.get("webVerified"),"fusion":s.get("fusion")}

def legacy_provisional(report,by_id):
    # Rev 9 explicitly nulls each provisional selection if response completed after tip.
    # Only recover a selection actually recorded in that report; do NOT recompute from model.
    if report.get("researchRevision")!=9: return {}
    result={}
    for row in report.get("consolidated",[]):
        key=str(row.get("id")); g=by_id.get(key)
        choices=row.get("provisionalSelections")
        if not g or not isinstance(choices,dict) or not any(choices.values()): continue
        if report.get("date")!=g.get("date") or key not in map(str, report.get("gameIds",[])): continue
        result[key]={"id":key,"tip":g["tip"],"home":g["home"],"away":g["away"],"observed":report.get("updated"),
                     "sourceUpdated":report.get("sourceUpdated"),"revision":9,"selections":choices,
                     "fusion":row.get("fusion"),"coverage":row.get("coverage"),
                     "webVerified":report.get("openai",{}).get("webVerified"),
                     "captureBasis":"legacy_report_run_start_with_worker_pre_tip_gate"}
    return result

def update_history(previous, report, games):
    by_id={str(g["id"]):g for g in games}
    snapshots=dict(previous.get("snapshots",{}))
    provisionals=dict(previous.get("provisionalSnapshots",{}))
    versions={str(k):list(v) for k,v in previous.get("preTipRevisions",{}).items()}
    if (report.get("researchRevision"),report.get("recommendationSchema")) in ((7,1),(8,2),(9,2),(10,2)) and report.get("openai",{}).get("status")=="ok":
        candidates=report.get("provisionalSnapshots") or legacy_provisional(report,by_id)
        for target,incoming,provisional in ((snapshots,report.get("pickSnapshots") or {},False),(provisionals,candidates,True)):
            for key,s in incoming.items():
                key=str(key)
                if key in target: continue
                snap=capture(s,by_id.get(key),key,provisional)
                if snap: target[key]=snap
        for key,entries in (report.get("preTipRevisions") or {}).items():
            key=str(key); saved=versions.setdefault(key,[])
            known={x["observed"] for x in saved}
            for s in entries:
                snap=capture(s,by_id.get(key),key,True)
                if snap and snap["observed"] not in known:
                    saved.append(snap);known.add(snap["observed"])
            saved.sort(key=lambda s:s["observed"])
    def rows_for(records,old,provisional):
        rows=[r for r in old if str(r.get("id")) not in by_id and r.get("status") in ("win","loss","push","missing")]
        for key,s in records.items():
            g=by_id.get(key)
            if not g or any(s.get(k)!=g.get(k) for k in ("home","away")) or instant(s.get("tip"))!=instant(g.get("tip")): continue
            final=is_final(g)
            choices=s["selections"]
            for kind,_ in KINDS:
                q=choices.get(kind)
                if not q and not provisional: continue
                status=settle(kind,q,g["result"]) if final and q else "missing" if not q else "pending"
                rows.append({"id":key,"date":g["date"],"kind":kind,"status":status,
                             **({"side":q["side"],"line":q.get("line")} if q else {})})
        return rows
    return {"schema":1,"snapshots":snapshots,"rows":rows_for(snapshots,previous.get("rows",[]),False),
        "provisionalSnapshots":provisionals,"provisionalRows":rows_for(provisionals,previous.get("provisionalRows",[]),True),"preTipRevisions":versions}

def main():
    data=read(Path("site/data.json"),{})
    games={str(g["id"]):g for g in data.get("games",[])}
    memory=read(Path("site/memory.json"),{})
    context=read(Path("site/context.json"),{})
    for key,g in memory.get("games",{}).items():
        # Use persistent verified finals, including games that aged out of the public slate.
        active=games.get(key,{})
        games[key]={**active,**g,"id":key}
        if context.get("games",{}).get(key,{}).get("resultConflict"): games[key]["conflict"]=True
    previous=read(HISTORY,{})
    report=read(Path("site/ai-report.json"),{})
    reports=[read(Path("state/report-recovery-2026-12-17.json"),{}),report]
    if "--recover" in __import__("sys").argv:
        today=datetime.now(ZoneInfo("America/New_York")).date()
        for shift in (2,1,0):
            date=(today-timedelta(days=shift)).isoformat()
            if date<START or date==report.get("date"): continue
            try:
                from .private_store import transfer, identity
                import os
                if not os.getenv("ACTIONS_ID_TOKEN_REQUEST_URL"): continue
                payload=json.loads(transfer("/report?date="+date,identity()))
                if payload.get("date")==date: reports.append(payload)
            except (OSError,ValueError) as exc:
                print("Informe de lectura no disponible:",date,type(exc).__name__)
    result=previous
    for report in sorted(reports,key=lambda x:x.get("date") or ""):
        result=update_history(result,report,list(games.values()))
    store(HISTORY,result)
    print("IA validada:",len(result["snapshots"]),"IA provisional:",len(result["provisionalSnapshots"]),"selecciones:",len(result["rows"]),len(result["provisionalRows"]))

if __name__=="__main__": main()
