"""Export limited aggregate analysis; keep raw CSV, development feeds and secrets out of Pages."""

from datetime import datetime, timedelta
from statistics import mean

from .feed import ROOT, UTC, read, store
from . import market, validation, model_lab, opponents
from .history import simulate
from .bridge import augment
from .tactical import matchup
from .external import evaluate_external
from .head_to_head import attach as attach_head_to_head, historical as historical_head_to_head
from .league_center import league_center
import csv
from .player_profiles import profiles
from .advanced import evaluate_players, calibration_summary, player_forecasts, shadow_absence, forecast_audit
import sys
from .replay import efficiency, run
from .season import CACHE, REPORT, require
from pathlib import Path

PUBLIC = Path("site/data.json")
LEDGER = Path("state/ledger.json")
MODEL = "ridge-24-25-v05"


def leaders(events, team, season_games):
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
    for g in season_games:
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
        minutes=round(mean(p["minutes"] for p in lines), 1),
        starts=sum(bool(p["position"]) for p in lines),
        team=team,
        nba_id=pid,
        name=lines[-1]["name"],
        description=f"{mean(p['pts'] for p in lines):.1f} PTS · {mean(p['ast'] for p in lines):.1f} AST",
        status=f"{len(lines)} PJ · sin confirmar",
    )


def margin_effects(vector, weights):
    """Home margin minus margin with just one pair set to its shared mean."""
    home, away = weights
    if len(home) != 8 or len(away) != 8:
        return {}
    slopes = [h - a for h, a in zip(home, away)]
    return {
        key: round((vector[i] - vector[j]) * (slopes[i] - slopes[j]) / 2, 2)
        for key, i, j in (("pf", 4, 6), ("pa", 5, 7), ("league_rest", 2, 3))
    }


def projection(gid, model, home, away, rest, elo):
    h, a = home["10"], away["10"]
    vector = [1, 1, *rest, h["pf"], h["pa"], a["pf"], a["pa"]]
    hp, ap = [
        round(sum(x * w for x, w in zip(vector, weights)), 1)
        for weights in model["weights"]
    ]
    if min(hp, ap) <= 0 or hp == ap:
        return {}
    sim = market.empirical(hp, ap, model["errors"])
    if not sim:
        return {}
    # Preserve the benchmark until the empirical challenger improves held-out scores.
    incumbent = simulate((hp, ap), model["errors"], gid)
    if incumbent["tie"] == 1:
        return {}
    prob = round(100 * incumbent["home_win"] / (1 - incumbent["tie"]), 1)
    eff = None if any("10" in t.get("memory_stale_ratings", []) for t in (home,away)) else efficiency(home["ratings"]["10"], away["ratings"]["10"])
    return dict(
        model_effects=margin_effects(vector, model["weights"]),
        hist=sim["hist"],
        home_points=hp,
        away_points=ap,
        total=round(hp + ap, 1),
        margin=round(hp - ap, 1),
        distribution=dict(
            home_win=prob,
            away_win=round(100 - prob, 1),
            total_range80=incumbent["total80"],
            margin_range80=incumbent["margin80"],
            calibrated=False,
            draws=2000,
            empirical_shadow=dict(home_win=sim["home_win"], valid=sim["n"]),
            n=len(model["errors"]),
        ),
        other_margins=dict(
            recent=round((h["diff"] - a["diff"]) / 2, 1),
            efficiency=round(eff[0] - eff[1], 1) if eff else None,
            elo_difference=round(elo, 1),
        ),
    )


