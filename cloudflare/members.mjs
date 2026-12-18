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
 await db.prepare("CREATE TABLE IF NOT EXISTS si_members (id TEXT PRIMARY KEY, alias TEXT NOT NULL, credential TEXT UNIQUE NOT NULL, state TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL, updated INTEGER NOT NULL, bucket TEXT)").run();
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
  if(!/^[a-f0-9]{64}$/.test(token))return deny();
  await members(db);
  const hash=await digest(token);
  if(path==="/members/register"&&method==="POST"){
   if(Number(request.headers.get("content-length"))>1024)return deny();
   const {alias}=await request.json();
   if(typeof alias!=="string"||!/^([\p{L}\p{N} ._-]){2,40}$/u.test(alias.trim()))return reply({error:"alias"},400);
   const bucket=await digest("si-register-"+Math.floor(now/86400000)+(request.headers.get("cf-connecting-ip")||"local"));
   const id=crypto.randomUUID().replaceAll("-","").slice(0,16);
   await db.prepare("INSERT OR IGNORE INTO si_members(id,alias,credential,created,updated,bucket) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM si_members WHERE bucket=?)<10").bind(id,alias.trim(),hash,now,now,bucket,bucket).run();
  }
  const user=await db.prepare("SELECT id,alias,state FROM si_members WHERE credential=?").bind(hash).first();
  if(!user)return deny();
  if(path==="/members/me"||path==="/members/register")return reply(user);
  if(path==="/members/admin"){
   if(user.state!=="admin")return deny();
   if(method==="POST"){
    const {id,state}=await request.json();
    if(!["approved","denied","suspended"].includes(state)||!/^[a-f0-9]{16}$/.test(id))return deny();
    const r=await db.prepare("UPDATE si_members SET state=?,updated=? WHERE id=? AND state!='admin'").bind(state,now,id).run();
    if(!r.meta.changes)return deny();
   }
   const offset=Math.max(0,parseInt(url.searchParams.get("offset"),10)||0);
   const {results}=await db.prepare("SELECT id,alias,state,created FROM si_members WHERE state!='admin' ORDER BY created DESC LIMIT 51 OFFSET ?").bind(offset).all();
   return reply({users:results.slice(0,50),more:results.length>50});
  }
  if(!["approved","admin"].includes(user.state))return deny();
 }
 if(method!=="GET")return deny();
 if(path==="/report"){
  const day=url.searchParams.get("date")||new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return deny();
  const row=await db.prepare("SELECT payload FROM si_reports WHERE day=?").bind(day).first();
  return row?reply(JSON.parse(row.payload)):reply({day,status:"pending"},404);
 }
 if(!path.startsWith("/private/")||!assets.includes(name)||internal.has(name))return deny();
 return await privateAsset(db,name)||reply({error:"pending"},404);
}
