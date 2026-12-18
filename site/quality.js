/* SI evidence quality is a checklist, not a probability or a wager size. */
function evidenceQuality(g,updated,now=Date.now(),offline=false){
  const tip=Date.parse(g.tip), stamp=Date.parse(updated);
  if(!Number.isFinite(tip)||tip<=now)return {level:null,label:"Histórico",checks:[],note:"No se asigna un nivel retrospectivo."};
  const valid=!offline&&Number.isFinite(stamp)&&stamp<=now&&now-stamp<=48*3600000&&Number.isFinite(g.margin)&&Number.isFinite(g.distribution?.home_win)&&Number.isFinite(g.distribution?.away_win);
  const forms=["home","away"].every(s=>{
    const f=g[s+"_form"];return f?.n>=10&&[f.pf,f.pa,f.rest].every(Number.isFinite);
  });
  const advanced=["home","away"].every(s=>!g[s+"_advanced_stale"]&&[g[s+"_advanced"]?.off,g[s+"_advanced"]?.defense].every(Number.isFinite));
  const report=g.context?.injuries,seen=Date.parse(report?.observed),published=Date.parse(report?.report);
  const availability=Number.isFinite(seen)&&published<=seen&&seen<=now&&seen<tip&&now-published<=3*3600000&&["home","away"].every(s=>["listed","nothing_reported"].includes(report?.clubs?.[s]?.status));
  const interval=g.distribution?.margin_range80;
  const uncertainty=Array.isArray(interval)&&interval.length===2&&interval.every(Number.isFinite)&&interval[0]<=interval[1];
  const checks=[
    {label:"Proyección base vigente",ok:valid},
    {label:"Historial reciente completo",ok:forms},
    {label:"Eficiencia de ambos equipos actualizada",ok:advanced},
    {label:"Reporte oficial reciente de ambos equipos",ok:availability},
    {label:"Intervalo de incertidumbre disponible",ok:uncertainty},
    {label:"Probabilidad calibrada y validada",ok:g.distribution?.calibrated===true}
  ];
  const level=valid?Math.max(1,checks.filter(c=>c.ok).length):1;
  return {level,label:["","Información limitada","Información parcial","Cobertura básica","Cobertura amplia","Cobertura avanzada","Cobertura completa"][level],checks,note:"Lista experimental de cobertura de evidencia, no confianza de victoria ni recomendación de apuesta."};
}
function qualityPanel(q){
  if(q.level==null)return "";
  return '<section class="panel quality-panel"><div class="quality-head"><div><h2>Calidad del análisis</h2><p>'+esc(q.label)+'</p></div><strong>'+q.level+' / 6</strong></div><details><summary>¿Por qué este nivel?</summary>'+q.checks.map(c=>'<p>'+ (c.ok?"✓":"○")+' '+esc(c.label)+'</p>').join("")+'</details><small>'+esc(q.note)+'</small></section>';
}
function qualityList(games,context,updated,day,now,minimum,offline){
  const rows=games.map((g,index)=>({g,index})).filter(x=>x.g.date===day&&Date.parse(x.g.tip)>now).map(x=>({...x,q:evidenceQuality(overlayContext(x.g,context),updated,now,offline)})).filter(x=>x.q.level>=minimum);
  return '<section class="panel"><h2>Cobertura de la jornada</h2><small>Filtra por datos disponibles; el orden sigue el horario del encuentro.</small><label for="quality-filter">Nivel mínimo de cobertura</label><select id="quality-filter">'+[1,2,3,4,5,6].map(v=>'<option value="'+v+'" '+(v===minimum?"selected":"")+'>'+v+' / 6</option>').join("")+'</select>'+rows.map(({g,index,q})=>'<button class="quality-game" data-game="'+index+'"><span>'+esc(g.away)+' – '+esc(g.home)+'</span><strong>'+q.level+'/6</strong></button>').join("")+(rows.length?"":"<p>No hay próximos encuentros que cumplan este filtro.</p>")+'</section>';
}

