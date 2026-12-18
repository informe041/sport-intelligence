// All names, sides, lines and numeric claims come from the same structured packet.
const num=x=>Number.isFinite(x)?String(Math.round(x*100)/100).replace('.',','):null;
const stat=(x,label)=>Number.isFinite(x)?`${num(x)} ${label}`:null;
const favorite=(p,g)=>!Number.isFinite(p)?'no disponible':p===50?'equilibrio (50 %)':`${p>50?g.home:g.away} (${num(p>50?p:100-p)} %)`;
const signed=x=>`${x>0?'+':''}${num(x)}`;
export function canonicalNarrative(g,fusion,provisional,row){
 const w=fusion.winner;
 const lines=[`Modelo matemático: ${favorite(w.model,g)}. Mercado${g.market?.h2h?.fresh?' reciente':' sin vigencia confirmada'}: ${favorite(w.market,g)}.`,Number.isFinite(g.margin)&&Number.isFinite(g.total)?`La proyección original es ${num(g.total)} puntos en total y margen local ${signed(g.margin)} (${g.home}).`:null];
 for(const side of ['away','home']){
  const t=g.teams?.[side]||{},f=t.form||{},a=t.tactical||{};
  const metrics=[Number.isFinite(f.pf)&&Number.isFinite(f.pa)?`${num(f.pf)} puntos anotados y ${num(f.pa)} permitidos` : null,stat(f.rest,'días de descanso'),stat(a.three_pct,'% en triples'),stat(a.turnovers,'pérdidas')].filter(Boolean);
  const club=g.injuries?.clubs?.[side];
  const missing=(club?.players||[]).filter(p=>/out|doubtful|questionable/i.test(String(p.status))).slice(0,5).map(p=>`${p.name} (${p.status})`);
  const availability=g.injuries?.fresh&&['listed','nothing_reported'].includes(club?.status)?(missing.length?` Reporte oficial: ${missing.join(', ')}.`:' Reporte oficial disponible; no se afirma quinteto confirmado.'):' Disponibilidad sin confirmar.';
  lines.push(`${g[side]} (${side==='home'?'local':'visitante'}): ${metrics.length?metrics.join('; '):'métricas incompletas'}.${availability}`);
 }
 const reasons={};
 for(const [kind,label] of [['winner',g.home+' ganador'],['total','alta'],['spread',g.home+(Number.isFinite(fusion.spread.line)?' '+signed(fusion.spread.line):'')]]){
  const x=fusion[kind],p=provisional[kind];
  const ref=Number.isFinite(x.model)&&Number.isFinite(x.market)?`Referencia para ${label}: modelo ${num(x.model)} %, mercado ${num(x.market)} %${Number.isFinite(x.baseline)?`, promedio ${num(x.baseline)} %`:''}.`:'Referencias comparables insuficientes.';
  const adjustment=x.validated?` Ajuste experimental de evidencia: ${signed(x.adjustment)} puntos porcentuales.`:' Sin ajuste externo validado.';
  const verdict=p?` Tendencia: ${kind==='winner'?g[p.side]:kind==='total'?`${p.side==='over'?'alta':'baja'} de ${num(p.line)}`:`${g[p.side]} ${signed(p.line)}`} (${num(p.score)} %; no calibrado).`:' Sin selección.';
  reasons[kind]=ref+adjustment+verdict;
 }
 // Source-grounded research remains separately recorded; no free-form AI numeric assertions are shown as facts.
 lines.push(row.coverage==='supported'?'Se consultaron fuentes externas; el ajuste sigue siendo experimental.':'Cobertura externa limitada: la conclusión no confirma evidencia adicional.');
 return {summary:lines.filter(Boolean).join(' '),reasons};
}
