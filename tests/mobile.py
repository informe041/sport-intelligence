"""Ejecutar desde la raíz con Playwright y Chromium instalado."""

import json
import re
from datetime import datetime

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright

CHECK = """() => {
  const errors = [];
  if (document.documentElement.scrollWidth > innerWidth) errors.push('ancho');
  const controls = [...document.querySelectorAll('button,select,#status,a.brand')]
    .filter(e => e.offsetWidth);
  controls.forEach((e,i) => {
    const a = e.getBoundingClientRect();
    for (const other of controls.slice(i+1)) {
      const b = other.getBoundingClientRect();
      if(a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom)
        errors.push([e.outerHTML,other.outerHTML]);
    }
  });
  for(const e of document.querySelectorAll('main *')){
    if(!e.clientWidth || !e.textContent.trim()) continue;
    if(e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+1)
      errors.push(e.outerHTML.slice(0,90));
  }
  return errors;
}"""


def verify(page):
    errors = page.evaluate(CHECK)
    assert not errors, (page.viewport_size, errors)


def run():
    Path(".intelligence").mkdir(exist_ok=True)
    server = ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="site")
    )
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        page = browser.new_page(is_mobile=True, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route(re.compile("^https:"), lambda route: route.abort())
        snapshot = json.loads(Path("site/data.json").read_text())
        page.clock.set_fixed_time(datetime.fromisoformat(snapshot["updated"]))
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
        for width, height in [
            (375, 812),
            (390, 844),
            (393, 852),
            (430, 932),
            (320, 640),
        ]:
            page.set_viewport_size(dict(width=width, height=height))
            for index in range(4):
                page.locator(f'[data-tab="{index}"]').click()
                verify(page)
                if index == 1 and snapshot["games"][0].get("evidence"):
                    assert "Confianza limitada" in page.inner_text("#game")
                if index == 2 and page.locator("[data-scenario]").count():
                    page.locator("[data-scenario]").first.select_option("dnp")
                    assert "Sin jugar" in page.inner_text("#game")
                if index == 3 and snapshot["games"][0].get("hist"):
                    page.fill('[data-input="total"]', "220,5")
                    page.fill('[data-input="totalPrice"]', "1,90")
                    assert "Valor simulado" in page.inner_text("#totalResult")
                    page.fill('[data-input="spread"]', "4")
                    page.click("#invert")
                    assert page.input_value('[data-input="spread"]') == "-4"
                    assert "Empate" in page.inner_text("#spreadResult")
                    page.fill('[data-input="total"]', "2.15")
                    assert "medios puntos" in page.inner_text("#totalResult")
                    verify(page)
                if not index and width != 320:
                    page.evaluate(
                        "Promise.all([...document.images].map(im=>im.decode().catch(()=>{})))"
                    )
                    page.screenshot(path=f".intelligence/{width}.png", full_page=True)
            for day in range(page.locator("#day option").count()):
                page.select_option("#day", index=day)
                for index in range(page.locator("#fixture option").count()):
                    page.select_option("#fixture", index=index)
                    verify(page)
                    assert "DEMO" not in page.inner_text("#status")
                    assert "—" not in page.inner_text(".compare")
            page.select_option("#day", index=0)
            for view in ("audit", "sources", "dashboard"):
                page.locator(f'[data-page="{view}"]').click()
                verify(page)
            for sport in ("Fútbol", "NFL", "MLB", "NBA"):
                page.locator(f'.sports [data-sport="{sport}"]').click()
                verify(page)
            print(width, "OK")
        # At tip-off all simultaneous starts must disappear, even after a reload.
        games = snapshot["games"]
        for instant in [games[0]["tip"], games[-1]["tip"]]:
            t = datetime.fromisoformat(instant)
            page.clock.set_fixed_time(t)
            page.evaluate("draw()")
            future = [g for g in games if datetime.fromisoformat(g["tip"]) > t]
            for _ in range(2):
                assert page.evaluate("data.games.map(g=>g.id)") == [
                    g["id"] for g in future
                ]
                if future:
                    assert page.input_value("#day") == future[0]["date"]
                    assert page.input_value("#fixture") == "0"
                else:
                    assert not page.is_visible("#schedule")
                    assert not page.is_visible(".hero")
                page.evaluate("load()")
        print("Rollover OK")
        assert not errors, errors
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    run()
