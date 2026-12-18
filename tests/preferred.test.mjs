import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {buildEvidence} from '../cloudflare/evidence.mjs';
import {fuseEvidence,selectionsFromFusion} from '../cloudflare/fusion.mjs';

const app=readFileSync(new URL('../site/app.js',import.meta.url),'utf8');
const now=Date.now(),stamp=new Date(now-60000).toISOString();
function fixture(){
 const quote={published:stamp,observed:stamp,books:4,fresh:true,fair:50};
 const g={id:"X",home:"A",away:"B",date:stamp.slice(0,10),tip:new Date(now+3600000).toISOString(),margin:1,
  injuries:{fresh:true,clubs:{home:{status:"listed"},away:{status:"listed"}}},distribution:{home_win:51},
  market:{h2h:quote,totals:{...quote,point:219,simulation:[42,0,58]},spreads:{...quote,point:-10,simulation:[30,0,70]}}};
 const sources=["https://one.test","https://two.test"];
 const a={sources,grade:0,reason:"Synthetic test evidence only"};
 const fusion=fuseEvidence({sources,coverage:"supported",sourceDomains:2,assessments:{winner:a,total:a,spread:a}},g);
 const d={officialSelections:selectionsFromFusion(fusion,g),fusion};
 const data={games:[g],external_references:{observations:[{date:g.date,away:"B",home:"A",status:"pending",observed_at:stamp,source:"fixture",market:"spread",side:"away",line:10,claims:["pace","invented"]}]}};
 const ctx=vm.createContext({stale:false,data,numberES:String,esc:String,siAiClean:String,siParlay:[],siParlayFinalized:false,siPickHistory:{},siPickBlockers:()=>""});
 vm.runInContext(app.slice(app.indexOf("function siPickLabel"),app.indexOf("function siSelectionPanel"))+app.slice(app.indexOf("function siSelectionPanel"),app.indexOf("\n}",app.indexOf("function siSelectionPanel"))+2),ctx);
 return {ctx,g,d,data};
}
test("unclear winner, away +10, exact comparison and ticket state",()=>{
 const {g,d,ctx,data}=fixture();
 assert.equal(d.officialSelections.winner,null);
 assert.equal(ctx.siPreferred(g,d).kind,"spread");
 const html=ctx.siSelectionPanel(g,d);
 assert.equal(html.match(/Mejor recomendación/g).length,1);
 assert.match(html,/Coincide con SI/);
 const leg=ctx.siPickLeg(g,"spread",d.officialSelections.spread);
 assert.equal(leg.target,10);
 assert.equal(leg.side,"away");
 ctx.siParlay.push(leg);
 assert.match(ctx.siSelectionPanel(g,d),/En Mi Parlay/);
 data.external_references.observations[0].line=9;
 assert.match(ctx.siSelectionPanel(g,d),/Línea distinta/);
 g.market.spreads.point=-9;
 assert.equal(ctx.siPreferred(g,d).kind,"total");
 assert.equal(ctx.siPickLeg(g,"total",d.officialSelections.total).kind,"totalUnder");
});
test("no promotion for close estimates, provisional reports, conflicts or expired quotes",()=>{
 const {g,d,ctx}=fixture();
 const best=()=>ctx.siPreferred(g,d);
 d.fusion.total.score=41;d.officialSelections.total.score=59;
 assert.equal(best(),null);
 d.fusion.total.score=42;d.officialSelections.total.score=58;
 assert.equal(best().kind,"spread");
 for(const [obj,key,value] of [[d,"provisional",true],[g,"contextConflict",true],[g,"tip",stamp],[ctx,"stale",true],[g,"context",{live:{status:"live"}}]]){
  const old=obj[key];obj[key]=value;assert.equal(best(),null);obj[key]=old;
 }
 for(const q of Object.values(g.market))q.observed=new Date(now-7201000).toISOString();
 assert.equal(best(),null);
});
test("winner leads, totals and spread remain separate",()=>{
 const {g,d,ctx}=fixture();
 d.fusion.winner={side:"home",validated:true,score:65,market:50};
 d.officialSelections.winner={...d.fusion.winner};
 assert.equal(ctx.siPreferred(g,d).kind,"winner");
 assert.equal(ctx.siPickLeg(g,"winner",d.officialSelections.winner).target,null);
});
test("independent checks exclude future, off-game and free text claims",()=>{
 const {data,g}=fixture();
 const obs=data.external_references.observations;
 obs.push({...obs[0],away:"C",claims:["rest"]},{...obs[0],observed_at:g.tip,claims:["paint"]});
 const packet=limit=>buildEvidence(data,null,null,null,g.date,now,limit).evidence;
 const x=JSON.parse(packet());
 assert.deepEqual(x.verifyIndependently,[{id:"X",factors:["pace"]}]);
 delete x.verifyIndependently;delete x.checkPolicy;
 assert.equal(packet(JSON.stringify(x).length),JSON.stringify(x));
});
