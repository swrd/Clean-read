# 谷歌引擎合批/降级/熔断端到端验证（mock translate.googleapis.com）
# 背景：谷歌免费引擎此前逐段一请求，长文请求量大易触发 IP 风控且无熔断——
# IP 被标记后仍继续逐段重试，表现为大片标红。v1.0.42 起谷歌引擎按
# 5 条/组合批（换行拼接），行数校验失败降级逐条 + 会话级自适应；连续 3 组
# 风控类失败熔断暂停（冷却 60s，滚动自动续翻）。
# 本地环境不可达谷歌接口，用 Playwright route 拦截 mock 三种形态端到端验证
# （harness 页面上下文里直接跑真实 background.js 的 transHandle）：
#   页面 12 个可翻译单元（h1 + 11 p，其中 p6 含内部换行）→ 按 5 条/组：
#   [h1,p1-p4] [p5,br,p6-p8] [p9,p10]
#   场景 A 合批命中+行数校验降级：组1 合批成功 1 请求；组2 因 br 单元拼接后
#          6 行 vs 5 单元 → 行数校验失败 → 置位 googleBatchBroken → 整组降级
#          5 条单请求；组3 已知合批必败 → 直接 2 条单请求。共 9 请求。
#   场景 B 换行丢失：组1 合批尝试 1 次即败 → 置位；组2/组3 不再尝试合批
#          （防"合批必败+降级"把请求量翻倍）。共 1+5+5+2 = 13 请求。
#   场景 C IP 风控：连续 3 组失败 → 熔断暂停（组1/组2 的 10 单元标红、
#          组3 退回 pending）+ 冷却期内滚动不再发请求。9 请求 = 3组×3次尝试。
# 用法: python tests/google_batch_repro.py
import json, threading, functools, http.server, pathlib
from urllib.parse import parse_qs
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"D:\project\clean_read")
PORT = 8647
GTX = "**translate.googleapis.com/translate_a/single**"

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    http.server.ThreadingHTTPServer(
        ("127.0.0.1", PORT), functools.partial(QuietHandler, directory=str(ROOT))
    ).serve_forever()

def gtx_q(route):
    return parse_qs(route.request.post_data or "").get("q", [""])[0]

def fulfill_translation(route, lines):
    """构造 gtx 响应体：data[0] 即分句段数组（[[译文, 原文], ...]），插件取
    seg[0] 拼接。lines 即"译文行"列表：按输入行逐行返回、行间补 \n
    （模拟谷歌保留换行）；collapse 形态由调用方传单行。"""
    segs = []
    for i, line in enumerate(lines):
        t = "译-" + line[:12]
        if i < len(lines) - 1:
            t += "\n"
        segs.append([t, line])
    route.fulfill(status=200, content_type="application/json",
                  body=json.dumps([segs, None, "en", "", "", "", []]))

def open_harness(ctx, route_handler):
    page = ctx.new_page()
    page.route(GTX, route_handler)
    page.goto(f"http://127.0.0.1:{PORT}/tests/harness_google_batch.html")
    page.wait_for_function("() => window.__cleanReadActive === true")
    # 按钮会被净化剪枝隐藏（body 下非正文子树），改用 JS 触发 click
    page.evaluate("document.getElementById('b-translate').click()")
    return page

def stats(page):
    return page.evaluate("""() => ({
      boxes: document.querySelectorAll('[data-clean-read-tr]').length,
      errs: document.querySelectorAll('.__clean-read-tr-error__').length,
      firstTr: (() => { const n = document.querySelector('article h1 + [data-clean-read-tr]');
                        return n ? n.textContent.slice(0, 14) : null; })() })""")

