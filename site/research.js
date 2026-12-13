"use strict";
function scenarioRates(hist, point) {
  let wins = 0,
    push = 0,
    n = 0;
  for (const [value, count] of hist) {
    n += count;
    if (value > point) wins += count;
    if (value === point) push += count;
  }
  return [wins, push, n - wins - push].map((count) => count / n);
}
function freshMarkets(g) {
  const m = {};
  if (g.margin == null) return m;
  for (const key of ["totals", "spreads", "h2h"]) {
    const q = g.market?.[key];
    if (
      q &&
      Date.parse(q.published) <= Date.now() &&
      Date.now() - Date.parse(q.published) <= 2 * 3600000
    )
      m[key] = q;
  }
  m.total = m.totals?.point;
  m.home_spread = m.spreads?.point;
  return m;
}
function numberES(n) {
  return n.toLocaleString("es-ES", { maximumFractionDigits: 1 });
}
function percentES(p) {
  return numberES(100 * p) + " %";
}
function quoteSource(q) {
  const time = new Date(q.published).toLocaleString("es-ES", {
    timeZone: "America/New_York",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `<small>The Odds API · ${esc(q.book)} · ${esc(time)} ET</small>`;
}
function totalPanel(g, q) {
  const line = q?.point ?? g.total;
  const [above, equal, below] = scenarioRates(g.hist.total, line);
  const label = numberES(line);
  return `<section class="panel"><h2>Más o menos de ${label} puntos</h2>
  <p>${q ? "Línea de mercado para la suma de ambos equipos." : "La referencia es el total que proyecta Sport Intelligence. No hay una línea de mercado vigente."}</p>
  <div class="tiles">${tile("Más de " + label, percentES(above), "Alta")}${tile("Menos de " + label, percentES(below), "Baja")}</div>
  ${Number.isInteger(line) ? `<p>Exactamente ${label} puntos: ${percentES(equal)}.</p>` : ""}
  ${q ? quoteSource(q) : ""}</section>`;
}
function marginPanel(g, q) {
  if (!q) {
    const favorite = g.margin > 0 ? g.home : g.away;
    const threshold = Math.floor(Math.abs(g.margin)) + 1;
    const [home, , away] = scenarioRates(
      g.hist.margin,
      Math.sign(g.margin) * (threshold - 0.5),
    );
    return `<section class="panel"><h2>¿Por cuánto podría ganar?</h2>
      <p>En el ${percentES(g.margin > 0 ? home : away)} de las simulaciones, ${esc(favorite)} gana por ${threshold} puntos o más.</p>
      <small>El hándicap suma o resta puntos a un equipo para comparar el resultado. Sin hándicap de mercado vigente.</small></section>`;
  }
  const [home, tie, away] = scenarioRates(g.hist.margin, -q.point);
  const adjustment =
    q.point === 0
      ? "No se ajusta el marcador"
      : `A ${g.home} se le ${q.point > 0 ? "suman" : "restan"} ${numberES(Math.abs(q.point))} puntos`;
  return `<section class="panel"><h2>Hándicap de mercado</h2><p>${esc(adjustment)} solo para esta comparación. Así quedaría la ventaja después del ajuste.</p>
    <div class="tiles">${tile(g.home, percentES(home), "Por delante")}${tile(g.away, percentES(away), "Por delante")}</div>
    ${Number.isInteger(q.point) ? `<p>Empate tras el ajuste: ${percentES(tie)}.</p>` : ""}${quoteSource(q)}</section>`;
}
function marketsPanel(g) {
  if (!g.hist || g.margin == null)
    return `<section class="panel"><h2>Previa del encuentro</h2><p>${esc(g.summary)}</p><small>El análisis aparecerá automáticamente cuando haya una proyección vigente.</small></section>`;
  const m = freshMarkets(g),
    favorite = g.margin > 0 ? g.home : g.away;
  const range = g.distribution.total_range80.map((n) => numberES(n));
  return `<section class="panel"><h2>Proyección del partido</h2>
    <div class="tiles">${tile("Puntos en total", numberES(g.total), "Ambos equipos")}${tile("Ventaja prevista", numberES(Math.abs(g.margin)) + " pts", favorite)}</div>
    <p>${esc(favorite)} parte con ventaja. El 80 % central de las simulaciones suma entre ${range[0]} y ${range[1]} puntos.</p></section>
    ${totalPanel(g, m.totals)}${marginPanel(g, m.spreads)}
    ${m.h2h ? `<section class="panel"><h2>Referencia de victoria</h2><p>Probabilidad de mercado sin margen para ${esc(g.home)}: ${numberES(m.h2h.fair)} %.</p>${quoteSource(m.h2h)}</section>` : ""}
    <section class="panel"><small>Estimaciones experimentales sin calibrar. El marcador se redondea a enteros. La ventaja y el total se calculan con decimales.</small></section>`;
}
function playersPanel(g) {
  return g.players
    .map(
      (p) => `<section class="panel"><h2>${esc(p.name)}</h2>
    <p>${numberES(p.minutes)} min por aparición · ${p.starts} titularidades en los últimos 10 partidos.</p>
    <p>Diferencial medio del equipo en la temporada</p>
    ${["played", "dnp"]
      .map((k) => {
        const r = p.split[k];
        return `<p>${k === "played" ? "Con minutos" : "Sin jugar (DNP)"} · ${r.n ? signed(r.margin) + " puntos en " + r.n + " partidos" : "sin muestra registrada"}</p>`;
      })
      .join("")}
    <small>Estos antecedentes no confirman su participación hoy ni el efecto de una ausencia.</small></section>`,
    )
    .join("");
}
function evidence(g) {
  if (g.margin == null || !g.evidence) return "";
  const e = g.evidence;
  return `<section class="panel"><h2>Confianza limitada · ${e.agree} de ${e.models} modelos coinciden</h2><p>Se comparan regresión, forma, eficiencia y Elo. Comparten datos. Faltan las bajas y los titulares confirmados.</p><p>Partidos en cuatro días, incluido este: ${esc(code(g.away))} ${g.load.away} · ${esc(code(g.home))} ${g.load.home}.</p><small>Victoria local experimental · simulación ${pct(g.distribution.home_win)}, ajuste logístico ${pct(g.challengers.scale)}, modelo con Elo y descanso ${pct(g.challengers.joint)}.</small></section>`;
}
function validationPanel(a) {
  const v = a.validation;
  if (!v) return "";
  return `<section class="panel"><h2>Calibración · 2026–27</h2><p>Ajuste en ${v.training} partidos de 2025–26. Evaluación retrospectiva en ${v.n} partidos posteriores. Menor error es mejor.</p><p>Modelo · Brier / pérdida logarítmica</p>${[
    ["raw", "Simulación"],
    ["scale", "Ajuste logístico"],
    ["joint", "Con Elo y descanso"],
  ]
    .map(([k, label]) => `<p>${label} · ${v[k].brier} / ${v[k].loss}</p>`)
    .join(
      "",
    )}<h2>Frecuencia de victoria del favorito</h2>${v.bins.map((b) => `<p>${b.low}–${b.low + 10}% · media estimada ${b.expected}%<br><progress aria-label="Aciertos" max="${b.n}" value="${b.wins}"></progress> ${b.wins}/${b.n} · ${((100 * b.wins) / b.n).toFixed(1)}%</p>`).join("")}<small>Muestras pequeñas. La simulación principal sigue sin calibrar. Los ajustes alternativos no cambian el marcador.</small></section>`;
}
function marketAudit(a) {
  const lines = ["totals", "spreads"]
    .map((key) => {
      const rows = (a.history || [])
        .map((r) => r.markets?.[key])
        .filter(Boolean);
      const scored = rows.filter((r) => r.hit != null);
      const pushes = rows.filter((r) => r.actual === "push").length;
      return `<p>${key === "totals" ? "Alta / baja" : "Hándicap"} · ${scored.length ? scored.filter((r) => r.hit).length + "/" + scored.length + " aciertos" : "sin muestra"} · ${pushes} empates.</p>`;
    })
    .join("");
  return `<section class="panel"><h2>Simulación de líneas</h2>${lines}<small>Primera referencia automática válida antes del partido. Los empates se cuentan aparte.</small></section>`;
}

function rotation(g) {
  return ["away", "home"]
    .map((side) => {
      const group = g[side + "_rotation"];
      if (!group) return "";
      const row = (p) =>
        `<p>${esc(p.name)} · ${esc(p.pos || "Suplente")} · ${fmt(p.minutes)} min</p>`;
      const bench = group.players.filter((p) => !p.pos);
      return `<section class="panel"><h2>${esc(g[side])} · último quinteto de liga</h2><small>${esc(group.date)} ET · Registro histórico. Sin confirmación para el próximo encuentro.</small>${group.players
        .filter((p) => p.pos)
        .map(row)
        .join(
          "",
        )}<details><summary>Suplentes con minutos registrados (${bench.length})</summary>${bench.map(row).join("")}</details></section>`;
    })
    .join("");
}
