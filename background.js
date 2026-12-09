// background.js — Service Worker
// 职责：监听工具栏图标点击 / 快捷键，向当前 tab 注入 content.js
// 用 chrome.scripting.executeScript 动态注入，避免在所有页面预注入造成浪费。

const CONTENT_SCRIPT_FILES = [
  // 先注入依赖库（高亮 + 语言包），再注入主脚本
  "lib/highlight.min.js",
  "lib/hl-javascript.min.js",
  "lib/hl-typescript.min.js",
  "lib/hl-python.min.js",
  "lib/hl-go.min.js",
  "lib/hl-rust.min.js",
  "lib/hl-java.min.js",
  "lib/hl-cpp.min.js",
  "lib/hl-sql.min.js",
  "lib/hl-bash.min.js",
  "lib/hl-shell.min.js",
  "lib/hl-json.min.js",
  "lib/hl-xml.min.js",
  "lib/hl-yaml.min.js",
  "lib/hl-markdown.min.js",
  "lib/hl-php.min.js",
  "lib/hl-ruby.min.js",
  // 正文提取算法
  "lib/readability.js",
  // 主逻辑（最后注入，负责净化/还原）
  "content.js"
];

const CSS_FILES = [
  "styles/clean.css",
  "styles/content.css",
  "styles/highlight-github.css"
];

/**
 * 向指定 tab 注入本扩展的内容脚本与样式。
 * 用 func 形式注入以保证按顺序执行，files 形式并行可能乱序。
 */
async function injectIntoTab(tabId) {
  try {
    // 先注入 CSS（即使重复注入浏览器会自动去重，且我们用 id 标记）
    for (const css of CSS_FILES) {
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: [css]
      });
    }
    // 按顺序注入 JS
    for (const file of CONTENT_SCRIPT_FILES) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [file]
      });
    }
    // 注入完成后发送 toggle 指令
    await chrome.tabs.sendMessage(tabId, { type: "CLEAN_READ_TOGGLE" });
  } catch (err) {
    // 常见错误：chrome:// 页面、Web Store、文件页等无法注入
    console.warn("[CleanRead] 注入失败:", err);
    // 给用户一个友好提示（通过设置 badge）
    chrome.action.setBadgeText({ text: "!", tabId });
    chrome.action.setBadgeBackgroundColor({ color: "#dc2626", tabId });
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId }), 2000);
  }
}

// 点击工具栏图标
chrome.action.onClicked.addListener((tab) => {
  if (!tab.id) return;
  injectIntoTab(tab.id);
});

// 内容脚本退出净化（快照还原路径）时通知：移除 insertCSS 注入的样式。
// insertCSS 的样式不属于 DOM——快照替换 documentElement 还原原网页后，
// 这些样式仍挂在标签页上，clean.css 的 html,body{background:#fafafa}
// 会把深色站点的底色强制改成白色（表现为"退出后原网页变白"）。
// reload 还原路径不需要此消息：跨文档导航本身就会清掉注入样式。
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "CLEAN_READ_REMOVE_CSS" && sender.tab && sender.tab.id) {
    const tabId = sender.tab.id;
    // 已激活状态下再次点击图标会再注入一轮 CSS（insertCSS 不去重），
    // removeCSS 每次只移除一份注册，多移除几遍把重复注册清干净；
    // 没有可移除的注册时报错，直接忽略
    for (let i = 0; i < 4; i++) {
      for (const css of CSS_FILES) {
        chrome.scripting
          .removeCSS({ target: { tabId }, files: [css] })
          .catch(() => { /* 忽略 */ });
      }
    }
    sendResponse({ ok: true });
  }
  return false;
});

// 快捷键
chrome.commands.onCommand.addListener((command) => {
  if (command !== "toggle-clean-read") return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (tab && tab.id) injectIntoTab(tab.id);
  });
});

// ===================== 翻译请求代理（双语对照功能） =====================
// MV3 内容脚本的跨域 fetch 受页面 CORS 限制，标准做法是在 background 发起。
// 对应 origin 的运行时授权由授权页 grant.html 完成（见 docs/adr/0003），
// 本处只按引擎调用接口。
// 三个引擎：谷歌（免费）/ DeepL（Key）/ LLM（OpenAI 兼容）。
// （微软免费引擎已移除：微软下线了面向扩展的免费端点，见 docs/adr/0004。）

