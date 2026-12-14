"""Supplementary official NBA observations, separate from frozen forecasts.
No keys, no odds collection, no numeric injury adjustments. Fail closed on missing data.
"""
import re
import json
import csv
import io
import subprocess
import tempfile
import unicodedata
from datetime import datetime, timedelta, UTC
from pathlib import Path
from urllib.request import Request, urlopen
from .feed import ET, read, store

PUBLIC = Path("site/context.json")
INDEX = "https://www.nba.com/players/injury-report"
PDF_ROOT = "https://ak-static.cms.nba.com/referee/injury/"
BOX_ROOT = "https://cdn.nba.com/static/json/liveData/boxscore/boxscore_"
PDF_PATTERN = re.compile(r"https://ak-static\.cms\.nba\.com/referee/injury/Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})_(\d{2})(AM|PM)\.pdf")
STATUSES = {"Out", "Doubtful", "Questionable", "Probable", "Available"}
ALIASES = {"Los Angeles Clippers": "LA Clippers"}
CODES = dict(zip(
    ["Atlanta Hawks","Boston Celtics","Brooklyn Nets","Charlotte Hornets","Chicago Bulls","Cleveland Cavaliers","Dallas Mavericks","Denver Nuggets","Detroit Pistons","Golden State Warriors","Houston Rockets","Indiana Pacers","LA Clippers","Los Angeles Lakers","Memphis Grizzlies","Miami Heat","Milwaukee Bucks","Minnesota Timberwolves","New Orleans Pelicans","New York Knicks","Oklahoma City Thunder","Orlando Magic","Philadelphia 76ers","Phoenix Suns","Portland Trail Blazers","Sacramento Kings","San Antonio Spurs","Toronto Raptors","Utah Jazz","Washington Wizards"],
    "ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS".split()))

def team(name):
    return ALIASES.get(name, name)

def normalized(name):
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()).split())

def person(name):
    if "," in name:
        last, first = name.split(",", 1)
        name = first.strip() + " " + last.strip()
    return normalized(name)

def get_bytes(url, limit):
    req = Request(url, headers={"User-Agent": "SportIntelligence/0.7 (public NBA reports; limited requests)"})
    with urlopen(req, timeout=12) as response:
        raw = response.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("Response too large")
        return raw

def report_links(html, now):
    links = {}
    for m in PDF_PATTERN.finditer(html):
        try:
            stamp = datetime.strptime(" ".join(m.groups()), "%Y-%m-%d %I %M %p").replace(tzinfo=ET)
        except ValueError:
            continue
        if timedelta(0) <= now - stamp <= timedelta(hours=36):
            links[stamp] = m.group(0)
    return sorted(links.items(), reverse=True)

def pdf_text(raw):
    if not raw.startswith(b"%PDF-"):
        raise ValueError("Not PDF")
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "report.pdf"
        path.write_bytes(raw)
        return subprocess.run(["pdftotext","-layout",str(path),"-"], capture_output=True,
                              check=True, timeout=15).stdout.decode("utf-8")

def parse_report(text, stamp):
    # Validate the date/time printed on the PDF, not just the filename.
    head = re.search(r"Injury Report:\s*(\d{1,2}/\d{1,2}/\d{2,4})\s+(\d{1,2}:\d{2}\s+[AP]M)", text)
    if not head:
        raise ValueError("Missing report heading")
    printed = None
    for fmt in ("%m/%d/%y %I:%M %p","%m/%d/%Y %I:%M %p"):
        try:
            printed = datetime.strptime(" ".join(head.groups()), fmt).replace(tzinfo=ET)
            break
        except ValueError:
            pass
    if printed != stamp:
        raise ValueError("Report timestamp mismatch")
    rows, date, matchup, club = {}, None, None, None
    for line in text.splitlines():
        parts = re.split(r"\s{2,}", line.strip())
        if not parts or not parts[0] or parts[0].startswith(("Injury Report:","Page ","Game Date")):
            continue
        for i, item in enumerate(parts):
            if re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}", item):
                date = datetime.strptime(item,"%m/%d/%Y").date().isoformat()
                matchup, club = None, None
            elif re.fullmatch(r"[A-Z]{2,3}@[A-Z]{2,3}", item):
                matchup, club = item, None
            elif team(item) in CODES:
                club = team(item)
                if date and matchup and CODES[club] in matchup.split("@"):
                    rows.setdefault((date, matchup, club), {"status":"listed","players":[]})
        if not date or not matchup or not club:
            continue
        key = (date, matchup, club)
        if key not in rows:
            continue
        if any("NOT YET SUBMITTED" in item.upper() for item in parts):
            rows[key]["status"] = "not_submitted"
        elif any("NOTHING TO REPORT" in item.upper() for item in parts):
            rows[key]["status"] = "nothing_reported"
        for i, item in enumerate(parts):
            if item in STATUSES and i and "," in parts[i-1]:
                rows[key]["players"].append(dict(name=parts[i-1], status=item,
                                                 reason=" ".join(parts[i+1:])[:300]))
    if not rows:
        raise ValueError("No recognizable report rows")
    return rows

