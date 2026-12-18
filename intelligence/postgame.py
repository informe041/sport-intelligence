"""Postgame evaluation of immutable pre-tip predictions. Explanatory signals are not causes."""
from datetime import datetime, UTC
from pathlib import Path
from statistics import mean
from .feed import read, store
from .pick_history import instant, number, is_final

START="2026-12-13"
SIDES=("home","away")
def rounded(x): return round(x,2)
def avg(xs): return rounded(mean(xs)) if xs else None

def valid_forecasts(entries,g):
    tip=instant(g.get("tip"))
    out=[]
    if not tip:return out
    for e in entries:
        p=e.get("prediction",{}); obs=instant(e.get("observed")); pub=instant(p.get("published"))
        if not obs or not pub or not pub<=obs<tip or instant(p.get("tip"))!=tip: continue
        if any(p.get(s)!=g.get(s) for s in SIDES):continue
        if not all(number(p.get(k)) for k in ("home_points","away_points","total","margin")):continue
        out.append((obs,p))
    return sorted(out,key=lambda x:x[0])

def actual_stats(g):
    box=g.get("box") or {}; teams=box.get("teams") or {}; output={}
    verified=instant(g["result"].get("verified_at"))
    observed=instant(box.get("observed"))
    from .memory import valid_box
    if observed and verified and instant(g["tip"])<observed and box.get("source") and all(valid_box(teams.get(s),g["result"][s]) for s in SIDES):
        for s in SIDES:
            b=teams[s]; output[s]={"three_pct":rounded(100*b["threes"]/b["tpa"]) if b["tpa"] else None,"threes":b["threes"],"rebounds":b["orb"]+b["drb"],"turnovers":b["tov"],
                "efg_pct":rounded(100*(b["fgm"]+0.5*b["threes"])/b["fga"]), "fta":b["fta"],
                "possessions_estimate":rounded(b["fga"]+.44*b["fta"]-b["orb"]+b["tov"])}
    return output

def injury_flags(g,cutoff):
    h=[]
    for r in g.get("injury_history",[]):
        rep,obs=instant(r.get("report")),instant(r.get("observed"))
        if rep and obs and rep<=obs<=cutoff:h.append((obs,r))
    if not h:return {"known":False,"out":[],"questionable":[],"statuses":[]}
    _,r=max(h,key=lambda x:x[0]); clubs=r.get("clubs",{})
    known=all(clubs.get(s,{}).get("status") in ("listed","nothing_reported") for s in SIDES)
    out=[];questionable=[];statuses=[]
    for s in SIDES:
        for p in clubs.get(s,{}).get("players",[]):
            state=str(p.get("status","")).lower()
            q={"side":s,"name":p.get("name"),"status":p.get("status")}
            statuses.append(q)
            if state=="out":out.append(q)
            elif state in ("questionable","doubtful"):questionable.append(q)
    return {"known":known,"report":r.get("report"),"out":out,"questionable":questionable,"statuses":statuses,"url":r.get("url")}

def market_prob(p,obs):
    market=p.get("market",{}).get("h2h",{}); pub=instant(market.get("published")); seen=instant(market.get("observed"))
    v=market.get("fair")
    if pub and seen and pub<=seen<=obs and (obs-pub).total_seconds()<=7200 and number(v) and 0<=v<=100 and market.get("books",0)>=3:
        return v
    return None

def score_probabilities(samples):
    """Score the positive event. Equal probabilities count for Brier only."""
    decisions = [(p > 50) == y for p, y in samples if p != 50]
    return {"n": len(samples), "decided": len(decisions), "hits": sum(decisions),
            "brier": round(mean((p/100-y)**2 for p, y in samples), 6) if samples else None}


def fusion_audit(memory, picks):
    """Compare the same validated snapshot and line before and after the AI adjustment."""
    from .pick_history import capture
    output = {}
    for kind in ("winner", "total", "spread"):
        samples = {field: [] for field in ("model", "market", "baseline", "score")}
        pushes = changes = 0
        for key, raw in picks.get("snapshots", {}).items():
            g = memory.get("games", {}).get(key)
            if not g or not is_final(g) or not isinstance(raw, dict):
                continue
            s = capture(raw, g, key, False)
            if not s or not isinstance(s["fusion"], dict):
                continue
            f = s["fusion"].get(kind)
            q = s["selections"].get(kind)
            if not q or not isinstance(f, dict) or f.get("validated") is not True or f.get("side") != q["side"]:
                continue
            if not all(number(f.get(k)) and 0 <= f[k] <= 100 for k in samples):
                continue
            r = g["result"]
            diff = r["home"] - r["away"]
            if kind != "winner":
                if not number(f.get("line")):
                    continue
                sign = -1 if kind == "spread" and q["side"] == "away" else 1
                if q["line"] != sign*f["line"]:
                    continue
                diff = r["home"] + r["away"] - f["line"] if kind == "total" else diff + f["line"]
            if diff == 0:
                pushes += 1
                continue
            changes += f["baseline"] != f["score"]
            for k in samples:
                samples[k].append((f[k], diff > 0))
        output[kind] = {k: score_probabilities(v) for k, v in samples.items()}
        output[kind].update(pushes=pushes, adjusted=changes)
    return output


