const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = {esc:String, tile:(name, value)=>name+value, signed:String, pct:String};
vm.runInNewContext(fs.readFileSync("site/research.js","utf8"),ctx);
const g = {margin:-7.4,home:"Local",away:"Visita",total:219,
  distribution:{total_range80:[195,244]},hist:{total:[[218,1],[219,1],[220,2]],margin:[[-8,1],[-7,2],[2,1]]}};
assert.match(ctx.marketsPanel(g),/Más o menos de 219/);
assert.match(ctx.marketsPanel(g),/25 % de las simulaciones, Visita gana por 8/);
const now = new Date().toISOString();
g.market={totals:{book:"Test",published:now,point:220.5},spreads:{book:"Test",published:now,point:7}};
const live = ctx.marketsPanel(g);
assert.match(live,/Más o menos de 220,5/);
assert.match(live,/se le suman 7 puntos/);
assert.match(live,/Empate tras el ajuste: 50 %/);
assert.doesNotMatch(live,/<input|<select|<form/);
g.market.totals.published="2020-01-01T00:00:00Z";
assert.match(ctx.marketsPanel(g),/Más o menos de 219/);
g.margin=7.4;
g.market.spreads.point=-7;
assert.match(ctx.marketsPanel(g),/se le restan 7 puntos/);

assert.equal(ctx.resultDirection(0.6,0.4,2),"Acertado");
assert.equal(ctx.resultDirection(0.6,0.4,-2),"Fallado");
assert.equal(ctx.resultDirection(0.6,0.4,0),"Empate");
assert.equal(ctx.resultDirection(0.5,0.5,2),"Sin señal");
const historical={...g,margin:-7.4,tip:"2026-12-13T20:00:00Z",snapshot_at:"2026-12-13T19:00:00Z",market:{totals:{point:219,published:"2026-12-13T18:30:00Z"}},result:{status:"final",home:106,away:116,source:"Test"}};
assert.equal(ctx.freshMarkets(historical).total,219);
assert.match(ctx.resultPanel(historical),/Partido finalizado/);
assert.match(ctx.resultPanel(historical),/Ganador/);
assert.match(ctx.resultPanel(historical),/Acertado/);
assert.match(ctx.resultPanel(historical),/Margen de referencia SI/);
assert.match(ctx.resultPanel(historical),/Hándicap externo: no se archivó/);
assert.match(ctx.resultPanel({...historical,result:undefined}),/pendiente de verificación/);
assert.match(ctx.resultPanel({...historical,result:{status:"final",home:116,away:106}}),/Fallado/);

const archivedGame={...historical,id:"x"};
const context={games:{x:{tip:archivedGame.tip,home:archivedGame.home,away:archivedGame.away,result:{status:"final",home:106,away:116,source:"Test"}}}};
assert.equal(ctx.fixtureMark({...archivedGame,result:undefined},context,archivedGame.snapshot_at,Date.now())," ✓");
assert.equal(ctx.fixtureMark({...archivedGame,result:undefined,margin:7.4},context,archivedGame.snapshot_at,Date.now())," ✗");
assert.equal(ctx.overlayContext({...archivedGame,result:{status:"final",home:107,away:116}},context).contextConflict,true);
assert.equal(ctx.overlayContext({...archivedGame,home:"Otro"},context).context,undefined);

ctx.code = n=>({"Indiana Pacers":"IND","Detroit Pistons":"DET","San Antonio Spurs":"SAS"}[n]||n);
const card={id:"22600351",date:"2026-12-13",tip:"2026-12-13T22:00:00Z",home:"Indiana Pacers",away:"Detroit Pistons",margin:-1.6,distribution:{away_win:53.2,home_win:46.8}};
const checked=Date.parse("2026-12-14T03:00:00Z");
const event={start:card.tip,state:"post",detail:"Final",home:{abbr:"IND",score:122},away:{abbr:"DET",score:108}};
const payload={league:"nba",date:"20261213",generated_at:"2026-12-14T02:59:00Z",stale:false,games:[event]};
const final=ctx.slateRecords(payload,[card],card.date,checked);
assert.equal(final[card.id].result.home,122);
assert.equal(ctx.fixtureMark(card,{games:final},"2026-12-13T20:00:00Z",checked)," ✗");
assert.equal(ctx.pregameProbability(card),53.2);
assert.equal(Object.keys(ctx.slateRecords({...payload,games:[{...event,detail:"Canceled"}]},[card],card.date,checked)).length,0);
assert.equal(Object.keys(ctx.slateRecords({...payload,games:[event,event]},[card],card.date,checked)).length,0);
assert.throws(()=>ctx.slateRecords({...payload,stale:true},[card],card.date,checked));
const liveRecords=ctx.slateRecords({...payload,games:[{...event,state:"in",detail:"Q4"}]},[card],card.date,checked);
assert.equal(liveRecords[card.id].result,undefined);
assert.equal(liveRecords[card.id].live.status,"live");
assert.equal(ctx.mergeSlate({games:{[card.id]:{...final[card.id],result:{status:"final",home:125,away:108}}}},{games:final}).games[card.id].resultConflict,true);