def latest_report(now, get=get_bytes, extract=pdf_text):
    links = report_links(get(INDEX, 3_000_000).decode("utf-8"), now)
    if not links:
        raise ValueError("No recent official PDF")
    for stamp, url in links[:2]:
        try:
            return stamp, url, parse_report(extract(get(url, 3_000_000)), stamp)
        except Exception:
            continue
    raise ValueError("No recent readable report")

def injury_snapshot(card, report, observed):
    stamp, url, rows = report
    tip = datetime.fromisoformat(card["tip"])
    if not stamp <= observed < tip or stamp >= tip:
        return None
    a, h = team(card["away"]), team(card["home"])
    if a not in CODES or h not in CODES:
        return None
    match = CODES[a] + "@" + CODES[h]
    clubs = {side: rows[(card["date"],match,club)] for side,club in (("away",a),("home",h))
             if (card["date"],match,club) in rows}
    if not clubs:
        return None
    key_changes = []
    for side, group in clubs.items():
        known = {person(p["name"]): p for p in card.get("players", [])}
        for p in (card.get(side+"_rotation") or {}).get("players", []):
            if p.get("name") and (p.get("pos") or (p.get("minutes") or 0)>=20):
                known[person(p["name"])]=p
        for row in group["players"]:
            p = known.get(person(row["name"]))
            if p and row["status"] != "Available":
                key_changes.append(dict(name=row["name"], status=row["status"], side=side,
                                        minutes=p.get("minutes"), split=p.get("split")))
    return dict(report=stamp.isoformat(), observed=observed.isoformat(), url=url,
                clubs=clubs, key_players=key_changes)

def box_url(card):
    gid = str(card["id"])
    if not re.fullmatch(r"\d{8,10}", gid):
        raise ValueError("Invalid NBA id")
    return BOX_ROOT + gid.zfill(10) + ".json"

def parse_final(payload, card, now):
    game = payload["game"]
    tip = datetime.fromisoformat(card["tip"])
    if str(game["gameId"]).zfill(10) != str(card["id"]).zfill(10) or tip >= now:
        raise ValueError("Mismatched game")
    if game["gameStatus"] != 3 or not str(game.get("gameStatusText","")).lower().startswith("final"):
        return None
    stamp = datetime.fromisoformat(game["gameTimeUTC"].replace("Z","+00:00"))
    if abs(stamp-tip) > timedelta(minutes=30):
        raise ValueError("Mismatched tip")
    result = dict(status="final", source="NBA.com · marcador oficial", url=box_url(card),
                  verified_at=now.isoformat(), players={})
    for side in ("home","away"):
        obj = game[side+"Team"]
        expected = CODES[team(card[side])]
        if obj["teamTricode"] != expected:
            raise ValueError("Mismatched team")
        score = obj["score"]
        if type(score) is not int or score <= 0:
            raise ValueError("Invalid score")
        result[side] = score
        leaders = []
        for player in obj.get("players",[]):
            stats = player.get("statistics") or {}
            points = stats.get("points")
            if player.get("played") == "1" and type(points) is int and points >= 0:
                leaders.append(dict(name=player.get("name") or player.get("nameI") or "",
                                    points=points, rebounds=stats.get("reboundsTotal"),
                                    assists=stats.get("assists")))
        result["players"][side] = sorted(leaders,key=lambda p:p["points"],reverse=True)[:3]
    if result["home"] == result["away"]:
        raise ValueError("Tied final")
    return result


SLATE_SOURCE = "Ball Exclusives · Data API"
SLATE_BASE = "https://ballexclusives.com/wp-json/btl-data/v1/slate"


def slate_url(day):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        raise ValueError("Invalid date")
    return SLATE_BASE + "?league=nba&date=" + day.replace("-", "")


def canonical_team(value):
    raw = str(value or "").upper()
    return {"SA":"SAS", "NO":"NOP", "GS":"GSW", "NY":"NYK", "UT":"UTA",
            "WSH":"WAS", "BRK":"BKN"}.get(raw, raw)


