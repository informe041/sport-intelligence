"""Responsive personal ticket tracker: self-contained Chromium test with synthetic data."""
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import os

from playwright.sync_api import sync_playwright, expect


def run():
    now = datetime(2026, 12, 17, 18, tzinfo=timezone.utc)
    stamp = now.isoformat()
    games = [
        dict(id="fixture-a", date="2026-12-17", tip="2026-12-17T20:00:00Z",
             away="Portland Trail Blazers", home="Indiana Pacers"),
        dict(id="fixture-b", date="2026-12-18", tip="2026-12-18T20:00:00Z",
             away="Denver Nuggets", home="Atlanta Hawks"),
    ]
    data = dict(schema=4, demo=False, origin=dict(published=stamp), updated=stamp, games=games)
    server = ThreadingHTTPServer(("127.0.0.1", 0),
                                 partial(SimpleHTTPRequestHandler, directory="site"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(**({"executable_path":os.environ["SI_CHROMIUM"]} if "SI_CHROMIUM" in os.environ else {}))
            page = browser.new_page(viewport={"width":393,"height":852}, is_mobile=True,
                                    has_touch=True, service_workers="block")
            errors = []
            page.on("pageerror", lambda error:errors.append(str(error)))
            page.route("https://**/*", lambda route:route.abort())
            page.route("**/data.json", lambda route:route.fulfill(json=data))
            page.route("**/context.json", lambda route:route.fulfill(json={"schema":1,"updated":stamp,"games":{}}))
            for name in ("memory","news","pick-history","ai-report"):
                page.route(f"**/{name}.json", lambda route:route.fulfill(json={}))
            page.clock.set_fixed_time(now)
            page.goto(url,wait_until="domcontentloaded")
            page.wait_for_function("data.games.length===2 && !$('refresh').disabled")
            nav=page.locator('.bottom [data-page="parlay"]')
            form=page.locator("#si-parlay-form")
            legs=page.locator(".si-parlay-page .si-parlay-leg")
            for width,height in [(320,640),(375,812),(390,844),(393,852),(430,932),(768,1024)]:
                page.set_viewport_size(dict(width=width,height=height))
                expect(nav).to_be_visible()
                nav.click()
                expect(nav).to_have_attribute("aria-current","page")
                expect(page.locator("#dashboard")).to_be_hidden()
                expect(page.locator("#si-desktop-left")).to_be_hidden()
                expect(form).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                assert page.evaluate("""() => [...document.querySelectorAll('.bottom button')].filter(b=>b.offsetWidth).every(b=>b.scrollWidth<=b.clientWidth+1 && b.getBoundingClientRect().height>=44)"""), f"Navigation overflow at {width}"
                assert page.locator(".bottom button:visible").count()==5
                page.locator('.bottom [data-page="dashboard"]').click()
                expect(page.locator(".si-parlay-page")).to_have_count(0)
                print(width,"navigation OK",flush=True)
            page.set_viewport_size(dict(width=393,height=852))
            nav.click()
            form.locator('[name="game"]').select_option("fixture-a")
            expect(form.locator('[name="side"] option[value="home"]')).to_have_text("Indiana Pacers")
            form.locator('[name="side"]').select_option("home")
            form.locator('button[type="submit"]').click()
            expect(legs).to_have_count(1)
            form.locator('[name="kind"]').select_option("totalOver")
            expect(form.locator('[name="side"]')).to_be_hidden()
            form.locator('[name="target"]').fill("210.5")
            # Redraw must preserve in-progress entry.
            page.evaluate("draw()")
            expect(form.locator('[name="target"]')).to_have_value("210.5")
            form.locator('button[type="submit"]').click()
            expect(legs).to_have_count(2)
            # Independent date selector allows a different day's matchup.
            page.locator("#si-parlay-date").select_option("2026-12-18")
            form.locator('[name="game"]').select_option("fixture-b")
            form.locator('[name="kind"]').select_option("teamUnder")
            form.locator('[name="side"]').select_option("away")
            form.locator('[name="target"]').fill("114.5")
            form.locator('button[type="submit"]').click()
            expect(legs).to_have_count(3)
            page.locator('[data-parlay-finish]').click()
            expect(form).to_be_hidden()
            expect(page.locator(".si-parlay-dash")).to_be_visible()
            page.locator('.bottom [data-page="more"]').click()
            page.locator('.si-more [data-page="sources"]').click()
            nav.click()
            expect(legs).to_have_count(3)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_function("data.games.length===2 && !$('refresh').disabled")
            nav.click()
            expect(legs).to_have_count(3)
            page.evaluate("""() => {const g=data.games[0];contextData.games[g.id]={...g, live:{status:"live",source_updated:new Date().toISOString(),detail:"Q3 05:30",home:75,away:72}};draw();}""")
            expect(page.locator(".si-parlay-ring b")).to_have_text("0/3")
            expect(page.locator(".si-ticket-score").first).to_contain_text("72 – 75")
            expect(page.locator(".si-parlay-legend")).to_contain_text("En juego2")
            page.evaluate("""() => {contextData.games={};draw();}""")
            # Same tracker, now with a synthetic verified final.
            page.evaluate("""() => {data.games[0].result={status:"final",home:115,away:100};draw();}""")
            expect(page.locator(".si-parlay-ring b")).to_have_text("2/3")
            expect(legs.nth(0)).to_contain_text("Cumplido")
            expect(legs.nth(1)).to_contain_text("Cumplido")
            expect(legs.nth(2)).to_contain_text("Pendiente")
            page.locator('.bottom [data-page="dashboard"]').click()
            page.set_viewport_size(dict(width=1440,height=900))
            expect(nav).to_be_hidden()
            expect(page.locator("#si-desktop-right .si-parlay-card")).to_be_visible()
            expect(page.locator("#si-desktop-right .si-parlay-leg")).to_have_count(3)
            expect(form).to_have_count(1)
            # A long slate and article must not move either neighbor or the window.
            panes=["si-desktop-left","dashboard","si-desktop-right"]
            for width,height in [(1280,600),(1440,900)]:
                page.set_viewport_size(dict(width=width,height=height))
                page.evaluate("""() => {
                    draw();
                    for(const id of ["si-desktop-left","game"]){
                        const box=document.getElementById(id);
                        const sample=id==="game"?box.lastElementChild:box.firstElementChild;
                        for(let i=0;i<24;i++)box.append(sample.cloneNode(true));
                    }
                }""")
                assert page.evaluate("""ids => {
                    const boxes=ids.map(id=>document.getElementById(id));
                    const [left,center,right]=boxes.map(b=>b.getBoundingClientRect());
                    const ring=document.querySelector(".si-parlay-ring").getBoundingClientRect();
                    const legend=document.querySelector(".si-parlay-legend").getBoundingClientRect();
                    const ticket=document.querySelector(".si-parlay-card");
                    return boxes.every(b=>b.clientHeight>0 && b.scrollHeight>b.clientHeight &&
                             b.getBoundingClientRect().bottom<=innerHeight+1) &&
                           left.right<=center.left && center.right<=right.left &&
                           (ring.right<=legend.left || ring.bottom<=legend.top) &&
                           ticket.scrollHeight<=ticket.clientHeight+1 &&
                           ticket.scrollWidth<=ticket.clientWidth+1 &&
                           document.documentElement.scrollHeight<=innerHeight+1;
                }""",panes),f"Panel bounds at {width}"
                for target in panes:
                    page.evaluate("ids=>ids.forEach(id=>document.getElementById(id).scrollTop=0)",panes)
                    rect=page.locator("#"+target).bounding_box()
                    page.mouse.move(rect["x"]+rect["width"]/2,rect["y"]+rect["height"]/2)
                    page.mouse.wheel(0,180)
                    page.wait_for_function("id=>document.getElementById(id).scrollTop>0",arg=target,timeout=4000)
                    assert page.evaluate("""([ids,target])=>scrollY===0 &&
                        ids.every(id=>id===target || document.getElementById(id).scrollTop===0)""",
                        [panes,target]),target
            page.evaluate("draw()")
            page.locator(".si-top-nav [data-si-parlay-jump]").click()
            expect(page.locator("#si-desktop-right .si-parlay-card")).to_be_visible()
            page.set_viewport_size(dict(width=393,height=852))
            nav.click()
            expect(legs).to_have_count(3)
            expect(form).to_have_count(1)
            page.locator('[data-parlay-finish]').click()
            expect(form).to_be_visible()
            legs.last.locator('[data-parlay-remove]').click()
            expect(legs).to_have_count(2)
            # Synthetic initial readings. Keep both existing manual selections.
            page.evaluate("""() => {
              const date="2026-12-17";
              siParlayDay=date;stale=false;
              const games=Array.from({length:7},(_,i)=>({date,id:"auto-"+i,
               tip:"2026-12-17T20:00:00Z",home:"Home "+i,away:"Away "+i,distribution:{home_win:60+i}}));
              data.games.push(...games);
              siAiReports.set(date,{status:"ready",checked:Date.now(),data:{date,updated:new Date().toISOString(),
                openai:{status:"ok"},researchMode:"openai_web",consolidated:games.map(g=>({id:g.id,
                 reading:{...g,side:"home",comparison:{count:5,homeLeads:5,total:220}}}))}});
              draw();
            }""")
            page.set_viewport_size(dict(width=320,height=700))
            expect(page.locator('[data-suggest-n],[data-suggest-add]')).to_have_count(0)
            picks=page.locator('[data-rank-key]')
            expect(form).to_be_visible()
            expect(picks).to_have_count(7)
            expect(picks.first).to_contain_text("Away 6 vs. Home 6")
            expect(picks.first).to_contain_text("Modelo provisional")
            expect(picks.last).to_contain_text("Home 0")
            expect(legs).to_have_count(2)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
            assert picks.first.evaluate("b=>b.parentElement.clientHeight<=224 && b.scrollWidth<=b.clientWidth+1")
            picks.first.click()
            expect(legs).to_have_count(3)
            expect(picks.first).to_have_attribute("aria-pressed","true")
            picks.first.click()
            expect(legs).to_have_count(2)
            page.evaluate("data.games.find(x=>x.id==='auto-6').result={status:'final'}")
            picks.first.click()
            expect(legs).to_have_count(2)
            expect(picks).to_have_count(6)
            expect(picks.first).to_contain_text("Home 5")
            picks.last.click()
            expect(legs).to_have_count(3)
            expect(legs.last).to_contain_text("Modelo provisional")
            # Exact manual negative and positive handicaps are editable and persist.
            form.locator('[name="game"]').select_option("auto-5")
            form.locator('[name="kind"]').select_option("spread")
            form.locator('[name="side"]').select_option("away")
            expect(form.locator('[name="target"]')).to_have_attribute("min","-500")
            form.locator('[name="target"]').fill("-3.5")
            form.locator('button[type="submit"]').click()
            expect(legs).to_have_count(4)
            expect(legs.last).to_contain_text("Away 5 -3,5")
            legs.last.locator('[data-parlay-remove]').click()
            expect(legs).to_have_count(3)
            page.locator('[data-parlay-finish]').click()
            expect(page.locator('.si-suggest')).to_have_count(0)
            print("Parlay suggestions ranking, freshness, selection and confirmation OK",flush=True)
            assert not errors,errors
            print("Personal ticket navigation, editing, persistence, results and desktop OK",flush=True)
            browser.close()
    finally:
        server.shutdown()


if __name__=="__main__":
    run()
