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
let data = { games: [], sources: {} },
  selected = 0,
  tab = 0,
  page = "dashboard",
  showMatch = false,
  slateFilter = "all", slateQuery = "", siView = "summary",
  centerState = {mode:"players",view:"search",profile:"",profileTab:"overview",compareA:"",compareB:"",window:"season",metric:"pts",teamMetric:"pf",club:"",query:"",compare:[]},
  sport = "NBA",
  stale = false,
  contextData = {games:{}, sources:{}},
  serverContext = {games:{}, sources:{}},
  manualContext = {games:{}},
  manualStatus = null,
  memoryData = null,
  newsData = null,
  scanStatus = null,
  minimumQuality = 1,
  alertFilter = "all",
  readAlerts = [],
  localNoticeIds = [],
  localNotices = false;
try { const saved=JSON.parse(localStorage.getItem("si-read-alerts")||"[]"); if(Array.isArray(saved))readAlerts=saved.filter(x=>typeof x==="string").slice(-500); } catch(e) {}
try { localNotices=localStorage.getItem("si-local-notices")==="yes"; const v=JSON.parse(localStorage.getItem("si-notified")||"[]"); if(Array.isArray(v))localNoticeIds=v.filter(x=>typeof x==="string").slice(-500); } catch(e) {}
const tabs = ["Proyección", "Mitades y cuartos", "Jugadores", "Equipos", "Líderes"];
function player(p) {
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
          ["Defensiva", av.defense, hv.defense, -1],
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
  const p = g.players || [];
  return p.length
    ? `<div class="players">${p.map(player).join("")}</div>`
    : "<small>Sin jugadores verificados. La falta de reportes no confirma disponibilidad.</small>";
}
function performance(a) {
  const labels = {
    efficiency: "Eficiencia",
    recent: "Forma",
    ridge: "Regresión",
    elo: "Elo",
  };
  const blocks = [
    [a.backtest, "2025–26"],
    [a.current, "2026–27"],
  ]
    .map(([models, year]) => {
      if (!models) return "";
      return `<section class="panel"><h2>Prueba histórica · ${year}</h2>${Object.entries(
        labels,
      )
        .map(([k, label]) => {
          const m = models[k],
            rate = (m.accuracy * 100).toFixed(1);
          return `<p>${label} · ${rate}% (${m.n} partidos)<br><progress aria-label="${label}" value="${rate}" max="100"></progress> ${m.total_error != null ? "<br>MAE margen / total: " + m.margin_error + " / " + m.total_error : ""}</p>`;
        })
        .join(
          "",
        )}<small>Simulación retrospectiva sin calibrar. Solo partidos con al menos 10 previos por equipo. Se omiten empates de pronóstico del acierto.</small></section>`;
    })
    .join("");
  return `<section class="panel"><h2>Auditoría · primera versión prepartido</h2><div class="tiles">${tile("Evaluados", a.n || 0)}${tile("Ganador", pct(a.winner_accuracy))}${tile("MAE total", fmt(a.total_mae))}${tile("MAE margen", fmt(a.margin_mae))}${tile("Brier local", fmt(a.brier))}${tile("Residuos", fmt(a.residual_n))}</div>${(a.history || []).map((r) => `<p>${esc(r.tip.slice(0, 10))} · ${r.teams.map(code).map(esc).join(" – ")} · ${r.versions} versiones<br>Proyección ${r.projected.join(" – ")} · Final ${r.actual.join(" – ")}</p>`).join("")}<p>Sin ejecución de apuestas. Las pruebas históricas se muestran aparte.</p></section>${marketAudit(a)}${validationPanel(a)}${blocks}<section class="panel"><h2>NBA · por porcentaje de victorias</h2><small>Corte ${esc(data.through)} · sin desempates oficiales</small>${(data.standings || []).map((t, i) => `<p>${i + 1}. ${esc(t.name)} · ${t.wins}–${t.n - t.wins} · ${signed(t.diff)} pts</p>`).join("")}</section>`;
}
function details(g) {
  const m = g.other_margins;
  return (
    (m
      ? `<section class="panel"><h2>Contraste de modelos</h2><p>Margen local en puntos · Regresión ${signed(g.margin)} · Eficiencia ${signed(m.efficiency)} · Forma ${signed(m.recent)}.</p><p>Diferencia Elo local: ${signed(m.elo_difference)} unidades. Intervalo del margen al 80%: ${g.distribution.margin_range80.join(" a ")}.</p></section>`
      : "") +
    g.details
      .map((x) => {
        const r = x.ratings;
        return `<section class="panel"><h2>${esc(x.team)}</h2>${x.windows.map((w) => `<p>Últimos ${w.n} · ${w.wins}–${w.n - w.wins} · ${w.pf} a favor / ${w.pa} en contra</p>`).join("")}<p>Últimos diez · Net ${signed(r.net)} · eFG ${pct(r.efg)} · TS ${pct(r.ts)} · triples ${pct(r.three)} · pérdidas ${pct(r.tov)} · rebote ofensivo ${pct(r.orb)}. Ritmo estimado con ${r.pace_n} partidos.</p><p>En esta condición de localía: ${x.venue.wins}–${x.venue.n - x.venue.wins}. Cambio de diferencial entre bloques de 5: ${signed(x.trend)}. Victorias de rivales de temporada: ${(x.opposition * 100).toFixed(1)}%.</p></section>`;
      })
      .join("")
  );
}
const nbaDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
let rollover, visibleToday = nbaDay.format(Date.now());
function upcoming(now) {
  const oldGame = data.games[selected];
  const current = oldGame?.id;
  const newDay = nbaDay.format(now);
  const rolloverDay = newDay !== visibleToday && oldGame?.date === visibleToday;
  visibleToday = newDay;
  data.games.sort((a, b) => Date.parse(a.tip) - Date.parse(b.tip));
  const index = data.games.findIndex((g) => g.id === current);
  if (index < 0) tab = 0;
  const todayIndex = data.games.findIndex((g) => g.date === nbaDay.format(now));
  const futureIndex = data.games.findIndex((g) => Date.parse(g.tip) > now);
  selected = rolloverDay && todayIndex >= 0 ? todayIndex : index >= 0 ? index : todayIndex >= 0 ? todayIndex : Math.max(0, futureIndex);
  clearTimeout(rollover);
  const next = Date.parse(data.games.find((g) => Date.parse(g.tip) > now)?.tip);
  if (Number.isFinite(next))
    rollover = setTimeout(draw, Math.min(next - now + 50, 2147483647));
}