def parse_slate(payload, cards, day, now):
    generated = datetime.fromisoformat(payload["generated_at"].replace("Z", "+00:00"))
    if (payload.get("league") != "nba" or str(payload.get("date")) != day.replace("-", "")
            or payload.get("stale") is not False or generated > now + timedelta(minutes=1)
            or not isinstance(payload.get("games"), list)):
        raise ValueError("Unverified slate")
    finals = {}
    for card in cards:
        if card["date"] != day:
            continue
        tip = datetime.fromisoformat(card["tip"])
        if tip >= now or generated < tip:
            continue
        matches = []
        for row in payload["games"]:
            try:
                start = datetime.fromisoformat(row["start"].replace("Z", "+00:00"))
                if (canonical_team(row["home"]["abbr"]) == CODES[team(card["home"])]
                    and canonical_team(row["away"]["abbr"]) == CODES[team(card["away"])]
                    and abs(start - tip) <= timedelta(minutes=30)):
                    matches.append(row)
            except (KeyError, TypeError, ValueError):
                continue
        if len(matches) != 1:
            continue
        row = matches[0]
        if row.get("state") != "post" or not re.match(r"^final\b", str(row.get("detail", "")), re.I):
            continue
        h, a = row["home"].get("score"), row["away"].get("score")
        if type(h) is not int or type(a) is not int or min(h, a) <= 0 or h == a:
            continue
        finals[card["id"]] = dict(status="final", home=h, away=a, source=SLATE_SOURCE,
                                    source_updated=payload["generated_at"], url=slate_url(day),
                                    verified_at=now.isoformat())
        event = str(row.get("id",""))
        if re.fullmatch(r"\d{1,15}",event):
            finals[card["id"]]["event_id"]=event
    return finals



def parse_periods(raw, event, final):
    """Derive period scores from the documented cumulative play-by-play CSV."""
    if not re.fullmatch(r"\d{1,15}", str(event)):
        raise ValueError("Invalid event identifier")
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
    if not rows or len(rows) > 5000:
        raise ValueError("Missing play sequence")
    by_period = {}
    for row in rows:
        if row.get("league") != "nba" or row.get("event_id") != str(event):
            raise ValueError("Unmatched play event")
        if not all(re.fullmatch(r"\d+", row.get(key) or "") for key in
                   ("seq", "period", "away_score", "home_score")):
            continue
        seq, period, away, home = (int(row[k]) for k in ("seq","period","away_score","home_score"))
        if period < 1 or period > 20 or away > final["away"] or home > final["home"]:
            raise ValueError("Invalid cumulative score")
        if period not in by_period or seq > by_period[period][0]:
            by_period[period] = (seq, away, home)
    if not by_period or sorted(by_period) != list(range(1, max(by_period)+1)) or max(by_period)<4:
        raise ValueError("Incomplete periods")
    periods, pa, ph, prev_seq = [], 0, 0, -1
    for period, (seq,a,h) in sorted(by_period.items()):
        if a<pa or h<ph or seq<=prev_seq:
            raise ValueError("Invalid period order")
        periods.append(dict(period=period,away=a-pa,home=h-ph))
        pa,ph,prev_seq=a,h,seq
    if (pa,ph)!=(final["away"],final["home"]):
        raise ValueError("Play-by-play does not match final")
    return periods


def enrich_periods(cards, records, get, now):
    pending = [g for gid,g in cards.items() if gid in records
               and now-timedelta(days=2) <= datetime.fromisoformat(g["tip"]) <= now
               and records[gid].get("result", {}).get("status")=="final"
               and not records[gid].get("details")]
    completed, queries, errors = 0, 0, []
    for day in sorted({g["date"] for g in pending}, reverse=True)[:3]:
        try:
            slate=json.loads(get(slate_url(day), 2_000_000))
            finals=parse_slate(slate,pending,day,now)
        except Exception as exc:
            errors.append(type(exc).__name__)
            continue
        for g in pending:
            gid=g["id"]
            if gid not in finals or queries>=12:
                continue
            final=records[gid]["result"]
            if any(final[k]!=finals[gid][k] for k in ("home","away")):
                continue
            event=finals[gid].get("event_id")
            if not event:
                continue
            queries+=1
            try:
                url="https://ballexclusives.com/wp-json/btl-data/v1/plays?league=nba&event="+event+"&format=csv"
                periods=parse_periods(get(url, 2_000_000),event,final)
                records[gid]["details"]=dict(periods=periods, source=SLATE_SOURCE, url=url,
                    box_score="https://ballexclusives.com/wp-json/btl-data/v1/game?league=nba&event="+event,
                    observed=now.isoformat())
                completed+=1
            except Exception as exc:
                errors.append(type(exc).__name__)
    return f"{completed} fichas por períodos verificadas; {queries} consultas; {len(errors)} incidencias."


