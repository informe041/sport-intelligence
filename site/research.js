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
  const referenceTime = g.snapshot_at ? Date.parse(g.snapshot_at) : Date.now();
  for (const key of ["totals", "spreads", "h2h"]) {
    const q = g.market?.[key];
    if (
      q &&
      Date.parse(q.published) <= referenceTime &&
      referenceTime - Date.parse(q.published) <= 2 * 3600000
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
    return `<section class="panel"><h2>Previa del encuentro</h2><p>${esc(g.summary)}</p><small>Sin distribución histórica conservada o proyección disponible.</small></section>`;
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

function resultDirection(first, second, actual) {
  if (!Number.isFinite(first) || !Number.isFinite(second) || first === second)
    return "Sin señal";
  if (actual === 0) return "Empate";
  return actual * (first - second) > 0 ? "Acertado" : "Fallado";
}
function resultRow(label, detail, status, styleClass = null) {
  const cls = styleClass ?? (status === "Acertado" || status === "Dentro del rango" || status === "Cumplido" ? "good" :
    status === "Fallado" || status === "Fuera del rango" || status === "No cumplido" ? "bad" : "neutral");
  return `<div class="result-row"><div><b>${esc(label)}</b><small>${esc(detail)}</small></div><strong class="${cls}">${cls === "good" ? "✓ " : cls === "bad" ? "✗ " : ""}${esc(status)}</strong></div>`;
}
function projectedMarginError(projected, actual) {
  // Measure the deviation from the projected favorite, not the home-team sign.
  const delta = (actual - projected) * Math.sign(projected);
  const magnitude = Math.round(Math.abs(projected === 0 ? actual : delta) * 10) / 10;
  const direction = projected === 0 || magnitude === 0 ? 0 : Math.sign(delta);
  return {
    label: (direction > 0 ? "+" : direction < 0 ? "−" : "") + numberES(magnitude) + " pts de error",
    styleClass: "margin-error-" + (direction > 0 ? "positive" : direction < 0 ? "negative" : "neutral"),
  };
}

/* Shared final-game audit: use only a time-stamped pregame forecast. */
function siFinalAudit(g){
 const r=g.result,tip=Date.parse(g.tip),snap=Date.parse(g.snapshot_at);
 if(g.contextConflict||r?.status!=="final"||!Number.isInteger(r.home)||!Number.isInteger(r.away)||r.home<=0||r.away<=0||r.home===r.away)return null;
 const valid=Number.isFinite(snap)&&Number.isFinite(tip)&&snap<tip;
 const total=r.home+r.away,margin=r.home-r.away,rows=[];
 const add=(name,detail,status)=>rows.push({name,detail,status});
 const favorite=g.margin>0?g.home:g.margin<0?g.away:null;
 if(valid&&Number.isFinite(g.margin)&&Number.isFinite(g.total)){
  const winner=margin>0?g.home:g.away;
  add("Ganador", (favorite||"Sin señal")+" · Real: "+winner,favorite?(favorite===winner?"Acertado":"Fallado"):"Sin señal");
  const m=freshMarkets(g);
  if(Array.isArray(g.hist?.total)&&g.hist.total.length){
   const line=Number.isFinite(m.total)?m.total:g.total,[a,,b]=scenarioRates(g.hist.total,line);
   add("Puntos totales",(a>b?"Más de ":a<b?"Menos de ":"Sin señal · ")+numberES(line)+" · Real: "+total,resultDirection(a,b,total-line));
  }
  if(Number.isFinite(m.home_spread)&&g.hist?.margin?.length){
   const [a,,b]=scenarioRates(g.hist.margin,-m.home_spread);
   add("Hándicap histórico",(a>b?g.home:a<b?g.away:"Sin señal")+" · Línea local "+signed(m.home_spread),resultDirection(a,b,margin+m.home_spread));
  }else if(favorite){
   const target=Math.floor(Math.abs(g.margin))+1;
   add("Margen de referencia SI",favorite+" por "+target+" o más · Real: "+winner+" por "+Math.abs(margin),margin*Math.sign(g.margin)>=target?"Cumplido":"No cumplido");
  }
 }
 const hit=rows.filter(x=>["Acertado","Cumplido"].includes(x.status)).length,miss=rows.filter(x=>["Fallado","No cumplido"].includes(x.status)).length;
 return {valid,rows,hit,miss,neutral:rows.length-hit-miss,total,margin,totalError:valid&&Number.isFinite(g.total)?Math.abs(total-g.total):null,marginError:valid&&Number.isFinite(g.margin)?Math.abs(margin-g.margin):null};
}
function siAuditSummary(a){
 if(!a)return "";
 const n=a.hit+a.miss;
 return '<div class="si-audit-count"><div><small>Acertados</small><b class="si-positive">'+a.hit+'</b></div><div><small>Fallados</small><b class="si-negative">'+a.miss+'</b></div><div><small>% de error</small><b class="si-negative">'+(n?numberES(100*a.miss/n)+"%":"—")+'</b></div></div><small>'+n+' indicadores evaluables · '+a.neutral+' sin señal / empate. No incluye rangos ni errores de puntos.</small>';
}
function siMemoryContext(memory){
 const games={};
 for(const [id,g] of Object.entries(memory?.games||{})){
  const r=g.result;
  if(g.conflict||r?.status!=="final"||!Number.isInteger(r.home)||!Number.isInteger(r.away)||r.home<=0||r.away<=0||r.home===r.away||!(Date.parse(r.verified_at)>=Date.parse(g.tip)))continue;
  games[id]={tip:g.tip,home:g.home,away:g.away,date:g.date,result:r,details:g.details};
 }
 return {games};
}

function siSimpleFinal(g){
 const a=siFinalAudit(g);
 if(!a)return resultPanel(g);
 const r=g.result;
 const winner=r.home>r.away?g.home:g.away;
 return '<section class="panel result-card si-simple-final"><h2>✓ Partido finalizado</h2><div class="result-score"><span>'+esc(g.away)+'</span><strong>'+r.away+' – '+r.home+'</strong><span>'+esc(g.home)+'</span></div><p>Ganador real: <b>'+esc(winner)+'</b> · Total real: <b>'+a.total+'</b></p>'+siAuditSummary(a)+(a.rows.length?a.rows.map(x=>resultRow(x.name,x.detail,x.status)).join(""):'<p>Sin pronóstico previo verificable.</p>')+(a.marginError!==null?'<p>Desviación del margen: <b>'+numberES(a.marginError)+' puntos</b> · Error del total: <b>'+numberES(a.totalError)+' puntos</b></p>':"")+'<small>Fuente: '+esc(r.source||"Registro verificado")+'</small></section>'+compactSection(g.id+"-audit-full","Ver auditoría completa",resultPanel(g));
}
function resultPanel(g) {
  const valid = Date.parse(g.snapshot_at) < Date.parse(g.tip);
  const stamp = valid ? new Date(g.snapshot_at).toLocaleString("es-ES", {
    timeZone: "America/New_York", day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"
  }) + " ET" : "sin hora prepartido verificable";
  const notice = `<small>Última ficha conservada antes del inicio: ${esc(stamp)}. No es una recomendación vigente.${g.archive_partial ? " Registro parcial." : ""}</small>`;
  const r = g.result;
  if (g.contextConflict) return `<section class="panel result-card"><h2>⚠ Resultado en revisión</h2><p>Las fuentes discrepan. No se contabiliza un acierto ni un fallo hasta aclarar el marcador.</p>${notice}</section>`;
  if (r?.status !== "final" || !Number.isFinite(r.home) || !Number.isFinite(r.away))
    { const l=g.context?.live; if(l?.status==="live" && Date.now()-Date.parse(l.source_updated)<=15*60000) return `<section class="panel result-card"><h2>● Partido en juego · ${esc(l.detail)}</h2><div class="result-score"><span>${esc(g.away)}</span><strong>${l.away} – ${l.home}</strong><span>${esc(g.home)}</span></div><p>Resultado provisional · ${esc(l.source)}. No se califica hasta el final.</p>${notice}</section>`; return `<section class="panel result-card"><h2>◷ Hora de inicio alcanzada</h2><p>Pronóstico cerrado. Resultado final pendiente de verificación.</p>${notice}</section>`; }
  const total = r.home + r.away, margin = r.home - r.away;
  let rows = "";
  if (valid && Number.isFinite(g.margin) && Number.isFinite(g.total)) {
    const winner = margin > 0 ? g.home : margin < 0 ? g.away : "Empate";
    const predicted = g.margin > 0 ? g.home : g.margin < 0 ? g.away : "Sin señal";
    rows += resultRow("Ganador", predicted + " · Real: " + winner,
      g.margin === 0 || margin === 0 ? "Sin señal" : g.margin * margin > 0 ? "Acertado" : "Fallado");
    const range = g.distribution?.total_range80;
    if (Array.isArray(range) && range.length === 2)
      rows += resultRow("Rango de puntos (80%)", range.map(numberES).join("–") + " · Real: " + total,
        total >= range[0] && total <= range[1] ? "Dentro del rango" : "Fuera del rango");
    const marginRange = g.distribution?.margin_range80;
    if (Array.isArray(marginRange) && marginRange.length===2 && marginRange.every(Number.isFinite))
      rows += resultRow("Rango del margen local (80%)", marginRange.map(signed).join(" a ")+" · Real: "+signed(margin),
        margin>=marginRange[0] && margin<=marginRange[1] ? "Dentro del rango" : "Fuera del rango");
    const marginError = projectedMarginError(g.margin, margin);
    rows += resultRow("Diferencia proyectada", (predicted==="Sin señal" ? "Sin favorito · error absoluto" : predicted+" por "+numberES(Math.abs(g.margin))+" · Real: "+winner+" por "+Math.abs(margin)),
      marginError.label, marginError.styleClass);
    const m = freshMarkets(g);
    if (g.hist?.total?.length) {
      const line = m.totals?.point ?? g.total;
      const [above,,below] = scenarioRates(g.hist.total, line);
      const direction = above > below ? "Alta" : above < below ? "Baja" : "Sin señal";
      rows += resultRow(m.totals ? "Alta / baja · línea histórica" : "Alta / baja · referencia SI",
        direction + " de " + numberES(line) + " · Real: " + total,
        resultDirection(above, below, total-line));
    } else rows += resultRow("Alta / baja", "Distribución original no conservada", "No evaluable");
    if (m.spreads && g.hist?.margin?.length) {
      const [home,,away] = scenarioRates(g.hist.margin, -m.spreads.point);
      rows += resultRow("Hándicap · línea histórica",
        (home > away ? g.home : home < away ? g.away : "Sin señal") + " · Línea local " + signed(m.spreads.point),
        resultDirection(home, away, margin+m.spreads.point));
    } else if (g.margin !== 0) {
      const target = Math.floor(Math.abs(g.margin))+1;
      const achieved = margin*Math.sign(g.margin)>=target;
      rows += resultRow("Margen de referencia SI", predicted+" por "+target+" o más · Real: "+winner+" por "+Math.abs(margin),
        achieved ? "Cumplido" : "No cumplido");
    }
  }
  return `<section class="panel result-card"><h2>✓ Partido finalizado</h2>
    <div class="result-score"><span>${esc(g.away)}</span><strong>${r.away} – ${r.home}</strong><span>${esc(g.home)}</span></div>
    <p>Total real: <b>${total}</b>${valid && Number.isFinite(g.total) ? " · Proyección: " + numberES(g.total) + " · Error: " + numberES(Math.abs(total-g.total)) : ""}</p>
    ${valid && Number.isFinite(g.margin) ? `<p>Margen local real: <b>${signed(margin)}</b> · Proyección: ${signed(g.margin)} · Error: ${numberES(Math.abs(margin-g.margin))}</p>` : ""}
    ${valid && pregameProbability(g)!=null ? `<p>Probabilidad prepartido del ganador proyectado: <b>${pct(pregameProbability(g))}</b> (estimación sin calibrar).</p>` : ""}
    ${siAuditSummary(siFinalAudit(g))}
    ${rows || "<p>No hay un pronóstico anterior al inicio verificable para evaluar.</p>"}
    ${valid ? teamErrorPanel(g,r) : ""}
    ${!freshMarkets(g).spreads ? '<small>Hándicap externo: no se archivó una línea antes del partido. El margen SI es una referencia estadística propia, no una cuota ni una línea de mercado.</small>' : ""}
    ${valid ? modelReviewPanel(g,margin) : ""}
    ${g.context?.details ? gameFlowPanel(g.context.details) : ""}
    ${notice}<small>Resultado: ${esc(r.source || "fuente registrada")} · La auditoría global usa la primera versión prepartido.</small></section>`;
}

function overlayContext(g, data) {
  const c = data.games?.[g.id];
  if (!c || c.tip !== g.tip || c.home !== g.home || c.away !== g.away) return g;
  const out = {...g, context:c};
  if(c.resultConflict) return {...out,contextConflict:true,result:null};
  const r = c.result;
  if (r?.status === "final" && Number.isInteger(r.home) && Number.isInteger(r.away) && r.home > 0 && r.away > 0 && r.home !== r.away) {
    if (g.result?.status === "final" && (g.result.home !== r.home || g.result.away !== r.away))
      return {...out, contextConflict:true, result:null};
    out.result = r;
  }
  return out;
}
function fixtureMark(g, data, stamp, now) {
  const x = overlayContext(g,data), r = x.result;
  if (r?.status === "final") {
    if (Date.parse(g.snapshot_at || stamp) < Date.parse(g.tip) && Number.isFinite(g.margin) && g.margin !== 0)
      return g.margin * (r.home-r.away) > 0 ? " ✓" : " ✗";
    return " · Final";
  }
  return x.contextConflict ? " ⚠" : x.context?.live?.status==="live" && now-Date.parse(x.context.live.source_updated)<=15*60000 ? " ●" : Date.parse(g.tip) <= now ? " ◷" : "";
}
function contextPanel(g, expanded=false) {
  const c = g.context || {}, i = c.injuries;
  const warnings = [];
  if (Number.isFinite(g.margin) && Math.abs(g.margin)<3) warnings.push("Margen estrecho: alta incertidumbre.");
  if (g.evidence && g.evidence.agree < g.evidence.models) warnings.push("Los modelos discrepan.");
  if (g.contextConflict) warnings.push("Las fuentes de resultados discrepan; pendiente de revisión.");
  const fresh = injuryFresh(g);
  if (!fresh) warnings.push("Sin reporte reciente de lesiones verificado.");
  const statuses = {Out:"Baja",Doubtful:"Dudoso",Questionable:"En duda",Probable:"Probable",Available:"Disponible"};
  const warnPlayers = (i?.key_players||[]).filter(p=>p.status==="Out"||p.status==="Doubtful"||p.status==="Questionable");
  if (fresh && warnPlayers.length) warnings.push("Jugador relevante afectado: " + warnPlayers.map(p=>p.name+" ("+(statuses[p.status]||p.status)+")").join(", ")+". Proyección base sin ajustar.");
  if (fresh && (i.clubs?.home?.status==="not_submitted"||i.clubs?.away?.status==="not_submitted"||!i.clubs?.home||!i.clubs?.away)) warnings.push("Reporte de equipos incompleto.");
  if (!expanded && !warnings.length && !(c.changes||[]).length) return "";
  let html = '<section class="panel result-card"><h2>Contexto y alertas</h2>'+(reviewRequired(g)?'<p class="warning"><b>Proyección bajo revisión</b></p>':"")+warnings.map(w=>'<p class="warning">⚠ '+esc(w)+'</p>').join("");
  if (i) {
    html += '<small>NBA · reporte '+esc(new Date(i.report).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET'+(!fresh?" · antiguo":"")+' · Observación independiente de la proyección original.</small>';
    if (expanded) for (const side of ["away","home"]) {
      const group=i.clubs?.[side];
      html += '<h2>'+esc(g[side])+'</h2>';
      if (!group || group.status==="not_submitted") html += '<p>Sin reporte confirmado.</p>';
      else if (group.status==="nothing_reported") html += '<p>Sin incidencias declaradas en este reporte.</p>';
      else html += (group.players||[]).map(p=>'<p><b>'+esc(p.name)+'</b> · '+esc(statuses[p.status]||p.status)+'<br><small>'+esc(p.reason)+'</small></p>').join("") || '<p>Sin filas verificadas.</p>';
    }
  }
  if ((c.changes||[]).length) html += '<details><summary>Cambios registrados ('+c.changes.length+')</summary>'+c.changes.slice().reverse().map(p=>'<p>'+esc(p.name)+': '+esc(statuses[p.before]||p.before)+' → '+esc(statuses[p.after]||p.after)+'<br><small>'+esc(new Date(p.observed).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET</small></p>').join("")+'</details>';
  html += '<small>Alertas informativas, no ajuste numérico por lesiones ni confirmación del quinteto.</small></section>';
  if (expanded && g.result?.players) html += '<section class="panel"><h2>Actuaciones del partido finalizado</h2>'+["away","home"].map(side=>'<h2>'+esc(g[side])+'</h2>'+((g.result.players[side]||[]).map(p=>'<p>'+esc(p.name)+' · '+esc(p.points)+' PTS · '+esc(p.rebounds??"—")+' REB · '+esc(p.assists??"—")+' AST</p>').join("")||"<p>Sin estadísticas verificadas.</p>")).join("")+'<small>Datos posteriores al encuentro: no modifican la proyección guardada.</small></section>';
  return html;
}
function contextAudit(games, context, stamp) {
  const rows = games.map(g=>overlayContext(g,context)).filter(g=>g.result?.status==="final" && Date.parse(g.snapshot_at||stamp)<Date.parse(g.tip) && Number.isFinite(g.margin) && Number.isFinite(g.total));
  if (!rows.length) return '<section class="panel"><h2>Auditoría rápida</h2><p>Sin finales verificados disponibles todavía.</p></section>';
  const dates=[...new Set(rows.map(g=>g.date))].sort().reverse();
  return '<section class="panel"><h2>Auditoría rápida · fichas originales</h2>'+dates.map(day=>{
    const group=rows.filter(g=>g.date===day);
    const hits=group.filter(g=>g.margin*(g.result.home-g.result.away)>0).length;
    const mae=group.reduce((sum,g)=>sum+Math.abs(g.result.home+g.result.away-g.total),0)/group.length;
    return '<details '+(day===dates[0]?"open":"")+'><summary>'+esc(day)+' · '+hits+'/'+group.length+' aciertos · MAE total '+numberES(mae)+'</summary>'+group.map(g=>resultRow(code(g.away)+' – '+code(g.home),g.result.away+' – '+g.result.home,g.margin===0?"Sin señal":g.margin*(g.result.home-g.result.away)>0?"Acertado":"Fallado")).join("")+'</details>';
  }).join("")+'<small>Solo finales verificados y proyecciones prepartido. No incluye rentabilidad ni líneas de apuestas.</small></section>';
}

function marketHistoryPanel(g) {
  const kinds={totals:"Total",spreads:"Hándicap",h2h:"Ganador"};
  const market=freshMarkets(g);
  const items=Object.keys(kinds).flatMap(k=>{
    const q=market[k];
    if(!q) return [];
    const movement=q.movement;
    const fmt=v=>Number.isFinite(v)?numberES(v):"—";
    const summary=movement?.n>1
      ? '<p>'+movement.n+' observaciones · variación de línea '+fmt(movement.line_span)+' pts</p><small>Variación de cuotas en la misma línea: '+(movement.price_span?movement.price_span.map(fmt).join(" / "):"muestra insuficiente")+'</small>'
      : '<p>Sin dos observaciones temporales comparables.</p>';
    const quotes=(q.comparables||[]).map(o=>'<p>'+esc(o.book)+' · '+(o.point==null?"":fmt(o.point)+" · ")+o.prices.map(v=>esc(v)).join(" / ")+'</p>').join("");
    return ['<details><summary>'+kinds[k]+' · '+esc(q.book)+'</summary>'+summary+quotes+'<small>Observaciones del proveedor; no implican un resultado ni una ventaja económica.</small></details>'];
  });
  return '<section class="panel"><h2>Historial de referencias</h2>'+(items.join("")||'<p>Sin referencias externas verificadas.</p>')+'<small>Las cuotas son decimales. La muestra no incluye operadores venezolanos verificados ni constituye un registro continuo.</small></section>';
}

function injuryFresh(g) {
  const i=g.context?.injuries;
  if (!i) return false;
  const report=Date.parse(i.report), observed=Date.parse(i.observed), tip=Date.parse(g.tip);
  const reference=g.snapshot_at?tip:Date.now();
  return Number.isFinite(report) && Number.isFinite(observed) && report<=observed && observed<tip &&
    observed<=reference && reference-report<=3*3600000;
}
function reviewRequired(g) {
  return !!g.contextConflict || (injuryFresh(g) && (g.context.injuries.key_players||[]).some(p=>["Out","Doubtful","Questionable"].includes(p.status)));
}
function contextSources(c) {
  const source=c.sources||{};
  return '<section class="panel"><h2>Contexto independiente</h2><p>Última consulta: '+esc(c.updated||"Pendiente")+'</p>'+Object.entries(source).map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join("")+'<a class="source" href="https://www.nba.com/players/injury-report">NBA · Reportes oficiales de disponibilidad</a><small>Consulta periódica, no tiempo real garantizado. Las fuentes sin datos verificados no se usan para ajustar cifras.</small></section>';
}

const SLATE_SOURCE = "Ball Exclusives · Data API";
const SLATE_BASE = "https://ballexclusives.com/wp-json/btl-data/v1/slate";
function slateUrl(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("Fecha inválida");
  return SLATE_BASE+"?league=nba&date="+day.replaceAll("-","");
}
function canonicalTeam(value) {
  const raw=String(value||"").toUpperCase();
  return ({SA:"SAS",NO:"NOP",GS:"GSW",NY:"NYK",UT:"UTA",UTAH:"UTA",PHO:"PHX",WSH:"WAS",BRK:"BKN"})[raw]||raw;
}
const ESPN_SCORE_BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";
function espnScoreUrl(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("Fecha inválida");
  return ESPN_SCORE_BASE+"?dates="+day.replaceAll("-","");
}
// ESPN JSON scoreboard (public, unofficial API). Its data has no guaranteed
// per-game publication time; the timestamp is explicitly the observation time.
function espnSlateRecords(payload,cards,day,observed,now=Date.now()){
  if(!Array.isArray(payload?.events)||!Number.isFinite(observed)||observed>now+60000||now-observed>180000)throw Error("Consulta ESPN no verificable");
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
  const games=payload.events.flatMap(e=>{
    const c=e.competitions?.length===1?e.competitions[0]:null, status=c?.status||e.status, type=status?.type;
    const tip=Date.parse(c?.date||e.date);
    if(!c||!Number.isFinite(tip)||date.format(tip)!==day||c.competitors?.length!==2||!type)return [];
    const team=side=>{
      const x=c.competitors.find(t=>t.homeAway===side);
      const score=x?.score;
      if(!x?.team?.abbreviation||!/^\d+$/.test(String(score??"")))return null;
      return {abbr:x.team.abbreviation,score:Number(score)};
    };
    const home=team("home"),away=team("away");
    if(!home||!away)return [];
    let state,detail;
    if(type.state==="post"&&type.completed===true&&/^STATUS_FINAL(?:_|$)/.test(type.name||"")){
      state="post";detail="Final";
    }else if(type.state==="in"&&type.completed!==true&&/^STATUS_(IN_PROGRESS|HALFTIME|END_PERIOD)$/.test(type.name||"")){
      state="in";detail=type.name==="STATUS_HALFTIME"?"Halftime":type.name==="STATUS_END_PERIOD"&&status.period>=1&&status.period<=4?"End Q"+status.period:
         Number.isInteger(status.period)&&status.period>=1&&status.period<=4?"Q"+status.period+" "+String(status.displayClock||""):status.period>4?"OT "+String(status.displayClock||""):String(type.shortDetail||"En juego");
    }else if(type.state==="pre"&&type.name==="STATUS_SCHEDULED"){state="pre";detail="Programado";}
    else return [];
    return [{home,away,start:new Date(tip).toISOString(),state,detail}];
  });
  return slateRecords({league:"nba",date:day.replaceAll("-",""),generated_at:new Date(observed).toISOString(),stale:false,games},cards,day,now,"ESPN · consulta de marcador",espnScoreUrl(day));
}
function slateRecords(payload, cards, day, now=Date.now(),source=SLATE_SOURCE,url=slateUrl(day)) {
  const stamp=Date.parse(payload.generated_at);
  if(payload.league!=="nba" || String(payload.date)!==day.replaceAll("-","") ||
      payload.stale!==false || !Number.isFinite(stamp) || stamp>now+60000 ||
      !Array.isArray(payload.games)) throw Error("Fuente no verificable o desactualizada");
  const result={};
  for(const g of cards.filter(g=>g.date===day)) {
    const tip=Date.parse(g.tip);
    const matched=payload.games.filter(r=>canonicalTeam(r.home?.abbr)===canonicalTeam(code(g.home)) &&
      canonicalTeam(r.away?.abbr)===canonicalTeam(code(g.away)) &&
      Number.isFinite(Date.parse(r.start)) && Math.abs(Date.parse(r.start)-tip)<=30*60000);
    if(matched.length!==1) continue;
    const r=matched[0],h=r.home.score,a=r.away.score;
    const record={date:day,tip:g.tip,home:g.home,away:g.away};
    const observed={source,url,verified_at:new Date(now).toISOString(),source_updated:payload.generated_at,...(source===SLATE_SOURCE?{}:{timestamp_kind:"observed"})};
    if(r.state==="post" && /^final\b/i.test(String(r.detail||"")) && tip<now && stamp>=tip &&
      Number.isInteger(h)&&Number.isInteger(a)&&h>0&&a>0&&h!==a) {
      record.result={...observed,status:"final",home:h,away:a};
    } else if(r.state==="in" && tip<=now && stamp>=tip && now-stamp<=180000 &&
      Number.isInteger(h)&&Number.isInteger(a)&&h>=0&&a>=0) {
      record.live={...observed,status:"live",home:h,away:a,detail:String(r.detail||"En juego").slice(0,100)};
    } else if(r.state==="pre" && tip>now) {
      record.live={...observed,status:"scheduled",detail:"Programado"};
    } else continue;
    result[g.id]=record;
  }
  return result;
}
function mergeSlate(server, manual) {
  const games={...(server.games||{})};
  for(const [id,m] of Object.entries(manual.games||{})) {
    const c=games[id];
    if(c && (c.tip!==m.tip || c.home!==m.home || c.away!==m.away)) continue;
    const record={...c,...m};
    if(c?.injuries && (!m.injuries || Date.parse(c.injuries.report)>=Date.parse(m.injuries.report))) {record.injuries=c.injuries;record.changes=c.changes||[];}
    else if(m.injuries) {record.changes=[...(c?.changes||[]),...(m.changes||[])].filter((v,i,a)=>a.findIndex(x=>x.name===v.name&&x.side===v.side&&x.before===v.before&&x.after===v.after&&x.observed===v.observed)===i).slice(-40);}
    // Never replace a fresher partial score with an older or scheduled snapshot.
    if(c?.live && (!m.live || Date.parse(c.live.source_updated)>Date.parse(m.live.source_updated)||
       c.live.status==="live"&&m.live.status!=="live"))record.live=c.live;
    if(c?.result?.status==="final") {
      if(m.result?.status==="final" && (c.result.home!==m.result.home || c.result.away!==m.result.away)) {
        record.result=null;record.resultConflict=true;
      } else record.result=c.result;
    }
    // Once a conflict is detected, do not silently clear it on another refresh.
    if(c?.resultConflict||m.resultConflict){record.result=null;record.resultConflict=true;}
    games[id]=record;
  }
  return {...server,games};
}
function manualSlatePanel(status, day) {
  if(!day) return "";
  const link="https://www.google.com/search?q="+encodeURIComponent("NBA resultados "+day);
  const current=status?.day===day?status:null;
  return '<section class="panel"><h2>Verificar resultados</h2><p>'+esc(current?.message||"Pulsa ↻ para consultar el marcador de esta fecha.")+'</p>'+
    (current?.at?'<small>Consulta: '+esc(new Date(current.at).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET</small>':'')+
    '<p><a class="source" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">Consultar resultados en Google</a></p><small>La consulta directa es experimental. Los finales se cotejan con la ficha previa; no se recalculan las probabilidades.</small></section>';
}
function pregameProbability(g) {
  if(!Number.isFinite(g.margin)||g.margin===0) return null;
  const p=g.margin>0?g.distribution?.home_win:g.distribution?.away_win;
  return Number.isFinite(p)&&p>=0&&p<=100?p:null;
}

function teamErrorPanel(g,r) {
  if(!Number.isFinite(g.away_points)||!Number.isFinite(g.home_points))return "";
  return '<details><summary>Desviación por equipo</summary>'+["away","home"].map(side=>
    '<p>'+esc(g[side])+': '+numberES(g[side+"_points"])+' previstos / '+r[side]+' reales · Error absoluto '+numberES(Math.abs(g[side+"_points"]-r[side]))+' pts</p>').join("")+'</details>';
}
function modelReviewPanel(g,margin) {
  const models=[["Regresión",g.margin],["Forma reciente",g.other_margins?.recent],["Eficiencia",g.other_margins?.efficiency],["Elo",g.other_margins?.elo_difference]].filter(x=>Number.isFinite(x[1])&&x[1]!==0);
  if(!models.length)return "";
  const hits=models.filter(x=>x[1]*margin>0).length;
  return '<details><summary>Contraste de modelos · '+hits+'/'+models.length+' direcciones acertadas</summary>'+models.map(([label,value])=>resultRow(label,value>0?g.home:g.away,value*margin>0?"Acertado":"Fallado")).join("")+'<small>Modelos correlacionados; no son pruebas independientes ni probabilidades calibradas.</small></details>';
}
function gameFlowPanel(d) {
  if(!d || !Array.isArray(d.periods)||!d.periods.length)return "";
  return '<details><summary>Marcador por períodos · datos del partido</summary>'+d.periods.map(p=>'<p>'+esc(p.period<=4?"Cuarto "+p.period:"Prórroga "+(p.period-4))+' · '+esc(p.away)+' – '+esc(p.home)+'</p>').join("")+'<small>Visitante – local. Datos posteriores al inicio; no modifican el pronóstico original. <a href="https://ballexclusives.com/data/" target="_blank" rel="noopener noreferrer">Ball Exclusives</a>.</small></details>';
}

/* Historical matchup results: descriptive, not predictive. */
function h2hLeader(roster, score) {
  if (!roster || Array.isArray(roster) || typeof roster !== "object") return null;
  const rows=Object.entries(roster), valid=n=>Number.isInteger(n)&&n>=0;
  if (!rows.length||!rows.every(([,p])=>valid(p.pts))||rows.reduce((sum,[,p])=>sum+p.pts,0)!==score) return null;
  const played=rows.filter(([,p])=>!p.dnp&&(p.minutes||p.pts||p.reb||p.ast));
  if (!played.length||!played.every(([,p])=>p.name&&[p.pts,p.reb,p.ast].every(valid))) return null;
  played.sort(([id,a],[other,b])=>(b.pts+b.reb+b.ast)-(a.pts+a.reb+a.ast)||b.pts-a.pts||b.ast-a.ast||b.reb-a.reb||id.localeCompare(other));
  const [nba_id,p]=played[0];return {nba_id,name:p.name,pts:p.pts,reb:p.reb,ast:p.ast};
}
function headToHeadRows(g,data,memory,context,now=Date.now()) {
  const before=Math.min(now,Date.parse(g.tip)),rows=new Map(),conflicts=new Set();
  const matching=r=>r&&r.id!==g.id&&((r.home===g.home&&r.away===g.away)||(r.home===g.away&&r.away===g.home))&&Date.parse(r.tip)<before;
  const valid=n=>Number.isInteger(n)&&n>0;
  function add(r) {
    if(!matching(r)||!r.id||!valid(r.home_score)||!valid(r.away_score)||r.home_score===r.away_score||(r.verified_at&&!(Date.parse(r.verified_at)<before)))return;
    if(memory?.games?.[r.id]?.conflict||context?.games?.[r.id]?.resultConflict){conflicts.add(r.id);return;}
    const old=rows.get(r.id);
    if(old&&(old.home!==r.home||old.away!==r.away||old.home_score!==r.home_score||old.away_score!==r.away_score)){conflicts.add(r.id);return;}
    rows.set(r.id,old?{...old,leaders:{home:old.leaders?.home||r.leaders?.home,away:old.leaders?.away||r.leaders?.away}}:r);
  }
  for(const r of g.head_to_head||[])add(r);
  for(const base of data?.games||[]){
    if(!matching(base))continue;
    const c=context?.games?.[base.id];
    if(c?.resultConflict){conflicts.add(base.id);continue;}
    const sources=[base.result];
    if(c?.tip===base.tip&&c.home===base.home&&c.away===base.away)sources.push(c.result);
    for(const r of sources)if(r?.status==="final"&&r.verified_at)add({id:base.id,date:base.date,tip:base.tip,home:base.home,away:base.away,home_score:r.home,away_score:r.away,source:r.source,verified_at:r.verified_at});
  }
  for(const r of Object.values(memory?.games||{})){
    if(!matching(r)||r.result?.status!=="final"||!r.result.verified_at)continue;
    const leaders={};
    if(Date.parse(r.box?.observed)<before)for(const s of ["home","away"])leaders[s]=h2hLeader(r.box?.players?.[s],r.result[s]);
    add({id:r.id,date:r.date,tip:r.tip,home:r.home,away:r.away,home_score:r.result.home,away_score:r.result.away,source:r.result.source,verified_at:r.result.verified_at,leaders});
  }
  return [...rows.values()].filter(r=>!conflicts.has(r.id)).sort((a,b)=>Date.parse(b.tip)-Date.parse(a.tip)).slice(0,5);
}
function headToHeadPanel(g,data,memory,context,now=Date.now()){
  const rows=headToHeadRows(g,data,memory,context,now);
  const title='<section class="panel h2h-panel"><h2>Enfrentamientos directos</h2><small>Últimos 5 cruces disponibles · '+esc(data?.head_to_head_scope||"Historial de finales publicados")+'</small>';
  if(!rows.length)return title+'<p>No hay cruces anteriores verificados en el registro disponible.</p><small>La cobertura se amplía con las actualizaciones del histórico.</small></section>';
  const wins=rows.filter(r=>(r.home_score>r.away_score?r.home:r.away)===g.away).length;
  const player=(team,p)=>{
    const valid=p?.name&&[p.pts,p.reb,p.ast].every(n=>Number.isInteger(n)&&n>=0);
    return '<div class="h2h-player"><small>'+esc(short(team))+'</small>'+(valid?
      '<div class="h2h-person">'+(p.nba_id&&/^\d+$/.test(String(p.nba_id))?'<img src="https://cdn.nba.com/headshots/nba/latest/260x190/'+esc(p.nba_id)+'.png" alt="" loading="lazy" onerror="this.hidden=true">':'')+'<b>'+esc(p.name)+'</b></div><small>'+p.pts+' PTS · '+p.reb+' REB · '+p.ast+' AST</small><small><b>'+(p.pts+p.reb+p.ast)+' PRA</b></small>':'<small>Sin box score individual completo</small>')+'</div>';
  };
  return title+'<div class="h2h-series"><b>'+esc(short(g.away))+' '+wins+' – '+(rows.length-wins)+' '+esc(short(g.home))+'</b><small>Balance de los '+rows.length+' cruces mostrados</small></div>'+
    rows.map(r=>{
      const winner=r.away_score>r.home_score?r.away:r.home;
      const day=String(r.date||"").split("-").reverse().join("/");
      return '<article class="h2h-game"><div class="h2h-meta"><small>'+esc(day)+'</small><b>✓ '+esc(short(winner))+' ganó</b></div><div class="result-score"><span>'+esc(r.away)+'</span><strong>'+r.away_score+' – '+r.home_score+'</strong><span>'+esc(r.home)+'</span></div><small>Destacados por equipo · PRA</small><div class="h2h-players">'+player(r.away,r.leaders?.away)+player(r.home,r.leaders?.home)+'</div><small>Fuente del resultado: '+esc(r.source||"Registro verificado")+'</small></article>';
    }).join("")+'<small>Destacado estadístico = puntos + rebotes + asistencias; desempate por puntos, asistencias y rebotes. No es un MVP oficial. Solo finales anteriores al inicio; los datos faltantes no se inventan.</small></section>';
}

function memoryGames(memory,club,tip,now=Date.now()){
  const before=Math.min(Date.parse(tip),now);
  return Object.values(memory.games||{}).filter(r=>!r.conflict && r.result?.status==="final" &&
    (r.away===club||r.home===club) && Date.parse(r.tip)<before &&
    Date.parse(r.result.verified_at)<before).sort((a,b)=>Date.parse(b.tip)-Date.parse(a.tip));
}
function memoryStats(rows,club,cutoff){
  const sample=rows.filter(r=>r.box?.teams && Date.parse(r.box.observed)<cutoff);
  const aggregate=sample.reduce((a,r)=>{
    const b=r.box.teams[r.home===club?"home":"away"];
    for(const k of ["fgm","fga","threes","tpa","ftm","fta","orb","drb","tov"])a[k]=(a[k]||0)+b[k];
    return a;
  },{});
  const rate=(a,b)=>b?numberES(100*a/b)+"%":"—";
  return {n:sample.length,fg:rate(aggregate.fgm,aggregate.fga),three:rate(aggregate.threes,aggregate.tpa),ft:rate(aggregate.ftm,aggregate.fta),
    attempts:sample.length?numberES(aggregate.fga/sample.length):"—",reb:sample.length?numberES((aggregate.orb+aggregate.drb)/sample.length):"—"};
}
function memoryPanel(g,memory,now=Date.now(),through=null,incorporated=[]){
  if(!memory?.games)return "";
  const cutoff=Math.min(Date.parse(g.tip),now);
  let html='<section class="panel"><h2>Memoria deportiva SI</h2><small>Registro propio desde el 13/12/2026. No sustituye la proyección base ni duplica su historial.</small>';
  for(const side of ["away","home"]){
    const club=g[side],rows=memoryGames(memory,club,g.tip,now);
    html+='<h2>'+esc(club)+'</h2>';
    if(!rows.length){html+='<p>Aún sin partidos previos registrados por SI para esta fecha.</p>';continue;}
    for(const n of [5,10,20]){
      const group=rows.slice(0,n);
      if(n>5&&rows.length<=n-5)continue;
      const points=group.map(r=>{const home=r.home===club;return [r.result[home?"home":"away"],r.result[home?"away":"home"]];});
      const wins=points.filter(([a,b])=>a>b).length, avg=i=>numberES(points.reduce((s,p)=>s+p[i],0)/points.length);
      const stat=memoryStats(group,club,cutoff);
      html+='<p><b>Últimos '+group.length+' de '+n+' partidos:</b> '+wins+'V – '+(group.length-wins)+'D · '+avg(0)+' anotados / '+avg(1)+' recibidos por juego.</p>';
      if(stat.n)html+='<p>Estadísticas de '+stat.n+' partidos: TC '+stat.fg+' · 3P '+stat.three+' · TL '+stat.ft+' · Tiros intentados '+stat.attempts+' · Rebotes '+stat.reb+'.</p>';
    }
    const latest=rows[0], opp=latest.home===club?latest.away:latest.home;
    html+='<p>Último registrado: '+esc(latest.date)+' vs '+esc(opp)+' · '+latest.result[latest.home===club?"home":"away"]+' – '+latest.result[latest.home===club?"away":"home"]+'.</p>';
    if(through && rows.some(r=>r.date>through&&!incorporated.includes(r.id)))html+='<p class="warning">Hay resultados propios posteriores al corte base todavía no incorporados al cálculo.</p>'; else if(rows.some(r=>incorporated.includes(r.id)))html+='<p>Resultados de memoria incorporados al cálculo de forma reciente.</p>';
  }
  const actual=memory.games[g.id];
  if(actual&&!actual.conflict&&actual.box&&actual.tip===g.tip&&actual.home===g.home&&actual.away===g.away){
    html+='<details><summary>Estadísticas reales del encuentro</summary>';
    for(const side of ["away","home"]){
      const b=actual.box.teams[side],rate=(a,b)=>b?numberES(100*a/b)+"%":"—";
      html+='<h2>'+esc(g[side])+'</h2><p>Tiros de campo '+b.fgm+'/'+b.fga+' ('+rate(b.fgm,b.fga)+') · Triples '+b.threes+'/'+b.tpa+' ('+rate(b.threes,b.tpa)+') · Libres '+b.ftm+'/'+b.fta+' ('+rate(b.ftm,b.fta)+')</p><p>Rebotes '+(b.orb+b.drb)+' · Pérdidas '+b.tov+'</p>';
    }
    html+='<small>'+esc(actual.box.source)+'</small></details>';
  }
  return html+'<small>Solo resultados observados antes del encuentro para las tendencias. Los porcentajes se calculan con tiros acumulados, no promedios de porcentajes. Datos faltantes no se contabilizan como cero.</small></section>';
}
function memoryOverview(m){
  if(!m?.coverage)return "";
  const c=m.coverage;
  return '<section class="panel"><h2>Base histórica propia · desde 13/12/2026</h2><p>'+c.finals+' finales · '+c.periods+' con períodos · '+c.boxes+' con estadísticas completas de equipo</p><small>Registro permanente, independiente del límite visual de 30 días. '+c.conflicts+' conflictos excluidos.</small></section>';
}

/* Explain the frozen model, not a newly invented forecast. */
function explainGame(g,memory,now=Date.now()){
  const num=v=>Number.isFinite(v)?numberES(v):"";
  const yes=(...v)=>v.every(Number.isFinite);
  const tip=Date.parse(g.tip), saved=Date.parse(g.snapshot_at);
  const historical=tip<=now;
  const cutoff=historical?(Number.isFinite(saved)&&saved<tip?saved:null):now;
  const lead=yes(g.margin)&&g.margin!==0?(g.margin>0?"home":"away"):null;
  const other=lead==="home"?"away":"home";
  const prob=lead?g.distribution?.[lead+"_win"]:null;
  const out={conclusion:"",basis:"",context:[],risks:[],after:""};
  if(lead&&yes(prob,g.total)&&prob>=0&&prob<=100){
    out.conclusion="El modelo base proyecta "+g[lead]+" con "+num(prob)+"% de probabilidad estimada de victoria, una diferencia de "+num(Math.abs(g.margin))+" puntos y "+num(g.total)+" puntos totales.";
    if(prob<55||Math.abs(g.margin)<3)out.conclusion+=" La diferencia es estrecha: el encuentro se considera equilibrado.";
    out.basis="El cálculo utiliza la anotación a favor y en contra de los últimos diez partidos, el descanso y la condición de local o visitante. El porcentaje procede de simulaciones con errores históricos; no es un porcentaje de acierto demostrado.";
  }else{
    out.conclusion="La información disponible permite describir el encuentro, pero todavía no sustenta una proyección numérica verificable.";
  }
  const a=g.away_form||{},h=g.home_form||{};
  if(yes(a.n,a.wins,a.pf,a.pa,h.n,h.wins,h.pf,h.pa)&&a.n>0&&h.n>0){
    out.context.push("Forma reciente: "+g.away+" ganó "+a.wins+" de "+a.n+" y promedia "+num(a.pf)+" puntos anotados y "+num(a.pa)+" recibidos; "+g.home+" ganó "+h.wins+" de "+h.n+", con "+num(h.pf)+" anotados y "+num(h.pa)+" recibidos.");
    if(lead&&yes(a.diff,h.diff)){
      const delta=lead==="home"?h.diff-a.diff:a.diff-h.diff;
      if(Math.abs(delta)>=0.5)out.context.push(delta>0?"El diferencial reciente de puntos favorece al equipo que encabeza la proyección ("+num(delta)+" puntos de diferencia entre sus balances medios).":"El diferencial reciente favorece a "+g[other]+" por "+num(-delta)+" puntos, un dato que contradice la dirección del modelo.");
    }
  }
  if(yes(a.rest,h.rest)&&a.rest!==h.rest){
    const fresher=a.rest>h.rest?"away":"home", tired=fresher==="away"?"home":"away";
    out.context.push(g[fresher]+" dispone de más descanso previsto ("+Math.max(a.rest,h.rest)+" frente a "+Math.min(a.rest,h.rest)+" días libres). "+g[tired]+(Math.min(a.rest,h.rest)===0?" llega sin día libre entre partidos.":" tiene menos recuperación."));
  }
  const ar=g.away_advanced,hr=g.home_advanced;
  if(!g.away_advanced_stale&&!g.home_advanced_stale&&yes(ar?.off,hr?.off,ar?.defense,hr?.defense)){
    const attack=ar.off>hr.off?"away":"home",defense=ar.defense<hr.defense?"away":"home";
    out.context.push("Como contraste táctico, "+(ar.off===hr.off?"ambos equipos registran igual eficiencia ofensiva":g[attack]+" registra mejor eficiencia ofensiva ("+num(Math.max(ar.off,hr.off))+" puntos por 100 posesiones)")+"; "+(ar.defense===hr.defense?"ambos permiten los mismos puntos por 100 posesiones":g[defense]+" permite menos puntos por 100 posesiones ("+num(Math.min(ar.defense,hr.defense))+")")+".");
  }else if(g.away_advanced_stale||g.home_advanced_stale){
    out.risks.push("La eficiencia avanzada de al menos un equipo aún tiene un corte anterior; no se usa como confirmación actualizada.");
  }
  // Players and contextual stats are descriptive, not inputs of the current regression.
  const playerLines=(g.players||[]).filter(p=>p.name&&typeof p.description==="string").slice(0,2).map(p=>{
    const pts=p.description.match(/(\d+(?:[.,]\d+)?)\s*PTS/i), ast=p.description.match(/(\d+(?:[.,]\d+)?)\s*AST/i);
    const sample=String(p.status||"").match(/(\d+)\s*PJ/);
    if(!pts&&!ast)return "";
    return p.name+" registra "+[pts?pts[1].replace(".",",")+" puntos":null,ast?ast[1].replace(".",",")+" asistencias":null].filter(Boolean).join(" y ")+" de media"+(sample?" en "+sample[1]+" apariciones recientes":"");
  }).filter(Boolean);
  if(playerLines.length)out.context.splice(Math.min(2,out.context.length),0,"Jugadores a observar: "+playerLines.join("; ")+". Sus actuaciones describen el contexto ofensivo, pero no modifican directamente el porcentaje base.");
  if(cutoff!==null&&memory?.games){
    for(const side of ["away","home"]){
      const last=memoryGames(memory,g[side],g.tip,cutoff)[0];
      if(!last)continue;
      const home=last.home===g[side],s=home?"home":"away",opp=home?"away":"home";
      const b=last.box?.teams?.[s];
      let line=g[side]+" "+(last.result[s]>last.result[opp]?"ganó":"perdió")+" su último encuentro registrado en memoria ("+last.date.slice(8)+"/"+last.date.slice(5,7)+") por "+last.result[s]+"–"+last.result[opp]+".";
      if(b&&Date.parse(last.box.observed)<cutoff&&yes(b.fgm,b.fga,b.threes,b.tpa)&&b.fga>0){
        line+=" En ese partido convirtió "+num(100*b.fgm/b.fga)+"% de sus tiros de campo"+(b.tpa>0?" y "+num(100*b.threes/b.tpa)+"% de sus triples":"")+".";
      }
      out.context.push(line);
    }
  }
  if(lead){
    const opposing=Object.entries(g.other_margins||{}).filter(([k,v])=>["recent","efficiency","elo_difference"].includes(k)&&yes(v)&&v*g.margin<0).map(([k])=>({recent:"forma reciente",efficiency:"eficiencia",elo_difference:"Elo"}[k]));
    if(opposing.length)out.risks.push("La evaluación no es unánime: "+opposing.join(", ")+" favorece(n) al rival.");
  }
  const i=g.context?.injuries;
  if(cutoff!==null&&i&&Date.parse(i.observed)<=cutoff&&Date.parse(i.report)<=Date.parse(i.observed)&&cutoff-Date.parse(i.report)<=3*3600000){
    const key=(typeof importantPlayers==="function"?importantPlayers(g,i.clubs||{}):i.key_players||[]).filter(p=>["Out","Doubtful","Questionable"].includes(p.status));
    if(key.length)out.risks.push("Disponibilidad: "+key.slice(0,4).map(p=>p.name+" ("+({Out:"baja",Doubtful:"dudoso",Questionable:"en duda"}[p.status])+")").join(", ")+". Estos cambios todavía no se incorporan numéricamente a la proyección.");
    if(["away","home"].some(s=>!i.clubs?.[s]||i.clubs[s].status==="not_submitted"))out.risks.push("El reporte oficial de disponibilidad de uno o ambos equipos está incompleto.");
  }else out.risks.push("No hay reporte de disponibilidad reciente verificable para el momento de este análisis.");
  out.risks.push("Las alineaciones y el impacto individual no están incorporados matemáticamente; la probabilidad no está calibrada.");
  if(historical&&g.result?.status==="final"&&!g.contextConflict){
    const r=g.result,m=r.home-r.away;
    out.after="El resultado posterior fue "+g.away+" "+r.away+" – "+r.home+" "+g.home+". "+(lead?(m*g.margin>0?"La dirección del ganador coincidió.":"La dirección del ganador no coincidió."):"No había una proyección numérica que evaluar.")+(yes(g.total)?" El error del total fue de "+num(Math.abs(r.home+r.away-g.total))+" puntos.":"");
  }
  return out;
}
function explainPanel(g,memory,now=Date.now()){
  const e=explainGame(g,memory,now), key=esc((g.id||"game")+"-summary");
  const p=t=>"<p>"+esc(t)+"</p>";
  return '<section class="panel editorial-summary"><div class="analysis"><div class="ai">SI</div><div><h2>Resumen del análisis</h2><p><b>'+esc(e.conclusion)+'</b></p></div></div>'+
    (e.context.length?p(e.context[0]):"")+
    (e.risks.length?'<p class="summary-risk"><b>Atención:</b> '+esc(e.risks[0])+'</p>':"")+
    '<details class="summary-more" data-keep="'+key+'"><summary>Ver fundamento y análisis completo</summary>'+
    (e.basis?'<h3>¿De dónde sale la proyección?</h3>'+p(e.basis):"")+
    (e.context.length>1?'<h3>Claves del encuentro</h3>'+e.context.slice(1).map(p).join(""):"")+
    (e.risks.length?'<h3>Qué puede cambiar la evaluación</h3>'+e.risks.map(p).join(""):"")+
    '<small>Explicación automática basada en los datos registrados, no una opinión externa ni un nuevo cálculo de probabilidades.</small></details>'+
    (e.after?'<h3>Resultado posterior</h3>'+p(e.after):"")+'</section>';
}
