# Blogger/blogspot(Contempo 主题)净化复现/验证脚本
# 背景:karenjex.blogspot.com 文章页净化后整页空白。
#   Blogger 把整站内容区都命名为 widget(正文容器 #Blog1 的 class 是
#   "widget Blog"),文章页通用选择器命中 main 后,#Blog1 作为根的后代
#   会被 [class*='widget'] 剪枝整条隐藏——表现为净化后白屏。
# 用法: python tests/blogger_repro.py
# 输出:
#   tests/out_blogger_before.png / out_blogger_after.png
#   净化后正文可见性诊断(标题/段落/幻灯片图片数量)
#   退出码 0=正文完整可见, 1=正文被隐藏(bug 复现)
import sys, json, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = r"D:\project\clean_read"
PORT = 8643

DIAG_JS = r"""() => {
  const visible = (el) => {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const root = document.querySelector("[data-clean-read-root]");
  const blog1 = document.getElementById("Blog1");
  const post = document.querySelector(".post");
  const body = document.querySelector(".post-body");
  const hiddenCount = document.querySelectorAll("[data-clean-read-hidden]").length;
  const visibleImgs = body
    ? [...body.querySelectorAll("img")].filter(visible).length
    : 0;
  const visibleParas = body
    ? [...body.querySelectorAll("p")].filter(visible).length
    : 0;
  return {
    active: !!window.__cleanReadActive,
    root: root ? root.tagName + "#" + root.id + "." + root.className : null,
    blog1Display: blog1 ? getComputedStyle(blog1).display : "no-el",
    blog1Hidden: blog1 ? blog1.hasAttribute("data-clean-read-hidden") : null,
    titleVisible: visible(document.querySelector(".post-title")),
    visibleParas,
    visibleImgs,
    sidebarGone: !visible(document.querySelector(".post-sidebar")),
    commentsGone: !visible(document.querySelector("#comments")),
    hiddenCount,
  };
}"""

# 阶段 2:模拟命中 blogspot 站点规则(harness host 是 127.0.0.1,向
# SITE_RULES 头部 unshift 同款规则——findArticle 闭包引用同一数组)。
# 验证 root 锚定 div.post 后净化完整:标题/正文/幻灯片可见,Share/标签
# 侧栏与评论区剪除。
PHASE2_JS = r"""() => {
  window.CleanReadability.SITE_RULES.unshift(
    { host: "127.0.0.1", selector: "body.item-view .post" });
}"""

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()

def check(diag, expectPostRoot):
    ok = (diag["active"] and diag["titleVisible"]
          and diag["visibleParas"] >= 15 and diag["visibleImgs"] >= 14
          and not diag["blog1Hidden"])
    if expectPostRoot:
        # 根无 id 时会被插件标记为 #__clean_read_root__,只按 class 判断
        ok = ok and "post" in diag["root"].split(".") and diag["sidebarGone"]
    print("== VERDICT:", "PASS - article visible" if ok else "FAIL - article hidden")
    return ok

def main():
    threading.Thread(target=serve, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        url = f"http://127.0.0.1:{PORT}/tests/harness_blogger.html"

        # —— 阶段 1:通用路径(host 未命中站点规则,生产 blogspot 域外页面)——
        page.goto(url)
        page.wait_for_load_state("load")
        page.wait_for_timeout(300)
        page.screenshot(path=f"{ROOT}/tests/out_blogger_before.png")
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(600)
        page.screenshot(path=f"{ROOT}/tests/out_blogger_after.png", full_page=True)
        diag = page.evaluate(DIAG_JS)
        print("== phase 1: generic root (defense path) ==")
        print(json.dumps(diag, indent=2, ensure_ascii=False))
        ok = check(diag, expectPostRoot=False)

        # —— 阶段 2:站点规则路径(模拟 blogspot 域命中,root 锚定 div.post)——
        page.goto(url)
        page.wait_for_load_state("load")
        page.wait_for_timeout(300)
        page.evaluate(PHASE2_JS)
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(600)
        page.screenshot(path=f"{ROOT}/tests/out_blogger_after_siterule.png", full_page=True)
        diag = page.evaluate(DIAG_JS)
        print("== phase 2: site rule root (.post) ==")
        print(json.dumps(diag, indent=2, ensure_ascii=False))
        ok = check(diag, expectPostRoot=True) and ok

        browser.close()
        sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
