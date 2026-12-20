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
  slateFilter = "all", slateQuery = "", siView = "summary", conference = "all",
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
  deletedAlerts = [],
  localNoticeIds = [],
  localNotices = false;
try { const saved=JSON.parse(localStorage.getItem("si-read-alerts")||"[]"); if(Array.isArray(saved))readAlerts=saved.filter(x=>typeof x==="string").slice(-500); } catch(e) {}
try { localNotices=localStorage.getItem("si-local-notices")==="yes"; const v=JSON.parse(localStorage.getItem("si-notified")||"[]"); if(Array.isArray(v))localNoticeIds=v.filter(x=>typeof x==="string").slice(-500); } catch(e) {}
try {const v=JSON.parse(localStorage.getItem("si-deleted-alerts")||"[]");if(Array.isArray(v))deletedAlerts=v.filter(x=>typeof x==="string");}catch(e){}
function activeAlerts(context,games,now=Date.now()){
 const ai=[...siAiReports.values()].flatMap(e=>e.data?.analysisAlerts||[]).filter(x=>x.stamp<=now&&games.some(g=>String(g.id)===String(x.game)));
 return [...ai,...verifiedAlerts(context,games,now)].filter(x=>!deletedAlerts.includes(x.id)).sort((a,b)=>b.stamp-a.stamp);
}
const tabs = ["Resumen", "Cuartos", "Jugadores", "Equipos", "Líderes"];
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

