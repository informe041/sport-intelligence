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
function playerProfilesPanel(g,now=Date.now()){
  const names={pts:"PTS",reb:"REB",ast:"AST",threes:"3P",pra:"PRA",minutes:"MIN"};
  const report=g.context?.injuries;
  const cutoff=Date.parse(g.tip)<=now?Date.parse(g.snapshot_at):now;
  const fresh=Number.isFinite(cutoff)&&Date.parse(report?.report)<=Date.parse(report?.observed)&&Date.parse(report?.observed)<=cutoff&&cutoff-Date.parse(report?.report)<=3*3600000;
  const statuses={Out:"Fuera",Doubtful:"Dudoso",Questionable:"En duda",Probable:"Probable",Available:"Disponible según reporte"};
  let html='<section class="panel"><h2>Perfiles individuales</h2><p>Promedios observados, condicionados a que el jugador participe. No son proyecciones validadas.</p>';
  for(const side of ["away","home"]){
    html+='<h3>'+esc(g[side])+'</h3>';
    const profiles=g[side+"_profiles"]||[];
    if(!profiles.length){html+='<p>El archivo de perfiles ampliados aún no está disponible para esta ficha.</p>';continue;}
    for(const p of profiles){
      const status=fresh?report.clubs?.[side]?.players?.find(r=>personKey(r.name)===personKey(p.name)):null;
      const vals=Object.entries(names).filter(([k])=>Number.isFinite(p.values?.[k]?.mean));
      html+='<details class="profile"><summary>'+esc(p.name)+' · '+(p.role==="starter"?"Titular en último registro":"Suplente en último registro")+'</summary><small>'+esc(status?statuses[status.status]||"Estado no confirmado":"Disponibilidad no confirmada")+' · Plantilla '+esc(p.last_roster)+' · '+p.n+' apariciones recientes.</small><div class="profile-grid">'+vals.map(([k,label])=>'<div><small>'+label+'</small><strong>'+numberES(p.values[k].mean)+'</strong><small>n='+p.values[k].n+' · '+numberES(p.values[k].low)+'–'+numberES(p.values[k].high)+'</small></div>').join("")+'</div>';
      if(!vals.length)html+='<p>Muestra insuficiente (mínimo cinco apariciones).</p>';
      const a=p.split?.played,b=p.split?.dnp;
      if(a?.n>=5&&b?.n>=5)html+='<p>Diferencial medio del equipo: con participación '+numberES(a.margin)+' (n='+a.n+'); DNP registrado '+numberES(b.margin)+' (n='+b.n+'). Comparación descriptiva, no causal.</p>';
      else html+='<small>Con/sin jugador: muestra insuficiente para comparar.</small>';
      html+='</details>';
    }
  }
  return html+'<small>Los intervalos indican mínimos y máximos observados, no predicciones. No se infiere un quinteto confirmado ni se ajusta el modelo por bajas.</small></section>';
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
