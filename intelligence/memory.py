"""Durable, deduplicated final-game memory from 2026-12-13 onwards.
Records are observations, not retrospective edits to frozen forecasts.
"""
from datetime import datetime, UTC, timedelta
from pathlib import Path
import json
import re
from .feed import read, store
from .context import get_bytes, CODES, team, canonical_team, box_url, parse_final

START = "2026-12-13"
MEMORY = Path("site/memory.json")
FIELDS = ("fgm","fga","threes","tpa","ftm","fta","orb","drb","tov")
NBA_FIELDS = dict(fgm="fieldGoalsMade",fga="fieldGoalsAttempted",
                  threes="threePointersMade",tpa="threePointersAttempted",
                  ftm="freeThrowsMade",fta="freeThrowsAttempted",
                  orb="reboundsOffensive",drb="reboundsDefensive",tov="turnoversTotal")


def instant(value):
    try:
        d=datetime.fromisoformat(value.replace("Z","+00:00"))
        return d if d.tzinfo else None
    except (AttributeError, ValueError, TypeError):
        return None


def valid_box(b, pts):
    if not isinstance(b,dict) or not all(type(b.get(k)) is int and b[k]>=0 for k in FIELDS):
        return False
    return (b["fga"]>0 and b["fgm"]<=b["fga"] and b["threes"]<=min(b["fgm"],b["tpa"])
            and b["tpa"]<=b["fga"] and b["fgm"]-b["threes"]<=b["fga"]-b["tpa"]
            and b["ftm"]<=b["fta"] and 2*b["fgm"]+b["threes"]+b["ftm"]==pts)


def nba_boxes(payload, card, result, now):
    final=parse_final(payload,card,now)
    if not final or any(final[k]!=result[k] for k in ("away","home")):
        raise ValueError("Final mismatch")
    boxes={}
    for side in ("away","home"):
        obj=payload["game"][side+"Team"]["statistics"]
        b={k:obj.get(v) for k,v in NBA_FIELDS.items()}
        if b["tov"] is None:
            b["tov"]=obj.get("turnovers")
        if not valid_box(b,final[side]):
            raise ValueError("Invalid team statistics")
        boxes[side]=b
    return dict(teams=boxes,players=final.get("players",{}),
                source="NBA.com · box score",url=box_url(card),observed=now.isoformat())


def ingest(memory, context, now):
    games=memory.setdefault("games",{})
    for gid, entry in context.get("games",{}).items():
        if entry.get("date","")<START:
            continue
        if entry.get("resultConflict"):
            if gid in games:games[gid]["conflict"]=True
            continue
        r=entry.get("result") or {}
        tip, observed=instant(entry.get("tip")),instant(r.get("verified_at"))
        if (r.get("status")!="final" or not tip or not observed or not tip<observed<=now
                or not all(type(r.get(side)) is int and r[side]>0 for side in ("away","home"))
                or r["away"]==r["home"] or not r.get("source")
                or not entry.get("home") or not entry.get("away") or entry["home"]==entry["away"]):
            continue
        record=games.get(gid)
        if record:
            if (record["tip"],record["home"],record["away"])!=(entry["tip"],entry["home"],entry["away"]):
                continue
            if any(record["result"][k]!=r[k] for k in ("home","away")):
                record["conflict"]=True
                continue
        else:
            record=dict(id=gid,date=entry["date"],tip=entry["tip"],home=entry["home"],away=entry["away"],result=r.copy())
            games[gid]=record
        history=entry.get("injury_history") or ([entry["injuries"]] if entry.get("injuries") else [])
        prior=record.get("injury_history", [])
        valid={v["report"]:v for v in prior+history if isinstance(v,dict) and instant(v.get("report")) and instant(v.get("observed")) and instant(v["report"])<=instant(v["observed"])<tip}
        if valid:
            record["injury_history"]=sorted(valid.values(),key=lambda v:instant(v["report"]))[-40:]
        d=entry.get("details") or {}
        periods=d.get("periods")
        dt=instant(d.get("observed"))
        if (not record.get("conflict") and isinstance(periods,list) and len(periods)>=4
                and dt and tip<dt<=now and all(type(p.get(k)) is int and p[k]>=0 for p in periods for k in ("home","away"))
                and [p.get("period") for p in periods]==list(range(1,len(periods)+1))
                and all(sum(p[k] for p in periods)==r[k] for k in ("home","away"))):
            record["details"]=d
    return memory


def from_season(record, season, now):
    event=season.get("calendar",{}).get(record["id"],{})
    if (event.get("status")!="final" or event.get("tip")!=record["tip"]
            or (event.get("home_name"),event.get("away_name"))!=(record["home"],record["away"])
            or (event.get("h"),event.get("a"))!=(record["result"]["home"],record["result"]["away"])):
        return None
    boxes=event.get("boxscores") or {}
    if not all(valid_box(boxes.get(s),record["result"][s]) for s in ("home","away")):
        return None
    return dict(teams={s:{k:boxes[s][k] for k in FIELDS} for s in ("away","home")},
                players=event.get("players",{}),source="Kaggle / Eoin A. Moore · CC0",
                source_version=season.get("source",{}).get("version"),observed=now.isoformat())



def label(value):
    return re.sub(r"[^a-z0-9]", "", str(value).lower())


