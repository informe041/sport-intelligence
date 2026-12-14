/* Optional direct official NBA report scan. No proxy or credentials.
 * A blocked browser request leaves the last published official snapshot intact. */
const NBA_REPORT_INDEX="https://www.nba.com/players/injury-report";
const REPORT_PDF_JS="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";
const REPORT_RX=/https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})_(\d{2})(AM|PM)\.pdf/g;
const REPORT_STATES=["Out","Doubtful","Questionable","Probable","Available"];
function reportInstant(day,h,m,ampm) {
  const hour=Number(h)%12+(ampm==="PM"?12:0);
  const target=day+" "+String(hour).padStart(2,"0")+":"+m;
  const base=Date.parse(day+"T"+String(hour).padStart(2,"0")+":"+m+":00Z");
  const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  for(const offset of [4,5]){
    const t=base+offset*3600000,p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));
    if(p.year+"-"+p.month+"-"+p.day+" "+p.hour+":"+p.minute===target)return t;
  }
  return NaN;
}
function reportLinks(html,now=Date.now()){
  const links=[];
  for(const m of html.matchAll(REPORT_RX)){
    if(Number(m[2])<1||Number(m[2])>12||Number(m[3])>59)continue;
    const stamp=reportInstant(m[1],m[2],m[3],m[4]);
    if(Number.isFinite(stamp)&&stamp<=now&&now-stamp<=36*3600000)links.push({url:m[0],stamp});
  }
  return [...new Map(links.map(x=>[x.stamp,x])).values()].sort((a,b)=>b.stamp-a.stamp);
}
function pdfRows(items){
  const rows=[];
  for(const i of items){
    if(!i.str?.trim()||!Array.isArray(i.transform))continue;
    const x=i.transform[4],y=i.transform[5];
    let row=rows.find(r=>Math.abs(r.y-y)<2);
    if(!row){row={y,items:[]};rows.push(row);}
    row.items.push({x,width:i.width||0,text:i.str.trim()});
  }
  return rows.sort((a,b)=>b.y-a.y).map(r=>{
    let line="",end=null;
    for(const i of r.items.sort((a,b)=>a.x-b.x)){
      if(end!==null)line+=i.x-end>7?"   ":" ";
      line+=i.text;end=i.x+i.width;
    }
    return line;
  });
}
function personKey(n){
  n=String(n||"");
  if(n.includes(",")){const [last,...first]=n.split(",");n=first.join(" ")+" "+last;}
  return n.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").trim().replace(/\s+/g," ");
}
function importantPlayers(card,clubs){
  const key=[];
  for(const side of ["away","home"]){
    const known=new Map();
    for(const p of card.players||[]){if(!p.name)continue;known.set(personKey(p.name),p);}
    const rotation=card[side+"_rotation"];
    for(const p of rotation?.players||[]){
      if(p.name&&(p.pos||Number(p.minutes)>=20))known.set(personKey(p.name),p);
    }
    for(const row of clubs[side]?.players||[]){
      const p=known.get(personKey(row.name));
      if(p&&row.status!=="Available")key.push({name:row.name,status:row.status,side,minutes:p.minutes??null});
    }
  }
  return key;
}
function parseReportRows(lines,cards,stamp,url,observed){
  const text=lines.join("\n");
  const head=text.match(/Injury Report:\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})\s*([AP]M)/i);
  if(!head)throw Error("Sin encabezado oficial");
  const year=head[3].length===2?"20"+head[3]:head[3];
  const day=year+"-"+head[1].padStart(2,"0")+"-"+head[2].padStart(2,"0");
  if(reportInstant(day,head[4],head[5],head[6].toUpperCase())!==stamp)throw Error("Hora de reporte no coincide");
  const result={}, teams=new Map();
  for(const g of cards){
    if(Date.parse(g.tip)<=observed)continue;
    const match=code(g.away)+"@"+code(g.home);
    teams.set(g.date+"|"+match+"|"+g.away,{g,side:"away"});
    teams.set(g.date+"|"+match+"|"+g.home,{g,side:"home"});
  }
  let date=null,match=null,current=null;
  for(const line of lines){
    const parts=line.trim().split(/\s{2,}/);
    if(/^(Injury Report:|Page |Game Date)/i.test(parts[0]||""))continue;
    for(const part of parts){
      const d=part.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if(d){date=d[3]+"-"+d[1].padStart(2,"0")+"-"+d[2].padStart(2,"0");match=null;current=null;}
      else if(/^[A-Z]{2,3}@[A-Z]{2,3}$/.test(part)){match=part;current=null;}
      else if(teams.has(date+"|"+match+"|"+(part==="Los Angeles Clippers"?"LA Clippers":part))){
        current=teams.get(date+"|"+match+"|"+(part==="Los Angeles Clippers"?"LA Clippers":part));
        const g=current.g;
        const record=result[g.id]||={date:g.date,tip:g.tip,home:g.home,away:g.away,
          injuries:{report:new Date(stamp).toISOString(),observed:new Date(observed).toISOString(),url,clubs:{},key_players:[]}};
        record.injuries.clubs[current.side]||={status:"listed",players:[]};
      } else if(Object.keys(names).includes(part)||part==="Los Angeles Clippers"){current=null;}
    }
    if(!current)continue;
    const group=result[current.g.id].injuries.clubs[current.side];
    if(/NOT YET SUBMITTED/i.test(line))group.status="not_submitted";
    else if(/NOTHING TO REPORT/i.test(line))group.status="nothing_reported";
    const idx=parts.findIndex(p=>REPORT_STATES.includes(p));
    if(idx>0&&parts[idx-1].includes(",")){
      const row={name:parts[idx-1],status:parts[idx],reason:parts.slice(idx+1).join(" ").slice(0,300)};
      if(!group.players.some(p=>p.name===row.name))group.players.push(row);
    }
  }
  // A partially parsed listed section is not treated as an empty report.
  for(const [id,entry] of Object.entries(result)){
    for(const [side,group] of Object.entries(entry.injuries.clubs)){
      if(group.status==="listed"&&!group.players.length)delete entry.injuries.clubs[side];
    }
    if(!Object.keys(entry.injuries.clubs).length){delete result[id];continue;}
    entry.injuries.key_players=importantPlayers(cards.find(g=>g.id===id),entry.injuries.clubs);
  }
  return result;
}
function reportChanges(previous,next,observed){
  if(!previous)return [];
  const changes=[];
  for(const side of ["away","home"]){
    const old=new Map((previous.clubs?.[side]?.players||[]).map(p=>[personKey(p.name),p.status]));
    for(const p of next.clubs?.[side]?.players||[]){
      if(old.get(personKey(p.name))!==p.status)changes.push({side,name:p.name,before:old.get(personKey(p.name))||"No listado",after:p.status,observed});
    }
  }
  return changes;
}
async function scanOfficial(cards,signal){
  const index=await fetch(NBA_REPORT_INDEX,{cache:"no-store",credentials:"omit",signal});
  if(!index.ok)throw Error("Índice NBA no disponible");
  const links=reportLinks(await index.text());
  if(!links.length)throw Error("Sin enlaces recientes");
  const link=links[0];
  const response=await fetch(link.url,{cache:"no-store",credentials:"omit",signal});
  if(!response.ok)throw Error("PDF NBA no disponible");
  const raw=await response.arrayBuffer();
  if(raw.byteLength>3000000||raw.byteLength<100)throw Error("PDF inválido");
  const pdfjs=await import(REPORT_PDF_JS+"pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc=REPORT_PDF_JS+"pdf.worker.mjs";
  const doc=await pdfjs.getDocument({data:new Uint8Array(raw),isEvalSupported:false,disableFontFace:true,useSystemFonts:false}).promise;
  try{
    if(doc.numPages>30)throw Error("Reporte inesperado");
    const lines=[];
    for(let n=1;n<=doc.numPages;n++){
      if(signal.aborted)throw Error("Consulta cancelada");
      const page=await doc.getPage(n);
      lines.push(...pdfRows((await page.getTextContent()).items));
    }
    const found=parseReportRows(lines,cards,link.stamp,link.url,Date.now());
    if(!Object.keys(found).length)throw Error("Sin partidos reconocidos");
    return found;
  }finally{await doc.destroy();}
}

function reviewState(g,now=Date.now()){
  if(Date.parse(g.tip)<=now)return {state:"closed",label:"Pronóstico cerrado",reason:"La evaluación prepartido permanece congelada."};
  if(!Number.isFinite(g.margin)||g.margin===0)return {state:"limited",label:"Sin conclusión suficiente",reason:"Falta una proyección base verificable."};
  const i=g.context?.injuries,stamp=Date.parse(i?.report),observed=Date.parse(i?.observed),tip=Date.parse(g.tip);
  const fresh=i&&Number.isFinite(stamp)&&stamp<=observed&&observed<=now&&observed<tip&&now-stamp<=3*3600000;
  if(!fresh)return {state:"limited",label:"Disponibilidad por verificar",reason:"No hay reporte oficial reciente para confirmar las condiciones de la proyección."};
  const key=importantPlayers(g,i.clubs||{}).filter(p=>["Out","Doubtful","Questionable"].includes(p.status));
  if(key.length)return {state:"review",label:"Evaluación en revisión",reason:key.map(p=>g[p.side]+": "+p.name+" · "+({Out:"baja",Doubtful:"dudoso",Questionable:"en duda"}[p.status])+(Number.isFinite(p.minutes)?" · "+p.minutes+" min recientes":"")).join("; ")+". El modelo base no incorpora este cambio.",key};
  if(["away","home"].some(s=>!i.clubs?.[s]||i.clubs[s].status==="not_submitted"))return {state:"limited",label:"Reporte incompleto",reason:"Al menos un equipo aún no ha publicado información suficiente."};
  return {state:"base",label:"Proyección base sin cambios",reason:"El reporte recibido no identifica bajas o dudas de los jugadores relevantes reconocidos. No confirma el quinteto ni garantiza disponibilidad."};
}
function scanPanel(g,status){
  const r=reviewState(g);
  if(r.state==="closed")return "";
  const s=status?.day===g.date?status:null;
  const i=g.context?.injuries;
  const clock=t=>Number.isFinite(Date.parse(t))?new Date(t).toLocaleString("es-ES",{timeZone:"America/New_York"}):"—";
  return '<section class="panel result-card"><h2>Escaneo prepartido · '+esc(r.label)+'</h2><p>'+esc(r.reason)+'</p>'+
    (i?'<small>Reporte oficial: '+esc(clock(i.report))+' ET · observado '+esc(clock(i.observed))+' ET.</small>':'<small>Sin reporte oficial registrado para este encuentro.</small>')+
    (s?'<p>'+esc(s.message)+'</p><small>Consulta manual: '+esc(clock(new Date(s.at).toISOString()))+' ET.</small>':'<p>Pulsa ↻ para volver a consultar resultados, memoria y disponibilidad.</p>')+
    '<p><a class="source" href="'+NBA_REPORT_INDEX+'" target="_blank" rel="noopener noreferrer">Abrir reporte oficial NBA</a></p><small>La revisión actualiza la evaluación cualitativa. La probabilidad numérica sigue siendo la del modelo base; no se ha validado un ajuste matemático por bajas.</small></section>';
}
