# pgedge.com 博客（Next.js + MUI）净化后 "A cold tier you can write to" 一节
# 内容错乱复现/验证脚本
# 用法:
#   python tests/pgedge_repro.py            # 抓线上页面，净化前后截图 + 该节 DOM 审计
#   python tests/pgedge_repro.py --local    # 用已保存快照离线复现（弱保真）
# 输出:
#   tests/pgedge/*.{png,json}
import sys, json, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"D:\project\clean_read")
HERE = ROOT / "tests" / "pgedge"
URL = "https://www.pgedge.com/blog/pgedge-coldfront-a-cold-tier-you-can-write-to-in-postgres"
PORT = 8669
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# 与 background.js 的注入顺序一致
CSS_FILES = ["styles/clean.css", "styles/content.css", "styles/highlight-github.css"]
JS_FILES = ["lib/highlight.min.js",
            "lib/hl-javascript.min.js", "lib/hl-typescript.min.js",
            "lib/hl-python.min.js", "lib/hl-go.min.js", "lib/hl-rust.min.js",
            "lib/hl-java.min.js", "lib/hl-cpp.min.js", "lib/hl-sql.min.js",
            "lib/hl-bash.min.js", "lib/hl-shell.min.js", "lib/hl-json.min.js",
            "lib/hl-xml.min.js", "lib/hl-yaml.min.js", "lib/hl-markdown.min.js",
            "lib/hl-php.min.js", "lib/hl-ruby.min.js",
            "lib/readability.js", "content.js"]

SHIM = ("window.chrome={runtime:{onMessage:{addListener(fn){window.__crListener=fn;}}}};"
        "window.__crToggle=function(){window.__crListener({type:'CLEAN_READ_TOGGLE'},null,function(){});};")

AUDIT_JS = r"""() => {
  const desc = (el) => el ? (el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") +
      (typeof el.className === "string" && el.className.trim()
        ? "." + el.className.trim().split(/\s+/).slice(0, 4).join(".") : "")) : null;
  const root = document.querySelector("[data-clean-read-root]");
  if (!root) return { error: "no root", active: !!window.__cleanReadActive };

  // 找到 "A cold tier you can write to" 这一节：从标题起收集到下一个 h2 前的兄弟
  const heads = [...root.querySelectorAll("h2")];
  const sec = heads.find(h => /cold tier you can write to/i.test(h.textContent || ""));
  let sectionHtml = null, sectionText = null;
  if (sec) {
    let out = [sec.outerHTML];
    let s = sec.nextElementSibling;
    while (s && !/^H[12]$/.test(s.tagName)) { out.push(s.outerHTML); s = s.nextElementSibling; }
    sectionHtml = out.join("\n");
    sectionText = sectionHtml.replace(/<[^>]+>/g, "");
  }

  // 全文块序列（净化后根内前 60 个块级元素），检查顺序/重复
  const blocks = [...root.querySelectorAll("p,h2,h3,pre,li,table,img")].slice(0, 200)
    .map(el => ({
      tag: el.tagName.toLowerCase(),
      vis: !el.closest("[data-clean-read-hidden]") &&
           getComputedStyle(el).display !== "none",
      text: (el.textContent || "").trim().slice(0, 60)
    }));
  const hidden = [...root.querySelectorAll("[data-clean-read-hidden]")]
    .filter((n) => !n.parentElement.closest("[data-clean-read-hidden]"))
    .map((n) => ({ node: desc(n), textLen: (n.textContent || "").trim().length }))
    .filter((h) => h.textLen > 0).sort((a, b) => b.textLen - a.textLen).slice(0, 20);

  return {
    root: desc(root),
    rootTextLen: (root.innerText || "").trim().length,
    sectionHtml,
    blocks,
    hiddenTopLevel: hidden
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
            page.goto(f"http://127.0.0.1:{PORT}/tests/pgedge/page.html")
            page.wait_for_load_state("load")
        else:
            page.goto(URL, wait_until="domcontentloaded")
            page.wait_for_load_state("load")
            page.wait_for_timeout(2000)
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

        # 该节视图截图 + pre 实际计算样式（检查深浅底判定）
        sec_info = page.evaluate("""() => {
          const root = document.querySelector("[data-clean-read-root]");
          if (!root) return null;
          const heads = [...root.querySelectorAll("h2")];
          const sec = heads.find(h => /cold tier you can write to/i.test(h.textContent||""));
          if (!sec) return null;
          sec.scrollIntoView({block: "start"});
          const items = [];
          let s = sec.nextElementSibling;
          while (s && !/^H[12]$/.test(s.tagName)) {
            const cs = getComputedStyle(s);
            const r = s.getBoundingClientRect();
            items.push({tag: s.tagName, disp: cs.display, bg: cs.backgroundColor,
                        color: cs.color, white: cs.whiteSpace,
                        w: Math.round(r.width), h: Math.round(r.height),
                        text: (s.textContent||"").trim().slice(0, 60)});
            s = s.nextElementSibling;
          }
          return items;
        }""")
        page.wait_for_timeout(300)
        page.screenshot(path=str(HERE / "section_view.png"))
        print("--- section computed styles ---")
        print(json.dumps(sec_info, indent=2, ensure_ascii=False))
        # 对照：所有 pre 的深浅底判定
        pres = page.evaluate("""() => {
          const root = document.querySelector("[data-clean-read-root]");
          return [...root.querySelectorAll("pre")].map(p => ({
            dark: p.hasAttribute("data-clean-read-dark"),
            bg: getComputedStyle(p).backgroundColor,
            text: (p.textContent||"").trim().slice(0, 40)
          }));
        }""")
        print("--- all pre blocks ---")
        print(json.dumps(pres, indent=2, ensure_ascii=False))
        print(json.dumps({k: v for k, v in result.items() if k in
              ("root", "rootTextLen", "hiddenTopLevel")}, indent=2, ensure_ascii=False))
        print("--- section blocks ---")
        for b in result.get("blocks", []):
            print(f"{b['tag']:4} vis={b['vis']}  {b['text']}")
        browser.close()

if __name__ == "__main__":
    main()
