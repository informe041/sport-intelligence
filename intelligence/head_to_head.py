"""Descriptive head-to-head results; independent of the forecasting model."""
import csv
from collections import defaultdict
from datetime import datetime
from .season import ET


def standout(roster, score):
    """PRA leader from a reconciled full team box score, not an official MVP."""
    if not isinstance(roster, dict) or not roster:
        return None
    rows = list(roster.items())
    if not all(type(p.get("pts")) is int and p["pts"] >= 0 for _, p in rows):
        return None
    if sum(p["pts"] for _, p in rows) != score:
        return None
    played = [(pid, p) for pid, p in rows if not p.get("dnp") and
              (p.get("minutes") or any(p.get(k, 0) for k in ("pts", "reb", "ast")))]
    if not played or not all(p.get("name") and all(type(p.get(k)) is int and p[k] >= 0
                         for k in ("pts", "reb", "ast")) for _, p in played):
        return None
    pid, p = sorted(played, key=lambda x: (-sum(x[1][k] for k in ("pts","reb","ast")),
                     -x[1]["pts"], -x[1]["ast"], -x[1]["reb"], x[0]))[0]
    return dict(name=p["name"], nba_id=pid, pts=p["pts"], reb=p["reb"], ast=p["ast"])


def historical(folder):
    """Read only the two earlier regular seasons from the existing versioned CSVs."""
    games = {}
    with (folder / "Games.csv").open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            gid = r["gameId"]
            if len(gid) != 8 or gid[:3] not in ("224","225") or r["gameType"] != "Regular Season":
                continue
            h, a = int(r["homeScore"]), int(r["awayScore"])
            home, away = r["hometeamId"], r["awayteamId"]
            if gid in games or h <= 0 or a <= 0 or h == a or home == away:
                raise ValueError("Invalid historical final")
            tip = datetime.fromisoformat(r["gameDateTimeEst"]).replace(tzinfo=ET)
            games[gid] = dict(home=home, away=away, h=h, a=a, tip=tip.isoformat(),
                              date=str(tip.date()), players={"home": {}, "away": {}})
    with (folder / "PlayerStatistics.csv").open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            e = games.get(r["gameId"])
            if not e:
                continue
            side = "home" if r["playerteamId"] == e["home"] else "away"
            if r["playerteamId"] != e[side] or r["personId"] in e["players"][side]:
                raise ValueError("Invalid historical player identity")
            e["players"][side][r["personId"]] = dict(
                name=(r["firstName"]+" "+r["lastName"]).strip(),
                minutes=float(r["numMinutes"]) if r["numMinutes"] else None,
                dnp=r["comment"].startswith("DNP"),
                pts=int(r["points"]), reb=int(r["reboundsTotal"]), ast=int(r["assists"]))
    for e in games.values():
        roster = e.pop("players")
        e["leaders"] = {s: standout(roster[s], e[s[0]]) for s in ("home","away")}
    return games


def attach(data, season, memory, now):
    """History is descriptive, limited to finals strictly before each game's start."""
    events = dict(season.get("h2h_history") or {})
    events.update({gid:e for gid,e in season["calendar"].items() if e["status"]=="final"})
    names = {tid: row["name"] for tid,row in season["teams"].items()}
    by_pair = defaultdict(list)
    for gid, e in events.items():
        if memory.get("games",{}).get(gid,{}).get("conflict"):
            continue
        if not all(e.get(s) in names for s in ("home","away")):
            continue
        tip = datetime.fromisoformat(e["tip"])
        if tip >= now or not all(type(e.get(k)) is int and e[k]>0 for k in ("h","a")) or e["h"]==e["a"]:
            continue
        leaders = e.get("leaders")
        if leaders is None:
            leaders = {s:standout(e.get("players",{}).get(s), e[s[0]]) for s in ("home","away")}
        seen = e.get("memory_observed")
        row = dict(id=gid, date=e["date"], tip=e["tip"], home=names[e["home"]],
                   away=names[e["away"]], home_score=e["h"], away_score=e["a"],
                   leaders=leaders, source=e.get("memory_source","Kaggle / Eoin A. Moore · CC0"))
        if seen:
            row["verified_at"] = seen
        by_pair[frozenset((row["home"],row["away"]))].append(row)
    for card in data["games"]:
        cutoff = min(now, datetime.fromisoformat(card["tip"]))
        pair = frozenset((card["home"],card["away"]))
        eligible = [r for r in by_pair[pair] if r["id"]!=card["id"] and
                    datetime.fromisoformat(r["tip"])<cutoff and
                    (not r.get("verified_at") or datetime.fromisoformat(r["verified_at"])<cutoff)]
        card["head_to_head"] = sorted(eligible,key=lambda r:r["tip"],reverse=True)[:5]
    data["head_to_head_scope"] = "Temporada regular 2024–25 a 2026–27" if season.get("h2h_history") else "Temporada regular 2026–27"
    return data