function noticeSettings(){
  const supported="Notification" in window && "serviceWorker" in navigator;
  return '<section class="panel"><h2>Avisos en el dispositivo</h2><p>'+(!supported?'Este navegador no admite avisos locales.':localNotices?'Avisos locales activados.':'Avisos locales desactivados.')+'</p>'+(supported?'<button class="alert-read" data-notices="1">'+(localNotices?"Desactivar avisos":"Activar avisos")+'</button>':'')+'<small>Requiere tu permiso. Solo emite novedades verificadas mientras la aplicación está abierta; no es push en segundo plano.</small></section>';
}
async function toggleNotices(){
  if(localNotices){localNotices=false;}
  else if("Notification" in window && "serviceWorker" in navigator){
    try {
      localNotices=(await Notification.requestPermission())==="granted";
      if(localNotices)localNoticeIds=verifiedAlerts(contextData,data.games).map(r=>r.id);
    }catch(e){localNotices=false;}
  }
  try {localStorage.setItem("si-local-notices",localNotices?"yes":"no");localStorage.setItem("si-notified",JSON.stringify(localNoticeIds));}catch(e){}
  draw();
}
async function notifyNew(){
  if(!localNotices||!("Notification" in window)||Notification.permission!=="granted"||!("serviceWorker" in navigator))return;
  try {
    const reg=await navigator.serviceWorker.getRegistration();
    if(!reg)return;
    const rows=verifiedAlerts(contextData,data.games);
    const fresh=rows.filter(r=>!localNoticeIds.includes(r.id)&&Date.now()-r.stamp<=60*60000);
    if(fresh.length)await reg.showNotification("Sport Intelligence · "+fresh.length+" novedad"+(fresh.length===1?"":"es"),{body:fresh.length===1?fresh[0].title+" · "+fresh[0].message:"Consulta el centro de alertas para ver los cambios de disponibilidad y resultados.",tag:"si-sports-update"});
    localNoticeIds=[...new Set([...localNoticeIds,...rows.map(r=>r.id)])].slice(-500);
    localStorage.setItem("si-notified",JSON.stringify(localNoticeIds));
  }catch(e){}
}

