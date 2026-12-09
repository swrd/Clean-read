# Elementor 页面构建器站点的净化回归（stormatics.tech 事故的通用化验证）
# 用法:
#   python tests/elementor_regress.py                      # 用当前 content.js
#   python tests/elementor_regress.py --content <path>     # 换用其他 content.js（如旧版基线）对拍
# 断言 tests/harness_elementor.html 净化后：正文标记全部可见、NOISE-* 站点组件全部隐藏。
import sys, json, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"D:\project\clean_read")
PORT = 8646

MUST_SHOW = ["Tuning autovacuum for large tables", "META-DATE", "TOC-TITLE",
             "BODY-P1", "BODY-P2", "BODY-P3", "ALTER TABLE events", "WIDTH-WIDGET"]
MUST_HIDE = ["NOISE-LOGO", "NOISE-MENU", "NOISE-CTA", "NOISE-SHARE", "NOISE-AUTHOR", "NOISE-NAV",
             "NOISE-RELATED", "NOISE-FORM", "NOISE-WPWIDGET", "NOISE-COMMENTS", "NOISE-FOOTER"]
MUST_SHOW_IMG = ["featured", "body-figure"]

CHECK_JS = r"""([show, hide, imgs]) => {
  const vis = (el) => {
    if (!el || el.closest("[data-clean-read-hidden]")) return false;
    for (let c = el; c; c = c.parentElement) {
      const cs = getComputedStyle(c);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const holder = (marker) => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (w.currentNode.textContent.includes(marker)) return w.currentNode.parentElement;
    // 文字被拆成多个节点（代码高亮后的 span）：取 textContent 含标记的最深元素
    // （文档序中最后一个命中者——祖先先于后代出现）
    let deepest = null;
    for (const el of document.body.querySelectorAll("*")) if (el.textContent.includes(marker)) deepest = el;
    return deepest;
  };
  const root = document.querySelector("[data-clean-read-root]");
  const out = { root: root ? root.tagName.toLowerCase() + "." + [...root.classList].slice(0, 4).join(".") : null,
                show: {}, hide: {}, img: {} };
  for (const m of show) out.show[m] = vis(holder(m));
  for (const m of hide) out.hide[m] = !vis(holder(m));
  for (const alt of imgs) out.img[alt] = vis(document.querySelector(`img[alt="${alt}"]`));
  // 代码块须经插件高亮（hljs 类名）且注入了复制按钮
  const pre = [...document.querySelectorAll("pre")].find((p) => p.textContent.includes("ALTER TABLE"));
  out.show["code highlighted + copy button"] = !!(pre && vis(pre) && pre.querySelector("[class*='hljs-']") &&
    (pre.querySelector(".__clean-read-copy-btn__") || pre.parentElement.querySelector(".__clean-read-copy-btn__")));
  return out;
}"""

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()

def main():
    alt = sys.argv[sys.argv.index("--content") + 1] if "--content" in sys.argv else None
    threading.Thread(target=serve, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        if alt:
            body = pathlib.Path(alt).read_text(encoding="utf-8")
            page.route("**/content.js*", lambda r: r.fulfill(status=200, body=body,
                                                              content_type="application/javascript"))
        page.goto(f"http://127.0.0.1:{PORT}/tests/harness_elementor.html", wait_until="load")
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(800)
        res = page.evaluate(CHECK_JS, [MUST_SHOW, MUST_HIDE, MUST_SHOW_IMG])
        page.screenshot(path=str(ROOT / "tests" / "out_elementor_after.png"), full_page=True)
        browser.close()

    print("content.js:", alt or "current", "| root:", res["root"])
    failed = 0
    for group, label in (("show", "visible"), ("hide", "hidden "), ("img", "img vis")):
        for k, ok in res[group].items():
            failed += 0 if ok else 1
            print(f"  [{'PASS' if ok else 'FAIL'}] {label}  {k}")
    print(f"{'ALL PASS' if not failed else f'{failed} FAILED'}")
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
