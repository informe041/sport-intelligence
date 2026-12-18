"use strict";
const SI_BASE="https://sport-intelligence-api.informe041.workers.dev";
const el=id=>document.getElementById(id);
const msg=t=>el("message").textContent=t;
const states={pending:"Solicitud pendiente de aprobación",approved:"Acceso aprobado",admin:"Administrador",denied:"Solicitud rechazada",suspended:"Acceso suspendido"};
let key=localStorage.getItem("si-device")||"",offset=0;
async function api(action,body,token=key){
 const r=await fetch(SI_BASE+"/members/"+action,{cache:"no-store",method:body?"POST":"GET",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error(r.status===400?"Usa letras, números, espacios o guiones en el alias.":r.status===403?"Acceso no autorizado. Revisa tu clave o vuelve a intentarlo más tarde.":"Servicio temporalmente no disponible.");
 return r.json();
}
function node(tag,label){const n=document.createElement(tag);n.textContent=label;return n;}
async function list(body){
 const out=await api("admin?offset="+offset,body);
 el("people").replaceChildren();
 if(!out.users.length)el("people").append(node("p","Sin solicitudes en esta página."));
 for(const u of out.users){
  const box=node("div","");box.className="member";
  box.append(node("b",u.alias),node("small",u.id+" · "+states[u.state]));
  for(const [state,label] of [["approved","Aprobar"],["denied","Rechazar"],["suspended","Suspender"]]){
   if(state===u.state||state==="suspended"&&u.state!=="approved")continue;
   const b=node("button",label);
   b.onclick=()=>{if(confirm(label+" a "+u.alias+" ("+u.id+")?"))list({id:u.id,state}).catch(e=>msg(e.message));};
   box.append(b);
  }
  el("people").append(box);
 }
 el("prev").disabled=!offset;el("next").disabled=!out.more;
}
async function show(u){
 msg("");el("visitor").hidden=true;el("registered").hidden=false;
 el("alias").textContent=u.alias;el("state").textContent=states[u.state];el("code").textContent=u.id;
 el("enter").hidden=!["admin","approved"].includes(u.state);
 el("admin").hidden=u.state!=="admin";
 if(u.state==="admin")await list();
}
async function check(){
 try{await show(await api("me"));}
 catch(e){el("enter").hidden=el("admin").hidden=true;msg(e.message);}
}
for(const action of ["register","login"]){
 el(action).onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget,button=f.querySelector("button");button.disabled=true;
  try{
   const signup=action==="register";
   const token=signup?Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join(""):f.elements.key.value.trim();
   const u=await api(signup?"register":"me",signup?{alias:f.elements.alias.value}:null,token);
   localStorage.setItem("si-device",token);key=token;f.reset();await show(u);
  }catch(err){msg(err.message);}finally{button.disabled=false;}
 };
}
el("check").onclick=check;
el("logout").onclick=()=>{if(confirm("Guarda tu clave privada antes de salir. ¿Cerrar sesión en este dispositivo?")){localStorage.removeItem("si-device");location.reload();}};
el("copy").onclick=async()=>{try{await navigator.clipboard.writeText(key);msg("Clave copiada. Guárdala en privado.");}catch{const b=el("backup");b.hidden=false;b.value=key;b.select();msg("Copia la clave seleccionada.");}};
el("prev").onclick=()=>{offset=Math.max(0,offset-50);list().catch(e=>msg(e.message));};
el("next").onclick=()=>{offset+=50;list().catch(e=>msg(e.message));};
if(key)check();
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
