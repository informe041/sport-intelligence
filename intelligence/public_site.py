"""Build a publish directory using only an allowlist. No private JSON enters Pages."""
import json,re,shutil
from pathlib import Path
from .private_store import FILES

def build(src=Path("site"),out=Path(".si-pages")):
    data=json.loads((src/"data.json").read_text())
    js=(src/"app.js").read_text()
    codes=dict(re.findall(r'"([^"]+)": "([A-Z]{2,3})"',js.split("const names = {")[1].split("};")[0]))
    short={"GSW":"gs","NYK":"ny","NOP":"no","SAS":"sa","UTA":"utah","WAS":"wsh"}
    games=[]
    for g in data["games"]:
        item={k:g[k] for k in ("date","home","away","tip")}
        for side in ("home","away"):
            code=codes.get(g[side],"")
            item[side+"_abbr"]=short.get(code,code.lower())
        r=g.get("result") or {}
        if r.get("status")=="final" and not g.get("contextConflict") and all(type(r.get(k)) is int and r[k]>0 for k in ("away","home")) and r["away"]!=r["home"]:
            item["result"]={k:r[k] for k in ("status","home","away")}
        games.append(item)
    out.mkdir(exist_ok=False)
    for f in src.iterdir():
        if re.fullmatch(r"(?:(?:app|quality|research|pregame|sw|session|access)(?:\.[a-f0-9]{12})?\.js|style(?:\.[a-f0-9]{12})?\.css|manifest\.json)",f.name):
            shutil.copy(f,out/f.name)
    shutil.copytree(src/"assets",out/"assets")
    app=(src/"index.html").read_text()
    app=re.sub(r"<script>.*?</script>","",app,flags=re.S)
    app,n=re.subn('<script src=', '<script type="text/plain" data-member=',app)
    assert n==4
    app=app.replace("<body>","<body hidden>").replace('</body>','<script src="session.js?v=62"></script></body>')
    app=app.replace('<div class="head-actions">','<div class="head-actions"><a href="./#account" id="si-account">Mi acceso</a>')
    (out/"app.html").write_text(app)
    shutil.copy(src/"access.html",out/"index.html")
    (out/"jornada.json").write_text(json.dumps(dict(updated=data["updated"],games=games),ensure_ascii=False))
    assert not [p.name for p in out.rglob("*.json") if p.name not in ("manifest.json","jornada.json")]

if __name__=="__main__":build()