const profileLabels={pts:"PTS",reb:"REB",ast:"AST",threes:"3P",pra:"PRA",minutes:"MIN",fg_pct:"TC%",three_pct:"3P%",ft_pct:"TL%",fga:"Tiros",tpa:"3PA",fta:"TLA",stl:"ROB",blk:"TAP",tov:"PER"};
function playerChart(p,field){
  const rows=(p.series||[]).filter(r=>Number.isFinite(r[field])&&r[field]>=0&&typeof r.date==="string").slice(-10);
  if(!rows.length)return '<p class="muted">Serie histórica no disponible para este indicador.</p>';
  const max=Math.max(1,...rows.map(r=>r[field]));
  return '<div class="player-bars" role="img" aria-label="'+esc(profileLabels[field]+": "+rows.map(r=>r.date+" "+numberES(r[field])).join(", "))+'">'+rows.map(r=>'<div class="player-bar"><b>'+numberES(r[field])+'</b><div class="bar-track"><i style="height:'+(100*r[field]/max).toFixed(2)+'%"></i></div><small>'+esc(r.date.slice(8))+'/'+esc(r.date.slice(5,7))+'</small></div>').join("")+'</div><small>Actuaciones observadas · '+rows.length+' partidos · '+esc(profileLabels[field])+'</small>';
}
function playerProfileCard(p,g,side,now,compact=false){
  const report=g.context?.injuries, cutoff=Date.parse(g.tip)<=now?Date.parse(g.snapshot_at):now;
  const fresh=Number.isFinite(cutoff)&&Date.parse(report?.report)<=Date.parse(report?.observed)&&Date.parse(report?.observed)<=cutoff&&cutoff-Date.parse(report?.report)<=3*3600000;
  const status=fresh?report.clubs?.[side]?.players?.find(r=>personKey(r.name)===personKey(p.name)):null;
  const statuses={Out:"Fuera",Doubtful:"Dudoso",Questionable:"En duda",Probable:"Probable",Available:"Disponible según reporte"};
  const available=status?statuses[status.status]||"No confirmado":"No confirmado";
  const main=["pts","reb","ast","minutes"];
  const all=Object.entries(profileLabels).filter(([k])=>Number.isFinite(p.values?.[k]?.mean));
  const metric=k=>'<div><small>'+profileLabels[k]+'</small><strong>'+(Number.isFinite(p.values?.[k]?.mean)?numberES(p.values[k].mean):"—")+'</strong></div>';
  const key=esc((g.id||"game")+"-"+side+"-"+p.nba_id+(compact?"-key":"-full"));
  const portrait=/^\d+$/.test(String(p.nba_id))?'<img loading="lazy" width="64" height="49" src="https://cdn.nba.com/headshots/nba/latest/260x190/'+esc(p.nba_id)+'.png" alt="" onerror="this.onerror=null;this.src=\'assets/logo.svg\'">':'<span class="profile-avatar">♙</span>';
  let html='<details class="profile profile-card" data-keep="'+key+'"><summary><div class="profile-top">'+portrait+'<div class="profile-title"><b>'+esc(p.name)+'</b><small>'+esc(g[side])+' · '+(p.role==="starter"?"Titular en último registro":"Suplente en último registro")+'</small><small class="profile-status">'+esc(available)+'</small></div><span class="profile-chevron" aria-hidden="true">⌄</span></div><div class="profile-quick">'+main.map(metric).join("")+'</div><small>Promedio reciente · '+(Number(p.n)||0)+' PJ · Toca para ampliar</small></summary>';
  html+='<div class="profile-body"><div class="profile-grid">'+all.map(([k,label])=>'<div><small>'+label+'</small><strong>'+numberES(p.values[k].mean)+(k.endsWith('_pct')?'%':'')+'</strong><small>n='+p.values[k].n+(Number.isFinite(p.values[k].low)&&Number.isFinite(p.values[k].high)?' · '+numberES(p.values[k].low)+'–'+numberES(p.values[k].high):' · tiros acumulados')+'</small></div>').join("")+'</div>';
  const fields=["pts","reb","ast","threes","minutes"].filter(k=>(p.series||[]).some(r=>Number.isFinite(r[k])));
  if(fields.length)html+='<div class="profile-chart"><label>Últimos partidos <select class="player-chart-select" aria-label="Indicador del gráfico de '+esc(p.name)+'">'+fields.map(k=>'<option value="'+k+'">'+profileLabels[k]+'</option>').join("")+'</select></label>'+fields.map((k,i)=>'<div data-series="'+k+'"'+(i?' hidden':'')+'>'+playerChart(p,k)+'</div>').join("")+'</div>';
  else html+='<small>Sin serie individual disponible para esta ficha.</small>';
  const a=p.split?.played,b=p.split?.dnp;
  if(a?.n>=5&&b?.n>=5)html+='<p>Margen medio con participación '+numberES(a.margin)+' (n='+a.n+'); sin participación registrada '+numberES(b.margin)+' (n='+b.n+'). Comparación no causal.</p>';
  else html+='<small>Con/sin jugador: muestra insuficiente.</small>';
  if(p.study?.n>=5&&Number.isFinite(p.study.mean))html+='<p>Ausencias comparables: '+esc(signed(p.study.mean))+' puntos de margen (n='+p.study.n+'). Asociación histórica.</p>';
  return html+'<small>Plantilla '+esc(p.last_roster)+' · referencias condicionadas a participar, no quinteto confirmado. Rangos observados, no garantías.</small></div></details>';
}
function playerProfilesPanel(g,now=Date.now(),expanded=false){
  let html='<section class="panel player-hub"><h2>Perfiles individuales</h2><small>Promedios recientes, condicionados a jugar.</small>';
  for(const side of ["away","home"]){
    const profiles=g[side+"_profiles"]||[];
    html+='<details class="compact-section team-profiles" data-keep="'+esc((g.id||"game")+"-"+side+"-team")+'"'+(expanded?' open':'')+'><summary><b>'+esc(g[side])+'</b><small>'+profiles.length+' perfiles</small></summary><div class="compact-body">'+(profiles.length?profiles.map(p=>playerProfileCard(p,g,side,now)).join(""):'<p>Sin perfiles disponibles.</p>')+'</div></details>';
  }
  return html+'</section>';
}
function keyPlayerCards(g,now=Date.now()){
  const cards=[];
  for(const side of ["away","home"]){
    const pool=(g[side+"_profiles"]||[]).filter(p=>Number.isFinite(p.values?.pts?.mean));
    const p=pool.sort((a,b)=>b.values.pts.mean-a.values.pts.mean)[0];
    if(p)cards.push(playerProfileCard(p,g,side,now,true));
  }
  return cards.length?'<section class="panel player-hub"><h2>Jugadores destacados</h2>'+cards.join("")+'<button class="all-players" data-tab="2">Ver plantillas completas</button></section>':"";
}
function compactSection(id,label,body){
  if(!body)return "";
  return '<details class="compact-section" data-keep="'+esc(id)+'"><summary><b>'+esc(label)+'</b><span aria-hidden="true">⌄</span></summary><div class="compact-body">'+body+'</div></details>';
}
function verifiedAlerts(context,games,now=Date.now()){
  const rows=[];
  const cards=new Map(games.map(g=>[g.id,g]));
  for(const [id,c] of Object.entries(context.games||{})){
    const g=cards.get(id);
    if(!g||g.tip!==c.tip||g.home!==c.home||g.away!==c.away)continue;
    const title=g.away+" – "+g.home,tip=Date.parse(g.tip);
    for(const ch of c.changes||[]){
      const stamp=Date.parse(ch.observed);
      if(!Number.isFinite(stamp)||stamp>now||stamp>=tip||!ch.name||ch.before===ch.after)continue;
      rows.push({id:[id,"injury",ch.name,ch.before,ch.after,ch.observed].join("|"),game:String(id),type:"injury",title,message:ch.name+": "+ch.before+" → "+ch.after,stamp});
    }
    const r=overlayContext(g,context).result,stamp=Date.parse(r?.verified_at);
    if(r?.status==="final"&&Number.isFinite(stamp)&&stamp>tip&&stamp<=now)rows.push({id:id+"|final|"+r.away+"|"+r.home,type:"final",title,message:"Resultado verificado: "+r.away+" – "+r.home,stamp});
  }
  return [...new Map(rows.map(x=>[x.id,x])).values()].sort((a,b)=>b.stamp-a.stamp).slice(0,200);
}
function alertPanel(rows,read,filter){
 const filtered=rows.filter(x=>filter==="all"||x.type===filter);
 return '<section class="panel"><h2>Centro de alertas deportivas</h2><p>'+rows.filter(x=>!read.includes(x.id)).length+' sin leer · '+rows.length+' activas</p><label for="alert-filter">Tipo de alerta</label><select id="alert-filter">'+[["all","Todas"],["analysis","Análisis IA"],["injury","Disponibilidad"],["final","Resultados"]].map(([k,v])=>'<option value="'+k+'" '+(filter===k?"selected":"")+'>'+v+'</option>').join("")+'</select><div><button class="alert-read" data-read-all="1">Marcar todas como leídas</button><button class="alert-read" data-select-alerts="1">Seleccionar visibles</button><button class="alert-read" data-delete-selected="1">Borrar seleccionadas</button><button class="alert-read" data-delete-all="1">Borrar todas</button></div>'+filtered.map(x=>'<div class="alert-item"><label><input type="checkbox" data-alert-check value="'+esc(x.id)+'"> Seleccionar alerta</label><h3>'+esc(x.title)+'</h3><p>'+esc(x.message)+'</p><small>'+esc(new Date(x.stamp).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET</small>'+(read.includes(x.id)?'<small> · Leída</small>':'<button class="alert-read" data-read-alert="'+esc(x.id)+'">Marcar leída</button>')+'<button class="alert-read" data-delete-alert="'+esc(x.id)+'">Borrar</button></div>').join("")+(filtered.length?"":"<p>No hay alertas activas de este tipo.</p>")+'<small>El borrado se conserva en este navegador; no elimina el historial deportivo ni impide recibir novedades.</small></section>';
}

function injuryStudyPanel(g,now=Date.now()){
  if(Date.parse(g.tip)<=now)return "";
  const i=g.context?.injuries;
  const stamp=Date.parse(i?.report),seen=Date.parse(i?.observed);
  const fresh=Number.isFinite(stamp)&&stamp<=seen&&seen<=now&&seen<Date.parse(g.tip)&&now-stamp<=3*3600000;
  const list=[];
  if(fresh)for(const side of ["away","home"]){
    for(const row of i.clubs?.[side]?.players||[]){
      if(!["Out","Doubtful","Questionable"].includes(row.status))continue;
      const p=(g[side+"_profiles"]||[]).find(p=>personKey(p.name)===personKey(row.name));
      if(!p)continue;
      const study=p.study;
      list.push('<p><b>'+esc(p.name)+'</b> · '+esc(g[side])+' · '+esc(({Out:"Fuera",Doubtful:"Dudoso",Questionable:"En duda"})[row.status])+
        (study?.n>=5&&Number.isFinite(study.mean)?'<br>Asociación de ausencia: '+esc(signed(study.mean))+' pts de diferencial del equipo; '+study.n+' ausencias comparables. Rango observado '+esc(signed(study.low))+' a '+esc(signed(study.high))+' pts.':'<br>Muestra comparable insuficiente para estimar su impacto.')+'</p>');
    }
  }
  const shadow=g.absence_shadow;
  const trial=shadow?'<p><b>Escenario paralelo archivado:</b> '+esc(shadow.player)+' · margen local base '+esc(signed(shadow.base))+' / experimental '+esc(signed(shadow.margin))+' pts. No se usa como conclusión vigente.</p>':"";
  return '<section class="panel"><h2>Impacto individual · estudio experimental</h2>'+trial+(list.join("")||'<p>'+ (fresh?'No hay bajas o dudas relevantes con un perfil reconocido.':'No hay un reporte oficial reciente para estudiar cambios de disponibilidad.')+'</p>')+'<small>Comparación con partidos previos de localía y forma similares. No controla todos los factores, no suma efectos de varias bajas y no cambia el marcador ni la probabilidad base. Requiere validación prospectiva.</small></section>';
}
function calibrationPanel(a){
  const band=a.live_calibration||[];
  const bench=a.player_benchmark||{};
  const v=a.validation||{};
  const live=a.prospective||{}, shadow=live.shadow||{};
  return '<section class="panel"><h2>Validación del modelo</h2><p>Calibración de pronósticos originales, por banda de probabilidad. Los intervalos de la frecuencia observada son Wilson 95%.</p>'+
    (band.map(b=>'<p><b>'+b.low+'–'+(b.low===90?100:b.low+9)+'%</b> · n='+b.n+'<br>Estimado '+numberES(b.expected)+'% · Observado '+numberES(b.actual)+'% · IC '+b.interval.map(numberES).join('–')+'%</p>').join("")||'<p>Aún no hay finales evaluables.</p>')+
    (v.n?'<h3>Contraste cronológico de modelos de probabilidad</h3><p>'+v.n+' partidos de prueba. Brier (menor es mejor): '+["raw","scale","joint"].filter(k=>Number.isFinite(v[k]?.brier)).map(k=>esc(({raw:"Base",scale:"Logístico",joint:"Logístico + Elo"})[k])+': '+v[k].brier).join(' · ')+'</p>':"")+
    '<small>Las bandas pequeñas tienen alta incertidumbre. No se promueve automáticamente un modelo ni se convierte el nivel de calidad en probabilidad.</small><h3>Prueba individual de promedios recientes</h3>'+
    (Object.entries(bench).map(([k,b])=>'<p>'+esc(({pts:"Puntos",reb:"Rebotes",ast:"Asistencias",threes:"Triples",minutes:"Minutos",pra:"PRA"})[k]||k)+' · '+b.n+' apariciones · MAE '+numberES(b.mae)+' · rango histórico '+numberES(b.range_coverage)+'%</p>').join("")||'<p>Prueba pendiente de carga.</p>')+
    '<small>Validación retrospectiva en apariciones reales; no predice participación futura. Cada referencia utiliza solo apariciones de días anteriores.</small><h3>Auditoría de estimaciones archivadas</h3>'+ (Object.entries(live.players||{}).map(([k,b])=>'<p>'+esc(k)+' · n='+b.n+' · MAE '+numberES(b.mae)+'</p>').join('')||'<p>Sin resultados individuales posteriores a esta versión.</p>')+'<small>Sin actuación confirmada o datos de minutos: '+(live.missing_appearances||0)+' registros excluidos.</small><h3>Escenario experimental de ausencia</h3>'+(shadow.n?'<p>'+shadow.n+' partidos · Error medio base '+numberES(shadow.base_mae)+' / experimental '+numberES(shadow.scenario_mae)+'</p>':'<p>Aún no hay escenarios archivados y finalizados para comparar.</p>')+'<small>No sustituye al modelo principal. El ajuste experimental requiere evaluación prospectiva.</small></section>';
}
function newsPanel(g,news,now=Date.now()){
  if(Date.parse(g.tip)<=now)return "";
  const rows=(news?.items||[]).filter(x=>Date.parse(x.observed)<=now&&Date.parse(x.observed)<Date.parse(g.tip)&&x.matches?.some(m=>m.id===g.id)).slice(0,8);
  return '<section class="panel"><h2>Noticias y contexto externo</h2><small>'+esc(news?.status||"Consulta automática pendiente")+'</small>'+
    rows.map(x=>'<p><a class="source" href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.domain)+' · '+esc([...new Set(x.matches.filter(m=>m.id===g.id).map(m=>m.mention))].join(", "))+'</a><small>Detectado '+esc(new Date(x.seen).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET (indexación, no fecha confirmada de publicación).</small></p>').join("")+
    (rows.length?"":"<p>No se han registrado coincidencias verificables de texto para este encuentro.</p>")+
    '<p><a class="source" href="https://www.nba.com/news" target="_blank" rel="noopener noreferrer">NBA · Noticias</a> · <a class="source" href="https://www.espn.com/nba/" target="_blank" rel="noopener noreferrer">ESPN NBA</a></p><small>GDELT identifica referencias periodísticas; no confirma hechos ni cubre todas las redes. Las lesiones se verifican mediante el reporte oficial, no por titulares.</small></section>';
}

/* Public daily dashboard and expected statistics, using SI's existing verified inputs. */
function slateProjection(g,now,offline){
  const tip=Date.parse(g.tip),archived=tip<=now;
  const valid=Number.isFinite(tip)&&Number.isFinite(g.margin)&&Number.isFinite(g.total)&&
    Number.isFinite(g.away_points)&&Number.isFinite(g.home_points)&&
    (archived?Date.parse(g.snapshot_at)<tip:!offline);
  const favorite=valid&&g.margin!==0?(g.margin>0?g.home:g.away):null;
  const probability=favorite?(g.margin>0?g.distribution?.home_win:g.distribution?.away_win):null;
  return {archived,valid,favorite,probability:Number.isFinite(probability)&&probability>=0&&probability<=100?probability:null};
}
function dailyExpectedPanel(data,context,day,selected,now,offline){
  const entries=data.games.map((base,index)=>({g:overlayContext(base,context),index})).filter(x=>x.g.date===day);
  const dates=[...new Set(data.games.map(g=>g.date))].sort(),at=dates.indexOf(day);
  const dateLabel=day?new Date(day+"T12:00:00Z").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}):"Sin jornada";
  const summaries=entries.map(x=>({...x,p:slateProjection(x.g,now,offline)}));
  const finals=summaries.filter(({g})=>g.result?.status==="final"&&!g.contextConflict).length;
  const projections=summaries.filter(({p})=>p.valid).length;
  const dateButton=(label,value,aria)=>'<button class="day-arrow" '+(value?'data-slate-day="'+esc(value)+'"':'disabled')+' aria-label="'+aria+'">'+label+'</button>';
  const stat=(label,value)=>'<div><small>'+label+'</small><b>'+value+'</b></div>';
  return '<section class="panel expected-slate" id="daily-slate"><div class="slate-kicker"><span>NBA · TEMPORADA REGULAR</span><span class="public-tag">ACCESO LIBRE</span></div><h2>Calendario de proyecciones</h2><div class="slate-day">'+dateButton("‹",dates[at-1],"Jornada anterior")+'<b>'+esc(dateLabel)+'</b>'+dateButton("›",dates[at+1],"Jornada siguiente")+'</div><div class="slate-totals">'+stat("Partidos",entries.length)+stat("Proyecciones",projections)+stat("Finalizados",finals)+'</div><div class="slate-grid">'+summaries.map(({g,index,p})=>{
    const r=g.result,final=!g.contextConflict&&r?.status==="final"&&Number.isInteger(r.away)&&Number.isInteger(r.home);
    const live=siLiveScore(g,now);
    const status=g.contextConflict?"En revisión":final?"Final":live?"En juego":p.archived?"Pendiente de verificar":"Programado";
    const time=new Date(g.tip).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit",timeZone:"America/New_York"});
    const score=final?[r.away,r.home]:live?[g.context.live.away,g.context.live.home]:p.valid?[Math.round(g.away_points),Math.round(g.home_points)]:["—","—"];
    const resultClass=final?"final":live?"live":"scheduled";
    const team=(side,i)=>'<div class="slate-team">'+logo(g[side])+'<span>'+esc(g[side])+'</span><b>'+esc(score[i])+'</b></div>';
    return '<article class="slate-game '+(selected===index?'slate-selected':'')+'"><div class="slate-meta"><small>'+esc(time)+' ET</small><span class="slate-state '+resultClass+'">'+status+'</span></div>'+team("away",0)+team("home",1)+'<small class="score-caption">'+(final?"Marcador final":live?"Marcador provisional":p.valid?"Marcador proyectado":"Marcador aún no disponible")+'</small><div class="slate-expected">'+stat("Favorito SI",esc(p.favorite?code(p.favorite):"—"))+stat("Total",p.valid?numberES(g.total):"—")+stat("Margen",p.valid?numberES(Math.abs(g.margin)):"—")+'</div><button class="slate-open" data-open-match="'+index+'">Ver análisis completo <span aria-hidden="true">›</span></button></article>';
  }).join("")+'</div><small>Todos los partidos disponibles en la jornada. Las proyecciones se publican cuando hay evidencia suficiente; los resultados no sustituyen las fichas originales.</small></section>';
}
function expectedOverview(g,now,offline){
  const p=slateProjection(g,now,offline),d=g.distribution||{};
  if(!p.valid)return '<section class="panel expected-overview"><h2>Estadísticas esperadas</h2><p>Proyección no disponible o sin actualizar. Las estadísticas históricas siguen disponibles.</p></section>';
  const num=n=>Number.isFinite(n)?numberES(n):"—",prob=n=>Number.isFinite(n)&&n>=0&&n<=100?numberES(n)+"%":"—";
  const interval=r=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)?r.map(numberES).join(" a "):"—";
  const row=(label,a,h)=>'<div class="expected-row"><b>'+a+'</b><small>'+label+'</small><b>'+h+'</b></div>';
  return '<section class="panel expected-overview"><div class="slate-kicker"><span>MODELO SI</span><span class="public-tag">'+(p.archived?"ARCHIVADO":"PREPARTIDO")+'</span></div><h2>Estadísticas esperadas</h2><div class="expected-columns"><span>'+logo(g.away)+' '+esc(code(g.away))+'</span><span></span><span>'+logo(g.home)+' '+esc(code(g.home))+'</span></div>'+row("Puntos",num(g.away_points),num(g.home_points))+row("Probabilidad de ganar",prob(d.away_win),prob(d.home_win))+'<div class="expected-chips"><div><small>Total de puntos</small><strong>'+num(g.total)+'</strong><small>Rango 80%: '+interval(d.total_range80)+'</small></div><div><small>Margen local</small><strong>'+esc(signed(g.margin))+'</strong><small>Rango 80%: '+interval(d.margin_range80)+'</small></div></div><small>Estimaciones '+(d.calibrated===true?"calibradas":"sin calibrar")+'; no garantías. El margen local es local menos visitante.</small></section>';
}
function recentComparison(g){
  const rows=["away","home"].map(s=>({name:g[s],data:(g.details||[]).find(t=>t.team===g[s])}));
  const windows=[5,10,20].map(n=>({n,values:rows.map(t=>t.data?.windows?.find(w=>w.n===n))})).filter(t=>t.values.some(Boolean));
  if(!windows.length)return "";
  return '<section class="panel"><h2>Forma reciente</h2><div class="expected-columns"><span>'+logo(g.away)+' '+esc(code(g.away))+'</span><span></span><span>'+logo(g.home)+' '+esc(code(g.home))+'</span></div>'+windows.map(({n,values})=>{
    const cell=w=>w?'<b>'+w.wins+'V – '+(w.n-w.wins)+'D</b><small>'+numberES(w.pf)+' a favor</small><small>'+numberES(w.pa)+' en contra</small>':'<small>Sin muestra</small>';
    return '<div class="expected-row recent-row"><div>'+cell(values[0])+'</div><small>Últimos '+n+'</small><div>'+cell(values[1])+'</div></div>';
  }).join("")+'<small>Promedios observados de partidos anteriores, no probabilidades futuras.</small></section>';
}
function standingsPage(data){
  const rows=(data.standings||[]).filter(t=>Number.isFinite(t.n)&&t.n>0);
  return '<section class="panel standings-panel"><div class="slate-kicker"><span>NBA · TEMPORADA REGULAR</span><span class="public-tag">ESTADÍSTICAS</span></div><h2>Clasificación general</h2><small>Corte '+esc(data.through)+' · Orden por porcentaje de victorias, sin desempates oficiales.</small><div class="standings-scroll"><table><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>V</th><th>D</th><th>V%</th><th>Dif.</th></tr></thead><tbody>'+rows.map((t,i)=>'<tr><td>'+(i+1)+'</td><td><span class="standing-team">'+logo(t.name)+'<b>'+esc(code(t.name))+'</b></span></td><td>'+t.n+'</td><td>'+t.wins+'</td><td>'+(t.n-t.wins)+'</td><td>'+numberES(100*t.wins/t.n)+'%</td><td class="'+(t.diff>0?'stand-pos':t.diff<0?'stand-neg':'')+'">'+esc(signed(t.diff))+'</td></tr>').join("")+'</tbody></table></div>'+(rows.length?"":"<p>Clasificación aún no disponible.</p>")+'</section>';
}