const TRANS_TIMEOUTS = { google: 20000, deepl: 20000, llm: 90000 };

// 目标语言码映射：content 侧统一用规范码（TARGET_LANGS 的 id），各引擎码不同
const TRANS_TARGET_CODES = {
  google:    { "zh-CN": "zh-CN", "zh-TW": "zh-TW", en: "en", ja: "ja", ko: "ko", fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt" },
  // DeepL 不支持繁体中文，回落简体
  deepl:     { "zh-CN": "ZH", "zh-TW": "ZH", en: "EN-US", ja: "JA", ko: "KO", fr: "FR", de: "DE", es: "ES", ru: "RU", pt: "PT-BR" },
  llm:       { "zh-CN": "简体中文", "zh-TW": "繁體中文", en: "English", ja: "日语", ko: "韩语", fr: "法语", de: "德语", es: "西班牙语", ru: "俄语", pt: "葡萄牙语" }
};

async function transFetch(url, options, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, Object.assign({}, options, { signal: ctrl.signal }));
  } finally {
    clearTimeout(timer);
  }
}

/** 超长文本按自然断点切块（免费接口单请求字符上限的兜底；逐段翻译场景罕见触发） */
function transSplitLongText(text, maxLen) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  let rest = text;
  while (rest.length > maxLen) {
    let cut = -1;
    // 先按句末标点切，不够再按逗号/分号，最后硬切
    for (const re of [/[\n。！？!?]+/g, /[.，,;；]+/g]) {
      let last = -1;
      let m;
      const r = new RegExp(re.source, "g");
      while ((m = r.exec(rest)) && m.index < maxLen) last = m.index + m[0].length;
      if (last >= maxLen * 0.5) { cut = last; break; }
    }
    if (cut <= 0) cut = maxLen;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** 逐块翻译后拼接（块串行，避免并发限流） */
async function transByChunks(text, maxLen, call) {
  const parts = transSplitLongText(text, maxLen);
  if (parts.length === 1) return call(text);
  const outs = [];
  for (const p of parts) outs.push(await call(p));
  return outs.join("");
}

/** 谷歌翻译免费接口（client=gtx）：POST 表单避免 URL 长度限制，
    返回 data[0] 的分句段拼接。非官方接口，不传任何用户标识。
    注意：该接口对代理出口 IP 的突发请求敏感。风控有三种形态，均可识别：
      1. 429 状态码；
      2. 200 + HTML 人机验证页（"检测到异常流量"）；
      3. 302 重定向到 www.google.com/sorry——必须用 redirect:"manual" 截住：
         自动跟随会因 sorry 域名无授权且无 CORS 头而抛出难懂的天书 CORS 错误
         （响应拿不到、控制台刷屏），manual 模式拿到 opaqueredirect 响应，
         可精确识别为"IP 被谷歌风控"。 */

// 合批结构探测（会话级）：换行拼接的组翻译回来行数对不上时置位，
// 本会话不再尝试合批（见 transHandle 的 google 分支），避免"合批必败 +
// 整组降级"把请求数翻倍。成功合批不重置——页面形态多样，保守处理。
let googleBatchBroken = false;

async function transGoogle(text, target) {
  const body = new URLSearchParams({ client: "gtx", sl: "auto", tl: target, dt: "t", q: text });
  const resp = await transFetch(
    "https://translate.googleapis.com/translate_a/single",
    { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      redirect: "manual" },
    TRANS_TIMEOUTS.google
  );
  if (resp.status === 0 || resp.type === "opaqueredirect") {
    throw new Error("谷歌接口将请求重定向到人机验证页：当前出口 IP 已被谷歌风控，请更换代理节点、等待 IP 冷却（一般几小时），或切换 DeepL、LLM 引擎");
  }
  if (!resp.ok) {
    const friendly = {
      429: "谷歌接口限流（429）：当前出口 IP 请求过于频繁，请稍后重试/更换代理节点，或切换 DeepL、LLM 引擎",
      403: "谷歌接口拒绝访问（403）：出口 IP 可能已被标记，建议更换代理节点或切换引擎"
    }[resp.status];
    throw new Error(friendly || "google http " + resp.status);
  }
  const ct = (resp.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html")) {
    throw new Error("谷歌接口提示异常流量：当前出口 IP 被谷歌限流（返回人机验证页），请更换代理节点或稍后再试，也可切换 DeepL、LLM 引擎");
  }
  const data = await resp.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error("google bad payload");
  return data[0].map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : "")).join("");
}

