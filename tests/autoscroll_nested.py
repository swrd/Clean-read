# 合成"嵌套高滚动容器"站点, 验证划选自动滚动不对称机制
import json
from playwright.sync_api import sync_playwright

STUB = """
window.chrome = {runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};
window.__crToggle = function(){ window.__crListener({type:"CLEAN_READ_TOGGLE"}, null, function(){}); };
"""
PAGE = r"""
data:text/html,<style>
  body { margin:0; display:flex; }
  .col { width:760px; overflow-y:auto; padding:40px; box-sizing:border-box; }
  .side { width:300px; background:#eee; }
  .tall { height:5200px; }
  p { font-size:16px; line-height:1.7; }
</style>
<div class="col" id="main"><article id="art">%s</article></div>
<div class="side"><div class="tall">sidebar</div></div>
<script src="http://127.0.0.1:8642/lib/readability.js"></script>
<script src="http://127.0.0.1:8642/lib/highlight.min.js"></script>
<script src="http://127.0.0.1:8642/content.js"></script>
<link rel="stylesheet" href="http://127.0.0.1:8642/styles/clean.css">
<link rel="stylesheet" href="http://127.0.0.1:8642/styles/content.css">
<link rel="stylesheet" href="http://127.0.0.1:8642/styles/highlight-github.css">
"""

def make_paras():
    import html as h
    parts = ["<h1>Nested scroller test</h1>"]
    for i in range(80):
        parts.append(f"<p>Paragraph {i} lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua {i} end.</p>")
    return "".join(parts)

def drag_to(page, y_end, hold_ms=1200):
    page.evaluate("""() => {
      const col = document.querySelector('.col') || document.scrollingElement;
      window.__scrollEl = (col && col.scrollHeight > col.clientHeight + 4) ? col : document.scrollingElement;
      window.__scrollEl.scrollTop = 0;
      window.__anchor = null;
      for (const el of document.querySelectorAll('article p')) {
        const r = el.getBoundingClientRect();
        if (r.height > 60 && r.top > 100 && r.top < 500) {
          window.__anchor = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 20) };
          break;
        }
      }
    }""")
    page.wait_for_timeout(300)
    anchor = page.evaluate("() => window.__anchor || {x: 380, y: 300}")
    page.evaluate("""() => {
      window.__log = []; window.__lastY = null; window.__t0 = performance.now(); window.__stop = false;
      (function loop() {
        if (window.__stop) return;
        const y = window.__scrollEl.scrollTop, t = Math.round(performance.now() - window.__t0);
        if (window.__lastY === null || y !== window.__lastY) { window.__log.push([t, +y.toFixed(1)]); window.__lastY = y; }
        requestAnimationFrame(loop);
      })();
    }""")
    page.wait_for_timeout(150)
    m = page.mouse
    m.move(anchor["x"], anchor["y"])
    m.down()
    m.move(anchor["x"], anchor["y"] + 100, steps=5)
    m.move(anchor["x"], y_end, steps=15)
    page.wait_for_timeout(hold_ms)
    m.up()
    page.wait_for_timeout(150)
    return page.evaluate("""() => {
      window.__stop = true;
      const log = window.__log || [];
      let speed = 0;
      if (log.length > 6) {
        const i0 = Math.floor(log.length * 0.3);
        const [t0, y0] = log[i0], [t1, y1] = log[log.length - 1];
        if (t1 > t0) speed = Math.round((y1 - y0) / (t1 - t0) * 1000);
      }
      const el = window.__scrollEl;
      return { speed, maxY: log.length ? log[log.length-1][1] : 0,
               scroller: el.tagName + '.' + (el.className || ''), sh: el.scrollHeight, ch: el.clientHeight };
    }""")

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False, channel="chrome", args=["--window-size=1400,900"])
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script(STUB)
    page = ctx.new_page()
    page.goto("http://127.0.0.1:8642/tests/nested_scroller_site.html")
    page.wait_for_load_state("load")
    page.wait_for_timeout(1000)
    out = {}
    out["original"] = {y: drag_to(page, y) for y in (796, 812)}
    page.evaluate("() => window.__crToggle()")
    page.wait_for_timeout(1200)
    out["clean"] = {y: drag_to(page, y) for y in (796, 812)}
    out["cleanRootOk"] = page.evaluate("() => !!document.querySelector('[data-clean-read-root]')")
    browser.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
