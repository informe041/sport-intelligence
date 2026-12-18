/* Bounded, timestamp-checked evidence shared by both AI providers. */
export function buildEvidence(data,context,news,memory,date,now,limit=26000){
 const past=t=>Number.isFinite(Date.parse(t))&&Date.parse(t)<=now;
 const fresh=(t,h)=>past(t)&&now-Date.parse(t)<=h*3600000;
 const select=(x,keys)=>Object.fromEntries(keys.filter(k=>x?.[k]!=null).map(k=>[k,x[k]]));
 const validInjury=x=>x&&past(x.report)&&past(x.observed)&&typeof x.url==="string";
 const games=data.games.filter(g=>g.date===date&&Date.parse(g.tip)>now&&Number.isFinite(g.margin)).slice(0,16);
 const header={schema:3,date,asOf:new Date(now).toISOString(),source:{updated:data.updated,published:data.origin?.published,version:data.origin?.version,url:data.origin?.metadata},contextUpdated:context?.updated,contextHealth:context?.sources,newsUpdated:news?.updated,newsStatus:news?.status,memoryUpdated:memory?.updated,notes:"Rotaciones y perfiles observados, no quintetos confirmados. Estudios DNP son asociaciones, no efectos causales. Noticias y pronósticos de terceros son referencias, no hechos. tactical contiene cruces de planillas previas: pintura, triples, rebotes y pérdidas; n indica cobertura y window la muestra esperada. null significa no disponible. Mercado archivado puede estar vencido. H2H vacío significa datos no disponibles."};
 // Research topics only. Do not send a creator's pick, text or claimed hit rate.
 const topics=new Set(["paint","rebounds","venue","recent_form","rest","turnovers","three_pointers","recent_defense","recent_offense","three_point_defense","pace","loss_margin"]);
 const checks=[];
 for(const g of games){
  const factors=new Set();
  for(const o of data.external_references?.observations||[]){
   if(o.status!=="pending"||o.date!==date||o.home!==g.home||o.away!==g.away||!past(o.observed_at)||!Array.isArray(o.claims))continue;
   for(const k of o.claims)if(topics.has(k))factors.add(k);
  }
  if(factors.size)checks.push({id:g.id,factors:[...factors]});
 }
 function serialize(packet){
  const base=JSON.stringify(packet);
  if(!checks.length||base.length>limit)return base;
  const enriched=JSON.stringify({...packet,verifyIndependently:checks,checkPolicy:"Contrasta estos factores por partido con datos previos y fuentes independientes. Explica qué favorece y qué debilita cada opción. No uses la referencia como evidencia ni dupliques ajustes."});
  return enriched.length<=limit?enriched:base;
 }
 function row(g,tier){
  const entry=context?.games?.[g.id];
  const exact=entry&&entry.home===g.home&&entry.away===g.away&&Date.parse(entry.tip)===Date.parse(g.tip);
  const injury=exact&&validInjury(entry.injuries)?entry.injuries:null;
  const history=exact?(entry.injury_history||[]).filter(validInjury).sort((a,b)=>Date.parse(a.report)-Date.parse(b.report)):[];
  const changes=[]; let last=new Map();
  for(const snap of history){const next=new Map();for(const side of ["away","home"]){for(const p of snap.clubs?.[side]?.players||[]){const k=side+":"+p.name;next.set(k,p.status);if(last.has(k)&&last.get(k)!==p.status)changes.push({side,name:p.name,from:last.get(k),to:p.status,report:snap.report,url:snap.url});}}last=next;}
  const market={};
  for(const kind of ["h2h","spreads","totals"]){const q=g.market?.[kind];if(!q||!past(q.published)||!past(q.observed))continue;
   market[kind]={...select(q,["book","point","fair","books","prices","published","observed","simulation"]),fresh:fresh(q.published,2)&&fresh(q.observed,2),movement:q.movement&&past(q.movement.last?.published)?select(q.movement,["n","first","last","line_span","same_line_n","price_span"]):null};
   if(tier>=1)market[kind].comparables=(q.comparables||[]).filter(c=>past(c.published)&&past(c.observed)).slice(0,tier===2?9:3).map(c=>select(c,["book","point","prices","published"]));
  }
  market.modelMarketGap=Number.isFinite(g.distribution?.home_win)&&Number.isFinite(market.h2h?.fair)?Math.round((g.distribution.home_win-market.h2h.fair)*100)/100:null;
  const references=(news?.items||[]).filter(n=>n.context_reference===true&&fresh(n.seen,48)&&past(n.observed)&&n.matches?.some(m=>String(m.id)===String(g.id))).slice(0,tier===2?5:2).map(n=>({url:n.url,seen:n.seen,observed:n.observed,provider:n.provider,matches:n.matches.filter(m=>String(m.id)===String(g.id))}));
  const finals=Object.values(memory?.games||{}).filter(m=>!m.conflict&&m.result?.status==="final"&&past(m.tip)&&past(m.result.verified_at)&&Date.parse(m.tip)<Date.parse(g.tip)).sort((a,b)=>Date.parse(b.tip)-Date.parse(a.tip));
  const teams={};
  for(const side of ["away","home"]){
   const name=g[side],detail=(g.details||[]).find(d=>d.team===name);
   const profiles=(g[side+"_profiles"]||[]).slice().sort((a,b)=>(b.values?.minutes?.mean??0)-(a.values?.minutes?.mean??0)).slice(0,tier===2?8:tier===1?4:2).map(p=>({name:p.name,role:p.role,lastRoster:p.last_roster,n:p.n,values:Object.fromEntries(["minutes","pts","reb","ast","threes","tov"].filter(k=>p.values?.[k]).map(k=>[k,select(p.values[k],["mean","n"])])),split:p.split,study:p.study?.n>=5?select(p.study,["n","mean","low","high"]):null,...(tier===2?{lastGames:(p.series||[]).filter(s=>s.date<g.date).slice(-2).map(s=>select(s,["date","pts","reb","ast","minutes"]))}:{})}));
   const recentFinals=finals.filter(m=>m.home===name||m.away===name).slice(0,tier===2?3:tier===1?2:1).map(m=>{const own=m.home===name?"home":"away";const b=m.box&&past(m.box.observed)?m.box:null;return {date:m.date,opponent:m[own==="home"?"away":"home"],venue:own,points:m.result[own],against:m.result[own==="home"?"away":"home"],verifiedAt:m.result.verified_at,url:m.result.url,box:b?{source:b.source,url:b.url,observed:b.observed,team:select(b.teams?.[own],["fgm","fga","threes","tpa","fta","orb","tov"])}:null};});
   teams[side]={tactical:g[side+"_tactical"]||null,form:g[side+"_form"],record:g[side+"_record"],advanced:g[side+"_advanced_stale"]?null:g[side+"_advanced"],advancedStale:!!g[side+"_advanced_stale"],load:g.load?.[side],windows:detail?.windows,venue:detail?.venue,opposition:detail?.opposition,trend:detail?.trend,profiles,recentFinals,...(tier>=1?{lastRotation:{date:g[side+"_rotation"]?.date,players:(g[side+"_rotation"]?.players||[]).slice(0,tier===2?12:5)}}:{})};
  }
  return {id:g.id,away:g.away,home:g.home,tip:g.tip,margin:g.margin,total:g.total,distribution:g.distribution,other_margins:g.other_margins,challengers:g.challengers,teams,market,injuries:injury?{report:injury.report,observed:injury.observed,url:injury.url,fresh:fresh(injury.report,3),clubs:injury.clubs,key_players:injury.key_players,changes:changes.slice(-(tier===2?8:3))}:null,headToHead:(g.head_to_head||[]).filter(h=>!h.date||h.date<g.date).slice(0,tier===2?5:2),news:references,coverage:{officialReport:!!injury,bothClubs:!!injury&&["away","home"].every(s=>injury.clubs?.[s]?.status==="listed"),marketFresh:!!market.h2h?.fresh,headToHead:!!g.head_to_head?.length,newsReferences:references.length}};
 }
 for(const tier of [2,1,0]){const rows=games.map(g=>row(g,tier));const evidence=serialize({...header,detailTier:tier,games:rows});if(evidence.length<=limit)return {games:rows,evidence,tier};}
 // Large NBA slates must not abort entirely. Compact only the input to the AI;
 // deterministic fusion and the published figures still use the full timestamp-checked rows.
 const rows=games.map(g=>row(g,0));
 const compact=rows.map(g=>({id:g.id,away:g.away,home:g.home,tip:g.tip,margin:g.margin,total:g.total,
  distribution:select(g.distribution,["home_win","away_win"]),
  teams:Object.fromEntries(["home","away"].map(side=>{const t=g.teams[side];return [side,{form:select(t.form,["n","wins","pf","pa","rest","back_to_back"]),tactical:select(t.tactical,["n","three_pct","turnovers","paint_for","paint_against"])}]})),
  market:Object.fromEntries(["h2h","spreads","totals"].filter(k=>g.market[k]).map(k=>[k,select(g.market[k],["point","fair","fresh","books","simulation"])])),
  injuries:g.injuries?{fresh:g.injuries.fresh,report:g.injuries.report,clubs:Object.fromEntries(["home","away"].map(side=>[side,{status:g.injuries.clubs?.[side]?.status}])),key_players:(g.injuries.key_players||[]).slice(0,3).map(x=>select(x,["name","side","status","minutes"]))}:null,
  news:g.news.slice(0,1).map(n=>({url:n.url,seen:n.seen})),coverage:g.coverage}));
 const evidence=serialize({...header,detailTier:-1,games:compact});
 if(evidence.length<=limit)return {games:rows,evidence,tier:-1};
 throw Error("input_too_large");
}
