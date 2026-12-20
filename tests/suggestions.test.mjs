import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=name=>readFileSync(new URL('../site/'+name+'.js',import.meta.url),'utf8');
const app=src('app'),quality=src('quality');
test('Manual ranking preserves all eligible exact lines and ranks by estimate',()=>{
 const now=Date.now(),stamp=new Date(now-1000).toISOString(),day=stamp.slice(0,10);
 const ctx=vm.createContext({siParlay:[{game:'existing'}],stale:false,numberES:String,short:String,
  overlayContext:g=>g,siEditorial:g=>g.decision});
 vm.runInContext(app.slice(app.indexOf('function siPickLabel'),app.indexOf('function siPreferred'))+
 quality.slice(quality.indexOf('function siRankRows'),quality.indexOf('function siSuggestions')),ctx);
 function game(id,score){
  const quote={published:stamp,observed:stamp,books:4,fair:50};
  const winner={side:'home',score,validated:true,market:50};
  return {id,home:'Home '+id,away:'Away '+id,date:day,tip:new Date(now+3600000).toISOString(),
   market:{h2h:{...quote},spreads:{...quote,point:-3.5},totals:{...quote,point:215.5}},
   decision:{fusion:{winner},officialSelections:{winner}}};
 }
 const a=game('a',57),b=game('b',55),c=game('c',63);
 a.decision.fusion.spread={side:'away',score:27,validated:true,market:50,line:-3.5};
 a.decision.officialSelections.spread={side:'away',score:73,validated:true,line:3.5,published:stamp};
 b.decision.fusion.total={side:'under',score:33,validated:true,market:50,line:215.5};
 b.decision.officialSelections.total={side:'under',score:67,validated:true,line:215.5,published:stamp};
 const data={origin:{published:stamp},games:[c,b,a,{...a},game('existing',98),{...game('started',99),tip:stamp},{...game('canceled',99),status:'cancelled'}]};
 const top=()=>ctx.siRankRows(data,{},day,now,false);
 // Ranking retains every market; selection is manual, and existing games are not excluded.
 assert.equal(top().map(x=>x.leg.kind).join(','),'winner,spread,totalUnder,winner,winner,winner');
 assert.equal(top()[1].leg.target,3.5);
 assert.equal(top()[1].match,'Away a vs. Home a');
 assert.equal(top()[2].leg.target,215.5);
 assert.equal(ctx.siRankKey(top()[1].leg),'["a","spread","away",3.5]');
 assert.equal(ctx.siParlay.length,1);
 a.market.spreads.point=-4;
 assert.equal(top()[1].leg.game,'b');
 b.market.totals.observed=new Date(now-7200001).toISOString();
 assert.ok(!top().some(x=>x.leg.kind==='totalUnder'));
 assert.equal(ctx.siRankRows(data,{},day,now,true).length,0);
 assert.equal(ctx.siRankRows({...data,origin:{published:new Date(now-49*3600000).toISOString()}},{},day,now,false).length,0);
});

test('Verified winner audit separately reports losses, decisions and zero-sample state',()=>{
 const ctx=vm.createContext({numberES:n=>Number(n).toFixed(2),esc:String});
 vm.runInContext(app.slice(app.indexOf('function siVerifiedWinnerPanel'),app.indexOf('function siAccuracyPanel')),ctx);
 const html=ctx.siVerifiedWinnerPanel({summary:{base:{n:47,hits:27}}});
 assert.match(html,/57,45%/);
 assert.match(html,/27 aciertos · 20 fallos/);
 assert.match(html,/42,55%/);
 assert.match(ctx.siVerifiedWinnerPanel({summary:{base:{n:0,hits:0}}}),/Sin decisiones/);
 assert.doesNotMatch(ctx.siVerifiedWinnerPanel({summary:{base:{n:2,hits:3}}}),/150/);
});

test('Live scoreboard tries direct backup when server returns no match',async()=>{
 const g={id:'a',date:'2026-12-20',tip:'2026-12-20T12:00:00Z'};
 let direct=0;
 const ctx=vm.createContext({data:{games:[g]},contextData:{},window:{siPrivate:async()=>({ok:true,json:async()=>({payload:{events:[]},observed:Date.now()})})},
  AbortSignal,overlayContext:x=>x,siFinalAudit:()=>false,slateUrl:()=> 'primary',espnScoreUrl:()=> 'backup',
  siPublicScoreJson:async(url)=>{if(url==='primary')throw Error('primary unavailable');direct++;return {payload:{events:[g]},observed:Date.now()};},
  espnSlateRecords:x=>x.events.length?{a:{live:{status:'live'}}}:{},mergeSlate:(a,b)=>({games:{...a.games,...b.games}})});
 vm.runInContext(app.slice(app.indexOf('async function siDayResults'),app.indexOf('async function siRefreshResults')),ctx);
 const result=await ctx.siDayResults(g.date);
 assert.equal(direct,1);
 assert.equal(result.covered,1);
 assert.equal(result.records.a.live.status,'live');
});