def bench_summary(events, team):
    """Bench points from complete box scores within the last ten team games."""
    totals = []
    for event in events[-10:]:
        side = "home" if event["home"] == team else "away"
        roster = (event.get("players") or {}).get(side) or {}
        lines = list(roster.values())
        score = event.get("h" if side == "home" else "a")
        if (not lines or sum(bool(p.get("position")) for p in lines) != 5
                or not all(type(p.get("pts")) is int and p["pts"] >= 0 for p in lines)
                or sum(p["pts"] for p in lines) != score):
            continue
        totals.append(sum(p["pts"] for p in lines if not p.get("position")))
    return dict(bench_pts=round(mean(totals), 1) if totals else None, bench_n=len(totals))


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
            info["10"], rest=actual_gap, league_rest=days, back_to_back=actual_gap == 0,
            **bench_summary(past, team)
        )
        card[side + "_tactical"] = matchup(past, team)
        card[side + "_advanced"] = info["ratings"]["10"]
        if "10" in info.get("memory_stale_ratings", []):
            card[side+"_advanced_stale"] = True
        card[side + "_record"] = (
            f"{info['season']['wins']} - {info['season']['n'] - info['season']['wins']}"
        )
        roster_events = [e for e in past if e.get("players")]
        latest = roster_events[-1]
        last_side = "home" if latest["home"] == team else "away"
        roster = latest["players"][last_side]
        card[side + "_rotation"] = dict(
            date=latest["date"],
            players=[
                dict(
                    name=r["name"],
                    pos=r["position"],
                    minutes=round(r["minutes"], 1) if r["minutes"] else None,
                )
                for r in sorted(
                    roster.values(),
                    key=lambda r: (not r["position"], -(r["minutes"] or 0)),
                )
                if r["position"] or r["minutes"]
            ],
        )
        card[side + "_profiles"] = profiles(roster_events, team)
        p = leaders(roster_events[-10:], team, roster_events)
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
    if season.get("memory_added"):
        card["summary"] += "Resultados recientes incorporados desde memoria SI. "
    if any(card.get(s+"_advanced_stale") for s in ("home","away")):
        card["summary"] += "Eficiencia y rotaciones pueden tener un corte anterior; sin voto de eficiencia desactualizada. "
    # Use only observed rates. Later fixtures can have an intervening game.
    attack = 0 if any(card.get(s+"_advanced_stale") for s in ("home","away")) else away["ratings"]["10"]["off"] - home["ratings"]["10"]["off"]
    defense = 0 if any(card.get(s+"_advanced_stale") for s in ("home","away")) else away["ratings"]["10"]["defense"] - home["ratings"]["10"]["defense"]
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
        for key in ("schedule_trial", "lab_v1", "market", "challengers", "evidence", "player_forecasts", "absence_shadow", "home_tactical", "away_tactical", "load"):
            if key in c:
                row[key] = c[key]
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
                markets=market.outcomes(versions, g),
                agreement=p.get("evidence", {}).get("agree"),
                hit=m * p["margin"] > 0,
                favorite_probability=max(p["distribution"]["home_win"],p["distribution"]["away_win"]) if p["distribution"]["home_win"]!=50 else None,
                favorite_hit=(p["distribution"]["home_win"]>50)==(m>0) if p["distribution"]["home_win"]!=50 else False,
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


