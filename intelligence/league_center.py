"""League-wide descriptive statistics, independent of the prediction model."""
from collections import defaultdict
from datetime import datetime
from math import isfinite
from statistics import mean

BASE = ("pts","reb","ast","threes","minutes","stl","blk","tov","fgm","fga","tpa","ftm","fta")
COMBOS = {"pra":("pts","reb","ast"),"pr":("pts","reb"),"pa":("pts","ast"),"ra":("reb","ast"),"stocks":("stl","blk")}
RATES = {"fg_pct":("fgm","fga"),"three_pct":("threes","tpa"),"ft_pct":("ftm","fta")}

def valid(v):
    return type(v) in (int,float) and isfinite(v) and v >= 0

def summarize(rows):
    out = {}
    for k in BASE:
        values = [p[k] for p in rows if valid(p.get(k))]
        if values:
            out[k] = dict(mean=round(mean(values),2),n=len(values))
    for label, keys in COMBOS.items():
        values = [sum(p[k] for k in keys) for p in rows if all(valid(p.get(k)) for k in keys)]
        if values:
            out[label] = dict(mean=round(mean(values),2),n=len(values))
    for k,(made,attempted) in RATES.items():
        pairs = [(p[made],p[attempted]) for p in rows if valid(p.get(made)) and valid(p.get(attempted)) and p[made]<=p[attempted]]
        attempts = sum(b for _,b in pairs)
        if attempts:
            out[k] = dict(mean=round(100*sum(a for a,_ in pairs)/attempts,2),n=len(pairs),attempts=attempts)
    return out

def league_center(season, now, memory=None):
    memory = memory or {}
    by_player = defaultdict(list)
    teams = season["teams"]
    events = sorted(season["calendar"].items(),key=lambda x:x[1]["tip"])
    for gid,e in events:
        if e["status"]!="final" or datetime.fromisoformat(e["tip"])>=now or memory.get("games",{}).get(gid,{}).get("conflict"):
            continue
        for side in ("home","away"):
            club=e[side]
            roster=e.get("players",{}).get(side,{})
            if not isinstance(roster,dict):
                continue
            if not roster or not all(type(p.get("pts")) is int and p["pts"]>=0 for p in roster.values()) or sum(p["pts"] for p in roster.values())!=e[side[0]]:
                continue
            for pid,p in roster.items():
                if not p.get("name") or not valid(p.get("minutes")) or p["minutes"]<=0 or p.get("dnp"):
                    continue
                by_player[pid].append(dict(p,club=club,date=e["date"],opponent=teams[e["away" if side=="home" else "home"]]["name"],side=side))
    players=[]
    for pid,rows in by_player.items():
        latest=rows[-1]
        values=summarize(rows)
        windows={str(n):summarize(rows[-n:]) for n in (5,10)}
        series=[dict(date=p["date"],opponent=p["opponent"],side=p["side"],**{k:p[k] for k in BASE if valid(p.get(k))}) for p in rows[-10:]]
        players.append(dict(id=pid,name=latest["name"],team=teams[latest["club"]]["name"],n=len(rows),values=values,windows=windows,series=series))
    team_rows=[]
    for club,t in teams.items():
        s=t["season"]
        ratings=(t.get("ratings") or {}).get("season") or {}
        vals={k:v for k,v in ratings.items() if k in ("off","defense","net","pace","efg","ts","three","tov","orb") and type(v) in (int,float) and isfinite(v)}
        team_rows.append(dict(name=t["name"],n=s["n"],wins=s["wins"],pf=s["pf"],pa=s["pa"],diff=s["diff"],ratings=vals,
                              ratings_stale=bool(t.get("memory_stale_ratings"))))
    return dict(scope="Temporada regular 2026–27",through=season["through"],players=sorted(players,key=lambda p:p["name"]),teams=team_rows)
