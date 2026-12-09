# 指针终点梯度实验：在不同 y 终点悬停，测两视图是否滚动及速度
# 用法: python tests/autoscroll_ladder.py <url>
import sys, json
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8642/tests/harness_vonng.html"
YS = [770, 786, 793, 796, 799, 801, 805, 812, 830]

def drag_to(page, y_end, hold_ms=900):
    page.evaluate("""() => {
      window.scrollTo({top: 0, behavior: 'instant'});
      window.__anchor = null;
      const els = document.querySelectorAll('main p, article p, p');
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.height > 60 && r.top > 100 && r.top < 500) {
          window.__anchor = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 20) };
          break;
        }
      }
      if (!window.__anchor) window.__anchor = { x: 640, y: 300 };
    }""")
    page.wait_for_timeout(300)
    anchor = page.evaluate("() => window.__anchor")
    page.evaluate("""() => {
      window.__log = []; window.__lastY = null; window.__t0 = performance.now(); window.__stop = false;
      (function loop() {
        if (window.__stop) return;
        const y = window.scrollY, t = Math.round(performance.now() - window.__t0);
        if (window.__lastY === null || y !== window.__lastY) { window.__log.push([t, +y.toFixed(1)]); window.__lastY = y; }
        requestAnimationFrame(loop);
      })();
    }""")
    page.wait_for_timeout(150)
    m = page.mouse
    m.move(anchor["x"], anchor["y"])
    m.down()
    m.move(anchor["x"], anchor["y"] + 100, steps=5)
    m.move(anchor["x"], y_end, steps=12)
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
      return { speed, maxY: log.length ? log[log.length-1][1] : 0, n: log.length };
    }""")

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False, channel="chrome", args=["--window-size=1400,900"])
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.goto(url)
    page.wait_for_load_state("load")
    page.wait_for_timeout(1500)

    out = {"original": {}, "clean": {}}
    for y in YS:
        out["original"][y] = drag_to(page, y)
    page.wait_for_timeout(400)
    page.evaluate("() => window.__crToggle && window.__crToggle()")
    page.wait_for_timeout(1200)
    for y in YS:
        out["clean"][y] = drag_to(page, y)
    browser.close()

print(json.dumps(out, ensure_ascii=False))
print("\n终点y | 原站速度 | 净化速度")
for y in YS:
    o, c = out["original"][y], out["clean"][y]
    print(f"{y:>5} | {o['speed']:>8} | {c['speed']:>8}   (maxY {o['maxY']:.0f} / {c['maxY']:.0f})")
