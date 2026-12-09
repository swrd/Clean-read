// grant.js — 翻译接口授权页（extension page）
// 为什么需要这个页面：chrome.permissions 不暴露给内容脚本，而后台 service worker
// 没有用户手势——权限申请必须由扩展页面里的真实点击发起（见 docs/adr/0003）。
// 流程：内容脚本请后台打开本页（携带 origins + 请求方 tabId）→ 用户点「授权」
// → 申请成功后通知原标签页自动续翻 → 关闭本页。

(function () {
  "use strict";

  // 文案：扩展页面环境 chrome.i18n 一定可用，保留中文兜底以防万一
  const FALLBACK = {
    grantTitle: "翻译接口授权",
    grantDesc: "净化阅读需要访问下列翻译接口域名才能翻译正文。点击下方按钮授权——仅授权这些域名，可随时在 Chrome 扩展管理页撤销。",
    grantBtn: "授权并继续翻译",
    grantDenied: "未获得授权，翻译功能无法使用。你可以直接关闭此页；点击上方按钮可重试。",
    grantHint: "授权后本页会自动关闭，并回到文章页继续翻译。",
    grantNoOrigin: "未指定需要授权的接口域名。"
  };
  const L = (k) => {
    try {
      const s = chrome.i18n.getMessage(k);
      if (s) return s;
    } catch (e) { /* 忽略 */ }
    return FALLBACK[k] || k;
  };

  const params = { origins: [], tabId: null };
  try {
    const raw = decodeURIComponent(location.hash.replace(/^#/, ""));
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.origins)) params.origins = parsed.origins.filter((s) => typeof s === "string");
    if (typeof parsed.tabId === "number") params.tabId = parsed.tabId;
  } catch (e) { /* hash 缺失或损坏：页面只展示说明 */ }

  document.getElementById("title").textContent = L("grantTitle");
  document.getElementById("desc").textContent = L("grantDesc");
  const btn = document.getElementById("grant-btn");
  btn.textContent = L("grantBtn");
  document.getElementById("hint").textContent = L("grantHint");
  const originsBox = document.getElementById("origins");
  originsBox.textContent = params.origins.length ? params.origins.join("\n") : L("grantNoOrigin");

  const deniedBox = document.getElementById("denied");
  deniedBox.textContent = L("grantDenied");

  btn.addEventListener("click", () => {
    if (!params.origins.length || !chrome.permissions || !chrome.permissions.request) return;
    // 必须在点击处理器内同步发起（用户手势要求）
    chrome.permissions.request({ origins: params.origins }, (granted) => {
      void chrome.runtime.lastError;
      if (granted) {
        // 通知原标签页自动续翻，然后关闭授权页
        if (params.tabId !== null) {
          try {
            chrome.tabs.sendMessage(params.tabId, { type: "CLEAN_READ_PERMISSION_GRANTED" }, () => {
              void chrome.runtime.lastError; // 原页可能已关闭，忽略
            });
          } catch (e) { /* 忽略 */ }
        }
        window.close();
      } else {
        deniedBox.style.display = "block";
      }
    });
  });
})();
