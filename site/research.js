"use strict";

// Inputs are held in memory per fixture; no submission to a server.
const scenarios = new Map();
function memory(id) {
  if (!scenarios.has(id)) scenarios.set(id, {});
  return scenarios.get(id);
}
function inputField(key, title, value) {
  return `<label>${esc(title)}<input type="text" inputmode="decimal" autocomplete="off" maxlength="8" data-input="${key}" value="${esc(value || "")}" placeholder="Sin introducir"></label>`;
}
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
    if (q && Date.now() - Date.parse(q.published) <= 2 * 3600000) m[key] = q;
  }
  m.total = m.totals?.point;
  m.home_spread = m.spreads?.point;
  return m;
}
function results(g, key) {
  const total = key === "total",
    v = memory(g.id);
  const raw = v[key]?.trim(),
    quote = freshMarkets(g)[total ? "totals" : "spreads"];
  const line = raw ? Number(raw.replace(",", ".")) : quote?.point;
  if (line == null) return "<p>Introduce una línea para simularla.</p>";
  if (
    (raw && !/^[+-]?\d+(?:[.,]\d+)?$/.test(raw)) ||
    !Number.isFinite(line) ||
    !Number.isInteger(2 * line) ||
    (total && line <= 0)
  )
    return "<p>Usa puntos enteros o medios puntos.</p>";
  const [a, push, b] = scenarioRates(
    g.hist[total ? "total" : "margin"],
    total ? line : -line,
  );
  const names = total ? ["Alta", "Baja"] : [code(g.home), code(g.away)];
  const diff = total ? g.total - line : g.margin + line;
  const odds = v[key + "Price"]?.trim();
  const price = odds
    ? Number(odds.replace(",", "."))
    : raw
      ? null
      : quote?.prices[0];
  let ev = "";
  if (price != null)
    ev =
      Number.isFinite(price) && price > 1
        ? `<p>Cuota ${esc(names[0])}: ${price} · Valor simulado por 100 unidades: ${signed(Number((100 * (a * (price - 1) - b)).toFixed(1)))}. El empate devuelve la unidad.</p>`
        : "<p>La cuota decimal debe superar 1.</p>";
  return `<p><b>${raw ? "Escenario manual sin verificar" : "Referencia observada"} · ${total ? line : signed(line)}</b> · Diferencia: ${signed(Number(diff.toFixed(1)))} pts</p><div class="tiles">${tile(names[0], pct((100 * a).toFixed(1)))}${tile(names[1], pct((100 * b).toFixed(1)))}</div><p>Empate con la línea: ${(100 * push).toFixed(1)}%.</p>${ev}`;
}
function marketsPanel(g) {
  if (!g.hist || g.margin == null)
    return '<section class="panel"><h2>Líneas de referencia</h2><p>Sin proyección vigente. Se habilita el simulador cuando hay suficientes datos previos y faltan menos de 36 horas.</p></section>';
  const v = memory(g.id),
    m = freshMarkets(g);
  const quotes = ["totals", "spreads", "h2h"]
    .filter((k) => m[k])
    .map((k) => {
      const q = m[k],
        name =
          k === "totals"
            ? "Alta"
            : k === "spreads"
              ? "Hándicap local"
              : "Victoria local";
      return `<p>${name} ${q.point == null ? "" : signed(q.point)} · ${esc(q.book)} · ${esc(q.published)}<br>Cuotas ${q.prices.join(" / ")} · Probabilidad sin margen del primer lado: ${pct(q.fair)} · ${q.books} fuentes.${q.first ? `<br>Primera observación en la misma casa: ${q.first.point ?? ""} · ${q.first.prices.join(" / ")} · ${esc(q.first.observed)}` : ""}</p>`;
    })
    .join("");
  return (
    `<section class="panel"><h2>Líneas de referencia</h2><div class="tiles">${tile("Total proyectado", g.total)}${tile("Margen local", signed(g.margin), g.home)}</div>${quotes || "<p>Sin línea automática vigente. Puedes introducir la que quieras contrastar.</p>"}<small>Simulación experimental · partido completo con prórroga. Los valores manuales solo se conservan en esta pestaña del navegador.</small></section>` +
    ["total", "spread"]
      .map(
        (k) =>
          `<section class="panel"><h2>${k === "total" ? "Alta y baja" : "Hándicap · " + esc(g.home)}</h2><div class="inputs">${inputField(k, k === "total" ? "Línea total" : "Hándicap local", v[k])}${inputField(k + "Price", k === "total" ? "Cuota alta (opcional)" : "Cuota local (opcional)", v[k + "Price"])}</div>${k === "spread" ? '<button class="sign" type="button" id="invert">Cambiar signo + / −</button>' : ""}<div aria-live="polite" id="${k}Result">${results(g, k)}</div></section>`,
      )
      .join("") +
    '<section class="panel"><small>Se aplican pares históricos de errores al marcador previsto, redondeando a puntos enteros y excluyendo marcadores empatados. No hay ejecución de apuestas. Probabilidades sin calibrar.</small></section>'
  );
}
function playerScenario(p, state) {
  const group = p.split[state];
  if (!group)
    return "Disponibilidad sin confirmar. Elige un escenario para consultar el historial.";
  const label = state === "played" ? "Con minutos" : "Sin jugar (DNP)";
  if (!group.n)
    return label + " · Sin muestra registrada. No se estima un ajuste.";
  return (
    label +
    " · " +
    group.n +
    " partidos. Diferencial medio del equipo: " +
    signed(group.margin) +
    " puntos. No se modifica la proyección."
  );
}
function playersPanel(g) {
  return g.players
    .map((p) => {
      const key = "p" + p.nba_id,
        state = memory(g.id)[key];
      return `<section class="panel"><h2>${esc(p.name)}</h2><p>${p.minutes} min por aparición · ${p.starts} titularidades en la muestra de los últimos 10 partidos.</p><label>Escenario hipotético<select data-scenario="${p.nba_id}">${[
        ["", "Sin confirmar"],
        ["played", "Juega"],
        ["dnp", "No juega"],
      ]
        .map(
          ([k, l]) =>
            `<option value="${k}" ${state === k ? "selected" : ""}>${l}</option>`,
        )
        .join(
          "",
        )}</select></label><p id="${key}" aria-live="polite">${playerScenario(p, state)}</p><small>Temporada regular · ${p.split.played.n} partidos con minutos y ${p.split.dnp.n} DNP explícitos. Sin atribuir causalidad ni inferir lesiones.</small></section>`;
    })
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
document.addEventListener("input", (e) => {
  const el = e.target,
    g = data.games[selected];
  if (!g) return;
  if (el.dataset.input) {
    const k = el.dataset.input;
    memory(g.id)[k] = el.value;
    const key = k.replace("Price", "");
    $(key + "Result").innerHTML = results(g, key);
  }
  if (el.dataset.scenario) {
    const id = el.dataset.scenario;
    memory(g.id)["p" + id] = el.value;
    $("p" + id).textContent = playerScenario(
      g.players.find((p) => String(p.nba_id) === id),
      el.value,
    );
  }
});
document.addEventListener("click", (e) => {
  if (e.target.id === "invert") {
    const field = document.querySelector('[data-input="spread"]');
    field.value = field.value.startsWith("-")
      ? field.value.slice(1)
      : "-" + field.value.replace(/^\+/, "");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.focus();
  }
});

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
  return `<section class="panel"><h2>Simulación de líneas</h2>${lines}<small>Primera referencia automática válida antes del partido. Se excluyen pruebas manuales y se separan empates.</small></section>`;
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