/* Independent league statistics center. All figures are observed, not predictions. */
const centerLabels={pts:"Puntos",reb:"Rebotes",ast:"Asistencias",threes:"Triples",minutes:"Minutos",stl:"Robos",blk:"Tapones",tov:"Pérdidas",pra:"PTS + REB + AST",pr:"PTS + REB",pa:"PTS + AST",ra:"REB + AST",stocks:"Robos + tapones",fg_pct:"TC%",three_pct:"3P%",ft_pct:"TL%",fga:"Tiros intentados",tpa:"Triples intentados",fta:"Libres intentados"};
const centerTeamLabels={pf:"Puntos anotados",pa:"Puntos permitidos",diff:"Diferencial",win:"Victorias %",off:"Eficiencia ofensiva",defense:"Eficiencia defensiva",net:"Eficiencia neta",pace:"Ritmo",efg:"eFG%",ts:"TS%",three:"3P%",tov:"Pérdidas %",orb:"Rebote ofensivo %"};
function centerData(data){
  if(Array.isArray(data.league_center?.players)&&data.league_center.players.length)return {...data.league_center,limited:false};
  const players=new Map(),teams=new Map();
  for(const g of data.games||[])for(const side of ["home","away"]){
    for(const p of g[side+"_profiles"]||[]){
      const prev=players.get(p.nba_id);
      if(p.nba_id&&(!prev||String(p.last_roster)>String(prev.last_roster)))players.set(p.nba_id,{...p,id:p.nba_id,team:g[side]});
    }
    const r=g[side+"_advanced"];
    if(r&&!g[side+"_advanced_stale"])teams.set(g[side],r);
  }
  return {scope:"Corte reciente disponible",limited:true,through:data.through,players:[...players.values()],teams:(data.standings||[]).map(t=>({...t,ratings:teams.get(t.name)||{}}))};
}
function centerMetric(p,k,window,limited){
  if(window==="season")return limited?null:p.values?.[k]?.mean;
  if(p.windows?.[window])return p.windows[window]?.[k]?.mean;
  const rows=(p.series||[]).slice(-Number(window));
  const combos={pra:["pts","reb","ast"],pr:["pts","reb"],pa:["pts","ast"],ra:["reb","ast"],stocks:["stl","blk"]};
  const keys=combos[k]||[k];
  const values=rows.filter(r=>keys.every(x=>Number.isFinite(r[x]))).map(r=>keys.reduce((s,x)=>s+r[x],0));
  return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
}
function centerPortrait(p){
  return /^\d+$/.test(String(p.id))?'<img class="center-portrait" loading="lazy" src="https://cdn.nba.com/headshots/nba/latest/260x190/'+esc(p.id)+'.png" alt="" onerror="this.hidden=true">':'';
}
function centerStatsPanel(data,state){
  const d=centerData(data),mode=state.mode==="teams"?"teams":"players",window=d.limited?(state.window==="5"?"5":"10"):state.window||"season";
  const opts=(values,current)=>Object.entries(values).map(([k,v])=>'<option value="'+esc(k)+'" '+(current===k?"selected":"")+'>'+esc(v)+'</option>').join("");
  const button=(v,label)=>'<button data-center-mode="'+v+'" aria-pressed="'+(mode===v)+'" class="'+(mode===v?"active":"")+'">'+label+'</button>';
  const value=n=>Number.isFinite(n)?numberES(n):"—";
  const title='<section class="panel center-panel"><div class="center-kicker">SI · INTELIGENCIA ESTADÍSTICA <span>NBA</span></div><h2>Centro estadístico</h2><small>'+esc(d.scope)+' · Corte '+esc(d.through)+'</small><div class="center-switch">'+button("players","Jugadores")+button("teams","Equipos")+'</div>';
  if(mode==="teams"){
    const key=Object.hasOwn(centerTeamLabels,state.teamMetric)?state.teamMetric:"pf";
    const get=t=>key==="win"?100*t.wins/t.n:["pf","pa","diff"].includes(key)?t[key]:t.ratings?.[key];
    const ordered=d.teams.filter(t=>Number.isFinite(get(t))&&(!t.ratings_stale||["pf","pa","diff","win"].includes(key))).sort((a,b)=>["pa","defense","tov"].includes(key)?get(a)-get(b):get(b)-get(a));
    return title+'<label>Clasificar por <select id="center-team-metric">'+opts(centerTeamLabels,key)+'</select></label><div class="center-ranking">'+ordered.map((t,i)=>'<div class="center-rank"><span class="rank-number">'+(i+1)+'</span>'+logo(t.name)+'<div><b>'+esc(t.name)+'</b><small>'+t.wins+'V – '+(t.n-t.wins)+'D</small></div><strong>'+value(get(t))+'</strong></div>').join("")+'</div><small>Los indicadores avanzados usan el corte disponible y excluyen equipos con actualización incompleta.</small></section>';
  }
  const metric=Object.hasOwn(centerLabels,state.metric)?state.metric:"pts";
  const clubs=Object.fromEntries([...new Set(d.players.map(p=>p.team))].sort().map(t=>[t,t]));
  const term=String(state.query||"").toLocaleLowerCase().trim();
  const ranked=d.players.filter(p=>(!state.club||p.team===state.club)&&(!term||p.name.toLocaleLowerCase().includes(term))&&Number.isFinite(centerMetric(p,metric,window,d.limited))).sort((a,b)=>centerMetric(b,metric,window,d.limited)-centerMetric(a,metric,window,d.limited));
  const selected=(state.compare||[]).map(id=>d.players.find(p=>String(p.id)===id)).filter(Boolean);
  const comparison=selected.length?'<div class="center-compare"><h3>Comparar jugadores</h3><div class="center-compare-head">'+selected.map(p=>'<div>'+centerPortrait(p)+'<b>'+esc(p.name)+'</b><small>'+esc(code(p.team))+'</small></div>').join("")+'</div>'+["pts","reb","ast","threes","pra","pr","pa","ra","stocks","minutes","fg_pct","three_pct","ft_pct"].map(k=>'<div class="center-compare-row"><small>'+esc(centerLabels[k])+'</small><div>'+selected.map(p=>'<b>'+value(centerMetric(p,k,window,d.limited))+'</b>').join("")+'</div></div>').join("")+'<button data-center-clear="1">Limpiar comparación</button></div>':"";
  return title+(d.limited?'<p class="center-note">Modo provisional: perfiles recientes publicados, no clasificación completa de la liga.</p>':"")+'<div class="center-filters"><label>Período <select id="center-window">'+opts(d.limited?{"5":"Últimas 5 apariciones","10":"Últimas 10 apariciones"}:{"season":"Temporada","5":"Últimas 5 apariciones","10":"Últimas 10 apariciones"},window)+'</select></label><label>Equipo <select id="center-club">'+opts({"":"Todos los equipos",...clubs},state.club||"")+'</select></label><label>Indicador <select id="center-metric">'+opts(centerLabels,metric)+'</select></label><label>Buscar jugador <input id="center-query" type="search" placeholder="Nombre del jugador" value="'+esc(state.query||"")+'"></label></div>'+comparison+'<p class="center-note">'+ranked.length+' jugadores con datos · Selecciona hasta dos para comparar. Sin mínimos oficiales de elegibilidad.</p><div class="center-ranking">'+ranked.map((p,i)=>'<div class="center-rank"><span class="rank-number">'+(i+1)+'</span>'+centerPortrait(p)+'<div><b>'+esc(p.name)+'</b><small>'+esc(code(p.team))+' · '+p.n+' PJ del registro</small></div><strong>'+value(centerMetric(p,metric,window,d.limited))+'</strong><button class="center-add" data-center-player="'+esc(p.id)+'" aria-label="Comparar '+esc(p.name)+'" aria-pressed="'+(state.compare||[]).includes(String(p.id))+'">'+((state.compare||[]).includes(String(p.id))?"✓":"+")+'</button></div>').join("")+(ranked.length?"":"<p>Sin resultados para estos filtros.</p>")+'</div><small>Promedios de apariciones registradas; las combinaciones se calculan por partido. Porcentajes de tiro ponderados por intentos cuando están disponibles.</small></section>';
}
function periodHistoryPanel(g,memory,now){
  const cutoff=Math.min(Date.parse(g.tip),now);
  const rows=Object.values(memory?.games||{}).filter(r=>{
    const p=r.details?.periods;
    return !r.conflict&&r.result?.status==="final"&&Date.parse(r.result.verified_at)<cutoff&&Date.parse(r.tip)<cutoff&&Date.parse(r.details?.observed)<cutoff&&Array.isArray(p)&&p.length>=4&&p.every((x,i)=>x.period===i+1&&Number.isInteger(x.away)&&x.away>=0&&Number.isInteger(x.home)&&x.home>=0)&&["away","home"].every(s=>p.reduce((sum,x)=>sum+x[s],0)===r.result[s]);
  });
  const byTeam=side=>rows.filter(r=>r.home===g[side]||r.away===g[side]).sort((a,b)=>Date.parse(b.tip)-Date.parse(a.tip)).slice(0,10);
  const sets=[byTeam("away"),byTeam("home")];
  const cell=(set,club,indices)=>{
    const values=set.map(r=>{const s=r.home===club?"home":"away";return indices.reduce((sum,i)=>sum+r.details.periods[i][s],0);});
    return values.length>=5?'<b>'+numberES(values.reduce((a,b)=>a+b,0)/values.length)+'</b><small>n='+values.length+' · rango '+Math.min(...values)+'–'+Math.max(...values)+'</small>':'<small>Muestra insuficiente · '+values.length+'/5</small>';
  };
  return '<section class="panel"><h2>Mitades y cuartos</h2><small>Promedios de puntos anotados en hasta 10 partidos anteriores con períodos completos. No son proyecciones.</small><div class="expected-columns"><span>'+logo(g.away)+' '+esc(code(g.away))+'</span><span></span><span>'+logo(g.home)+' '+esc(code(g.home))+'</span></div>'+[["1.er cuarto",[0]],["2.º cuarto",[1]],["Primera mitad",[0,1]],["3.er cuarto",[2]],["4.º cuarto",[3]],["Segunda mitad",[2,3]]].map(([label,indices])=>'<div class="expected-row recent-row"><div>'+cell(sets[0],g.away,indices)+'</div><small>'+label+'</small><div>'+cell(sets[1],g.home,indices)+'</div></div>').join("")+'<small>Prórrogas excluidas. Una muestra escasa no permite estimar probabilidades confiables.</small></section>';
}

