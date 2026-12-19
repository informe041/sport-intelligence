"""Synthetic end-to-end scoreboard regression (no live API or AI calls)."""
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import os
from playwright.sync_api import sync_playwright, expect

def run():
    now=datetime(2026,12,19,0,37,tzinfo=timezone.utc)
    g=dict(id="live-fixture",date="2026-12-18",tip="2026-12-19T00:00:00Z",away="Oklahoma City Thunder",home="Charlotte Hornets")
    data=dict(schema=4,demo=False,origin={"published":now.isoformat()},updated=now.isoformat(),games=[g])
    score={"home":"25","away":"31","state":"in","name":"STATUS_IN_PROGRESS","completed":False,"period":1,"displayClock":"0.0"}
    calls=[]
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory="site"))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
      with sync_playwright() as p:
        opts={"executable_path":os.environ["SI_CHROMIUM"]} if "SI_CHROMIUM" in os.environ else {}
        browser=p.chromium.launch(**opts)
        page=browser.new_page(viewport={"width":393,"height":852},service_workers="block")
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.route("https://**/*",lambda route:route.abort())
        page.route("**/data.json",lambda r:r.fulfill(json=data))
        page.route("**/context.json",lambda r:r.fulfill(json={"schema":1,"updated":now.isoformat(),"games":{}}))
        for name in ("memory","news","pick-history","postgame","ai-report"):
            page.route(f"**/{name}.json",lambda r:r.fulfill(json={}))
        page.route("https://ballexclusives.com/**",lambda r:r.fulfill(headers={"access-control-allow-origin":"*"},content_type="text/html",body="<html>checking browser</html>"))
        def espn(route):
            calls.append(route.request.url)
            if score.get("fail"):
                return route.abort()
            status={"type":{k:score[k] for k in ("state","name","completed")},"period":score["period"],"displayClock":score["displayClock"]}
            route.fulfill(headers={"access-control-allow-origin":"*"},json={"events":[{"date":g["tip"],"competitions":[{"date":g["tip"],"status":status,
                "competitors":[{"homeAway":side,"score":score[side],"team":{"abbreviation":abbr}} for side,abbr in (("away","OKC"),("home","CHA"))]}]}]})
        page.route("https://site.api.espn.com/**",espn)
        page.add_init_script("""localStorage.setItem('si-parlay-v1',JSON.stringify([
            {game:'live-fixture',kind:'winner',side:'away'},
            {game:'live-fixture',kind:'totalOver',target:200.5,side:'home'}]));""")
        page.clock.install(time=now)
        page.goto(f"http://127.0.0.1:{server.server_port}/",wait_until="domcontentloaded")
        page.wait_for_function("data.games.length===1 && !$('refresh').disabled && !siLiveBusy")
        expect(page.locator("#si-live-strip .si-mini-live")).to_contain_text("31")
        expect(page.locator("#si-live-strip .si-mini-live")).to_contain_text("25")
        page.locator('.bottom [data-page="parlay"]').click()
        expect(page.locator(".si-ticket-score").first).to_contain_text("31 – 25")
        expect(page.locator(".si-parlay-ring b")).to_have_text("0/2")
        score.update(home="52",away="48",period=2,displayClock="0.0")
        before=len(calls)
        page.clock.run_for(31000)
        expect(page.locator(".si-ticket-score").first).to_contain_text("48 – 52")
        assert len(calls)>before,"Automatic polling did not occur"
        expect(page.locator(".si-parlay-leg").first).to_contain_text("Parejo")
        score.update(home="55",away="68",period=3,displayClock="7:30")
        # Focused form must not prevent live status updates.
        page.locator('#si-parlay-form [name="game"]').focus()
        page.clock.run_for(30000)
        expect(page.locator(".si-ticket-score").first).to_contain_text("68 – 55")
        expect(page.locator(".si-parlay-leg").first).to_contain_text("A favor")
        score.update(home="101",away="110",state="post",name="STATUS_FINAL",completed=True,period=4)
        page.clock.run_for(30000)
        expect(page.locator(".si-parlay-ring b")).to_have_text("2/2")
        expect(page.locator(".si-parlay-leg").first).to_contain_text("Cumplido")
        page.locator('.bottom [data-page="dashboard"]').click()
        expect(page.locator("#si-live-strip .si-mini-final")).to_contain_text("110")
        assert not errors,errors
        browser.close()
        print("OK: fallback tras HTML, refresco automático 30 s, foco de formulario, Mi Parlay y final.")
    finally: server.shutdown()

if __name__=="__main__":run()