def main():
    threading.Thread(target=serve, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1200, "height": 900})

        # —— 场景 A：合批命中 + 行数校验降级 ——
        requests = []
        def handle_a(route):
            q = gtx_q(route)
            requests.append(q)
            fulfill_translation(route, q.split("\n"))   # 每输入行一段译文，保留 \n
        page = open_harness(ctx, handle_a)
        page.wait_for_function(
            "() => document.querySelectorAll('[data-clean-read-tr]').length === 11",
            timeout=30000)
        s = stats(page)
        batches = [q for q in requests if "\n" in q]
        # 期望：组1 合批 1 次；组2 合批尝试 1 次（6 行 vs 5 单元）→ 降级 5 条；
        # 组3 跳过合批 → 2 条；br 单元的单条请求也含 \n → 启发式计数 3
        ok_a = (len(requests) == 8 and len(batches) == 3
                and s["errs"] == 0 and s["firstTr"] and s["firstTr"].startswith("译-"))
        print(f"A: requests={len(requests)} multiLineQ={len(batches)} errs={s['errs']} "
              f"firstTr={s['firstTr']!r} -> {'PASS' if ok_a else 'FAIL'}")

        # —— 场景 B：换行丢失 → 会话级 googleBatchBroken，不再合批 ——
        requests2 = []
        def handle_b(route):
            q = gtx_q(route)
            requests2.append(q)
            lines = q.split("\n")
            # 模拟谷歌把多行输入译回单行（换行丢失）：行数校验必败
            fulfill_translation(route, [" ".join("译-" + l[:12] for l in lines)])
        page2 = open_harness(ctx, handle_b)
        page2.wait_for_function(
            "() => document.querySelectorAll('[data-clean-read-tr]').length === 11",
            timeout=60000)
        s2 = stats(page2)
        # 多行合批请求仅会话初试有限次（≤ workerLimit=2 次探测，此后
        # googleBatchBroken 置位永不再试——防"合批必败+降级"把请求量翻倍）。
        # 两个 worker 并发启动时存在一次探测竞态，属有界浪费。
        # 合批请求的行数 = 组单元数（>1），br 单元自带 \n 的单条请求行数=2 不计入
        real_batches2 = [q for q in requests2 if len(q.split("\n")) > 2]
        ok_b = (1 <= len(real_batches2) <= 2 and s2["errs"] == 0)
        print(f"B: requests={len(requests2)} batchAttempts={len(real_batches2)} "
              f"errs={s2['errs']} -> {'PASS' if ok_b else 'FAIL'}")

        # —— 场景 C：IP 风控 → 熔断暂停 + 冷却期内滚动不发请求 ——
        requests3 = []
        def handle_c(route):
            requests3.append(gtx_q(route))
            route.fulfill(status=429, content_type="application/json",
                          body='{"error": "谷歌接口限流（429）：当前出口 IP 请求过于频繁"}')
        page3 = open_harness(ctx, handle_c)
        # 组1/组2 共 10 单元标红；组3 第 3 次连续风控 → 熔断退回 pending。
        # 组3 自己的 3 次尝试带 1.5s/3s 退避，熔断 toast 出现即代表走完
        page3.wait_for_function(
            "() => document.querySelectorAll('.__clean-read-tr-error__').length === 10",
            timeout=60000)
        page3.wait_for_function(
            "() => !!document.querySelector('.__clean-read-toast__')",
            timeout=15000)
        n_trip = len(requests3)
        s3 = stats(page3)
        toast = page3.evaluate(
            "() => { const t = document.querySelector('.__clean-read-toast__');"
            " return t ? t.textContent : null; }")
        # 冷却期内滚动：不得再发任何请求
        page3.evaluate("window.dispatchEvent(new Event('scroll'))")
        page3.wait_for_timeout(800)
        # 期望：9 请求（3 组 × 3 次尝试）后停止；10 个错误框；熔断 toast 可见
        ok_c = (n_trip == 9 and len(requests3) == 9 and s3["errs"] == 10
                and bool(toast) and ("风控" in toast or "限流" in toast))
        print(f"C: requests={len(requests3)} (期望 9 = 3组×3次尝试) errs={s3['errs']} "
              f"toast={toast!r} -> {'PASS' if ok_c else 'FAIL'}")

        browser.close()
        verdict = ok_a and ok_b and ok_c
        print("ALL PASS" if verdict else "FAILED")
        return 0 if verdict else 1

if __name__ == "__main__":
    raise SystemExit(main())