/** DeepL：:fx 结尾的 Key 走免费端点（免费档每月 50 万字符）。
    常见错误码转成可读信息（会透出到失败段落的重试按钮悬停提示上） */
async function transDeepl(texts, target, apiKey) {
  const free = String(apiKey || "").endsWith(":fx");
  const url = (free ? "https://api-free.deepl.com" : "https://api.deepl.com") + "/v2/translate";
  const resp = await transFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "DeepL-Auth-Key " + apiKey },
    body: JSON.stringify({ text: texts, target_lang: target })
  }, TRANS_TIMEOUTS.deepl);
  if (!resp.ok) {
    const friendly = {
      401: "deepl: Key 无效（401）",
      403: "deepl: Key 无权限或账户被禁（403）",
      429: "deepl: 请求过于频繁，稍后重试（429）",
      456: "deepl: 本月免费额度已用尽（456，免费档 50 万字符/月）",
      500: "deepl: 服务端临时故障（500）"
    }[resp.status];
    throw new Error(friendly || "deepl http " + resp.status);
  }
  const data = await resp.json();
  if (!data || !Array.isArray(data.translations)) throw new Error("deepl bad payload");
  return data.translations.map((t) => String(t.text || ""));
}

const LLM_PROMPT = (lang) =>
  "You are a professional translation engine. Translate the user's text into " + lang +
  ". Output ONLY the translation. Preserve the original formatting, line breaks, inline code spans, URLs and technical terms. " +
  "Do not add explanations, notes or quotation marks.";

// 合批协议：输入是 JSON 数组，输出必须也是等长 JSON 数组。
// Gemini 免费档限速极严（如 2.5-flash 约 10 次/分钟），逐段一请求必触发 429，
// 合批把请求数压掉一个数量级。解析失败时调用方降级逐条翻译，宁慢勿错。
const LLM_PROMPT_BATCH = (lang) =>
  "You are a professional translation engine. The user's message is a JSON array of text segments. " +
  "Translate each segment into " + lang + ". " +
  "Reply with ONLY a JSON array of the translated segments — same order and same length as the input. " +
  "Preserve the original formatting, line breaks, inline code spans, URLs and technical terms. " +
  "Do not add explanations, notes or quotation marks.";

const transSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 服务端错误体里的可读信息（OpenAI / Gemini 都是 error.message 结构） */
function llmServerDetail(raw) {
  try {
    const d = JSON.parse(raw);
    const m = d && d.error && d.error.message ? String(d.error.message) : "";
    return m.slice(0, 180);
  } catch (e) {
    return String(raw || "").slice(0, 180);
  }
}

