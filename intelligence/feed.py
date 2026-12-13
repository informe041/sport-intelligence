"""Limited development feed. No output under site/ and no private credentials."""

import json
import os
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
ROOT = Path(".intelligence")
# Shared development identifier published in TheSportsDB documentation.
API = "https://www.thesportsdb.com/api/v1/json/123/"
SOURCES = {
    "last": API + "eventspastleague.php?id=4387",
    "next": API + "eventsnextleague.php?id=4387",
}
TTL = timedelta(hours=4)


def store(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False, indent=2))
    os.replace(temp, path)


def read(path, default=None):
    return json.loads(path.read_text()) if path.exists() else default


def fetch(url):
    with urlopen(url, timeout=20) as response:
        return json.load(response)


def limited(root, url, get=fetch):
    """One writer (CI concurrency group). Debit before the request, even on error."""
    path = root / "quota.json"
    usage = read(path, {})
    wait = usage.get("last", 0) + 3 - time.time()
    if wait > 0:
        time.sleep(min(wait, 3))
    now = time.time()
    day = datetime.fromtimestamp(now, UTC).date().isoformat()
    count = usage.get("count", 0) if usage.get("day") == day else 0
    if count >= 6 or now - usage.get("last", 0) < 3:
        raise ValueError("Límite local de consultas")
    store(path, {"day": day, "count": count + 1, "last": now})
    return get(url)


def parse(payload, role, observed):
    rows = payload["events"]
    if not isinstance(rows, list) or len(rows) != 1:
        raise ValueError("Respuesta incompleta")
    row = rows[0]
    if (
        row["idLeague"] != "4387"
        or row["strSport"] != "Basketball"
        or row["strLeague"] != "NBA"
        or row["strPostponed"] != "no"
    ):
        raise ValueError("Competición o aplazamiento")
    stamp = datetime.fromisoformat(row["strTimestamp"])
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=UTC)
    stamp = stamp.astimezone(UTC)
    if row["dateEvent"] != stamp.date().isoformat():
        raise ValueError("Fecha contradictoria")
    result = {
        "tip_utc": stamp.isoformat(),
        "date_et": str(stamp.astimezone(ET).date()),
        "venue": row.get("strVenue"),
        "id": row["idEvent"],
        "season": row["strSeason"],
        "provider": "TheSportsDB",
        "url": SOURCES[role],
        "observed": observed.isoformat(),
        "published": None,
        "verification": "single_source_validated_partial",
    }
    for side in ("Home", "Away"):
        team = row["str" + side + "Team"].strip()
        team_id = row["id" + side + "Team"]
        if not team or not team_id.isdigit():
            raise ValueError("Equipo incompleto")
        result[side.lower()] = {"name": team, "id": team_id}
    if (
        not result["id"].isdigit()
        or result["home"]["id"] == result["away"]["id"]
        or result["home"]["name"] == result["away"]["name"]
    ):
        raise ValueError("Identidad inválida")
    scores = [row.get("int" + side + "Score") for side in ("Home", "Away")]
    if role == "last":
        if row["strStatus"] not in ("FT", "AOT") or stamp >= observed:
            raise ValueError("No es un resultado final")
        if not all(str(x).isdigit() and int(x) > 0 for x in scores):
            raise ValueError("Marcador incompleto")
        h, a = map(int, scores)
        if h == a:
            raise ValueError("Empate final NBA")
        result.update(status="final", points=[h, a], total=h + a, home_margin=h - a)
    elif (
        row["strStatus"] == "NS" and stamp > observed and all(x is None for x in scores)
    ):
        result.update(status="scheduled")
    else:
        raise ValueError("Inicio no verificable")
    return result


def refresh(root=ROOT, request=limited, clock=lambda: datetime.now(UTC)):
    target = root / "snapshot.json"
    old = read(target)
    now = clock()
    age = now - datetime.fromisoformat(old["observed"]) if old else None
    if (
        old
        and timedelta(0) <= age < TTL
        and datetime.fromisoformat(old["next"]["tip_utc"]) > now
    ):
        print("Caché válida. Antigüedad en segundos:", int(age.total_seconds()))
        return True
    try:
        new = {}
        for role, url in SOURCES.items():
            raw = request(root, url)
            new[role] = parse(raw, role, clock())
        if new["last"]["id"] == new["next"]["id"]:
            raise ValueError("Duplicado")
        if old and new["last"]["tip_utc"] < old["last"]["tip_utc"]:
            raise ValueError("Retroceso de fecha")
        new.update(
            observed=clock().isoformat(),
            coverage="partial",
            forecast=None,
            reason="Sin historial actual completo",
        )
        store(target, new)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        status = {
            "state": "stale" if old else "unavailable",
            "checked": clock().isoformat(),
            "age_seconds": int(age.total_seconds()) if old else None,
            "error": type(exc).__name__,
            "http": getattr(exc, "code", None),
        }
        store(root / "status.json", status)
        print(status)
        return False
    store(root / "status.json", {"state": "partial", "checked": new["observed"]})
    print("Muestra parcial validada:", new["observed"])
    return True


if __name__ == "__main__":
    raise SystemExit(0 if refresh() else 1)
