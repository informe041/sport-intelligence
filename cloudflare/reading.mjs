// Rows share historical inputs. Never treat five correlated estimates as five independent sources.
const keys=["A","B","C","D","E"];
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>0);
const rounded=x=>Math.round(x*100)/100;
const median=xs=>{
 const s=[...xs].sort((a,b)=>a-b),n=s.length;
 return n?rounded((s[Math.floor(n/2)]+s[Math.floor((n-1)/2)])/2):null;
};
export function modelContext(g){
 const scores={};
 for(const k of keys){
  const p=g.lab_v1?.[k]??(k==="D"?[g.home_points,g.away_points]:null);
  if(valid(p))scores[k]=p.map(rounded);
 }
 const pairs=Object.values(scores);
 const margins=pairs.map(([h,a])=>rounded(h-a)),totals=pairs.map(([h,a])=>rounded(h+a));
 return {scores,count:pairs.length,homeLeads:margins.filter(v=>v>0).length,awayLeads:margins.filter(v=>v<0).length,
  margin:median(margins),total:median(totals),totalRange:totals.length?[Math.min(...totals),Math.max(...totals)]:null};
}
export function enrich(packet,data){
 const lab=data.audit?.model_lab;
 const history={};
 for(const k of ["held","season","live"]){
  const s=lab?.[k];
  if(!s?.n)continue;
  history[k]={n:s.n,models:Object.fromEntries(keys.filter(id=>s.models?.[id]).map(id=>{
   const r=s.models[id];
   return [id,[r.wins,r.decisions,r.margin,r.total,r.team]];
  }))};
 }
 packet.models={order:"scores=[local,visitante]. margin=mediana local menos visitante. total=mediana. totalRange=mínimo y máximo, no intervalo de confianza.",
  methods:"A ritmo del video (puede duplicar el ritmo), B eficiencia por posesión, C promedio simple, D SI base, E mezcla B/C/D y regresión táctica. Comparten datos. Sin votos independientes.",
  historyOrder:"aciertos,decisiones,MAE margen,MAE total,MAE equipo. held 2025-26, season 2026-27, live cortes prepartido evaluados",history};
 const index=new Map(data.games.map(g=>[String(g.id),g]));
 for(const g of packet.games)g.comparison=modelContext(index.get(String(g.id))||g);
 return packet;
}
export function firstReading(g,comparison,row){
 const pick=row.lean;
 const split=comparison.homeLeads>0&&comparison.awayLeads>0;
 const side=["home","away"].includes(pick)?pick:null;
 const opposed=side&&comparison.count>0&&!comparison[side+"Leads"];
 const text=row.summary.replace(/\s+/g," ").trim();
 // The structured side is the only directional statement. Numbers come from the packet.
 const explanation=text.length<=350&&!/\d|https?:|apuest|garantiz|segur[oa]|favorit|ganar[áa]|hándicap|\b(over|under|alta|baja)\b/i.test(text)?text:null;
 return {home:g.home,away:g.away,tip:g.tip,comparison,side:opposed?null:side,split,explanation};
}
export function changes(old,report){
 const events=[...(old?.analysisAlerts||[])];
 for(const r of report.consolidated||[]){
  const prev=old?.consolidated?.find(x=>String(x.id)===String(r.id));
  const a=r.reading,b=prev?.reading;
  if(!a||!b||a.tip!==b.tip||a.home!==b.home||a.away!==b.away||Date.parse(report.updated)>=Date.parse(a.tip))continue;
  const items=[];
  const label=side=>a[side]||"equilibrado";
  const side=x=>x.selections?.winner?.side||x.provisionalSelections?.winner?.side||x.reading.side;
  if(side(r)!==side(prev))items.push("Tendencia de victoria de "+label(side(prev))+" a "+label(side(r)));
  for(const [kind,name] of [["winner","ganador"],["total","total"],["spread","hándicap"]]){
   const p=prev.selections?.[kind],q=r.selections?.[kind];
   if(p?.side!==q?.side||p?.line!==q?.line)items.push(name+(q?" actualizado":" en revisión"));
  }
  if(items.length)events.push({id:r.id+"|analysis|"+report.updated,game:r.id,type:"analysis",title:a.away+" – "+a.home,message:items.join(" · "),stamp:Date.parse(report.updated)});
 }
 return events.slice(-100);
}
