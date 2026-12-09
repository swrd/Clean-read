# data-bene.io 博客（Eleventy + Every Layout）净化后"正文整篇消失"复现/验证脚本
# 用法:
#   python tests/databene_repro.py            # 抓线上页面，净化前后截图 + 结构审计
#   python tests/databene_repro.py --local    # 用已保存的快照离线复现（弱保真）
# 输出:
#   tests/databene/*.{png,json}
import sys, json, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"D:\project\clean_read")
HERE = ROOT / "tests" / "databene"
URL = "https://www.data-bene.io/en/blog/pgconf-eu-2026-valencia-frederics-feedback/"
PORT = 8645
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# 与 background.js 的注入顺序一致
CSS_FILES = ["styles/clean.css", "styles/content.css", "styles/highlight-github.css"]
JS_FILES = ["lib/highlight.min.js", "lib/hl-bash.min.js", "lib/hl-shell.min.js",
            "lib/readability.js", "content.js"]

SHIM = ("window.chrome={runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};"
        "window.__crToggle=function(){window.__crListener({type:'CLEAN_READ_TOGGLE'},null,function(){});};")

AUDIT_JS = r"""() => {
  const desc = (el) => el ? (el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") +
      (typeof el.className === "string" && el.className.trim()
        ? "." + el.className.trim().split(/\s+/).slice(0, 4).join(".") : "")) : null;
  const vis = (el) => {
    if (el.closest("[data-clean-read-hidden]")) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const root = document.querySelector("[data-clean-read-root]");
  if (!root) return { error: "no root", active: !!window.__cleanReadActive };
  const h1 = document.querySelector("h1");
  const blocks = {};
  for (const sel of ["p", "h2", "h3", "pre", "li", "table", "img", "a"]) {
    const all = [...root.querySelectorAll(sel)];
    blocks[sel] = { total: all.length, visible: all.filter(vis).length };
  }
  const hidden = [...root.querySelectorAll("[data-clean-read-hidden]")]
    .filter((n) => !n.parentElement.closest("[data-clean-read-hidden]"))
    .map((n) => ({
      node: desc(n),
      textLen: (n.textContent || "").trim().length,
    }))
    .filter((h) => h.textLen > 0)
    .sort((a, b) => b.textLen - a.textLen)
    .slice(0, 25);
  const chain = [];
  for (let c = root; c && c !== document.body; c = c.parentElement) chain.push(desc(c));
  const sample = (sel) => {
    const el = root.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { sel, node: desc(el), visible: vis(el),
             color: cs.color, bg: cs.backgroundColor, fs: cs.fontSize };
  };
  const contrast = {};
  for (const sel of ["h1", "h2", "p", "a", "strong", "code"]) contrast[sel] = sample(sel);
  const theme = document.documentElement.getAttribute("data-theme");
  const sidebar = root.querySelector(".sidebar");
  return {
    theme,
    root: desc(root),
    rootChain: chain.slice(0, 8),
    rootContainsH1: !!(h1 && root.contains(h1)),
    h1Visible: !!(h1 && vis(h1)),
    rootTextLen: (root.innerText || "").trim().length,
    blocks,
    hiddenTopLevel: hidden,
    contrast,
    sidebarHidden: !!(sidebar && sidebar.closest("[data-clean-read-hidden]")),
  };
}"""

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()

def inject(page):
    page.add_script_tag(content=SHIM)
    for css in CSS_FILES:
        page.add_style_tag(path=str(ROOT / css))
    for js in JS_FILES:
        page.add_script_tag(path=str(ROOT / js))

def main():
    local = "--local" in sys.argv
    HERE.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-blink-features=AutomationControlled"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, user_agent=UA,
                                  bypass_csp=True, locale="en-US")
        page = ctx.new_page()
        if local:
            threading.Thread(target=serve, daemon=True).start()
            page.goto(f"http://127.0.0.1:{PORT}/tests/databene/page.html")
            page.wait_for_load_state("load")
        else:
            page.goto(URL, wait_until="domcontentloaded")
            page.wait_for_load_state("load")
            page.wait_for_timeout(1500)
        print("title:", page.title())
        page.screenshot(path=str(HERE / "before.png"))

        inject(page)
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(1500)
        page.screenshot(path=str(HERE / "after.png"))
        result = page.evaluate(AUDIT_JS)
        (HERE / "audit.json").write_text(json.dumps(result, indent=2, ensure_ascii=False),
                                         encoding="utf-8")
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(300)
        page.screenshot(path=str(HERE / "after_full.png"), full_page=True)
        print(json.dumps({k: v for k, v in result.items() if k in
              ("theme", "root", "rootChain", "rootContainsH1", "h1Visible", "rootTextLen",
               "blocks", "sidebarHidden")}, indent=2, ensure_ascii=False))
        browser.close()

if __name__ == "__main__":
    main()
