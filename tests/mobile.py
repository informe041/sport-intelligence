"""Ejecutar desde la raíz con Playwright y Chromium instalado."""
import re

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
        assert not errors, errors
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    run()
