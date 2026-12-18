"use strict";
const SI_BASE="https://sport-intelligence-api.informe041.workers.dev";
const el=id=>document.getElementById(id);
function msg(t){el("message").textContent=t;}
const states={pending:"Solicitud pendiente de aprobación",approved:"Acceso aprobado",admin:"Administrador",denied:"Solicitud rechazada",suspended:"Acceso suspendido"};
let key=localStorage.getItem("si-device")||"",offset=0,account=null;
async function api(action,body,token=key){
 const r=await fetch(SI_BASE+"/members/"+action,{cache:"no-store",redirect:"error",method:body?"POST":"GET",headers:{...(token?{authorization:"Bearer "+token}:{}),"content-type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(18000)});
 if(!r.ok){
  const e=Error(({400:"Revisa el nombre, correo y WhatsApp con código de país.",401:"Correo o contraseña incorrectos.",403:"La sesión venció o fue revocada. Inicia sesión de nuevo.",409:"No se pudo registrar este correo. Si ya tienes cuenta, inicia sesión.",429:"Demasiados intentos. Espera 15 minutos."})[r.status]||"Servicio temporalmente no disponible.");
  e.status=r.status;throw e;
 }
 return r.json();
}
async function proof(email,password){
 const enc=new TextEncoder();
 const material=await crypto.subtle.importKey("raw",enc.encode(password.normalize("NFC")),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode("sport-intelligence/v1/"+email),iterations:600000,hash:"SHA-256"},material,256);
 return Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
}
function node(tag,label){const n=document.createElement(tag);n.textContent=label;return n;}
async function list(body){
 const out=await api("admin?offset="+offset,body);
 el("people").replaceChildren();
 if(!out.users.length)el("people").append(node("p","Sin solicitudes en esta página."));
 for(const u of out.users){
  const box=node("div","");box.className="member";
  box.append(node("b",u.alias),node("small",u.id+" · "+states[u.state]));
  if(u.email)box.append(node("small",u.email),node("small","WhatsApp · "+u.phone));
  for(const [state,label] of [["approved","Aprobar"],["denied","Rechazar"],["suspended","Suspender"]]){
   if(state===u.state||state==="suspended"&&u.state!=="approved")continue;
   const b=node("button",state==="approved"&&u.state==="suspended"?"Reactivar":label);
   b.onclick=()=>{if(confirm(label+" a "+u.alias+" ("+u.id+")?"))list({id:u.id,state}).catch(e=>msg(e.message));};
   box.append(b);
  }
  el("people").append(box);
 }
 el("prev").disabled=!offset;el("next").disabled=!out.more;
}
function mode(login){
 el("login").hidden=!login;el("register").hidden=login;
 el("signupTab").setAttribute("aria-pressed",String(!login));
 el("loginTab").setAttribute("aria-pressed",String(login));msg("");
}
el("loginTab").onclick=()=>mode(true);
el("signupTab").onclick=()=>mode(false);
function remember(token){localStorage.setItem("si-device",token);key=token;}
function clearSession(){key="";localStorage.removeItem("si-device");}
async function show(u,redirect=true){
 const allowed=["approved","admin"].includes(u.state);
 if(allowed&&redirect){location.replace("app.html");return;}
 account=u;
 msg("");el("visitor").hidden=el("login").hidden=el("legacyBox").hidden=el("register").hidden=true;
 el("registered").hidden=false;
 el("alias").textContent=u.alias;el("state").textContent=states[u.state];el("code").textContent=u.id;
 el("enter").hidden=!allowed;
 el("admin").hidden=u.state!=="admin";
 el("link").hidden=!u.legacy;
 if(u.state==="admin"){
  await list();
  if(location.hash==="#admin")el("admin").scrollIntoView({block:"start"});
 }
}
async function check(redirect){
 try{await show(await api("me"),redirect);}
 catch(e){
  if(e.status===403){clearSession();if(account){location.replace("./#login");return;}mode(true);}
  msg(e.message);
 }
}
el("link").onclick=()=>{
 el("register").hidden=false;el("submitRegistration").textContent="Guardar datos y vincular mi cuenta";
 el("register").elements.name.value=account.alias;
 el("register").elements.name.focus();
};
for(const action of ["register","login","legacy"]){
 el(action).onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget,button=f.querySelector("button");button.disabled=true;msg("Verificando…");
  try{
   if(action==="legacy"){
    const token=f.elements.key.value.trim(),user=await api("me",null,token);
    remember(token);f.reset();await show(user,false);if(user.legacy)el("link").click();return;
   }
   const email=f.elements.email.value.trim().toLowerCase(),password=f.elements.password.value;
   const signup=action==="register",body={email};
   if(signup){
    body.name=f.elements.name.value.trim();body.phone=f.elements.phone.value.trim();
    if(!/\S+\s+\S+/u.test(body.name))throw Error("Indica tu nombre y apellido.");
    if(!/^\+[1-9]\d{7,14}$/.test(body.phone.replace(/[ ().-]/g,"")))throw Error("Escribe tu WhatsApp con código de país, por ejemplo +58 412 123 4567.");
    if([...password].length<15)throw Error("Usa al menos 15 caracteres.");
    if(password!==f.elements.confirm.value)throw Error("Las contraseñas no coinciden.");
   }
   body.proof=await proof(email,password);
   const linking=signup&&account?.legacy;
   const {session,...user}=await api(linking?"link":action,body,linking?key:"");
   if(!session)throw Error("No se pudo crear la sesión.");
   remember(session);f.reset();await show(user);
  }catch(err){msg(err.message);el("message").scrollIntoView({block:"nearest"});}finally{button.disabled=false;}
 };
}
el("check").onclick=()=>check(true);
el("logout").onclick=async()=>{
 if(account?.legacy&&!confirm("Conserva tu clave anterior o vincula tu correo antes de salir. ¿Cerrar sesión?"))return;
 try{await api("logout",{});}catch(e){if(e.status!==403){msg("No se pudo cerrar la sesión en el servidor. Vuelve a intentarlo.");return;}}
 clearSession();history.replaceState(null,"","./#login");location.reload();
};
el("prev").onclick=()=>{offset=Math.max(0,offset-50);list().catch(e=>msg(e.message));};
el("next").onclick=()=>{offset+=50;list().catch(e=>msg(e.message));};
if(location.hash==="#login")mode(true);
if(key)check(!["#account","#admin"].includes(location.hash));
addEventListener("storage",e=>{if(e.key==="si-device")location.reload();});
addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
let schedule=[];
function paint(){
 const board=el("board");board.replaceChildren();
 for(const g of schedule.filter(x=>x.date===el("date").value)){
  const row=node("div","");row.className="match";
  const teams=node("div","");
  const score=g.result?.status==="final"?g.result:null;
  for(const side of ["away","home"]){
   const line=node("div","");line.className="club";
   const img=new Image();img.alt="";img.src="https://a.espncdn.com/i/teamlogos/nba/500/"+g[side+"_abbr"]+".png";
   img.onerror=()=>{img.onerror=null;img.src="assets/logo.svg";};
   line.append(img,node("span",g[side]),node("strong",score?.[side]??""));teams.append(line);
  }
  row.append(teams,node("small",score?"Final":Date.parse(g.tip)<Date.now()?"En espera de resultado":new Date(g.tip).toLocaleTimeString("es-VE",{timeZone:"America/Caracas",hour:"numeric",minute:"2-digit",hour12:true})));board.append(row);
 }
}
el("date").onchange=paint;
async function refresh(){
 try{
  const res=await fetch("jornada.json",{cache:"no-store"});const data=await res.json();
  schedule=data.games;const dates=[...new Set(schedule.map(g=>g.date))].sort();
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York"}).format(new Date());
  const day=el("date").value||dates.find(d=>d>=today)||dates.at(-1);
  el("date").replaceChildren(...dates.map(d=>new Option(d.split("-").reverse().join("/"),d,false,d===day)));
  paint();el("updated").textContent="Actualización · "+new Date(data.updated).toLocaleString("es-VE",{timeZone:"America/Caracas"});
 }catch{el("board").textContent="La jornada no está disponible en este momento.";}
}
refresh();setInterval(()=>{if(!document.hidden)refresh();},300000);