const spurs={...historical,home:"Spurs",away:"Clippers",margin:12.8,total:221.8,home_points:117.3,away_points:104.5,distribution:{home_win:80,total_range80:[196,247.6],margin_range80:[-6.51,31.63]},other_margins:{recent:8.1,efficiency:8,elo_difference:199.6},market:{},result:{status:"final",home:111,away:106,source:"Test"},context:{details:{periods:[{period:1,away:20,home:21},{period:5,away:4,home:9}]}}};
const audit=ctx.resultPanel(spurs);
assert.match(audit,/Spurs por 13 o más/);
assert.match(audit,/No cumplido/);
assert.match(audit,/Rango del margen local/);
assert.match(audit,/Desviación por equipo/);
assert.match(audit,/4\/4 direcciones acertadas/);
assert.match(audit,/Prórroga 1/);

const mem={games:{old:{id:"old",date:"2026-12-13",tip:"2026-12-13T22:00:00Z",home:"Spurs",away:"Clippers",result:{status:"final",home:111,away:106,verified_at:"2026-12-14T04:00:00Z"}},future:{id:"future",date:"2026-12-15",tip:"2026-12-15T22:00:00Z",home:"Spurs",away:"Clippers",result:{status:"final",home:115,away:101,verified_at:"2026-12-16T04:00:00Z"}}}};
assert.equal(ctx.memoryGames(mem,"Spurs","2026-12-15T00:00:00Z",Date.parse("2026-12-14T05:00:00Z")).length,1);
assert.equal(ctx.memoryGames(mem,"Spurs","2026-12-14T00:00:00Z",Date.parse("2026-12-14T05:00:00Z")).length,0);

ctx.names={"Detroit Pistons":"DET","Indiana Pacers":"IND"};
ctx.code=n=>ctx.names[n]||n;
vm.runInNewContext(fs.readFileSync("site/pregame.js","utf8"),ctx);
const reportTime=Date.parse("2026-12-14T14:45:00Z");
const checkTime=Date.parse("2026-12-14T15:00:00Z");
const fixture={id:"next",date:"2026-12-14",tip:"2026-12-15T00:00:00Z",away:"Detroit Pistons",home:"Indiana Pacers",margin:5,players:[],away_rotation:{players:[{name:"Cade Cunningham",minutes:32,pos:"G"}]}};
const lines=["Injury Report: 12/14/26 09:45 AM","12/14/2026   07:00 (ET)   DET@IND   Detroit Pistons   Cunningham, Cade   Out   Injury","Indiana Pacers   NOTHING TO REPORT"];
const snapshot=ctx.parseReportRows(lines,[fixture],reportTime,"test",checkTime).next;
assert.equal(snapshot.injuries.key_players[0].name,"Cunningham, Cade");
assert.equal(ctx.reviewState({...fixture,context:snapshot},checkTime).state,"review");
assert.equal(ctx.reviewState({...fixture,context:snapshot},Date.parse("2026-12-14T19:00:00Z")).state,"limited");
assert.equal(ctx.reviewState(fixture,checkTime).state,"limited");
assert.equal(ctx.reviewState({...fixture,context:snapshot},Date.parse(fixture.tip)).state,"closed");
assert.equal(ctx.reportLinks("https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-14_09_45AM.pdf",checkTime)[0].stamp,reportTime);
assert.throws(()=>ctx.parseReportRows(lines,[fixture],reportTime+60000,"test",checkTime));
const good=ctx.parseReportRows(lines.map(x=>x.replace("Out   Injury","Available   Injury")),[fixture],reportTime,"test",checkTime).next;
assert.equal(ctx.reviewState({...fixture,context:good},checkTime).state,"base");
assert.equal(ctx.reportChanges(snapshot.injuries,good.injuries,new Date(checkTime).toISOString())[0].after,"Available");
const incomplete=ctx.parseReportRows(lines.map(x=>x.replace("NOTHING TO REPORT","NOT YET SUBMITTED").replace("Out   Injury","Available   Injury")),[fixture],reportTime,"test",checkTime).next;
assert.equal(ctx.reviewState({...fixture,context:incomplete},checkTime).state,"limited");

