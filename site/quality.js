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
  const main=["pts","reb","ast","threes","pra","minutes"];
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
function playerProfilesPanel(g,now=Date.now()){
  let html='<section class="panel player-hub"><h2>Perfiles individuales</h2><small>Promedios recientes, condicionados a jugar.</small>';
  for(const side of ["away","home"]){
    const profiles=g[side+"_profiles"]||[];
    html+='<details class="compact-section team-profiles" data-keep="'+esc((g.id||"game")+"-"+side+"-team")+'"><summary><b>'+esc(g[side])+'</b><small>'+profiles.length+' perfiles</small></summary><div class="compact-body">'+(profiles.length?profiles.map(p=>playerProfileCard(p,g,side,now)).join(""):'<p>Sin perfiles disponibles.</p>')+'</div></details>';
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
      rows.push({id:[id,"injury",ch.name,ch.before,ch.after,ch.observed].join("|"),type:"injury",title,message:ch.name+": "+ch.before+" → "+ch.after,stamp});
    }
    const r=overlayContext(g,context).result,stamp=Date.parse(r?.verified_at);
    if(r?.status==="final"&&Number.isFinite(stamp)&&stamp>tip&&stamp<=now)rows.push({id:id+"|final|"+r.away+"|"+r.home,type:"final",title,message:"Resultado verificado: "+r.away+" – "+r.home,stamp});
  }
  return [...new Map(rows.map(x=>[x.id,x])).values()].sort((a,b)=>b.stamp-a.stamp).slice(0,200);
}
function alertPanel(rows,read,filter){
  const filtered=rows.filter(x=>filter==="all"||x.type===filter);
  return '<section class="panel"><h2>Centro de alertas deportivas</h2><p>'+rows.filter(x=>!read.includes(x.id)).length+' sin leer · Cambios registrados de disponibilidad y finales.</p><label for="alert-filter">Tipo de alerta</label><select id="alert-filter">'+[["all","Todas"],["injury","Disponibilidad"],["final","Resultados"]].map(([k,v])=>'<option value="'+k+'" '+(filter===k?"selected":"")+'>'+v+'</option>').join("")+'</select><button class="alert-read" data-read-all="1">Marcar todas como leídas</button>'+filtered.map(x=>'<div class="alert-item"><h3>'+esc(x.title)+'</h3><p>'+esc(x.message)+'</p><small>'+esc(new Date(x.stamp).toLocaleString("es-ES",{timeZone:"America/New_York"}))+' ET</small>'+(read.includes(x.id)?'<small> · Leída</small>':'<button class="alert-read" data-read-alert="'+esc(x.id)+'">Marcar leída</button>')+'</div>').join("")+(filtered.length?"":"<p>No hay alertas de este tipo registradas.</p>")+'<small>Se actualiza con los datos de la plataforma. Sin notificaciones push; lectura guardada únicamente en este navegador.</small></section>';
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
    const live=!g.contextConflict&&!final&&g.context?.live?.status==="live"&&now-Date.parse(g.context.live.source_updated)<=15*60000;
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
