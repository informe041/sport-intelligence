"""Export limited aggregate analysis; keep raw CSV, development feeds and secrets out of Pages."""

from datetime import datetime, timedelta
from statistics import mean

from .feed import ROOT, UTC, read, store
from .history import simulate
from .replay import efficiency, run
from .season import CACHE, REPORT, require
from pathlib import Path

PUBLIC = Path("site/data.json")
LEDGER = Path("state/ledger.json")
MODEL = "ridge-24-25-v04"


def leaders(events, team):
    """Only compare recorded DNPs and recorded appearances. Missing minutes stay unknown."""
    by_player = {}
    for g in events:
        side = "home" if team == g["home"] else "away"
        for pid, line in g["players"][side].items():
            if not line["minutes"] or line["minutes"] <= 0:
                continue
            by_player.setdefault(pid, []).append(line)
    pool = [pid for pid, lines in by_player.items() if len(lines) >= 5]
    if not pool:
        return None
    pid = max(pool, key=lambda k: mean(p["pts"] for p in by_player[k]))
    lines = by_player[pid]
    splits = {"played": [], "dnp": []}
    for g in events:
        side = "home" if team == g["home"] else "away"
        p = g["players"][side].get(pid)
        if not p:
            continue
        diff = (g["h"] - g["a"]) * (1 if side == "home" else -1)
        if p.get("minutes") and p["minutes"] > 0:
            splits["played"].append(diff)
        elif p.get("dnp"):
            splits["dnp"].append(diff)
    comparison = {
        k: dict(n=len(v), margin=round(mean(v), 1) if v else None)
        for k, v in splits.items()
    }
    return dict(
        split=comparison,
        nba_id=pid,
        name=lines[-1]["name"],
        description=f"{mean(p['pts'] for p in lines):.1f} PTS · {mean(p['ast'] for p in lines):.1f} AST",
        status=f"{len(lines)} PJ · sin confirmar",
    )


def projection(gid, model, home, away, rest, elo):
    h, a = home["10"], away["10"]
    vector = [1, 1, *rest, h["pf"], h["pa"], a["pf"], a["pa"]]
    hp, ap = [
        round(sum(x * w for x, w in zip(vector, weights)), 1)
        for weights in model["weights"]
    ]
    if min(hp, ap) <= 0 or hp == ap:
        return {}
    sim = simulate((hp, ap), model["errors"], gid)
    prob = round(100 * sim["home_win"] / (1 - sim["tie"]), 1)
    eff = efficiency(home["ratings"]["10"], away["ratings"]["10"])
    return dict(
        home_points=hp,
        away_points=ap,
        total=round(hp + ap, 1),
        margin=round(hp - ap, 1),
        distribution=dict(
            home_win=prob,
            away_win=round(100 - prob, 1),
            total_range80=sim["total80"],
            margin_range80=sim["margin80"],
            calibrated=False,
            draws=2000,
            n=len(model["errors"]),
        ),
        other_margins=dict(
            recent=round((h["diff"] - a["diff"]) / 2, 1),
            efficiency=round(eff[0] - eff[1], 1) if eff else None,
            elo_difference=round(elo, 1),
        ),
    )


