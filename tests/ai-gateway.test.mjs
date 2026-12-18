import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../cloudflare/worker.mjs',import.meta.url),'utf8');
test('OpenAI only, limited search and strict IDs',()=>{
 assert.ok(!code.includes('tools:[{google_search:{}}]'));
 assert.ok(code.includes('max_tool_calls:MAX_WEB_CALLS'));
 assert.ok(code.includes('gemini:{status:"paused"}'));
 assert.ok(code.includes('rows.length!==ids.size'));
 assert.ok(code.includes('openai_web'));
});

import {buildEvidence} from '../cloudflare/evidence.mjs';
test('expanded packet separates stale market and future facts, with no extra calls',()=>{
 const now=Date.parse('2026-12-17T14:42:00Z'),date='2026-12-17',tip='2026-12-18T00:00:00Z';
 const game={id:'1',date,tip,home:'Home',away:'Away',margin:2,total:220,distribution:{home_win:60},home_profiles:[{name:'Player',values:{minutes:{mean:30,n:10}}}],market:{h2h:{fair:40,published:'2026-12-17T07:00:00Z',observed:'2026-12-17T07:01:00Z'}}};
 const context={games:{'1':{home:'Home',away:'Away',tip,injuries:{report:'2026-12-17T14:00:00Z',observed:'2026-12-17T14:01:00Z',url:'https://nba.com/report',clubs:{home:{status:'not_submitted',players:[]},away:{status:'listed',players:[]}}}}}};
 const memory={games:{future:{home:'Home',away:'Future',tip:'2026-12-16T00:00:00Z',result:{status:'final',verified_at:'2026-12-18T00:00:00Z'}},good:{home:'Home',away:'Prior',tip:'2026-12-16T00:00:00Z',date:'2026-12-16',result:{status:'final',verified_at:'2026-12-17T01:00:00Z',home:110,away:100}}}};
 const p=buildEvidence({games:[game]},context,null,memory,date,now),g=p.games[0];
 assert.equal(g.market.h2h.fresh,false);assert.equal(g.market.modelMarketGap,20);assert.equal(g.coverage.bothClubs,false);assert.equal(g.teams.home.profiles[0].name,'Player');assert.deepEqual(g.teams.home.recentFinals.map(x=>x.opponent),['Prior']);assert.ok(p.evidence.length<=26000);assert.throws(()=>buildEvidence({games:[game]},context,null,memory,date,now,10),/input_too_large/);
});

import {resilientGemini} from '../cloudflare/worker.mjs';
test('Gemini recovers from 503 with one budgeted delayed retry',async()=>{
 let calls=0,reservations=0,delay=0;
 const result=await resilientGemini({call:async()=>++calls===1?{status:'HTTP 503'}:{status:'ok',text:'verified'},reserveRetry:async()=>{reservations++;return true;},sleep:async ms=>{delay=ms;},jitter:()=>0.5});
 assert.equal(result.status,'ok');assert.equal(result.firstStatus,'HTTP 503');assert.equal(result.attempts,2);assert.equal(result.retryStatus,'recovered');assert.equal(reservations,1);assert.equal(delay,3000);
});
test('Gemini does not retry quota, invalid credentials or exhausted budget',async()=>{
 for(const status of ['HTTP 429','HTTP 403','HTTP 401','HTTP 400','HTTP 503']){
  let calls=0,reservations=0;
  const result=await resilientGemini({call:async()=>{calls++;return {status};},reserveRetry:async()=>{reservations++;return false;},sleep:async()=>{throw Error('unexpected delay');}});
  assert.equal(result.status,status);assert.equal(calls,1);assert.equal(reservations,status==='HTTP 503'?1:0);
 }
});
test('Gemini retry is bounded even if overload persists',async()=>{
 let calls=0;
 const result=await resilientGemini({call:async()=>{calls++;return {status:'HTTP 503'};},reserveRetry:async()=>true,sleep:async()=>{},jitter:()=>0});
 assert.equal(calls,2);assert.equal(result.retryStatus,'failed');
});