def evaluate(memory,ledger,picks,news=None,previous=None):
    rows=[]
    prospective=[]
    old={str(r["id"]):r for r in (previous or {}).get("games",[])}
    for key,g in memory.get("games",{}).items():
        if g.get("date","")<START or not is_final(g):continue
        choices=valid_forecasts(ledger.get(key,[]),g)
        if not choices:continue
        observed,p=choices[-1]; r=g["result"]; real_margin=r["home"]-r["away"]; real_total=r["home"]+r["away"]
        home_win=p.get("distribution",{}).get("home_win")
        if not number(home_win) or not 0<=home_win<=100:home_win=None
        for _, candidate in choices:
            d = candidate.get("distribution", {})
            values = (d.get("home_win"), (d.get("empirical_shadow") or {}).get("home_win"),
                      (candidate.get("challengers") or {}).get("joint"))
            if all(number(v) and 0 <= v <= 100 for v in values):
                prospective.append((values, real_margin > 0))
                break
        market=market_prob(p,observed)
        rest={s:p.get(s+"_form",{}).get("rest") for s in SIDES}
        injury=injury_flags(g,observed)
        late=injury_flags(g,instant(g["tip"]))
        old_states={(x["side"],x["name"]):x["status"] for x in injury["statuses"]}
        later_changes=[x for x in late["statuses"] if (x["side"],x["name"]) in old_states and old_states[(x["side"],x["name"] )]!=x["status"] or (x["side"],x["name"]) not in old_states and str(x["status"]).lower() in ("out","questionable","doubtful")]
        segments=[]
        if home_win is not None and market is not None and (home_win-50)*(market-50)<0:segments.append("model_market_disagreement")
        if any(number(x) and x==0 for x in rest.values()) or any(p.get(s+"_form",{}).get("back_to_back") is True for s in SIDES):segments.append("back_to_back")
        if injury["out"]:segments.append("reported_out")
        if injury["questionable"]:segments.append("availability_uncertain")
        if not injury["known"]:segments.append("injury_report_incomplete")
        if later_changes:segments.append("late_availability_change")
        stats=actual_stats(g)
        players={}
        if stats:
            for side in SIDES:
                ps=(g.get("box",{}).get("players",{}).get(side) or {})
                if isinstance(ps,dict):
                    active=[v for v in ps.values() if isinstance(v,dict) and v.get("dnp") is False and number(v.get("minutes")) and v["minutes"]>0 and number(v.get("pts"))]
                    players[side]=[{k:v.get(k) for k in ("name","pts","ast","reb","tov","minutes")} for v in sorted(active,key=lambda v:v["pts"],reverse=True)[:3]]
        news_refs={x["url"]:x for x in old.get(key,{}).get("newsReferences",[]) if x.get("url")}
        for x in (news or {}).get("postgame_references",[]):
            seen=instant(x.get("seen")); seen_at=instant(x.get("observed"))
            if x.get("postgame_reference") and seen and seen_at and instant(g["tip"])<seen<=seen_at and any(str(m.get("id"))==str(key) for m in x.get("matches",[])) and str(x.get("url","")).startswith("https://"):
                news_refs[x["url"]]={k:x.get(k) for k in ("url","provider","seen","observed")}
        deltas={s:{k:rounded(v-p[s+"_tactical"][k]) for k,v in stats.get(s,{}).items() if k in ("three_pct","turnovers") and number(v) and number(p.get(s+"_tactical",{}).get(k))} for s in SIDES}
        picks_by_type={name:[dict(x) for x in picks.get(field,[]) if str(x.get("id"))==str(key)] for name,field in (("validated","rows"),("provisional","provisionalRows"))}
        diff=real_margin-p["margin"];total_diff=real_total-p["total"]
        rows.append({"id":key,"date":g["date"],"tip":g["tip"],"observed":observed.isoformat(),"verified_at":r["verified_at"],
            "teams":{s:g[s] for s in SIDES},"actual":{s:r[s] for s in SIDES},"projected":{s:p[s+"_points"] for s in SIDES},"total_error":rounded(total_diff),"margin_error_home":rounded(diff),
            "team_errors":{s:rounded(r[s]-p[s+"_points"]) for s in SIDES},"base_home":home_win,"market_home":market,"winner_home":real_margin>0,
            "model_hit":(home_win>50)==(real_margin>0) if home_win not in (None,50) else None,
            "market_hit":(market>50)==(real_margin>0) if market not in (None,50) else None,
            "rest":rest,"injuries":injury,"lateAvailability":later_changes,"segments":segments,"box":stats,"box_source":g.get("box",{}).get("source") if stats else None,
            "tactical_deltas":deltas,"observations":g.get("observations",[]),"players":players,"periods":g.get("details",{}).get("periods",[]),"newsReferences":list(news_refs.values())[:10],"picks":picks_by_type,"source":r.get("source"),"url":r.get("url")})
    rows.sort(key=lambda r:(r["observed"],r["id"]))
    # Candidate only: use verified prior results known BEFORE the forecast, shrink mean signed residuals.
    # No postgame evidence is ever used in a historical prediction, and no production weights change.
    for r in rows:
        t=instant(r["observed"]);prior=[p for p in rows if instant(p["verified_at"])<t and instant(p["observed"])<t][-60:]
        n=len(prior)
        if n>=20:
            factor=n/(n+40)
            corr_total=mean(x["total_error"] for x in prior)*factor
            corr_margin=mean(x["margin_error_home"] for x in prior)*factor
            r["shadow"]={"n":n,"total_adjustment":rounded(corr_total),"margin_adjustment":rounded(corr_margin),
                         "total_error":rounded(r["total_error"]-corr_total),"margin_error_home":rounded(r["margin_error_home"]-corr_margin)}
    def aggregate(rs):
        def accuracy(k):
            sample=[r[k] for r in rs if r[k] is not None]
            return {"n":len(sample),"hits":sum(sample),"pct":rounded(100*mean(sample)) if sample else None}
        paired=[r for r in rs if r["market_home"] is not None and r["base_home"] is not None]
        return {"n":len(rs),"base":accuracy("model_hit"),"market":accuracy("market_hit"),
            "total_mae":avg([abs(r["total_error"]) for r in rs]),"margin_mae":avg([abs(r["margin_error_home"]) for r in rs]),
            "paired_n":len(paired),
            "paired":{k:score_probabilities([(r[k],r["winner_home"]) for r in paired]) for k in ("base_home","market_home")},
            "base_brier":avg([(r["base_home"]/100-r["winner_home"])**2 for r in paired]),
            "market_brier":avg([(r["market_home"]/100-r["winner_home"])**2 for r in paired])}
    groups={k:aggregate([r for r in rows if k in r["segments"]]) for k in sorted({s for r in rows for s in r["segments"]})}
    shadow=[r for r in rows if "shadow" in r]
    result={"schema":1,"start":START,"games":sorted(rows,key=lambda r:(r["date"],r["tip"]),reverse=True),"summary":aggregate(rows),"segments":groups,
        "shadow":{"n":len(shadow),"base_total_mae":avg([abs(r["total_error"]) for r in shadow]),"candidate_total_mae":avg([abs(r["shadow"]["total_error"]) for r in shadow]),
            "base_margin_mae":avg([abs(r["margin_error_home"]) for r in shadow]),"candidate_margin_mae":avg([abs(r["shadow"]["margin_error_home"]) for r in shadow]),"status":"shadow_only","minimum_holdout":200},
        "notes":"Última proyección válida anterior al inicio. Contexto descriptivo, no atribución causal. Sin cambio automático del modelo."}
    from .precision_replay import replay
    result["market_replay"] = replay(memory, ledger)
    result["prospective_winner"] = {
        name: score_probabilities([(values[i], y) for values,y in prospective])
        for i,name in enumerate(("incumbent", "empirical", "joint"))
    }
    result["validated_fusion"] = fusion_audit(memory, picks)
    return result

def main():
    result=evaluate(read(Path("site/memory.json"),{}),read(Path("state/ledger.json"),{}),read(Path("site/pick-history.json"),{}),read(Path("site/news.json"),{}),read(Path("site/postgame.json"),{}))
    result["updated"]=datetime.now(UTC).isoformat()
    store(Path("site/postgame.json"),result)
    print("Auditoría pospartido:",result["summary"],"candidato:",result["shadow"])
if __name__=="__main__":main()
