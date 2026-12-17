"""Strict verified-memory audit and prospective market blend (shadow only)."""
import json, math
from datetime import datetime, timezone, timedelta
from pathlib import Path
from statistics import mean
START="2026-12-13"
MIN_TRAIN=50
MIN_HOLDOUT=200
def ts(v):
    try:
        t=datetime.fromisoformat(v.replace("Z","+00:00"))
        return t if t.tzinfo is not None else None
    except (ValueError,TypeError,AttributeError): return None
def prob(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and 0<=v<=100
def number(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
def match(p,g):
    return ts(p.get("tip")) is not None and ts(p.get("tip"))==ts(g.get("tip")) and (p.get("home"),p.get("away"))==(g.get("home"),g.get("away"))
def eligible(entries,g,cut):
    tip=ts(g.get("tip"))
    if not tip: return []
    return sorted([e for e in entries if ts(e.get("observed")) and ts(e["observed"])<tip and ts(e["observed"])<=cut and match(e.get("prediction",{}),g) and prob(e["prediction"].get("distribution",{}).get("home_win"))],key=lambda e:ts(e["observed"]))
def market(e,cut=None):
    p=e["prediction"];q=p.get("market",{}).get("h2h",{})
    a,b,c=ts(q.get("published")),ts(q.get("observed")),ts(e.get("observed"))
    if not (a and b and c and a<=b<=c and c-a<=timedelta(hours=2) and prob(q.get("fair"))): return None
    if cut and (cut<c or cut-a>timedelta(hours=2)): return None
    return q["fair"]/100
def final(g,cut):
    r=g.get("result",{});tip=ts(g.get("tip"));v=ts(r.get("verified_at"))
    return not g.get("conflict") and r.get("status")=="final" and tip and v and tip<=v<=cut and all(isinstance(r.get(k),int) and not isinstance(r[k],bool) and r[k]>=0 for k in ("home","away")) and r["home"]!=r["away"]
def score(rows,key):
    vals=[(r["y"],r[key]) for r in rows if number(r.get(key))]
    if not vals:return {"n":0,"hits":0,"brier":None,"log_loss":None}
    return {"n":len(vals),"hits":sum(p!=.5 and (p>.5)==bool(y) for y,p in vals),"brier":round(mean((p-y)**2 for y,p in vals),6),"log_loss":round(-mean(math.log(max(1e-6,min(1-1e-6,p if y else 1-p))) for y,p in vals),6)}
def weight(rows):
    if len(rows)<MIN_TRAIN:return None
    # Constrained least squares on earlier verified outcomes, no subjective AI coefficients.
    den=sum((r["market"]-r["base"])**2 for r in rows)
    return max(0,min(1,sum((r["market"]-r["base"])*(r["y"]-r["base"]) for r in rows)/den)) if den>1e-12 else None
def evaluate(ledger,memory,data,frozen,now):
    records=[];paired=[]
    for gid,g in memory.get("games",{}).items():
        if g.get("date","")<START or not final(g,now):continue
        es=eligible(ledger.get(gid,[]),g,now)
        if not es:continue
        e=es[0];p=e["prediction"];r=g["result"];y=int(r["home"]>r["away"])
        row={"id":gid,"date":g["date"],"home":g["home"],"away":g["away"],"tip":g["tip"],"observed":e["observed"],"verified_at":r["verified_at"],"result_url":r.get("url"),"y":y,"base":p["distribution"]["home_win"]/100,"actual_margin":r["home"]-r["away"],"actual_total":r["home"]+r["away"]}
        if number(p.get("margin")):row["margin_error"]=round(row["actual_margin"]-p["margin"],3)
        if number(p.get("total")):row["total_error"]=round(row["actual_total"]-p["total"],3)
        row["winner_hit"]=row["base"]!=.5 and (row["base"]>.5)==bool(y)
        box=g.get("box",{});teams=box.get("teams",{})
        row["observed_box"]={s:{k:v for k,v in teams.get(s,{}).items() if k in ("fgm","fga","threes","tpa","ftm","fta","orb","tov")} for s in ("home","away")} if ts(box.get("observed")) and ts(box["observed"])<=now else {}
        records.append(row)
        q=next((v for v in es if market(v) is not None),None)
        if q:
            b=q["prediction"]["distribution"]["home_win"]/100;m=market(q)
            paired.append({"id":gid,"date":g["date"],"observed":q["observed"],"verified_at":r["verified_at"],"y":y,"base":b,"market":m,"gap_pp":round((b-m)*100,2),"opposite":(b-.5)*(m-.5)<0})
    # Freeze ONLY newly generated live candidates; never backfill hypothetical predictions for finals.
    current=[]
    for g in data.get("games",[]):
        gid=str(g.get("id"));tip=ts(g.get("tip"))
        if not tip or tip<=now or g.get("date","")<START or not prob(g.get("distribution",{}).get("home_win")):continue
        e={"observed":now.isoformat(),"prediction":g}
        q=g.get("market",{}).get("h2h",{});b=g["distribution"]["home_win"]/100;m=market(e,now)
        archived=q.get("fair") if prob(q.get("fair")) and ts(q.get("published")) and ts(q.get("observed")) and ts(q["published"])<=ts(q["observed"])<=now else None
        training=[r for r in paired if r["date"]<g["date"] and ts(r["verified_at"])<=now]
        w=weight(training)
        out={"id":gid,"home":g["home"],"away":g["away"],"tip":g["tip"],"base":b,"market_archived":archived/100 if archived is not None else None,"market_fresh":m is not None,"gap_pp":round(b*100-archived,2) if archived is not None else None,"training_n":len(training),"status":"market_stale_or_missing" if m is None else "insufficient_training" if w is None else "shadow_only"}
        if m is not None and w is not None:
            cand={"id":gid,"home":g["home"],"away":g["away"],"tip":g["tip"],"observed":now.isoformat(),"base":b,"market":m,"weight":w,"candidate":b+w*(m-b),"training_n":len(training)}
            frozen.setdefault(gid,cand)
            out["candidate"]=frozen[gid]["candidate"]
        current.append(out)
    prospective=[]
    for gid,c in frozen.items():
        g=memory.get("games",{}).get(gid,{})
        if final(g,now) and match(c,g) and ts(c.get("observed")) and ts(c["observed"])<ts(g["tip"]) and all(number(c.get(k)) and 0<=c[k]<=1 for k in ("base","market","candidate")):
            prospective.append({**c,"y":int(g["result"]["home"]>g["result"]["away"])})
    return {"schema":1,"updated":now.isoformat(),"start":START,"mode":"shadow_only","minimum_training":MIN_TRAIN,"minimum_future_holdout":MIN_HOLDOUT,"base":score(records,"base"),"paired":{"base":score(paired,"base"),"market":score(paired,"market"),"opposite":sum(r["opposite"] for r in paired)},"holdout":{"base":score(prospective,"base"),"market":score(prospective,"market"),"candidate":score(prospective,"candidate")},"history":sorted(records,key=lambda r:r["tip"]),"paired_history":paired,"current":current,"note":"Observed box scores describe outcomes, not causes. No automatic promotion or retroactive AI forecasts."}
def load(path,default):
    try:return json.loads(Path(path).read_text())
    except FileNotFoundError:return default
def main():
    ledger=load("state/ledger.json",{});memory=load("site/memory.json",{});data=load("site/data.json",{});frozen=load("state/learning-ledger.json",{})
    report=evaluate(ledger,memory,data,frozen,datetime.now(timezone.utc))
    for path,payload in [("site/learning.json",report),("state/learning-ledger.json",frozen)]:
        Path(path).write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n")
    print("Learning audit:",report["base"],report["paired"],report["holdout"])
if __name__=="__main__":main()