function draw() {
  const openKeys=new Set([...document.querySelectorAll("details[data-keep][open]")].map(x=>x.dataset.keep));
  const chartChoices=new Map([...document.querySelectorAll(".profile-card[data-keep] .player-chart-select")].map(x=>[x.closest(".profile-card").dataset.keep,x.value]));
  const now = Date.now();
  upcoming(now);
  const expired =
    data.origin && now - Date.parse(data.origin.published) > 48 * 3600000;
  const today = nbaDay.format(now);
  const date = data.games[selected]?.date;
  const count = data.games.filter((g) => g.date === date).length;
  const unread=verifiedAlerts(contextData,data.games,now).filter(x=>!readAlerts.includes(x.id)).length;
  const bell=$("alert-bell"), countBadge=$("bell-count");
  if(bell&&countBadge){countBadge.hidden=!unread;countBadge.textContent=unread>99?"99+":String(unread);bell.setAttribute("aria-label",unread?"Alertas: "+unread+" sin leer":"Alertas: ninguna sin leer");bell.title=bell.getAttribute("aria-label");}
  $("status").textContent = stale
    ? "Sin conexión"
    : !data.origin
      ? "Cargando…"
      : !date
        ? "Sin partidos"
        : expired
          ? "Datos antiguos"
          : page !== "dashboard" || sport !== "NBA"
            ? "NBA · ET"
            : `${date === today ? "Hoy" : date < today ? "Historial" : "Próximos"} · ${count} ${count === 1 ? "juego" : "juegos"}`;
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
  $("schedule").hidden = !date || page !== "dashboard" || sport !== "NBA";
  if (page !== "dashboard") {
    if(page==="statistics") { $("other").innerHTML=siExplorer(data,centerState); return; }
    if(page==="standings") { $("other").innerHTML=standingsPage(data); return; }
    if(page==="alerts") { $("other").innerHTML=alertPanel(verifiedAlerts(contextData,data.games,now),readAlerts,alertFilter) + noticeSettings(); return; }
    let a = data.audit || {};
    $("other").innerHTML =
      page === "audit"
        ? calibrationPanel(a) + memoryOverview(memoryData) + manualSlatePanel(manualStatus,date) + contextAudit(data.games, contextData, data.updated) + performance(a)
        : contextSources(contextData) + `<section class="panel"><h2>Fuentes y calidad de datos</h2><p>Procesado: ${esc(data.updated)} · Antigüedad de la fuente: ${data.origin ? Math.max(0, Math.floor((Date.now() - Date.parse(data.origin.published)) / 3600000)) : "—"} h.</p><a class="source" href="https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores">Kaggle · Eoin A. Moore</a>${Object.entries(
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
        `<option ${x === day ? "selected" : ""} value="${esc(x)}">${esc(x ? x.slice(5).split("-").reverse().join("/") + " ET" : "Sin fecha")}</option>`,
    )
    .join("");
  $("fixture").innerHTML = data.games
    .map((x, i) =>
      x.date === day
        ? `<option value="${i}" ${selected === i ? "selected" : ""}>${esc(code(x.away))} · ${esc(code(x.home))}${fixtureMark(x, contextData, data.updated, now)}</option>`
        : "",
    )
    .join("");
  let g = data.games[selected];
  if (!g) {
    $("game").innerHTML =
      '<section class="panel empty">No hay partidos disponibles en el registro.</section>';
    return;
  }
  if(!showMatch){ $("game").innerHTML=compactSlate(data,contextData,day,now,stale||expired,slateFilter,slateQuery); return; }
  const archived = Date.parse(g.tip) <= now;
  if (archived) g = { ...g, snapshot_at: g.snapshot_at || data.updated };
  g = overlayContext(g, contextData);
  if ((expired || stale) && !archived)
    g = {
      ...g,
      home_points: null,
      away_points: null,
      margin: null,
      total: null,
      distribution: null,
      other_margins: null,
      summary: "Copia sin actualizar. Sin señal.",
    };
  const review = reviewState(g,now);
  let d = g.distribution || {},
    m = freshMarkets(g),
    a = d.away_win,
    h = d.home_win,
    lead =
      g.margin == null || g.margin === 0
        ? null
        : g.margin > 0
          ? g.home
          : g.away,
    p = lead == null ? null : lead === g.home ? h : a;
  let hero = `<section class="hero"><div class="hero-label"><i class="art nba"></i> NBA ${!data.demo && g.tip ? esc(new Date(g.tip).toLocaleTimeString("es", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" })) + " ET" : ""}</div><div class="matchup"><div class="team">${logo(g.away)}<b>${esc(short(g.away))}</b><small>${esc(g.away_record)}</small></div><div class="versus">VS</div><div class="team">${logo(g.home)}<b>${esc(short(g.home))}</b><small>${esc(g.home_record)}</small></div></div><div class="hero-stats"><div><small>Marcador<br>proyectado</small><div class="hero-score"><${lead === g.away ? "em" : "span"}>${fmt(g.away_points == null ? null : Math.round(g.away_points))}</${lead === g.away ? "em" : "span"}>–<${lead === g.home ? "em" : "span"}>${fmt(g.home_points == null ? null : Math.round(g.home_points))}</${lead === g.home ? "em" : "span"}></div></div><div><small>${!archived && review.state!=="base" ? "Favorito base · "+(review.state==="review"?"revisión":"provisional") : "Ganador proyectado"}</small><div class="winner">${lead ? (!archived && review.state!=="base" ? "" : "🏆 ") + esc(short(lead)) : "Sin señal"}</div></div><div><small>Prob. prepartido</small><div class="ring" style="--p:${clamp(p)}%"><span>${pct(p == null ? null : Math.round(p))}</span></div></div></div><div class="hero-footer"><span>Total: <strong>${g.total == null ? "—" : numberES(g.total)}</strong></span><span>${m.total != null ? "Línea: <strong>" + numberES(m.total) + "</strong>" : "Proyección SI"}</span><span>${lead ? esc(code(lead)) + " por <b>" + numberES(Math.abs(g.margin)) + "</b>" : "Sin margen"}</span></div></section>`;
  let content = "";
  const wrap=(key,label,html)=>compactSection(g.id+"-"+key,label,html);
  if(tab===0){
    content=siProjection(g,now,stale||expired,siView)+wrap("arguments","Fundamentos del análisis",explainPanel(g,memoryData,now))+wrap("market","Líneas y referencias",marketsPanel(g)+marketHistoryPanel(g))
      +wrap("context","Disponibilidad y actualización",scanPanel(g,scanStatus)+contextPanel(g))
      +wrap("impact","Impacto de bajas",injuryStudyPanel(g,now))
      +wrap("news","Noticias y fuentes externas",newsPanel(g,newsData,now))
      +wrap("compare","Comparativa de equipos",'<section class="panel">'+compare(g)+(g.away_advanced_stale||g.home_advanced_stale?'<small>Estadísticas avanzadas con corte anterior.</small>':"")+'<small>Por 100 posesiones estimadas / ritmo.</small></section>');
  }
  if(tab===1){content=periodHistoryPanel(g,memoryData,now);}
  if(tab===3){
    content='<section class="panel"><h2>Comparativa de equipos</h2>'+compare(g)+'<p>Descanso visitante / local: '+fmt(g.away_form?.rest)+' / '+fmt(g.home_form?.rest)+' días.</p></section>'
      +recentComparison(g)+headToHeadPanel(g,data,memoryData,contextData,now)

      +wrap("range","Rango de puntos y marcador",'<section class="panel"><div class="tiles">'+tile("Límite inferior",fmt(d.total_range80?.[0]))+tile("Límite superior",fmt(d.total_range80?.[1]))+'</div><small>Intervalo central 80%, si hay suficientes residuos. No calibrado.</small><p>'+esc(g.away)+' '+fmt(g.away_points)+' · '+esc(g.home)+' '+fmt(g.home_points)+'</p></section>')
      +wrap("memory","Memoria deportiva",memoryPanel(g,memoryData,now,data.through,data.memory_added||[]))
      +wrap("models","Modelos y evidencia",evidence(g))
      +wrap("details","Estadísticas detalladas",details(g));
  }
  if(tab===2){
    content=siLineup(g)+siPlayerTable(g)+wrap("profiles","Perfiles y gráficos individuales",playerProfilesPanel(g,now))
      +wrap("injuries","Disponibilidad oficial",contextPanel(g,true))
      +wrap("individual","Impacto y registros individuales",playersPanel(g))
      +wrap("rotation","Rotaciones anteriores",rotation(g));
    if(!(g.home_profiles?.length||g.away_profiles?.length))content='<section class="panel"><h2>Jugadores clave</h2>'+people(g)+'</section>'+content;
  }
  if(tab===4)content=siLeaders(g);
  $("game").innerHTML =
    '<button class="match-back" data-back-slate="1">‹ Volver a la jornada</button>' + siMatchHeader(g,now) + (archived ? resultPanel(g) : "") +
    `<nav class="tabs" aria-label="Detalle del partido">${tabs.map((x, i) => `<button data-tab="${i}" class="${i === tab ? "active" : ""}" aria-pressed="${i === tab}">${x}</button>`).join("")}</nav>` +
    content + (archived ? "" : qualityPanel(evidenceQuality(g,data.updated,now,stale||expired))) + (archived ? wrap("manual","Verificación del marcador",manualSlatePanel(manualStatus,day)) : tab!==0 ? wrap("scan","Actualización de fuentes",scanPanel(g,scanStatus)) : "") + (tab===0 ? wrap("day","Otros partidos de la jornada",qualityList(data.games,contextData,data.updated,day,now,minimumQuality,stale||expired)) : "");
  document.querySelectorAll("details[data-keep]").forEach(el=>{if(openKeys.has(el.dataset.keep))el.open=true;});
  document.querySelectorAll(".profile-card[data-keep] .player-chart-select").forEach(el=>{const v=chartChoices.get(el.closest(".profile-card").dataset.keep);if(v&&[...el.options].some(o=>o.value===v)){el.value=v;setPlayerChart(el);}});
}
$("day").onchange = (e) => {
  selected = Math.max(
    0,
    data.games.findIndex((x) => x.date === e.target.value),
  );
  showMatch = false;
  tab = 0;
  draw();
};
$("fixture").onchange = (e) => {
  selected = Number(e.target.value);
  showMatch = true;
  tab = 0;
  draw();
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if(b.dataset.centerMode){centerState.mode=b.dataset.centerMode;centerState.profile="";centerState.query="";centerState.compareA="";centerState.compareB="";draw();return;}
  if(b.dataset.centerView){centerState.view=b.dataset.centerView;centerState.profile="";draw();return;}
  if(b.dataset.centerProfile){centerState.profile=b.dataset.centerProfile;centerState.profileTab="overview";draw();window.scrollTo(0,0);return;}
  if(b.dataset.centerBack){centerState.profile="";draw();return;}
  if(b.dataset.centerProfileTab){centerState.profileTab=b.dataset.centerProfileTab;draw();return;}
  if(b.dataset.centerClear){centerState.compare=[];draw();return;}
  if(b.dataset.centerPlayer){const id=b.dataset.centerPlayer;centerState.compare=centerState.compare.includes(id)?centerState.compare.filter(x=>x!==id):[...centerState.compare.slice(-1),id];draw();return;}
  if(b.dataset.slateFilter){slateFilter=b.dataset.slateFilter;draw();return;}
  if(b.dataset.siView){siView=b.dataset.siView;draw();return;}
  if(b.dataset.backSlate){showMatch=false;tab=0;draw();window.scrollTo(0,0);return;}
  if(b.dataset.slateDay){const i=data.games.findIndex(g=>g.date===b.dataset.slateDay);if(i>=0){selected=i;showMatch=false;tab=0;draw();}return;}
  if(b.dataset.openMatch!=null){const i=Number(b.dataset.openMatch);if(data.games[i]){selected=i;showMatch=true;page="dashboard";tab=0;draw();window.scrollTo(0,0);}return;}
  if(b.dataset.notices) { toggleNotices(); } else if(b.dataset.readAlert || b.dataset.readAll) {
    const ids=b.dataset.readAll?verifiedAlerts(contextData,data.games).map(x=>x.id):[b.dataset.readAlert];
    readAlerts=[...new Set([...readAlerts,...ids])].slice(-500);
    try {localStorage.setItem("si-read-alerts",JSON.stringify(readAlerts));} catch(e) {}
    draw();
  } else if (b.dataset.sport) {
    sport = b.dataset.sport;
    showMatch = false;
    page = "dashboard";
    tab = 0;
    draw();
  } else if (b.dataset.game != null) {
    selected = Number(b.dataset.game);
    showMatch = true;
    tab = 0;
    page = "dashboard";
    draw();
  } else if (b.dataset.tab != null) {
    tab = Number(b.dataset.tab);
    draw();
    if(b.classList.contains("all-players"))document.querySelector(".player-hub")?.scrollIntoView({block:"start",behavior:"auto"});
    document
      .querySelector('[data-tab="' + tab + '"]')
      .focus({ preventScroll: true });
  } else if (b.dataset.page) {
    page = b.dataset.page;
    if(page==="dashboard")showMatch=false;
    draw();
    window.scrollTo(0,0);
  }
});
function setPlayerChart(el){el.closest(".profile-chart").querySelectorAll("[data-series]").forEach(x=>x.hidden=x.dataset.series!==el.value);}
document.addEventListener("change",e=>{if(e.target.id==="slate-query"){slateQuery=e.target.value;draw();return;}const fields={"center-window":"window","center-club":"club","center-metric":"metric","center-team-metric":"teamMetric","center-query":"query","center-compare-a":"compareA","center-compare-b":"compareB"};if(fields[e.target.id]){centerState[fields[e.target.id]]=e.target.value;draw();return;}if(e.target.matches(".player-chart-select")){setPlayerChart(e.target);}else if(e.target.id==="quality-filter"){minimumQuality=Number(e.target.value)||1;draw();}else if(e.target.id==="alert-filter"){alertFilter=e.target.value;draw();}});
$("sources").onclick = () => {
  page = "sources";
  draw();
};

async function refreshPregame(cards,day){
  const controller=new AbortController();
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("Tiempo límite"));},15000);});
  const stamp=()=>Date.now();
  // Fetch latest published source from the repository, even before Pages finishes deploying.
  const latest=fetch("https://raw.githubusercontent.com/informe041/sport-intelligence/main/site/context.json",{cache:"no-store",credentials:"omit",signal:controller.signal}).then(async r=>{
    if(!r.ok)throw Error("Registro no disponible");
    const c=await r.json();
    if(c.schema!==1||!c.games||!Number.isFinite(Date.parse(c.updated)))throw Error("Registro inválido");
    if(!serverContext.updated||Date.parse(c.updated)>Date.parse(serverContext.updated))serverContext=c;
    return true;
  });
  const direct=scanOfficial(cards,controller.signal);
  try{
    const [published,live]=await Promise.race([Promise.allSettled([latest,direct]),deadline]);
    if(live.status==="fulfilled"){
      let count=0;
      for(const [id,record] of Object.entries(live.value)){
        if(Date.parse(record.tip)<=stamp())continue;
        const prior=mergeSlate(serverContext,manualContext).games[id];
        if(prior?.injuries && Date.parse(prior.injuries.report)>Date.parse(record.injuries.report))continue;
        const current=manualContext.games[id]||{};
        const delta=reportChanges(prior?.injuries,record.injuries,record.injuries.observed);
        manualContext.games[id]={...current,...record,changes:[...(current.changes||[]),...delta].slice(-40)};
        count++;
      }
      scanStatus={day,at:stamp(),message:"Consulta directa NBA: "+count+" encuentros con reporte reconocido. "+cards.length+" encuentros próximos en la jornada."};
    }else{
      scanStatus={day,at:stamp(),message:(published.status==="fulfilled"?"Registro automático más reciente consultado. ":"Se conserva el registro anterior. ")+"El navegador no pudo leer directamente el reporte NBA; no se confirma un escaneo nuevo."};
    }
  }catch(e){
    scanStatus={day,at:stamp(),message:"La consulta directa excedió el límite o no está disponible. Se usa el último reporte automático con su hora real."};
  }finally{
    clearTimeout(timer);controller.abort();contextData=mergeSlate(serverContext,manualContext);
  }
}