const explainFixture={id:"today",tip:"2026-12-15T00:00:00Z",date:"2026-12-14",away:"Clippers",home:"Spurs",margin:0.9,total:220,distribution:{home_win:51.9,away_win:48.1},away_form:{n:10,wins:2,pf:106,pa:114,diff:-8,rest:0},home_form:{n:10,wins:8,pf:117,pa:109,diff:8,rest:1},other_margins:{recent:8,efficiency:null,elo_difference:-12},away_advanced_stale:true,players:[{name:"Victor Wembanyama",description:"Spurs · 30.5 PTS · 4.2 AST",status:"8 PJ · sin confirmar"}]};
const explained=ctx.explainGame(explainFixture,mem,Date.parse("2026-12-14T05:00:00Z"));
assert.match(explained.conclusion,/51,9%/);
assert.match(explained.conclusion,/equilibrado/);
assert.match(explained.basis,/últimos diez partidos/);
assert.match(explained.context.join(" "),/Victor Wembanyama registra 30,5 puntos/);
assert.match(explained.context.join(" "),/111–106/);
assert.match(explained.risks.join(" "),/Elo/);
assert.match(explained.risks.join(" "),/corte anterior/);
assert.match(ctx.explainPanel(explainFixture,mem,Date.parse("2026-12-14T05:00:00Z")),/Resumen del análisis/);
const frozen=ctx.explainGame({...explainFixture,tip:"2026-12-14T00:00:00Z",snapshot_at:"2026-12-13T21:00:00Z",result:{status:"final",home:111,away:106}},mem,Date.parse("2026-12-14T05:00:00Z"));
assert.doesNotMatch(frozen.context.join(" "),/111–106/);
assert.match(frozen.after,/resultado posterior/);
assert.match(ctx.explainGame({...explainFixture,margin:null},null).conclusion,/no sustenta/);

vm.runInNewContext(fs.readFileSync("site/quality.js","utf8"),ctx);
const qNow=Date.parse("2026-12-14T15:00:00Z");
const qGame={...explainFixture,id:"q",tip:"2026-12-15T00:00:00Z",home_advanced:{off:115,defense:110},away_advanced:{off:110,defense:115},away_advanced_stale:false,distribution:{home_win:51.9,away_win:48.1,margin_range80:[-10,12],calibrated:false}};
const qStamp="2026-12-14T14:00:00Z";
assert.equal(ctx.evidenceQuality(qGame,qStamp,qNow).level,4);
assert.equal(ctx.evidenceQuality(qGame,qStamp,qNow,true).level,1);
assert.equal(ctx.evidenceQuality(qGame,qStamp,Date.parse(qGame.tip)).level,null);
assert.equal(ctx.evidenceQuality({...qGame,distribution:null},qStamp,qNow).level,1);
const qContext={games:{q:{tip:qGame.tip,home:qGame.home,away:qGame.away,changes:[{name:"Player",before:"Questionable",after:"Out",observed:qStamp},{name:"Player",before:"Questionable",after:"Out",observed:qStamp},{name:"Other",before:"Out",after:"Available",observed:"2026-12-16T00:00:00Z"}]}}};
const qAlerts=ctx.verifiedAlerts(qContext,[qGame],qNow);
assert.equal(qAlerts.length,1);
assert.match(ctx.alertPanel(qAlerts,[],"all"),/1 sin leer/);
assert.match(ctx.alertPanel(qAlerts,[qAlerts[0].id],"all"),/0 sin leer/);
assert.doesNotMatch(ctx.alertPanel(qAlerts,[],"final"),/Questionable/);
assert.match(ctx.qualityList([qGame],qContext,qStamp,qGame.date,qNow,5,false),/No hay próximos/);
assert.match(ctx.playerProfilesPanel({...qGame,home_profiles:[{name:"Player",role:"starter",n:5,last_roster:"2026-12-13",values:{pts:{mean:20,n:5,low:10,high:30}},split:{played:{n:5,margin:3},dnp:{n:1,margin:1}}}]},qNow),/Titular en último registro/);

