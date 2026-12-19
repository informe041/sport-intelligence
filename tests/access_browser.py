"""Exercise the production bundle with isolated test identities. No real registrations."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright,expect
import json,time

root=Path(".si-pages")
public=json.loads((root/"jornada.json").read_text())
assert public["games"] and all(set(g)<={"away","home","tip","date","result","home_abbr","away_abbr"} for g in public["games"])
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
try:
 with sync_playwright() as p:
    browser=p.chromium.launch()
    for width in (320,393,1440):
        page=browser.new_page(viewport={"width":width,"height":900},service_workers="block")
        page.set_default_timeout(12000)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        user=dict(alias="Prueba",id="0123456789abcdef",state="pending")
        requests=[]
        def handle(route):
            path=route.request.url.split(".dev/")[-1]
            requests.append(path)
            headers={"access-control-allow-origin":"*","access-control-allow-headers":"Authorization,Content-Type","access-control-allow-methods":"POST,GET,OPTIONS"}
            if route.request.method=="OPTIONS":return route.fulfill(status=204,headers=headers)
            if path=="members/me":return route.fulfill(json=user,headers=headers)
            if path in ("members/register","members/login"):
                payload=route.request.post_data_json
                assert "password" not in payload and len(payload["proof"])==64
                if path=="members/register":assert payload["phone"]=="+584121234567"
                return route.fulfill(json=dict(user,session="f"*64),headers=headers)
            if path=="members/logout":return route.fulfill(json={"ok":True},headers=headers)
            if path.startswith("members/admin") and user["state"]=="admin":return route.fulfill(json={"users":[dict(user,id="123456789abcdef0",state="pending")]},headers=headers)
            if path.startswith("private/live?date=") and user["state"] in ("approved","admin"):
                assert route.request.headers["authorization"].startswith("Bearer ")
                return route.fulfill(json={"payload":{"events":[]},"observed":int(time.time()*1000)},headers=headers)
            if path.startswith("private/") and user["state"] in ("approved","admin"):
                assert route.request.headers["authorization"].startswith("Bearer ")
                return route.fulfill(path="site/"+path.split("/")[1],headers=headers)
            return route.fulfill(status=404,headers=headers)
        page.route("https://**/*",lambda r:r.abort())
        page.route("https://sport-intelligence-api.informe041.workers.dev/**",handle)
        page.goto(url)
        expect(page.locator(".match").first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        for name,v in dict(name="Persona Prueba",email="test@example.org",phone="+584121234567",password="Prueba solo local",confirm="Prueba solo local").items():
            page.fill(f"#register [name={name}]",v)
        page.click("#register button")
        expect(page.locator("#code")).to_have_text(user["id"])
        expect(page.locator("#enter")).to_be_hidden()
        page.goto(url+"app.html")
        expect(page.locator("#code")).to_be_visible()
        assert not any(k.startswith("private/") for k in requests)
        user["state"]="approved"
        page.goto(url)
        page.wait_for_function("window.siBooted && data.games.length && !document.body.hidden && !siLiveBusy && !$('refresh').disabled")
        assert "private/data.json" in requests
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        user["state"]="suspended"
        page.reload()
        expect(page.locator("#state")).to_have_text("Acceso suspendido")
        expect(page.locator("#admin")).to_be_hidden()
        user["state"]="admin"
        page.click("#check")
        expect(page.locator("#si-account")).to_have_text("Administrar")
        page.click("#si-account")
        expect(page.locator(".member").first).to_be_visible()
        page.click("#logout")
        expect(page.locator("#login")).to_be_visible()
        page.fill("#login [name=email]","test@example.org")
        page.fill("#login [name=password]","Prueba solo local")
        page.click("#login button")
        expect(page.locator("#si-account")).to_have_text("Administrar")
        assert not errors,errors
        print("Access OK",width,flush=True)
        page.close()
    browser.close()
finally:server.shutdown()
