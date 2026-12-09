# pgedge 行内码 chip 误判块级代码修复的回归对拍：
# 站点 A = 当前代码；站点 B = 撤销本次改动（detectPrelessCodeBlocks 行内级
# display 排除）后的基线。对 harness_tigerdata / harness_boringsql /
# harness_thebuild_codeblocks / harness_tigerdata 等含代码块的 harness 逐一
# 净化，审计块级代码标记与行内码渲染；pgedge 用线上页面对拍。
# 用法: python tests/regress_pgedge_inlinechip.py
import os, shutil, sys, threading, functools, http.server, json
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = r"D:\project\clean_read"
VAR = os.path.join(ROOT, "tests", "_ablate_pgedge_inlinechip")
PORT_A = 8671   # 当前代码
PORT_B = 8672   # 基线（撤销本次改动）

STUB_JS = """
window.chrome = {runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};
window.__crToggle = function(){ window.__crListener({type:"CLEAN_READ_TOGGLE"}, null, function(){}); };
"""

CSS_FILES = ["styles/clean.css", "styles/content.css", "styles/highlight-github.css"]
JS_FILES = ["lib/highlight.min.js",
            "lib/hl-javascript.min.js", "lib/hl-typescript.min.js",
            "lib/hl-python.min.js", "lib/hl-go.min.js", "lib/hl-rust.min.js",
            "lib/hl-java.min.js", "lib/hl-cpp.min.js", "lib/hl-sql.min.js",
            "lib/hl-bash.min.js", "lib/hl-shell.min.js", "lib/hl-json.min.js",
            "lib/hl-xml.min.js", "lib/hl-yaml.min.js", "lib/hl-markdown.min.js",
            "lib/hl-php.min.js", "lib/hl-ruby.min.js",
            "lib/readability.js", "content.js"]

AUDIT_JS = r"""() => {
  const root = document.querySelector("[data-clean-read-root]");
  if (!root) return { error: "no root" };
  const vis = (el) => {
    if (el.closest("[data-clean-read-hidden]")) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden";
  };
  // 块级代码标记数（preless 路径）
  const blockCodes = [...root.querySelectorAll("code[data-clean-read-block-code]")];
  // 行内 chip：段落里直接出现的 code（非 pre 内）
  const inlineChips = [...root.querySelectorAll("p > code, p code")]
    .filter(c => !c.closest("pre"));
  const chipBroken = inlineChips.filter(c => {
    const cs = getComputedStyle(c);
    return /^block/.test(cs.display);   // chip 被渲染成块 = 段落被拆
  }).length;
  // preless 块级 code 的渲染是否仍然正确（block + pre）
  const blockRender = blockCodes.slice(0, 5).map(c => {
    const cs = getComputedStyle(c);
    return { text: (c.textContent||"").trim().slice(0, 30),
             disp: cs.display, ws: cs.whiteSpace, vis: vis(c) };
  });
  return {
    rootTextLen: (root.innerText || "").trim().length,
    blockCodeCount: blockCodes.length,
    inlineChipCount: inlineChips.length,
    chipBrokenCount: chipBroken,
    blockRender
  };
}"""

def serve(port, directory):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=directory)
    http.server.ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()

def build_baseline():
    if os.path.exists(VAR):
        shutil.rmtree(VAR)
    shutil.copytree(ROOT, VAR,
                    ignore=shutil.ignore_patterns("*.zip", "store-assets",
                                                  "_ablate_*", "out_*.png", "tests\\pgedge"))
    cj = os.path.join(VAR, "content.js")
    src = open(cj, encoding="utf-8").read()
    block = """      // 行内 chip 排除（pgedge.com 博客，MUI 主题）：不少站点给正文里的行内
      // <code> 钉 white-space:pre-wrap + display:inline-block——pre-wrap 是
      // 为保留 chip 内空格、inline-block 是让 chip 间可换行，都是行内 chip
      // 手法，不是块级代码。只看 white-space 会把全文行内码都判成块级，
      // clean.css 的 display:block 一落，段落被拆成"每块一行"
      // （"It's a simple DELETE FROM, or UPDATE, ..." 渲染成 7 行碎片）。
      // display 为行内级（inline/inline-block/inline-flex…）且文本确实
      // 单行 → 当 chip 跳过；文本真含换行（作者把多行代码塞进行内 code，
      // 如 tigerdata 的 white-space:pre 多行卡）仍按块级处理。
      if (/^inline/i.test(cs.display || "") && !multiLine) continue;
"""
    assert block in src, "inline-chip exclusion anchor not found"
    src = src.replace(block, "", 1)
    open(cj, "w", encoding="utf-8").write(src)

def audit(page):
    page.add_script_tag(content=STUB_JS)
    for css in CSS_FILES:
        page.add_style_tag(path=os.path.join(ROOT if page.url.startswith("http://127.0.0.1:867") else ".", css))
    for js in JS_FILES:
        base = ROOT if page.url.startswith("http://127.0.0.1:867") else VAR
        page.add_script_tag(path=os.path.join(base, js))
    page.evaluate("() => window.__crToggle()")
    page.wait_for_timeout(1200)
    return page.evaluate(AUDIT_JS)

def run_harness(browser, port, path):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.goto(f"http://127.0.0.1:{port}/{path}")
    page.wait_for_load_state("load")
    page.wait_for_timeout(300)
    r = audit(page)
    ctx.close()
    return r

def run_live(browser, url, base):
    # 线上页面：CSS/JS 从指定目录读取
    ctx = browser.new_context(viewport={"width": 1280, "height": 900},
                              user_agent=("Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                                          "AppleWebKit/537.36 (KHTML, like Gecko) "
                                          "Chrome/131.0.0.0 Safari/537.36"),
                              bypass_csp=True)
    page = ctx.new_page()
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_load_state("load")
    page.wait_for_timeout(1500)
    page.add_script_tag(content=STUB_JS)
    for css in CSS_FILES:
        page.add_style_tag(path=os.path.join(base, css))
    for js in JS_FILES:
        page.add_script_tag(path=os.path.join(base, js))
    page.evaluate("() => window.__crToggle()")
    page.wait_for_timeout(1500)
    r = page.evaluate(AUDIT_JS)
    ctx.close()
    return r

def main():
    threading.Thread(target=serve, args=(PORT_A, ROOT), daemon=True).start()
    if not os.path.exists(os.path.join(VAR, "content.js")):
        build_baseline()
    threading.Thread(target=serve, args=(PORT_B, VAR), daemon=True).start()

    cases = [
        ("tigerdata",   "tests/harness_tigerdata.html"),
        ("boringsql",   "tests/harness_boringsql.html"),
        ("thebuild",    "tests/harness_thebuild_codeblocks.html"),
        ("clickhouse",  "tests/harness_clickhouse_chdb.html"),
        ("grid",        "tests/harness_grid.html"),
    ]
    url = "https://www.pgedge.com/blog/pgedge-coldfront-a-cold-tier-you-can-write-to-in-postgres"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name, path in cases:
            a = run_harness(browser, PORT_A, path)
            b = run_harness(browser, PORT_B, path)
            print(f"--- {name} (harness) ---")
            print("  A(fixed)  :", json.dumps(a, ensure_ascii=False))
            print("  B(baseline):", json.dumps(b, ensure_ascii=False))
        a = run_live(browser, url, ROOT)
        b = run_live(browser, url, VAR)
        print("--- pgedge (live) ---")
        print("  A(fixed)  :", json.dumps(a, ensure_ascii=False))
        print("  B(baseline):", json.dumps(b, ensure_ascii=False))
        browser.close()

if __name__ == "__main__":
    main()
