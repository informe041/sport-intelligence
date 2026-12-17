"""Navigate the match UI in real Chromium; validate the live report or the packaged snapshot."""
import json
from datetime import datetime
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright, expect

def run():
    report=json.loads(Path("site/ai-report.json").read_text())
    assert report.get("openai",{}).get("status")=="ok", "No verified report for integration test"
    ids={str(r["id"]):r for r in report["consolidated"]}
    assert ids, "No individual conclusions"
    data=json.loads(Path("site/data.json").read_text())
    games=[g for g in data["games"] if str(g["id"]) in ids]
    assert len(games)==len(ids)
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory="site"))
    Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch()
        for width,height in [(393,852),(1440,900)]:
            page=browser.new_page(viewport={"width":width,"height":height},service_workers="block")
            errors=[]
            page.on("pageerror",lambda error:errors.append(str(error)))
            # Exercise same-origin production fallback without spending credits.
            page.route("https://sport-intelligence-api.informe041.workers.dev/**",lambda route:route.abort())
            page.goto(f"http://127.0.0.1:{server.server_port}/",wait_until="domcontentloaded")
            page.wait_for_function("data.games.length>0",timeout=45000)
            page.select_option("#day",report["date"])
            for game in games:
                index=data["games"].index(game)
                page.locator(f'[data-open-match="{index}"],button[data-game="{index}"]').first.click()
                panel=page.locator('[data-ai-match="'+str(game["id"])+'"]')
                expect(panel).to_be_visible()
                expect(panel.locator("[data-ai-verdict]")).to_be_visible(timeout=35000)
                expect(panel.locator("[data-ai-verdict-title]")).not_to_have_text("Preparando el análisis",timeout=35000)
                panel.locator(".si-ai-detail summary").click()
                expect(panel.locator("[data-ai-summary]")).to_be_visible(timeout=35000)
                assert "https://" not in panel.locator("[data-ai-summary]").inner_text()
                full_summary=panel.locator("[data-ai-summary]").inner_text()
                assert " ".join(full_summary.split()) in " ".join(panel.locator("[data-ai-verdict-reason]").inner_text().split()), "Full research must be visible in the primary foundation, not only in details"
                assert "https://" not in panel.locator("[data-ai-verdict]").inner_text()
                assert panel.locator(".si-ai-verdict-header").evaluate("(el)=>getComputedStyle(el).color")=="rgb(255, 255, 255)"
                assert panel.locator(".si-ai-verdict-header").evaluate("(el)=>getComputedStyle(el).backgroundImage")=="linear-gradient(115deg, rgb(8, 123, 199), rgb(79, 53, 217), rgb(161, 24, 178))"
                assert panel.locator(".si-ai-verdict-body").evaluate("(el)=>getComputedStyle(el).backgroundColor")=="rgb(255, 255, 255)"
                assert panel.locator("[data-ai-verdict-reason]").evaluate("(el)=>getComputedStyle(el).color")=="rgb(51, 65, 85)"
                assert panel.locator(".si-ai-bar").count()>=2 or panel.locator(".si-ai-metric").count()>=2
                assert "Esperar confirmación" != panel.locator("[data-ai-verdict-title]").inner_text()
                expect(panel.locator("[data-si-visual]")).to_be_visible()
                assert panel.locator("[data-si-tactical] svg").count()==2
                assert panel.locator("[data-si-picks] [data-si-pick]").count()==3
                assert panel.locator("[data-si-stat]").count()==5
                expect(panel.locator("[data-si-spotlights]")).to_be_visible()
                assert panel.locator("[data-si-player]").count()==2
                assert panel.locator("[data-ai-verdict-reason] p").first.evaluate("(el)=>getComputedStyle(el).textAlign")=="justify"
                estimate=panel.locator("[data-ai-estimate]")
                expect(estimate).to_be_visible()
                chart_required=page.evaluate("""() => {const g=overlayContext(data.games[selected],contextData); const d=siEditorial(g); return Date.now()<Date.parse(g.tip)&&d.estimate.value!==null;}""")
                if chart_required:
                    expect(estimate.locator(".si-ai-bar")).to_be_visible()
                if estimate.locator(".si-ai-bar").count():
                    values=estimate.locator(".si-ai-values strong").all_inner_texts()
                    assert len(values)==2 and all(v.endswith("%") for v in values)
                    assert abs(sum(float(v.rstrip("%").replace(",",".")) for v in values)-100)<0.11
                    assert "podrían variar" in estimate.inner_text()
                assert page.locator(".si-highlights").count() == 0 or not page.locator(".si-highlights").first.is_visible()
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),"Horizontal overflow"
                page.locator("[data-back-slate]").click()
                print(width,game["id"],"graphs and individual report OK",flush=True)
            assert not errors, errors
            page.close()
        browser.close()
    server.shutdown()

if __name__=="__main__":
    run()