/* Compact match workspace, inspired by the reference video, using original SI data. */
function siKeyPlayers(g,now){
 const cards=["away","home"].map(side=>{const players=(g[side+"_profiles"]||[]).filter(p=>Number.isFinite(p.values?.pts?.mean)).sort((a,b)=>b.values.pts.mean-a.values.pts.mean).slice(0,1);return players.map(p=>playerProfileCard(p,g,side,now,true)).join("");}).join("");
 return cards?'<section class="panel si-key-players"><h2>Jugadores destacados</h2><small>Promedios de sus actuaciones recientes, no quinteto confirmado.</small><div class="si-key-grid">'+cards+'</div><button class="si-link-button" data-tab="2">Ver todos los jugadores ›</button></section>':"";
}
function nbaDateLabel(now){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
function siLiveScore(g,now){
 const l=g.context?.live,stamp=Date.parse(l?.source_updated);
 return !g.contextConflict&&g.result?.status!=="final"&&l?.status==="live"&&
   [l.home,l.away].every(v=>Number.isInteger(v)&&v>=0)&&stamp<=now+60000&&now-stamp<=900000?l:null;
}
function siCaracas(t){return new Date(t).toLocaleTimeString("es-VE",{timeZone:"America/Caracas",hour:"numeric",minute:"2-digit",hour12:true});}
function siSlateRows(data,context,day,now,offline){
 return data.games.map((base,index)=>({g:overlayContext(base,context),index})).filter(x=>x.g.date===day).map(x=>{
  const {g}=x,p=slateProjection(g,now,offline),r=g.result,l=g.context?.live;
  const final=!!siFinalAudit(g),live=!g.contextConflict&&!final&&l?.status==="live"&&now-Date.parse(l.source_updated)<=900000&&Date.parse(l.source_updated)<=now+60000;
  const state=final?"final":live?"live":p.archived||g.contextConflict?"pending":"next";
  return {...x,p,state,audit:final?siFinalAudit(g):null,score:final?[r.away,r.home]:live?[l.away,l.home]:["—","—"]};
 });
}
/* Live tracking of the frozen pregame projection; pace is not a probability. */
function siLiveElapsed(detail){
 const d=String(detail||"").trim().toLowerCase();
 if(/overtime|\bot\b|pr[oó]rroga|tiempo extra/.test(d))return null;
 if(/halftime|half time|medio tiempo|descanso/.test(d))return 24;
 const q=d.match(/\b(?:q\s*([1-4])|([1-4])\s*q|([1-4])(?:st|nd|rd|th)(?:\s+quarter)?|(?:quarter|cuarto|period|periodo|período)\s*([1-4]))\b/);
 if(!q)return null;
 const period=Number(q.slice(1).find(Boolean));
 if(/\bend\b|fin\s+(?:del|de)|final\s+(?:del|de)/.test(d))return period*12;
 const clock=d.match(/\b(\d{1,2}):([0-5]\d)(?:\.\d+)?\b/);
 if(!clock)return null;
 const remaining=Number(clock[1])+Number(clock[2])/60;
 return remaining<=12?(period-1)*12+12-remaining:null;
}
function siLiveTracking(g,p){
 const l=g.context?.live;
 if(!l||!p.valid)return '<span class="si-live-tracking"><small>En juego · Sin proyección prepartido válida</small></span>';
 const tone=(x,t)=>Math.abs(x)<=t?"amber":x>0?"green":"red";
 const chip=(color,label)=>'<span class="si-track-chip si-track-'+color+'">'+esc(label)+'</span>';
 const diff=l.home-l.away;
 const lead=p.favorite?(p.favorite===g.home?diff:-diff):null;
 const winner=lead===null?chip("neutral","Sin favorito"):chip(tone(lead,5),code(p.favorite)+" "+(lead>0?"+":"")+lead+" · "+(Math.abs(lead)<=5?"Parejo":lead>0?"A favor":"En contra"));
 const total=l.home+l.away,target=g.total,remaining=Math.max(0,Math.ceil(target-total));
 const elapsed=siLiveElapsed(l.detail);
 let pace=elapsed!==null&&elapsed>=1&&elapsed<=48?total*48/elapsed:null;
 const delta=pace===null?null:pace-target;
 const points=chip(total>=target?"green":pace===null?"neutral":tone(delta,5),total>=target?"Meta alcanzada":pace===null?"Sin reloj verificable":delta>5?"Ritmo superior":delta< -5?"Ritmo inferior":"Ritmo cercano");
 const extra=pace===null?"":' · Ritmo '+numberES(pace);
 return '<span class="si-live-tracking"><span class="si-track-line">'+winner+'</span><span class="si-track-line"><small>Meta '+numberES(target)+' · '+(remaining?"Faltan "+remaining:"Alcanzada")+extra+'</small>'+points+'</span></span>';
}
function siCompactCard({g,index,p,state,score,audit},ticker=false){
 const time=new Date(g.tip).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit",timeZone:"America/New_York"});
 const l=g.context?.live;
 if(!ticker){
  const when=state==="live"?"En vivo":state==="final"?"Final":state==="next"?siCaracas(g.tip):"Por verificar";
  const verdict=state==="next"&&p.valid?siEditorial(g):null;
  const preview=verdict?siPreview(g,verdict):null;
  const why=siModelWhy(g,preview,true);
  const best=verdict&&siPreferred(g,verdict);
  const reading=verdict&&siInitialReading(g,verdict);
  const upcoming=best?esc("✓ "+best.label):reading?esc("IA · "+reading.title)+"<br>"+esc(reading.count+" de 5 modelos · "+reading.stamp+" VET"):!preview?"Proyección pendiente de actualización":(preview.show?esc(preview.title):esc(verdict.title))+(why?'<span class="si-model-why" data-model-why>'+esc(why)+'</span>':"<br>")+esc(siProjectedScore(g));
  const caption=state==="live"?esc(l.detail||"En juego")+" · "+siLiveTracking(g,p):state==="final"?(audit.valid?"✓ "+audit.hit+" · ✗ "+audit.miss:"Resultado final"):state==="next"?upcoming:"Esperando marcador";
  const club=(s,i)=>'<span class="si-row-team">'+logo(g[s])+'<b>'+esc(g[s])+'</b><strong>'+(preview?.show?numberES(preview[s])+"%":score[i]==="—"?"":esc(score[i]))+'</strong></span>';
  return '<button class="si-fixture '+state+'" data-open-match="'+index+'">'+club("away",0)+club("home",1)+'<span class="si-kick">'+esc(when)+' ›</span><span class="si-trend">'+caption+'</span></button>';
 }
 const status=state==="live"?(l.detail||"En vivo"):state==="final"?"Final":state==="next"?time+" ET":"Por verificar";
 const team=(side,i)=>'<span class="si-mini-team">'+logo(g[side])+'<b>'+esc(ticker?code(g[side]):short(g[side]))+'</b><strong>'+esc(score[i])+'</strong></span>';
 return '<button class="si-mini-card si-mini-'+state+'" data-open-match="'+index+'" aria-label="'+esc(g.away+" contra "+g.home+" · "+status)+'"><span class="si-mini-status">'+(state==="live"?'<i></i>':'')+esc(status)+'</span>'+team("away",0)+team("home",1)+(ticker?'':'<span class="si-mini-caption">'+(state==="final"?'✓ '+audit.hit+' · ✗ '+audit.miss:state==="next"?'SI · '+esc(siEditorial(g).title):state==="live"?siLiveTracking(g,p):"Ver análisis")+' <b aria-hidden="true">›</b></span>')+'</button>';
}
function siLiveStrip(data,context,now,offline){
 const rows=siSlateRows(data,context,nbaDateLabel(now),now,offline);
 const order={live:0,next:1,pending:2,final:3};
 rows.sort((a,b)=>order[a.state]-order[b.state]||Date.parse(a.g.tip)-Date.parse(b.g.tip));
 if(!rows.some(x=>x.state==="live"))return "";
 const stamps=rows.filter(x=>x.state==="live").map(x=>Date.parse(x.g.context.live.source_updated)).filter(Number.isFinite);
 const updated=stamps.length?new Date(Math.max(...stamps)).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/New_York"})+" ET":"";
 return '<div class="si-live-heading"><b>SI LIVE · NBA</b><small>'+esc(updated?"Actualizado "+updated:"Marcadores de hoy · ET")+'</small></div><div class="si-live-scroll">'+rows.map(x=>siCompactCard(x,true)).join("")+'</div><small class="si-live-note">Fuente: Ball Exclusives · actualización sujeta a disponibilidad</small>';
}
function siHighlights(data,context,day,now,offline){
 if(offline||!data.origin)return '<div class="si-highlights-empty">Proyecciones destacadas · Sin datos recientes verificables</div>';
 const rows=siSlateRows(data,context,day,now,false).filter(x=>x.state==="next"&&!x.g.contextConflict).slice(0,4);
 if(!rows.length)return '<div class="si-highlights-empty">No hay encuentros prepartido para esta fecha.</div>';
 return '<div class="si-highlights-heading"><b>Escenarios Sport Intelligence</b><small>Conclusión disponible · sujeta a revisión</small></div><div class="si-highlights-grid">'+rows.map(({g,index})=>{const d=siEditorial(g,now);return '<button class="si-highlight" data-open-match="'+index+'"><span class="si-highlight-match">'+logo(g.away)+esc(code(g.away))+' · '+esc(code(g.home))+logo(g.home)+'</span><span class="si-highlight-body"><span><b>'+esc(slateProjection(g,now,false).valid?siPreview(g,d).title:"Proyección pendiente")+'</b><small>Confianza '+esc(d.confidence.toLowerCase())+'</small></span></span></button>';}).join("")+'</div>';
}
function compactSlate(data,context,day,now,offline,filter="all",query=""){
 const label=day?new Date(day+"T12:00:00Z").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}):"Sin jornada";
 const rows=siSlateRows(data,context,day,now,offline);
 const term=query.toLowerCase().trim(),visible=rows.filter(({g,state})=>(filter==="all"||state===filter)&&(!term||(g.away+" "+g.home+" "+code(g.away)+" "+code(g.home)).toLowerCase().includes(term)));
 return '<section class="si-slate si-compact-slate"><div class="si-filters">'+[["all","Todos"],["live","En vivo"],["next","Próximos"],["final","Finalizados"],["pending","Pendientes"]].map(([k,v])=>'<button data-slate-filter="'+k+'" aria-pressed="'+(filter===k)+'" class="'+(filter===k?"active":"")+'">'+v+'</button>').join("")+'</div><div class="si-league"><span>Hora de Caracas</span><small>'+visible.length+' / '+rows.length+' partidos</small></div>'+siJornadaNotice(visible.filter(x=>x.state==="next").map(x=>x.g),now)+'<div class="si-mini-grid">'+visible.map(x=>siCompactCard(x)).join("")+(visible.length?"":'<p class="si-empty">No hay partidos en este filtro.</p>')+'</div><small class="si-footnote">Marcadores reales o provisionales · Selecciona un partido para ver su análisis.</small></section>';
}
function siMatchHeader(g,now){
 const l=siLiveScore(g,now),final=!!siFinalAudit(g),score=final?g.result:l;
 const side=s=>'<div class="si-club">'+logo(g[s])+'<b>'+esc(g[s])+'</b><small>'+(s==="home"?"Local":"Visitante")+'</small></div>';
 const status=final?"Final":l?"En vivo · "+(l.detail||"NBA"):now>=Date.parse(g.tip)?"Por verificar":"Caracas";
 return '<section class="si-match-header si-match-header-white"><div class="si-clubs si-clubs-pair">'+side("away")+'<div class="si-score '+(l?"playing":"")+'"><b>'+esc(score?score.away+" – "+score.home:siCaracas(g.tip))+'</b><small>'+esc(status)+'</small>'+(l?'<small>Actualizado '+esc(siCaracas(l.source_updated))+'</small>':"")+'</div>'+side("home")+'</div></section>';
}

/* One concise, evidence-grounded editorial view; never uses a later final to explain a forecast. */
function siBriefing(g,data,memory,context,news,now=Date.now(),offline=false){
 const p=slateProjection(g,now,offline),historical=p.archived,cutoff=historical?Date.parse(g.snapshot_at):now;
 const title=historical?"Resumen del pronóstico original":"Resumen del análisis";
 const shell=(body)=>'<section class="si-briefing" aria-label="'+title+'"><div class="si-brief-label"><span>SI</span><h2>'+title+'</h2></div>'+body+'</section>';
 const paragraph=t=>'<p>'+esc(t)+'</p>';
 if(!p.valid||!Number.isFinite(cutoff)||g.contextConflict)return shell(paragraph("No hay una proyección verificable para explicar este partido. Consulta los registros disponibles; no se generan cifras nuevas."));
 const favorite=p.favorite,lead=g.margin>0?"home":"away",other=lead==="home"?"away":"home";
 const a=g[lead+"_form"]||{},b=g[other+"_form"]||{},ar=g[lead+"_advanced"],br=g[other+"_advanced"];
 const fmt=n=>numberES(n),valid=(...x)=>x.every(Number.isFinite);
 let conclusion=favorite&&p.probability!==null?"El modelo señala a "+favorite+" como favorito, con una probabilidad estimada del "+fmt(p.probability)+"%.":favorite?"El modelo da una ventaja de marcador a "+favorite+", sin porcentaje verificable.":"El modelo no identifica un favorito claro.";
 if(favorite&&(Math.abs(g.margin)<3||(p.probability!==null&&p.probability<55)))conclusion+=" La ventaja es estrecha; el partido se perfila equilibrado.";
 const facts=[];
 if(favorite&&valid(a.n,a.wins,b.n,b.wins)&&a.n>0&&b.n>0){
  const x=a.wins/a.n,y=b.wins/b.n;
  facts.push(favorite+" ganó "+a.wins+" de sus últimos "+a.n+" encuentros registrados, frente a "+b.wins+" de "+b.n+" de "+g[other]+". "+(x>y?"La forma reciente favorece al favorito.":x<y?"La forma reciente favorece al rival, lo que reduce la solidez de la conclusión.":"Ambos tienen una proporción de victorias similar."));
 }
 if(favorite&&valid(a.pf,b.pf,a.pa,b.pa)){
  facts.push("En anotación reciente, "+favorite+" promedia "+fmt(a.pf)+" puntos y recibe "+fmt(a.pa)+", frente a "+fmt(b.pf)+" y "+fmt(b.pa)+" del rival. "+(a.pa<b.pa?"El favorito ha concedido menos puntos.":a.pa>b.pa?"El rival ha concedido menos puntos.":"Ambos han concedido una media similar."));
 }
 if(favorite&&!g[lead+"_advanced_stale"]&&!g[other+"_advanced_stale"]&&valid(ar?.off,br?.off,ar?.defense,br?.defense)){
  const attack=ar.off>br.off?"mejor":ar.off<br.off?"peor":"igual",defense=ar.defense<br.defense?"mejor":ar.defense>br.defense?"peor":"igual";
  facts.push("Por cada 100 posesiones, "+favorite+" muestra "+attack+" eficiencia ofensiva y "+defense+" eficiencia defensiva que su rival.");
 }
 const head=headToHeadRows(g,data,memory,context,cutoff);
 if(head.length){const wins=head.filter(x=>(x.home_score>x.away_score?x.home:x.away)===favorite).length;
  if(favorite)facts.push("En los "+head.length+" enfrentamientos directos disponibles, "+favorite+" ganó "+wins+". "+(head.length===1?"Es un antecedente aislado, no una tendencia.":"El historial sirve de contexto, no garantiza el resultado."));
 }
 if(favorite&&valid(a.rest,b.rest)&&a.rest!==b.rest)facts.push((a.rest>b.rest?favorite:g[other])+" cuenta con más días libres antes del partido ("+Math.max(a.rest,b.rest)+" frente a "+Math.min(a.rest,b.rest)+").");
 const m=freshMarkets(g);
 const lines=[Number.isFinite(m.total)?"total de mercado de "+fmt(m.total)+" puntos":null,Number.isFinite(m.home_spread)?"hándicap local de "+signed(m.home_spread):null].filter(Boolean);
 let references=lines.length?"Se dispone de "+lines.join(" y ")+" en el corte de referencia.":"No hay líneas de mercado vigentes para el corte; se utilizan referencias estadísticas propias SI.";
 const e=explainGame(g,memory,now);
 const risk=e.risks.filter(t=>/Disponibilidad:|reporte oficial|reporte de disponibilidad|no es unánime|corte anterior/.test(t));
 if(!risk.some(t=>/Disponibilidad:|reporte/.test(t)))risk.push("El reporte disponible no confirma el quinteto titular ni garantiza la participación.");
 const shadow=g.absence_shadow;
 if(!historical&&shadow?.player&&valid(shadow.base,shadow.margin))risk.push("Existe un escenario experimental de ausencia para "+shadow.player+"; no modifica la proyección principal.");
 const items=!historical?(news?.items||[]).filter(x=>Date.parse(x.observed)<=cutoff&&Date.parse(x.observed)<Date.parse(g.tip)&&x.matches?.some(y=>y.id===g.id)):[];
 const domains=[...new Set(items.map(x=>x.domain).filter(Boolean))].slice(0,3);
 const press=historical?"Las noticias posteriores no se utilizan para explicar este pronóstico.":domains.length?"Se detectaron referencias periodísticas en "+domains.join(", ")+". Son menciones pendientes de corroboración, no hechos confirmados ni ajustes del modelo.":"No hay menciones periodísticas verificadas para incorporar al análisis.";
 const basis=facts.length?facts.join(" "):"No hay comparaciones recientes suficientes para explicar una ventaja específica.";
 return shell('<p class="si-brief-lead">'+esc(conclusion)+'</p>'+paragraph(basis)+paragraph(references)+'<p class="si-brief-risk"><b>Factores de cautela:</b> '+esc(risk.join(" ")+" "+press)+'</p><small>Explicación automática del registro'+(historical?" prepartido archivado":" disponible")+'. Probabilidades experimentales, no calibradas. Las bajas, las noticias y el historial se presentan como contexto; no son nuevos ajustes al modelo.</small>');
}

