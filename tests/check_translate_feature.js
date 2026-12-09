// 翻译功能静态自检：函数定义齐全、manifest/语言包有效、键集对齐
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");

const src = fs.readFileSync(path.join(root, "content.js"), "utf8");
const bg = fs.readFileSync(path.join(root, "background.js"), "utf8");

const fns = ["loadPrefs", "savePrefs", "saveTransSettings", "storageAvailable", "readLegacyNumber",
  "collectTranslatableUnits", "insertTransBox", "insertTranslationNode", "insertErrorNode",
  "sendTranslateRequest", "translateWithRetry", "dispatchTransQueue", "pushTransGroups",
  "enqueueVisibleUnits", "attachTransScrollListener", "detachTransScrollListener",
  "retryUnitCore", "retryUnit",
  "ensureOriginsGranted", "runTranslation", "removeTranslations", "toggleTranslation",
  "updateTranslateButton", "collapseFabPanel", "maybeAutoTranslate", "articleMostlyCjk",
  "openSettingsOverlay", "closeSettingsOverlay", "settingsOverlayOpen", "engineOptionsHtml",
  "targetOptionsHtml", "transGroupVisible", "transEngineOrigins", "normalizeTransText",
  "transRootEl", "cacheKey", "makeTransBox"];
for (const f of fns) {
  if (!new RegExp("function " + f + "\\b").test(src)) throw new Error("content.js 缺少定义: " + f);
}

for (const f of ["transHandle", "transGoogle", "transDeepl", "transLlm",
  "transSplitLongText", "transByChunks", "transFetch", "TRANS_TARGET_CODES"]) {
  if (!bg.includes(f)) throw new Error("background.js 缺少: " + f);
}
// 微软引擎已移除（ADR-0004）：不应再出现任何实现残留
if (/transMicrosoft|api\.edge\.microsoft\.com/.test(bg)) {
  throw new Error("background.js 仍残留微软引擎实现");
}
if (/["']microsoft["']/.test(src.replace(/engine === "microsoft"[^\n]*/g, ""))) {
  // 仅允许 loadPrefs 的回落迁移行出现
  const allowed = [...src.matchAll(/["']microsoft["']/g)].length;
  if (allowed > 1) throw new Error("content.js 残留微软引擎引用: " + allowed + " 处");
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error("manifest 版本号格式非法");
// manifest 版本应与根目录最新的打包 zip 一致（pack.ps1 打包时也会再校验）
const zips = fs.readdirSync(root).filter((f) => /^clean_read_v\d+\.\d+\.\d+\.zip$/.test(f));
if (zips.length) {
  const latestZip = zips.sort().at(-1).match(/clean_read_v(\d+\.\d+\.\d+)\.zip/)[1];
  if (latestZip !== manifest.version) {
    console.warn("提示: manifest 版本 (" + manifest.version + ") 与最新 zip (" + latestZip + ") 不一致，打包后即可对齐");
  }
}
if (!manifest.permissions.includes("storage")) throw new Error("缺少 storage 权限");
if (!manifest.optional_host_permissions || !manifest.optional_host_permissions.length) {
  throw new Error("缺少 optional_host_permissions");
}
// 安装时仍无 host_permissions（ADR-0001 的前提）
if (manifest.host_permissions) throw new Error("不应存在安装时 host_permissions");

const zh = JSON.parse(fs.readFileSync(path.join(root, "_locales/zh_CN/messages.json"), "utf8"));
const en = JSON.parse(fs.readFileSync(path.join(root, "_locales/en/messages.json"), "utf8"));
const zhKeys = Object.keys(zh), enKeys = Object.keys(en);
const diff = (a, b) => a.filter((k) => !b.includes(k));
if (diff(zhKeys, enKeys).length || diff(enKeys, zhKeys).length) throw new Error("中英语言包键集不一致");

// I18N_FALLBACK 与 zh_CN（除 manifest 专用 4 键）一致
const fb = src.match(/const I18N_FALLBACK = \{([\s\S]*?)\n  \};/)[1];
const fbKeys = [...fb.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
const manifestOnly = ["extName", "extDesc", "actionTitle", "toggleCommandDesc"];
const missingInFb = zhKeys.filter((k) => !manifestOnly.includes(k) && !fbKeys.includes(k));
if (missingInFb.length) throw new Error("I18N_FALLBACK 缺少: " + missingInFb.join(","));

// content.js 所有 L("key") 引用均有定义
const used = new Set([...src.matchAll(/L\("(\w+)"\)/g)].map((m) => m[1]));
const missing = [...used].filter((k) => !zhKeys.includes(k));
if (missing.length) throw new Error("L() 引用未定义: " + missing.join(","));

console.log("ALL STATIC CHECKS PASS —",
  "content.js", src.split("\n").length, "lines; background.js", bg.split("\n").length,
  "lines; locales", zhKeys.length, "keys");