async function load(manual=false) {
  if ($("refresh").disabled) return;
  $("refresh").disabled = true;
  const requestedDay = data.games[selected]?.date;
  if (manual) $("status").textContent = "Consultando contexto y resultados…";
  try {
    const cr = fetch("context.json", {cache:"no-store"}).then(async r => {
      if (!r.ok) return;
      const c = await r.json();
      if (c.schema === 1 && c.games && typeof c.games === "object" && (!serverContext.updated || Date.parse(c.updated)>=Date.parse(serverContext.updated))) serverContext = c;
      contextData = mergeSlate(serverContext,manualContext);
    }).catch(()=>{});
    const mr = fetch("memory.json",{cache:"no-store"}).then(async r=>{if(r.ok){const m=await r.json();if(m.schema===1&&m.games)memoryData=m;}}).catch(()=>{});
    const nr=fetch("news.json",{cache:"no-store"}).then(async r=>{if(r.ok){const x=await r.json();if(x.schema===1&&Array.isArray(x.items))newsData=x;}}).catch(()=>{});
    let r = await fetch("data.json", { cache: "no-store" });
    await Promise.all([cr,mr,nr]);
    if (!r.ok) throw Error("no data");
    let x = await r.json();
    if (
      x.schema !== 4 ||
      x.demo !== false ||
      !x.origin ||
      !Array.isArray(x.games) ||
      !x.games.length
    )
      throw Error("invalid");
    const firstToday = x.games.findIndex((g) => g.date === nbaDay.format(Date.now()));
    const firstFuture = x.games.findIndex((g) => Date.parse(g.tip) > Date.now());
    const first = firstToday >= 0 ? firstToday : firstFuture;
    const previous = data.games[selected]?.id;
    const same = x.games.findIndex(
      (g) => g.id === previous,
    );
    selected = same >= 0 ? same : Math.max(0, first);
    data = x;
    stale = false;
    selected = Math.min(selected, Math.max(0, data.games.length - 1));
  } catch (e) {
    stale = true;
  } finally {
    if (manual && sport === "NBA") {
      const day=requestedDay || data.games[selected]?.date;
      if(day) {
        const future=data.games.filter(g=>g.date===day&&Date.parse(g.tip)>Date.now());
        const pregameTask=future.length?refreshPregame(future,day):Promise.resolve();
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),12000);
        try {
          const response=await fetch(slateUrl(day),{cache:"no-store",signal:controller.signal,credentials:"omit"});
          if(!response.ok) throw Error("Fuente no disponible");
          const records=slateRecords(await response.json(),data.games,day);
          const values=Object.values(records), finals=values.filter(x=>x.result).length;
          for(const [id,record] of Object.entries(records)) {
            const prior=manualContext.games[id];
            if(prior?.result && !record.result) continue;
            manualContext.games[id]={...prior,...record};
          }
          contextData=mergeSlate(serverContext,manualContext);
          manualStatus={day,at:Date.now(),message:values.length?`${finals} finales y ${values.length-finals} estados programados/en juego recibidos; ${data.games.filter(g=>g.date===day).length} fichas en esta jornada.`:"No hubo coincidencias verificables. Se conserva el último registro."};
        } catch(e) {
          manualStatus={day,at:Date.now(),message:"No se pudo consultar la fuente directa. Se conserva el último resultado registrado; puedes comprobarlo en Google."};
        } finally { clearTimeout(timeout); }
        await pregameTask;
      }
    }
    $("refresh").disabled = false;
    draw();
    notifyNew();
  }
}
$("refresh").onclick = () => load(true);
draw();
load();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !document.activeElement.matches("input,select"))
    load();
});
setInterval(() => {
  if (!document.hidden && !document.activeElement.matches("input,select"))
    load();
}, 5 * 60000);
if ("serviceWorker" in navigator && location.protocol.startsWith("http"))
  navigator.serviceWorker.register("./sw.js").catch(() => {});