function siProjection(g,now,offline,view,briefing=""){
 const p=slateProjection(g,now,offline),d=g.distribution||{};
 const segment='<div class="si-filters si-mode"><button data-si-view="summary" class="'+(view==="summary"?"active":"")+'">Sugerido</button><button data-si-view="analytic" class="'+(view==="analytic"?"active":"")+'">Analítico</button></div>';
 briefing+=siEvidenceBanner(g,now,offline);
 if(!p.valid)return segment+briefing+'<section class="si-section"><p>Proyección no disponible. Consulta los datos históricos de este partido.</p></section>';
 const fmt=n=>Number.isFinite(n)?numberES(n):"—",pct=n=>Number.isFinite(n)?numberES(n)+"%":"—";
 const bar=(a,b)=>'<div class="si-bar" role="img" aria-label="'+esc(pct(a)+" / "+pct(b))+'"><span style="width:'+clamp(a)+'%"></span><i style="width:'+clamp(b)+'%"></i></div>';
 const row=(label,val,extra="")=>{const n=/^([\d.,]+)%$/.exec(extra);const meter=n?'<span class="si-row-meter" aria-hidden="true"><i style="width:'+clamp(Number(n[1].replace(",",".")))+'%"></i></span>':"";return '<div class="si-proj-row"><span><small>'+label+'</small><b>'+val+'</b></span><strong>'+meter+extra+'</strong></div>';};
 if(view==="analytic"){
 const lines=(hist,center,title)=>{if(!Array.isArray(hist)||!hist.length||!Number.isFinite(center))return "";
 return '<details class="si-group" open><summary>'+title+' · esperado '+fmt(center)+'</summary>'+[-6,-4,-2,0,2,4,6].map(delta=>{const line=Math.floor(center)+0.5+delta,[a,,b]=scenarioRates(hist,line);return '<div class="si-analysis-row"><b>'+fmt(line)+'</b><div>'+bar(a*100,b*100)+'<small>Superior '+pct(a*100)+' · Inferior '+pct(b*100)+'</small></div></div>';}).join("")+'</details>';};
 return segment+briefing+'<div class="si-section">'+row("Victoria visitante / local",esc(code(g.away))+' / '+esc(code(g.home)),pct(d.away_win)+' / '+pct(d.home_win))+bar(d.away_win,d.home_win)+'</div>'+lines(g.hist?.total,g.total,"Total de puntos")+lines(g.hist?.margin,g.margin,"Margen local (local − visitante)")+'<small class="si-footnote">Distribución de simulaciones SI, no cuotas ni probabilidades calibradas. Las referencias son umbrales estadísticos.</small>';
 }

 const m=freshMarkets(g);
 const directional=(hist,line)=>{
   if(!Array.isArray(hist)||!hist.length||!Number.isFinite(line)||!hist.every(x=>Array.isArray(x)&&Number.isFinite(x[0])&&Number.isFinite(x[1])&&x[1]>=0)||!hist.some(x=>x[1]>0))return null;
   const [over,push,under]=scenarioRates(hist,line);return {over,push,under};
 };
 const totalLine=Number.isFinite(m.total)?m.total:g.total;
 const totalRates=directional(g.hist?.total,totalLine);
 const totalRow=totalRates?row("Puntos totales",(totalRates.over>totalRates.under?"Más de ":totalRates.over<totalRates.under?"Menos de ":"Sin señal · ")+fmt(totalLine),totalRates.over===totalRates.under?"":pct(100*Math.max(totalRates.over,totalRates.under))):row("Puntos totales","Sin distribución suficiente");
 const spread=Number.isFinite(m.home_spread)?m.home_spread:null;
 const marginLine=spread!==null?-spread:Math.sign(g.margin)*(Math.floor(Math.abs(g.margin))+0.5);
 const marginRates=directional(g.hist?.margin,marginLine);
 const marginRow=marginRates?(()=>{if(spread===null){const home=g.margin>0;return g.margin===0?row("Margen SI","Sin señal"):row("Margen de referencia SI",esc(home?g.home:g.away)+" por "+(Math.floor(Math.abs(g.margin))+1)+" o más",pct(100*(home?marginRates.over:marginRates.under)));}if(marginRates.over===marginRates.under)return row("Hándicap","Sin señal");const home=marginRates.over>marginRates.under,adj=home?-marginLine:marginLine;return row("Hándicap",esc(home?g.home:g.away)+" "+(adj>0?"+":"")+fmt(adj),pct(100*Math.max(marginRates.over,marginRates.under)));})():row("Hándicap","Sin distribución suficiente");
 const teamRow=side=>{const label="Puntos "+esc(g[side]),center=g[side+"_points"],hist=g.hist?.[side];const line=Math.floor(center)+0.5,r=directional(hist,line);return r?row(label,(r.over>=r.under?"Más de ":"Menos de ")+fmt(line),pct(100*Math.max(r.over,r.under))):row(label,"Proyección: "+fmt(center)+" puntos");};
 return segment+'<div class="si-overview">'+briefing+'<section class="si-section si-main-prediction"><h2>Indicadores principales</h2>'+row("Ganador proyectado",esc(p.favorite||"Sin favorito"),pct(p.probability))+totalRow+marginRow+'<small>Probabilidades del modelo · No equivalen a aciertos garantizados.</small></section></div><details class="si-group"><summary>Otros indicadores del partido</summary>'+teamRow("away")+teamRow("home")+row("Doble oportunidad (reglamento)","Sin distribución de tiempo reglamentario")+ '</details><small class="si-footnote">'+(m.totals?"Total: referencia de mercado archivada. ":"Total: umbral estadístico SI, no línea de mercado. ")+(spread!==null?"Hándicap: referencia de mercado archivada. ":"Hándicap: umbral estadístico SI. ")+'Porcentajes de simulación experimental; no son cuotas ni garantías. '+(totalRates?.push>0?"Igualdad en total: "+pct(100*totalRates.push)+". ":"")+(marginRates?.push>0?"Igualdad en hándicap: "+pct(100*marginRates.push)+". ":"")+'Los puntos de cada equipo sin distribución se muestran solo como marcador previsto.</small>';

}
function siLineup(g){
 const court=side=>{
 const r=g[side+"_rotation"],profiles=g[side+"_profiles"]||[],players=(r?.players||[]).filter(p=>p.pos).slice(0,5);
 return '<div class="si-court-side"><b>'+esc(g[side])+'</b><small>Último quinteto registrado · '+esc(r?.date||"Sin fecha")+'</small><div class="si-court">'+players.map((p,i)=>{
 const profile=profiles.find(x=>x.name===p.name);
 return '<div class="si-court-player slot-'+i+'">'+(profile?centerPortrait({id:profile.nba_id}):'<span class="si-court-dot">●</span>')+'<b>'+esc(p.name)+'</b><small>'+esc(p.pos)+'</small></div>';
 }).join("")+(players.length?"":'<small>Sin quinteto registrado</small>')+'</div></div>';};
 return '<section class="si-section"><h3>Quintetos anteriores</h3><div class="si-courts">'+court("away")+court("home")+'</div><small class="si-footnote">Última alineación observada, no titularidad confirmada para hoy.</small></section>';
}
function siPlayerTable(g){
 const keys=[["pts","Puntos"],["reb","Rebotes"],["ast","Asistencias"],["threes","Triples"],["pra","PRA"],["pr","Puntos + rebotes"],["pa","Puntos + asistencias"],["ra","Rebotes + asistencias"],["stl","Robos"],["blk","Tapones"],["stocks","Robos + tapones"],["tov","Pérdidas"]];
 const combos={pra:["pts","reb","ast"],pr:["pts","reb"],pa:["pts","ast"],ra:["reb","ast"],stocks:["stl","blk"]};
 const samples=(p,k)=>{const ks=combos[k]||[k];return (p.series||[]).filter(r=>ks.every(x=>Number.isFinite(r[x]))).map(r=>ks.reduce((sum,x)=>sum+r[x],0));};
 const metric=(p,k)=>Number.isFinite(p.values?.[k]?.mean)?p.values[k].mean:centerMetric(p,k,"10",true);
 const profile=(p,k,v)=>{
   const rows=samples(p,k),step=["pts","pra","pr","pa"].includes(k)?3:1,base=Math.max(1,Math.round(v)),thresholds=[...new Set([Math.max(1,base-step),base,base+step])];
   return '<div class="si-matrix-player"><div class="si-player-row">'+centerPortrait({id:p.nba_id})+'<span><b>'+esc(p.name)+'</b><small>'+p.n+' PJ · media '+numberES(v)+'</small></span><strong>'+numberES(v)+'</strong></div><div class="si-matrix-cells">'+(rows.length?thresholds.map(n=>{const hits=rows.filter(x=>x>=n).length;return '<div><small>'+n+' o más</small><b>'+numberES(100*hits/rows.length)+'%</b><small>'+hits+'/'+rows.length+'</small></div>';}).join(""):'<small>Serie individual no disponible</small>')+'</div></div>';
 };
 return keys.map(([k,label],idx)=>'<details class="si-group" '+(idx===0?"open":"")+'><summary>'+label+'</summary><div class="si-player-columns">'+["away","home"].map(s=>'<div><h4>'+esc(code(g[s]))+'</h4>'+((g[s+"_profiles"]||[]).map(p=>({p,v:metric(p,k)})).filter(x=>Number.isFinite(x.v)).sort((a,b)=>b.v-a.v).map(({p,v})=>profile(p,k,v)).join("")||'<small>Sin datos</small>')+'</div>').join("")+'</div><small class="si-footnote">Media y frecuencia observada en las últimas apariciones disponibles. Cada celda indica cuántas veces alcanzó ese valor; no es una probabilidad predictiva.</small></details>').join("");
}
function siLeaders(g){
 return '<section class="si-section"><h3>Líderes recientes</h3><small>Ordenados por promedio observado; no probabilidad de liderar el próximo juego.</small>'+["pts","reb","ast","threes","pra"].map(k=>'<details class="si-group" '+(k==="pts"?"open":"")+'><summary>'+esc(centerLabels[k])+'</summary>'+["away","home"].flatMap(s=>(g[s+"_profiles"]||[]).map(p=>({p,s,v:p.values?.[k]?.mean}))).filter(x=>Number.isFinite(x.v)).sort((a,b)=>b.v-a.v).slice(0,6).map(({p,s,v})=>'<div class="si-player-row">'+centerPortrait({id:p.nba_id})+'<span><b>'+esc(p.name)+'</b><small>'+esc(code(g[s]))+'</small></span><strong>'+numberES(v)+'</strong></div>').join("")+'</details>').join("")+'</section>';
}