def export(season, model, ledger, now, context_only=False, refresh_market=False):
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
    config = read(validation.PARAMS)
    lab = read(model_lab.CACHE_FILE)
    events, market_status = (
        market.request(now, recovery=refresh_market)
        if (not context_only or refresh_market) and any("margin" in c for c in cards)
        else ([], "Contexto: sin consultas externas nuevas." if context_only else "Sin proyecciones disponibles.")
    )
    context=read(Path("site/context.json"),{})
    for c in cards:
        c["load"] = {}
        for side in ("home", "away"):
            key = calendar[c["id"]][side]
            before = datetime.fromisoformat(c["tip"]).date()
            dates = [
                datetime.fromisoformat(x["date"]).date()
                for x in calendar.values()
                if key in (x["home"], x["away"])
            ]
            if key in season.get("extra", {}):
                dates.append(datetime.fromisoformat(season["extra"][key]).date())
            c["load"][side] = sum(0 <= (before - d).days < 4 for d in dates)
        if "margin" not in c:
            continue
        if lab:
            forecasts = model_lab.current(c, lab["tactical"])
            if forecasts:
                c["lab_v1"] = forecasts
        c["player_forecasts"]=player_forecasts(c)
        shadow=shadow_absence(c,context,now)
        if shadow:
            c["absence_shadow"]=shadow
        other = c["other_margins"]
        rest = [c[k + "_form"]["league_rest"] for k in ("home", "away")]
        c["challengers"] = {
            k: round(v * 100, 1)
            for k, v in validation.compare(
                config, c["margin"], other["elo_difference"], rest
            ).items()
        }
        votes = [x for x in other.values() if x]
        c["evidence"] = dict(
            agree=1 + sum(x * c["margin"] > 0 for x in votes),
            models=len(votes) + 1,
            availability="unverified",
            status="limited",
        )
        quote = market.reference(c, events, now)
        if context_only and not quote:
            prior = ledger.get(c["id"], [])
            if prior and prior[-1]["prediction"]["tip"]==c["tip"]:
                quote = market.cached_reference(c, prior[-1]["prediction"], now)
        if quote:
            for kind in ("totals", "spreads", "h2h"):
                if kind not in quote:
                    continue
                q = quote[kind]
                for entry in ledger.get(c["id"], []):
                    earlier = entry["prediction"]
                    prior = earlier.get("market", {}).get(kind)
                    if (
                        earlier["tip"] == c["tip"]
                        and prior
                        and prior["book"] == q["book"]
                    ):
                        q["first"] = dict(
                            point=prior["point"],
                            prices=prior["prices"],
                            observed=prior["observed"],
                        )
                        break
                prior_quotes = [
                    entry["prediction"].get("market", {}).get(kind, {})
                    for entry in ledger.get(c["id"], [])
                    if entry["prediction"]["tip"] == c["tip"]
                ]
                q["movement"] = market.observed_movement(q, prior_quotes)
            c["market"] = quote
    if events:
        now = max(now, datetime.now(UTC))
        cards = [c for c in cards if datetime.fromisoformat(c["tip"]) > now]
        require(cards, "Sin encuentros antes del inicio")
    opponents.capture(cards, calendar, model, now)
    freeze(ledger, cards, now, source)
    pending = sum(
        g["status"] != "final" and datetime.fromisoformat(g["tip"]) <= now
        for g in calendar.values()
    )
    info = audit(ledger, calendar)
    info["opponent_live"] = opponents.prospective(ledger, calendar)
    if lab:
        info["model_lab"] = model_lab.report(lab, calendar, model, ledger)
        print("LAB_SEASON", info["model_lab"]["season"])
        print("LAB_FROZEN", info["model_lab"]["live"]["n"])
    info["live_calibration"]=calibration_summary(info["history"])
    from .prospective_calibration import compare_frozen
    info["prospective_calibration"]=compare_frozen(ledger,calendar)
    info["prospective"]=forecast_audit(ledger,calendar)
    info["player_benchmark"]=evaluate_players([e for e in calendar.values() if e["status"]=="final" and e.get("players")])
    info.update(
        validation=validation.monitor(season, model, config),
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
            "Actualización": f"Fuente: {source['published']}. Corte base: {season['through']}. {season['finals']} finales y {pending} inicios previos sin resultado. Memoria SI: {len(season.get('memory_added', []))} finales adicionales incorporados al cálculo.",
            "Modelo": "Regresión 2024–25. Ganador por simulación de 2.000 pares de residuos de 2025–26. Distribución empírica en evaluación paralela. Sin calibrar. Sin ajuste de lesiones. Solo temporada regular.",
            "Disponibilidad": "Lesiones, rotaciones futuras y titulares sin verificar. Los perfiles son históricos.",
            "Mercado": market_status,
        },
    )