def card(gid, g, season, model, now):
    teams = season["teams"]
    tip = datetime.fromisoformat(g["tip"])
    card = dict(
        id=gid, date=g["date"], tip=g["tip"], venue=g["venue"], players=[], details=[]
    )
    rest = []
    calendar = season["calendar"].values()
    for side in ("home", "away"):
        team = g[side]
        info = teams[team]
        prior = sorted(
            (
                e
                for e in calendar
                if team in (e["home"], e["away"]) and e["date"] < g["date"]
            ),
            key=lambda e: e["date"],
        )
        past = [e for e in prior if e["status"] == "final"]
        days = (tip.date() - datetime.fromisoformat(prior[-1]["tip"]).date()).days - 1
        rest.append(days)
        card[side] = info["name"]
        last_date = max(prior[-1]["date"], season.get("extra", {}).get(team, ""))
        actual_gap = (tip.date() - datetime.fromisoformat(last_date).date()).days - 1
        card[side + "_form"] = dict(
            info["10"], rest=actual_gap, league_rest=days, back_to_back=actual_gap == 0
        )
        card[side + "_advanced"] = info["ratings"]["10"]
        card[side + "_record"] = (
            f"{info['season']['wins']} - {info['season']['n'] - info['season']['wins']}"
        )
        p = leaders(past[-10:], team)
        if p:
            card["players"].append(
                dict(p, description=card[side].split()[-1] + " · " + p["description"])
            )
        card["details"].append(
            dict(
                team=info["name"],
                windows=[info[n] for n in ("5", "10", "20")],
                ratings=info["ratings"]["10"],
                venue=info[side],
                opposition=info["opponent_win_rate"],
                trend=info["trend_5_vs_previous_5"],
            )
        )
    card["players"].reverse()
    home, away = teams[g["home"]], teams[g["away"]]
    blocked = any(
        e["status"] != "final"
        and e["date"] < g["date"]
        and {g["home"], g["away"]}.intersection([e["home"], e["away"]])
        for e in calendar
    )
    age = now - datetime.fromisoformat(season["source"]["published"])
    if (
        not blocked
        and timedelta(0) <= age <= timedelta(hours=48)
        and now < tip <= now + timedelta(hours=36)
    ):
        card.update(
            projection(
                gid,
                model,
                home,
                away,
                rest,
                model["elo"][g["home"]] - model["elo"][g["away"]],
            )
        )

    def form(team):
        return (
            f"{team['name'].split()[-1]} {team['10']['wins']}-{10 - team['10']['wins']}"
        )

    card["summary"] = (
        f"{g['venue'] or 'Sede por confirmar'} · Últimos 10: {form(away)}, {form(home)}. "
        f"Descanso previsto: {card['away_form']['rest']} y {card['home_form']['rest']} días. "
    )
    # Use only observed rates. Later fixtures can have an intervening game.
    attack = away["ratings"]["10"]["off"] - home["ratings"]["10"]["off"]
    defense = away["ratings"]["10"]["defense"] - home["ratings"]["10"]["defense"]
    if attack:
        leader = away if attack > 0 else home
        card["summary"] += (
            f"{leader['name'].split()[-1]} · +{abs(attack):.1f} puntos en ataque por 100 posesiones. "
        )
    if defense:
        leader = away if defense < 0 else home
        card["summary"] += (
            f"{leader['name'].split()[-1]} · {abs(defense):.1f} puntos menos permitidos por 100 posesiones. "
        )
    if "margin" in card:
        opponents = [
            label
            for key, label in [
                ("recent", "forma"),
                ("efficiency", "eficiencia"),
                ("elo_difference", "Elo"),
            ]
            if (card["other_margins"][key] or 0) * card["margin"] < 0
        ]
        card["summary"] += (
            "Discrepan: " + ", ".join(opponents) + ". "
            if opponents
            else "Sin ajuste por lesiones. "
        )
        card["summary"] += "Probabilidades sin calibrar."
    else:
        card["summary"] += (
            "Proyección pendiente de resultados previos."
            if blocked
            else "Proyección en las 36 h previas si hay datos recientes."
        )
    return card


def freeze(ledger, cards, now, source):
    for c in cards:
        if "margin" not in c or datetime.fromisoformat(c["tip"]) <= now:
            continue
        records = ledger.setdefault(c["id"], [])
        row = {
            k: c[k]
            for k in (
                "tip",
                "home",
                "away",
                "home_points",
                "away_points",
                "total",
                "margin",
                "distribution",
                "other_margins",
                "home_form",
                "away_form",
            )
        }
        row.update(
            model=MODEL, version=source["version"], published=source["published"]
        )
        if not records or records[-1]["prediction"] != row:
            records.append(dict(observed=now.isoformat(), prediction=row))


