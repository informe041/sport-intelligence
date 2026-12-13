"use strict";
const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x ?? "—").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  fmt = (x) => (x == null ? "—" : esc(x)),
  pct = (x) => (x == null ? "—" : `${fmt(x)}%`),
  clamp = (x) => Math.min(100, Math.max(0, Number(x) || 0)),
  signed = (x) => (x == null ? "—" : `${x > 0 ? "+" : ""}${fmt(x)}`);
const names = {
  "Atlanta Hawks": "ATL",
  "Boston Celtics": "BOS",
  "Brooklyn Nets": "BKN",
  "Charlotte Hornets": "CHA",
  "Chicago Bulls": "CHI",
  "Cleveland Cavaliers": "CLE",
  "Dallas Mavericks": "DAL",
  "Denver Nuggets": "DEN",
  "Detroit Pistons": "DET",
  "Golden State Warriors": "GSW",
  "Houston Rockets": "HOU",
  "Indiana Pacers": "IND",
  "LA Clippers": "LAC",
  "Los Angeles Clippers": "LAC",
  "Los Angeles Lakers": "LAL",
  "Memphis Grizzlies": "MEM",
  "Miami Heat": "MIA",
  "Milwaukee Bucks": "MIL",
  "Minnesota Timberwolves": "MIN",
  "New Orleans Pelicans": "NOP",
  "New York Knicks": "NYK",
  "Oklahoma City Thunder": "OKC",
  "Orlando Magic": "ORL",
  "Philadelphia 76ers": "PHI",
  "Phoenix Suns": "PHX",
  "Portland Trail Blazers": "POR",
  "Sacramento Kings": "SAC",
  "San Antonio Spurs": "SAS",
  "Toronto Raptors": "TOR",
  "Utah Jazz": "UTA",
  "Washington Wizards": "WAS",
};
const code = (n) =>
    names[n] ||
    String(n || "")
      .slice(0, 3)
      .toUpperCase(),
  short = (n) =>
    n === "Portland Trail Blazers"
      ? "Blazers"
      : String(n || "")
          .split(" ")
          .pop(),
  logo = (n) =>
    ["GSW", "CLE"].includes(code(n))
      ? `<i class="art crest ${code(n)}"></i>`
      : `<img src="https://a.espncdn.com/i/teamlogos/nba/500/${{ GSW: "gs", NYK: "ny", NOP: "no", SAS: "sa", UTA: "utah", WAS: "wsh" }[code(n)] || code(n).toLowerCase()}.png" alt="${esc(code(n))}" onerror="this.onerror=null;this.src='assets/logo.svg'">`;
const examples = [
  {
    away: "Golden State Warriors",
    home: "Cleveland Cavaliers",
    away_points: 118,
    home_points: 110,
    margin: -8,
    total: 228,
    market: { total: 229.5, home_spread: 2.5 },
    distribution: {
      away_win: 72,
      home_win: 28,
      over: 46,
      under: 54,
      total_range80: [207, 249],
    },
    away_form: { pf: 118.6, pa: 112.4, wins: 7, rest: 1 },
    home_form: { pf: 114.2, pa: 116.8, wins: 4, rest: 1 },
    away_advanced: { off: 118.6, def: 112.4, pace: 101.8 },
    home_advanced: { off: 114.2, def: 116.8, pace: 99.6 },
    summary:
      "Golden State muestra una ventaja en eficiencia ofensiva y un cruce favorable en el perímetro. Cleveland necesitaría controlar el ritmo. Las bajas no se han verificado.",
    players: [
      {
        name: "S. Curry",
        nba_id: 201939,
        description: "GSW · perfil de ejemplo",
        status: "No evaluado",
      },
      {
        name: "D. Mitchell",
        nba_id: 1628378,
        description: "CLE · perfil de ejemplo",
        status: "No evaluado",
      },
    ],
  },
  {
    away: "Brooklyn Nets",
    home: "Boston Celtics",
    away_points: 108,
    home_points: 118,
    margin: 10,
    total: 226,
    market: { total: 229.5, home_spread: -7.5 },
    distribution: {
      away_win: 29,
      home_win: 71,
      over: 43,
      under: 57,
      total_range80: [204, 248],
    },
    away_form: { pf: 108, pa: 117, wins: 3 },
    home_form: { pf: 119, pa: 109, wins: 7 },
    summary:
      "Boston presenta un diferencial reciente superior en esta muestra ficticia.",
  },
  {
    away: "New York Knicks",
    home: "Miami Heat",
    away_points: 113,
    home_points: 109,
    margin: -4,
    total: 222,
    market: { total: 225.5, home_spread: 2.5 },
    distribution: {
      away_win: 59,
      home_win: 41,
      over: 44,
      under: 56,
      total_range80: [200, 244],
    },
    away_form: { pf: 116, pa: 111, wins: 6 },
    home_form: { pf: 110, pa: 114, wins: 4 },
    summary: "Nueva York presenta ventaja ofensiva en esta muestra ficticia.",
  },
];
examples[0].date = examples[1].date = "2026-12-13";
examples[2].date = "2026-12-14";
const demo = {
  demo: true,
  games: examples,
  sources: {
    Calendario: "Demostración sin conexión a proveedor",
    Lesiones: "No verificadas",
    Mercado: "Líneas ficticias",
    Avanzadas: "Datos de ejemplo",
  },
  audit: { n: 0 },
};
let data = demo,
  selected = 0,
  tab = 0,
  page = "dashboard",
  sport = "NBA",
  stale = false;
