# 渐变深底检测的回归对比：消融 isDarkGradientImage（强制 return false = 修复前行为）
# 与修复后代码在各 harness 站点上逐一对拍：可读性审计 + 内联背景钉住清单
# 用法: python tests/regress_gradient_detect.py
import os, re, shutil, threading, functools, http.server, json
from playwright.sync_api import sync_playwright

ROOT = r"D:\project\clean_read"
PORT_A = 8642   # 修复后
PORT_B = 8645   # 消融（旧行为）
VAR = os.path.join(ROOT, "tests", "_ablate_root")

HARNESSES = [
    "harness_documentdb.html",
    "harness_turso.html",
    "harness_clickhouse_chdb.html",
    "harness_boringsql.html",
    "harness_wechat_darkbox.html",
    "harness_tigerdata.html",
    "harness_thebuild_codeblocks.html",
    "harness_vonng.html",
    "harness_ardentperf.html",
    "harness_commandprompt.html",
    "harness_substack_post.html",
    "harness_wechat_arrow.html",
]

CAPTURE_JS = r"""() => {
  if (!window.__crToggle) return { error: "no stub" };
  window.__crToggle();
  return true;
}"""

STUB_JS = """
window.chrome = {runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};
window.__crToggle = function(){ window.__crListener({type:"CLEAN_READ_TOGGLE"}, null, function(){}); };
"""

def ensure_runtime(page, port):
    """harness 自带 stub 的直接用；纯 DOM 快照类 harness 动态补齐运行时。"""
    if page.evaluate("() => typeof window.__crToggle !== 'undefined'"):
        return
    page.add_script_tag(content=STUB_JS)
    page.add_script_tag(url=f"http://127.0.0.1:{port}/lib/readability.js")
    page.add_script_tag(url=f"http://127.0.0.1:{port}/lib/highlight.min.js")
    page.add_script_tag(url=f"http://127.0.0.1:{port}/content.js")
    page.add_style_tag(url=f"http://127.0.0.1:{port}/styles/clean.css")
    page.add_style_tag(url=f"http://127.0.0.1:{port}/styles/content.css")
    page.add_style_tag(url=f"http://127.0.0.1:{port}/styles/highlight-github.css")

AUDIT_JS = r"""() => {
  const lum255 = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const parseRgb = (s) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(s || "");
    if (!m) return null;
    const p = m[1].split(",").map((x) => parseFloat(x));
    if (p.length < 3) return null;
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  function effBg(el) {
    for (let cur = el; cur; cur = cur.parentElement) {
      let cs;
      try { cs = getComputedStyle(cur); } catch (e) { return { r: 255, g: 255, b: 255 }; }
      const bg = parseRgb(cs.backgroundColor);
      if (bg && bg.a >= 0.5) return bg;
      const img = cs.backgroundImage || "";
      if (/gradient\(/i.test(img) && !/transparent/i.test(img) && !/url\(/i.test(img)) {
        let rs = 0, gs = 0, bs = 0, n = 0;
        for (const mm of img.matchAll(/rgba?\(([^)]+)\)/g)) {
          const c = parseRgb("rgb(" + mm[1] + ")");
          if (!c || c.a < 0.5) continue;
          rs += c.r; gs += c.g; bs += c.b; n++;
        }
        if (n) return { r: rs / n, g: gs / n, b: bs / n };
      }
    }
    return { r: 255, g: 255, b: 255 };
  }
  const root = document.querySelector("[data-clean-read-root]");
  if (!root) return { error: "no root" };
  const bad = []; let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (!(t.textContent || "").trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest("[data-clean-read-hidden]")) continue;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    total++;
    const fg = parseRgb(st.color);
    const bg = effBg(el);
    if (!fg) continue;
    const diff = Math.abs(lum255(fg.r, fg.g, fg.b) - lum255(bg.r, bg.g, bg.b));
    if (diff < 0.25) bad.push(el.tagName.toLowerCase() + "|" + (t.textContent || "").trim().slice(0, 24) + "|" + +diff.toFixed(2));
  }
  const pins = [];
  root.querySelectorAll("*").forEach(el => {
    const s = (el.getAttribute("style") || "").replace(/\s+/g, " ");
    if (/background(-image|-color)?\s*:/i.test(s)) {
      pins.push(el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0].slice(0, 30) + " :: " + s.slice(0, 150));
    }
  });
  return { total, badCount: bad.length, bad: bad.slice(0, 8).sort(), pins: pins.sort() };
}"""

def build_ablated():
    if os.path.exists(VAR):
        shutil.rmtree(VAR)
    shutil.copytree(ROOT, VAR,
                    ignore=shutil.ignore_patterns("*.zip", "store-assets", "_ablate_root", "out_*.png"))
    cj = os.path.join(VAR, "content.js")
    src = open(cj, encoding="utf-8").read()
    patched = src.replace(
        "function isDarkGradientImage(imageStr) {",
        "function isDarkGradientImage(imageStr) {\n    return false; // ABLATED",
        1)
    assert patched != src, "ablation anchor not found"
    open(cj, "w", encoding="utf-8", newline="").write(patched)
    tdir = os.path.join(VAR, "tests")
    for f in os.listdir(tdir):
        if f.endswith(".html"):
            p = os.path.join(tdir, f)
            s = open(p, encoding="utf-8").read()
            if str(PORT_A) in s:
                open(p, "w", encoding="utf-8", newline="").write(s.replace(str(PORT_A), str(PORT_B)))

def serve(port, directory):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=directory)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def run_page(page, port, name):
    try:
        page.goto(f"http://127.0.0.1:{port}/tests/{name}", timeout=15000)
        page.wait_for_load_state("load", timeout=15000)
        page.wait_for_timeout(400)
        ensure_runtime(page, port)
        page.evaluate(CAPTURE_JS)
        page.wait_for_timeout(700)
        return page.evaluate(AUDIT_JS)
    except Exception as e:
        return { error: str(e)[:120] }

def main():
    build_ablated()
    serve(PORT_A, ROOT)
    serve(PORT_B, VAR)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        for name in HARNESSES:
            a = run_page(page, PORT_A, name)  # 修复后
            page.goto("about:blank")
            b = run_page(page, PORT_B, name)  # 消融（旧行为）
            page.goto("about:blank")
            same_audit = (a.get("badCount"), a.get("total")) == (b.get("badCount"), b.get("total"))
            same_pins = a.get("pins") == b.get("pins")
            mark = "SAME" if (same_audit and same_pins) else "DIFF"
            print(f"[{mark}] {name}: fixed(total={a.get('total')},bad={a.get('badCount')}) "
                  f"ablated(total={b.get('total')},bad={b.get('badCount')}) "
                  f"errA={a.get('error','')} errB={b.get('error','')}")
            if mark == "DIFF":
                pa, pb = set(a.get("pins") or []), set(b.get("pins") or [])
                for x in sorted(pa - pb): print("   + fixed-only pin:", x[:150])
                for x in sorted(pb - pa): print("   - old-only    pin:", x[:150])
                ba, bb = a.get("bad") or [], b.get("bad") or []
                for x in sorted(set(ba) - set(bb)): print("   + fixed-only bad:", x)
                for x in sorted(set(bb) - set(ba)): print("   - old-only    bad:", x)
        browser.close()

if __name__ == "__main__":
    main()
