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
    return values.length?'<b>'+numberES(values.reduce((a,b)=>a+b,0)/values.length)+'</b><small>n='+values.length+'</small>':"<small>Sin datos</small>";
  };
  return '<section class="panel"><h2>Mitades y cuartos</h2><small>Promedios de puntos anotados en hasta 10 partidos anteriores con períodos completos. No son proyecciones.</small><div class="expected-columns"><span>'+logo(g.away)+' '+esc(code(g.away))+'</span><span></span><span>'+logo(g.home)+' '+esc(code(g.home))+'</span></div>'+[["1.er cuarto",[0]],["2.º cuarto",[1]],["Primera mitad",[0,1]],["3.er cuarto",[2]],["4.º cuarto",[3]],["Segunda mitad",[2,3]]].map(([label,indices])=>'<div class="expected-row recent-row"><div>'+cell(sets[0],g.away,indices)+'</div><small>'+label+'</small><div>'+cell(sets[1],g.home,indices)+'</div></div>').join("")+'<small>Prórrogas excluidas. Una muestra escasa no permite estimar probabilidades confiables.</small></section>';
}

/* Compact match workspace, inspired by the reference video, using original SI data. */
function compactSlate(data,context,day,now,offline,filter="all",query=""){
 const dates=[...new Set(data.games.map(g=>g.date))].sort(),at=dates.indexOf(day);
 const label=day?new Date(day+"T12:00:00Z").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}):"Sin jornada";
 const rows=data.games.map((base,index)=>({g:overlayContext(base,context),index})).filter(x=>x.g.date===day).map(x=>{
  const {g}=x,p=slateProjection(g,now,offline),r=g.result,l=g.context?.live;
  const final=!g.contextConflict&&r?.status==="final",live=!g.contextConflict&&!final&&l?.status==="live"&&now-Date.parse(l.source_updated)<=900000;
  const state=final?"final":live?"live":p.archived?"pending":"next";
  return {...x,p,state,score:final?[r.away,r.home]:live?[l.away,l.home]:p.valid?[Math.round(g.away_points),Math.round(g.home_points)]:["—","—"]};
 });
 const term=query.toLowerCase().trim(),visible=rows.filter(({g,state})=>(filter==="all"||state===filter)&&(!term||(g.away+" "+g.home+" "+code(g.away)+" "+code(g.home)).toLowerCase().includes(term)));
 const arrow=(text,date,aria)=>'<button class="si-arrow" '+(date?'data-slate-day="'+esc(date)+'"':'disabled')+' aria-label="'+aria+'">'+text+'</button>';
 return '<section class="si-slate"><div class="si-segment"><b>Jornada NBA</b><small>Acceso libre</small></div><div class="si-date">'+arrow("‹",dates[at-1],"Anterior")+'<b>'+esc(label)+'</b>'+arrow("›",dates[at+1],"Siguiente")+'</div><input class="si-search" id="slate-query" type="search" placeholder="Buscar equipo…" value="'+esc(query)+'"><div class="si-filters">'+[["all","Todos"],["live","En vivo"],["next","Próximos"],["final","Finalizados"],["pending","Pendientes"]].map(([k,v])=>'<button data-slate-filter="'+k+'" class="'+(filter===k?"active":"")+'">'+v+'</button>').join("")+'</div><div class="si-league"><span>NBA · Temporada regular</span><small>'+rows.length+' partidos</small></div><div class="si-list">'+visible.map(({g,index,p,state,score})=>{
 const time=new Date(g.tip).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit",timeZone:"America/New_York"});
 const team=(s,i)=>'<span class="si-teamline">'+logo(g[s])+'<b>'+esc(g[s])+'</b>'+(s==="home"?'<small>LOCAL</small>':"")+'<strong>'+esc(score[i])+'</strong></span>';
 return '<button class="si-game-row" data-open-match="'+index+'"><span class="si-game-time"><b>'+esc(time)+'</b><small>'+({final:"FINAL",live:"VIVO",next:"ET",pending:"PEND."})[state]+'</small></span><span class="si-game-teams">'+team("away",0)+team("home",1)+'</span><span class="si-game-info">'+(state==="next"&&p.probability!=null?'<b>'+numberES(p.probability)+'%</b><small>'+esc(code(p.favorite))+' · SI</small>':state==="final"?'<small>Real</small>':state==="live"?'<small>Provisional</small>':'<small>Ver ficha</small>')+'<span aria-hidden="true">›</span></span></button>';
 }).join("")+(visible.length?"":'<p class="si-empty">No hay partidos en este filtro.</p>')+'</div><small class="si-footnote">Marcadores previstos en los próximos partidos; resultados verificados en los finalizados. Todos los encuentros están disponibles.</small></section>';
}
function siMatchHeader(g,now){
 const colors={BOS:"#087c43",WAS:"#0d3666",LAL:"#69439b",GSW:"#174f96",CHI:"#a7203b",HOU:"#a51d39",NYK:"#2256a0",PHX:"#69439b",MIA:"#941f3f",MIL:"#176344",SAS:"#343c4a",OKC:"#155c9c",BKN:"#323743",CLE:"#752940",DEN:"#243b6a",DAL:"#15538a",MIN:"#20496e",ATL:"#a8223c",TOR:"#9b233a",NOP:"#243c66",LAC:"#a32339",SAC:"#633c99",MEM:"#395b8b",DET:"#194c92",ORL:"#1469a4",IND:"#785900",POR:"#a4243e",UTA:"#554199",CHA:"#186d83",PHI:"#175d9b"};
 const side=s=>'<div class="si-club" style="--club:'+ (colors[code(g[s])]||"#253c66")+'">'+(s==="home"?'<small class="si-home-tag">LOCAL</small>':"")+logo(g[s])+'<b>'+esc(g[s])+'</b><small>'+esc(g[s+"_record"]||"")+'</small></div>';
 return '<section class="si-match-header"><div class="si-match-time">'+esc(new Date(g.tip).toLocaleString("es-ES",{timeZone:"America/New_York",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}))+' ET</div><div class="si-clubs">'+side("away")+'<div class="si-vs"><i class="art nba"></i><small>VS</small></div>'+side("home")+'</div></section>';
}
function siProjection(g,now,offline,view){
 const p=slateProjection(g,now,offline),d=g.distribution||{};
 const segment='<div class="si-filters si-mode"><button data-si-view="summary" class="'+(view==="summary"?"active":"")+'">Resumen</button><button data-si-view="analytic" class="'+(view==="analytic"?"active":"")+'">Analítico</button></div>';
 if(!p.valid)return segment+'<section class="si-section"><p>Proyección no disponible. Consulta los datos históricos de este partido.</p></section>';
 const fmt=n=>Number.isFinite(n)?numberES(n):"—",pct=n=>Number.isFinite(n)?numberES(n)+"%":"—";
 const bar=(a,b)=>'<div class="si-bar" role="img" aria-label="'+esc(pct(a)+" / "+pct(b))+'"><span style="width:'+clamp(a)+'%"></span><i style="width:'+clamp(b)+'%"></i></div>';
 const row=(label,val,extra="")=>'<div class="si-proj-row"><span><small>'+label+'</small><b>'+val+'</b></span><strong>'+extra+'</strong></div>';
 if(view==="analytic"){
 const lines=(hist,center,title)=>{if(!Array.isArray(hist)||!hist.length||!Number.isFinite(center))return "";
 return '<details class="si-group" open><summary>'+title+' · esperado '+fmt(center)+'</summary>'+[-6,-4,-2,0,2,4,6].map(delta=>{const line=Math.floor(center)+0.5+delta,[a,,b]=scenarioRates(hist,line);return '<div class="si-analysis-row"><b>'+fmt(line)+'</b><div>'+bar(a*100,b*100)+'<small>Superior '+pct(a*100)+' · Inferior '+pct(b*100)+'</small></div></div>';}).join("")+'</details>';};
 return segment+'<div class="si-section">'+row("Victoria visitante / local",esc(code(g.away))+' / '+esc(code(g.home)),pct(d.away_win)+' / '+pct(d.home_win))+bar(d.away_win,d.home_win)+'</div>'+lines(g.hist?.total,g.total,"Total de puntos")+lines(g.hist?.margin,g.margin,"Margen local (local − visitante)")+'<small class="si-footnote">Distribución de simulaciones SI, no cuotas ni probabilidades calibradas. Las referencias son umbrales estadísticos.</small>';
 }
 return segment+'<section class="si-section">'+row("Marcador proyectado",fmt(g.away_points)+' – '+fmt(g.home_points))+row("Victoria proyectada",esc(p.favorite||"Sin favorito"),pct(p.probability))+bar(d.away_win,d.home_win)+row("Total esperado",fmt(g.total))+row("Diferencia prevista",p.favorite?esc(code(p.favorite))+' por '+fmt(Math.abs(g.margin)):"—")+row("Rango central de puntos (80%)",Array.isArray(d.total_range80)?d.total_range80.map(fmt).join(" – "):"—")+row("Rango central de margen local (80%)",Array.isArray(d.margin_range80)?d.margin_range80.map(fmt).join(" a "):"—")+'</section><small class="si-footnote">Proyección '+(d.calibrated===true?"calibrada":"experimental sin calibrar")+'. Las cifras no garantizan resultados.</small>';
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
 const metric=(p,k)=>Number.isFinite(p.values?.[k]?.mean)?p.values[k].mean:centerMetric(p,k,"10",true);
 return keys.map(([k,label],idx)=>'<details class="si-group" '+(idx===0?"open":"")+'><summary>'+label+'</summary><div class="si-player-columns">'+["away","home"].map(s=>'<div><h4>'+esc(code(g[s]))+'</h4>'+((g[s+"_profiles"]||[]).map(p=>({p,v:metric(p,k)})).filter(x=>Number.isFinite(x.v)).sort((a,b)=>b.v-a.v).map(({p,v})=>'<div class="si-player-row">'+centerPortrait({id:p.nba_id})+'<span><b>'+esc(p.name)+'</b><small>'+p.n+' PJ</small></span><strong>'+numberES(v)+'</strong></div>').join("")||'<small>Sin datos</small>')+'</div>').join("")+'</div><small class="si-footnote">Promedio reciente de apariciones registradas, no probabilidad futura.</small></details>').join("");
}
function siLeaders(g){
 return '<section class="si-section"><h3>Líderes recientes</h3><small>Ordenados por promedio observado; no probabilidad de liderar el próximo juego.</small>'+["pts","reb","ast","threes","pra"].map(k=>'<details class="si-group" '+(k==="pts"?"open":"")+'><summary>'+esc(centerLabels[k])+'</summary>'+["away","home"].flatMap(s=>(g[s+"_profiles"]||[]).map(p=>({p,s,v:p.values?.[k]?.mean}))).filter(x=>Number.isFinite(x.v)).sort((a,b)=>b.v-a.v).slice(0,6).map(({p,s,v})=>'<div class="si-player-row">'+centerPortrait({id:p.nba_id})+'<span><b>'+esc(p.name)+'</b><small>'+esc(code(g[s]))+'</small></span><strong>'+numberES(v)+'</strong></div>').join("")+'</details>').join("")+'</section>';
}
