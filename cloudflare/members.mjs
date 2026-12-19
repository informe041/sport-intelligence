import {liveDay,liveScoreboard} from "./live.mjs";
import {subscribe} from "./notices.mjs";
// Opaque, randomly generated device credentials. Only their digest is retained.
const origin="https://informe041.github.io";
const issuer="https://token.actions.githubusercontent.com";
const repo="informe041/sport-intelligence";
const audience="https://sport-intelligence-api.informe041.workers.dev/publish";
const headers={"access-control-allow-origin":origin,"cache-control":"private, no-store",
 "access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"Authorization, Content-Type","x-content-type-options":"nosniff"};
const reply=(v,status=200)=>Response.json(v,{status,headers});
const bytes=s=>new TextEncoder().encode(s);
const un64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes(s))),b=>b.toString(16).padStart(2,"0")).join("");
const assets=["data.json","context.json","memory.json","pick-history.json","postgame.json","news.json","ledger.json","odds-usage.json"];
const internal=new Set(["ledger.json","odds-usage.json"]);
export async function publisher(token,admin=false,trace={}){
 trace.stage='claims';
 try{
  const parts=token.split(".");
  if(parts.length!==3)return false;
  const [h,p,s]=parts,decode=x=>JSON.parse(new TextDecoder().decode(un64(x)));
  const head=decode(h),v=decode(p),now=Date.now()/1000;
  const workflow=admin?"owner":"update";
  if(head.alg!=="RS256"||v.iss!==issuer||v.aud!==audience||!(v.exp>now&&v.nbf<=now+30&&v.iat<=now+30)||
    v.repository!==repo||String(v.repository_id)!=="1494715274"||v.ref!=="refs/heads/main"||
    v.workflow_ref!==repo+"/.github/workflows/"+workflow+".yml@refs/heads/main"||
    !["push","schedule","workflow_dispatch"].includes(v.event_name)||
    (admin&&(v.event_name!=="workflow_dispatch"||String(v.actor_id)!==String(v.repository_owner_id))))return false;
  trace.stage="keys";
  const keys=await (await fetch(issuer+"/.well-known/jwks",{headers:{"User-Agent":"SportIntelligence/1"},cf:{cacheTtl:180}})).json();
  trace.stage="key";
  const key=keys.keys.find(k=>k.kid===head.kid&&k.kty==="RSA");
  if(!key)return false;
  trace.stage="import";
  const pub=await crypto.subtle.importKey("jwk",key,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  trace.stage="signature";
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5",pub,un64(s),bytes(h+"."+p));
 }catch{return false;}
}
async function members(db){
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS si_members (id TEXT PRIMARY KEY, alias TEXT NOT NULL, credential TEXT UNIQUE NOT NULL, state TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL, updated INTEGER NOT NULL, bucket TEXT)"),
  db.prepare("CREATE TABLE IF NOT EXISTS si_profiles (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, salt TEXT NOT NULL, verifier TEXT NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS si_sessions (hash TEXT PRIMARY KEY, member TEXT NOT NULL, expires INTEGER NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS si_throttle (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)")
 ]);
}
const isKey=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const randomKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const sessionLifetime=30*86400000;
async function identify(db,hash,now){
 const user=await db.prepare(`SELECT id,alias,state FROM si_members WHERE id=(
  SELECT member FROM si_sessions WHERE hash=? AND expires>?)`).bind(hash,now).first();
 if(user)return user;
 const old=await db.prepare("SELECT id,alias,state FROM si_members WHERE credential=?").bind(hash).first();
 return old?{...old,legacy:true}:null;
}
async function limited(db,scope,value,max,now){
 const window=900000;
 const bucket=await digest(scope+":"+Math.floor(now/window)+":"+value);
 const r=await db.prepare(`INSERT INTO si_throttle VALUES(?,1,?)
 ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`).bind(bucket,now+window,max).run();
 return !r.meta.changes;
}
async function authenticate(request,db,path,token,now){
 const invalid=()=>reply({error:"invalid"},400);
 const denied=()=>reply({error:"credentials"},401);
 const throttle=()=>reply({error:"retry"},429);
 if(request.method!=="POST"||Number(request.headers.get("content-length"))>2048)return invalid();
 let data;
 try{data=await request.json();}catch{return invalid();}
 const email=typeof data?.email==="string"?data.email.trim().toLowerCase():"";
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!isKey(data.proof))return invalid();
 const login=path==="/members/login",link=path==="/members/link";
 const ip=request.headers.get("cf-connecting-ip")||"local";
 if(await limited(db,login?"sign-in":"register",ip,login?40:10,now))return throttle();
 if(login&&await limited(db,"account",email,12,now))return throttle();
 const session=randomKey(),hash=await digest(session);
 const remember=(id)=>db.prepare("INSERT INTO si_sessions VALUES(?,?,?)").bind(hash,id,now+sessionLifetime);
 const clean=[db.prepare("DELETE FROM si_sessions WHERE expires<=?").bind(now),db.prepare("DELETE FROM si_throttle WHERE expires<=?").bind(now)];
 if(login){
  const account=await db.prepare("SELECT id,salt,verifier FROM si_profiles WHERE email=?").bind(email).first();
  const candidate=await digest((account?.salt||randomKey())+data.proof);
  let diff=0;
  const expected=account?.verifier||randomKey();
  for(let i=0;i<64;i++)diff|=candidate.charCodeAt(i)^expected.charCodeAt(i);
  if(!account||diff)return denied();
  await db.batch([...clean,remember(account.id)]);
 }else{
  const name=typeof data.name==="string"?data.name.trim().replace(/\s+/g," "):"";
  const phone=typeof data.phone==="string"?data.phone.replace(/[ ().-]/g,""):"";
  if(name.length>90||!/^\p{L}[\p{L}\p{M}’'.-]*( \p{L}[\p{L}\p{M}’'.-]*)+$/u.test(name)||!/^\+[1-9]\d{7,14}$/.test(phone))return invalid();
  const old=link&&isKey(token)?await identify(db,await digest(token),now):null;
  if(link&&!old?.legacy)return denied();
  const id=old?.id||crypto.randomUUID().replaceAll("-","").slice(0,16);
  const salt=randomKey(),verifier=await digest(salt+data.proof);
  const member=link?db.prepare("UPDATE si_members SET alias=?,credential=?,updated=? WHERE id=?").bind(name,"linked:"+id,now,id):
    db.prepare("INSERT INTO si_members(id,alias,credential,created,updated) VALUES(?,?,?,?,?)").bind(id,name,"linked:"+id,now,now);
  try{
   await db.batch([...clean,member,db.prepare("INSERT INTO si_profiles VALUES(?,?,?,?,?)").bind(id,email,phone,salt,verifier),remember(id)]);
  }catch(e){
   if(String(e).includes("UNIQUE constraint failed"))return reply({error:"unavailable"},409);
   throw e;
  }
 }
 return reply({...await identify(db,hash,now),session});
}
async function archive(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS si_archive (name TEXT, part INTEGER, body BLOB NOT NULL, PRIMARY KEY(name,part))").run();
}
export async function privateAsset(db,name){
 await archive(db);
 const {results}=await db.prepare("SELECT body FROM si_archive WHERE name=? ORDER BY part").bind(name).all();
 if(!results.length)return null;
 const stream=new Blob(results.map(x=>new Uint8Array(x.body))).stream().pipeThrough(new DecompressionStream("gzip"));
 return new Response(stream,{headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});
}
export async function memberRoute(request,env){
 const url=new URL(request.url),path=url.pathname,db=env.DB,method=request.method;
 if(!/^\/(members|private|publish|owner|report)(\/|$)/.test(path))return null;
 if(method==="OPTIONS")return new Response(null,{status:204,headers});
 const token=(request.headers.get("authorization")||"").match(/^Bearer (\S+)$/)?.[1]||"";
 const name=path.split("/")[2],now=Date.now();
 const deny=()=>reply({error:"access_denied"},403);
 if(path==="/owner"){
  if(method!=="POST"||!await publisher(token,true))return deny();
  await members(db);
  const {id}=await request.json();
  if(!/^[a-f0-9]{16}$/.test(id))return deny();
  const r=await db.prepare("UPDATE si_members SET state='admin',updated=? WHERE id=? AND state IN ('pending','approved') AND NOT EXISTS (SELECT 1 FROM si_members WHERE state='admin')").bind(now,id).run();
  return r.meta.changes===1?reply({ok:true}):deny();
 }
 const ci=path.startsWith("/publish/")||path==="/report"&&token.includes(".");
 const trace={};
 if(ci&&!await publisher(token,false,trace))return reply({error:"access_denied",stage:trace.stage},403);
 if(path.startsWith("/publish/")){
  if(!assets.includes(name))return deny();
  if(method==="GET")return await privateAsset(db,name)||reply({missing:true},404);
  if(method!=="POST")return deny();
  const body=await request.arrayBuffer();
  if(body.byteLength<10||body.byteLength>12000000||new Uint8Array(body)[0]!==31)return reply({error:"size"},400);
  await archive(db);
  const ops=[db.prepare("DELETE FROM si_archive WHERE name=?").bind(name)];
  for(let i=0;i<body.byteLength;i+=400000)ops.push(db.prepare("INSERT INTO si_archive(name,part,body) VALUES(?,?,?)").bind(name,i/400000,body.slice(i,i+400000)));
  await db.batch(ops);
  return reply({ok:true});
 }
 if(!ci){
  const signup=["/members/register","/members/login","/members/link"].includes(path);
  if(!signup&&!isKey(token))return deny();
  if(path.startsWith("/members/"))await members(db);
  if(signup)return authenticate(request,db,path,token,now);
  const hash=await digest(token);
  const user=await identify(db,hash,now);
  if(!user)return deny();
  if(path==="/members/logout"&&method==="POST"){
   await db.prepare("DELETE FROM si_sessions WHERE hash=?").bind(hash).run();
   return reply({ok:true});
  }
  if(path==="/members/me")return reply(user);
  if(path==="/members/admin"){
   if(user.state!=="admin")return deny();
   if(method==="POST"){
    const {id,state}=await request.json();
    if(!["approved","denied","suspended"].includes(state)||!/^[a-f0-9]{16}$/.test(id))return deny();
    const [r]=await db.batch([
     db.prepare("UPDATE si_members SET state=?,updated=? WHERE id=? AND state!='admin'").bind(state,now,id),
     db.prepare("DELETE FROM si_sessions WHERE member=? AND EXISTS(SELECT 1 FROM si_members WHERE id=? AND state IN ('suspended','denied'))").bind(id,id)
    ]);
    if(!r.meta.changes)return deny();
   }
   const offset=Math.max(0,parseInt(url.searchParams.get("offset"),10)||0);
   const {results}=await db.prepare("SELECT m.id,alias,state,created,email,phone FROM si_members m LEFT JOIN si_profiles p ON m.id=p.id WHERE state!='admin' ORDER BY created DESC LIMIT 51 OFFSET ?").bind(offset).all();
   return reply({users:results.slice(0,50),more:results.length>50});
  }
  if(!["approved","admin"].includes(user.state))return deny();
  if(path==="/members/notices"&&["GET","POST"].includes(method)){
   if(user.legacy)return reply({error:"session_required"},409);
   const value=await subscribe(db,hash,request);
   return reply(value,value.error?400:200);
  }
 }
 if(method!=="GET")return deny();
 if(path==="/private/live"){
  const day=liveDay(url.searchParams.get("date"),now);
  if(!day)return reply({error:"invalid_date"},400);
  try{return reply(await liveScoreboard(day));}catch{return reply({error:"scoreboard_unavailable"},503);}
 }
 if(path==="/report"){
  const day=url.searchParams.get("date")||new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return deny();
  const row=await db.prepare("SELECT payload FROM si_reports WHERE day=?").bind(day).first();
  return row?reply(JSON.parse(row.payload)):reply({day,status:"pending"},404);
 }
 if(!path.startsWith("/private/")||!assets.includes(name)||internal.has(name))return deny();
 return await privateAsset(db,name)||reply({error:"pending"},404);
}