def retain_journey(data, old, ledger, calendar, now):
    """Keep published pregame snapshots unchanged after tipoff; attach verified finals separately."""
    cutoff = (now.date() - timedelta(days=30)).isoformat()
    archived = {}
    seed = read(Path("state/archive-seed-2026-12-13.json"), {})
    # The dated rescue file already includes a verified pre-tip snapshot timestamp.
    for saved in seed.get("games", []) + (old or {}).get("games", []):
        if saved["date"] < cutoff or datetime.fromisoformat(saved["tip"]) > now:
            continue
        observed = saved.get("snapshot_at") or (old or {}).get("updated")
        if not observed or datetime.fromisoformat(observed) >= datetime.fromisoformat(saved["tip"]):
            continue
        archived[saved["id"]] = dict(saved, snapshot_at=observed)
    # Recover limited recorded projections if a previous full card was already removed.
    for gid, versions in ledger.items():
        if gid in archived:
            continue
        valid = [v for v in versions if datetime.fromisoformat(v["observed"]) <
                 datetime.fromisoformat(v["prediction"]["tip"]) <= now]
        if not valid:
            continue
        entry = max(valid, key=lambda v: datetime.fromisoformat(v["observed"]))
        p = entry["prediction"]
        if p["tip"][:10] < cutoff:
            continue
        archived[gid] = dict(p, id=gid, date=p["tip"][:10], snapshot_at=entry["observed"],
                             players=[], details=[], load={}, archive_partial=True,
                             summary="Proyección prepartido recuperada del registro. No se conservó la ficha completa.")
    for gid, c in archived.items():
        g = calendar.get(gid)
        if (g and g["status"] == "final" and g["tip"] == c["tip"]
                and (g["home_name"], g["away_name"]) == (c["home"], c["away"])):
            c["result"] = dict(home=g["h"], away=g["a"], status="final",
                               source=g.get("memory_source",data["origin"]["provider"]), verified_at=g.get("memory_observed",now.isoformat()))
        # Never replace a verified final with an absent or delayed result.
    current = {c["id"]: c for c in data["games"]}
    current.update({gid: c for gid, c in archived.items() if gid not in current})
    data["games"] = sorted(current.values(), key=lambda c: c["tip"])
    return data

def main():
    context_only = "--context-only" in sys.argv
    season = read(REPORT)
    if context_only and (not season or not read(CACHE / "model.json")):
        print("Caché de modelo no disponible; se conserva publicación anterior.")
        return
    version = season["source"]["version"]
    model = read(CACHE / "model.json")
    if not model or model["version"] != version:
        if context_only:
            print("Modelo y versión no coinciden; se conserva publicación anterior.")
            return
        model = run(ROOT / str(version), season["source"])
        store(CACHE / "model.json", model)
    old = read(PUBLIC)
    require(not old or old["origin"]["version"] <= version, "Regresión de versión")
    # Reuse the already downloaded, versioned CSVs; never issue extra API calls.
    folder = ROOT / str(version)
    if not season.get("h2h_history") and all((folder / name).is_file() for name in ("Games.csv", "PlayerStatistics.csv")):
        try:
            history = historical_head_to_head(folder)
            if history:
                season["h2h_history"] = history
                store(REPORT, season)
        except (ValueError, KeyError, TypeError, OSError, csv.Error) as exc:
            print("Historial de cruces anteriores pendiente:", type(exc).__name__)
    ledger = read(LEDGER, {})
    now = datetime.now(UTC)
    memory = read(Path("site/memory.json"), {})
    season, model = augment(season, model, memory, now)
    data = retain_journey(export(season, model, ledger, now, context_only, refresh_market="--refresh-market" in sys.argv), old, ledger, season["calendar"], now)
    attach_head_to_head(data, season, memory, now)
    data["league_center"] = league_center(season, now, memory)
    data["memory_added"] = season.get("memory_added", [])
    data["external_references"] = evaluate_external(read(Path("state/external-references.json"), {}), data["games"])
    print("Validación de temporada:", data["audit"]["validation"])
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
