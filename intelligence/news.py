"""Discover sports news links through the public GDELT DOC index.
No article text is downloaded or republished. Mentions are not verified injury facts.
"""
from datetime import datetime, UTC, timedelta
from pathlib import Path
from urllib.parse import urlencode,urlsplit
import json
import re
import unicodedata
from .context import get_bytes
from .feed import read,store

PUBLIC=Path("site/news.json")
BASE="https://api.gdeltproject.org/api/v2/doc/doc"
QUERY='NBA (injury OR injured OR lineup OR roster OR trade OR suspension)'
def norm(v):
    return " ".join(re.sub(r"[^a-z0-9 ]"," ",unicodedata.normalize("NFKD",str(v)).encode("ascii","ignore").decode().lower()).split())

def links(payload,cards,now):
    if not isinstance(payload.get("articles"),list):
        raise ValueError("Invalid news response")
    found={}
    for item in payload["articles"][:100]:
        try:
            url=item["url"]
            parsed=urlsplit(url)
            seen=datetime.strptime(item["seendate"],"%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
            if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password or not timedelta(0)<=now-seen<=timedelta(days=2):
                continue
            title=" "+norm(item["title"])+" "
        except (KeyError,ValueError,TypeError):
            continue
        matches=[]
        for g in cards:
            if datetime.fromisoformat(g["tip"])<=now:
                continue
            for side in ("away","home"):
                terms=[g[side]]
                terms.extend(p["name"] for p in g.get(side+"_profiles",[]) if p.get("name"))
                for term in terms:
                    if " "+norm(term)+" " in title:
                        matches.append(dict(id=g["id"],team=g[side],mention=term))
        if matches:
            found[url]=dict(url=url,domain=parsed.hostname,seen=seen.isoformat(),observed=now.isoformat(),matches=matches)
    return list(found.values())

def refresh(now=None,get=get_bytes,path=PUBLIC,data_path=Path("site/data.json")):
    now=now or datetime.now(UTC)
    old=read(path,{})
    cards=read(data_path,{}).get("games",[])
    items={}
    for item in old.get("items",[]):
        try:
            if timedelta(0)<=now-datetime.fromisoformat(item["seen"])<=timedelta(days=2):
                items[item["url"]]=item
        except (KeyError,ValueError,TypeError):
            pass
    previous=old.get("checked")
    if previous and now-datetime.fromisoformat(previous)<timedelta(minutes=25):
        return
    url=BASE+"?"+urlencode(dict(query=QUERY,mode="artlist",format="json",timespan="24h",maxrecords=100,sort="datedesc"))
    try:
        payload=json.loads(get(url,2_000_000))
        for item in links(payload,cards,now):
            prior=items.get(item["url"])
            if prior: item["observed"]=prior["observed"]
            items[item["url"]]=item
        status="Consulta completada; coincidencias de texto, no hechos confirmados."
        updated=now.isoformat()
    except Exception as exc:
        status="Fuente no disponible: "+type(exc).__name__
        updated=old.get("updated")
    store(path,dict(schema=1,checked=now.isoformat(),updated=updated,status=status,items=sorted(items.values(),key=lambda x:x["seen"],reverse=True)[:150]))
    print(status,len(items))
if __name__=="__main__":
    refresh()
