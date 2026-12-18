"""Versioned, research-only import of Eoin A. Moore's CC0 dataset on Kaggle."""

import csv
import hashlib
import json
import math
import os
import time
from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta
from urllib.request import urlopen
from zoneinfo import ZoneInfo

from .feed import ROOT, read, store
from .history import profile, walk

DATASET = "eoinamoore/historical-nba-data-and-player-box-scores"
BASE = "https://www.kaggle.com/api/v1/datasets/"
META = BASE + "view/" + DATASET
FILES = ("LeagueSchedule26_27", "Games", "TeamStatistics", "PlayerStatistics")
ET = ZoneInfo("America/New_York")
CACHE = ROOT / "cache"
REPORT = CACHE / "season.json"


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def request(url):
    """At most two attempts at a full snapshot per UTC day. No paid API."""
    usage = CACHE / "kaggle.json"
    previous = read(usage, {})
    now = datetime.now(UTC)
    day = str(now.date())
    n = previous.get("count", 0) if previous.get("day") == day else 0
    require(n < 12, "Presupuesto diario agotado")
    wait = previous.get("last", 0) + 5 - time.time()
    require(wait <= 5, "Reloj inconsistente")
    time.sleep(max(wait, 0))
    store(usage, {"day": day, "count": n + 1, "last": time.time()})
    return urlopen(url, timeout=120)


def download(version):
    folder = ROOT / str(version)
    folder.mkdir(parents=True, exist_ok=True)
    with request(BASE + "list/" + DATASET) as response:
        entries = {f["name"]: f for f in json.load(response)["datasetFiles"]}
    manifest = {}
    for name in FILES:
        filename = name + ".csv"
        url = (
            BASE
            + "download/"
            + DATASET
            + "/"
            + filename
            + "?datasetVersionNumber="
            + str(version)
        )
        path = folder / filename
        tmp = path.with_suffix(".part")
        expected = entries[filename]["totalBytes"]
        require(0 < expected < 600_000_000, "Tamaño inesperado")
        digest = hashlib.sha256()
        with request(url) as response, tmp.open("wb") as dest:
            while chunk := response.read(1024 * 1024):
                require(dest.tell() + len(chunk) <= expected, "Exceso de bytes")
                dest.write(chunk)
                digest.update(chunk)
        require(tmp.stat().st_size == expected, "Descarga truncada")
        os.replace(tmp, path)
        manifest[name] = dict(
            url=url,
            sha256=digest.hexdigest(),
            size=expected,
            observed=datetime.now(UTC).isoformat(),
        )
    return folder, manifest