let siPushActive=false,siNoticeStatus="";
function noticeSettings(){
 const supported="Notification" in window&&"serviceWorker" in navigator;
 const background=supported&&"PushManager" in window&&!!window.siPrivate;
 const caption=siPushActive?"Avisos en segundo plano activados.":localNotices?"Avisos activados con la aplicación abierta.":"Avisos del dispositivo desactivados.";
 return '<section class="panel"><h2>Avisos en el dispositivo</h2><p>'+esc(caption)+'</p>'+
  (supported?'<button class="alert-read" data-notices="1">'+(localNotices||siPushActive?"Desactivar avisos":"Activar avisos")+'</button>':"")+
  (background&&!siPushActive&&localNotices?'<button class="alert-read" data-enable-push="1">Activar en segundo plano</button>':"")+
  '<p role="status">'+esc(siNoticeStatus)+'</p><small>Recibe cambios de disponibilidad y de análisis. En iPhone, añade la app a la pantalla de inicio y activa los avisos desde allí. El historial está en la campana.</small></section>';
}
async function siNoticeApi(payload){
 const r=await window.siPrivate("/members/notices",payload?{method:"POST",body:JSON.stringify(payload)}:{});
 if(!r.ok)throw Error("notices");
 return r.json();
}
async function siRestoreNotices(){
 if(!window.siPrivate||!("PushManager" in window)||!("Notification" in window)||Notification.permission!=="granted")return;
 try{
  const reg=await navigator.serviceWorker.ready;
  if(await reg.pushManager.getSubscription()){
   siPushActive=(await siNoticeApi()).active===true;
   if(page==="alerts")draw();
  }
 }catch{}
}
async function toggleNotices(upgrade=false){
 siNoticeStatus="";
 try{
  if((localNotices||siPushActive)&&!upgrade){
   if(siPushActive){
    await siNoticeApi({disable:true});
    const reg=await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
   }
   siPushActive=localNotices=false;
  }else{
   localNotices=(await Notification.requestPermission())==="granted";
   if(!localNotices)siNoticeStatus="Revisa el permiso de notificaciones del dispositivo.";
   else{
    localNoticeIds=activeAlerts(contextData,data.games).map(r=>r.id);
    if(window.siPrivate&&"PushManager" in window){
     const reg=await navigator.serviceWorker.ready;
     const {key}=await siNoticeApi();
     const bytes=Uint8Array.from(atob(key.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
     const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
     siPushActive=(await siNoticeApi({endpoint:sub.endpoint,key})).active===true;
    }
   }
  }
 }catch{siNoticeStatus="No se pudo cambiar el aviso en segundo plano. Comprueba el permiso y vuelve a intentarlo.";}
 try{localStorage.setItem("si-local-notices",localNotices?"yes":"no");localStorage.setItem("si-notified",JSON.stringify(localNoticeIds));}catch{}
 draw();
}
async function notifyNew(){
  if(!localNotices||!("Notification" in window)||Notification.permission!=="granted"||!("serviceWorker" in navigator))return;
  try {
    const reg=await navigator.serviceWorker.getRegistration();
    if(!reg)return;
    const rows=activeAlerts(contextData,data.games);
    const fresh=rows.filter(r=>(!siPushActive||r.type==="final")&&!localNoticeIds.includes(r.id)&&Date.now()-r.stamp<=60*60000);
    if(fresh.length)await reg.showNotification("Sport Intelligence · "+fresh.length+" novedad"+(fresh.length===1?"":"es"),{body:fresh.length===1?fresh[0].title+" · "+fresh[0].message:"Consulta los cambios de análisis, disponibilidad y resultados en la campana.",tag:"si-sports-update"});
    localNoticeIds=[...new Set([...localNoticeIds,...rows.map(r=>r.id)])].slice(-500);
    localStorage.setItem("si-notified",JSON.stringify(localNoticeIds));
  }catch(e){}
}


/* SI local analytical assistant and configurable evidence generator. */
const siGen={days:[],count:10,kind:"all",one:true,view:"new",run:false,question:"",asked:false};
let siSaved=[];try{const v=JSON.parse(localStorage.getItem("si-generated-v1")||"[]");if(Array.isArray(v))siSaved=v.slice(0,20)}catch(e){}
function siCandidates(now,expired){
 if(stale||expired||!data.origin)return [];
 return data.games.filter(g=>Date.parse(g.tip)>now&&(!siGen.days.length||siGen.days.includes(g.date))).map(base=>overlayContext(base,contextData)).flatMap(g=>{
 const p=slateProjection(g,now,false);if(!p.valid)return [];
 const title=g.away+" · "+g.home,review=reviewRequired(g)?" · Contexto bajo revisión":"";
 const rows=[];const add=(kind,label,value,detail)=>rows.push({id:g.id,title,date:g.date,kind,label,value,detail:detail+review});
 if(p.favorite&&p.probability!=null)add("winner","Favorito del modelo",p.favorite+" · "+numberES(p.probability)+"%","Estimación experimental sin calibrar");
 if(Number.isFinite(g.total))add("total","Total proyectado",numberES(g.total)+" puntos","Marcador estimado: "+numberES(g.away_points)+" – "+numberES(g.home_points));
 if(Number.isFinite(g.margin))add("margin","Margen proyectado",numberES(Math.abs(g.margin))+" puntos",p.favorite||"Sin favorito");
 for(const side of ["away","home"])for(const player of g[side+"_profiles"]||[]){
 const v=player.values?.pts;if(Number.isFinite(v?.mean)&&Number(v.n??player.n)>=5)add("players",player.name,numberES(v.mean)+" PTS","Promedio histórico; condicionado a participar");
 }
 return rows;
 });
}
function siGenRows(now,expired){
 let rows=siCandidates(now,expired).filter(x=>siGen.kind==="all"||x.kind===siGen.kind);
 if(siGen.one){const seen=new Set();rows=rows.filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true})}
 return rows.slice(0,siGen.count);
}
function siEvidenceCards(rows){return rows.map(x=>'<article class="si-section si-gen-card"><small>'+esc(x.date+" · "+x.title)+'</small><h3>'+esc(x.label)+'</h3><strong>'+esc(x.value)+'</strong><p>'+esc(x.detail)+'</p></article>').join("")||'<p class="si-footnote">No hay evidencia suficiente para estos criterios. No se generan cifras ficticias.</p>'}
const siAiReports=new Map();
const SI_AI_URL="https://sport-intelligence-api.informe041.workers.dev/report?date=";
function siFetchAi(date,force=false){
 if(!date)return;
 const old=siAiReports.get(date);
 if(old?.status==="loading"||(!force&&old&&Date.now()-(old.checked||0)<120000))return;
 const ticket={status:"loading",data:old?.data,checked:Date.now()};
 siAiReports.set(date,ticket);
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),18000);
 const validate=x=>x&&x.date===date&&Array.isArray(x.consolidated)&&x.openai?.status==="ok";
 const read=async(url)=>{const r=window.siPrivate?await window.siPrivate("/report?date="+encodeURIComponent(date),{signal:ctrl.signal}):await fetch(url,{cache:"no-store",signal:ctrl.signal});if(!r.ok)throw Error(String(r.status));const x=await r.json();if(!validate(x))throw Error("invalid");return x;};
 read(SI_AI_URL+encodeURIComponent(date)).then(x=>({status:"ready",data:x})).catch(async err=>{
  try{if(window.siPrivate)throw Error("private");const r=await fetch("ai-report.json",{cache:"no-store",signal:AbortSignal.timeout(8000)});if(r.ok){const x=await r.json();if(validate(x))return {status:"snapshot",data:x};}}catch{}
  return {status:err.message==="404"?"pending":"error",data:old?.data};
 }).then(result=>{if(siAiReports.get(date)===ticket)siAiReports.set(date,{...result,checked:Date.now()});}).finally(()=>{clearTimeout(timer);if(["generator","assistant","dashboard","alerts","parlay"].includes(page)){if(document.activeElement?.closest("#si-parlay-form"))siPaintLive();else draw();}notifyNew();});
}
function siStoredSummary(r,report,g){
 if(report?.researchRevision!==9)return siAiClean(r?.summary||r?.verdict?.reason);
 const f=r?.fusion?.winner,model=siAiPercent(f?.model),market=siAiPercent(f?.market);
 const side=(n)=>n===null?"sin dato":n===50?"equilibrio":g?(g[n>50?"home":"away"]+" "+numberES(Math.max(n,100-n))+"%"):"local "+numberES(n)+"%";
 return "Informe anterior al control de coherencia. Referencia matemática: "+side(model)+". Referencia de mercado: "+side(market)+". Se conservan las selecciones originales; la redacción anterior no se usa para atribuir cifras.";
}
function siAiReportPanel(date){
 if(!date)return "";
 siFetchAi(date);
 const e=siAiReports.get(date)||{status:"loading"},a=e.data;
 const body=a?(a.consolidated||[]).map(r=>'<article class="si-section"><p>'+esc(siStoredSummary(r,a,data.games.find(g=>String(g.id)===String(r.id))))+'</p></article>').join(""):'<p>'+({loading:"Consultando servidor…",pending:"Informe automático aún no disponible para esta fecha.",error:"Servidor IA no disponible. El motor estadístico sigue activo."}[e.status]||"Pendiente")+'</p>';
 return '<section class="panel si-gen"><h2>✦ Inteligencia artificial · '+esc(date)+'</h2><small>Informe de jornada almacenado. '+(a?"Generado: "+esc(a.updated):"")+'</small>'+body+'<button class="si-gen-primary" data-ai-reload="'+esc(date)+'">Consultar informe actualizado</button></section>';
}
function siAiPercent(n){return Number.isFinite(n)&&n>=0&&n<=100?n:null}
function siAiBar(label,p,away,home,note){
 const h=siAiPercent(p);
 if(h===null)return '<div class="si-ai-metric"><b>'+esc(label)+'</b><small>Sin datos disponibles.</small></div>';
 const av=100-h;
 return '<div class="si-ai-metric"><b>'+esc(label)+'</b><div class="si-ai-values"><span>'+esc(short(away))+' <strong>'+numberES(av)+'%</strong></span><span><strong>'+numberES(h)+'%</strong> '+esc(short(home))+'</span></div><div class="si-ai-bar" role="img" aria-label="'+esc(away+' '+numberES(av)+'%, '+home+' '+numberES(h)+'%')+'"><i style="width:'+av+'%"></i><i style="width:'+h+'%"></i></div><small>'+esc(note)+'</small></div>';
}
function siAiClean(value){
 return String(value||"").replace(/\(?\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)\)?/gi,"").replace(/https?:\/\/[^\s<>)\]]+/gi,"").replace(/\bbaseHome\b/gi,"probabilidad local del modelo").replace(/\bmarketHome\b/gi,"probabilidad local del mercado").replace(/\bcombinedHome\b/gi,"estimación combinada local").replace(/\*\*/g,"").replace(/\(\s*\)/g,"").replace(/[ \t]{2,}/g," ").replace(/\s+([.,;])/g,"$1").trim();
}
// A provisional editorial scenario is distinct from a calibrated win probability.
// Short, symmetric factual context from the available pregame statistical cut.
function siFormContext(g,summary){
 if(stale||g.contextConflict||!g.distribution||!g.home||!g.away)return "";
 const facts=[],a=g.away_form||{},h=g.home_form||{};
 const validRecord=f=>Number.isInteger(f.n)&&f.n>0&&Number.isInteger(f.wins)&&f.wins>=0&&f.wins<=f.n;
 const validRest=f=>Number.isFinite(f.rest)&&f.rest>=0;
 if(!/\b(?:gan[oó]|victorias|triunfos|racha|balance|registro)\b/i.test(summary)&&validRecord(a)&&validRecord(h)){
  facts.push(g.away+" ganó "+a.wins+" de sus últimos "+a.n+" partidos registrados y "+g.home+" ganó "+h.wins+" de "+h.n+".");
 }
 if(!/\b(?:descanso|d[ií]as libres|d[ií]as sin jugar|d[ií]as de descanso|back.to.back)\b/i.test(summary)&&validRest(a)&&validRest(h)){
  const rest=f=>numberES(f.rest)+(f.rest===1?" día":" días");
  facts.push("Descanso registrado antes del partido: "+g.away+", "+rest(a)+"; "+g.home+", "+rest(h)+".");
 }
 if(!/\b(?:anotaci[oó]n|promedia|promedio|puntos por partido|eficiencia)\b/i.test(summary)&&[a.pf,a.pa,h.pf,h.pa].every(Number.isFinite)){
  facts.push("En la muestra reciente, "+g.away+" promedia "+numberES(a.pf)+" puntos a favor y "+numberES(a.pa)+" en contra, frente a "+numberES(h.pf)+" y "+numberES(h.pa)+" de "+g.home+".");
 }
 return facts.join(" ");
}
function siEditorial(g,now=Date.now()){
 const e=siAiReports.get(g.date),report=e?.data,row=report?.openai?.status==="ok"&&report.researchMode==="openai_web"?report.consolidated?.find(x=>String(x.id)===String(g.id)):null;
 const ref=row?.decisionReference,q=g.market?.h2h,base=siAiPercent(g.distribution?.home_win)??siAiPercent(ref?.baseHome),market=siAiPercent(q?.fair)??siAiPercent(ref?.marketHome);
 const marketFresh=Number.isFinite(Date.parse(q?.published))&&now-Date.parse(q.published)>=0&&now-Date.parse(q.published)<=7200000&&(q.books||0)>=3;
 const injury=g.context?.injuries||contextData?.games?.[String(g.id)]?.injuries;
 const complete=!!injury?.report&&now-Date.parse(injury.report)>=0&&now-Date.parse(injury.report)<=10800000&&["home","away"].every(s=>["listed","nothing_reported"].includes(injury.clubs?.[s]?.status));
 const newer=!!(injury?.report&&(!report?.injuryReports?.[String(g.id)]||Date.parse(injury.report)>Date.parse(report.injuryReports[String(g.id)])));
 const fusedReport=report?.recommendationSchema===2&&[8,9,10].includes(report?.researchRevision);
 const structuredReport=(fusedReport||report?.recommendationSchema===1&&report?.researchRevision===7)&&row?.coverage==="supported"&&Number.isFinite(Date.parse(report.updated))&&Date.parse(report.updated)<=now&&Date.parse(report.updated)<Date.parse(g.tip);
 const provisional=!structuredReport||!marketFresh||!complete||newer||e?.status!=="ready"||!!report?.latestAttempt;
 const v=row?.verdict,raw=siAiClean(v?.title);
 const nonDecision=/esperar|confirmaci[oó]n|insuficien|sin (?:señal|ventaja|favorito)|conclusi[oó]n anterior|pendiente/i;
 const sideOf=t=>{const n=t.toLowerCase();const sides=["home","away"].filter(s=>[g[s],short(g[s]),code(g[s])].some(k=>k&&new RegExp("(^|[^a-z0-9])"+k.toLowerCase().replace(/[^a-z0-9 ]/g,"")+"([^a-z0-9]|$)","i").test(n)));return sides.length===1?sides[0]:null;};
 const balance=base!==null&&market!==null?Math.round((base+market)*5)/10:null;
 const balancedSide=balance===null||balance===50?null:balance>50?"home":"away";
 const positive=t=>/favorit|victoria|ganar|ganador|ventaja|tendencia|inclinaci[oó]n|preferencia/i.test(t)&&!/no (?:es|hay|tiene|se|favorece)|evitar|descartar/i.test(t);
 const legacy=siAiClean(row?.summary).match(/(?:Escenario más sustentado|Conclusión|Veredicto|Recomendación)\s*:\s*([^.!?]+(?:[.!?]|$))/i)?.[1]||"";
 const explicit=raw&&!nonDecision.test(raw)?raw:legacy&&positive(legacy)&&!nonDecision.test(legacy)?legacy:"";
 const structured=["home","away"].includes(v?.winnerSide)?v.winnerSide:null;
 const totalScenario=/\b(?:alta|baja|over|under)\b.*\d|\d.*\b(?:alta|baja|over|under)\b/i.test(explicit);
 const balancedVerdict=/equilibrad|parej[oa]|sin (?:favorito|ventaja) clar/i.test(raw);
 const aiSide=structured||(!totalScenario&&!balancedVerdict&&(positive(explicit)||explicit===raw)&&!/(?:evitar|descartar|no apostar|no confiar)/i.test(explicit)?sideOf(explicit):null);
 const fusion=fusedReport?row?.fusion:null;
 const fusionScore=siAiPercent(fusion?.winner?.score);
 const side=fusedReport?(fusionScore===null||Math.abs(fusionScore-50)<2?null:fusionScore>50?"home":"away"):aiSide||(!totalScenario&&!balancedVerdict?balancedSide:null);
 const title=totalScenario?explicit:aiSide?"Tendencia: "+g[aiSide]:side?"Ligera inclinación: "+g[side]:balancedVerdict||balance===50?"Encuentro equilibrado · sin favorito claro":"Sin ventaja contrastable";
 const fullSummary=siStoredSummary(row,report,g),reason=fullSummary||siAiClean(v?.reason)||"Todavía no hay informe individual de OpenAI; la referencia disponible es un equilibrio estadístico, no un veredicto de IA.";
 const formContext=siFormContext(g,reason);
 const estimate=fusedReport?{value:fusionScore,kind:"fusion",conflict:false,marketFresh}:siSelectWinReference(base,market,side,aiSide,row?.coverage==="supported"&&(row?.sources?.length||0)>=2,marketFresh);
 const comparison=balance!==null?(base>50&&market<50||base<50&&market>50?"El modelo y el mercado discrepan. ":"El modelo y el mercado aportan señales comparables. ")+(marketFresh?"":"La referencia de mercado es anterior; ")+ "el equilibrio mostrado es una referencia experimental, no una probabilidad calibrada.":"No hay dos referencias numéricas comparables; no se inventa un porcentaje.";
 const selectedWinner=row?.selections?.winner?.side;
 const candidateWinner=[9,10].includes(report?.researchRevision)?row?.provisionalSelections?.winner?.side:selectedWinner;
 const winnerMismatch=(candidateWinner!=null&&(!["home","away"].includes(candidateWinner)||candidateWinner!==structured))||(fusedReport&&(candidateWinner??null)!==side);
 const changed=fusedReport&&fusionScore!==null&&((base!==null&&Math.abs(base-fusion.winner.model)>0.05)||(market!==null&&Math.abs(market-fusion.winner.market)>0.05));
 const pending=provisional||estimate.conflict||winnerMismatch||changed||now>=Date.parse(g.tip);
 const eligibleLine=(kind,allowed)=>{
  const p=row?.selections?.[kind],t=Date.parse(p?.published),q=g.market?.[kind==="total"?"totals":"spreads"],line=kind==="spread"&&p?.side==="away"?-q?.point:q?.point;
  return p&&allowed.includes(p.side)&&Number.isFinite(p.line)&&Number.isFinite(t)&&now>=t&&now-t<=7200000&&(!fusedReport||p.side===fusion?.[kind]?.side&&p.line===line&&(!q?.published||Date.parse(q.published)<=t))?p:null;
 };
 // One current verdict for all official recommendation surfaces; never fall back to model picks.
 const officialSelections=pending?{}:{winner:selectedWinner?row.selections.winner:null,total:eligibleLine("total",["over","under"]),spread:eligibleLine("spread",["home","away"])};
 const officialSide=officialSelections.winner?.side||null;
 const packetValid=[9,10].includes(report?.researchRevision)&&!!row&&Date.parse(report.updated)<=now&&Date.parse(report.updated)<Date.parse(g.tip)&&now<Date.parse(g.tip)&&!winnerMismatch;
 const provisionalSelections=packetValid?Object.fromEntries(["winner","total","spread"].map(k=>{const p=row.provisionalSelections?.[k];return [k,p?.side&&p.side===fusion?.[k]?.side&&Number.isFinite(p.score)&&(!changed)&&(report.researchRevision<10||marketFresh)?p:null]})):{};
 const displaySelections={...provisionalSelections,...Object.fromEntries(Object.entries(officialSelections).filter(([,p])=>p))};
 const summaryPicks=fusedReport?["winner","total","spread"].map(k=>{const x=fusion?.[k],p=displaySelections[k];if(!x)return "";const label=k==="winner"?"Ganador":k==="total"?"Total":"Hándicap";const pick=!p?"Sin selección vigente":k==="winner"?g[p.side]:k==="total"?(p.side==="over"?"Alta de ":"Baja de ")+numberES(p.line)+" puntos":g[p.side]+" "+(p.line>0?"+":"")+numberES(p.line);return label+": "+pick+(p&&Number.isFinite(p.score)?" (estimación experimental "+numberES(p.score)+"%)":"")+". "+(report?.researchRevision===9?"Referencia numérica archivada antes del control de coherencia.":siAiClean(x.reason));}).filter(Boolean).join(" "):"";
 const unifiedTitle=officialSide?"Ganador: "+g[officialSide]:displaySelections.winner?"Tendencia provisional: "+g[displaySelections.winner.side]:pending?(side?"Tendencia provisional: "+g[side]:"Sin ganador confirmado · análisis provisional"):"Sin ganador confirmado";
 const caution=[pending?"Se están verificando otros datos. La conclusión y los porcentajes podrían variar según las nuevas informaciones, lesiones, alineaciones y referencias del mercado.":"Análisis sujeto a cambios.",!marketFresh?"Mercado pendiente de actualización.":"",!complete?"Disponibilidad de jugadores pendiente.":"",siAiClean(v?.caution)].filter(Boolean).join(" ");
 // Numeric references and the editorial scenario stay distinct.
 return {title:unifiedTitle,side,officialSide,officialSelections,displaySelections,reason:[reason,formContext,summaryPicks,fullSummary?"":comparison,winnerMismatch?"El informe presenta selecciones incompatibles; no se publica un ganador oficial.":"",changed?"Los datos de referencia cambiaron desde el informe; se requiere recalcular.":"",pending?"La tendencia y las cifras anteriores son referencias, no una selección confirmada.":""].filter(Boolean).join(" "),caution,confidence:!pending&&v?.confidence==="media"?"Media":"Baja",provisional:pending,combined:estimate.value,estimate,marketFresh,row,report,entry:e,fusion};
}
/* SI 55: compact match overview, based on recorded pregame data. */
function siFoundationParagraphs(reason){
 const sentences=String(reason||"").trim().split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/u);
 const mid=sentences.length>=2?Math.ceil(sentences.length/2):sentences.length;
 return [sentences.slice(0,mid).join(" "),sentences.slice(mid).join(" ")].filter(Boolean).map(p=>'<p>'+esc(p)+'</p>').join("");
}
// Display a mathematical projection independently from any official picks.
function siPreview(g,d){
 const base=siAiPercent(g.distribution?.home_win);
 const model=base!==null&&!d.side&&(d.combined===null||d.estimate.kind==="model");
 const value=model?base:siAiPercent(d.combined);
 const home=value===null?null:Math.round(value*10)/10;
 const away=home===null?null:Math.round((100-home)*10)/10;
 const side=home===null||home===50?null:home>50?"home":"away";
 const label=model?"Modelo provisional":d.officialSide?"Ganador":d.estimate.kind==="market"?"Mercado":d.provisional?"Estimación provisional":"Estimación SI";
 const lead=side&&(side===d.side||model&&(!d.row||d.fusion?.winner?.score===null))?g[side]:home===50?"Equilibrado":"";
 const title=label+(lead?" · "+lead:"");
 return {home,away,model,title,show:home!==null&&!d.estimate.conflict&&(!d.side||side===d.side)};
}
// Explanations follow the displayed direction. Effects are points of margin, never probability points.
function siModelWhy(g,preview,compact=false){
 if(!preview?.show||!preview.model||g.contextConflict||Date.now()>=Date.parse(g.tip))return "";
 const h=preview.home;
 if(h===50)return "En las simulaciones sin empate, ambos equipos ganan con la misma frecuencia.";
 const home=h>50,dir=home?1:-1,team=short(home?g.home:g.away),other=short(home?g.away:g.home);
 const a=(home?g.home_form:g.away_form)||{},b=(home?g.away_form:g.home_form)||{};
 const num=numberES,margin=dir*g.margin,rate=home?h:preview.away;
 const signal=["pf","pa","league_rest"].filter(k=>{
  if(![a[k],b[k],g.model_effects?.[k]].every(Number.isFinite)||dir*g.model_effects[k]<0.1)return false;
  if(k==="league_rest")return a.rest===a[k]&&b.rest===b[k]&&a[k]>b[k]&&b[k]>=0;
  return a.n===10&&b.n===10&&(k==="pf"?a[k]>b[k]:a[k]<b[k])&&num(a[k])!==num(b[k]);
 }).sort((x,y)=>dir*(g.model_effects[y]-g.model_effects[x]))[0];
 let fact="";
 if(signal){
  const v=num(a[signal]),w=num(b[signal]);
  fact=signal==="league_rest"?team+" llega con "+v+(a[signal]===1?" día":" días")+" de descanso frente a "+w+" de "+other+".":
   "En los últimos 10 partidos, "+(signal==="pf"?"el ataque de ":"la defensa de ")+team+(signal==="pf"?" promedió ":" permitió ")+v+" puntos por juego frente a "+w+" de "+other+".";
  if(!compact)fact+=" Si ambos "+(signal==="pf"?"anotaran lo mismo":signal==="pa"?"permitieran los mismos puntos":"tuvieran el mismo descanso")+", el margen de "+team+" bajaría "+num(Math.abs(g.model_effects[signal]))+" pts.";
 }
 const edge=Number.isFinite(margin)&&margin>0?"El modelo proyecta "+num(margin)+" pts de ventaja para "+team+".":
  Number.isFinite(margin)&&margin<0?"El marcador medio favorece a "+other+", pero "+team+" gana más simulaciones.":"";
 const draws=g.distribution.draws;
 const simulation=(Number.isInteger(draws)&&draws>0?"Tras "+draws.toLocaleString("es-VE")+" simulaciones con errores históricos, ":"")+team+" gana el "+num(rate)+" % de los escenarios sin empate.";
 return compact?(fact||edge||simulation):[fact,fact&&margin>0?"":edge,simulation].filter(Boolean).join(" ");
}
function siProjectedScore(g){
 return [g.away_points,g.home_points,g.total].every(Number.isFinite)?
  "Proyección · "+code(g.away)+" "+numberES(g.away_points)+" – "+code(g.home)+" "+numberES(g.home_points)+" · Total "+numberES(g.total):"";
}
function siMatchEstimate(g,d,combined){
 const ref=d.estimate||{kind:"none"};
 const label=ref.kind==="fusion"?"Estimación consolidada Sport Intelligence":ref.kind==="market"?"Referencia de victoria · mercado":ref.kind==="model"?"Referencia de victoria · modelo": "Posibilidades estimadas de victoria";
 const title='<h3 class="si-match-card-title"><span aria-hidden="true">▥</span> '+esc(label)+'</h3>';
 if(Date.now()>=Date.parse(g.tip)||combined===null)return '<section class="si-ai-charts si-match-card" data-ai-estimate>'+title+'<div class="si-ai-metric" data-ai-scenario><b>'+esc(Date.now()>=Date.parse(g.tip)?"Pronóstico archivado":d.title)+'</b><small>No hay referencias numéricas verificables para este corte. Consulta los datos originales.</small></div></section>';
 const h=Math.round(combined*10)/10,a=Math.round((100-h)*10)/10;
 const note=ref.kind==="fusion"?((d.provisional?"Corte anterior o provisional. ":"")+"Para "+g.home+": modelo "+numberES(d.fusion.winner.model)+"%, mercado "+numberES(d.fusion.winner.market)+"%, promedio "+numberES(d.fusion.winner.baseline)+"%, ajuste OpenAI "+(d.fusion.winner.adjustment>0?"+":"")+numberES(d.fusion.winner.adjustment)+" puntos porcentuales. No es una probabilidad calibrada. "):ref.kind==="market"?(ref.marketFresh?"Referencia reciente del mercado. ":"Referencia anterior del mercado. ")+(ref.disagreement?"La IA se inclina hacia el mismo equipo que el mercado; el promedio simple sigue en discrepancia. ":"")+"No es una probabilidad ajustada por IA.":ref.kind==="model"?"Solo está disponible la referencia del modelo matemático, sin calibrar.":"Equilibrio experimental del modelo y mercado "+(ref.marketFresh?"reciente":"anterior")+", sin calibrar.";
 const conflict=ref.conflict?" La referencia numérica no coincide con la tendencia editorial; ambas se conservan sin alterar cifras.":"";
 const side=(s,v)=>'<span class="si-match-estimate-team">'+logo(g[s])+'<span>'+esc(short(g[s]))+'<strong>'+numberES(v)+'%</strong></span></span>';
 return '<section class="si-ai-charts si-match-card" data-ai-estimate>'+title+'<div class="si-match-estimate-band"><div class="si-ai-values">'+side("away",a)+side("home",h)+'</div><div class="si-ai-bar" role="img" aria-label="'+esc(g.away+" "+numberES(a)+"%, "+g.home+" "+numberES(h)+"%")+'"><i style="width:'+a+'%"></i><i style="width:'+h+'%"></i></div></div><small data-ai-estimate-note>'+esc(note+conflict+" Los porcentajes podrían variar con nueva evidencia.")+'</small></section>';
}
function siMatchVisual(g){
 const a=g.away_form||{},h=g.home_form||{};
 const num=v=>Number.isFinite(v)&&v>=0?v:null, fmt=v=>num(v)===null?"—":numberES(v);
 const record=f=>Number.isInteger(f.n)&&f.n>0&&f.n<=10&&Number.isInteger(f.wins)&&f.wins>=0&&f.wins<=f.n?f.wins+"–"+(f.n-f.wins):"—";
 const wins=f=>record(f)==="—"?null:100*f.wins/f.n;
 const rest=f=>num(f.rest)===null?"—":numberES(f.rest)+(f.rest===1?" día":" días");
 const bench=f=>Number.isInteger(f.bench_n)&&f.bench_n>0&&num(f.bench_pts)!==null?f.bench_pts:null;
 const rows=[["◉","Puntos anotados",num(a.pf),num(h.pf),fmt(a.pf),fmt(h.pf)],["◇","Puntos permitidos",num(a.pa),num(h.pa),fmt(a.pa),fmt(h.pa)],["♟","Puntos de banca",bench(a),bench(h),fmt(bench(a)),fmt(bench(h))],["▦","Últimos 10",wins(a),wins(h),record(a),record(h)],["◷","Descanso",num(a.rest),num(h.rest),rest(a),rest(h)]];
 const team=s=>'<div class="si-match-team-label si-match-'+s+'">'+logo(g[s])+'<b>'+esc(g[s])+'</b></div>';
 const bar=(s,v,max)=>'<span class="si-match-track si-match-'+s+'" aria-hidden="true"><i style="width:'+(v===null?0:100*v/max)+'%"></i></span>';
 const row=([symbol,label,x,y,xtext,ytext])=>{const max=label==="Últimos 10"?100:Math.max(1,...[x,y].filter(v=>v!==null))*1.12;return '<div class="si-match-stat" data-si-stat="'+esc(label)+'"><b>'+esc(xtext)+'</b>'+bar("away",x,max)+'<span class="si-match-stat-label"><i aria-hidden="true">'+symbol+'</i>'+esc(label)+'</span>'+bar("home",y,max)+'<b>'+esc(ytext)+'</b></div>';};
 const n=f=>Number.isInteger(f.n)&&f.n>0?f.n:"—";
 const bn=f=>bench(f)===null?"sin datos":f.bench_n+" PJ";
 return '<section class="si-match-card si-match-visual" data-si-visual><h3 class="si-match-card-title"><span aria-hidden="true">▥</span> Resumen visual del partido</h3><div class="si-match-teams">'+team("away")+team("home")+'</div><div class="si-match-stat-list">'+rows.map(row).join("")+'</div><small>Promedios previos al partido · muestra de forma: '+esc(n(a))+' / '+esc(n(h))+' PJ. Banca: '+esc(bn(a))+' / '+esc(bn(h))+' en los últimos 10 partidos; solo planillas completas. — = sin dato verificable.</small></section>';
}

