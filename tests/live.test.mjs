import test from "node:test";
import assert from "node:assert/strict";
import {liveDay,liveScoreboard} from "../cloudflare/live.mjs";
const now=()=>Date.parse("2026-12-19T00:37:00Z");
test("date validation restricts upstream queries",()=>{
 assert.equal(liveDay("2026-12-18",now()),"2026-12-18");
 for(const value of ["2026-02-30","2027-12-18","../private","https://example.com"])assert.equal(liveDay(value,now()),null);
});
test("public scoreboard backup only transmits scores, clock and teams",async()=>{
 const value=await liveScoreboard("2026-12-18",{now,fetcher:async url=>{
  assert.equal(url,"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261218");
  return Response.json({events:[{date:"2026-12-19T00:00Z",odds:"omit",competitions:[{date:"2026-12-19T00:00Z",status:{type:{state:"in"}},competitors:[{homeAway:"home",score:"25",team:{abbreviation:"CHA",other:"omit"}}]}]}]},{headers:{age:"10"}});
 }});
 assert.equal(value.observed,now()-10000);
 assert.equal(value.payload.events[0].competitions[0].competitors[0].score,"25");
 assert.equal(value.payload.events[0].odds,undefined);
 assert.equal(value.payload.events[0].competitions[0].competitors[0].team.other,undefined);
});
test("rejects non-JSON, stale and upstream error",async()=>{
 for(const response of [new Response("<html>challenge</html>"),Response.json({events:[]},{headers:{age:"121"}}),new Response("",{status:403})])
  await assert.rejects(liveScoreboard("2026-12-18",{now,fetcher:async()=>response}));
});
