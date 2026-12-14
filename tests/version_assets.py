"""Version static asset URLs for each Pages deployment; retain canonical local files."""
from pathlib import Path
import hashlib
import re

site = Path("site")
page = site / "index.html"
html = page.read_text(encoding="utf-8")
for asset in ("style.css", "research.js", "pregame.js", "quality.js", "app.js"):
    source = site / asset
    content = source.read_bytes()
    digest = hashlib.sha256(content).hexdigest()[:12]
    name = f"{source.stem}.{digest}{source.suffix}"
    (site / name).write_bytes(content)
    html, count = re.subn(r'(?<=")' + re.escape(asset) + r'(?=")', name, html)
    assert count == 1, (asset, count)
page.write_text(html, encoding="utf-8")
