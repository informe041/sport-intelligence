"""Reconcile verified memory finals with the statistical snapshot without double counting."""
from copy import deepcopy
from datetime import date, datetime
from .history import profile, walk
from .season import metrics
from .memory import valid_box, instant


def augment(season, model, memory, now):
    season, model = deepcopy(season), deepcopy(model)
    calendar = season["calendar"]
    added, affected = [], set()
    for gid, r in sorted(memory.get("games", {}).items(), key=lambda x:x[1].get("tip","")):
        e = calendar.get(gid)
        if not e or e["status"]=="final" or r.get("conflict"):
            continue
        result=r.get("result",{})
        tip, seen=instant(r.get("tip")),instant(result.get("verified_at"))
        if (not tip or not seen or not tip<seen<=now or instant(e["tip"])!=tip
                or (e["home_name"],e["away_name"])!=(r.get("home"),r.get("away"))
                or result.get("status")!="final" or not result.get("source")
                or not all(type(result.get(k)) is int and result[k]>0 for k in ("home","away"))
                or result["home"]==result["away"]):
            continue
        e.update(status="final",h=result["home"],a=result["away"],memory_observed=result["verified_at"],memory_source=result["source"])
        boxes=r.get("box",{}).get("teams",{})
        box_seen=instant(r.get("box",{}).get("observed"))
        if box_seen and tip<box_seen<=now and all(valid_box(boxes.get(s),result[s]) for s in ("home","away")):
            e["boxscores"]={}
            for s in ("home","away"):
                b=dict(boxes[s],pts=result[s],minutes=0)
                b["poss"]=b["fga"]+.44*b["fta"]-b["orb"]+b["tov"]
                e["boxscores"][s]=b
        added.append(gid)
        affected.update((e["home"],e["away"]))
    if not added:
        return season,model
    finals=sorted([dict(id=gid,date=date.fromisoformat(e["date"]),home=e["home"],away=e["away"],
                        h=e["h"],a=e["a"],neutral=False)
                   for gid,e in calendar.items() if e["status"]=="final"],key=lambda g:(g["date"],calendar[g["id"]]["tip"]))
    _, history=walk(finals)
    elo={k:1500.0 for k in season["teams"]}
    for g in finals:
        h,a=g["home"],g["away"]
        delta=20*(int(g["h"]>g["a"])-1/(1+10**((elo[a]-elo[h])/400)))
        elo[h]+=delta
        elo[a]-=delta
    model["elo"]=elo
    for tid,info in season["teams"].items():
        info.update(profile(history[tid],history))
        if tid not in affected:
            continue
        pairs=[]
        for g in finals:
            if tid not in (g["home"],g["away"]):
                continue
            e=calendar[g["id"]]
            side="home" if tid==g["home"] else "away"
            other="away" if side=="home" else "home"
            b=e.get("boxscores",{})
            pair=(b.get(side),b.get(other))
            pairs.append(pair if all(x and x.get("poss",0)>0 for x in pair) else None)
        for n in (5,10,20):
            group=pairs[-n:]
            if len(group)==n and all(group):
                info["ratings"][str(n)]=metrics(group)
            else:
                # Do not represent the older efficiency window as refreshed.
                info.setdefault("memory_stale_ratings",[]).append(str(n))
    season["by_win_ratio"]=sorted(season["teams"],key=lambda k:(-season["teams"][k]["season"]["wins"]/season["teams"][k]["season"]["n"],k))
    season["memory_added"]=added
    season["finals"]=len(finals)
    return season,model
