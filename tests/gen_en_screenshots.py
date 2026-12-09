# 生成英文版商店截图（1280×800）到 store-assets/en/
# 1 before / 2 after / 3 code+Copy / 4 FAB panel / 5 md preview
import json
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8642"
OUT = r"D:\project\clean_read\store-assets\en"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False, channel="chrome", args=["--window-size=1400,900"])
    page = browser.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page.goto(f"{BASE}/store-assets/en/demo_page.html")
    page.wait_for_load_state("load")
    page.wait_for_timeout(1200)

    # 1. 净化前
    page.screenshot(path=f"{OUT}/screenshot-1-before.png")
    print("shot 1 done")

    # 净化
    page.evaluate("() => window.__crToggle()")
    page.wait_for_timeout(1800)
    state = page.evaluate("""() => ({
      active: !!document.querySelector('[data-clean-read-root="1"]'),
      fabLabel: (document.querySelector('.__cr-fab-label__')||{}).textContent,
      copyBtn: (document.querySelector('.__clean-read-copy-btn__')||{}).textContent,
      pres: document.querySelectorAll('[data-clean-read-root="1"] pre').length
    })""")
    print("clean state:", json.dumps(state, ensure_ascii=False))
    assert state["active"], "净化未生效"

    # 2. 净化后（顶部：标题 + 第一段 + 首个代码块 + 右下角悬浮球）
    page.evaluate("() => window.scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_timeout(300)
    page.screenshot(path=f"{OUT}/screenshot-2-after.png")
    print("shot 2 done")

    # 3. 代码块特写：reflog 块 + Copy 按钮（hover pre 才显示）
    pres = page.locator('[data-clean-read-root="1"] pre')
    n = pres.count()
    target = pres.nth(1) if n > 1 else pres.first
    target.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    target.hover()
    page.wait_for_timeout(400)
    page.screenshot(path=f"{OUT}/screenshot-3-code.png")
    print("shot 3 done")

    # 4. 悬浮球面板展开（英文标签）
    fab = page.locator(".__cr-fab-btn__")
    fab.hover()
    page.wait_for_timeout(500)
    panel = page.evaluate("""() => {
      const card = document.querySelector('.__cr-fab-card__');
      const cs = card ? getComputedStyle(card.closest('.__cr-fab-panel__')) : null;
      return { visible: cs ? cs.visibility === 'visible' : false,
               labels: [...document.querySelectorAll('.__cr-fab-label__')].map(e => e.textContent),
               exit: (document.querySelector('.__cr-tb-exit__')||{}).textContent };
    }""")
    print("panel:", json.dumps(panel, ensure_ascii=False))
    assert panel["visible"] and panel["labels"] == ["Font size", "Width"], "面板未展开或非英文"
    page.screenshot(path=f"{OUT}/screenshot-4-panel.png")
    print("shot 4 done")

    # 5. 导出的 Markdown 在编辑器中
    page.goto(f"{BASE}/store-assets/en/md_preview.html")
    page.wait_for_load_state("load")
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/screenshot-5-export.png")
    print("shot 5 done")

    browser.close()
print("all done ->", OUT)
