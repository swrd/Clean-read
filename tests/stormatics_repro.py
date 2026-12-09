# stormatics.tech（WordPress + Elementor）净化后"无法正常查看内容"复现/验证脚本
# 用法:
#   python tests/stormatics_repro.py            # 抓取线上页面（过 hcdn JS 挑战），保存渲染后 DOM 并复现
#   python tests/stormatics_repro.py --local    # 用已保存的 tests/stormatics/live.html 离线复现
# 输出:
#   tests/stormatics/live.html                  渲染后 DOM 快照（仅在线模式写入）
#   tests/out_stormatics_before.png / out_stormatics_after.png
#   正文根定位 + 根内被剪枝节点（命中哪条规则）+ 正文块可见性审计
import sys, json, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"D:\project\clean_read")
URL = "https://stormatics.tech/blogs/postgresql-minor-version-upgrade-rhel-9"
SNAP = ROOT / "tests" / "stormatics" / "live.html"
PORT = 8643
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# 与 background.js 的注入顺序一致
CSS_FILES = ["styles/clean.css", "styles/content.css", "styles/highlight-github.css"]
JS_FILES = ["lib/highlight.min.js", "lib/hl-sql.min.js", "lib/hl-bash.min.js",
            "lib/hl-shell.min.js", "lib/readability.js", "content.js"]

SHIM = ("window.chrome={runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};"
        "window.__crToggle=function(){window.__crListener({type:'CLEAN_READ_TOGGLE'},null,function(){});};")

AUDIT_JS = r"""() => {
  // 与 content.js PRUNE_SELECTORS 保持一致，用于标注每个被剪节点命中的规则
  const PRUNE = ["script","style","iframe","noscript","template","svg",
    ".ad",".ads",".advert",".advertisement",".ad-container",
    "[class*='banner']","[class*='share']","[class*='social']",
    "[class*='comment']","[id*='comment']","[class*='recommend']","[class*='related']",
    "[class*='sidebar']","[class*='widget']","[class*='subscribe']","[class*='subscription']",
    "[class*='newsletter']","[class*='popup']","[class*='modal']","[class*='breadcrumb']",
    "[class*='pagination']","[class*='author-bio']","[class*='tags']",
    "[class*='author-info']","[id*='author-info']","[class*='author-box']","[class*='author-card']",
    "[class*='post-nav']",".nav-single","#nav-below",".post-comments","#comment-list","#disqus_thread",
    "[role='banner']","[role='navigation']","aside","ins.adsbygoogle"];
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
  for (const sel of ["p", "h2", "h3", "pre", "li", "table", "img"]) {
    const all = [...root.querySelectorAll(sel)];
    blocks[sel] = { total: all.length, visible: all.filter(vis).length };
  }
  const hidden = [...root.querySelectorAll("[data-clean-read-hidden]")]
    .filter((n) => !n.parentElement.closest("[data-clean-read-hidden]"))   // 只列最外层
    .map((n) => ({
      node: desc(n),
      textLen: (n.textContent || "").trim().length,
      rules: PRUNE.filter((s) => { try { return n.matches(s); } catch (e) { return false; } })
    }))
    .filter((h) => h.textLen > 0)
    .sort((a, b) => b.textLen - a.textLen)
    .slice(0, 15);
  const chain = [];
  for (let c = root; c && c !== document.body; c = c.parentElement) chain.push(desc(c));
  // 不可见正文块的去向：被插件剪枝（列出命中的剪枝祖先）还是站点自身 CSS 隐藏
  const invisible = [...root.querySelectorAll("p,h2,h3,pre,img")].filter((el) => !vis(el)).map((el) => {
    const pruned = el.closest("[data-clean-read-hidden]");
    let siteHidden = null;
    if (!pruned) {
      for (let c = el; c && c !== root; c = c.parentElement) {
        if (getComputedStyle(c).display === "none") { siteHidden = desc(c); break; }
      }
    }
    return { el: desc(el), text: (el.textContent || el.getAttribute("data-src") || "").trim().slice(0, 50),
             prunedBy: pruned ? desc(pruned) : null, siteHidden };
  });
  return {
    root: desc(root),
    rootChain: chain.slice(0, 8),
    rootContainsH1: !!(h1 && root.contains(h1)),
    h1Visible: !!(h1 && vis(h1)),
    rootTextLen: (root.textContent || "").trim().length,
    rootVisibleTextLen: (root.innerText || "").trim().length,
    blocks,
    hiddenTopLevel: hidden,
    invisibleBlocks: invisible,
    // 根外仍可见、带文字的浮层（Cookie 弹窗等应已随非正文分支隐藏）
    overlaysOutsideRoot: [...document.body.querySelectorAll("*")].filter((el) => {
      if (root.contains(el) || el.contains(root) || !vis(el)) return false;
      if (el.closest("#__clean_read_toolbar__") || /^__cr|__clean-read/.test(el.className || "")) return false;
      const p = getComputedStyle(el).position;
      return (p === "fixed" || p === "sticky") && (el.innerText || "").trim();
    }).map((el) => ({ el: desc(el), text: (el.innerText || "").trim().slice(0, 50) })),
  };
}"""

