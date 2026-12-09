# 调试：隔离验证 gtx mock 响应 + transGoogle 解析
import json, threading, functools, http.server, pathlib
from urllib.parse import parse_qs
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"D:\project\clean_read")
PORT = 8649
GTX = "**translate.googleapis.com/translate_a/single**"

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

threading.Thread(target=lambda: http.server.ThreadingHTTPServer(
    ("127.0.0.1", PORT), functools.partial(H, directory=str(ROOT))).serve_forever(),
    daemon=True).start()

PARSE_JS = r"""async () => {
  const body = new URLSearchParams({ client: "gtx", sl: "auto", tl: "zh-CN", dt: "t",
    q: "line one\nline two\nline three" });
  const resp = await fetch("https://translate.googleapis.com/translate_a/single",
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(), redirect: "manual" });
  const status = resp.status, ct = resp.headers.get("content-type");
  const text = await resp.text();
  let parsed = null, joined = null, err = null;
  try {
    const data = JSON.parse(text);
    parsed = Array.isArray(data) && Array.isArray(data[0]);
    joined = parsed ? data[0].map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : "")).join("") : null;
  } catch (e) { err = String(e); }
  return { status, ct, textHead: text.slice(0, 150), parsed, joined, err };
}"""

def handle(route):
    q = parse_qs(route.request.post_data or "").get("q", [""])[0]
    lines = q.split("\n")
    segs = []
    for i, line in enumerate(lines):
        t = "译-" + line[:12]
        if i < len(lines) - 1:
            t += "\n"
        segs.append([t, line])
    body = json.dumps([[segs], None, "en", "", "", "", []])
    print("MOCK q lines:", len(lines), "bodyLen:", len(body))
    route.fulfill(status=200, content_type="application/json", body=body)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context()
    page = ctx.new_page()
    page.route(GTX, handle)
    page.goto(f"http://127.0.0.1:{PORT}/tests/harness_google_batch.html")
    page.wait_for_load_state("load")
    out = page.evaluate(PARSE_JS)
    print(json.dumps(out, ensure_ascii=False, indent=1))
    browser.close()
