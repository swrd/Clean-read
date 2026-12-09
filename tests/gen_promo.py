# 生成中英文宣传图（1400x560 marquee / 440x280 small × zh/en）
# 用真实 Chrome headless 渲染 promo.html，逐尺寸独立开页面截图——
# 与 IAB 截屏合成器的重影问题隔离（先起 http 服务再运行本脚本）。
#   用法: python tests/gen_promo.py   （服务: python -m http.server 8141）
import os
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8141"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store-assets")

JOBS = [
    ("promo-marquee-1400x560.png", 1400, 560, "zh"),
    ("promo-small-440x280.png",    440,  280, "zh"),
    ("en/promo-marquee-1400x560.png", 1400, 560, "en"),
    ("en/promo-small-440x280.png",    440,  280, "en"),
]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, channel="chrome")
    for name, w, h, lang in JOBS:
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        page.goto(f"{BASE}/store-assets/promo.html?gen={os.path.basename(name)}#w={w}&h={h}&lang={lang}")
        page.wait_for_load_state("load")
        page.wait_for_function("window.__promoReady === true")
        page.wait_for_timeout(300)
        dst = os.path.join(OUT, name.replace("/", os.sep))
        page.screenshot(path=dst)
        print(f"{name}: saved")
        page.close()
    browser.close()
print("all promos done ->", OUT)
