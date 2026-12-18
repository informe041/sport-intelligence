// Generic, empty Web Push. No report, user name or player data goes to the push service.
const url64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const tokenPart=obj=>url64(new TextEncoder().encode(JSON.stringify(obj)));
export function endpoint(value){
 try{
  if(typeof value!=="string"||value.length>3000)return null;
  const u=new URL(value);
  if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.pathname.length<10)return null;
  if(!["web.push.apple.com","fcm.googleapis.com","updates.push.services.mozilla.com"].includes(u.hostname))return null;
  if(u.hostname==="fcm.googleapis.com"&&!/^\/fcm\/send\//.test(u.pathname))return null;
  return u.href;
 }catch{return null;}
}
async function setup(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS si_devices (session TEXT PRIMARY KEY, url TEXT UNIQUE, since INTEGER, last INTEGER)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS si_vapid (id INTEGER PRIMARY KEY, secret TEXT, public TEXT)").run();
}
async function keys(db){
 let pair=await db.prepare("SELECT * FROM si_vapid WHERE id=?").bind(1).first();
 if(!pair){
  const k=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const pub=url64(await crypto.subtle.exportKey("raw",k.publicKey));
  const priv=JSON.stringify(await crypto.subtle.exportKey("jwk",k.privateKey));
  await db.prepare("INSERT OR IGNORE INTO si_vapid VALUES(1,?,?)").bind(priv,pub).run();
  pair=await db.prepare("SELECT * FROM si_vapid WHERE id=?").bind(1).first();
 }
 return pair;
}
export async function subscribe(db,hash,request){
 await setup(db);
 if(request.method==="GET"){
  const saved=await db.prepare("SELECT since FROM si_devices WHERE session=?").bind(hash).first();
  return {key:(await keys(db)).public,active:!!saved};
 }
 const payload=await request.json();
 if(payload.disable===true){
  await db.prepare("DELETE FROM si_devices WHERE session=?").bind(hash).run();
  return {active:false};
 }
 const url=endpoint(payload.endpoint);
 if(!url||payload.key!==(await keys(db)).public)return {error:"invalid_subscription"};
 const now=Date.now();
 await db.prepare("INSERT OR REPLACE INTO si_devices VALUES(?,?,?,?)").bind(hash,url,now,now).run();
 return {active:true};
}
export async function deliver(db,stamp,send=fetch,now=Date.now()){
 if(!Number.isFinite(stamp)||stamp>now||now-stamp>3600000)return;
 await setup(db);
 // Sessions expire on sign-out and suspension. Never notify revoked devices.
 const {results}=await db.prepare(`SELECT d.session,d.url FROM si_devices d
 JOIN si_sessions s ON s.hash=d.session JOIN si_members m ON s.member=m.id
 WHERE m.state IN ('approved','admin') AND s.expires>? AND d.last<? ORDER BY d.last LIMIT 20`).bind(now,stamp).all();
 if(!results.length)return;
 const pair=await keys(db);
 const privateKey=await crypto.subtle.importKey("jwk",JSON.parse(pair.secret),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 for(const row of results){
  const url=endpoint(row.url);
  if(!url)continue;
  const aud=new URL(url).origin;
  const data=tokenPart({typ:"JWT",alg:"ES256"})+"."+tokenPart({aud,exp:Math.floor(now/1000)+3600,sub:"https://informe041.github.io/sport-intelligence/"});
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},privateKey,new TextEncoder().encode(data));
  const claim=await db.prepare("UPDATE si_devices SET last=? WHERE session=? AND last<?").bind(stamp,row.session,stamp).run();
  if(!claim.meta.changes)continue;
  try{
   const r=await send(url,{method:"POST",body:new Uint8Array(0),redirect:"error",signal:AbortSignal.timeout(5000),headers:{
    Authorization:"vapid t="+data+"."+url64(signature)+", k="+pair.public,TTL:"1800",Topic:"si-nba-update"}});
   if([404,410].includes(r.status))await db.prepare("DELETE FROM si_devices WHERE session=? AND url=?").bind(row.session,url).run();
   else if(!r.ok)console.warn("SI push",r.status);
  }catch{console.warn("SI push delivery unavailable");}
 }
}
