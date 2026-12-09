# documentdb.io 深色渐变主题站点净化复现/验证脚本
# 用法: python tests/documentdb_repro.py
# 输出:
#   tests/out_documentdb_before.png / out_documentdb_after.png
#   净化后逐元素可读性审计（文字色 vs 实际衬底亮度差 < 0.25 判为隐身）
import sys, json, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = r"D:\project\clean_read"
PORT = 8642

AUDIT_JS = r"""() => {
  const lum255 = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const parseRgb = (s) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(s || "");
    if (!m) return null;
    const p = m[1].split(",").map((x) => parseFloat(x));
    if (p.length < 3) return null;
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  // 有效衬底：沿祖先找第一个不透明底（实色或纯色渐变近似取色标均值）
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
    if (diff < 0.25) {
      bad.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className || "").toString().slice(0, 40),
        text: (t.textContent || "").trim().slice(0, 40),
        fg: st.color, diff: +diff.toFixed(3)
      });
    }
  }
  return { total, badCount: bad.length, bad: bad.slice(0, 12) };
}"""

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()

def main():
    threading.Thread(target=serve, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.goto(f"http://127.0.0.1:{PORT}/tests/harness_documentdb.html")
        page.wait_for_load_state("load")
        page.wait_for_timeout(500)
        page.screenshot(path=f"{ROOT}/tests/out_documentdb_before.png")

        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(800)
        page.screenshot(path=f"{ROOT}/tests/out_documentdb_after.png", full_page=True)

        diag = page.evaluate("""() => {
          const cs = (sel, props) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const c = getComputedStyle(el);
            return Object.fromEntries(props.map(p => [p, c[p]]));
          };
          return {
            root: document.querySelector('[data-clean-read-root]')?.tagName,
            content: cs('.blog-post__content', ['color', 'backgroundColor', 'backgroundImage']),
            contentShell: cs('.blog-post__content-shell', ['backgroundColor', 'backgroundImage']),
            header: cs('.blog-post__header', ['backgroundColor', 'backgroundImage']),
            title: cs('.blog-post__title', ['color']),
            firstLi: cs('.blog-post__content li', ['color']),
            firstP: cs('.blog-post__content p', ['color']),
            body: cs('body', ['backgroundColor', 'backgroundImage']),
          };
        }""")
        print("== computed styles ==")
        print(json.dumps(diag, indent=2, ensure_ascii=False))
        print("== readability audit ==")
        print(json.dumps(page.evaluate(AUDIT_JS), indent=2, ensure_ascii=False))
        browser.close()

if __name__ == "__main__":
    main()