assert.match(ctx.calibrationPanel({live_calibration:[{low:70,n:2,expected:75,actual:50,interval:[9,91]}],prospective:{shadow:{n:2,base_mae:5,scenario_mae:4}}}),/Error medio base/);
assert.match(ctx.playerProfilesPanel({...qGame,home_profiles:[{name:"Player",role:"starter",n:5,last_roster:"2026-12-13",values:{fg_pct:{mean:45,n:5}}}]},qNow),/45%/);
assert.match(ctx.newsPanel(qGame,{status:"Consulta completada",items:[{url:"https://example.org/report",domain:"example.org",seen:qStamp,observed:qStamp,matches:[{id:"q",mention:"Player"}]}]},qNow),/example.org/);
assert.doesNotMatch(ctx.newsPanel(qGame,{items:[{url:"https://example.org/future",domain:"example.org",seen:qStamp,observed:"2026-12-16T00:00:00Z",matches:[{id:"q",mention:"Player"}]}]},qNow),/example.org/);
assert.match(ctx.injuryStudyPanel({...qGame,absence_shadow:{player:"Player",base:5,margin:3}},qNow),/Escenario paralelo archivado/);

const sampleProfile={name:"Player",nba_id:"123",role:"starter",n:5,last_roster:"2026-12-13",values:{pts:{mean:20,n:5,low:10,high:30}},series:[{date:"2026-12-12",pts:10,reb:4},{date:"2026-12-13",pts:30,reb:8}]};
const compact=ctx.playerProfileCard(sampleProfile,qGame,"home",qNow,true);
assert.match(compact,/headshots\/nba\/latest\/260x190\/123.png/);
assert.match(compact,/player-chart-select/);
assert.match(compact,/data-series="reb" hidden/);
assert.match(ctx.playerChart(sampleProfile,"pts"),/30/);
assert.match(ctx.playerChart(sampleProfile,"ast"),/no disponible/);
assert.match(ctx.compactSection("example","Detalle","<p>Prueba</p>"),/data-keep="example"/);
assert.match(ctx.keyPlayerCards({...qGame,home_profiles:[sampleProfile]},qNow),/Ver plantillas completas/);
assert.match(ctx.explainPanel(qGame,mem,qNow),/Ver fundamento y análisis completo/);

const auditFixture={...historical,snapshot_at:"2026-12-13T19:00:00Z",tip:"2026-12-13T20:00:00Z"};
const summaryAudit=ctx.siFinalAudit(auditFixture);
assert.equal(summaryAudit.rows[0].status,"Acertado");
assert.equal(summaryAudit.hit+summaryAudit.miss+summaryAudit.neutral,summaryAudit.rows.length);
assert.match(ctx.siAuditSummary(summaryAudit),/% de error/);
assert.equal(ctx.siFinalAudit({...auditFixture,contextConflict:true}),null);
assert.equal(ctx.siFinalAudit({...auditFixture,snapshot_at:undefined}).rows.length,0);
assert.equal(ctx.siFinalAudit({...auditFixture,result:{status:"live",home:1,away:2}}),null);

const briefFixture={...qGame,away_points:109,home_points:111,hist:{total:[[219,1],[221,2]],margin:[[-1,1],[2,2]]}};
const brief=ctx.siBriefing(briefFixture,{games:[]},mem,{games:{}},null,qNow);
assert.match(brief,/Resumen del análisis/);
assert.match(brief,/Spurs/);
assert.match(brief,/51,9%/);
assert.match(brief,/ganó 8 de sus últimos 10/);
assert.match(brief,/no calibradas/);
assert.doesNotMatch(brief,/resultado posterior/);
const oldBrief=ctx.siBriefing({...briefFixture,snapshot_at:undefined},{games:[]},mem,{games:{}},null,Date.parse("2026-12-15T05:00:00Z"));
assert.match(oldBrief,/No hay una proyección verificable/);
const archivedBrief=ctx.siBriefing({...briefFixture,snapshot_at:qStamp,result:{status:"final",home:200,away:50}},{games:[]},mem,{games:{}},{items:[{domain:"FUTURE_NEWS",observed:"2026-12-15T03:00:00Z",matches:[{id:"q"}]}]},Date.parse("2026-12-15T05:00:00Z"));
assert.match(archivedBrief,/Resumen del pronóstico original/);
assert.doesNotMatch(archivedBrief,/FUTURE_NEWS|200/);

// Regression: Portland vs Indiana, a sourced editorial scenario contrary to the mean.
const portland=ctx.siSelectWinReference(63.7,44.73,"away","away",true,true);
assert.equal(portland.kind,"market");
assert.equal(portland.value,44.73);
assert.equal(portland.balance,54.2);
assert.equal(portland.disagreement,true);
const unresolved=ctx.siSelectWinReference(63.7,44.73,"away","away",false,true);
assert.equal(unresolved.kind,"combined");
assert.equal(unresolved.value,54.2);
assert.equal(unresolved.conflict,true);
assert.equal(ctx.siSelectWinReference(38.5,73.74,"home","home",true,true).value,56.1);
assert.equal(ctx.siSelectWinReference(63.7,null,"away","away",true,false).kind,"model");
assert.equal(ctx.siSelectWinReference(null,44.73,"away","away",true,false).value,44.73);
assert.equal(ctx.siSelectWinReference(null,null,"away","away",true,false).value,null);