def changes(previous, current):
    def flatten(s):
        return {(side,person(p["name"])):p for side,group in (s or {}).get("clubs",{}).items()
                for p in group["players"]}
    old, new = flatten(previous), flatten(current)
    if previous is None:
        return []
    return [dict(name=row["name"],side=key[0],before=old.get(key, {}).get("status","No listado"),after=row["status"])
            for key,row in new.items() if old.get(key, {}).get("status") != row["status"]]

def refresh(now=None, get=get_bytes, report_get=latest_report, path=PUBLIC, data_path=Path("site/data.json")):
    fixed_clock = now is not None
    now = now or datetime.now(UTC)
    data = read(data_path, {})
    old = read(path, {})
    records = old.get("games", {})
    cutoff = (now.astimezone(ET).date()-timedelta(days=30)).isoformat()
    records = {k:v for k,v in records.items() if v.get("date","") >= cutoff}
    cards = {g["id"]:g for g in data.get("games",[]) if g["date"] >= cutoff}
    seed = read(Path("state/archive-seed-2026-12-13.json"), {})
    for g in seed.get("games", []):
        if g["date"] >= cutoff:
            cards.setdefault(g["id"],g)
    health = {}
    try:
        report = report_get(now)
        health["injuries"] = "Reporte oficial obtenido"
    except Exception as exc:
        report = None
        health["injuries"] = "Sin actualización oficial: " + type(exc).__name__
    observed = now if fixed_clock else datetime.now(UTC)
    queried, verified = 0,0
    for gid,g in cards.items():
        tip = datetime.fromisoformat(g["tip"])
        if not now-timedelta(days=2) <= tip <= now+timedelta(hours=36):
            continue
        entry = records.setdefault(gid,dict(date=g["date"],tip=g["tip"],home=g["home"],away=g["away"]))
        if (entry["tip"],entry["home"],entry["away"]) != (g["tip"],g["home"],g["away"]):
            continue
        if report and observed < tip:
            snapshot = injury_snapshot(g,report,observed)
            prior = entry.get("injuries")
            if snapshot and (not prior or snapshot["report"] > prior["report"]):
                delta = changes(prior,snapshot)
                if delta:
                    entry.setdefault("changes",[]).extend(dict(c,observed=observed.isoformat()) for c in delta)
                    entry["changes"] = entry["changes"][-40:]
                entry["injuries"] = snapshot
                entry.setdefault("injury_history", []).append(snapshot)
                entry["injury_history"] = entry["injury_history"][-40:]
        if tip+timedelta(hours=2) <= now and not entry.get("result") and not g.get("result") and queried < 20:
            queried += 1
            try:
                raw = json.loads(get(box_url(g),2_000_000))
                final = parse_final(raw,g,now if fixed_clock else datetime.now(UTC))
                if final:
                    entry["result"] = final
                    verified += 1
            except Exception:
                pass
    # One lightweight query per missing-result date (maximum three recent dates).
    missing = [g for gid,g in cards.items() if gid in records
               and now-timedelta(days=2) <= datetime.fromisoformat(g["tip"]) <= now
               and not g.get("result") and not records[gid].get("result")]
    days = sorted({g["date"] for g in missing}, reverse=True)[:3]
    alternate = 0
    diagnostics = []
    for day in days:
        try:
            raw = json.loads(get(slate_url(day), 2_000_000))
            found = parse_slate(raw, missing, day, now if fixed_clock else datetime.now(UTC))
            for gid, result in found.items():
                records[gid]["result"] = result
                alternate += 1
            diagnostics.append(f"{day}: {len(found)} finales")
        except Exception as exc:
            diagnostics.append(f"{day}: {type(exc).__name__}")
    health["results"] = f"NBA: {verified} finales nuevos; {queried} consultas. Alternativa: {alternate} finales nuevos. " + "; ".join(diagnostics) + ". Sin marcador confirmado se conserva pendiente."
    health["periods"] = enrich_periods(cards,records,get,now if fixed_clock else datetime.now(UTC))
    store(path,dict(schema=1,updated=now.isoformat(),sources=health,games=records))
    print(health)

if __name__ == "__main__":
    refresh()