/* Structured league explorer: search, compare, ranks and individual drill-down. */
const siStatGroups=[
 ["Principal",["pts","reb","ast","stl","blk","threes","minutes"]],
 ["Conjunto",["pra","pr","pa","ra","stocks"]],
 ["Tiro",["fg_pct","three_pct","ft_pct","ts_pct","fga","tpa","fta"]],
 ["Avanzado y otros",["dd","td","tov"]]
];
const siTeamGroups=[["Ofensa",["pf","off","efg","ts","three","tov","orb"]],["Defensa",["pa","defense"]],["Métricas avanzadas",["diff","net","pace","win"]]];
const siStatLabels={...centerLabels,ts_pct:"TS% · tiro verdadero",dd:"Dobles-dobles (%)",td:"Triples-dobles (%)"};
function siValue(n,k=""){return Number.isFinite(n)?numberES(n)+(/_pct$/.test(k)||["dd","td","win","efg","ts","three","tov_pct","orb"].includes(k)?"%":""):"—";}
function siTeamMetric(t,k){if(!t)return null;if(k==="win")return t.n>0?100*t.wins/t.n:null;if(["pf","pa","diff"].includes(k))return t[k];return t.ratings_stale?null:t.ratings?.[k];}
function siStatRows(p,k,window,limited){return centerMetric(p,k,window,limited);}
function siExplorer(data,state){
 const d=centerData(data),mode=state.mode==="teams"?"teams":"players",view=state.view||"search",window=d.limited?(state.window==="5"?"5":"10"):state.window||"season";
 const metric=mode==="players"?(p,k)=>siStatRows(p,k,window,d.limited):siTeamMetric;
 const list=mode==="players"?d.players:d.teams,groups=mode==="players"?siStatGroups:siTeamGroups,labels=mode==="players"?siStatLabels:centerTeamLabels;
 const key=p=>String(mode==="players"?p.id:p.name);
 const query=String(state.query||"").toLowerCase().trim();
 const opts=(entries,v)=>entries.map(([k,label])=>'<option value="'+esc(k)+'" '+(String(v)===String(k)?"selected":"")+'>'+esc(label)+'</option>').join("");
 const selector=(id,entries,v,aria)=>'<select id="'+id+'" aria-label="'+aria+'">'+opts(entries,v)+'</select>';
 const tab=(k,label,active,attr)=>'<button data-'+attr+'="'+k+'" class="'+(active===k?"active":"")+'" aria-pressed="'+(active===k)+'">'+label+'</button>';
 const top='<section class="si-explorer"><div class="si-explorer-title"><b>Estadísticas NBA</b><small>'+esc(d.scope)+' · '+esc(d.through)+'</small></div><div class="si-filters">'+tab("players","Jugadores",mode,"center-mode")+tab("teams","Equipos",mode,"center-mode")+'</div><div class="si-explorer-controls"><div class="si-season-label">2026–27 · Temporada regular</div>'+(mode==="players"?selector("center-window",d.limited?[["5","Últimas 5 apariciones"],["10","Últimas 10 apariciones"]]:[["season","Promedio por juego · temporada"],["5","Últimas 5 apariciones"],["10","Últimas 10 apariciones"]],window,"Período estadístico"):"")+'</div><div class="si-filters si-explorer-nav">'+tab("search","Buscar",view,"center-view")+tab("compare","Comparar",view,"center-view")+tab("rank","Clasificaciones",view,"center-view")+'</div>';
 const portrait=p=>mode==="players"?centerPortrait(p):logo(p.name);
 const desc=p=>mode==="players"?code(p.team)+" · "+p.n+" PJ":p.wins+"V – "+(p.n-p.wins)+"D";
 const row=(p,cols,index=null)=>'<button class="si-explorer-row" data-center-profile="'+esc(key(p))+'">'+(index===null?"":'<small class="si-rank-index">'+index+'</small>')+portrait(p)+'<span class="si-explorer-name"><b>'+esc(p.name)+'</b><small>'+esc(desc(p))+'</small></span>'+cols.map(k=>'<span class="si-explorer-num"><b>'+siValue(metric(p,k),k)+'</b><small>'+esc(({pts:"PTS",reb:"REB",ast:"AST",pf:"PF",pa:"PC",diff:"DIF"})[k]||labels[k]||k)+'</small></span>').join("")+'</button>';
 const group=(name,body,open=false)=>'<details class="si-group" '+(open?"open":"")+'><summary>'+esc(name)+'</summary>'+body+'</details>';
 const selected=list.find(p=>key(p)===String(state.profile||""));
 if(selected){
  const profileTab=state.profileTab||"overview",cols=mode==="players"?["pts","reb","ast","stl","blk","minutes"]:["pf","pa","diff","win","off","defense"];
  const series=selected.series||[],statTable=(ks)=>'<div class="si-profile-table"><div class="si-stat-head"><small>Indicador</small><small>Todos</small><small>Local</small><small>Visita</small></div>'+ks.map(k=>{
   const split=(side)=>window==="season"&&selected.splits?selected.splits[side]?.[k]?.mean:null;
   return '<div class="si-stat-line"><b>'+esc(labels[k]||k)+'</b><strong>'+siValue(metric(selected,k),k)+'</strong><span>'+siValue(split("home"),k)+'</span><span>'+siValue(split("away"),k)+'</span></div>';
  }).join("")+'</div>';
  const chart=k=>{
   const values=series.filter(r=>Number.isFinite(r[k])).slice(-10),max=Math.max(1,...values.map(r=>r[k]));
   return values.length?'<h3>'+esc(labels[k]||k)+' · últimos '+values.length+'</h3><div class="si-chart">'+values.map(r=>'<div><b>'+siValue(r[k],k)+'</b><i style="height:'+Math.max(2,70*r[k]/max)+'px"></i><small>'+esc(r.date.slice(8))+'</small></div>').join("")+'</div>':"";
  };
  let body="";
  if(profileTab==="overview")body='<div class="si-profile-grid">'+cols.map(k=>'<div><strong>'+siValue(metric(selected,k),k)+'</strong><small>'+esc(labels[k]||k)+'</small></div>').join("")+'</div>'+(mode==="players"?chart("pts")+chart("reb")+chart("ast"):"");
  else if(profileTab==="players"&&mode==="teams"){const ks=[["pts","Puntos"],["reb","Rebotes"],["ast","Asistencias"],["stl","Robos"],["blk","Bloqueos"],["threes","Triples"]];body=ks.map(([k,label])=>group(label,d.players.filter(p=>p.team===selected.name&&Number.isFinite(siStatRows(p,k,window,d.limited))).sort((a,b)=>siStatRows(b,k,window,d.limited)-siStatRows(a,k,window,d.limited)).slice(0,10).map((p,i)=>'<button class="si-explorer-row" data-team-player="'+esc(p.id)+'"><small class="si-rank-index">'+(i+1)+'</small>'+centerPortrait(p)+'<span class="si-explorer-name"><b>'+esc(p.name)+'</b></span><span class="si-explorer-num"><b>'+siValue(siStatRows(p,k,window,d.limited),k)+'</b></span></button>').join("")||'<p class="si-footnote">Sin datos disponibles.</p>',k==="pts")).join("");}
  else if(profileTab==="games")body=series.length?'<div class="si-game-log"><div class="si-stat-head"><small>Rival · fecha</small><small>PTS</small><small>REB</small><small>AST</small></div>'+series.slice().reverse().map(r=>'<div class="si-stat-line"><b>'+esc(code(r.opponent||""))+' · '+esc(r.date.slice(5))+'</b><span>'+siValue(r.pts)+'</span><span>'+siValue(r.reb)+'</span><span>'+siValue(r.ast)+'</span></div>').join("")+'</div>':'<p class="si-footnote">Sin registro individual por partido publicado.</p>';
  else body=groups.filter(([name])=>profileTab==="stats"||name==="Tiro"&&profileTab==="shooting"||name==="Avanzado y otros"&&profileTab==="advanced"||name==="Métricas avanzadas"&&profileTab==="advanced").map(([name,ks])=>group(name,statTable(ks),true)).join("");
  return top+'<button class="si-back" data-center-back="1">‹ Atrás</button><div class="si-profile-banner">'+portrait(selected)+'<div><b>'+esc(selected.name)+'</b><small>'+esc(desc(selected))+'</small></div></div><div class="si-filters">'+[["overview","General"],["stats","Estadísticas"],...(mode==="players"?[["shooting","Tiro"],["advanced","Avanzado"],["games","Juegos"]]:[["players","Jugadores"],["advanced","Avanzado"]])].map(([k,v])=>tab(k,v,profileTab,"center-profile-tab")).join("")+'</div>'+body+'<small class="si-footnote">Promedios del corte seleccionado. Local/visita solo se presenta cuando el proveedor de SI ha generado esa desagregación.</small></section>';
 }
 if(view==="compare"){
  const choices=list.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>[key(p),p.name]);
  const a=list.find(p=>key(p)===state.compareA),b=list.find(p=>key(p)===state.compareB);
  const comparison=a&&b?'<div class="si-versus-profile"><div>'+portrait(a)+'<b>'+esc(a.name)+'</b></div><small>VS</small><div>'+portrait(b)+'<b>'+esc(b.name)+'</b></div></div>'+groups.map(([name,ks])=>group(name,ks.map(k=>{
   const x=metric(a,k),y=metric(b,k),den=Math.max(1,Math.abs(x||0),Math.abs(y||0));
   return '<div class="si-compare-stat"><div><b>'+siValue(x,k)+'</b><small>'+esc(labels[k]||k)+'</small><b>'+siValue(y,k)+'</b></div><div class="si-compare-bars"><span><i style="width:'+(Number.isFinite(x)?100*Math.abs(x)/den:0)+'%"></i></span><span><i style="width:'+(Number.isFinite(y)?100*Math.abs(y)/den:0)+'%"></i></span></div></div>';
  }).join(""),true)).join(""):'<p class="si-footnote">Selecciona dos '+(mode==="players"?"jugadores":"equipos")+' para comparar sus estadísticas.</p>';
  return top+'<div class="si-compare-selects">'+selector("center-compare-a",[["","Seleccionar"],...choices],state.compareA,"Primera selección")+selector("center-compare-b",[["","Seleccionar"],...choices],state.compareB,"Segunda selección")+'</div>'+comparison+'</section>';
 }
 if(view==="rank"){
  const ranks=groups.map(([name,ks],i)=>group(name,ks.map(k=>{
   const ordered=list.filter(p=>Number.isFinite(metric(p,k))&&(mode==="teams"||p.n>=5)).sort((a,b)=>mode==="teams"&&["pa","defense","tov"].includes(k)?metric(a,k)-metric(b,k):metric(b,k)-metric(a,k)).slice(0,10);
   return group(labels[k]||k,ordered.map((p,i)=>row(p,[k],i+1)).join("")||'<small class="si-footnote">Sin datos suficientes.</small>',false);
  }).join(""),i===0)).join("");
  return top+ranks+'<small class="si-footnote">Top 10 por indicador. Jugadores: mínimo cinco apariciones registradas; no equivale a criterios oficiales NBA.</small></section>';
 }
 const chosen=state.metric||"pts";
 const sorted=list.filter(p=>!query||p.name.toLowerCase().includes(query)||desc(p).toLowerCase().includes(query)).sort((a,b)=>a.name.localeCompare(b.name));
 if(mode==="players"){
  const clubs=[...new Set(d.players.map(p=>p.team).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const club=clubs.includes(state.club)?state.club:"";
  const eligible=sorted.filter(p=>!club||p.team===club);
  const categories=[["pts","Puntos"],["reb","Rebotes"],["ast","Asistencias"],["stl","Robos"],["blk","Bloqueos"],["stocks","Robos + bloqueos"],["threes","Triples"],["minutes","Minutos"],["fg_pct","Efectividad de tiro"],["pra","Puntos + rebotes + asistencias"]];
  const body=categories.map(([k,label])=>{
   const leaders=eligible.filter(p=>Number.isFinite(metric(p,k))).sort((a,b)=>metric(b,k)-metric(a,k)).slice(0,10);
   return '<details class="si-group si-stat-leaders" '+(k===chosen?'open':'')+'><summary><span>'+label+'</span><small>Top '+leaders.length+'</small></summary>'+ (leaders.map((p,i)=>row(p,[k],i+1)).join("")||'<p class="si-footnote">Sin datos suficientes.</p>')+'</details>';
  }).join("");
  return top+'<div class="si-stat-controls"><label>Equipo '+selector("center-club",[["","Toda la NBA"],...clubs.map(c=>[c,c])],club,"Filtrar equipo")+'</label><input class="si-search" id="center-query" type="search" placeholder="Buscar jugador…" value="'+esc(state.query||"")+'"></div><div class="si-results-count">Líderes · '+esc(club||"Toda la NBA")+' · hasta 10 por indicador</div>'+body+'</section>';
 }
 return top+'<input class="si-search" id="center-query" type="search" placeholder="Buscar equipo…" value="'+esc(state.query||"")+'"><div class="si-team-grid">'+sorted.map(p=>'<button data-center-profile="'+esc(key(p))+'">'+portrait(p)+'<span><b>'+esc(p.name)+'</b><small>'+esc(desc(p))+'</small></span></button>').join("")+'</div>'+(sorted.length?"":'<p class="si-footnote">No se encontraron coincidencias.</p>')+'</section>';
}

function siConferenceTable(data,conference="all"){
 const east=new Set(["ATL","BOS","BKN","CHA","CHI","CLE","DET","IND","MIA","MIL","NYK","ORL","PHI","TOR","WAS"]);
 const rows=(data.standings||[]).filter(t=>Number.isFinite(t.n)&&t.n>0&&(conference==="all"||(conference==="east")===east.has(code(t.name)))).sort((a,b)=>b.wins/b.n-a.wins/a.n||b.diff-a.diff);
 const leader=rows[0];
 return '<section class="si-explorer"><div class="si-explorer-title"><b>Clasificación NBA</b><small>'+esc(data.through)+'</small></div><div class="si-filters">'+[["all","General"],["east","Este"],["west","Oeste"]].map(([k,label])=>'<button data-conference="'+k+'" class="'+(k===conference?"active":"")+'">'+label+'</button>').join("")+'</div><div class="standings-scroll"><table><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>V</th><th>D</th><th>V%</th><th>Dif.</th><th>GB</th></tr></thead><tbody>'+rows.map((t,i)=>'<tr><td>'+(i+1)+'</td><td><span class="standing-team">'+logo(t.name)+'<b>'+esc(code(t.name))+'</b></span></td><td>'+t.n+'</td><td>'+t.wins+'</td><td>'+(t.n-t.wins)+'</td><td>'+numberES(100*t.wins/t.n)+'%</td><td class="'+(t.diff>0?'stand-pos':'stand-neg')+'">'+esc(signed(t.diff))+'</td><td>'+numberES(((leader.wins-t.wins)+(t.n-t.wins-(leader.n-leader.wins)))/2)+'</td></tr>').join("")+'</tbody></table></div><small class="si-footnote">Orden estadístico por porcentaje de victorias. GB = partidos de diferencia respecto al líder; no aplica los desempates oficiales NBA.</small></section>';
}
function siMatchTeamStats(g){
 const groups=[["Ofensa",[["Puntos anotados","pf","form"],["Eficiencia ofensiva","off","advanced"],["Tiro efectivo %","efg","advanced"],["Tiro verdadero %","ts","advanced"],["Triples %","three","advanced"]]],["Defensa",[["Puntos permitidos","pa","form"],["Eficiencia defensiva","defense","advanced"]]],["Métricas avanzadas",[["Diferencial","diff","form"],["Eficiencia neta","net","advanced"],["Ritmo","pace","advanced"],["Pérdidas %","tov","advanced"],["Rebote ofensivo %","orb","advanced"]]]];
 const get=(s,k,type)=>type==="advanced"&&g[s+"_advanced_stale"]?null:g[s+"_"+type]?.[k];
 return '<section class="si-section"><h3>Comparativa colectiva · últimos partidos</h3><div class="expected-columns"><span>'+logo(g.away)+' '+esc(code(g.away))+'</span><span></span><span>'+logo(g.home)+' '+esc(code(g.home))+'</span></div>'+groups.map(([title,metrics])=>'<details class="si-group" open><summary>'+title+'</summary>'+metrics.map(([label,k,type])=>{
 const x=get("away",k,type),y=get("home",k,type),den=Math.max(1,Math.abs(x||0),Math.abs(y||0)),val=n=>Number.isFinite(n)?numberES(n)+(label.includes("%")?"%":""):"—";
 return '<div class="si-compare-stat"><div><b>'+val(x)+'</b><small>'+label+'</small><b>'+val(y)+'</b></div><div class="si-compare-bars"><span><i style="width:'+(Number.isFinite(x)?100*Math.abs(x)/den:0)+'%"></i></span><span><i style="width:'+(Number.isFinite(y)?100*Math.abs(y)/den:0)+'%"></i></span></div></div>';
 }).join("")+'</details>').join("")+'<small class="si-footnote">Promedios históricos y eficiencia por 100 posesiones estimadas; no son proyecciones de eventos del partido.</small></section>';
}

/* Desktop intelligence rails; only data from the existing SI sources. */

let siStarIndex=0;
function siEvidenceNotes(g,now,offline=false){
 const notes=[],inj=g.context?.injuries,cutoff=Math.min(now,Date.parse(g.tip));
 if(offline)notes.push("Datos desactualizados o conexión no disponible");
 if(g.contextConflict)notes.push("Fuentes contradictorias");
 if(g.distribution?.calibrated!==true)notes.push("Probabilidad sin calibración validada");
 if(!inj||!Number.isFinite(Date.parse(inj.observed))||Date.parse(inj.observed)>cutoff||["home","away"].some(k=>inj.clubs?.[k]?.status!=="listed"))notes.push("Reporte de disponibilidad incompleto");
 else {
  for(const side of ["home","away"]){
   const absent=(inj.clubs[side].players||[]).filter(p=>/^(out|doubtful|questionable)$/i.test(p.status));
   if(absent.length)notes.push(code(g[side])+": "+absent.length+" jugadores reportados con baja o disponibilidad incierta; impacto por validar");
  }
 }
 if(["home","away"].some(k=>!g[k+"_advanced"]||g[k+"_advanced_stale"]))notes.push("Métricas avanzadas incompletas");
 return notes;
}
function siEvidenceBanner(g,now,offline){
 const notes=siEvidenceNotes(g,now,offline);
 return notes.length?'<section class="si-evidence-note"><b>Información insuficiente para respaldar plenamente esta proyección</b><p>Se conserva la estimación matemática disponible; no constituye certeza ni revisión por IA.</p><small>'+notes.map(esc).join(" · ")+'</small></section>':'<section class="si-evidence-note si-evidence-ok"><b>Controles básicos de datos superados</b><small>No garantiza el resultado ni implica revisión por IA.</small></section>';
}
function siDesktopRails(data,context,news,day,now,offline){
 const rows=siSlateRows(data,context,day,now,offline);
 const card=(title,body)=>'<section class="si-rail-card"><h3>'+title+'</h3><div class="si-rail-content">'+body+'</div></section>';
 const d=centerData(data),w=d.limited?"10":"season",clubs=new Set(rows.flatMap(x=>[code(x.g.home),code(x.g.away)]));
 const players=d.players.filter(p=>clubs.has(code(p.team))&&Number.isFinite(centerMetric(p,"pts",w,d.limited))&&p.n>=5).sort((a,b)=>centerMetric(b,"pts",w,d.limited)-centerMetric(a,"pts",w,d.limited)).slice(0,5);
 const idx=players.length?((siStarIndex%players.length)+players.length)%players.length:0,p=players[idx];
 const player=p?'<section class="si-rail-card si-feature-card"><h3>★ Jugadores destacados de la jornada <small>'+(idx+1)+' / '+players.length+'</small></h3><div class="si-feature-body"><div class="si-feature-photo">'+centerPortrait(p)+'</div><div class="si-feature-info"><b>'+esc(p.name)+'</b><small>'+logo(p.team)+esc(p.team)+'</small><div class="si-feature-metrics">'+[["pts","PTS"],["reb","REB"],["ast","AST"]].map(([k,l])=>'<span><strong>'+siValue(centerMetric(p,k,w,d.limited),k)+'</strong><small>'+l+'</small></span>').join("")+'</div></div><button class="si-feature-prev" data-star-step="-1" aria-label="Jugador anterior">‹</button><button class="si-feature-next" data-star-step="1" aria-label="Jugador siguiente">›</button></div><div class="si-feature-dots">'+players.map((_,i)=>'<button data-star-index="'+i+'" aria-label="Jugador '+(i+1)+'" class="'+(i===idx?"active":"")+'"></button>').join("")+'</div><p class="si-feature-desc">Promedia '+siValue(centerMetric(p,"pts",w,d.limited))+' puntos, '+siValue(centerMetric(p,"reb",w,d.limited))+' rebotes y '+siValue(centerMetric(p,"ast",w,d.limited))+' asistencias '+(d.limited?"en sus últimas 10 apariciones":"por partido en la temporada")+'. Disponibilidad por verificar.</p></section>':card("★ Jugadores destacados","Sin registros suficientes.");
 const left=compactSlate(data,context,day,now,offline,slateFilter,slateQuery)+player;
 const covered=rows.filter(x=>x.state==="final"||x.state==="live").length;
 const audits=rows.filter(x=>x.audit?.valid),hits=audits.reduce((n,x)=>n+x.audit.hit,0),miss=audits.reduce((n,x)=>n+x.audit.miss,0);
 const contextRows=rows.map(x=>({x,notes:siEvidenceNotes(x.g,now,offline)})).filter(({x,notes})=>x.state==="pending"||notes.length).sort((a,b)=>(b.x.state==="pending")-(a.x.state==="pending")).slice(0,4);
 const alerts=contextRows.map(({x,notes})=>'<button class="si-context-item" data-open-match="'+x.index+'"><span class="si-context-icon">'+(x.state==="pending"?"!":"i")+'</span><span><b>'+esc(code(x.g.away)+" · "+code(x.g.home))+'</b><small>'+esc(x.state==="pending"?"Marcador por verificar":notes.find(n=>n.includes("jugadores"))||notes[0])+'</small></span></button>').join("");
 const right=siParlayCard(data,context,day,now,offline)+card("Alertas de la jornada",alerts||'<small>Sin alertas detectadas en este corte.</small>')+card("▥ Análisis avanzado NBA",'<div class="si-advanced-grid">'+[["Cobertura",covered+"/"+rows.length],["Aciertos",hits],["Fallos",miss],["Finales",audits.length]].map(([l,v])=>'<span><small>'+l+'</small><b>'+v+'</b></span>').join("")+'</div><button class="si-rail-link" data-page="audit">Abrir análisis completo →</button>');
 return {left,right};
}
/* Manual personal ticket tracker. No wagers placed; local device only. */
const siTicketKey=k=>globalThis.siAccountId?k+"-"+globalThis.siAccountId:k;
let siParlay=[],siParlayCollapsed=false,siParlayFinalized=false;
try{siParlayFinalized=localStorage.getItem(siTicketKey("si-parlay-finalized"))==="1";siParlayCollapsed=siParlayFinalized;}catch(e){}
try{const saved=JSON.parse(localStorage.getItem(siTicketKey("si-parlay-v1"))||"[]");if(Array.isArray(saved))siParlay=saved.filter(x=>x&&typeof x.game==="string"&&["winner","spread","teamOver","teamUnder","totalOver","totalUnder"].includes(x.kind)).slice(0,60);}catch(e){}
function siParlaySave(){try{localStorage.setItem(siTicketKey("si-parlay-v1"),JSON.stringify(siParlay));localStorage.setItem(siTicketKey("si-parlay-finalized"),siParlayFinalized?"1":"0");}catch(e){}}
function siParlayLeg(leg,data,context,now,offline){
 const base=data.games.find(g=>String(g.id)===leg.game);
 if(!base)return {color:"neutral",status:"Sin partido en el registro",detail:"No se puede verificar"};
 const g=overlayContext(base,context),r=g.result,l=g.context?.live;
 const final=!!siFinalAudit(g),live=siLiveScore(g,now);
 const title=code(g.away)+" · "+code(g.home),team=leg.side==="away"?g.away:g.home;
 const winner=leg.kind==="winner",isTeam=leg.kind.startsWith("team"),over=leg.kind.endsWith("Over");
 const target=Number(leg.target),label=leg.kind==="spread"?team+" "+(target>0?"+":"")+numberES(target):winner?team+" gana":(isTeam?code(team):"Total partido")+" "+(over?"más de ":"menos de ")+numberES(target);
 const out=(color,status,detail,settled=false)=>({title,label,color,status,detail,settled,live:!!live,score:live||final?(final?r:l).away+" – "+(final?r:l).home+" · "+(final?"Final":(l.detail||"En vivo")+" · "+siCaracas(l.source_updated)):"",team:isTeam||winner||leg.kind==="spread"?team:g.home});
 if(!final&&!live)return out("neutral",Date.parse(g.tip)>now?"Pendiente":"Marcador por verificar","Sin resultado confirmado");
 const score=final?r:l,home=score.home,away=score.away;
 if(winner||leg.kind==="spread"){
  const diff=(leg.side==="away"?away-home:home-away)+(winner?0:target);
  if(final)return out(diff>0?"green":diff<0?"red":"amber",diff>0?"Cumplido":diff<0?"No cumplido":"Empate",winner?"Ganador directo":"Margen ajustado "+numberES(diff),true);
  return out(Math.abs(diff)<=5?"amber":diff>0?"green":"red",Math.abs(diff)<=5?"Parejo":diff>0?"A favor":"En contra",winner?"Ganador directo":"Margen ajustado "+numberES(diff));
 }
 const value=isTeam?(leg.side==="away"?away:home):away+home;
 if(!Number.isFinite(target))return out("neutral","Línea inválida","");
 if(final)return out(value===target?"amber":(over?value>target:value<target)?"green":"red",value===target?"Igual a la línea":(over?value>target:value<target)?"Cumplido":"No cumplido","Real: "+value+" · Línea: "+numberES(target),true);
 if(value>target)return out(over?"green":"red",over?"Línea superada":"Línea superada en contra","Actual: "+value+" · Línea: "+numberES(target));
 const elapsed=siLiveElapsed(l.detail),pace=elapsed!==null&&elapsed>=1&&elapsed<=48?value*48/elapsed:null;
 const gap=pace===null?null:(pace-target)*(over?1:-1);
 const detail="Actual: "+value+" · "+(over?"Faltan "+Math.max(0,Math.floor(target)+1-value):"Margen "+numberES(target-value))+(pace===null?"":" · Ritmo "+numberES(pace));
 return out(gap===null?"neutral":Math.abs(gap)<=5?"amber":gap>0?"green":"red",gap===null?"Sin reloj verificable":Math.abs(gap)<=5?"Ritmo cercano":gap>0?"Ritmo a favor":"Ritmo en contra",detail);
}
function siParlayCard(data,context,day,now,offline,standalone=false){
 const dates=[...new Set(data.games.map(g=>g.date).filter(Boolean))].sort();
 const datePicker=standalone?'<label class="si-parlay-date" for="si-parlay-date">Fecha de jornada (ET)<select id="si-parlay-date" '+(!dates.length?'disabled':'')+'>'+ (dates.length?dates.map(d=>'<option value="'+esc(d)+'" '+(d===day?"selected":"")+'>'+esc(d.split("-").reverse().join("/"))+'</option>').join(""):'<option>Sin jornadas disponibles</option>')+'</select></label>':"";
 return '<section class="si-rail-card si-parlay-card'+(standalone?' si-parlay-page':'')+'"><h3>◎ Mi Parlay <button type="button" data-parlay-collapse="1" aria-label="Mostrar u ocultar formulario" aria-expanded="'+(!siParlayCollapsed)+'">'+(siParlayCollapsed?"+":"−")+'</button></h3><div class="si-rail-content">'+datePicker+siParlayPanel(data,context,day,now,offline)+'</div></section>';
}
let siSuggest={day:null,n:0,size:0,skip:new Set(),notice:""};
function siTopLegs(data,context,day,now,offline,n,early,excluded=new Set()){
 const used=new Set(siParlay.map(l=>l.game)),rows=[];
 const age=now-Date.parse(data.origin?.published);
 if(!n||offline||data.demo||!(age>=0&&age<=48*3600000))return [];
 for(const raw of data.games){
  if(raw.date!==day||!raw.id||excluded.has(String(raw.id))||used.has(String(raw.id)))continue;
  const g=overlayContext(raw,context);
  if(!(now<Date.parse(g.tip))||g.contextConflict||g.result?.status==="final"||
     ["live","final","postponed","cancelled","canceled","suspended"].includes(g.context?.live?.status)||
     /live|final|postpon|cancel|suspend/i.test(g.status||""))continue;
  const d=siEditorial(g,now);
  const options=["winner","spread","total"].map(kind=>({kind,p:siCurrentPick(g,d,kind,now)}))
   .filter(x=>x.p).sort((a,b)=>b.p.score-a.p.score);
  if(!options.length&&early&&d.provisional&&d.entry?.status==="ready"&&!d.report?.latestAttempt){
   const r=siInitialReading(g,d,now),h=g.distribution?.home_win;
   const side=h>50?"home":"away",injury=g.context?.injuries?.report;
   const newer=injury&&!(Date.parse(injury)<=Date.parse(d.report?.injuryReports?.[String(g.id)]));
   if(!newer&&r?.side===side&&d.row.reading.side===side&&(!d.side||d.side===side)&&
      now-Date.parse(d.report.updated)<=86400000&&Number.isFinite(h)&&h>0&&h<100&&Math.abs(h-50)>=2)
    options.push({kind:"winner",p:{side,score:side==="home"?h:100-h},early:true});
  }
  if(!options.length)continue;
  const {kind,p,early:temp}=options[0],leg=siPickLeg(g,kind,p);
  used.add(leg.game);
  rows.push({leg,score:p.score,early:!!temp,tip:g.tip,match:short(g.away)+" · "+short(g.home),
   title:({winner:"Ganador",spread:"Hándicap",total:"Total"})[kind]+" · "+siPickLabel(g,kind,p)});
 }
 return rows.sort((a,b)=>b.score-a.score||a.tip.localeCompare(b.tip)||a.leg.game.localeCompare(b.leg.game)).slice(0,Math.min(n,6,Math.max(0,60-siParlay.length)));
}
function siDraftOptions(data,context,day,now,offline){
 const s=siSuggest;
 const all=siTopLegs(data,context,day,now,offline,s.n,true,s.skip);
 return {rows:all.slice(0,s.size),next:all[s.size]};
}
function siSuggestions(data,context,day,now,offline){
 if(siParlayCollapsed||siParlayFinalized)return "";
 const s=siSuggest,active=s.day===day,n=active?s.n:0;
 const buttons=[1,2,3,4,5,6].map(i=>'<button type="button" data-suggest-n="'+i+'" aria-pressed="'+(n===i)+'">'+i+'</button>').join("");
 const header='<div class="si-suggest"><b>✦ Parlay recomendado</b><small>Elige cuántos logros quieres</small><div class="si-amount">'+buttons+'</div>'+
 (active&&s.notice?'<small role="status">'+esc(s.notice)+'</small>':"");
 if(!n)return header+'</div>';
 const {rows,next}=siDraftOptions(data,context,day,now,offline),count=rows.length;
 const line=x=>'<span>'+esc(x.match)+'</span><b>'+esc(x.title)+'</b><span>'+(x.early?"Modelo provisional":"Validado")+' · '+esc(numberES(x.score))+' %</span>';
 const title=offline?"Actualiza los datos para ver sugerencias.":count?"Tu ficha · "+count+(count===1?" logro":" logros"):
  s.skip.size?"Quitaste todos los logros.":typeof siAiReports!=="undefined"&&siAiReports.get(day)?.status==="loading"?"Consultando el análisis de la jornada…":"Sin selecciones vigentes para partidos nuevos en esta fecha.";
 return header+'<b role="status">'+esc(title)+'</b>'+
 (count&&count<s.size?'<small>Solo hay '+count+' de '+s.size+' disponibles.</small>':"")+
 rows.map(x=>'<button type="button" data-suggest-game="'+esc(x.leg.game)+'" aria-label="Quitar '+esc(x.title)+'">'+line(x)+'</button>').join("")+
 (next?'<div class="si-replacement"><small>Reemplazo sugerido</small>'+line(next)+'<button type="button" data-suggest-replace="'+esc(JSON.stringify(next))+'">Incluir reemplazo</button></div>':
 s.skip.size?'<small>Sin otro partido disponible para reemplazarlo.</small>':"")+
 (count?'<button type="button" data-suggest-add="'+esc(JSON.stringify(rows))+'">Añadir '+count+' a Mi Parlay</button><small>Estimaciones individuales. Toca × para quitar un logro.</small>':"")+
 '<button type="button" data-suggest-close="1">Volver a la selección manual</button></div>';
}
function siSuggestClick(b,day){
 const s=siSuggest;
 if(siParlayFinalized||siParlayCollapsed)return;
 s.notice="";
 if(b.dataset.suggestN){
  s.day=day;s.size=s.n=Number(b.dataset.suggestN);s.skip.clear();
 }else if(b.dataset.suggestClose){
  s.n=0;s.skip.clear();
 }else{
  const {rows,next}=siDraftOptions(data,contextData,day,Date.now(),stale);
  const changed="Cambió la jornada. Revisa la ficha actualizada.";
  if(s.day!==day)s.notice=changed;
  else if(b.dataset.suggestGame){
   const id=b.dataset.suggestGame;
   if(rows.some(x=>x.leg.game===id)){s.skip.add(id);s.size=rows.length-1;}
   else s.notice=changed;
  }else if(b.dataset.suggestReplace){
   if(next&&JSON.stringify(next)===b.dataset.suggestReplace)s.size++;
   else s.notice=changed;
  }else if(b.dataset.suggestAdd){
   if(!rows.length||JSON.stringify(rows)!==b.dataset.suggestAdd)s.notice=changed;
   else{
    for(const x of rows)siParlay.push({...x.leg,suggestion:{score:x.score,early:x.early}});
    siParlaySave();s.n=0;s.skip.clear();
    s.notice=rows.length===1?"Añadiste un logro.":"Añadiste "+rows.length+" logros.";
   }
  }
 }
 draw();
 if(b.dataset.suggestGame)document.querySelector(".si-replacement, [data-suggest-add]")?.scrollIntoView({block:"nearest"});
 if(b.dataset.suggestAdd&&!s.n)document.querySelector("[data-parlay-finish]")?.scrollIntoView({block:"center"});
}
function siParlayPanel(data,context,day,now,offline){
 const games=data.games.filter(g=>g.date===day);
 const options='<option value="">Seleccionar partido</option>'+games.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.away+" – "+g.home)+'</option>').join("");
 const legs=siParlay.map((leg,i)=>({...siParlayLeg(leg,data,context,now,offline),i,suggestion:leg.suggestion}));
 const won=legs.filter(x=>x.settled&&x.status==="Cumplido").length,lost=legs.filter(x=>x.settled&&x.status==="No cumplido").length;
 const closed=legs.filter(x=>x.settled).length,playing=legs.filter(x=>x.live).length,n=legs.length;
 const groups=[["Cumplidas",won,"#07996d"],["Falladas",lost,"#da365c"],["Nulas",closed-won-lost,"#bb7711"],["En juego",playing,"#1263ff"],["Pendientes",n-closed-playing,"#cbd5e1"]];
 let cursor=0;
 const ring=groups.map(([,count,color])=>color+" "+cursor+"% "+(cursor+=100*count/(n||1))+"%").join(",");
 const dash=n?'<div class="si-parlay-dash" aria-live="polite"><div class="si-parlay-ring" style="background:conic-gradient('+ring+')"><span><b>'+closed+'/'+n+'</b><small>Resueltas</small></span></div><div class="si-parlay-legend">'+groups.map(([name,count,color])=>'<div><i style="background:'+color+'"></i><span>'+name+'</span><b>'+count+'</b></div>').join("")+'</div></div>':"";
 return '<div class="si-parlay">'+dash+siSuggestions(data,context,day,now,offline)+'<small>Ticket guardado en este dispositivo.</small><form id="si-parlay-form" '+(siParlayCollapsed||(siSuggest.n&&siSuggest.day===day)?"hidden":"")+'><label>Partido<select name="game" required>'+options+'</select></label><label>Selección<select name="kind"><optgroup label="Resultado"><option value="winner">Equipo ganador</option></optgroup><optgroup label="Puntos de un equipo"><option value="teamOver">Alta · equipo (más de)</option><option value="teamUnder">Baja · equipo (menos de)</option></optgroup><optgroup label="Puntos totales del partido"><option value="totalOver">Alta · ambos equipos (total)</option><option value="totalUnder">Baja · ambos equipos (total)</option></optgroup></select></label><label data-parlay-team>Equipo<select name="side" required><option value="">Primero selecciona el partido</option></select></label><label data-parlay-line hidden>Línea de puntos<input name="target" type="number" min="0" max="500" step="0.5" placeholder="Ej. 110,5" disabled></label><button class="si-rail-link" type="submit" '+(!games.length?"disabled":"")+'>＋ Añadir selección</button><small id="si-parlay-error" role="status"></small></form>'+(legs.length?'<button type="button" class="si-rail-link si-parlay-finish" data-parlay-finish="1">'+(siParlayFinalized?"Editar mi parlay":"Finalizar mi parlay") +'</button>':"")+'<div class="si-parlay-summary">'+legs.length+' selecciones · '+won+' cumplidas · '+lost+' no cumplidas</div>'+legs.map(x=>'<div class="si-parlay-leg"><div><b>'+(x.team?logo(x.team):'')+esc(x.title||"Partido no disponible")+'</b><button type="button" data-parlay-remove="'+x.i+'" aria-label="Eliminar selección">×</button></div>'+(x.score?'<b class="si-ticket-score">'+esc(x.score)+'</b>':"")+'<strong>'+esc(x.label||"Selección guardada")+'</strong>'+(Number.isFinite(x.suggestion?.score)?'<small>Al añadir · '+(x.suggestion.early?'Modelo provisional':'Validado')+' · '+esc(numberES(x.suggestion.score))+' %</small>':'')+'<span class="si-track-chip si-track-'+x.color+'">'+esc(x.status)+'</span><small>'+esc(x.detail)+'</small></div>').join("")+(legs.length?'<button type="button" class="si-rail-link" data-parlay-clear="1">Limpiar ticket</button>':'<small>Todavía no has añadido selecciones.</small>')+'<small>Ritmo orientativo, no probabilidad de acierto. Liquidación oficial depende de tu operador.</small></div>';
}