import {parseResearch,decisionReference} from '../cloudflare/worker.mjs';
test('requires web execution and real source URL; rejects missing game IDs',()=>{
 const source='https://www.nba.com/report',fake='https://fake.example/';
 const payload={status:'completed',usage:{input_tokens:10000,output_tokens:2000},output:[{type:'web_search_call',status:'completed',action:{sources:[{url:source}]}},{type:'message',content:[{type:'output_text',text:JSON.stringify({games:[{id:'1',summary:'Contexto deportivo comprobado y limitado.',sources:[source,fake],coverage:'supported'}]})}]}]};
 const ok=parseResearch(payload,['1']);assert.equal(ok.status,'ok');assert.deepEqual(ok.rows[0].sources,[source]);assert.equal(ok.estimatedUSD,0.0265);assert.equal(ok.rows[0].coverage,'limited');
 assert.equal(parseResearch(payload,['1','2']).status,'invalid_summary');
 assert.equal(parseResearch({...payload,output:payload.output.slice(1)},['1']).status,'no_web_evidence');
 assert.equal(parseResearch({...payload,status:'incomplete'},['1']).status,'incomplete');
 payload.output[1].content[0].text=JSON.stringify({games:[{id:'1',summary:'Contexto deportivo comprobado y limitado.',sources:[fake],coverage:'supported'}]});
 assert.equal(parseResearch(payload,['1']).rows[0].coverage,'limited');
});

test('accepts documented search results and opened page URLs, not fabricated model links',()=>{
 const url='https://www.nba.com/news/injury-report',opened='https://www.nba.com/team/news',fake='https://example.org/fake';
 const payload={status:'completed',output:[{type:'web_search_call',status:'completed',action:{type:'search'},results:[{type:'text_result',url,title:'Official injury report'}]},{type:'web_search_call',status:'completed',action:{type:'open_page',url:opened}},{type:'message',content:[{type:'output_text',text:JSON.stringify({games:[{id:'1',summary:'Informe de disponibilidad y situación deportiva.',sources:[url,opened,fake],coverage:'supported'}]})}]}]};
 const result=parseResearch(payload,['1']);assert.equal(result.status,'ok');assert.deepEqual(result.rows[0].sources,[url,opened]);assert.equal(result.diagnostics.searches[0].resultCount,1);assert.equal(result.webCalls,2);
});

test('combined reference requires fresh market, three books and both official club reports',()=>{
 const game={distribution:{home_win:40},market:{h2h:{fair:70,fresh:true,books:8},totals:{fresh:true,point:225,simulation:[35,0,65]}},injuries:{fresh:true,clubs:{home:{status:'listed'},away:{status:'nothing_reported'}}}};
 const ref=decisionReference(game);assert.equal(ref.combinedHome,55);assert.equal(ref.combinedAway,45);assert.equal(ref.total.under,65);
 assert.equal(decisionReference({...game,market:{h2h:{...game.market.h2h,fresh:false}}}).combinedHome,null);
 assert.equal(decisionReference({...game,injuries:{fresh:true,clubs:{home:{status:'listed'},away:{status:'not_submitted'}}}}).combinedHome,null);
 assert.equal(decisionReference({...game,market:{h2h:{...game.market.h2h,books:2}}}).combinedHome,null);
});
test('independent source domains distinguish two outlets from two pages of one outlet',()=>{
 const urls=['https://www.nba.com/news/a','https://ak-static.cms.nba.com/report','https://www.cbssports.com/nba/news/b'];
 const payload={status:'completed',output:[{type:'web_search_call',status:'completed',action:{sources:urls.map(url=>({url}))}},{type:'message',content:[{type:'output_text',text:JSON.stringify({games:[{id:'1',summary:'Contraste de fuentes y contexto por equipo.',sources:urls.slice(0,2),coverage:'supported'}]})}]}]};
 assert.equal(parseResearch(payload,['1']).rows[0].coverage,'limited');
 payload.output[1].content[0].text=JSON.stringify({games:[{id:'1',summary:'Contraste de fuentes y contexto por equipo.',sources:urls,coverage:'supported'}]});
 assert.equal(parseResearch(payload,['1']).rows[0].coverage,'supported');
});

