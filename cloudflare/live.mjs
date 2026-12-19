// Public scoreboard backup, delivered only after the normal member authorization.
// No sportsbook requests, AI calls, private data or additional billing enabled.
const ESPN="https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";
export function liveDay(value,now=Date.now()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value||""))return null;
 const t=Date.parse(value+"T12:00:00Z");
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==value||t<now-31*86400000||t>now+2*86400000)return null;
 return value;
}
export async function liveScoreboard(day,{fetcher=fetch,now=()=>Date.now(),cache=globalThis.caches?.default}={}){
 if(!liveDay(day,now()))throw Error("invalid_date");
 const url=ESPN+"?dates="+day.replaceAll("-","");
 const cacheKey=new Request("https://sport-intelligence-api.informe041.workers.dev/cache/live/"+day);
 const cached=await cache?.match(cacheKey).catch(()=>null);
 if(cached){
  const x=await cached.json();
  if(Array.isArray(x.payload?.events)&&Number.isFinite(x.observed)&&now()-x.observed<=120000)return x;
 }
  const r=await fetcher(url,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(6500)});
  if(!r.ok)throw Error("scoreboard_unavailable");
  const age=Number(r.headers.get("age")||0);
  if(!Number.isFinite(age)||age<0||age>120)throw Error("scoreboard_stale");
  const text=await r.text();
  if(text.length>2000000)throw Error("scoreboard_size");
  const raw=JSON.parse(text);
  if(!Array.isArray(raw.events)||raw.events.length>30)throw Error("scoreboard_schema");
  // Only public match identification, score, and clock enter the shared cache.
  const events=raw.events.map(e=>({date:e.date,status:e.status,competitions:(e.competitions||[]).map(c=>({
   date:c.date,status:c.status,competitors:(c.competitors||[]).map(t=>({homeAway:t.homeAway,score:t.score,team:{abbreviation:t.team?.abbreviation}}))
  }))}));
  const x={payload:{events},observed:now()-age*1000};
  if(cache)await cache.put(cacheKey,Response.json(x,{headers:{"cache-control":"public, max-age=20"}})).catch(()=>{});
  return x;
}