def alternative_boxes(payload,record,now):
    """Accept explicit team stats only, with team identity and points reconciliation."""
    box=payload.get("box_score") or {}
    game=box.get("game") or {}
    # Endpoint identity is also matched to the previously verified slate.
    expected_event=record.get("details",{}).get("box_score","").split("event=")[-1]
    event=str(payload.get("event_id") or payload.get("event") or game.get("id") or "")
    if not expected_event.isdigit() or event!=expected_event:
        raise ValueError("Box event identity")
    if payload.get("league") not in (None,"nba") or payload.get("stale") is True:
        raise ValueError("Box unavailable")
    clubs=box.get("teams")
    if isinstance(clubs,dict):
        clubs=[dict(v,side=k) for k,v in clubs.items() if isinstance(v,dict)]
    if not isinstance(clubs,list):
        raise ValueError("Team stats missing")
    output={}
    for club in clubs:
        identity=club.get("team") or club
        if not isinstance(identity,dict):
            continue
        abbr=canonical_team(identity.get("abbr") or identity.get("abbreviation") or club.get("abbr"))
        sides=[side for side in ("away","home") if CODES.get(team(record[side]))==abbr]
        if len(sides)!=1:
            continue
        side=sides[0]
        stats=club.get("stats") or club.get("statistics")
        if isinstance(stats,list):
            stats={label(v.get("name") or v.get("label") or v.get("abbreviation")):
                   v.get("displayValue",v.get("value")) for v in stats if isinstance(v,dict)}
        elif isinstance(stats,dict):
            stats={label(k):v for k,v in stats.items()}
        else:
            continue
        def get(*keys):
            for key in keys:
                if key in stats:
                    return stats[key]
            return None
        def integer(*keys):
            v=get(*keys)
            return int(v) if re.fullmatch(r"\d+",str(v)) else None
        def pair(made,attempts,combined):
            a,b=integer(*made),integer(*attempts)
            if a is None or b is None:
                v=get(*combined)
                m=re.fullmatch(r"\s*(\d+)\s*[-/]\s*(\d+)\s*",str(v))
                if m: a,b=map(int,m.groups())
            return a,b
        fgm,fga=pair(("fgm","fieldgoalsmade"),("fga","fieldgoalsattempted"),("fg","fieldgoals","fieldgoalsmadefieldgoalsattempted"))
        threes,tpa=pair(("3pm","threepointersmade"),("3pa","threepointersattempted"),("3pt","threepointfieldgoals","threepointers","threepointfieldgoalsmadethreepointfieldgoalsattempted"))
        ftm,fta=pair(("ftm","freethrowsmade"),("fta","freethrowsattempted"),("ft","freethrows","freethrowsmadefreethrowsattempted"))
        b=dict(fgm=fgm,fga=fga,threes=threes,tpa=tpa,ftm=ftm,fta=fta,
               orb=integer("offensiverebounds","rebounds offensive".replace(" ",""),"oreb"),
               drb=integer("defensiverebounds","reboundsdefensive","dreb"),
               tov=integer("turnovers","totalturnovers","to","tov"))
        if valid_box(b,record["result"][side]):
            output[side]=b
    if set(output)!={"home","away"}:
        raise ValueError("Incomplete team stats")
    return dict(teams=output,source="Ball Exclusives · Data API",url=record["details"]["box_score"],observed=now.isoformat())


def refresh(now=None,get=get_bytes,path=MEMORY,context_path=Path("site/context.json"),season_path=Path(".intelligence/cache/season.json")):
    now=now or datetime.now(UTC)
    memory=read(path,{"schema":1,"start":START,"games":{}})
    # Explicit, source-linked recovery for the 17 Dec verified finals; only match
    # immutable pre-tip ledger identity. Conflicting automatic results remain quarantined.
    manual=read(Path("state/verified-finals-2026-12-17.json"),{})
    ledger=read(Path("state/ledger.json"),{})
    seed={}
    context=read(context_path,{})
    for gid,e in manual.get("games",{}).items():
        if any(all(v.get("prediction",{}).get(k)==e.get(k) for k in ("tip","home","away")) for v in ledger.get(gid,[])):
            c=context.get("games",{}).get(gid,{})
            seed[gid]=dict(e)
            if all(c.get(k)==e.get(k) for k in ("tip","home","away")):
                seed[gid]["injury_history"]=c.get("injury_history",[])
                if c.get("resultConflict"):seed[gid]["resultConflict"]=True
    memory=ingest(memory,{"games":seed},now)
    memory=ingest(memory,context,now)
    for gid,e in seed.items():
        r=memory.get("games",{}).get(gid)
        if r and not r.get("conflict"):
            r["observations"]=e.get("observations",[])
    season=read(season_path,{})
    queries=0
    for r in sorted(memory["games"].values(),key=lambda g:g["tip"],reverse=True):
        if r.get("conflict") or r.get("box"):
            continue
        b=from_season(r,season,now)
        if b:
            r["box"]=b
            continue
        # Retry recently finished games only; historical stats can arrive from season import.
        if queries>=12 or now-instant(r["tip"])>timedelta(days=3):
            continue
        queries+=1
        try:
            payload=json.loads(get(box_url(r),2_000_000))
            r["box"]=nba_boxes(payload,r,r["result"],now)
        except Exception:
            try:
                url=r.get("details",{}).get("box_score","")
                if not re.fullmatch(r"https://ballexclusives\.com/wp-json/btl-data/v1/game\?league=nba&event=\d{1,15}",url):
                    continue
                r["box"]=alternative_boxes(json.loads(get(url,2_000_000)),r,now)
            except Exception:
                pass
    memory["updated"]=now.isoformat()
    memory["coverage"]=dict(finals=sum(not r.get("conflict") for r in memory["games"].values()),
                            periods=sum(bool(r.get("details")) and not r.get("conflict") for r in memory["games"].values()),
                            boxes=sum(bool(r.get("box")) and not r.get("conflict") for r in memory["games"].values()),
                            conflicts=sum(bool(r.get("conflict")) for r in memory["games"].values()))
    store(path,memory)
    print("Memoria deportiva",memory["coverage"],"consultas box",queries)


if __name__=="__main__":
    refresh()
