import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../cloudflare/worker.mjs',import.meta.url),'utf8');
test('no paid search, same-snapshot and strict IDs',()=>{
 assert.ok(!code.includes('tools:[{google_search:{}}]'));
 assert.ok(code.includes('report.sourceUpdated===report.auditSourceUpdated'));
 assert.ok(code.includes('rows.length!==ids.size'));
 assert.ok(code.includes('external_sources'));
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