const tabs = ["Resumen", "Métricas", "Jugadores", "Líneas"];
function player(p) {
  if (data.demo && [201939, 1628378].includes(p.nba_id)) {
    const curry = p.nba_id === 201939;
    return `<div class="player"><i class="art portrait ${curry ? "curry" : "mitchell"}"></i><div><b>${esc(p.name)} <span>${curry ? "GSW" : "CLE"}</span></b><small>${curry ? "28.4 PTS · 5.1 AST" : "27.1 PTS · 4.2 AST"}</small><small>${curry ? "En forma" : "A seguir"}</small></div></div>`;
  }
  return `<div class="player">${p.nba_id && /^\d+$/.test(String(p.nba_id)) ? `<img src="https://cdn.nba.com/headshots/nba/latest/260x190/${esc(p.nba_id)}.png" alt="${esc(p.name)}" onerror="this.onerror=null;this.src='assets/logo.svg'">` : '<div class="avatar">♙</div>'}<div><b>${esc(p.name)}</b><small>${esc(p.description || "Impacto no cuantificado")}</small><small>${esc(p.status || "No evaluado")}</small></div></div>`;
}
function compare(g) {
  let a = g.away_form || {},
    h = g.home_form || {},
    av = g.away_advanced,
    hv = g.home_advanced;
  let rows =
    av && hv
      ? [
          ["Ofensiva", av.off, hv.off, 1],
          ["Defensiva", av.def, hv.def, -1],
          ["Ritmo", av.pace, hv.pace, 0],
        ]
      : [
          ["Pts. a favor", a.pf, h.pf, 1],
          ["Pts. en contra", a.pa, h.pa, -1],
          ["Victorias", a.wins, h.wins, 1],
        ];
  return `<div class="compare"><b class="blue">${esc(code(g.away))}</b><span></span><b class="pink">${esc(code(g.home))}</b>${rows
    .map(([n, x, y, dir]) => {
      let c = x == null || y == null ? 0 : Math.sign(x - y) * dir;
      return `<strong class="${c > 0 ? "good" : c < 0 ? "bad" : ""}">${fmt(x)}</strong><span class="label">${esc(n)}</span><strong class="${c < 0 ? "good" : c > 0 ? "bad" : ""}">${fmt(y)}</strong>`;
    })
    .join("")}</div>`;
}
function tile(n, v, sub = "") {
  return `<div class="tile"><small>${esc(n)}</small><strong>${v}</strong><small>${esc(sub)}</small></div>`;
}
function people(g) {
  let p = data.demo
    ? g.players || []
    : g.injuries
      ? [...(g.injuries.away || []), ...(g.injuries.home || [])]
      : [];
  return p.length
    ? `<div class="players">${p.map(player).join("")}</div>`
    : "<small>Sin jugadores verificados. La falta de reportes no confirma disponibilidad.</small>";
}
function draw() {
  $("status").textContent = data.demo
    ? "DEMO · DATOS FICTICIOS"
    : `${stale ? "COPIA SIN CONEXIÓN · " : ""}${data.updated ? new Date(data.updated).toLocaleString("es", { timeZone: "America/New_York" }) : "Fecha no disponible"} ET`;
  $("dashboard").hidden = page !== "dashboard";
  $("other").hidden = page === "dashboard";
  document.querySelectorAll("[data-page]").forEach((b) => {
    b.classList.toggle("active", b.dataset.page === page);
    b.setAttribute("aria-current", b.dataset.page === page ? "page" : "false");
  });
  document.querySelectorAll("[data-sport]").forEach((b) => {
    b.classList.toggle("active", b.dataset.sport === sport);
    b.setAttribute("aria-pressed", b.dataset.sport === sport);
  });
  $("schedule").hidden = page !== "dashboard" || sport !== "NBA";
  if (page !== "dashboard") {
    let a = data.audit || {};
    $("other").innerHTML =
      page === "audit"
        ? `<section class="panel"><h2>Auditoría · laboratorio gratuito</h2><div class="tiles">${tile("Partidos evaluados", fmt(a.n || 0))}${tile("Ganador acertado", pct(a.winner_accuracy))}${tile("Error medio del total", fmt(a.total_mae), "Puntos")}${tile("Muestra de residuos", fmt(a.residual_n))}</div><p class="warning">Sin rentabilidad demostrada. No se ejecutan apuestas. Las predicciones de demostración no se contabilizan.</p></section>`
        : `<section class="panel"><h2>Fuentes y calidad de datos</h2>${Object.entries(
            data.sources || {},
          )
            .map(([k, v]) => `<p><b>${esc(k)}</b><br>${esc(v)}</p>`)
            .join(
              "",
            )}<a class="source" href="https://www.nba.com/stats">NBA Stats</a><a class="source" href="https://official.nba.com/">NBA Official · lesiones</a><a class="source" href="https://docs.balldontlie.io/">BALLDONTLIE</a><p>Los logos y retratos externos dependen del proveedor. No es una app oficial NBA. Sin datos verificados, no se afirma disponibilidad.</p></section>`;
    return;
  }
  if (sport !== "NBA") {
    $("game").innerHTML =
      `<section class="panel empty"><h2>${esc(sport)}</h2><p>Este deporte está reservado para una futura fase. NBA es el único módulo disponible.</p><button data-sport="NBA">Volver a NBA</button></section>`;
    return;
  }

  const day = data.games[selected]?.date;
  $("day").innerHTML = [...new Set(data.games.map((x) => x.date))]
    .map(
      (x) =>
        `<option ${x === day ? "selected" : ""} value="${esc(x)}">${esc(x ? x.split("-").reverse().join("/") : "Sin fecha")}</option>`,
    )
    .join("");
  $("fixture").innerHTML = data.games
    .map((x, i) =>
      x.date === day
        ? `<option value="${i}" ${selected === i ? "selected" : ""}>${esc(code(x.away))} · ${esc(code(x.home))}</option>`
        : "",
    )
    .join("");
  let g = data.games[selected];
  if (!g) {
    $("game").innerHTML =
      '<section class="panel empty">No hay partidos con horario futuro verificable.</section>';
    return;
  }
  let d = g.distribution || {},
    m = g.market || {},
    a = d.away_win,
    h = d.home_win,
    lead =
      g.margin == null || g.margin === 0
        ? null
        : g.margin > 0
          ? g.home
          : g.away,
    p = lead == null ? null : lead === g.home ? h : a;
  let hero = `<section class="hero"><div class="hero-label"><i class="art nba"></i> NBA ${!data.demo && g.tip ? esc(new Date(g.tip).toLocaleTimeString("es", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" })) + " ET" : ""}</div><div class="matchup"><div class="team">${logo(g.away)}<b>${esc(short(g.away))}</b><small>${g === examples[0] ? "(14 - 10)" : "Visitante"}</small></div><div class="versus">VS</div><div class="team">${logo(g.home)}<b>${esc(short(g.home))}</b><small>${g === examples[0] ? "(10 - 15)" : "Local"}</small></div></div><div class="hero-stats"><div><small>Marcador<br>proyectado</small><div class="hero-score"><${lead === g.away ? "em" : "span"}>${fmt(g.away_points)}</${lead === g.away ? "em" : "span"}>–<${lead === g.home ? "em" : "span"}>${fmt(g.home_points)}</${lead === g.home ? "em" : "span"}></div></div><div><small>Ganador proyectado</small><div class="winner">${lead ? "🏆 " + esc(short(lead)) : "Sin señal"}</div></div><div><small>Prob. victoria</small><div class="ring" style="--p:${clamp(p)}%"><span>${pct(p)}</span></div></div></div><div class="hero-footer"><span>Total: <strong>${fmt(g.total)}</strong></span><span>Línea O/U: <strong>${fmt(m.total)}</strong></span><span>Margen local <b>${signed(g.margin)}</b></span></div></section>`;
  let content = "";
  if (tab === 0) {
    let af = g.away_form || {},
      hf = g.home_form || {},
      diff =
        af.pf != null && hf.pf != null && af.pa != null && hf.pa != null
          ? af.pf - af.pa - (hf.pf - hf.pa)
          : null;
    content = `<section class="panel"><div class="analysis"><div class="ai">SI</div><div><h2>Análisis estadístico</h2><p>${esc(g.summary || "No hay evidencia suficiente.")}</p></div></div><div class="signals">${diff != null && diff !== 0 ? `<span class="signal">✓ Ventaja ${esc(code(diff > 0 ? g.away : g.home))}</span>` : ""}<span class="signal neutral">${data.demo ? "Datos ficticios" : "Modelo experimental"}</span><span class="signal risk">⚠ ${g.injuries ? "Impacto de bajas no calculado" : "Bajas sin verificar"}</span></div></section><div class="duo"><section class="panel"><h2>Probabilidad de victoria</h2>${a == null || h == null ? "<p>Sin muestra suficiente.</p>" : `<div class="chart"><div class="donut" style="--p:${clamp(a)}%"><span><small>🏆<br>${esc(code(lead || g.away))}</small>${pct(p)}</span></div><div class="legend"><span class="blue">${esc(code(g.away))} ${pct(a)}</span><span class="pink">${esc(code(g.home))} ${pct(h)}</span></div></div>`}</section><section class="panel"><h2>Comparativa de equipos</h2>${compare(g)}<small>${g.away_advanced ? "Por 100 posesiones / ritmo" : "Últimos partidos"}</small></section></div><section class="panel"><h2><em>ϟ</em> Jugadores clave</h2>${people(g)}</section>`;
  }
  if (tab === 1)
    content = `<section class="panel"><h2>Comparativa de equipos</h2>${compare(g)}<p>Descanso visitante / local: ${fmt(g.away_form?.rest)} / ${fmt(g.home_form?.rest)} días.</p><p>${data.demo ? "Valores ficticios." : "Ratings avanzados y ajuste por calidad del rival pendientes."}</p></section><section class="panel"><h2>Rango empírico del total</h2><div class="tiles">${tile("Límite inferior", fmt(d.total_range80?.[0]))}${tile("Límite superior", fmt(d.total_range80?.[1]))}</div><small>Intervalo central 80%, si hay suficientes residuos. No calibrado.</small></section>`;
  if (tab === 2)
    content = `<section class="panel"><h2>Jugadores y disponibilidad</h2>${people(g)}<p class="warning">${data.demo ? "Perfiles ilustrativos; no indican disponibilidad real." : "El reporte no confirma titulares ni cuantifica impacto."}</p></section>`;
  if (tab === 3)
    content = `<section class="panel"><h2>Líneas de referencia</h2><div class="tiles">${tile("Alta", pct(d.over), "Sobre línea")}${tile("Baja", pct(d.under), "Bajo línea")}${tile("Hándicap local", signed(m.home_spread))}${tile("Margen local", signed(g.margin), "Proyectado")}</div><p>Mediana de líneas, no cuota ejecutable. ${data.demo ? "Datos ficticios." : "Probabilidades experimentales, no calibradas."}</p></section>`;
  $("game").innerHTML =
    hero +
    `<nav class="tabs" aria-label="Detalle del partido">${tabs.map((x, i) => `<button data-tab="${i}" class="${i === tab ? "active" : ""}" aria-pressed="${i === tab}">${x}</button>`).join("")}</nav>` +
    content;
}
$("day").onchange = (e) => {
  selected = Math.max(
    0,
    data.games.findIndex((x) => x.date === e.target.value),
  );
  tab = 0;
  draw();
};
$("fixture").onchange = (e) => {
  selected = Number(e.target.value);
  tab = 0;
  draw();
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.sport) {
    sport = b.dataset.sport;
    page = "dashboard";
    tab = 0;
    draw();
  } else if (b.dataset.game != null) {
    selected = Number(b.dataset.game);
    tab = 0;
    draw();
  } else if (b.dataset.tab != null) {
    tab = Number(b.dataset.tab);
    draw();
    document
      .querySelector('[data-tab="' + tab + '"]')
      .focus({ preventScroll: true });
  } else if (b.dataset.page) {
    page = b.dataset.page;
    draw();
  }
});
$("sources").onclick = () => {
  page = "sources";
  draw();
};
async function load() {
  $("refresh").disabled = true;
  try {
    let r = await fetch("data.json", { cache: "no-store" });
    if (!r.ok) throw Error("no data");
    let x = await r.json();
    if (!Array.isArray(x.games)) throw Error("invalid");
    data = x;
    stale = false;
    selected = Math.min(selected, Math.max(0, data.games.length - 1));
  } catch (e) {
    stale = true;
  } finally {
    $("refresh").disabled = false;
    draw();
  }
}
$("refresh").onclick = load;
draw();
load();
if ("serviceWorker" in navigator && location.protocol.startsWith("http"))
  navigator.serviceWorker.register("./sw.js").catch(() => {});