def audit(ledger, calendar):
    rows = []
    for gid, versions in ledger.items():
        g = calendar.get(gid)
        if not g or g["status"] != "final":
            continue
        first = versions[0]
        p = first["prediction"]
        if (
            p["tip"] != g["tip"]
            or datetime.fromisoformat(first["observed"])
            >= datetime.fromisoformat(g["tip"])
            or (p["home"], p["away"]) != (g["home_name"], g["away_name"])
        ):
            continue
        m = g["h"] - g["a"]
        rows.append(
            dict(
                id=gid,
                tip=g["tip"],
                observed=first["observed"],
                versions=len(versions),
                teams=[p["away"], p["home"]],
                projected=[p["away_points"], p["home_points"]],
                actual=[g["a"], g["h"]],
                hit=m * p["margin"] > 0,
                total=abs(g["h"] + g["a"] - p["total"]),
                margin=abs(m - p["margin"]),
                brier=(int(m > 0) - p["distribution"]["home_win"] / 100) ** 2,
            )
        )
    info = dict(n=len(rows), history=sorted(rows, key=lambda r: r["tip"], reverse=True))
    if rows:
        info.update(
            winner_accuracy=round(100 * mean(r["hit"] for r in rows), 1),
            total_mae=round(mean(r["total"] for r in rows), 2),
            margin_mae=round(mean(r["margin"] for r in rows), 2),
            brier=round(mean(r["brier"] for r in rows), 4),
        )
    return info


def export(season, model, ledger, now):
    source = season["source"]
    require(source["version"] == model["version"], "Modelo y datos no coinciden")
    calendar = season["calendar"]
    upcoming = sorted(
        (
            (i, g)
            for i, g in calendar.items()
            if g["status"] == "scheduled" and datetime.fromisoformat(g["tip"]) > now
        ),
        key=lambda item: item[1]["tip"],
    )
    days = sorted(set(g["date"] for _, g in upcoming))[:7]
    cards = [card(i, g, season, model, now) for i, g in upcoming if g["date"] in days]
    require(cards, "Sin próximos partidos")
    freeze(ledger, cards, now, source)
    pending = sum(
        g["status"] != "final" and datetime.fromisoformat(g["tip"]) <= now
        for g in calendar.values()
    )
    info = audit(ledger, calendar)
    info.update(
        residual_n=len(model["errors"]),
        backtest=model["scores"],
        current=model["current"],
        test_n=model["n"],
        current_n=model["current_n"],
    )
    standings = [
        dict(name=t["name"], **t["season"])
        for t in (season["teams"][k] for k in season["by_win_ratio"])
    ]
    return dict(
        schema=4,
        demo=False,
        updated=now.isoformat(),
        through=season["through"],
        origin=source,
        verification=season["verification"],
        games=cards,
        audit=info,
        standings=standings,
        sources={
            "Calendario y estadísticas": f"Kaggle · Eoin A. Moore · CC0 · versión {source['version']}. Origen NBA.com. Datos contrastados entre archivos del mismo proveedor.",
            "Actualización": f"Fuente: {source['published']}. Corte de liga: {season['through']}. {season['finals']} finales y {pending} inicios previos sin resultado en esta versión.",
            "Modelo": "Regresión 2024–25. Simulación de 2.000 pares de residuos de 2025–26. Sin calibrar. Sin ajuste de lesiones. Solo temporada regular.",
            "Disponibilidad": "Lesiones, rotaciones futuras y titulares sin verificar. Los perfiles son históricos.",
            "Mercado": "Sin línea autorizada. No se calculan altas, bajas ni hándicap.",
        },
    )


def main():
    season = read(REPORT)
    version = season["source"]["version"]
    model = read(CACHE / "model.json")
    if not model or model["version"] != version:
        model = run(ROOT / str(version), season["source"])
        store(CACHE / "model.json", model)
    old = read(PUBLIC)
    require(not old or old["origin"]["version"] <= version, "Regresión de versión")
    ledger = read(LEDGER, {})
    now = datetime.now(UTC)
    data = export(season, model, ledger, now)
    store(LEDGER, ledger)
    store(PUBLIC, data)
    print(
        len(data["games"]),
        "partidos,",
        len(ledger),
        "registros, corte",
        season["through"],
    )


if __name__ == "__main__":
    main()