import {cleanVerdict} from '../cloudflare/worker.mjs';
test('structured verdict is short, validated and does not include raw links',()=>{
 const v=cleanVerdict({title:'Esperar confirmación',reason:'Hay una discrepancia. ([NBA](https://nba.com/report))',caution:'Disponibilidad incompleta.',confidence:'baja'});
 assert.equal(v.title,'Esperar confirmación');assert.equal(v.reason,'Hay una discrepancia.');
 assert.equal(cleanVerdict({...v,confidence:'alta'}),null);
 assert.equal(cleanVerdict(null),null);
});

import worker,{RESEARCH_REVISION} from '../cloudflare/worker.mjs';
test('health advertises the actual research revision without spending credits',async()=>{
 let queries=0;
 const db={prepare(sql){assert.equal(sql,'SELECT 1 AS ok');queries++;return {first:async()=>({ok:1})};}};
 const response=await worker.fetch(new Request('https://example.test/health'),{DB:db,OPENAI_API_KEY:'configured'});
 const health=await response.json();
 assert.equal(response.status,200);assert.equal(queries,1);
 assert.equal(RESEARCH_REVISION,10);assert.equal(health.researchRevision,RESEARCH_REVISION);
 assert.equal(health.monthlyAttempts,40);assert.equal(health.maxWebCalls,4);
 assert.equal(health.geminiActive,false);
});
test('tactical evidence reaches both teams of the pregame AI packet',()=>{
 const now=Date.parse('2026-12-17T18:00:00Z'),date='2026-12-17',tip='2026-12-18T00:00:00Z';
 const home={n:10,window:10,through:'2026-12-16',paint_for:51,paint_against:48,three_pct:36,opp_three_pct:34,off_rebounds:11,opp_off_rebounds:10};
 const away={...home,paint_for:44,three_pct:32};
 const game={id:'1',date,tip,home:'Home',away:'Away',margin:2,home_tactical:home,away_tactical:away};
 const packet=buildEvidence({games:[game]},null,null,null,date,now);
 assert.deepEqual(packet.games[0].teams.home.tactical,home);
 assert.deepEqual(JSON.parse(packet.evidence).games[0].teams.away.tactical,away);
 assert.equal(buildEvidence({games:[{...game,home_tactical:undefined}]},null,null,null,date,now).games[0].teams.home.tactical,null);
});
test('deployment checks existing reports without triggering paid generation',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/deploy-ai.yml',import.meta.url),'utf8');
 assert.ok(!workflow.includes('/internal/run'));
 assert.ok(!workflow.includes('secret put SI_RUN_TOKEN'));
 assert.ok(workflow.includes('researchRevision")==10'));
 assert.ok(workflow.includes('tacticalCoverage'));
});

import {cleanSelections,bindSelections} from '../cloudflare/worker.mjs';
test('structured recommendations use exact recent market lines and correct away sign',()=>{
 const row={coverage:"supported",verdict:{winnerSide:"away"},selections:{winner:"away",total:"under",spread:"away"}};
 const g={market:{totals:{fresh:true,point:225.5,book:"A",published:"2026-12-17T18:00:00Z"},spreads:{fresh:true,point:-8.5,book:"A",published:"2026-12-17T18:00:00Z"}}};
 const picks=bindSelections(row,g);
 assert.equal(picks.winner.side,"away");assert.equal(picks.total.line,225.5);assert.equal(picks.spread.line,8.5);
 assert.equal(bindSelections(row,{market:{totals:{fresh:false,point:225.5}}}).total,null);
 assert.equal(bindSelections({...row,coverage:"limited"},g).winner,null);
 assert.equal(bindSelections({...row,verdict:{winnerSide:"home"}},g).winner,null);
 assert.deepEqual(cleanSelections({winner:"Dallas",total:225,spread:"both"}),{winner:null,total:null,spread:null});
});

