"""Transfer private NBA snapshots between the main Actions job and SI's D1 database."""
import gzip
import json
import os
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path
from urllib.parse import urlencode

ROOT="https://sport-intelligence-api.informe041.workers.dev"
FILES=[Path("site",name+".json") for name in ("data","memory","context","news","postgame","pick-history")]+[Path("state/ledger.json"),Path("state/odds-usage.json")]


def identity():
    url=os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]+"&"+urlencode({"audience":ROOT+"/publish"})
    req=urllib.request.Request(url,headers={"Authorization":"Bearer "+os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(req,timeout=25) as r:
        return json.load(r)["value"]


def transfer(path,token,body=None):
    req=urllib.request.Request(ROOT+path,data=body,headers={"User-Agent":"SportIntelligence-Actions/1.0","Authorization":"Bearer "+token,"Content-Type":"application/octet-stream"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req,timeout=45) as r:
                raw=r.read()
                return gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw
        except urllib.error.HTTPError as e:
            print(path,"HTTP",e.code,e.read(140) if e.code==403 else "",flush=True)
            if e.code<500 or attempt==2: raise
        except OSError:
            if attempt==2: raise
        time.sleep(2**attempt)


def run(mode):
    token=identity()
    import base64
    claims=json.loads(base64.urlsafe_b64decode(token.split(".")[1]+"==="))
    print({k:claims.get(k) for k in ("iss","aud","repository","repository_id","ref","workflow_ref","event_name","nbf","iat","exp")},flush=True)
    if mode=="owner":
        import re
        account=os.environ["SI_ACCOUNT"]
        if not re.fullmatch("[a-f0-9]{16}",account):raise ValueError("ID de solicitud no válido")
        transfer("/owner",token,json.dumps({"id":account}).encode())
        return
    if mode=="report":
        try:
            body=transfer("/report",token)
        except urllib.error.HTTPError as e:
            if e.code!=404:raise
            body=b"{}"
        Path("site/ai-report.json").write_bytes(body)
        return
    if mode not in ("save","restore","verify"):raise ValueError(mode)
    for file in FILES:
        path="/publish/"+file.name
        if mode in ("save","verify"):
            raw=file.read_bytes()
            if not isinstance(json.loads(raw),dict):raise ValueError(file)
            transfer(path,token,gzip.compress(raw,compresslevel=4))
        if mode in ("restore","verify"):
            body=transfer(path,token)
            if not isinstance(json.loads(body),dict):raise ValueError(file)
            if mode=="verify" and body!=raw:raise ValueError("Copia incompleta")
            if mode=="restore":file.write_bytes(body)
        print(mode,file,flush=True)
    if mode=="verify":
        # Only the signed publisher may request a missing edition. No browser-triggered inference.
        try:
            req=urllib.request.Request(ROOT+"/publish/analysis",data=b"{}",
                headers={"User-Agent":"SportIntelligence-Actions/1.0","Authorization":"Bearer "+token,"Content-Type":"application/octet-stream"})
            with urllib.request.urlopen(req,timeout=230) as response:
                status=json.load(response)
                print("SI_READING", {k:status.get(k) for k in ("slot","status","latest","updated","readings","full","assessed","explanations")})
        except urllib.error.HTTPError as e:
            try:
                error=json.loads(e.read(512))
                print("SI_READING pending",e.code,error.get("stage"),error.get("reason"))
            except (ValueError,AttributeError):
                print("SI_READING pending",e.code,"non-json")
        except (OSError,ValueError) as exc:
            print("SI_READING pending",type(exc).__name__,getattr(exc,"code",None))


if __name__=="__main__":run(sys.argv[1])
