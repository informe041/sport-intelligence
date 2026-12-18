"""Discover sports news links through the public GDELT DOC index.
No article text is downloaded or republished. Mentions are not verified injury facts.
"""
from datetime import datetime, UTC, timedelta
from pathlib import Path
from urllib.parse import urlencode,urlsplit
import json
import re
import unicodedata
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from .context import get_bytes
from .feed import read,store

PUBLIC=Path("site/news.json")
BASE="https://api.gdeltproject.org/api/v2/doc/doc"
QUERY='NBA (injury OR injured OR lineup OR roster OR trade OR suspension)'
def norm(v):
    return " ".join(re.sub(r"[^a-z0-9 ]"," ",unicodedata.normalize("NFKD",str(v)).encode("ascii","ignore").decode().lower()).split())

# Keep only relevant reference metadata; never republish the article.
PROMO=re.compile(r"\b(promo code|bonus code|sign up bonus|sportsbook|best bets|betting picks|nba picks|parlay|polymarket|kalshi)\b")
CONTEXT=re.compile(r"\b(injur\w*|lineup\w*|roster\w*|trad\w*|suspend\w*|suspension\w*|questionable|doubtful|ruled out|rest\w*|team update|status update|return\w*|illness|surgery|available|out for|waiv\w*|sign\w*|absence\w*|absent|starting five)\b")

def clean_url(value):
    if not isinstance(value,str):
        raise ValueError("Missing URL")
    url=value.strip()
    p=urlsplit(url)
    if (p.scheme!="https" or not p.hostname or p.username or p.password
            or any(c.isspace() for c in url)):
        raise ValueError("Invalid URL")
    if "/prediction/" in p.path.lower() or PROMO.search(norm(p.path)):
        raise ValueError("Promotional URL")
    return url

def links(payload,cards,now,*,finished=False):
    if not isinstance(payload.get("articles"),list):
        raise ValueError("Invalid news response")
    found={}
    for item in payload["articles"][:100]:
        try:
            url=clean_url(item["url"])
            parsed=urlsplit(url)
            seen=datetime.strptime(item["seendate"],"%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
            if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password or not timedelta(0)<=now-seen<=timedelta(days=2):
                continue
            title=" "+norm(item["title"])+" "
            if PROMO.search(title) or not (CONTEXT.search(title) or finished and re.search(r"\b(recap|rally|rallies|beat|beats|win|wins|loss|defeat|turnover|turnovers|comeback)\b",title)):
                continue
        except (KeyError,ValueError,TypeError):
            continue
        matches=[]
        for g in cards:
            tip=datetime.fromisoformat(g["tip"])
            if finished:
                if not tip<seen<=now or now-tip>timedelta(days=2):continue
            elif not now<tip<=now+timedelta(hours=36):continue
            # Require both teams in postgame headlines to avoid attributing unrelated news.
            if finished and not all(" "+norm(g[s].split()[-1])+" " in title for s in ("home","away")):continue
            for side in ("away","home"):
                terms=[g[side],g[side].split()[-1]]
                if g[side].endswith("Trail Blazers"):
                    terms.append("Trail Blazers")
                terms.extend(p["name"] for p in g.get(side+"_profiles",[]) if p.get("name"))
                for term in terms:
                    if " "+norm(term)+" " in title:
                        matches.append(dict(id=g["id"],team=g[side],mention=term))
        if matches:
            found[url]=dict(url=url,domain=parsed.hostname,seen=seen.isoformat(),observed=now.isoformat(),matches=matches)
    return list(found.values())

RSS="https://www.cbssports.com/rss/headlines/nba/"
def rss_payload(raw):
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise ValueError("Unsafe RSS")
    root=ET.fromstring(raw)
    if root.tag!="rss" or root.find("channel") is None:
        raise ValueError("Invalid RSS")
    articles=[]
    for item in root.findall("./channel/item")[:100]:
        try:
            stamp=parsedate_to_datetime(item.findtext("pubDate"))
            if stamp.tzinfo is None:
                continue
            articles.append(dict(url=item.findtext("link"),title=item.findtext("title"),
                seendate=stamp.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")))
        except (TypeError,ValueError,OverflowError):
            continue
    return {"articles":articles}

def refresh(now=None,get=get_bytes,path=PUBLIC,data_path=Path("site/data.json")):
    now=now or datetime.now(UTC)
    old=read(path,{})
    cards=read(data_path,{}).get("games",[])
    items={}
    for item in old.get("items",[]):
        try:
            if timedelta(0)<=now-datetime.fromisoformat(item["seen"])<=timedelta(days=2):
                url=clean_url(item["url"])
                # Older entries have no relevance flag: keep them out of the active feed.
                if item.get("context_reference") is True:
                    items[url]=dict(item,url=url)
        except (KeyError,ValueError,TypeError):
            pass
    previous=old.get("checked")
    if old.get("schema")==2 and previous and now-datetime.fromisoformat(previous)<timedelta(minutes=25):
        return
    url=BASE+"?"+urlencode(dict(query=QUERY,mode="artlist",format="json",timespan="24h",maxrecords=100,sort="datedesc"))
    health={}
    past={x["url"]:x for x in old.get("postgame_references",[]) if x.get("url") and now-datetime.fromisoformat(x["seen"])<=timedelta(days=3)}
    for name,fetch_payload in (
        ("GDELT",lambda:json.loads(get(url,2_000_000))),
        ("CBS RSS",lambda:rss_payload(get(RSS,2_000_000))),
    ):
        try:
            payload=fetch_payload()
            found=links(payload,cards,now)
            for item in links(payload,cards,now,finished=True):
                prior=past.get(item["url"])
                if prior:item["observed"]=prior["observed"]
                past[item["url"]]=dict(item,provider=name,postgame_reference=True)
            for item in found:
                prior=items.get(item["url"])
                if prior: item["observed"]=prior["observed"]
                item["provider"]=name
                item["context_reference"]=True
                items[item["url"]]=item
            health[name]="ok: "+str(len(found))
        except Exception as exc:
            health[name]="error: "+type(exc).__name__
    available=any(s.startswith("ok:") for s in health.values())
    status="Referencias de titulares, no hechos confirmados. "+str(health)
    updated=now.isoformat() if available else old.get("updated")
    store(path,dict(schema=2,checked=now.isoformat(),updated=updated,status=status,health=health,items=sorted(items.values(),key=lambda x:x["seen"],reverse=True)[:150],postgame_references=sorted(past.values(),key=lambda x:x["seen"],reverse=True)[:150]))
    print(status,len(items))
if __name__=="__main__":
    refresh()