/** 从 choices 抽 content，并剥离推理模型混入的思维链 */
function llmContent(data) {
  let out = data && data.choices && data.choices[0] && data.choices[0].message
    ? String(data.choices[0].message.content || "") : "";
  return out.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/** 单次 chat/completions 调用：错误转可读信息；429 按 Retry-After 退避重试 */
async function llmChat(body, apiKey, baseUrl) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!base) throw new Error("llm config missing");
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = "Bearer " + apiKey;
  let host = base;
  try { host = new URL(base).host; } catch (e) { /* 保留原始串 */ }

  const call = async () => {
    try {
      return await transFetch(base + "/chat/completions", {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      }, TRANS_TIMEOUTS.llm);
    } catch (e) {
      if (e && e.name === "AbortError") {
        throw new Error("LLM 请求超时（" + Math.round(TRANS_TIMEOUTS.llm / 1000) + "s）：接口响应过慢或网络不佳，可换更快的模型/节点");
      }
      throw new Error("无法连接翻译接口（" + host + "）：请确认网络或代理能访问该域名" +
        "（国内直连 Google/Gemini 接口需要代理，也可改用硅基流动等可直连服务）｜原始错误: " + String((e && e.message) || e));
    }
  };
  let resp = await call();
  // 免费档 RPM 触顶的常规节奏：前几条成功、其余全 429。后台直接按
  // Retry-After 退避重试两次（上限 20s），多数段落无需标红就能翻完。
  for (let attempt = 0; resp.status === 429 && attempt < 2; attempt++) {
    const ra = parseFloat(resp.headers.get("retry-after"));
    await transSleep(ra > 0 ? Math.min(ra, 20) * 1000 : 3000 * (attempt + 1));
    resp = await call();
  }
  if (!resp.ok) {
    let raw = "";
    try { raw = await resp.text(); } catch (e) { /* 错误体读不到就只报状态码 */ }
    const detail = llmServerDetail(raw);
    const friendly = {
      400: "LLM 请求被拒（400）",
      401: "LLM 鉴权失败（401）：API Key 无效，或 Key 与 Base URL 的服务商不匹配（例如把 Gemini Key 用到了其他接口）",
      403: "LLM 拒绝访问（403）：Key 无权限，或所在地区不在该服务的可用范围（Gemini 免费档对部分地区不可用）",
      404: "LLM 接口不存在（404）：Base URL 应填到版本一级（OpenAI 系到 /v1，Gemini 到 https://generativelanguage.googleapis.com/v1beta/openai ），模型名不要带 models/ 前缀；若配置无误仍 404，多为该模型已下线/对你的 Key 不可用（如 gemini-2.5 系列已对新 Key 停用，可换 gemini-3.5-flash-lite）",
      429: "LLM 限流（429）：免费档每分钟/每日额度已用尽，请稍后再试或更换模型"
    }[resp.status];
    throw new Error((friendly || "llm http " + resp.status) + (detail ? "｜服务端: " + detail : ""));
  }
  const raw = await resp.text();
  try { return JSON.parse(raw); } catch (e) { throw new Error("llm bad payload"); }
}

/** LLM（OpenAI 兼容）：一次一条，温度调低保证稳定 */
async function transLlm(text, target, apiKey, baseUrl, model) {
  if (!model) throw new Error("llm config missing");
  const data = await llmChat({
    model: model,
    temperature: 0.2,
    messages: [
      { role: "system", content: LLM_PROMPT(target) },
      { role: "user", content: text }
    ]
  }, apiKey, baseUrl);
  let out = llmContent(data);
  // 兼容"整段被引号包住"的习惯
  const m = out.match(/^"([\s\S]+)"$/);
  if (m && !m[1].includes('"')) out = m[1];
  return out.trim();
}

/** LLM 合批：一次请求翻一个数组。输出解析出偏差时降级为逐条串行翻译 */
async function transLlmBatch(texts, target, apiKey, baseUrl, model) {
  if (!model) throw new Error("llm config missing");
  const data = await llmChat({
    model: model,
    temperature: 0.2,
    messages: [
      { role: "system", content: LLM_PROMPT_BATCH(target) },
      { role: "user", content: JSON.stringify(texts) }
    ]
  }, apiKey, baseUrl);
  let out = llmContent(data);
  const fenced = out.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) out = fenced[1].trim();
  let arr = null;
  const s = out.indexOf("["), e = out.lastIndexOf("]");
  if (s >= 0 && e > s) {
    try { arr = JSON.parse(out.slice(s, e + 1)); } catch (err) { arr = null; }
  }
  if (!Array.isArray(arr) || arr.length !== texts.length) {
    const fallback = [];
    for (const t of texts) fallback.push(await transLlm(t, target, apiKey, baseUrl, model));
    return fallback;
  }
  return arr.map((x) => (x == null ? "" : String(x)));
}