# 滚动整页触发站点懒加载（LiteSpeed data-src → src），再核对可见图片是否真正加载
IMAGES_JS = r"""async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = document.documentElement.scrollHeight;
  for (let y = 0; y <= H; y += 500) { window.scrollTo(0, y); await sleep(120); }
  await sleep(1500);
  const root = document.querySelector("[data-clean-read-root]");
  return [...root.querySelectorAll("img")].map((img) => ({
    src: (img.currentSrc || img.src || "").slice(-60),
    visible: img.getClientRects().length > 0 && !img.closest("[data-clean-read-hidden]"),
    natural: img.naturalWidth + "x" + img.naturalHeight,
    rendered: Math.round(img.getBoundingClientRect().width) + "x" + Math.round(img.getBoundingClientRect().height),
  }));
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
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-blink-features=AutomationControlled"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, user_agent=UA,
                                  bypass_csp=True, locale="en-US")
        page = ctx.new_page()
        if local:
            threading.Thread(target=serve, daemon=True).start()
            page.goto(f"http://127.0.0.1:{PORT}/tests/stormatics/live.html")
            page.wait_for_load_state("load")
        else:
            page.goto(URL, wait_until="domcontentloaded")
            # hcdn JS 挑战：约 3s 计算后 POST 再 reload，等到真正的文章标题出现
            page.wait_for_function("() => !/Checking your browser/i.test(document.title)",
                                   timeout=45000)
            page.wait_for_load_state("load")
            # 真实用户时序：Cookie 同意弹窗由脚本延迟插入，用户通常在它出现后才点插件。
            # 净化后才插入的浮层插件不处理（无 MutationObserver），先等它出现再净化。
            try:
                page.get_by_text("This website uses cookies").first.wait_for(timeout=15000)
                print("cookie banner appeared before activation")
            except Exception:
                print("cookie banner did not appear within 15s")
            page.wait_for_timeout(500)
            SNAP.parent.mkdir(parents=True, exist_ok=True)
            SNAP.write_text("<!DOCTYPE html>\n" + page.evaluate("document.documentElement.outerHTML"),
                            encoding="utf-8")
            print("saved", SNAP, SNAP.stat().st_size, "bytes")
        print("title:", page.title())
        page.screenshot(path=str(ROOT / "tests" / "out_stormatics_before.png"))

        inject(page)
        page.evaluate("() => window.__crToggle()")
        page.wait_for_timeout(1200)
        page.screenshot(path=str(ROOT / "tests" / "out_stormatics_after.png"))
        print(json.dumps(page.evaluate(AUDIT_JS), indent=2, ensure_ascii=False))
        print("== images after scroll ==")
        print(json.dumps(page.evaluate(IMAGES_JS), indent=2, ensure_ascii=False))
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(300)
        page.screenshot(path=str(ROOT / "tests" / "out_stormatics_after_full.png"), full_page=True)
        browser.close()

if __name__ == "__main__":
    main()
