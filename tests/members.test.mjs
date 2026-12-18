import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {memberRoute,publisher} from "../cloudflare/members.mjs";
const db=new DatabaseSync(":memory:");
const DB={
 prepare(sql){
  function bind(...args){
   const st=db.prepare(sql);
   return {first:()=>st.get(...args),run:()=>({meta:st.run(...args)}),all:()=>({results:st.all(...args)})};
  }
  return {bind,run:()=>bind().run()};
 },
 batch(ops){
  db.exec("BEGIN");
  try{const results=ops.map(op=>op.run());db.exec("COMMIT");return results;}
  catch(e){db.exec("ROLLBACK");throw e;}
 }
};
const call=(path,token,body)=>memberRoute(new Request("https://test/"+path,{method:body?"POST":"GET",headers:token?{authorization:"Bearer "+token}:{},body:body&&JSON.stringify(body)}),{DB});
const profile=(name,email)=>({name,email,phone:"+58 412 123 4567",proof:"a".repeat(64)});
const register=async body=>(await call("members/register",null,body)).json();
const me=token=>call("members/me",token);
test("Pending registration, authorization, suspension and reactivation",async()=>{
 const admin=await register(profile("Test Owner","owner@example.org"));
 const b=await register({...profile("Test User","VIEWER@example.org"),state:"admin"});
 assert.equal(admin.state,"pending");assert.equal(b.state,"pending");
 for(const p of ["report","private/data.json","members/admin","publish/ledger.json","owner"])assert.equal((await call(p,b.session)).status,403);
 db.prepare("UPDATE si_members SET state='admin' WHERE id=?").run(admin.id);
 const decide=state=>call("members/admin",admin.session,{id:b.id,state});
 assert.equal((await decide("admin")).status,403);
 const list=await (await decide("approved")).json();
 assert.equal(list.users[0].state,"approved");assert.equal(list.users[0].phone,"+584121234567");
 assert.equal(list.users[0].email,"viewer@example.org");
 assert.doesNotMatch(JSON.stringify(list),/credential|verifier|proof|session|salt/);
 assert.equal((await call("private/ledger.json",b.session)).status,403);
 assert.equal((await call("private/data.json",b.session)).status,404);
 const login=()=>call("members/login",null,{email:"viewer@example.org",proof:"a".repeat(64)});
 const signed=await (await login()).json();
 assert.equal(signed.id,b.id);assert.notEqual(signed.session,b.session);
 await decide("suspended");
 for(const t of [b.session,signed.session])assert.equal((await me(t)).status,403);
 const blocked=await (await login()).json();
 assert.equal(blocked.state,"suspended");
 assert.equal((await call("private/data.json",blocked.session)).status,403);
 await decide("approved");
 assert.equal((await (await me(blocked.session)).json()).state,"approved");
 assert.equal((await call("members/admin",blocked.session)).status,403);
 await call("members/logout",blocked.session,{});
 assert.equal((await me(blocked.session)).status,403);
 assert.equal(await publisher("invalid.token.here",true),false);
});
test("Invalid profile, duplicate email, wrong password and expiration",async()=>{
 const p=profile("Prueba Cuenta","new@example.org");
 for(const override of [{name:"Alias"},{name:"<script> Example"},{phone:"0"},{email:"invalid"},{proof:""}]){
  assert.equal((await call("members/register",null,{...p,...override})).status,400);
 }
 const u=await register(p);
 assert.equal((await call("members/register",null,{...p,email:"NEW@example.org"})).status,409);
 assert.equal((await call("members/login",null,{...p,proof:"b".repeat(64)})).status,401);
 db.exec("UPDATE si_sessions SET expires=0");
 assert.equal((await me(u.session)).status,403);
 assert.equal(db.prepare("SELECT count(*) AS n FROM si_members WHERE alias='Prueba Cuenta'").get().n,1);
});
test("Legacy upgrade preserves identity, invalidates old key and keeps approvals",async()=>{
 const key="f".repeat(64);
 const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))).toString("hex");
 db.prepare("INSERT INTO si_members VALUES(?,?,?,'approved',1,1,NULL)").run("000000000000abce","Legacy",hash);
 assert.equal((await (await me(key)).json()).legacy,true);
 const newUser=await (await call("members/link",key,profile("Cuenta Anterior","linked@example.org"))).json();
 assert.equal(newUser.id,"000000000000abce");assert.equal(newUser.state,"approved");
 assert.equal((await me(key)).status,403);
 assert.equal((await me(newUser.session)).status,200);
});
test("Repeated sign-in attempts are limited",async()=>{
 const login=()=>call("members/login",null,profile("Non Member","throttle@example.org"));
 for(let i=0;i<12;i++)assert.equal((await login()).status,401);
 assert.equal((await login()).status,429);
});

import {deliver,endpoint} from "../cloudflare/notices.mjs";
test("push opt-in: approved sessions, controlled origins, no duplicates or revoked devices",async()=>{
 for(const url of ["https://localhost/internals","https://web.push.apple.com.bad.test/abcdef123456789","https://fcm.googleapis.com/not-push","http://web.push.apple.com/aaaaaaaaaaaa"])assert.equal(endpoint(url),null);
 const b=await register(profile("Test Notices","notices@example.org"));
 assert.equal((await call("members/notices",b.session)).status,403);
 db.prepare("UPDATE si_members SET state='approved' WHERE id=?").run(b.id);
 const {key}=await (await call("members/notices",b.session)).json();
 assert.ok(key);
 assert.equal((await call("members/notices",b.session,{endpoint:"https://example.org",key})).status,400);
 const url="https://web.push.apple.com/test_subscription_fixture";
 assert.equal((await call("members/notices",b.session,{endpoint:url,key})).status,200);
 const now=Date.now()+5000;
 let count=0;
 const send=async(u,q)=>{assert.equal(u,url);assert.equal(q.body.length,0);assert.match(q.headers.Authorization,/^vapid t=/);count++;return new Response(null,{status:201});};
 await deliver(DB,now,send,now);
 await deliver(DB,now,send,now);
 assert.equal(count,1);
 await call("members/logout",b.session,{});
 await deliver(DB,now+1,send,now+1);
 assert.equal(count,1);
});
