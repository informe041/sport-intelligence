// Experimental evidence fusion. No learned coefficients or calibrated probabilities are claimed.
const valid=x=>Number.isFinite(x)&&x>=0&&x<=100;
const round=x=>Math.round(x*100)/100;
const clamp=x=>Math.max(0,Math.min(100,x));
const domains=urls=>new Set(urls.map(u=>{try{const h=new URL(u).hostname.toLowerCase().split(".");return h.slice(-(h.length>2&&h.at(-1).length===2&&["co","com","org","net"].includes(h.at(-2))?3:2)).join(".");}catch{return "";}}).filter(Boolean)).size;
const kinds={winner:{market:"h2h",positive:"home",negative:"away"},total:{market:"totals",positive:"over",negative:"under"},spread:{market:"spreads",positive:"home",negative:"away"}};
export function fuseEvidence(row,g,{allowProvisional=false}={}){
 const complete=g.injuries?.fresh&&["home","away"].every(s=>["listed","nothing_reported"].includes(g.injuries.clubs?.[s]?.status));
 const results={};
 for(const [kind,k] of Object.entries(kinds)){
  const q=g.market?.[k.market],sim=q?.simulation;
  const model=kind==="winner"?g.distribution?.home_win:Array.isArray(sim)&&sim.length===3&&sim.every(valid)&&sim[0]+sim[2]>0?100*sim[0]/(sim[0]+sim[2]):null;
  const market=q?.fair,signal=row.assessments?.[kind];
  const baseline=valid(model)&&valid(market)?(model+market)/2:null;
  const sourceOK=signal&&typeof signal.reason==="string"&&signal.reason.trim().length>=20&&Number.isInteger(signal.grade)&&Math.abs(signal.grade)<=2&&Array.isArray(signal.sources)&&signal.sources.length>0&&signal.sources.every(u=>row.sources.includes(u))&&(Math.abs(signal.grade)<2||domains(signal.sources)>=2);
  const eligible=row.coverage==="supported"&&row.sourceDomains>=2&&complete&&q?.fresh&&(q.books||0)>=3&&baseline!==null&&sourceOK&&(kind==="winner"||Number.isFinite(q.point));
  // Initial policy: 4 percentage points per ordinal evidence grade, capped at 8.
  // AI must assess marginal evidence not already reflected in both references.
  const usable=allowProvisional&&q?.fresh&&(q.books||0)>=3&&baseline!==null&&(kind==="winner"||Number.isFinite(q?.point));
  // A missing web citation never authorizes a numerical adjustment.
  const delta=eligible?4*signal.grade:usable?0:null;
  const score=delta!==null?round(clamp(baseline+delta)):null;
  const side=score===null||Math.abs(score-50)<2?null:score>50?k.positive:k.negative;
  const reason=(typeof signal?.reason==="string"&&signal.reason.trim().length>=20?signal.reason:"Sin evaluación adicional verificable.")+(usable&&!eligible?" Estimación provisional con el modelo y la última referencia de mercado; sin ajuste adicional validado.":"");
  results[kind]={model:valid(model)?round(model):null,market:valid(market)?market:null,baseline:baseline===null?null:round(baseline),grade:sourceOK?signal.grade:null,adjustment:delta,score,side,validated:!!eligible,reason,sources:sourceOK?signal.sources:[],line:kind==="winner"?null:q?.point??null,pushModel:kind!=="winner"&&Array.isArray(sim)&&valid(sim[1])?sim[1]:null,method:"experimental_equal_weight_plus_bounded_evidence_v1",calibrated:false};
 }
 // Winner and spread are different events, but both must obey logical inclusion.
 // For a negative home spread, covering implies winning; the inverse for a positive spread.
 const w=results.winner,s=results.spread,cover=s.score===null?null:s.score*(1-(s.pushModel||0)/100);
 if(w.score!==null&&cover!==null&&((s.line<0&&cover>w.score+0.01)||(s.line>0&&cover+(s.pushModel||0)<w.score-0.01)||(s.line===0&&Math.abs(s.score-w.score)>0.01))){
  s.score=null;s.side=null;s.validated=false;s.reason+=" Incompatibilidad con la distribución de victoria: no se publica una selección de margen.";
 }
 return results;
}
export function selectionsFromFusion(f,g,{includeProvisional=false}={}){
 const selection=(kind,k)=>{const x=f[kind],q=g.market?.[k];if(!x?.side||(!includeProvisional&&!x.validated))return null;return {side:x.side,...(kind==="winner"?{}:{line:kind==="spread"&&x.side==="away"?-q.point:q.point,book:q.book,published:q.published}),validated:x.validated,score:x.side==="home"||x.side==="over"?x.score:round(100-x.score),reason:x.reason};};
 return {winner:selection("winner","h2h"),total:selection("total","totals"),spread:selection("spread","spreads")};
}
