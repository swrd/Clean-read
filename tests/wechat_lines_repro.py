# 微信文章(PostgreSQL 19 特性前瞻)净化后"很多横线"复现/回归脚本
# 来源: https://mp.weixin.qq.com/s/QU7caXnXJjnyaouItx2jdw
# 背景: 该文是 Word 粘贴流——97 个 h1/h2 里 40 个是纯空行、其余多为
#   font-weight:400/font-size:medium 的普通正文段。clean.css 给 h1/h2
#   一律大字号加粗+底边框：空标题→一根 9px 下划横线（满屏几十根横线），
#   带字伪标题→正文每段被错误放大加粗并画线。
# 修复: content.js normalizeFakeHeadings —— 空标题移除；伪标题打
#   data-clean-read-plain-heading 标，clean.css 按正文段落渲染。
# 用法: python tests/wechat_lines_repro.py
# 输出:
#   tests/out_wechat_lines_after.png
#   退出码 0=无横线且正文完整, 1=回归
import sys, json, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = r"D:\project\clean_read"
PORT = 8657

DIAG_JS = r"""() => {
  const root = document.querySelector("[data-clean-read-root]");
  if (!root) return { active: !!window.__cleanReadActive, root: null };
  const heads = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  // 残留横线：低矮元素且带可见底边框且无文本（表格边框的 cell 有文本或属
  // table 结构，先排除 table 内部）
  let strayLines = 0;
  root.querySelectorAll("*").forEach((el) => {
    if (el.closest("table,pre")) return;
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    const noText = !(el.innerText || "").trim();
    if (r.height <= 12 && r.width > 40 && noText && st.borderBottomWidth !== "0px") strayLines++;
  });
  return {
    active: true,
    totalHeadings: heads.length,
    markedPlain: heads.filter((h) => h.hasAttribute("data-clean-read-plain-heading")).length,
    emptyHeadingsLeft: heads.filter((h) => !(h.innerText || "").trim()).length,
    strayLines,
    textLen: (root.innerText || "").length,
    paras: [...root.querySelectorAll("p")].length,
  };
}"""

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()

def main():
    threading.Thread(target=serve, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 1000})
        url = f"http://127.0.0.1:{PORT}/tests/harness_wechat_lines.html"

        page.goto(url)
        page.wait_for_load_state("load")
        page.wait_for_timeout(400)
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(1200)
        page.screenshot(path=f"{ROOT}/tests/out_wechat_lines_after.png", full_page=True)
        diag = page.evaluate(DIAG_JS)
        print(json.dumps(diag, indent=2, ensure_ascii=False))

        ok = (diag["active"] and diag["strayLines"] == 0
              and diag["emptyHeadingsLeft"] == 0
              and diag["markedPlain"] > 0          # 伪标题被识别并打标
              and diag["totalHeadings"] > 10       # 真标题层级保留
              and diag["textLen"] > 10000)         # 正文完整未被误删
        print("== VERDICT:", "PASS - no stray lines, body intact" if ok else "FAIL - regression")
        browser.close()
        sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
