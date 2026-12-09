# 真实扩展 i18n 验证：
# 1) service worker 上下文里 chrome.i18n.getMessage —— 验证 _locales 真实生效（manifest 级）
# 2) 页面里以真实语言包做 chrome.i18n 桩 + 本地注入 —— 验证 content.js 取词路径（UI 级）
# 用法: python tests/i18n_ext_verify.py [en-US|zh-CN]
import sys, json, tempfile
from playwright.sync_api import sync_playwright

locale = sys.argv[1] if len(sys.argv) > 1 else "en-US"
LOCALE_DIR = "zh_CN" if locale.startswith("zh") else "en"
EXT = r"D:\project\clean_read"

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        tempfile.mkdtemp(prefix="cr_i18n_"),
        headless=False,
        locale=locale,
        viewport={"width": 1280, "height": 800},
        args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--lang=" + ("zh-CN" if locale.startswith("zh") else "en-US")],
    )
    page = ctx.new_page()
    page.goto("http://127.0.0.1:8642/tests/i18n_article.html")
    page.wait_for_load_state("load")
    page.wait_for_timeout(800)

    # ① SW 上下文验证真实 chrome.i18n
    sw_i18n = None
    try:
        sw = None
        for _ in range(10):
            if ctx.service_workers:
                sw = ctx.service_workers[0]
                break
            page.wait_for_timeout(300)
        if sw:
            sw_i18n = sw.evaluate("""() => ({
                uiLang: chrome.i18n.getUILanguage(),
                extName: chrome.i18n.getMessage('extName'),
                extDesc: chrome.i18n.getMessage('extDesc'),
                actionTitle: chrome.i18n.getMessage('actionTitle'),
                cmdDesc: chrome.i18n.getMessage('toggleCommandDesc'),
                copyBtn: chrome.i18n.getMessage('copy'),
            })""")
    except Exception as e:
        sw_i18n = {"error": str(e)[:200]}

    # ② 页面级：真实语言包做 chrome.i18n 桩（与浏览器行为等价：按 key 取当前 locale 的 message）
    page.evaluate("""async (locDir) => {
      const res = await fetch(`http://127.0.0.1:8642/_locales/${locDir}/messages.json`);
      const table = await res.json();
      window.__crListener = null;
      window.chrome = {
        runtime: { onMessage: { addListener(fn) { window.__crListener = fn; } } },
        i18n: { getMessage: (k) => (table[k] ? table[k].message : "") }
      };
      const load = (u) => new Promise((ok, bad) => {
        const s = document.createElement("script");
        s.src = u; s.onload = ok; s.onerror = () => bad(new Error("load " + u));
        document.head.appendChild(s);
      });
      for (const c of ["clean", "content", "highlight-github"])
        await (() => new Promise((ok, bad) => {
          const l = document.createElement("link");
          l.rel = "stylesheet"; l.href = `http://127.0.0.1:8642/styles/${c}.css`;
          l.onload = ok; l.onerror = () => bad(new Error("css " + c));
          document.head.appendChild(l);
        }))();
      for (const j of ["readability", "highlight.min"])
        await load(`http://127.0.0.1:8642/lib/${j === "readability" ? "readability.js" : "highlight.min.js"}`);
      await load("http://127.0.0.1:8642/content.js");
      return true;
    }""", LOCALE_DIR)
    page.wait_for_timeout(300)
    page.evaluate("() => window.__crListener({type:'CLEAN_READ_TOGGLE'}, null, ()=>{})")
    page.wait_for_timeout(1200)

    ui = page.evaluate("""() => {
      const fab = document.querySelector('.__cr-fab-btn__');
      const exitBtn = document.querySelector('.__cr-tb-exit__');
      const exportBtn = document.querySelector('.__cr-tb-export__');
      const labels = [...document.querySelectorAll('.__cr-fab-label__')].map(e => e.textContent);
      const copyBtn = document.querySelector('.__clean-read-copy-btn__');
      return {
        cleanActive: !!document.querySelector('[data-clean-read-root="1"]'),
        fabTitle: fab ? fab.title : null,
        labels, exitBtn: exitBtn ? exitBtn.textContent.trim() : null,
        exportBtn: exportBtn ? exportBtn.textContent.trim() : null,
        copyBtn: copyBtn ? copyBtn.textContent : null,
      };
    }""")
    page.keyboard.press("Escape")
    page.wait_for_timeout(800)
    restored = page.evaluate("() => !document.querySelector('[data-clean-read-root=\"1\"]')")
    ctx.close()

print(json.dumps({"locale": locale, "sw_i18n": sw_i18n, "ui": ui, "restoredAfterEsc": restored}, ensure_ascii=False, indent=1))