import {fuseEvidence,selectionsFromFusion} from '../cloudflare/fusion.mjs';
test('single reproducible calculation across winner, total and spread, with evidence gates',()=>{
 const urls=['https://nba.com/a','https://espn.com/b'];
 const assess=grade=>({grade,reason:'Evidencia hipotética para probar la fórmula.',sources:urls});
 const row={coverage:'supported',sourceDomains:2,sources:urls,assessments:{winner:assess(-2),total:assess(-1),spread:assess(0)}};
 const g={distribution:{home_win:63.7},injuries:{fresh:true,clubs:{home:{status:'listed'},away:{status:'nothing_reported'}}},
 market:{h2h:{fresh:true,books:9,fair:44.73},totals:{fresh:true,books:9,fair:50,point:227,simulation:[43.33,2.65,54.02]},spreads:{fresh:true,books:9,fair:50,point:2.5,simulation:[70.39,0,29.61]}}};
 const f=fuseEvidence(row,g),p=selectionsFromFusion(f,g);
 assert.equal(f.winner.baseline,54.22);assert.equal(f.winner.adjustment,-8);assert.equal(f.winner.score,46.22);assert.equal(p.winner.side,'away');
 assert.equal(p.total.side,'under');assert.equal(p.total.line,227);assert.equal(p.spread.side,'home');assert.equal(p.spread.line,2.5);
 assert.equal(fuseEvidence({...row,coverage:'limited'},g).winner.score,null);
 assert.equal(fuseEvidence({...row,assessments:{winner:{...assess(-2),sources:['https://fabricated.example/']}}},g).winner.score,null);
 assert.equal(fuseEvidence({...row,assessments:{winner:assess(3)}},g).winner.score,null);
 assert.equal(fuseEvidence({...row,assessments:{winner:assess(-1)}},g).winner.side,null);
 assert.equal(fuseEvidence(row,{...g,market:{...g.market,h2h:{...g.market.h2h,fresh:false}}}).winner.score,null);
});

test('valid packet analysis survives missing web evidence and remains provisional',()=>{
 const payload={status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({games:[{id:'1',summary:'Análisis del paquete interno con datos numéricos.',sources:[],coverage:'limited',assessments:{winner:{grade:0,reason:'El modelo y el mercado ofrecen referencias distintas.',sources:[]}}}]})}]}]};
 assert.equal(parseResearch(payload,['1']).status,'no_web_evidence');
 const result=parseResearch(payload,['1'],{allowPacket:true});
 assert.equal(result.status,'ok');assert.equal(result.webVerified,false);assert.equal(result.rows[0].coverage,'limited');
 const g={distribution:{home_win:63.7},market:{h2h:{fair:44.73,books:9,fresh:true},totals:{fair:50,point:227,simulation:[43.33,2.65,54.02],books:9,fresh:true},spreads:{fair:50,point:2.5,simulation:[70.39,0,29.61],books:9,fresh:true}}};
 const f=fuseEvidence(result.rows[0],g,{allowProvisional:true});
 assert.equal(f.winner.score,54.22);assert.equal(f.winner.adjustment,0);assert.equal(f.winner.validated,false);
 assert.equal(selectionsFromFusion(f,g).winner,null);
 const p=selectionsFromFusion(f,g,{includeProvisional:true});
 assert.equal(p.winner.side,'home');assert.equal(p.total.side,'under');assert.equal(p.spread.side,'home');
});

