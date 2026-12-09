# postgres.ai 修复（主题属性翻转/footer 剪枝/figure 按钮剪枝/元素级限宽放开）的回归对拍：
# 站点 A = 当前代码；站点 B = 撤销本次 4 处改动后的基线（对当前树做字符串反向修补）。
# 对全部 tests/harness_*.html 逐一加载净化，审计可读性（低对比文字数）与根定位，
# 两边差异即为本次改动的影响面。用法: python tests/regress_postgresai_fix.py
import os, shutil, threading, functools, http.server, json
from playwright.sync_api import sync_playwright

ROOT = r"D:\project\clean_read"
VAR = os.path.join(ROOT, "tests", "_ablate_postgresai_fix")
PORT_A = 8646   # 当前代码
PORT_B = 8647   # 基线（撤销本次改动）

STUB_JS = """
window.chrome = {runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};
window.__crToggle = function(){ window.__crListener({type:"CLEAN_READ_TOGGLE"}, null, function(){}); };
"""

# —— 基线反向修补（与本次修复一一对应；行为级撤销，注释可留）——
def build_baseline():
    if os.path.exists(VAR):
        shutil.rmtree(VAR)
    shutil.copytree(ROOT, VAR,
                    ignore=shutil.ignore_patterns("*.zip", "store-assets",
                                                  "_ablate_*", "out_*.png"))
    cj = os.path.join(VAR, "content.js")
    src = open(cj, encoding="utf-8").read()

    # 1) 撤销主题翻转调用（函数本体保留但不再被调用）
    call_block = """
    // 1.2 站点主题属性翻转（如 Docusaurus 的 html[data-theme="dark"]）。
    //     必须在所有 computedStyle 采样/锁定（1.4~1.8）之前执行——
    //     翻转后各组件走站点自己的浅色主题配色，采样到的就是浅色值。
    flipSiteThemeToLight();
"""
    assert call_block in src, "flip call block anchor not found"
    src = src.replace(call_block, "", 1)

    # 2) 撤销 Docusaurus 挂载点
    src = src.replace('      "#__docusaurus",      // Docusaurus（React SSG，水合后组件树挂在此节点）\n', "", 1)

    # 3) 撤销 footer 剪枝选择器与长度阈值防御
    sel_block = """    // article 内的 <footer> 按语义是文末元信息（标签行/编辑链接/分享条），
    // 属站点组件而非正文。短文本的整条剪除（如 Docusaurus 博客文末的
    // "Tags: …" 行与 "Edit this page" 链接）；罕见把正文装进 footer 的
    // 老主题由回调里的 holdsArticleBody 与长度阈值（600 字符）双重放行。
    "footer",
"""
    assert sel_block in src, "footer selector anchor not found"
    src = src.replace(sel_block, "", 1)
    guard = """          // 防御（footer 长度阈值）：正文根内的 <footer> 几乎都是短文本的
          // 文末站点组件（标签行/编辑链接），整条剪除；个别老主题把大段
          // 正文装进 footer 的，超过 600 字符即视为正文内容放行。
          if (tag === "footer" && ((node.innerText || "").trim().length > 600)) return;
"""
    assert guard in src, "footer guard anchor not found"
    src = src.replace(guard, "", 1)

    # 4) 撤销 figure icon-only 按钮剪枝
    figbtn = """    // 图表操作按钮：figure 内的 icon-only button（放大镜/灯箱触发器等）。
    // 其 svg 图标已被通用剪枝清走，只剩一个空壳小按钮悬在图上；它打开的
    // 灯箱 modal 又在净化中随非正文分支隐藏——阅读模式里没有任何作用，
    // 整颗剪除（图表内嵌播放器等带文字的按钮保留）。
    try {
      root.querySelectorAll("figure button").forEach((btn) => {
        if ((btn.innerText || "").trim().length <= 2) {
          txnAttr(btn, "data-clean-read-hidden", "1");
          txnStyle(btn, "display", "none", true);
        }
      });
    } catch (e) { /* 忽略 */ }

    pruneShareBars(root);
"""
    assert figbtn in src, "figure button anchor not found"
    src = src.replace(figbtn, "    pruneShareBars(root);\n", 1)
    open(cj, "w", encoding="utf-8", newline="").write(src)

    cs = os.path.join(VAR, "styles", "clean.css")
    css = open(cs, encoding="utf-8").read()
    i = css.find("/* 同上的元素级文本列：")
    j = css.find("}\n", css.find("max-width: none !important;", i)) + 2
    assert i > 0 and j > i, "clean.css element-level release anchor not found"
    css = css[:i] + css[j:]
    open(cs, "w", encoding="utf-8", newline="").write(css)

def serve(port, directory):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=directory)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def ensure_runtime(page, port):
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
  const chain = [];
  for (let c = root; c && c !== document.body; c = c.parentElement) {
    chain.push(c.tagName.toLowerCase() + "." + String(c.className).split(" ").slice(0, 2).join("."));
  }
  const h1 = root.querySelector("h1");
  const bodyEls = root.querySelectorAll("p,h2,h3,li,pre,img,table").length;
  const visibleEls = [...root.querySelectorAll("p,h2,h3,li,pre,img,table")]
    .filter((el) => !el.closest("[data-clean-read-hidden]") &&
      el.getClientRects().length > 0).length;
  return { total, badCount: bad.length, bad: bad.slice(0, 6).sort(),
           root: chain[0] || null, containsH1: !!(h1 && root.contains(h1)),
           bodyEls, visibleEls };
}"""

def run_page(page, port, name):
    try:
        page.goto(f"http://127.0.0.1:{port}/tests/{name}", timeout=20000)
    except Exception as e:
        return {"error": f"goto: {e}"}
    ensure_runtime(page, port)
    try:
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(900)
        return page.evaluate(AUDIT_JS)
    except Exception as e:
        return {"error": f"toggle/audit: {e}"}

def main():
    build_baseline()
    sa = serve(PORT_A, ROOT)
    sb = serve(PORT_B, VAR)
    harnesses = sorted(f for f in os.listdir(os.path.join(ROOT, "tests"))
                       if f.startswith("harness_") and f.endswith(".html"))
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        worse = []
        for name in harnesses:
            page = ctx.new_page()
            a = run_page(page, PORT_A, name)
            page2 = ctx.new_page()
            b = run_page(page2, PORT_B, name)
            page.close(); page2.close()
            ea, eb = a.get("error"), b.get("error")
            if ea or eb:
                print(f"[SKIP] {name}: A={ea} B={eb}")
                continue
            d_bad = a["badCount"] - b["badCount"]
            d_vis = a["visibleEls"] - b["visibleEls"]
            flag = ""
            if d_bad > 0:
                flag += " !!BAD-WORSE"
                worse.append(name)
            if a.get("root") != b.get("root") or a.get("containsH1") != b.get("containsH1"):
                flag += " !ROOT"
            print(f"{name:42s} bad: {b['badCount']:>3}->{a['badCount']:>3} ({d_bad:+d})"
                  f"  visEls: {b['visibleEls']:>3}->{a['visibleEls']:>3} ({d_vis:+d})"
                  f"  root: {a.get('root')} h1={a.get('containsH1')}{flag}")
            if flag and "BAD-WORSE" in flag:
                print("   A bad:", json.dumps(a["bad"], ensure_ascii=False))
                print("   B bad:", json.dumps(b["bad"], ensure_ascii=False))
        browser.close()
    print("\nRESULT:", "REGRESSION FOUND: " + ", ".join(worse) if worse else
          "no readability regressions across all harnesses")

if __name__ == "__main__":
    main()