def rows(folder, name):
    with (folder / (name + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if row["gameId"].startswith("226") and len(row["gameId"]) == 8:
                yield row


def insert(index, key, value):
    require(key not in index, "Identificador duplicado")
    index[key] = value


def schedule(folder):
    calendar = {}
    for r in rows(folder, FILES[0]):
        h, a = r["homeTeamId"], r["awayTeamId"]
        require(h.isdigit() and a.isdigit() and h != a, "Rivales inválidos")
        tip = datetime.fromisoformat(r["gameDateTimeEst"]).replace(tzinfo=ET)
        insert(
            calendar,
            r["gameId"],
            dict(
                home=h,
                away=a,
                tip=tip.isoformat(),
                home_name=(r["homeTeamCity"] + " " + r["homeTeamName"]).strip(),
                away_name=(r["awayTeamCity"] + " " + r["awayTeamName"]).strip(),
                venue=r["arenaName"] or None,
                date=str(tip.date()),
                status="scheduled",
            ),
        )
    counts = Counter(g[k] for g in calendar.values() for k in ("home", "away"))
    require(len(counts) == 30 and set(counts.values()) == {82}, "Calendario parcial")
    return calendar


def results(folder, calendar, now):
    games = []
    for r in rows(folder, "Games"):
        gid = r["gameId"]
        event = calendar[gid]
        require(
            event["status"] == "scheduled" and r["gameType"] == "Regular Season",
            "Tipo o ID",
        )
        tip = datetime.fromisoformat(r["gameDateTimeEst"]).replace(tzinfo=ET)
        require(event["tip"] == tip.isoformat() and tip < now, "Fecha contradictoria")
        h, a = int(r["homeScore"]), int(r["awayScore"])
        require(
            h != a
            and min(h, a) > 0
            and r["winner"] == event["home" if h > a else "away"],
            "Marcador inválido",
        )
        require(
            (r["hometeamId"], r["awayteamId"]) == (event["home"], event["away"]),
            "Equipos",
        )
        event.update(status="final", h=h, a=a)
        games.append(
            dict(
                id=gid,
                date=tip.date(),
                h=h,
                a=a,
                home=event["home"],
                away=event["away"],
                neutral=False,
            )
        )
    require(games, "Sin resultados")
    cutoff = max(g["date"] for g in games)
    for g in calendar.values():
        if g["status"] != "final" and datetime.fromisoformat(g["tip"]) <= now:
            g["status"] = "unconfirmed"
            require(g["date"] > str(cutoff), "Hueco anterior al corte")
    return sorted(games, key=lambda g: g["date"])


FIELDS = dict(
    fga="fieldGoalsAttempted",
    fgm="fieldGoalsMade",
    threes="threePointersMade",
    tpa="threePointersAttempted",
    fta="freeThrowsAttempted",
    ftm="freeThrowsMade",
    orb="reboundsOffensive",
    drb="reboundsDefensive",
    tov="turnovers",
    pts="teamScore",
)


def boxscores(folder, calendar, games):
    boxes = {}
    for r in rows(folder, "TeamStatistics"):
        gid, team = r["gameId"], r["teamId"]
        event = calendar[gid]
        home = team == event["home"]
        require(
            team in (event["home"], event["away"])
            and r["opponentTeamId"] == event["away" if home else "home"],
            "Rival incorrecto",
        )
        b = {key: int(r[col]) for key, col in FIELDS.items()}
        require(
            min(b.values()) >= 0
            and b["threes"] <= b["fgm"] <= b["fga"]
            and b["threes"] <= b["tpa"] <= b["fga"]
            and b["ftm"] <= b["fta"]
            and b["pts"]
            == 2 * b["fgm"] + b["threes"] + b["ftm"]
            == event["h" if home else "a"]
            and int(r["opponentScore"]) == event["a" if home else "h"],
            "Box score inconsistente",
        )
        raw_paint = str(r.get("pointsInThePaint") or "").strip()
        if raw_paint.isdigit() and int(raw_paint) % 2 == 0 and int(raw_paint) <= 2 * (b["fgm"] - b["threes"]):
            b["paint"] = int(raw_paint)
        b["minutes"] = float(r["numMinutes"] or 0)
        b["poss"] = b["fga"] + 0.44 * b["fta"] - b["orb"] + b["tov"]
        require(b["poss"] > 0, "Posesiones inválidas")
        insert(boxes, (gid, team), b)
    require(len(boxes) == 2 * len(games), "Faltan equipos")
    return boxes


def metrics(pairs):
    """Estimates per 100 possessions, excluding invalid minutes only from pace."""
    totals = [{k: sum(pair[i][k] for pair in pairs) for k in FIELDS} for i in range(2)]
    t, o = totals
    poss = sum((a["poss"] + b["poss"]) / 2 for a, b in pairs)
    valid = [
        (a, b)
        for a, b in pairs
        if a["minutes"] == b["minutes"]
        and a["minutes"] >= 240
        and (a["minutes"] - 240) % 25 == 0
    ]
    pace = (
        (
            240
            * sum((a["poss"] + b["poss"]) / 2 for a, b in valid)
            / sum(a["minutes"] for a, b in valid)
        )
        if valid
        else None
    )

    def rate(x, y):
        return round(100 * x / y, 2) if y else None

    shooting = t["fga"] + 0.44 * t["fta"]
    return dict(
        off=rate(t["pts"], poss),
        defense=rate(o["pts"], poss),
        net=rate(t["pts"] - o["pts"], poss),
        pace=round(pace, 2) if pace else None,
        pace_n=len(valid),
        n=len(pairs),
        efg=rate(t["fgm"] + 0.5 * t["threes"], t["fga"]),
        tov=rate(t["tov"], shooting + t["tov"]),
        orb=rate(t["orb"], t["orb"] + o["drb"]),
        ts=rate(t["pts"], 2 * shooting),
        three=rate(t["threes"], t["tpa"]),
    )


def players(folder, boxes):
    people = defaultdict(dict)
    for r in rows(folder, "PlayerStatistics"):
        key = r["gameId"], r["playerteamId"]
        require(key in boxes and r["personId"].isdigit(), "Jugador sin equipo")
        minutes = float(r["numMinutes"]) if r["numMinutes"] else None
        require(minutes is None or (math.isfinite(minutes) and minutes >= 0), "Minutos")
        insert(
            people[key],
            r["personId"],
            dict(
                name=(r["firstName"] + " " + r["lastName"]).strip(),
                position=r["startingPosition"] or None,
                minutes=minutes,
                dnp=r["comment"].startswith("DNP")
                and not minutes
                and not int(r["points"]),
                pts=int(r["points"]),
                ast=int(r["assists"]),
                reb=int(r["reboundsTotal"]),
                **{k:int(r[col]) if str(r.get(col,"")).isdigit() else None for k,col in {"threes":"threePointersMade","fgm":"fieldGoalsMade","fga":"fieldGoalsAttempted","tpa":"threePointersAttempted","ftm":"freeThrowsMade","fta":"freeThrowsAttempted","stl":"steals","blk":"blocks","tov":"turnovers"}.items()},
            ),
        )
    require(people.keys() == boxes.keys(), "Faltan plantillas")
    for k, roster in people.items():
        require(
            sum(r["pts"] for r in roster.values()) == boxes[k]["pts"],
            "Puntos individuales",
        )
        require(
            sum(bool(r["position"]) for r in roster.values()) == 5,
            "Quinteto incompleto",
        )
        minutes = boxes[k]["minutes"]
        if (
            minutes < 240
            or abs(sum(p["minutes"] or 0 for p in roster.values()) - minutes) > 1
        ):
            for p in roster.values():
                p["minutes"] = None
    return people


def build(folder, source, now):
    calendar = schedule(folder)
    games = results(folder, calendar, now)
    boxes = boxscores(folder, calendar, games)
    people = players(folder, boxes)
    _, history = walk(games)
    pairs = defaultdict(list)
    for g in games:
        event = calendar[g["id"]]
        event["players"] = {}
        event["boxscores"] = {}
        for side, other in [("home", "away"), ("away", "home")]:
            key = g["id"], g[side]
            pairs[g[side]].append((boxes[key], boxes[g["id"], g[other]]))
            event["players"][side] = people[key]
            event["boxscores"][side] = boxes[key]
    # Cup final is excluded from standings, but matters for days of rest.
    extra = {}
    with (folder / "Games.csv").open(newline="") as stream:
        for r in csv.DictReader(stream):
            if r["gameId"].startswith("626") and r["gameType"] == "Emirates NBA Cup":
                for side in ("hometeamId", "awayteamId"):
                    extra[r[side]] = max(
                        extra.get(r[side], ""), r["gameDateTimeEst"][:10]
                    )
    teams = {}
    names = {
        g[side]: g[side + "_name"]
        for g in calendar.values()
        for side in ("home", "away")
    }
    for team, values in pairs.items():
        info = profile(history[team], history)
        info["name"] = names[team]
        info["ratings"] = {
            str(n): metrics(values[-n:]) if len(values) >= n else None
            for n in (5, 10, 20)
        }
        info["ratings"]["season"] = metrics(values)
        teams[team] = info
    require(len(teams) == 30, "Faltan equipos")

    def pct(k):
        row = teams[k]["season"]
        return row["wins"] / row["n"]

    return dict(
        source=source,
        generated=now.isoformat(),
        verification="cross_file_single_provider",
        extra=extra,
        through=str(games[-1]["date"]),
        finals=len(games),
        calendar=calendar,
        teams=teams,
        by_win_ratio=sorted(teams, key=lambda k: (-pct(k), k)),
        forecast=None,
    )


def backfill_player_fields():
    """Rebuild the player fields from the identical versioned CSV, once within the existing quota."""
    old=read(REPORT)
    if not old or old.get("player_schema")==2:
        return
    attempt=CACHE / "player-backfill.json"
    today=datetime.now(UTC).date().isoformat()
    if read(attempt,{}).get("day")==today:
        return
    store(attempt,{"day":today})
    manifest=old["source"]["files"]["PlayerStatistics"]
    version=old["source"]["version"]
    folder=ROOT / str(version)
    folder.mkdir(parents=True,exist_ok=True)
    path=folder / "PlayerStatistics.csv"
    expected=manifest["size"]
    url=BASE+"download/"+DATASET+"/PlayerStatistics.csv?datasetVersionNumber="+str(version)
    require(0<expected<600_000_000,"Tamaño inesperado")
    try:
        if not path.exists():
            tmp=path.with_suffix(".part")
            digest=hashlib.sha256()
            with request(url) as response,tmp.open("wb") as dest:
                while chunk:=response.read(1024*1024):
                    require(dest.tell()+len(chunk)<=expected,"Exceso de bytes")
                    dest.write(chunk)
                    digest.update(chunk)
            require(tmp.stat().st_size==expected and digest.hexdigest()==manifest["sha256"],"CSV distinto del manifiesto")
            os.replace(tmp,path)
        else:
            with path.open("rb") as stream:
                require(hashlib.file_digest(stream,"sha256").hexdigest()==manifest["sha256"],"CSV local distinto")
        boxes={(gid,e[side]):e["boxscores"][side] for gid,e in old["calendar"].items() if e["status"]=="final" for side in ("home","away")}
        people=players(folder,boxes)
        for gid,e in old["calendar"].items():
            if e["status"]=="final":
                e["players"]={side:people[(gid,e[side])] for side in ("home","away")}
        old["player_schema"]=2
        store(REPORT,old)
        print("Campos individuales ampliados en la versión existente")
    except (ValueError,KeyError,TypeError,OSError,csv.Error) as exc:
        print("Ampliación individual pendiente:",type(exc).__name__)


def backfill_tactical_fields():
    """Enrich the identical cached season snapshot, subject to the existing daily quota."""
    old = read(REPORT)
    if not old or old.get("tactical_schema") == 1:
        return
    attempt = CACHE / "tactical-backfill.json"
    today = datetime.now(UTC).date().isoformat()
    if read(attempt, {}).get("day") == today:
        return
    store(attempt, {"day": today})
    manifest = old["source"]["files"]["TeamStatistics"]
    folder = ROOT / str(old["source"]["version"])
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "TeamStatistics.csv"
    try:
        if not path.exists():
            tmp = path.with_suffix(".part")
            digest = hashlib.sha256()
            with request(manifest["url"]) as response, tmp.open("wb") as dest:
                while chunk := response.read(1024 * 1024):
                    require(dest.tell() + len(chunk) <= manifest["size"], "Exceso de bytes")
                    dest.write(chunk)
                    digest.update(chunk)
            require(tmp.stat().st_size == manifest["size"] and digest.hexdigest() == manifest["sha256"], "CSV distinto del manifiesto")
            os.replace(tmp, path)
        else:
            with path.open("rb") as stream:
                require(hashlib.file_digest(stream, "sha256").hexdigest() == manifest["sha256"], "CSV local distinto")
        for row in rows(folder, "TeamStatistics"):
            event = old["calendar"].get(row["gameId"], {})
            side = next((s for s in ("home","away") if event.get(s) == row["teamId"]), None)
            box = event.get("boxscores", {}).get(side)
            raw = str(row.get("pointsInThePaint") or "").strip()
            if box and raw.isdigit() and int(raw) % 2 == 0 and int(raw) <= 2 * (box["fgm"] - box["threes"]):
                box["paint"] = int(raw)
        old["tactical_schema"] = 1
        store(REPORT, old)
        print("Campos tácticos ampliados en el corte existente")
    except (ValueError, KeyError, TypeError, OSError, csv.Error) as exc:
        print("Ampliación de pintura pendiente:", type(exc).__name__)


def sync():
    old = read(REPORT)
    now = datetime.now(UTC)
    cached = old and now - datetime.fromisoformat(old["generated"]) < timedelta(hours=4)
    usage = read(CACHE / "kaggle.json", {})
    if old and usage.get("day") == str(now.date()) and usage.get("count", 0) >= 12:
        print("Límite diario. Se conserva la última versión de Kaggle.")
        cached = True
    try:
        if not cached:
            with request(META) as response:
                meta = json.load(response)
            version = int(meta["currentVersionNumber"])
            require(meta["licenseName"] == "CC0: Public Domain", "Licencia cambiada")
            require(not old or version >= old["source"]["version"], "Versión anterior")
            if not old or version != old["source"]["version"]:
                folder, manifest = download(version)
                source = dict(
                    provider="Kaggle / Eoin A. Moore",
                    metadata=META,
                    version=version,
                    published=meta["lastUpdated"],
                    files=manifest,
                    license=meta["licenseName"],
                )
                report = build(folder, source, datetime.now(UTC))
                if old:
                    require(
                        all(
                            report["calendar"][i]["status"] == "final"
                            for i, g in old["calendar"].items()
                            if g["status"] == "final"
                        ),
                        "Se perdieron resultados",
                    )
                report["player_schema"]=2
                report["tactical_schema"]=1
                store(REPORT, report)
                old = report
    except (ValueError, KeyError, TypeError, OSError, csv.Error, AttributeError) as exc:
        status = dict(
            state="stale" if old else "unavailable",
            checked=now.isoformat(),
            error=type(exc).__name__,
            http=getattr(exc, "code", None),
            through=old["through"] if old else None,
            age_hours=round(
                (now - datetime.fromisoformat(old["generated"])).total_seconds() / 3600,
                2,
            )
            if old
            else None,
        )
        store(CACHE / "status.json", status)
        print(status)
        return False
    status = dict(
        checked=datetime.now(UTC).isoformat(),
        through=old["through"],
        finals=old["finals"],
        version=old["source"]["version"],
        state="historical_snapshot",
        pending=sum(
            g["status"] != "final" and datetime.fromisoformat(g["tip"]) <= now
            for g in old["calendar"].values()
        ),
    )
    store(CACHE / "status.json", status)
    print(status)
    return True


if __name__ == "__main__":
    import sys
    if "--backfill-players" in sys.argv:
        backfill_player_fields()
        backfill_tactical_fields()
        if REPORT.exists():
            from .model_lab import prepare
            prepare(read(REPORT)["source"])
    else:
        raise SystemExit(0 if sync() else 1)