import {canonicalNarrative} from '../cloudflare/narrative.mjs';
test('canonical reason uses local and away sides and rejects inverted AI prose',()=>{
 const g={home:'Philadelphia',away:'Dallas',margin:-4.1,total:218.1,distribution:{home_win:38.5},
  market:{h2h:{fair:73.32,books:9,fresh:true},totals:{fair:50,point:224.5,books:9,fresh:true,simulation:[35,0,65]},spreads:{fair:50,point:-8.5,books:9,fresh:true,simulation:[20,0,80]}}};
 const row={coverage:'limited',sources:[],summary:'Mercado favorece Dallas 73.32%.'};
 const f=fuseEvidence(row,g,{allowProvisional:true}),p=selectionsFromFusion(f,g,{includeProvisional:true});
 const result=canonicalNarrative(g,f,p,row);
 assert.match(result.summary,/Dallas \(61,5 %\)/);
 assert.match(result.summary,/Philadelphia \(73,32 %\)/);
 assert.match(result.reasons.spread,/Dallas \+8,5/);
 assert.equal(p.winner.side,'home');
 assert.equal(fuseEvidence(row,{...g,market:{...g.market,h2h:{...g.market.h2h,fresh:false}}},{allowProvisional:true}).winner.side,null);
 assert.ok(code.includes('tool_choice:"required"'));
});

test('large slate compacts research without omitting games or changing fusion inputs',()=>{
 const now=Date.parse("2026-12-18T21:00:00Z"),date="2026-12-18",tip="2026-12-19T02:00:00Z";
 const many=Array.from({length:12},(_,i)=>({id:String(i),date,tip,home:"Home "+i,away:"Away "+i,margin:3,total:221,distribution:{home_win:55},
  home_form:{pf:110,pa:107,rest:0},away_form:{pf:108,pa:111,rest:1},
  home_tactical:{n:10,three_pct:36,turnovers:14,paint_for:51,paint_against:47},
  away_tactical:{n:10,three_pct:34,turnovers:15},
  details:[{team:"Home "+i,windows:{huge:"x".repeat(1500)}},{team:"Away "+i,windows:{huge:"y".repeat(1500)}}],
  market:{h2h:{fair:52,published:"2026-12-18T20:45:00Z",observed:"2026-12-18T20:46:00Z",books:7}}}));
 const result=buildEvidence({games:many},null,null,null,date,now);
 assert.equal(result.tier,-1);assert.equal(result.games.length,12);assert.equal(JSON.parse(result.evidence).games.length,12);
 assert.equal(result.games[0].market.h2h.published,"2026-12-18T20:45:00Z");
 assert.ok(result.evidence.length<=26000);
});

import {enrich,modelContext,firstReading,changes} from '../cloudflare/reading.mjs';
test('five paired projections and measured errors survive evidence compaction',()=>{
 const g={id:1,lab_v1:{A:[111,107],B:[114,110],C:[114,110],D:[106,110],E:[111,109]}};
 const data={games:[g],audit:{model_lab:{season:{n:241,models:{D:{wins:147,decisions:241,margin:11,total:14,team:9}}}}}};
 const p=enrich({games:[{id:"1"}]},data);
 assert.equal(p.games[0].comparison.count,5);
 assert.equal(p.games[0].comparison.awayLeads,1);
 assert.equal(p.games[0].comparison.total,220);
 assert.deepEqual(p.models.history.season.models.D,[147,241,11,14,9]);
 assert.equal(modelContext({home_points:110,away_points:107}).count,1);
});
test('initial reading without odds stays separate from validated picks, changes logged once',()=>{
 const g={home:"H",away:"A",tip:"2026-12-19T00:00:00Z"};
 const read=lean=>firstReading(g,{homeLeads:3,awayLeads:2,count:5},{lean,summary:"La rotación visitante sigue en observación."});
 const report=lean=>({updated:"2026-12-18T20:00:00Z",consolidated:[{id:"1",reading:read(lean)}]});
 assert.equal(read("away").side,"away");
 assert.equal(read("even").side,null);
 assert.equal(changes(report("away"),report("home")).length,1);
 assert.equal(changes(report("home"),report("home")).length,0);
 assert.equal(changes(null,report("home")).length,0);
 assert.equal(read("even").selections,undefined);
});
test('anonymous requests cannot trigger first analysis',async()=>{
 const r=await worker.fetch(new Request('https://example.test/publish/analysis',{method:"POST"}),{});
 assert.equal(r.status,403);
});