/* SI 56: preserve available numerical references even when the editorial verdict differs.
   Never change a probability just to make it point at the editorial favorite. */
function siSelectWinReference(base,market,side,aiSide,supported,marketFresh){
 const valid=n=>Number.isFinite(n)&&n>=0&&n<=100;
 base=valid(base)?base:null;market=valid(market)?market:null;
 const direction=n=>n===null||n===50?null:n>50?"home":"away";
 const balance=base!==null&&market!==null?Math.round((base+market)*5)/10:null;
 const mismatch=n=>!!side&&direction(n)!==side;
 // If a sourced AI verdict agrees with the market against the simple mean, show the
 // actual market percentage as its own reference, not as an AI-adjusted probability.
 if(balance!==null&&mismatch(balance)&&supported&&aiSide===side&&direction(market)===side){
  return {value:market,kind:"market",balance,conflict:false,disagreement:true,marketFresh:!!marketFresh};
 }
 if(balance!==null)return {value:balance,kind:"combined",balance,conflict:mismatch(balance),disagreement:direction(base)!==direction(market),marketFresh:!!marketFresh};
 if(market!==null)return {value:market,kind:"market",balance:null,conflict:mismatch(market),disagreement:false,marketFresh:!!marketFresh};
 if(base!==null)return {value:base,kind:"model",balance:null,conflict:mismatch(base),disagreement:false,marketFresh:false};
 return {value:null,kind:"none",balance:null,conflict:false,disagreement:false,marketFresh:false};
}