function siTacticalCourt(g){
 const fmt=(v,unit="")=>Number.isFinite(v)&&v>=0?numberES(v)+unit:"—";
 const panel=(side,other)=>{
  const a=g[side+"_tactical"]||{},b=g[other+"_tactical"]||{};
  const cell=(name,x,y,unit="")=>'<div class="si-tactical-row"><span>'+esc(name)+'</span><b>'+esc(fmt(x,unit))+'</b><b>'+esc(fmt(y,unit))+'</b></div>';
  const court='<svg viewBox="0 0 280 165" class="si-tactical-court" role="img" aria-label="Esquema de zonas de anotación, no mapa de tiros"><rect x="5" y="5" width="270" height="155" rx="8" fill="#f5f8ff" stroke="#b7c4dc"/><path d="M24 5 V38 A116 116 0 0 0 256 38 V5" fill="#e5f0ff" stroke="#5795db" stroke-width="1.5"/><rect x="103" y="5" width="74" height="81" rx="2" fill="#f3d9f8" stroke="#ad46c4" stroke-width="1.5"/><circle cx="140" cy="86" r="26" fill="none" stroke="#ad46c4" stroke-dasharray="4 4"/><path d="M125 14 H155" stroke="#465577" stroke-width="2"/><circle cx="140" cy="21" r="6" fill="none" stroke="#e38038" stroke-width="2"/><text x="140" y="43" text-anchor="middle" font-size="10" fill="#68318c">PINTURA</text><text x="140" y="64" text-anchor="middle" font-size="18" font-weight="800" fill="#7836a6">'+esc(fmt(a.paint_for))+' / '+esc(fmt(b.paint_against))+'</text><text x="140" y="125" text-anchor="middle" font-size="10" fill="#235898">TRIPLES · EFECTIVIDAD</text><text x="140" y="146" text-anchor="middle" font-size="17" font-weight="800" fill="#125bbd">'+esc(fmt(a.three_pct,"%"))+' / '+esc(fmt(b.opp_three_pct,"%"))+'</text></svg>';
  return '<article class="si-tactical-side"><div class="si-tactical-title">'+logo(g[side])+'<div><b>'+esc(short(g[side]))+' ataca</b><small>'+esc(short(g[other]))+' defiende</small></div>'+logo(g[other])+'</div>'+court+'<div class="si-tactical-row si-tactical-label"><span>Comparación</span><b>Anota / propio</b><b>Permite / rival</b></div>'+cell("Pintura · pts",a.paint_for,b.paint_against)+cell("Triples · %",a.three_pct,b.opp_three_pct,"%")+cell("Triples · pts",a.three_points,b.opp_three_points)+cell("Intentos de 3",a.three_attempts,b.opp_three_attempts)+cell("Rebotes ofensivos",a.off_rebounds,b.opp_off_rebounds)+cell("Pérdidas",a.turnovers,b.opp_turnovers)+ '<small>Muestra: '+esc(String(a.n??0))+'/'+esc(String(a.window??0))+' y '+esc(String(b.n??0))+'/'+esc(String(b.window??0))+' PJ · corte '+esc(a.through||"sin datos")+' / '+esc(b.through||"sin datos")+'</small></article>';
 };
 return '<section class="si-match-card si-tactical" data-si-tactical><h3 class="si-match-card-title"><span aria-hidden="true">◎</span> Inteligencia táctica</h3><small>Fortalezas de ataque frente a lo que permite el rival · hasta 10 partidos previos.</small><div class="si-tactical-grid">'+panel("away","home")+panel("home","away")+'</div><small>Promedios observados de planillas por partido, porcentajes de triples ponderados por intentos. — = sin dato verificable. Esquema de zonas, no ubicación real de tiros. Las diferencias no son probabilidades de victoria ni garantizan ventajas.</small></section>';
}

function siMatchSpotlights(g){
 const value=(p,k)=>Number.isFinite(p.values?.[k]?.mean)?numberES(p.values[k].mean):"—";
 const side=s=>{
  const profiles=(g[s+"_profiles"]||[]).filter(p=>typeof p.name==="string"&&p.n>=5&&Number.isFinite(p.values?.pts?.mean)&&(!p.last_roster||p.last_roster<g.date)).sort((a,b)=>b.values.pts.mean-a.values.pts.mean);
  const p=profiles[0],id=p?.nba_id??p?.id;
  const portrait=p&&/^\d+$/.test(String(id))?'<img class="si-spotlight-portrait" loading="lazy" alt="'+esc(p.name)+'" src="https://cdn.nba.com/headshots/nba/latest/260x190/'+esc(id)+'.png" onerror="this.hidden=true">':"";
  const injury=(g.context?.injuries?.clubs?.[s]?.players||[]).find(x=>p&&String(x.name).toLowerCase()===p.name.toLowerCase());
  return '<article class="si-spotlight si-match-'+s+'" data-si-player="'+s+'"><div class="si-spotlight-club">'+logo(g[s])+'<small>'+esc(short(g[s]))+'</small></div>'+(p?'<div class="si-spotlight-main">'+portrait+'<div><b>'+esc(p.name)+'</b><small class="si-spotlight-role">Líder anotador registrado</small><small>'+esc(p.n)+' PJ · '+esc(p.last_roster||"corte previo")+'</small></div></div><div class="si-spotlight-kpis">'+[["PTS","pts"],["REB","reb"],["AST","ast"]].map(([label,k])=>'<span><b>'+value(p,k)+'</b><small>'+label+'</small></span>').join("")+'</div><small>'+esc(injury?.status?"Reporte: "+injury.status:"Disponibilidad por confirmar")+'</small>':'<p>Sin jugador destacado verificable en este corte.</p>')+'</article>';
 };
 return '<section class="si-match-card si-match-spotlights" data-si-spotlights><h3 class="si-match-card-title"><span aria-hidden="true">★</span> Jugador emblemático</h3><div class="si-spotlight-grid">'+side("away")+side("home")+'</div><small>Selección objetiva por promedio de puntos entre los perfiles registrados; no confirma titularidad.</small><button class="si-link-button" data-tab="2">Ver todos los jugadores ›</button></section>';
}

