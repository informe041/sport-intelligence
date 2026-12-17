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