async function transHandle(msg) {
  const engine = msg.engine;
  const texts = Array.isArray(msg.texts) ? msg.texts.map(String).filter((t) => t) : [];
  if (!texts.length) return [];
  const table = TRANS_TARGET_CODES[engine];
  if (!table) throw new Error("unknown engine: " + engine);
  const target = table[msg.target];
  if (!target) throw new Error("unsupported target: " + msg.target);

  if (engine === "google") {
    // 多条组（content 侧已按 5 条/2500 字符合组）：组内用换行拼接成一次
    // 请求、按换行切回——谷歌引擎此前逐段一请求，一篇百段文章要打上百个
    // 请求，是触发 IP 风控的主因；合批把请求数降一个数量级，这是免费引擎
    // 可靠性的最大杠杆。谷歌翻译保留换行；译文行数对不上（含内部换行的
    // 单元、个别行被吞）时整组降级逐条翻译，宁慢勿错（与 LLM 合批同策略）。
    // 结构性失败（行数永不匹配的页面形态）记入会话级标记，本会话不再尝试
    // 合批——最坏情况每组只多花 1 个请求，不会变成 2 倍请求量。
    if (texts.length > 1 && !googleBatchBroken && texts.join("\n").length <= 4500) {
      // 请求本身失败（限流/网络）向上抛给重试层，不禁止合批——后续组仍可尝试；
      // 只有"请求成功但行数对不上"这种结构性失败才标记 googleBatchBroken
      const outs = (await transGoogle(texts.join("\n"), target)).split("\n");
      if (outs.length === texts.length && outs.every((t) => t.trim())) return outs;
      googleBatchBroken = true;
    }
    const outs = [];
    for (const t of texts) outs.push(await transByChunks(t, 4500, (x) => transGoogle(x, target)));
    return outs;
  }
  if (engine === "deepl") {
    if (texts.join("").length <= 10000) return await transDeepl(texts, target, msg.apiKey);
    const outs = [];
    for (const t of texts) outs.push(await transByChunks(t, 10000, (x) => transDeepl([x], target, msg.apiKey).then((r) => r[0] || "")));
    return outs;
  }
  if (engine === "llm") {
    // 单条组：超长文本仍按块切（免费接口单请求字符上限兜底）；
    // 多条组：content 侧已按合批上限（8 条 / 4500 字符）合组，一次请求翻完
    if (texts.length === 1) {
      return [await transByChunks(texts[0], 4500, (x) => transLlm(x, target, msg.apiKey, msg.baseUrl, msg.model))];
    }
    return await transLlmBatch(texts, target, msg.apiKey, msg.baseUrl, msg.model);
  }
  throw new Error("unknown engine: " + engine);
}

// 翻译消息：异步响应（返回 true 保持 sendResponse 有效）
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "CLEAN_READ_TRANSLATE" && sender.tab && sender.tab.id) {
    transHandle(msg).then(
      (translations) => sendResponse({ ok: true, translations }),
      (err) => sendResponse({ ok: false, error: String((err && err.message) || err) })
    );
    return true;
  }
  // 运行时权限（ADR-0003）：chrome.permissions 不暴露给内容脚本，
  // 授权必须由扩展页面（grant.html）里的用户点击发起。
  // 内容脚本只做两件事：问后台"是否已授权"、请后台打开授权页。
  if (msg && msg.type === "CLEAN_READ_CHECK_PERMISSIONS") {
    const origins = Array.isArray(msg.origins) ? msg.origins : [];
    Promise.all(origins.map((o) => new Promise((resolve) => {
      chrome.permissions.contains({ origins: [o] }, (has) => {
        void chrome.runtime.lastError;
        resolve(!!has);
      });
    }))).then((results) => sendResponse({ ok: true, granted: results.every(Boolean) }));
    return true;
  }
  if (msg && msg.type === "CLEAN_READ_OPEN_GRANT") {
    const origins = Array.isArray(msg.origins) ? msg.origins : [];
    const tabId = sender.tab && sender.tab.id;
    const hash = encodeURIComponent(JSON.stringify({ origins, tabId }));
    chrome.tabs.create({ url: chrome.runtime.getURL("grant.html") + "#" + hash });
    sendResponse({ ok: true });
    return true;
  }
  return false;
});