let siPickHistory={snapshots:{},rows:[],provisionalSnapshots:{},provisionalRows:[]};
let siPostgame={games:[],summary:{}};
// Explain missing selections without repeating raw model or market references.
function siPickBlockers(g,d,kind,now=Date.now()){
 const q=g.market?.[kind==="winner"?"h2h":kind==="total"?"totals":"spreads"];
 const fresh=q&&Number.isFinite(Date.parse(q.published))&&Number.isFinite(Date.parse(q.observed))&&now>=Date.parse(q.published)&&now>=Date.parse(q.observed)&&now-Date.parse(q.published)<=7200000&&now-Date.parse(q.observed)<=7200000;
 const reason=[];
 if(![8,9,10].includes(d.report?.researchRevision)||d.report?.recommendationSchema!==2)reason.push("Informe IA actualizado pendiente.");
 if(d.report?.latestAttempt)reason.push("Último intento sin informe validado.");
 if(!q)reason.push("No hay línea de mercado registrada.");
 else if(!fresh)reason.push("Mercado desactualizado.");
 else if((q.books||0)<3)reason.push("Faltan referencias de mercado suficientes.");
 if(d.fusion?.[kind]?.score==null&&[8,9,10].includes(d.report?.researchRevision))reason.push(fresh&&Date.parse(q.observed)>Date.parse(d.report.updated)?"Las cuotas llegaron después del informe. Falta contrastarlas en el próximo análisis.":"El informe no cuenta con evidencia suficiente para este indicador.");
 return reason.length?'<small data-si-pick-blocker>'+esc(reason.join(" "))+'</small>':"";
}
function siPickLabel(g,kind,p){
 if(!p)return "Sin selección confirmada";
 if(kind==="total")return (p.side==="over"?"Alta de ":"Baja de ")+numberES(p.line)+" pts";
 return g[p.side]+(kind==="spread"?" "+(p.line>0?"+":"")+numberES(p.line):"");
}
function siPickLeg(g,kind,p){
 return {game:String(g.id),kind:kind==="total"?(p.side==="over"?"totalOver":"totalUnder"):kind,side:kind==="total"?"home":p.side,target:kind==="winner"?null:p.line};
}
function siCurrentPick(g,d,kind,now=Date.now()){
 const p=d.officialSelections?.[kind],x=d.fusion?.[kind];
 if(!p||!p.validated||!x?.validated||x.side!==p.side||d.provisional||stale||g.contextConflict||
    !(now<Date.parse(g.tip))||[g.status,g.result?.status,g.context?.live?.status].some(v=>/live|final|postpon|cancel|suspend/i.test(v||"")))return null;
 const q=g.market?.[{winner:"h2h",spread:"spreads",total:"totals"}[kind]];
 const recent=t=>Date.parse(t)<=now&&now-Date.parse(t)<=7200000;
 if(!(q?.books>=3)||!recent(q.published)||!recent(q.observed)||x.market!==q.fair)return null;
 const total=kind==="total";
 if(!(total?["over","under"]:["home","away"]).includes(p.side))return null;
 if(kind!=="winner"&&(!recent(p.published)||!Number.isFinite(q.point)||x.line!==q.point||
    p.line!==(kind==="spread"&&p.side==="away"?-q.point:q.point)))return null;
 const score=p.side==="home"||p.side==="over"?x.score:100-x.score;
 return Number.isFinite(x.score)&&Number.isFinite(p.score)&&p.score>=52&&p.score<=100&&Math.abs(score-p.score)<0.01?p:null;
}
// Display policy only. Compare validated estimates conditional on a decision, without reweighting.
function siPreferred(g,d){
 const ranked=["winner","total","spread"].map(kind=>({kind,p:siCurrentPick(g,d,kind)}))
  .filter(r=>r.p).sort((a,b)=>b.p.score-a.p.score);
 if(!ranked.length||ranked[1]&&Math.round(100*(ranked[0].p.score-ranked[1].p.score))<200)return null;
 const {kind,p}=ranked[0];
 return {kind,label:({winner:"Ganador",total:"Total",spread:"Hándicap"})[kind]+" · "+siPickLabel(g,kind,p),
  why:ranked.length===1?"Única selección validada y vigente.":"Mayor estimación entre las selecciones vigentes."};
}
function siProfileCheck(g,kind,p){
 if(!p||g.contextConflict)return "";
 const matches=(data.external_references?.observations||[]).filter(o=>o.date===g.date&&o.home===g.home&&o.away===g.away&&
  o.market===kind&&o.status==="pending"&&Date.parse(o.observed_at)<=Date.now()&&Date.parse(o.observed_at)<Date.parse(g.tip));
 return matches.map(o=>{
  const same=o.side===p.side;
  const comparable=kind==="winner"||o.line===(kind==="spread"&&!same?-p.line:p.line);
  return '<span>'+esc("@"+o.source+" · "+(!comparable?"Línea distinta, sin comparación":same?"Coincide con SI":"Difiere de SI"))+'</span>';
 }).join("");
}
function siSelectionPanel(g,d){
 const archived=Date.now()>=Date.parse(g.tip),report=d.report,row=d.row;
 const confirmed=siPickHistory.snapshots?.[String(g.id)]||report?.pickSnapshots?.[String(g.id)];
 const snapshot=confirmed||siPickHistory.provisionalSnapshots?.[String(g.id)]||report?.provisionalSnapshots?.[String(g.id)];
 const provisionalArchive=!confirmed&&!!snapshot;
 const stored=archived&&snapshot&&snapshot.tip===g.tip&&snapshot.home===g.home&&snapshot.away===g.away&&Date.parse(snapshot.observed)<Date.parse(g.tip);
 const source=stored?(provisionalArchive?"IA archivada · estimación provisional, no validada":"IA archivada · primera selección validada"):archived?"Sin selección IA prepartido registrada":d.provisional?"Análisis provisional · selecciones sin confirmar":"IA · veredicto unificado";
 const picks=stored?snapshot.selections||{}:archived?{}:d.displaySelections||d.officialSelections||{};
 const fusion=stored?snapshot.fusion:d.fusion;
 const best=siPreferred(g,d);
 const close=!best&&["winner","total","spread"].filter(k=>siCurrentPick(g,d,k)).length>1;
 const label=(kind,p)=>siPickLabel(g,kind,p);
 const card=(kind,title)=>{
  const p=picks[kind],lineDate=Date.parse(p?.published),now=Date.now();
  const old=kind!=="winner"&&p&&(!Number.isFinite(lineDate)||now-lineDate>7200000||lineDate>now);
  const detail=!p?(kind==="winner"&&!archived&&d.provisional&&d.side?"Tendencia provisional: "+g[d.side]+" · no es selección oficial":"Pendiente de consolidación IA."):kind==="winner"?"Ganador directo":(old?"Línea archivada":"Línea registrada")+" · "+(p.book||"mercado");
  const status=stored?(provisionalArchive?siPickHistory.provisionalRows:siPickHistory.rows)?.find(x=>String(x.id)===String(g.id)&&x.kind===kind)?.status:null;
  const mark=status==="win"?"✓ Acertado":status==="loss"?"✗ Fallado":status==="push"?"Nulo":null;
  const top=best?.kind===kind,active=siCurrentPick(g,d,kind);
  const leg=active&&siPickLeg(g,kind,active);
  const added=leg&&siParlay.some(x=>x.game===leg.game&&x.kind===leg.kind&&x.side===leg.side&&x.target===leg.target);
  const add=!active||siParlayFinalized?"":added?'<button class="si-ticket-link" data-si-parlay-jump="1">✓ En Mi Parlay · Ver</button>':
   '<button class="'+(top?"si-ticket-primary":"si-add-pick")+'" data-add-pick="'+kind+'" data-leg="'+esc(JSON.stringify(leg))+'" aria-label="Añadir a Mi Parlay · '+esc(label(kind,p))+'">'+(top?"+ Añadir a Mi Parlay":"+")+'</button>';
  const detailExtra=active?siProfileCheck(g,kind,p):"";
  const rate=p&&Number.isFinite(p.score)?'<b class="si-pick-rate">'+numberES(p.score)+'%</b>':"";
  return '<article class="si-pick-item'+(top?' si-best':'')+'" data-si-pick="'+kind+'"><small>'+esc(title)+(top?'<span class="si-best-tag">✓ Mejor recomendación</span>':'')+'</small><strong>'+esc(label(kind,p))+'</strong>'+rate+(top?'<span class="si-best-why">'+esc(best.why)+'</span>':"")+add+'<details data-keep="pick-'+esc(g.id)+'-'+kind+'"><summary>Ver detalle</summary><span>'+esc(detail)+'</span>'+detailExtra+(detailExtra?'<span>Comparación informativa, sin ajuste de porcentaje.</span>':"")+(p&&!stored&&!d.officialSelections?.[kind]?'<small>Pronóstico provisional · no validado</small>':"")+(p&&Number.isFinite(p.score)?'<span>Estimación experimental'+(kind==="winner"?"":" · sin nulos")+': '+numberES(p.score)+'%</span>':"")+(fusion?.[kind]?.reason&&snapshot?.revision!==9&&report?.researchRevision!==9?'<span>'+esc(siAiClean(fusion[kind].reason))+'</span>':"")+(!archived&&!p?siPickBlockers(g,d,kind):"")+'</details>'+(mark?'<b class="si-pick-'+status+'">'+esc(mark)+'</b>':"")+'</article>';
 };
 return '<section class="si-match-card si-picks" data-si-picks><h3 class="si-match-card-title"><span aria-hidden="true">◎</span> Recomendaciones generales</h3><small>'+esc(source)+(close?" · Sin preferencia clara entre las dos primeras opciones.":"")+(archived?" · No vigente":"")+'</small><div class="si-pick-grid">'+card("winner","Ganador")+card("total","Total de puntos")+card("spread","Hándicap")+'</div><small>Los porcentajes son estimaciones experimentales sin nulos. Un hándicap positivo puede cumplirse aunque el equipo pierda.</small></section>';
}
function siOpponentTrial(a){
 const replay=a.validation?.opponent_test,live=a.opponent_live;
 if(!replay?.n&&!live?.n)return "";
 const group=(sample,label)=>{
  if(!sample?.n)return "<p>Esperando los primeros resultados registrados antes del inicio.</p>";
  const rows=[["base","SI actual"],["season","SI + temporada"],["adjusted","SI + temporada ajustada por rival"]].map(([k,name])=>{
   const s=sample[k];
   if(!s||!Number.isFinite(s.brier))return "";
   const hits=s.decisions?numberES(100*s.wins/s.decisions)+" % · "+s.wins+" de "+s.decisions:"Sin decisión";
   return '<article><strong>'+name+'</strong><small>'+esc(hits)+' · Brier '+esc(s.brier.toFixed(4).replace(".",","))+'</small></article>';
  }).join("");
  return '<h3>'+label+' · '+sample.n+' partidos</h3><div class="si-lab-grid">'+rows+'</div>';
 };
 return '<section class="panel si-lab"><details data-keep="opponent-trial"><summary>¿Influye la fuerza del rival?</summary><p>Comparamos la probabilidad de victoria de SI con dos variantes que incorporan el margen de la temporada y la localía. Solo la última ajusta por la dificultad del calendario. Un Brier menor indica menos error en las probabilidades.</p>'+group(replay,"Temporada reconstruida")+group(live,"Seguimiento prepartido")+'<small>Prueba independiente. No modifica las recomendaciones. Los pronósticos al 50 % cuentan para Brier y se excluyen del porcentaje de aciertos.</small></details></section>';
}

function siLabPanel(lab){
 if(!lab?.held?.n)return "";
 const names={A:"Ritmo del video",B:"Por posesión",C:"Promedio simple",D:"SI actual",E:"Mixto táctico"};
 const number=x=>Number.isFinite(x)?x.toLocaleString("es-ES",{maximumFractionDigits:2}):"—";
 const group=(key,label)=>{
  const sample=lab[key];
  if(!sample?.n)return '<p>Las primeras proyecciones guardadas antes del juego se evaluarán al recibir los marcadores finales.</p>';
  const rows=Object.entries(names).map(([id,name])=>{
   const r=sample.models[id];
   const line=(market,title)=>{
    const x=r.lines?.[market];
    return x?'<span>'+title+' · '+x.win+' aciertos de '+(x.win+x.loss)+' · '+x.push+' nulos · '+x.pass+' sin selección</span>':"";
   };
   const rates=[["accuracy","Ganador"],["total","Total"],["margin","Margen"],["team","Por equipo"]].map(([field,title])=>{
    const value=r[field],error=field!=="accuracy";
    const best=error&&value===Math.min(...Object.values(sample.models).map(m=>m[field]));
    return '<div'+(best?' class="si-lab-min"':'')+'><span>'+title+'</span><b>'+number(value)+(!error&&Number.isFinite(value)?'%':'')+'</b></div>';
   }).join("");
   return '<article><strong>'+id+' · '+name+'</strong><div class="si-lab-values">'+rates+'</div><small>Ganador · '+r.wins+' de '+r.decisions+' decisiones</small>'+line("total","Alta / baja")+line("spread","Hándicap")+'</article>';
  }).join("");
  return '<details data-keep="lab-'+key+'"><summary>'+label+' · '+sample.n+' partidos</summary><div class="si-lab-grid">'+rows+'</div></details>';
 };
 return '<section class="panel si-lab" data-model-lab><h2>Comparación de modelos NBA</h2><p>El ganador se estima por el marcador proyectado. Las otras tres cifras son errores absolutos medios en puntos. El menor error de cada columna aparece en verde.</p>'+
  group("held","Histórico 2025–26")+group("season","Temporada 2026–27")+group("live","Guardados antes del inicio")+
  '<small>Prueba independiente de la recomendación. Se usan los diez juegos anteriores de cada equipo. El modelo mixto combina eficiencia, promedio, SI y una regresión táctica entrenada en 2024–25. Solo se evalúan líneas vigentes guardadas antes del inicio.</small></section>';
}

