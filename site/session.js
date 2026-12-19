"use strict";
(async()=>{
 const base="https://sport-intelligence-api.informe041.workers.dev";
 const token=localStorage.getItem("si-device");
 const exit=()=>location.replace("./#account");
 if(!token)return exit();
 const auth=async(path,options={})=>{
  const {allowUnavailable,...requestOptions}=options;
  const r=await fetch(base+path,{...requestOptions,headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error"});
  if(!allowUnavailable&&(r.status===403||r.status===401))exit();
  return r;
 };
 try{
  const me=async()=>{const r=await auth("/members/me",{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();return r.json();};
  const u=await me();
  if(!["approved","admin"].includes(u.state))return exit();
  window.siAccountId=u.id;
  window.siPrivate=auth;
  document.getElementById("si-account").textContent=u.state==="admin"?"Administrar":"Mi acceso";
  if(u.state==="admin"){
   const adminLink=document.getElementById("si-account");
   adminLink.href="./#admin";adminLink.setAttribute("aria-label","Administración de usuarios");
  }
  const verify=async()=>{try{if(localStorage.getItem("si-device")!==token||!["admin","approved"].includes((await me()).state))exit();}catch{exit();}};
  addEventListener("storage",e=>{if(e.key==="si-device")exit();});
  addEventListener("pageshow",e=>{if(e.persisted)verify();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)verify();});
  setInterval(()=>{if(!document.hidden)verify();},60000);
  for(const tag of document.querySelectorAll("script[data-member]")){
   await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=tag.dataset.member;s.onload=resolve;s.onerror=reject;document.head.append(s);});
  }
  document.body.hidden=false;
 }catch{exit();}
})();
