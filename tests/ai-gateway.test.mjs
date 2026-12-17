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