// The verified postgame series uses the latest eligible pre-tip forecast, not the
// mixed-market first-observation series below. Keep denominators explicit.
function siVerifiedWinnerPanel(report){
 const x=report?.summary?.base, n=x?.n,hits=x?.hits;
 const valid=Number.isInteger(n)&&n>=0&&Number.isInteger(hits)&&hits>=0&&hits<=n;
 const decisions=valid?n:0,win=valid?hits:0,loss=decisions-win;
 const rate=decisions?100*win/decisions:null;
 const format=x=>x.toLocaleString("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2});
 const value=rate===null?"Sin decisiones":format(rate)+"%";
 const updated=Date.parse(report?.updated);
 const stamp=Number.isFinite(updated)?" · corte "+new Date(updated).toLocaleString("es-VE",{timeZone:"America/Caracas"}):"";
 return '<article class="si-performance-stage" data-si-verified-winner><h3>Ganadores · histórico verificado desde 13/12</h3><div class="si-performance-kpi"><strong>'+esc(value)+'</strong><span>'+win+' aciertos · '+loss+' fallos<br>'+decisions+' decisiones evaluadas</span></div>'+
 (decisions?'<div class="si-performance-track" role="img" aria-label="'+esc(format(rate)+'% aciertos; '+format(100-rate)+'% fallos')+'"><i style="width:'+rate+'%"></i><i style="width:'+(100-rate)+'%"></i></div><small>Fallos: '+esc(format(100-rate))+'%</small>':'<small>Sin marcadores y proyecciones comparables en este corte.</small>')+
 '<small>Última proyección anterior al inicio y final verificado'+esc(stamp)+'. No incluye altas, bajas ni hándicaps.</small></article>';
}
function siAccuracyPanel(a){
 const start="2026-12-17",base="2026-12-13",hist=(a.history||[]).filter(r=>typeof r?.tip==="string"&&Number.isFinite(Date.parse(r.tip)));
 const toRows=rs=>rs.flatMap(r=>{
  const date=nbaDay.format(Date.parse(r.tip)),noSignal=Array.isArray(r.projected)&&r.projected.length===2&&r.projected[0]===r.projected[1],winner={date,kind:"winner",status:noSignal?"missing":r.hit===true?"win":r.hit===false?"loss":"missing"};
  return [winner,...[["totals","total"],["spreads","spread"]].map(([k,kind])=>({date,kind,status:r.markets?.[k]?.actual==="push"?"push":r.markets?.[k]?.hit===true?"win":r.markets?.[k]?.hit===false?"loss":"missing"}))];
 });
 const count=rs=>{const w=rs.filter(x=>x.status==="win").length,l=rs.filter(x=>x.status==="loss").length,n=w+l;return {w,l,n,p:n?100*w/n:null,push:rs.filter(x=>x.status==="push").length,missing:rs.filter(x=>x.status==="missing").length,pending:rs.filter(x=>x.status==="pending").length};};
 const block=(title,rs,note)=>{
  const c=count(rs),meter=x=>'<div class="si-performance-track"><i style="width:'+(x.p??0)+'%"></i><i style="width:'+(x.n?100-(x.p??0):0)+'%"></i></div>';
  const val=x=>x.p===null?"—":numberES(x.p)+"%";
  return '<article class="si-performance-stage"><h3>'+esc(title)+'</h3><div class="si-performance-kpi"><strong>'+esc(val(c))+'</strong><span>'+c.w+' aciertos · '+c.l+' fallos<br>'+c.n+' evaluables</span></div>'+meter(c)+[["winner","Ganador"],["total","Alta / baja"],["spread","Hándicap"]].map(([k,t])=>{const x=count(rs.filter(r=>r.kind===k));return '<div class="si-performance-metric"><div><b>'+t+'</b><b>'+esc(val(x))+'</b></div>'+meter(x)+'<small>'+x.w+'/'+x.n+' aciertos</small></div>';}).join("")+'<small>'+c.push+' nulos · '+c.missing+' sin registro · '+c.pending+' pendientes. '+esc(note)+'</small></article>';
 };
 const before=toRows(hist.filter(r=>nbaDay.format(Date.parse(r.tip))>=base&&nbaDay.format(Date.parse(r.tip))<start)),after=toRows(hist.filter(r=>nbaDay.format(Date.parse(r.tip))>=start)),ai=siPickHistory.rows||[],provisional=siPickHistory.provisionalRows||[];
 const daily=[...new Set([...before,...after,...ai,...provisional].map(r=>r.date))].sort().reverse().slice(0,30);
 return '<section class="panel si-performance" data-si-performance><h2>📊 Efectividad de Sport Intelligence</h2><p>Comparación desde la incorporación de inteligencia táctica · 17 de diciembre de 2026.</p><div class="si-performance-grid">'+siVerifiedWinnerPanel(siPostgame)+block("13–16 dic. · Modelo anterior",before,"Primera proyección y primera línea válida.")+block("Desde 17 dic. · Modelo base",after,"Misma metodología de auditoría para comparar.")+block("Desde 17 dic. · IA validada",ai,"Solo selecciones con cobertura validada.")+block("Desde 17 dic. · IA mostrada",provisional,"Primera tendencia prepartido recuperable, incluye validadas; no sumar ambas series.")+'</div><h3>Evolución diaria</h3><div class="si-performance-days">'+daily.map(date=>{const model=count([...before,...after].filter(x=>x.date===date)),v=count(ai.filter(x=>x.date===date)),p=count(provisional.filter(x=>x.date===date));return '<div><b>'+esc(date.slice(5))+'</b><span>Modelo '+model.w+'/'+model.n+' · '+(model.p===null?"—":numberES(model.p)+"%")+'</span><span>IA '+v.w+'/'+v.n+' · '+(v.p===null?"—":numberES(v.p)+"%")+'</span><span>Provisional '+p.w+'/'+p.n+' · '+(p.p===null?"—":numberES(p.p)+"%")+'</span></div>';}).join("")+'</div><small>Las ausencias y nulos no se cuentan como errores ni aciertos. No es rentabilidad y no demuestra una mejora hasta contar con una muestra suficiente.</small></section>';
}

function siPostgamePanel(){
 const rows=siPostgame.games||[],sum=siPostgame.summary||{},shadow=siPostgame.shadow||{};
 const val=x=>Number.isFinite(x)?numberES(x):"—";
 const signed=x=>Number.isFinite(x)?(x>0?"+":"")+numberES(x):"—";
 const paired=sum.paired;
 const brier=x=>Number.isFinite(x)?x.toFixed(4).replace(".",","):"—";
 const record=x=>val(x.hits)+"/"+val(x.decided)+" aciertos · Brier "+brier(x.brier);
 const comparison=paired?.base_home?.n&&paired.market_home?
  '<h3>Ganador en los mismos '+val(paired.base_home.n)+' partidos</h3><p>Modelo · '+record(paired.base_home)+'</p><p>Mercado · '+record(paired.market_home)+'</p><small>Un Brier menor indica menor error de probabilidad. El 50 % cuenta para Brier y se excluye del recuento de aciertos.</small>':"";
 const fusion=siPostgame.validated_fusion;
 const impact=Object.entries({winner:"Ganador",total:"Total",spread:"Hándicap"}).map(([key,label])=>{
  const x=fusion?.[key];
  if(!x?.score?.n)return "";
  return '<p><b>'+label+'</b> · '+val(x.score.n)+' decisiones, '+val(x.adjusted)+' ajustes. Brier antes de IA '+brier(x.baseline.brier)+' y después '+brier(x.score.brier)+'. Nulos aparte · '+val(x.pushes)+'</p>';
 }).join("");
 const ai=fusion?'<h3>Aporte de la IA</h3>'+(impact||'<p>Aún no hay selecciones validadas con resultado y datos comparables. Las tendencias provisionales se evalúan aparte.</p>'):"";
 const labels={model_market_disagreement:"Modelo y mercado discrepan",back_to_back:"Partido consecutivo",reported_out:"Bajas reportadas",availability_uncertain:"Disponibilidad incierta",injury_report_incomplete:"Reporte incompleto",late_availability_change:"Cambios de disponibilidad posteriores al corte"};
 const segment=Object.entries(siPostgame.segments||{}).map(([key,x])=>'<p><b>'+esc(labels[key]||key)+'</b> · '+x.n+' partidos · error total '+val(x.total_mae)+' pts · margen '+val(x.margin_mae)+' pts</p>').join("");
 const game=r=>{
  const team=s=>'<div><b>'+esc(r.teams[s])+'</b><p>Proyectado '+val(r.projected[s])+' · real '+val(r.actual[s])+' · error '+signed(r.team_errors[s])+'</p>'+(r.box?.[s]?'<small>Triples '+val(r.box[s].three_pct)+'% · pérdidas '+val(r.box[s].turnovers)+' · rebotes '+val(r.box[s].rebounds)+'</small>':'<small>Planilla completa no disponible.</small>')+(r.players?.[s]?.length?'<p>'+r.players[s].map(p=>esc(p.name)+' '+val(p.pts)+' pts').join(' · ')+'</p>':'')+'</div>';
  const news=(r.newsReferences||[]).filter(n=>String(n.url).startsWith("https://")).map(n=>'<p><a class="source" href="'+esc(n.url)+'" target="_blank" rel="noopener noreferrer">'+esc(n.provider||"Referencia periodística")+'</a> · '+esc(n.seen||"")+'</p>').join("");
  const observations=(r.observations||[]).filter(x=>String(x.url).startsWith("https://")).map(x=>'<p>'+esc(x.fact)+' · <a class="source" href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">Fuente</a></p>').join("");
  const injury=(r.injuries?.out||[]).map(x=>esc(r.teams[x.side]+": "+x.name)).join(" · ");
  return '<details class="si-section"><summary><b>'+esc(r.date+" · "+r.teams.away+" / "+r.teams.home)+'</b> · '+r.actual.away+'–'+r.actual.home+' · error total '+signed(r.total_error)+'</summary><p>Margen local: error '+signed(r.margin_error_home)+' pts · corte original '+esc(r.observed)+'</p>'+team("away")+team("home")+'<p>Modelo (local) '+val(r.base_home)+'% · mercado '+val(r.market_home)+'%.</p><p>Descanso visitante/local: '+val(r.rest.away)+' / '+val(r.rest.home)+' días. '+(injury?'Ausencias en el corte: '+injury:"Sin bajas verificadas en ese corte.")+'</p><small>'+esc((r.segments||[]).map(x=>labels[x]||x).join(" · "))+'</small>'+observations+news+'<small>Estos factores describen el partido; no demuestran causalidad.</small></details>';
 };
 return '<section class="panel" data-si-postgame><h2>Retroalimentación pospartido</h2><small>Desde 13/12 · últimas proyecciones previas al inicio y finales verificados.</small><div class="tiles">'+tile("Partidos",sum.n||0)+tile("Error total",val(sum.total_mae)+" pts")+tile("Error margen",val(sum.margin_mae)+" pts")+'</div>'+(rows.length?comparison+ai+'<h3>Factores y diferencias</h3>'+segment+'<h3>Partidos recientes</h3>'+rows.slice(0,40).map(game).join("")+'<h3>Calibración experimental</h3><p>'+val(shadow.n)+' partidos comparables · corrección solo en evaluación paralela. No se modifican probabilidades de producción sin validación independiente.</p>':'<p>Esperando el primer corte verificado.</p>')+'</section>';
}

// The 18:00 Caracas checkpoint is informational. Only verified selections establish completeness.
function siAnalysisNotice(g,d,now=Date.now()){
 const tip=Date.parse(g.tip),cut=Date.parse(g.date+"T18:00:00-04:00");
 if(!Number.isFinite(cut)||!(now<tip)||g.contextConflict||g.result?.status==="final"||g.context?.live?.status==="live")return "";
 const late=d?.report?.slot===g.date+":late";
 const complete=d&&!d.provisional&&["winner","total","spread"].every(k=>d.officialSelections?.[k]);
 const note=(title,body,when)=>'<div class="si-review-note" data-review-note><strong>'+esc(title)+(when?'<span class="si-review-time">'+esc(when)+' a las <time datetime="'+esc(g.date)+'T18:00:00-04:00">6:00 p. m.</time> (Venezuela)</span>':'')+'</strong><span>'+esc(body)+'</span></div>';
 if(complete)return note("Análisis completo disponible","Ganador, total y hándicap verificados con la información del último informe.");
 if(tip<=cut)return note("Revisión antes del partido","Este juego comienza antes de la revisión de la tarde. Consulta las novedades de lesiones y alineaciones antes del inicio.");
 if(now<cut){
  const when=nbaDay.format(now)===g.date?"Hoy":new Date(cut).toLocaleDateString("es-VE",{day:"numeric",month:"long",timeZone:"America/Caracas"});
  return note(d?.row?.reading?"Lectura disponible · revisión prevista":"Revisión de la jornada", "Las lesiones, los cambios de alineación y las cuotas pueden modificar la lectura. Consulta las novedades en la campana.",when);
 }
 if(!d)return "";
 if(d.entry?.status==="loading")return note("Consultando el último informe","Comprobando las actualizaciones de la jornada.");
 if(d.entry?.status==="error")return note("No se pudo actualizar el informe","Pulsa Actualizar para volver a consultarlo.");
 return note(late?"Revisión de la tarde disponible":"Informe de la tarde pendiente", "El análisis sigue siendo parcial. Consulta el detalle de cada selección para ver qué falta por verificar.");
}
function siJornadaNotice(games,now){
 const g=games.find(x=>Date.parse(x.tip)>Date.parse(x.date+"T18:00:00-04:00")&&now<Date.parse(x.tip)&&!x.contextConflict&&x.result?.status!=="final"&&x.context?.live?.status!=="live");
 return g?siAnalysisNotice(g,null,now):"";
}
function siInitialReading(g,d,now=Date.now()){
 const r=d?.row?.reading,c=r?.comparison,t=Date.parse(d?.report?.updated);
 if(!r||!c||!c.count||r.tip!==g.tip||r.home!==g.home||r.away!==g.away||
    !(t<=now&&now<Date.parse(g.tip))||g.contextConflict||g.result?.status==="final"||g.context?.live?.status==="live")return null;
 const side=d.officialSide||d.displaySelections?.winner?.side||r.side;
 const stamp=new Date(t).toLocaleTimeString("es-VE",{timeZone:"America/Caracas",hour:"2-digit",minute:"2-digit",hour12:false});
 const title=side?"Tendencia · "+g[side]:"Sin favorito claro";
 const count=side?c[side+"Leads"]:0;
 const agreement=side&&count>0?count+" de "+c.count+" "+(c.count===1?"modelo proyecta":"modelos proyectan")+" una victoria de "+g[side]+".":c.count+" de 5 modelos disponibles.";
 const explanation=[agreement,(c.count===1?"El total proyectado es de ":"La mediana del total es de ")+numberES(c.total)+" puntos.",r.split?"Los modelos discrepan sobre el ganador.":"",r.explanation||""].filter(Boolean).join(" ");
 return {title,explanation,stamp,count:c.count,side};
}
function siReadingAlerts(g){
 const rows=activeAlerts(contextData,data.games).filter(x=>x.game===String(g.id)&&x.type!=="final").slice(0,4);
 if(!rows.length)return "";
 return '<details class="si-match-card si-review-note" data-keep="changes-'+esc(g.id)+'" open><summary>Novedades del partido</summary>'+rows.map(x=>'<span>'+esc(new Date(x.stamp).toLocaleTimeString("es-VE",{hour:"2-digit",minute:"2-digit",timeZone:"America/Caracas",hour12:false})+" · "+x.message)+'</span>').join("")+'</details>';
}
function siAiVerdict(g,row,valid,warning,entry,ready,decision){
 const d=decision,archived=Date.now()>=Date.parse(g.tip);
 const preview=siPreview(g,d),score=archived?"":siProjectedScore(g);
 const reading=siInitialReading(g,d);
 const why=reading?.explanation||siModelWhy(g,preview);
 const best=siPreferred(g,d);
 let {title,reason,caution,confidence}=d;
 if(archived){title="Análisis prepartido archivado";reason=valid?siAiClean(row.verdict?.title)+" · "+siStoredSummary(row,entry.data,g):"Consulta el resultado y la proyección original.";caution="El partido ya comenzó o finalizó; no es una recomendación vigente.";}
 else if(preview.model&&(!d.row||d.fusion?.winner?.score===null)){title=preview.title;if(!d.row)reason="El modelo calcula los porcentajes con el historial deportivo. Falta el informe individual de OpenAI para contrastar el resultado. "+siFormContext(g,"");}
 else if(!d.row&&!d.side&&d.combined===null&&entry.status==="loading"){title="Preparando el análisis";}
 return '<div class="si-ai-verdict" data-ai-verdict><div class="si-ai-verdict-header"><div class="si-ai-verdict-top"><span>✦ '+(best?"MEJOR RECOMENDACIÓN":reading?"ANÁLISIS OPENAI · "+reading.stamp+" VET":preview.model&&!archived?"PROYECCIÓN MATEMÁTICA":"RECOMENDACIÓN SPORT INTELLIGENCE")+'</span></div><h3 data-ai-verdict-title>'+(best?.label||reading?.title||title).split(" · ").map(esc).join('<span class="si-title-divider"> · </span> ')+'</h3>'+(best?'<p class="si-model-why" data-model-why>'+esc(siAiClean(d.fusion[best.kind].reason)||best.why)+'</p>':why?'<p class="si-model-why" data-model-why>'+esc(why.replace(/(\d) (?=%|pts\b|puntos\b|partidos\b|simulaciones\b)/g,"$1\u00a0"))+'</p>':"")+'<span class="si-ai-verdict-confidence">'+esc(archived?"Archivo prepartido":d.provisional?"Análisis provisional · Confianza "+confidence.toLowerCase():"Confianza "+confidence.toLowerCase())+'</span></div>'+siAnalysisNotice(g,d)+(archived?"":siReadingAlerts(g))+siMatchEstimate(g,preview.model?{...d,estimate:{kind:"model"}}:d,preview.home)+(score?'<div class="si-match-card" data-projected-score><strong>'+esc(score)+'</strong></div>':"")+siSelectionPanel(g,d)+'<details class="si-ai-verdict-body si-match-card" data-keep="basis-'+esc(g.id)+'"><summary>Fundamento del análisis</summary><div class="si-foundation-text" data-ai-verdict-reason>'+siFoundationParagraphs(reason)+'</div></details>'+siTacticalCourt(g)+siMatchVisual(g)+siMatchSpotlights(g)+'<div class="si-match-caution"><span aria-hidden="true">↻</span><p><b>Actualización del análisis:</b> '+esc(caution)+'</p></div></div>';
}
function siMatchAi(g){
 siFetchAi(g.date);
 const entry=siAiReports.get(g.date)||{status:"loading"},report=entry.data,id=String(g.id),row=report?.consolidated?.find(x=>String(x.id)===id);
 const reportInjury=report?.injuryReports?.[id],currentInjury=contextData?.games?.[id]?.injuries?.report;
 const newerContext=!!(currentInjury&&(!reportInjury||Date.parse(currentInjury)>Date.parse(reportInjury)));
 const valid=report?.openai?.status==="ok"&&row&&typeof row.summary==="string"&&row.summary.trim()&&report.researchMode==="openai_web";
 const ref=valid?row.decisionReference:null;
 const q=g.market?.h2h,t=g.market?.totals;
 const recent=x=>Number.isFinite(Date.parse(x?.published))&&Date.now()-Date.parse(x.published)>=0&&Date.now()-Date.parse(x.published)<=7200000;
 const stamp=s=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleString("es-ES",{timeZone:"America/New_York",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+" ET":"sin fecha";
 const base=siAiPercent(g.distribution?.home_win)??siAiPercent(ref?.baseHome);
 const market=siAiPercent(q?.fair)??siAiPercent(ref?.marketHome);
 const decision=siEditorial(g);
 const warning=valid&&(newerContext||entry.status==="snapshot"||entry.status==="error"||entry.status==="pending"||report.latestAttempt||Date.now()>=Date.parse(g.tip));
 const ready=valid&&!warning&&row.coverage==="supported";
 const status=valid&&siInitialReading(g,decision)?(warning?"Lectura previa · revisa las novedades":row.coverage==="supported"?"Análisis IA disponible":"Análisis IA · verificación externa limitada"):valid&&report.researchStatus==="packet_analysis"&&!warning?"IA · sin verificación web":valid?(warning?"Informe anterior · requiere revisión":decision.provisional?"Análisis provisional":"Informe disponible"):({loading:"Consultando informe…",pending:"Informe aún no disponible",error:"No se pudo consultar el informe"}[entry.status]||"Informe pendiente");
 const links=valid?(row.sources||[]).filter(u=>typeof u==="string"&&u.startsWith("https://")).map((u,i)=>'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Fuente '+(i+1)+'</a>').join(" · "):"";
 const total=Number.isFinite(g.total)?numberES(g.total):"—",line=Number.isFinite(t?.point)?numberES(t.point):"—";
 return '<section class="panel si-ai-match" data-ai-match="'+esc(id)+'"><div class="si-ai-heading"><h2>✦ Inteligencia IA · conclusión</h2><span class="si-ai-state '+(!decision.provisional&&ready?"si-ai-ready":"si-ai-limited")+'" data-ai-state>'+esc(status)+'</span></div>'+siAiVerdict(g,row,valid,warning,entry,ready,decision)+'<div class="si-ai-totals"><div><small>Total proyectado</small><strong>'+total+'</strong></div><div><small>Línea '+(recent(t)?"reciente":"archivada")+'</small><strong>'+line+'</strong></div></div><details class="si-ai-detail" data-keep="ai-detail-'+esc(id)+'"><summary>Ver análisis completo, métricas originales y fuentes</summary>'+siAiBar("Proyección matemática original",base,g.away,g.home,"Modelo estadístico sin calibrar")+siAiBar("Referencia del mercado",market,g.away,g.home,(recent(q)?"Corte reciente: ":"Corte archivado: ")+stamp(q?.published))+(warning?'<p class="si-ai-warning">El análisis se conserva para consulta. '+(newerContext?"Existe un reporte de lesiones posterior. ":"")+'No representa una conclusión actualizada.</p>':"")+(valid?'<p class="si-ai-summary" data-ai-summary>'+esc(siStoredSummary(row,report,g))+'</p><small>OpenAI · '+esc(stamp(report.updated))+' · '+esc(row.coverage==="supported"?"Fuentes contrastadas":"Evidencia limitada")+'</small>'+(links?'<p class="si-ai-links">'+links+'</p>':""):'<p data-ai-empty>'+esc(entry.status==="loading"?"Cargando el análisis individual…":status+". Se conserva la proyección matemática por separado.")+'</p>')+'</details><button class="si-ai-reload" data-ai-reload="'+esc(g.date)+'">↻ Consultar informe actualizado</button><small>Estimaciones deportivas, no garantías.</small></section>';
}
function siDailySummary(date,now,expired){
 const games=data.games.filter(g=>g.date===date);
 return '<section class="panel si-gen"><h2>Escenarios de la jornada</h2>'+siJornadaNotice(games,now)+'<small>Conclusión disponible y datos originales del motor por separado. Datos: '+esc(data.updated||"—")+'</small>'+games.map(base=>{
 const g=overlayContext(base,contextData),p=slateProjection(g,now,expired);
 const valid=p.valid&&!stale&&!expired;
 return '<article class="si-section si-gen-card"><h3>'+esc(g.away+' · '+g.home)+'</h3><strong>'+esc(valid&&!p.archived?siPreview(g,siEditorial(g,now)).title:valid&&p.favorite?p.favorite+' · proyección original':'Proyección no disponible o vencida')+'</strong><p>'+esc(valid&&Number.isFinite(g.total)?'Marcador estimado: '+numberES(g.away_points)+' – '+numberES(g.home_points)+' · Total: '+numberES(g.total):'Consultar ficha del encuentro para el estado y resultados.')+'</p><p>'+esc(valid?(g.summary||'Sin fundamentos disponibles'):'')+'</p><small>'+esc(valid?'Estimación experimental sin calibrar; las lesiones no están incorporadas al modelo.':'No se presenta como pronóstico vigente.')+'</small></article>';
 }).join("")+(games.length?'':'<p>Sin encuentros registrados para esta fecha.</p>')+'</section>';
}
function siGenerator(now,expired){
 const dates=[...new Set(data.games.filter(g=>Date.parse(g.tip)>now).map(g=>g.date))].sort();
 return '<section class="panel si-gen"><h2>Generador · NBA</h2><div class="si-mode si-filters"><button data-gen-view="new" class="'+(siGen.view==="new"?"active":"")+'">Análisis personalizado</button><button data-gen-view="saved" class="'+(siGen.view==="saved"?"active":"")+'">Mis análisis</button><button data-page="assistant">Asistente SI</button></div>'+
 (siGen.view==="saved"?siSaved.map(x=>'<details class="si-group"><summary>'+esc(x.at)+'</summary>'+siEvidenceCards(x.rows)+'</details>').join("")||'<p>No hay análisis guardados.</p>':
 '<label for="gen-count">Cantidad de resultados</label><select id="gen-count">'+[1,5,10,20,50,100].map(n=>'<option '+(n===siGen.count?"selected":"")+'>'+n+'</option>').join("")+'</select><details class="si-group"><summary>Fechas · '+(siGen.days.length||"Todas")+'</summary>'+dates.map(d=>'<label class="si-gen-option"><input type="checkbox" data-gen-day="'+esc(d)+'" '+(siGen.days.includes(d)?"checked":"")+'> '+esc(d)+'</label>').join("")+'</details><label for="gen-kind">Indicadores</label><select id="gen-kind">'+[["all","Todos"],["winner","Ganador"],["total","Puntos totales"],["margin","Margen"],["players","Puntos de jugadores"]].map(([k,v])=>'<option value="'+k+'" '+(siGen.kind===k?"selected":"")+'>'+v+'</option>').join("")+'</select><label class="si-gen-option"><input id="gen-one" type="checkbox" '+(siGen.one?"checked":"")+'> Un análisis por partido</label><button class="si-gen-primary" data-gen-run="1">Generar análisis</button><small>Resultados independientes, no combinaciones ni garantías. Actualización con cada nueva carga de datos.</small>'+(siGen.run?'<h2>Tu análisis</h2>'+siEvidenceCards(siGenRows(now,expired))+'<button class="si-gen-primary" data-gen-save="1">Guardar análisis</button><button class="si-gen-primary" data-gen-run="1">Regenerar</button>':""))+'</section>';
}
function siAssistant(now,expired){
 const q=siGen.question.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const normalize=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const words=q.split(/[^a-z0-9]+/);
 const clubs=[...new Set(data.games.flatMap(g=>[g.away,g.home]))].filter(c=>q.includes(normalize(c))||words.includes(code(c).toLowerCase())||words.includes(normalize(short(c))));
 const date=data.games[selected]?.date;
 const dateMatch=q.match(/\b\d{4}-\d{2}-\d{2}\b/);
 const requested=dateMatch?.[0]||(/\bhoy\b/.test(q)?nbaDay.format(now):/\bmanana\b/.test(q)?new Date(Date.parse(nbaDay.format(now)+"T12:00:00Z")+86400000).toISOString().slice(0,10):date);
 const kind=/rebote|asistencia|triple/.test(q)?"unsupported":/jugador/.test(q)?"players":/total|puntos/.test(q)?"total":/margen|diferencia/.test(q)?"margin":/lesion|baja|riesgo|disponibilidad|por que|fundamento|analisis/.test(q)?"explain":"winner";
 const games=data.games.filter(g=>(!requested||g.date===requested)&&(!clubs.length||clubs.every(c=>[g.away,g.home].includes(c))));
 const rows=siCandidates(now,expired).filter(x=>x.kind===kind&&games.some(g=>g.id===x.id));
 let answer="";
 if(siGen.asked){
  if(!q)answer="<p>Escribe una consulta sobre la NBA.</p>";
  else if(stale||expired||!data.origin)answer="<p>Los datos no están vigentes. Actualiza la fuente antes de consultar proyecciones.</p>";
  else if(kind==="unsupported")answer='<p>Consulta las métricas individuales en Estadísticas. Este asistente no estima esos indicadores.</p><button data-page="statistics">Abrir Estadísticas</button>';
  else if(kind==="explain")answer=games.slice(0,6).map(base=>{const g=overlayContext(base,contextData);return explainPanel(g,memoryData,now)}).join("")||"<p>No hay partidos coincidentes con la fecha y equipos indicados.</p>";
  else if(!/gan|favorit|victor|pronostic|proye|total|puntos|margen|diferencia|jugador|probabilidad/.test(q))answer="<p>No puedo interpretar esa consulta con el motor local. Prueba con ganador, total, margen, lesiones o fundamento del análisis.</p>";
  else answer=siEvidenceCards(rows.slice(0,10));
 }
 return '<section class="panel si-gen"><h2>Asistente virtual SI</h2><p>Consulta el motor NBA con evidencia registrada. Motor local de reglas, no IA generativa.</p><p>Fecha de referencia: '+esc(requested||"Sin fecha")+'</p><label for="si-question">Escribe tu consulta</label><input id="si-question" maxlength="250" value="'+esc(siGen.question)+'" placeholder="Ej.: ¿Por qué son favoritos los Celtics hoy?"><button class="si-gen-primary" data-si-ask="1">Consultar</button><p><small>Ejemplos: favoritos hoy, total de Lakers, riesgos de Boston Celtics, margen mañana.</small></p>'+(siGen.asked?'<h3>Respuesta basada en datos SI</h3><small>'+esc(siGen.question)+'</small>'+answer+'<small>Corte de datos: '+esc(data.updated||"Sin fecha")+'</small>':"")+'</section>';
}

let siParlayDay=null,siParlayDraft=null;
function siRestoreParlayDraft(container){
 const form=container.querySelector("#si-parlay-form");
 if(!form)return;
 const draft=siParlayDraft;
 if(draft){
  for(const k of ["game","kind","target"]){
   const field=form.elements[k];
   if(draft[k]!=null&&(field.tagName!=="SELECT"||[...field.options].some(o=>o.value===draft[k])))field.value=draft[k];
  }
 }
 siParlayFields(form);
 if(draft&&form.elements.game.value===draft.game&&["away","home"].includes(draft.side))form.elements.side.value=draft.side;
}
function draw() {
  const previousParlay=document.querySelector("#si-parlay-form");
  if(previousParlay)siParlayDraft=Object.fromEntries(new FormData(previousParlay));
  const openKeys=new Set([...document.querySelectorAll("details[data-keep][open]")].map(x=>x.dataset.keep));
  const chartChoices=new Map([...document.querySelectorAll(".profile-card[data-keep] .player-chart-select")].map(x=>[x.closest(".profile-card").dataset.keep,x.value]));
  const now = Date.now();
  upcoming(now);
  const liveStrip=$("si-live-strip");if(liveStrip){const markup=sport==="NBA"&&page==="dashboard"?siLiveStrip(data,contextData,now,stale):"";const sc=liveStrip.querySelector(".si-live-scroll")?.scrollLeft||0;liveStrip.hidden=!markup;liveStrip.innerHTML=markup;if(liveStrip.querySelector(".si-live-scroll"))liveStrip.querySelector(".si-live-scroll").scrollLeft=sc;}
  const expired =
    data.origin && now - Date.parse(data.origin.published) > 48 * 3600000;
  const today = nbaDay.format(now);
  const date = data.games[selected]?.date;
  const count = data.games.filter((g) => g.date === date).length;
  document.querySelector(".toolbar").hidden=page!=="dashboard";
  $("si-day-title").textContent=page==="dashboard"?"Jornada "+sport:"";
  $("si-day-label").textContent=page==="dashboard"&&sport==="NBA"&&date?new Date(date+"T12:00:00Z").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}):"";
  if((page==="dashboard"||page==="generator")&&sport==="NBA"&&date)siFetchAi(date);
  const highlights=$("si-highlights");highlights.hidden=true;highlights.innerHTML=highlights.hidden?"":siHighlights(data,contextData,date,now,stale||expired);

  if(page==="dashboard")$("other").innerHTML="";
  let railsVisible=page==="dashboard"&&sport==="NBA"&&!!date&&window.matchMedia("(min-width: 1280px)").matches;
  document.querySelector(".app").classList.toggle("si-wide-dashboard",railsVisible);
  const leftRail=$("si-desktop-left"),rightRail=$("si-desktop-right");
  leftRail.hidden=rightRail.hidden=!railsVisible;
  const dashboard=$("dashboard");
  if(railsVisible){
    dashboard.tabIndex=0;
    if(dashboard.dataset.match!==String(data.games[selected].id))dashboard.scrollTop=0;
    dashboard.dataset.match=String(data.games[selected].id);
    if(leftRail.dataset.day!==date){
      leftRail.scrollTop=rightRail.scrollTop=0;
      leftRail.dataset.day=date;
    }
  }else{
    dashboard.removeAttribute("tabindex");
    delete dashboard.dataset.match;
  }
  if(railsVisible){try{const rails=siDesktopRails(data,contextData,newsData,date,now,stale||expired);leftRail.innerHTML=rails.left;rightRail.innerHTML=rails.right;siRestoreParlayDraft(rightRail);leftRail.querySelector('[data-open-match="'+selected+'"]')?.setAttribute("aria-current","true");}catch(e){railsVisible=false;leftRail.hidden=rightRail.hidden=true;document.querySelector(".app").classList.remove("si-wide-dashboard");console.warn("SI desktop panels",e);}}
  else{leftRail.innerHTML=rightRail.innerHTML="";}
  document.querySelector(".app").classList.toggle("si-in-match",page==="dashboard"&&sport==="NBA"&&showMatch&&!railsVisible);
  const unread=activeAlerts(contextData,data.games,now).filter(x=>!readAlerts.includes(x.id)).length;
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
    if(page==="more"){
      $("other").innerHTML='<section class="panel si-more"><h2>Más</h2>'+[["standings","Tabla de posiciones"],["sources","Fuentes"],["generator","Generador"],["alerts","Alertas"]].map(([k,v])=>'<button data-page="'+k+'">'+v+' ›</button>').join("")+'</section>';
      return;
    }
    if(page==="parlay"){
      if(!data.games.some(g=>g.date===siParlayDay))siParlayDay=date||null;
      siFetchAi(siParlayDay);
      $("other").innerHTML=siParlayCard(data,contextData,siParlayDay,now,stale||expired,true);
      siRestoreParlayDraft($("other"));
      return;
    }
    if(page==="generator"){ $("other").innerHTML=sport==="NBA"?siDailySummary(date,now,expired)+siAiReportPanel(date):'<section class="panel"><h2>Generador · '+esc(sport)+'</h2><p>El motor de este deporte todavía no está disponible. No se utilizan datos NBA para otros deportes.</p></section>'; return; }
    if(page==="assistant"){ $("other").innerHTML=sport==="NBA"?siAiReportPanel(date)+siAssistant(now,expired):'<section class="panel"><h2>Asistente SI</h2><p>Solo NBA dispone de un motor verificado.</p></section>'; return; }
    if(page==="statistics") { $("other").innerHTML=siExplorer(data,centerState); return; }
    if(page==="standings") { $("other").innerHTML=siConferenceTable(data,conference); return; }
    if(page==="alerts") { $("other").innerHTML=alertPanel(activeAlerts(contextData,data.games,now),readAlerts,alertFilter) + noticeSettings(); return; }
    let a = data.audit || {};
    $("other").innerHTML =
      page === "audit"
        ? siAccuracyPanel(a) + siLabPanel(a.model_lab) + siOpponentTrial(a) + siPostgamePanel() + calibrationPanel(a) + memoryOverview(memoryData) + manualSlatePanel(manualStatus,date) + contextAudit(data.games, contextData, data.updated) + performance(a)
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
      '<section class="panel empty">No hay partidos disponibles en el registro. <button onclick="document.getElementById(\'refresh\').click()">Reintentar carga</button></section>';
    return;
  }
  if(!showMatch){ $("game").innerHTML=compactSlate(data,contextData,day,now,stale||expired,slateFilter,slateQuery)+(manualStatus?'<section class="panel"><small>Última consulta de resultados: '+esc(new Date(manualStatus.at).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET · '+esc(manualStatus.message)+'</small></section>':""); return; }
  if(!g.away_form||!g.home_form){
    $("game").innerHTML='<button class="match-back" data-back-slate="1">‹ Jornada</button>'+siMatchHeader(overlayContext(g,contextData),now)+'<section class="panel">Estadísticas pendientes de actualización.</section>';
    return;
  }
  const archived = Date.parse(g.tip) <= now;
  if (archived) g = { ...g };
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
    content=siMatchAi(g)+wrap("base-projection","Proyección matemática preliminar (no validada por IA)",siProjection(g,now,stale||expired,siView,siBriefing(g,data,memoryData,contextData,newsData,now,stale||expired)))+(archived?siSimpleFinal(g):"")+wrap("arguments","¿Por qué este análisis?",explainPanel(g,memoryData,now))+wrap("market","Líneas y referencias",marketsPanel(g)+marketHistoryPanel(g))
      +wrap("context","Disponibilidad y actualización",scanPanel(g,scanStatus)+contextPanel(g))
      +wrap("impact","Impacto de bajas",injuryStudyPanel(g,now))
      +wrap("news","Noticias y fuentes externas",newsPanel(g,newsData,now))
      +wrap("compare","Comparativa de equipos",'<section class="panel">'+compare(g)+(g.away_advanced_stale||g.home_advanced_stale?'<small>Estadísticas avanzadas con corte anterior.</small>':"")+'<small>Por 100 posesiones estimadas / ritmo.</small></section>');
  }
  if(tab===1){content=periodHistoryPanel(g,memoryData,now);}
  if(tab===3){
    content=recentComparison(g)+wrap("teamadv","Estadísticas avanzadas de equipo",siMatchTeamStats(g))+wrap("h2h","Enfrentamientos anteriores",headToHeadPanel(g,data,memoryData,contextData,now))

      +wrap("range","Rango de puntos y marcador",'<section class="panel"><div class="tiles">'+tile("Límite inferior",fmt(d.total_range80?.[0]))+tile("Límite superior",fmt(d.total_range80?.[1]))+'</div><small>Intervalo central 80%, si hay suficientes residuos. No calibrado.</small><p>'+esc(g.away)+' '+fmt(g.away_points)+' · '+esc(g.home)+' '+fmt(g.home_points)+'</p></section>')
      +wrap("memory","Memoria deportiva",memoryPanel(g,memoryData,now,data.through,data.memory_added||[]))
      +wrap("models","Modelos y evidencia",evidence(g))
      +wrap("details","Estadísticas detalladas",details(g));
  }
  if(tab===2){
    content=playerProfilesPanel(g,now,true)+wrap("lineup","Último quinteto registrado",siLineup(g))+wrap("matrix","Estadísticas individuales avanzadas",siPlayerTable(g))
      +wrap("injuries","Disponibilidad oficial",contextPanel(g,true))
      +wrap("individual","Impacto y registros individuales",playersPanel(g))
      +wrap("rotation","Rotaciones anteriores",rotation(g));
    if(!(g.home_profiles?.length||g.away_profiles?.length))content='<section class="panel"><h2>Jugadores clave</h2>'+people(g)+'</section>'+content;
  }
  if(tab===4)content=siLeaders(g);
  $("game").innerHTML =
    '<button class="match-back" data-back-slate="1">‹ Jornada</button>' + siMatchHeader(g,now) +
    `<nav class="tabs" aria-label="Detalle del partido">${tabs.map((x, i) => `<button data-tab="${i}" class="${i === tab ? "active" : ""}" aria-pressed="${i === tab}">${x}</button>`).join("")}</nav>` +
    content + (archived || tab!==0 ? "" : wrap("quality","Calidad y límites del análisis",qualityPanel(evidenceQuality(g,data.updated,now,stale||expired)))) + (archived ? wrap("manual","Verificación del marcador",manualSlatePanel(manualStatus,day)) : tab!==0 ? wrap("scan","Actualización de fuentes",scanPanel(g,scanStatus)) : "") + (tab===0 ? wrap("day","Otros partidos de la jornada",qualityList(data.games,contextData,data.updated,day,now,minimumQuality,stale||expired)) : "");
  document.querySelectorAll("details[data-keep]").forEach(el=>{if(openKeys.has(el.dataset.keep))el.open=true;});
  document.querySelectorAll(".profile-card[data-keep] .player-chart-select").forEach(el=>{const v=chartChoices.get(el.closest(".profile-card").dataset.keep);if(v&&[...el.options].some(o=>o.value===v)){el.value=v;setPlayerChart(el);}});
}
$("day").onchange = (e) => {
  selected = Math.max(
    0,
    data.games.findIndex((x) => x.date === e.target.value),
  );
  showMatch = false;
  slateFilter="all";
  tab = 0;
  draw();
};
$("fixture").onchange = (e) => {
  selected = Number(e.target.value);
  showMatch = true;
  tab = 0;
  draw();
};
function siParlayFields(form){
 const game=data.games.find(g=>String(g.id)===form.elements.game.value);
 const kind=form.elements.kind.value,side=form.elements.side,target=form.elements.target;
 const old=side.value;
 side.replaceChildren();
 const option=(value,label)=>{const o=document.createElement("option");o.value=value;o.textContent=label;side.append(o);};
 if(game){option("","Seleccionar equipo");option("away",game.away);option("home",game.home);if(old==="away"||old==="home")side.value=old;}
 else option("","Primero selecciona el partido");
 const total=kind.startsWith("total"),points=kind!=="winner",spread=kind==="spread";
 target.min=spread?"-500":"0";
 target.placeholder=spread?"Ej. -3,5 o +3,5":"Ej. 110,5";
 form.querySelector("[data-parlay-line-label]").textContent=spread?"Hándicap (con signo)":"Línea de puntos";
 form.querySelector("[data-parlay-team]").hidden=total;
 side.disabled=total||!game;side.required=!total;
 form.querySelector("[data-parlay-line]").hidden=!points;target.disabled=!points;target.required=points;
}
document.addEventListener("change",e=>{
 if(e.target.id==="si-parlay-date"){siParlayDay=e.target.value;draw();return;}
 const f=e.target.closest("#si-parlay-form");
 if(!f)return;
 if(e.target.name==="game"){f.elements.side.value="";siParlayFields(f);}
 if(e.target.name==="kind")siParlayFields(f);
});
document.addEventListener("submit",e=>{
 const f=e.target;if(f.id!=="si-parlay-form")return;e.preventDefault();
 const v=new FormData(f),game=String(v.get("game")||""),kind=String(v.get("kind")||""),side=String(v.get("side")||(kind.startsWith("total")?"home":"")),raw=String(v.get("target")||""),target=Number(raw);
 const error=m=>{const el=f.querySelector("#si-parlay-error");if(el)el.textContent=m;};
 if(!data.games.some(g=>String(g.id)===game)||!["winner","spread","teamOver","teamUnder","totalOver","totalUnder"].includes(kind)||(!kind.startsWith("total")&&!["away","home"].includes(side)))return error("Selecciona un partido y mercado válidos.");
 if(kind!=="winner"&&(!raw.trim()||!Number.isFinite(target)||target<(kind==="spread"?-500:0)||target>500||!Number.isInteger(target*2)))return error("Indica una línea válida, en puntos enteros o medios puntos.");
 const leg={game,kind,side:kind.startsWith("total")?"home":side,target:kind==="winner"?null:target};
 if(siParlay.some(x=>x.game===leg.game&&x.kind===leg.kind&&x.side===leg.side&&x.target===leg.target))return error("Esta selección ya existe.");
 if(siParlay.length>=60)return error("Máximo 60 selecciones.");
 siParlay.push(leg);siParlaySave();draw();
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if(b.closest(".si-suggest")){siSuggestClick(b,page==="parlay"?siParlayDay:data.games[selected]?.date);return;}
  if(b.dataset.addPick){
    const g=overlayContext(data.games[selected],contextData),kind=b.dataset.addPick;
    const p=siCurrentPick(g,siEditorial(g),kind);
    if(!p||siParlayFinalized||stale||Date.now()>=Date.parse(g.tip)){draw();return;}
    const leg=siPickLeg(g,kind,p);
    if(b.dataset.leg!==JSON.stringify(leg)){draw();return;}
    if(siParlay.length>=60){alert("Mi Parlay admite hasta 60 selecciones.");return;}
    if(siParlay.some(x=>x.game===leg.game&&x.kind===leg.kind&&x.side===leg.side&&x.target===leg.target)){draw();return;}
    siParlay.push(leg);siParlaySave();draw();

    return;
  }
  if(b.dataset.siParlayJump){
    sport="NBA";showMatch=false;
    page=window.matchMedia("(min-width: 1280px)").matches&&data.games.length?"dashboard":"parlay";
    draw();
    if(page==="dashboard"&&!$("si-desktop-right").querySelector(".si-parlay-card")){page="parlay";draw();}
    if(page==="dashboard")$("si-desktop-right").scrollTop=0;
    else window.scrollTo(0,0);
    return;
  }
  if(b.dataset.starIndex!==undefined){siStarIndex=Number(b.dataset.starIndex)||0;draw();return;}
  if(b.dataset.starStep){siStarIndex+=Number(b.dataset.starStep)||0;draw();return;}
  if(b.dataset.parlayCollapse){siParlayCollapsed=!siParlayCollapsed;draw();return;}
  if(b.dataset.parlayFinish){siParlayFinalized=!siParlayFinalized;siParlayCollapsed=siParlayFinalized;siParlaySave();draw();return;}
  if(b.dataset.parlayRemove!==undefined){const i=Number(b.dataset.parlayRemove);if(Number.isInteger(i)&&i>=0&&i<siParlay.length){siParlay.splice(i,1);siParlaySave();draw();}return;}
  if(b.dataset.parlayClear){if(confirm("¿Limpiar todas las selecciones de este ticket?")){siParlay=[];siParlayFinalized=false;siParlayCollapsed=false;siParlaySave();draw();}return;}
  if(b.dataset.genView){siGen.view=b.dataset.genView;draw();return;}
  if(b.dataset.genRun){siGen.run=true;draw();return;}
  if(b.dataset.genSave){const now=Date.now(),expired=!data.origin||now-Date.parse(data.origin.published)>48*3600000;const rows=siGenRows(now,expired);if(rows.length){siSaved=[{at:new Date(now).toLocaleString("es"),rows},...siSaved].slice(0,20);try{localStorage.setItem("si-generated-v1",JSON.stringify(siSaved))}catch(e){}siGen.view="saved";draw();}return;}
  if(b.dataset.aiReload){siFetchAi(b.dataset.aiReload,true);draw();return;}
  if(b.dataset.siAsk){siGen.question=$("si-question").value;siGen.asked=true;draw();return;}
  if(b.dataset.centerMode){centerState.mode=b.dataset.centerMode;centerState.profile="";centerState.query="";centerState.compareA="";centerState.compareB="";draw();return;}
  if(b.dataset.centerView){centerState.view=b.dataset.centerView;centerState.profile="";draw();return;}
  if(b.dataset.teamPlayer){centerState.club=centerState.profile;centerState.mode="players";centerState.view="search";centerState.profile=b.dataset.teamPlayer;centerState.profileTab="overview";draw();window.scrollTo(0,0);return;}
  if(b.dataset.centerProfile){centerState.profile=b.dataset.centerProfile;centerState.profileTab="overview";draw();window.scrollTo(0,0);return;}
  if(b.dataset.centerBack){centerState.profile="";draw();return;}
  if(b.dataset.centerProfileTab){centerState.profileTab=b.dataset.centerProfileTab;draw();return;}
  if(b.dataset.centerClear){centerState.compare=[];draw();return;}
  if(b.dataset.centerPlayer){const id=b.dataset.centerPlayer;centerState.compare=centerState.compare.includes(id)?centerState.compare.filter(x=>x!==id):[...centerState.compare.slice(-1),id];draw();return;}
  if(b.dataset.conference){conference=b.dataset.conference;draw();return;}
  if(b.dataset.slateFilter){slateFilter=b.dataset.slateFilter;draw();return;}
  if(b.dataset.siView){siView=b.dataset.siView;draw();return;}
  if(b.dataset.backSlate){showMatch=false;tab=0;draw();$("si-desktop-left").querySelector(".si-fixture[aria-current]")?.focus();window.scrollTo(0,0);return;}
  if(b.dataset.slateDay){const i=data.games.findIndex(g=>g.date===b.dataset.slateDay);if(i>=0){selected=i;showMatch=false;tab=0;slateFilter="all";slateQuery="";draw();}return;}
  if(b.dataset.openMatch!=null){const i=Number(b.dataset.openMatch);if(data.games[i]){selected=i;showMatch=true;page="dashboard";tab=0;siView="summary";draw();window.scrollTo(0,0);}return;}
  if(b.dataset.selectAlerts){document.querySelectorAll("[data-alert-check]").forEach(x=>x.checked=true);return;}
  if(b.dataset.deleteAlert||b.dataset.deleteSelected||b.dataset.deleteAll){
    const ids=b.dataset.deleteAll?activeAlerts(contextData,data.games).map(x=>x.id):b.dataset.deleteAlert?[b.dataset.deleteAlert]:[...document.querySelectorAll("[data-alert-check]:checked")].map(x=>x.value);
    if(!ids.length)return;
    if(b.dataset.deleteAll&&!confirm("¿Borrar todas las alertas actuales?"))return;
    deletedAlerts=[...new Set([...deletedAlerts,...ids])];
    try{localStorage.setItem("si-deleted-alerts",JSON.stringify(deletedAlerts));}catch(e){alert("No se pudo conservar el borrado en este navegador.");}
    draw();return;
  }
  if(b.dataset.notices||b.dataset.enablePush) { toggleNotices(!!b.dataset.enablePush); } else if(b.dataset.readAlert || b.dataset.readAll) {
    const ids=b.dataset.readAll?activeAlerts(contextData,data.games).map(x=>x.id):[b.dataset.readAlert];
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
    if(page==="parlay")sport="NBA";
    if(page==="dashboard"){showMatch=false;tab=0;siView="summary";slateFilter="all";slateQuery="";}
    draw();
    if(page==="dashboard"){$("dashboard").scrollTop=0;$("si-desktop-left").scrollTop=0;}
    window.scrollTo(0,0);
  }
});
function setPlayerChart(el){el.closest(".profile-chart").querySelectorAll("[data-series]").forEach(x=>x.hidden=x.dataset.series!==el.value);}

document.addEventListener("change",e=>{if(e.target.id==="gen-count"){siGen.count=Number(e.target.value);draw();return;}if(e.target.id==="gen-kind"){siGen.kind=e.target.value;draw();return;}if(e.target.id==="gen-one"){siGen.one=e.target.checked;draw();return;}if(e.target.dataset.genDay){const d=e.target.dataset.genDay;siGen.days=e.target.checked?[...new Set([...siGen.days,d])]:siGen.days.filter(x=>x!==d);draw();return;}const fields={"center-window":"window","center-club":"club","center-metric":"metric","center-team-metric":"teamMetric","center-query":"query","center-compare-a":"compareA","center-compare-b":"compareB"};if(fields[e.target.id]){centerState[fields[e.target.id]]=e.target.value;draw();return;}if(e.target.matches(".player-chart-select")){setPlayerChart(e.target);}else if(e.target.id==="quality-filter"){minimumQuality=Number(e.target.value)||1;draw();}else if(e.target.id==="alert-filter"){alertFilter=e.target.value;draw();}});


async function refreshPregame(cards,day){
  const controller=new AbortController();
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("Tiempo límite"));},15000);});
  const stamp=()=>Date.now();
  // Fetch latest published source from the repository, even before Pages finishes deploying.
  const latest=(window.siPrivate?window.siPrivate("/private/context.json",{signal:controller.signal}):fetch("context.json",{cache:"no-store",signal:controller.signal})).then(async r=>{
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

async function siLoadJson(path, timeout=25000) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeout);
  try {
    const response = window.siPrivate&&/^(data|memory|news|postgame|pick-history|context)\.json$/.test(path)
      ? await window.siPrivate("/private/"+path,{signal:controller.signal})
      : await fetch(path,{cache:"no-store",signal:controller.signal});
    if(!response.ok) throw Error("HTTP "+response.status);
    return await response.json();
  } finally {clearTimeout(timer);}
}
let siLastResultsAt=0,siLiveBusy=false,siResultsFlight=null;
const SI_LIVE_INTERVAL=30000;
const liveDateShift=(day,n)=>new Date(Date.parse(day+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
function siLiveDates(now=Date.now()){
 const today=nbaDay.format(now),yesterday=liveDateShift(today,-1);
 const unresolved=g=>!siFinalAudit(overlayContext(g,contextData));
 const candidates=data.games.filter(g=>unresolved(g)&&Number.isFinite(Date.parse(g.tip)));
 // Include the whole current jornada, delayed games, overnight games and ticket
 // legs independently of the open tab or selected fixture.
 const recent=candidates.filter(g=>(g.date===today||g.date===yesterday)&&Date.parse(g.tip)<=now+20*60000);
 const tickets=candidates.filter(g=>siParlay.some(x=>x.game===String(g.id))&&Date.parse(g.tip)<=now+20*60000);
 const active=[...new Set([...recent,...tickets].map(g=>g.date))];
 // Prioritize today, then yesterday and oldest unresolved ticket dates. Limit
 // requests for historical tickets; they are also reconciled by published data.
 const priority=[today,yesterday,...active.filter(d=>d!==today&&d!==yesterday).sort().reverse()];
 return priority.filter(d=>active.includes(d)).slice(0,3);
}
async function siPublicScoreJson(url,timeout=6500){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const response=await fetch(url,{cache:"no-store",signal:controller.signal,credentials:"omit",headers:{Accept:"application/json"}});
  if(!response.ok)throw Error("HTTP "+response.status);
  const age=Number(response.headers.get("age")||0);
  if(!Number.isFinite(age)||age>120)throw Error("Fuente en caché antigua");
  const payload=await response.json();
  return {payload,observed:Date.now()-Math.max(0,age)*1000};
 }finally{clearTimeout(timer);}
}
async function siDayResults(day){
 const cards=data.games.filter(g=>g.date===day),errors=[];
 const evaluate=records=>Object.values(records).filter(r=>r.result||r.live?.status==="live").length;
 // A successful response with only scheduled games must not suppress the
 // fallback when the scheduled tip has passed.
 const due=cards.filter(g=>Date.parse(g.tip)<=Date.now()&&!siFinalAudit(overlayContext(g,contextData)));
 let records={},source="";
 try{
  const {payload}=await siPublicScoreJson(slateUrl(day));
  records=slateRecords(payload,cards,day,Date.now());source="Ball Exclusives";
 }catch(e){errors.push("Ball Exclusives");}
 if(due.some(g=>!records[g.id]?.result&&records[g.id]?.live?.status!=="live")||!Object.keys(records).length){
  let backup;
  if(window.siPrivate){
   try{
    const r=await window.siPrivate("/private/live?date="+encodeURIComponent(day),{signal:AbortSignal.timeout(8500),allowUnavailable:true});
    // 404/403 from older deployed Worker must not sign the user out. The
    // session is checked independently by session.js.
    if(!r.ok)throw Error("HTTP "+r.status);
    const x=await r.json();
    backup=espnSlateRecords(x.payload,cards,day,x.observed,Date.now());
   }catch{errors.push("respaldo servidor");}
  }
  if(!backup||!Object.keys(backup).length||due.some(g=>!records[g.id]?.result&&records[g.id]?.live?.status!=="live"&&!backup[g.id]?.result&&backup[g.id]?.live?.status!=="live"))try{
   const x=await siPublicScoreJson(espnScoreUrl(day));
   const direct=espnSlateRecords(x.payload,cards,day,x.observed,Date.now());
   backup=mergeSlate({games:backup||{}},{games:direct}).games;
  }catch{errors.push("ESPN");}
  if(backup&&Object.keys(backup).length){
   if(!Object.keys(records).length)records=backup;
   else{
    // Preserve conflicting finals for review; keep primary live score when
    // both have one. Complement games missing from the primary provider.
    for(const [id,r] of Object.entries(backup)){
     const prior=records[id];
     if(!prior||r.result||!prior.result&&prior.live?.status!=="live")
      records[id]=mergeSlate({games:{[id]:prior||r}},{games:{[id]:r}}).games[id];
    }
   }
   source=source?source+" / ESPN":"ESPN";
  }
 }
 return {records,source,errors,covered:evaluate(records)};
}
async function siRefreshResults(days,now=Date.now()){
 const unique=[...new Set(days.filter(Boolean))].slice(0,3);
 if(!unique.length)return;
 if(siResultsFlight)return siResultsFlight;
 siResultsFlight=(async()=>{
  let received=0,failed=0,covered=0;const sources=new Set();
  await Promise.all(unique.map(async day=>{
   try{
    const {records,source,covered:count}=await siDayResults(day);
    if(!source||!Object.keys(records).length)failed++;
    if(source)sources.add(source);
    for(const [id,record] of Object.entries(records)){
     const prior=manualContext.games[id];
     if(prior?.result&&!record.result&&!record.resultConflict)continue;
     manualContext.games[id]=mergeSlate({games:{[id]:prior||record}},{games:{[id]:record}}).games[id];
    }
    received+=Object.keys(records).length;covered+=count;
   }catch{failed++;}
  }));
  contextData=mergeSlate(mergeSlate(serverContext,siMemoryContext(memoryData)),manualContext);
  siLastResultsAt=Date.now();
  const status=covered?covered+" marcadores recibidos":received?"Sin marcadores nuevos":"Sin respuesta de las fuentes";
  manualStatus={day:unique.join(", "),at:siLastResultsAt,message:"Consulta "+siCaracas(siLastResultsAt)+" VET · "+status+(failed?" · "+failed+" jornada(s) sin datos":"")+(sources.size?" · "+[...sources].join(" / "):"")};
 })();
 try{return await siResultsFlight;}finally{siResultsFlight=null;}
}
function siPaintLive(){
 if(!document.activeElement?.matches("input,select")&&!document.querySelector("[data-alert-check]:checked")){draw();notifyNew();return;}
 // Do not destroy an input in use. Update scoreboard and ticket status
 // independently of the ranking and the manual form.
 const el=$("si-live-strip"),now=Date.now();
 if(el){const pos=el.querySelector(".si-live-scroll")?.scrollLeft||0;el.innerHTML=page==="dashboard"&&sport==="NBA"?siLiveStrip(data,contextData,now,stale):"";el.hidden=!el.innerHTML;if(el.querySelector(".si-live-scroll"))el.querySelector(".si-live-scroll").scrollLeft=pos;}
 const day=page==="parlay"?siParlayDay:data.games[selected]?.date;
 if(page==="dashboard"){
  const rows=siSlateRows(data,contextData,day,now,stale);
  for(const node of document.querySelectorAll(".si-fixture[data-open-match]")){
   const row=rows.find(x=>String(x.index)===node.dataset.openMatch);
   if(row){const t=document.createElement("template");t.innerHTML=siCompactCard(row);const selected=node.getAttribute("aria-current");if(selected)t.content.firstElementChild.setAttribute("aria-current",selected);node.replaceWith(t.content.firstElementChild);}
  }
  const header=document.querySelector(".si-match-header"),game=data.games[selected];
  if(header&&game){const t=document.createElement("template");t.innerHTML=siMatchHeader(overlayContext(game,contextData),now);header.replaceWith(t.content.firstElementChild);}
 }
 for(const panel of document.querySelectorAll(".si-parlay")){
  const fresh=document.createElement("template");fresh.innerHTML=siParlayPanel(data,contextData,day,now,stale);
  for(const selector of [".si-parlay-live-note",".si-parlay-dash",".si-parlay-summary",".si-parlay-leg"]){
   const old=panel.querySelectorAll(selector),next=fresh.content.querySelectorAll(selector);
   if(old.length===next.length)old.forEach((node,i)=>node.replaceWith(next[i].cloneNode(true)));
  }
 }
}
async function siLiveTick(){
 if(siLiveBusy||document.hidden||sport!=="NBA"||!data.games.length)return;
 const days=siLiveDates();
 if(!days.length)return;
 siLiveBusy=true;
 try{await siRefreshResults(days);siPaintLive();}finally{siLiveBusy=false;}
}
async function load(manual=false) {
  if ($("refresh").disabled) return;
  $("refresh").disabled = true;
  const requestedDay = page==="parlay"?siParlayDay:data.games[selected]?.date;
  if (manual) $("status").textContent = "Consultando contexto y resultados…";
  try {
    const cr = siLoadJson("context.json",12000).then(c => {
      if (c.schema === 1 && c.games && typeof c.games === "object" && (!serverContext.updated || Date.parse(c.updated)>=Date.parse(serverContext.updated))) serverContext = c;
      contextData = mergeSlate(mergeSlate(serverContext,siMemoryContext(memoryData)),manualContext);
    }).catch(()=>{});
    const mr = siLoadJson("memory.json",12000).then(m=>{if(m.schema===1&&m.games)memoryData=m;}).catch(()=>{});
    const pr=siLoadJson("pick-history.json",12000).then(x=>{if(x.schema===1&&x.snapshots&&Array.isArray(x.rows))siPickHistory=x;}).catch(()=>{});
    const pg=siLoadJson("postgame.json",12000).then(x=>{if(x.schema===1&&Array.isArray(x.games))siPostgame=x;}).catch(()=>{});
    const nr=siLoadJson("news.json",12000).then(x=>{if((x.schema===1||x.schema===2)&&Array.isArray(x.items))newsData=x;}).catch(()=>{});
    let x;
    try { x=await siLoadJson("data.json",30000); } catch(e) { if(window.siPrivate)throw e; x=await siLoadJson("https://raw.githubusercontent.com/informe041/sport-intelligence/main/site/data.json",30000); }
    if (
      x.schema !== 4 ||
      x.demo !== false ||
      !x.origin ||
      !Array.isArray(x.games) ||
      !x.games.length
    )
      throw Error("invalid");
    if(window.siPrivate)siFetchAi(nbaDay.format(Date.now()));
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
    draw();
    // Do not wait for large private reports to start pulling scores.
    if(Date.now()-siLastResultsAt>=SI_LIVE_INTERVAL)void siLiveTick();
    await Promise.allSettled([cr,mr,nr,pr,pg]);
    contextData=mergeSlate(mergeSlate(serverContext,siMemoryContext(memoryData)),manualContext);
  } catch (e) {
    stale = true;
  } finally {
    if (sport==="NBA"&&data.games.length&&(manual||Date.now()-siLastResultsAt>=5*60000)) {
      const day=requestedDay||data.games[selected]?.date, today=nbaDay.format(Date.now());
      const yesterday=new Date(Date.parse(today+"T12:00:00Z")-86400000).toISOString().slice(0,10);
      const dates=[...new Set([today,...siLiveDates(),day,yesterday])].filter(d=>data.games.some(g=>g.date===d)).slice(0,3);
      const future=data.games.filter(g=>g.date===day&&Date.parse(g.tip)>Date.now());
      await Promise.allSettled([siRefreshResults(dates),manual&&future.length?refreshPregame(future,day):Promise.resolve()]);
      contextData=mergeSlate(mergeSlate(serverContext,siMemoryContext(memoryData)),manualContext);
    }
    $("refresh").disabled = false;
    siPaintLive();
  }
}
$("refresh").onclick = () => {siFetchAi(page==="parlay"?siParlayDay:data.games[selected]?.date,true);load(true);};
draw();
window.siBooted = true;
if(location.hash==="#alerts")page="alerts";
siRestoreNotices();
load();
document.addEventListener("visibilitychange", () => {
  if(!document.hidden){void siLiveTick();if(!document.activeElement?.matches("input,select"))load();}
});
setInterval(() => {
  if (!document.hidden && !document.activeElement?.matches("input,select"))
    load();
}, 5 * 60000);
setInterval(siLiveTick,SI_LIVE_INTERVAL);
window.addEventListener("online",()=>{void siLiveTick();load();});
if ("serviceWorker" in navigator && location.protocol.startsWith("http"))
  navigator.serviceWorker.register("./sw.js").catch(() => {});

window.matchMedia("(min-width: 1280px)").addEventListener("change",()=>{if(window.siBooted)draw();});