// The standalone mobile tracker is the same tracker as the desktop sidebar.
ctx.logo = n => "<i>"+n+"</i>";
const parlayGame={id:"parlay-a",date:"2026-12-17",tip:"2026-12-17T20:00:00Z",away:"Portland Trail Blazers",home:"Indiana Pacers"};
const parlayData={games:[parlayGame,{...parlayGame,id:"parlay-b",date:"2026-12-18"}]};
let parlayHtml=ctx.siParlayCard(parlayData,{games:{}},parlayGame.date,Date.parse("2026-12-17T18:00:00Z"),false,true);
assert.match(parlayHtml,/si-parlay-page/);
assert.match(parlayHtml,/id="si-parlay-date"/);
assert.match(parlayHtml,/value="2026-12-18"/);
assert.match(parlayHtml,/value="parlay-a"/);
assert.doesNotMatch(parlayHtml,/value="parlay-b"/);
parlayHtml=ctx.siParlayCard(parlayData,{games:{}},parlayGame.date,Date.parse("2026-12-17T18:00:00Z"),false);
assert.doesNotMatch(parlayHtml,/si-parlay-page|si-parlay-date/);
const finalParlayData={games:[{...parlayGame,result:{status:"final",home:115,away:100}}]};
assert.equal(ctx.siParlayLeg({game:"parlay-a",kind:"winner",side:"home"},finalParlayData,{games:{}},Date.now(),false).status,"Cumplido");
assert.equal(ctx.siParlayLeg({game:"parlay-a",kind:"totalUnder",side:"home",target:210.5},finalParlayData,{games:{}},Date.now(),false).status,"No cumplido");
assert.equal(ctx.siParlayLeg({game:"parlay-a",kind:"spread",side:"away",target:15},finalParlayData,{games:{}},Date.now(),false).status,"Empate");
assert.equal(ctx.siParlayLeg({game:"parlay-a",kind:"spread",side:"home",target:-15.5},finalParlayData,{games:{}},Date.now(),false).status,"No cumplido");
assert.equal(ctx.siParlayLeg({game:"parlay-a",kind:"spread",side:"away",target:null},finalParlayData,{games:{}},Date.now(),false).status,"Línea inválida");

// Live source regressions: actual provider clock format, aliases, stale/conflicting
// feeds and the secondary scoreboard's explicit game status.
assert.equal(ctx.canonicalTeam("UTAH"),"UTA");
assert.equal(ctx.siLiveElapsed("0.0 - 1st"),12);
assert.ok(Math.abs(ctx.siLiveElapsed("44.3 - 1st")-(12-44.3/60))<0.00001);
assert.equal(ctx.siLiveElapsed("5:30 - 3rd"),30.5);
assert.equal(ctx.siLiveElapsed("OT 2:30"),null);
const espnEvent={date:card.tip,competitions:[{date:card.tip,
 status:{type:{state:"in",name:"STATUS_IN_PROGRESS",completed:false},period:3,displayClock:"5:30"},
 competitors:[{homeAway:"away",score:"72",team:{abbreviation:"DET"}},{homeAway:"home",score:"75",team:{abbreviation:"IND"}}]}]};
const espn=ctx.espnSlateRecords({events:[espnEvent]},[card],card.date,checked-1000,checked);
assert.equal(espn[card.id].live.home,75);
assert.equal(espn[card.id].live.detail,"Q3 5:30");
assert.equal(espn[card.id].live.timestamp_kind,"observed");
assert.throws(()=>ctx.espnSlateRecords({events:[espnEvent]},[card],card.date,checked-181000,checked));
const late={...espn[card.id],live:{...espn[card.id].live,home:80,source_updated:new Date(checked).toISOString()}};
assert.equal(ctx.mergeSlate({games:{[card.id]:late}},{games:espn}).games[card.id].live.home,80);
espnEvent.competitions[0].status={type:{state:"post",name:"STATUS_FINAL",completed:true}};
const ended=ctx.espnSlateRecords({events:[espnEvent]},[card],card.date,checked,checked);
assert.equal(ended[card.id].result.status,"final");
espnEvent.competitions[0].status.type.name="STATUS_CANCELED";
assert.equal(Object.keys(ctx.espnSlateRecords({events:[espnEvent]},[card],card.date,checked,checked)).length,0);
assert.equal(ctx.siLiveScore({...card,context:espn[card.id]},checked+181000),null);
