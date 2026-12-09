// content.js — 净化/还原核心逻辑
// 关键设计：
//   1. 净化前用 cloneNode(true) 深克隆 <html> 作为快照，还原时整体替换，零残留
//      ⚠️ 仅静态页面适用：React/Vue 等 SPA 框架持有的是"原始节点"引用，
//      整体替换后框架仍指向游离的旧树，后续每次重渲染（吸底栏/懒加载/定时
//      刷新）都写进不可见的旧树，可见页面随即冻结错位——表现为"退出净化后
//      格式乱了"。SPA 退出时改为自动 reload 还原（见 deactivate）。
//   2. 代码块（<pre>/<code>）原样保留 DOM，只在原节点上调 hljs.highlightElement
//   3. 用 CSS 而非重写 HTML 来调整样式，最大保留原作者排版
//   4. toggle 模式：已净化则还原，未净化则净化
//   5. 防重复注入：window.__cleanReadActive 标记状态

(function () {
  "use strict";

  // 防止本文件被多次注入时重复绑定监听
  if (window.__cleanReadBooted) {
    // 已初始化，仅处理 toggle 消息即可
  }
  window.__cleanReadBooted = true;

  const ACTIVE_FLAG = "__cleanReadActive";
  const BACKUP_FLAG = "__cleanReadBackup";
  const ROOT_ID = "__clean_read_root__";
  const TOOLBAR_ID = "__clean_read_toolbar__";

  // —— 字号调节配置 ——
  const FONT_SIZE_KEY = "__clean_read_font_size__";  // localStorage 键名
  const FONT_DEFAULT = 18;       // 默认字号 px
  const FONT_MIN = 12;           // 最小字号
  const FONT_MAX = 28;           // 最大字号
  const FONT_STEP = 2;           // 每次调节步长

  // —— 宽度比例调节配置 ——
  // 宽度按视口百分比计算（vw），保证不同屏幕尺寸下旁白比例恒定。
  // 存一个百分比数值，渲染时转成 "96vw" 之类的 CSS 值。
  const WIDTH_KEY = "__clean_read_width__";   // localStorage 键名
  const WIDTH_DEFAULT = 96;      // 默认占视口 96%（两侧各留 2%）
  const WIDTH_MIN = 50;          // 最窄 50%（两侧各留 25%，深度聚焦）
  const WIDTH_MAX = 100;         // 最宽 100%（贴边，无旁白）
  const WIDTH_STEP = 4;          // 每次调节步长（百分比）

  // —— 界面文案 i18n ——
  // 文案本体维护在 _locales/{zh_CN,en}/messages.json（manifest 与本脚本共用）。
  // 真实扩展环境下 chrome.i18n.getMessage 按浏览器界面语言取词；
  // 本地测试 harness 只桩了 chrome.runtime（无 i18n），回退到这份内置中文表，
  // 保证 harness 断言的文案不变。两处需同步维护。
  const I18N_FALLBACK = {
    toastNoArticle: "⚠️ 未能识别正文，无法净化",
    toastSnapshotFail: "⚠️ 页面过于复杂，快照失败",
    toastNoExport: "⚠️ 未找到可导出的正文",
    toastExported: "✅ 已导出 Markdown",
    toastExportFail: "⚠️ 导出失败",
    copy: "复制",
    copyAria: "复制代码",
    copying: "复制中…",
    copied: "已复制 ✓",
    copyFailed: "复制失败",
    labelFont: "字号",
    labelWidth: "宽度",
    fontDecTitle: "缩小字体 (Alt+-)",
    fontIncTitle: "放大字体 (Alt+=)",
    widthDecTitle: "缩窄正文·加宽旁白 (Alt+[)",
    widthIncTitle: "加宽正文·缩窄旁白 (Alt+])",
    exportBtn: "⬇ 导出 Markdown",
    exportTitle: "将净化后的正文导出为 Markdown 文件",
    exitBtn: "退出阅读 (Esc)",
    exitTitle: "退出净化阅读（Esc / Ctrl+Shift+R）",
    fabAria: "净化阅读设置",
    translateBtn: "译 翻译",
    translateTitle: "翻译正文为目标语言（双语对照，Alt+T）",
    translating: "翻译中",
    restoreOriginal: "↩ 恢复原文",
    translatePartialFail: "⚠️ 部分段落翻译失败，可点击红色「重试」",
    translateRatePaused: "⚠️ 翻译接口连续限流（出口 IP 被风控）：翻译已暂停，约 1 分钟后滚动页面可自动续翻；也可切换引擎或稍后再试",
    translateFailUnit: "翻译失败",
    trRetry: "重试",
    toastGrantPrompt: "⚠️ 首次使用需授权翻译接口：已在新的标签页打开授权页，点击「授权并继续翻译」后会自动回到本文继续",
    grantTitle: "翻译接口授权",
    grantDesc: "净化阅读需要访问下列翻译接口域名才能翻译正文。点击下方按钮授权——仅授权这些域名，可随时在 Chrome 扩展管理页撤销。",
    grantBtn: "授权并继续翻译",
    grantDenied: "未获得授权，翻译功能无法使用。你可以直接关闭此页；点击上方按钮可重试。",
    grantHint: "授权后本页会自动关闭，并回到文章页继续翻译。",
    grantNoOrigin: "未指定需要授权的接口域名。",
    toastNothingToTranslate: "⚠️ 没有可翻译的正文",
    toastNoEngineConfig: "⚠️ 请先在翻译设置中完善引擎配置",
    toastAutoSkip: "正文已是目标语言，跳过自动翻译",
    toastSettingsSaved: "✅ 翻译设置已保存",
    settingsBtn: "⚙ 翻译设置",
    settingsTitle: "翻译设置",
    labelEngine: "翻译引擎",
    labelTarget: "目标语言",
    labelAutoTranslate: "自动翻译",
    autoTranslateHint: "进入阅读视图时自动翻译全文",
    labelDeeplKey: "DeepL API Key",
    deeplHint: "免费档申请入口（每月 50 万字符）：www.deepl.com/pro-api · Key 以 :fx 结尾会自动走免费端点",
    labelLlmBaseUrl: "接口地址（Base URL）",
    labelLlmKey: "API Key",
    labelLlmModel: "模型名",
    llmHintGemini: "免费推荐：Google AI Studio 免费 Key——Base URL 填 https://generativelanguage.googleapis.com/v1beta/openai ，模型名填 gemini-3.5-flash-lite（注意：gemini-2.5 系列已对新 Key 停用，填了会报 404；免费档限速较严，插件已自动合批省额度；国内网络需代理可达）",
    llmHintSilicon: "国内直连：硅基流动（注册即用，部分小模型长期免费）——Base URL 填 https://api.siliconflow.cn/v1",
    settingsSave: "保存",
    settingsCancel: "取消",
    engineGoogle: "谷歌翻译（免费）",
    engineDeepl: "DeepL（需 API Key）",
    engineLlm: "LLM（OpenAI 兼容）"
  };
  function L(key) {
    try {
      if (typeof chrome !== "undefined" && chrome.i18n && chrome.i18n.getMessage) {
        const s = chrome.i18n.getMessage(key);
        if (s) return s;
      }
    } catch (e) { /* harness 环境无 i18n，走兜底 */ }
    return I18N_FALLBACK[key] || key;
  }

  // ===================== 偏好与翻译设置的持久化（chrome.storage.local） =====================
  // localStorage 按域名隔离——换个网站设置就丢，对翻译设置（引擎/API Key）
  // 更是硬伤：每个站点都得重配 Key。设置统一迁入 chrome.storage.local
  // （全局语义，API Key 只留本机不进账号云同步，见 docs/adr/0002）。
  // 首次读取时把旧版本存在 localStorage 的字号/宽度偏好迁移过去。
  // 内存缓存 prefs 供 activate() 的同步流程读取（toggle 前先 await loadPrefs）。
  const PREFS_KEY = "clean_read_prefs";                    // chrome.storage.local 键
  const TRANS_SETTINGS_KEY = "clean_read_translate_settings";

  let prefs = { fontSize: FONT_DEFAULT, width: WIDTH_DEFAULT };
  let prefsLoadedPromise = null;

  function storageAvailable() {
    try {
      return typeof chrome !== "undefined" && chrome.storage &&
        chrome.storage.local && typeof chrome.storage.local.get === "function";
    } catch (e) { return false; }
  }

  /** 旧版本 localStorage 里的数值偏好（越界/缺失返回 null） */
  function readLegacyNumber(key, min, max) {
    try {
      const n = parseInt(localStorage.getItem(key), 10);
      if (!isNaN(n) && n >= min && n <= max) return n;
    } catch (e) { /* 隐私模式或跨域限制，忽略 */ }
    return null;
  }

  function loadPrefs() {
    if (prefsLoadedPromise) return prefsLoadedPromise;
    prefsLoadedPromise = new Promise((resolve) => {
      if (!storageAvailable()) {
        // 本地测试 harness（无 chrome.storage）：回落 localStorage 旧行为
        const fs = readLegacyNumber(FONT_SIZE_KEY, FONT_MIN, FONT_MAX);
        if (fs !== null) prefs.fontSize = fs;
        const w = readLegacyNumber(WIDTH_KEY, WIDTH_MIN, WIDTH_MAX);
        if (w !== null) prefs.width = w;
        resolve();
        return;
      }
      chrome.storage.local.get([PREFS_KEY, TRANS_SETTINGS_KEY], (data) => {
        void chrome.runtime.lastError;
        const d = data || {};
        const stored = Object.assign({}, d[PREFS_KEY] || {});
        // 迁移：storage 无值时从 localStorage 搬（旧版本按站点存）
        if (typeof stored.fontSize !== "number") {
          stored.fontSize = readLegacyNumber(FONT_SIZE_KEY, FONT_MIN, FONT_MAX);
          if (stored.fontSize === null) stored.fontSize = FONT_DEFAULT;
        }
        if (typeof stored.width !== "number") {
          stored.width = readLegacyNumber(WIDTH_KEY, WIDTH_MIN, WIDTH_MAX);
          if (stored.width === null) stored.width = WIDTH_DEFAULT;
        }
        stored.fontSize = Math.max(FONT_MIN, Math.min(FONT_MAX, stored.fontSize));
        stored.width = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, stored.width));
        prefs.fontSize = stored.fontSize;
        prefs.width = stored.width;
        chrome.storage.local.set({ [PREFS_KEY]: stored }, () => { void chrome.runtime.lastError; });
        const ts = d[TRANS_SETTINGS_KEY];
        if (ts && typeof ts === "object") {
          transSettings = Object.assign({}, DEFAULT_TRANS_SETTINGS, ts);
        }
        // v1.0.35 移除微软引擎：老用户存过的 microsoft 偏好自动回落谷歌
        if (transSettings.engine === "microsoft") transSettings.engine = "google";
        resolve();
      });
    });
    return prefsLoadedPromise;
  }

  function savePrefs() {
    if (!storageAvailable()) return;
    chrome.storage.local.set(
      { [PREFS_KEY]: { fontSize: prefs.fontSize, width: prefs.width } },
      () => { void chrome.runtime.lastError; }
    );
  }

  function saveTransSettings(patch) {
    transSettings = Object.assign({}, transSettings, patch);
    if (!storageAvailable()) return;
    chrome.storage.local.set({ [TRANS_SETTINGS_KEY]: transSettings },
      () => { void chrome.runtime.lastError; });
  }

  /** 读取持久化的字号偏好（内存缓存；由 loadPrefs 在净化开启前装载） */
  function getSavedFontSize() {
    return prefs.fontSize;
  }

  function saveFontSize(px) {
    prefs.fontSize = px;
    savePrefs();
  }

  /**
   * 把指定字号应用到正文根元素。
   * 用 CSS 变量 + inline style，保证覆盖原站样式。
   */
  function applyFontSize(px) {
    const root = document.querySelector(`#${ROOT_ID}, [data-clean-read-root="1"]`);
    if (!root) return;
    txnStyle(root, "font-size", px + "px", true);
    // 同步 CSS 变量，供子元素（如代码块）按比例缩放
    txnStyle(root, "--cr-font-size", px + "px");
    // 更新工具条上的字号显示
    const display = document.querySelector(".__cr-tb-font-size__");
    if (display) display.textContent = px + "px";
  }

  /**
   * 调节字号：dir = +1 放大 / -1 缩小，自动钳制到 [FONT_MIN, FONT_MAX]。
   */
  function adjustFontSize(dir) {
    const current = getSavedFontSize();
    let next = current + dir * FONT_STEP;
    next = Math.max(FONT_MIN, Math.min(FONT_MAX, next));
    if (next === current) return; // 到达边界，无变化
    saveFontSize(next);
    applyFontSize(next);
  }

  // —— 宽度比例管理函数（与字号管理对称）——
  function getSavedWidth() {
    return prefs.width;
  }

  function saveWidth(pct) {
    prefs.width = pct;
    savePrefs();
  }

  function applyWidth(pct) {
    const root = document.querySelector(`#${ROOT_ID}, [data-clean-read-root="1"]`);
    if (!root) return;
    // 用 vw 单位：占视口的 pct%，旁白 = (100-pct)/2 %
    txnStyle(root, "max-width", "none", true);
    txnStyle(root, "width", pct + "vw", true);
    // 同步工具条显示
    const display = document.querySelector(".__cr-tb-width-size__");
    if (display) display.textContent = pct + "%";
  }

  function adjustWidth(dir) {
    const current = getSavedWidth();
    let next = current + dir * WIDTH_STEP;
    next = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, next));
    if (next === current) return;
    saveWidth(next);
    applyWidth(next);
  }

  // —— 净化事务日志（SPA 页原地还原用）——
  // 快照整体替换在 SPA 页不可用：React/Vue 持有"原始节点"引用，替换后
  // 框架的后续渲染仍写进游离的旧树，页面很快错位冻结。改为把净化期间
  // 对原 DOM 的每笔改动记录成日志，退出时逆序回放——树上的节点对象
  // 一个都不换（子节点只做"移进移出"而非 innerHTML 序列化重建），
  // 框架引用全程有效，无需 reload。
  const txn = {
    styles: [],    // {el, prop, val, prio} —— 行内样式首笔改动前的原值
    attrs: [],     // {el, name, had, val}  —— 属性首笔改动前的原值
    children: [],  // {el, nodes}           —— 子节点被改写（hljs 高亮/包 code）前的原节点序列
    removed: [],   // {node, parent, next}  —— 被移除的节点及其原位置
    added: [],     // {node}                —— 净化新增的节点（复制按钮等）
    seenStyle: new WeakMap(),  // el → Set<prop>（首笔去重，后续覆盖不重复记）
    seenAttr: new WeakMap(),   // el → Set<name>
    seenChild: new WeakSet(),
  };

  function txnReset() {
    txn.styles.length = 0;
    txn.attrs.length = 0;
    txn.children.length = 0;
    txn.removed.length = 0;
    txn.added.length = 0;
    txn.seenStyle = new WeakMap();
    txn.seenAttr = new WeakMap();
    txn.seenChild = new WeakSet();
  }

  /**
   * 行内样式写入（可逆）：首笔先记录原值再写入，之后覆盖不重复记录。
   * 净化路径上的所有 style.setProperty 一律走这里。
   */
  function txnStyle(el, prop, value, important) {
    let seen = txn.seenStyle.get(el);
    if (!seen) { seen = new Set(); txn.seenStyle.set(el, seen); }
    if (!seen.has(prop)) {
      seen.add(prop);
      txn.styles.push({
        el, prop,
        val: el.style.getPropertyValue(prop),
        prio: el.style.getPropertyPriority(prop),
      });
    }
    el.style.setProperty(prop, value, important ? "important" : "");
  }

  /**
   * 属性写入（可逆）。value 省略时只记录不写入——配合 hljs 这类
   * "记录后由第三方直接改属性"的场景（如 class）。
   */
  function txnAttr(el, name, value) {
    let seen = txn.seenAttr.get(el);
    if (!seen) { seen = new Set(); txn.seenAttr.set(el, seen); }
    if (!seen.has(name)) {
      seen.add(name);
      txn.attrs.push({
        el, name,
        had: el.hasAttribute(name),
        val: el.getAttribute(name),
      });
    }
    if (value !== undefined) el.setAttribute(name, value);
  }

  /**
   * 子节点改写登记（可逆）：只记录当前子节点对象序列，改写由调用方做。
   * 撤销时移回原对象（appendChild 是移动语义），绝不能用 innerHTML
   * 序列化还原——解析生成的是克隆节点，框架引用会失效。
   */
  function txnChildren(el) {
    if (txn.seenChild.has(el)) return;
    txn.seenChild.add(el);
    txn.children.push({ el, nodes: Array.from(el.childNodes) });
  }

  /** 新增节点登记（可逆）：退出时移除。 */
  function txnAdded(node) {
    txn.added.push(node);
  }

  /** 节点移除（可逆）：记录原父节点与前邻居，退出时移回原位。 */
  function txnRemove(node) {
    const parent = node.parentNode;
    if (!parent) return;
    txn.removed.push({ node, parent, next: node.nextSibling });
    node.remove();
  }

  /** 逆序回放全部日志，原地还原净化前的 DOM。
      顺序：先摘新增节点 → 恢复被改写的子节点序列 → 移回被删节点 →
      还原行内样式 → 还原属性。"子节点恢复"必须在"删点回插"之前：
      包 code 场景先找回原子节点，被删的工具元素才能按原邻居归位。 */
  function txnUndo() {
    for (let i = txn.added.length - 1; i >= 0; i--) {
      const n = txn.added[i];
      if (n.isConnected) n.remove();
    }
    for (let i = txn.children.length - 1; i >= 0; i--) {
      const r = txn.children[i];
      if (!r.el.isConnected) continue;
      while (r.el.firstChild) r.el.removeChild(r.el.firstChild);
      for (const c of r.nodes) r.el.appendChild(c);
    }
    for (let i = txn.removed.length - 1; i >= 0; i--) {
      const r = txn.removed[i];
      if (!r.parent.isConnected) continue;
      try {
        r.parent.insertBefore(
          r.node,
          r.next && r.next.parentNode === r.parent ? r.next : null
        );
      } catch (e) { /* 原位置已失效则跳过该节点 */ }
    }
    for (let i = txn.styles.length - 1; i >= 0; i--) {
      const r = txn.styles[i];
      if (!r.el.isConnected) continue;
      if (r.val === "") r.el.style.removeProperty(r.prop);
      else r.el.style.setProperty(r.prop, r.val, r.prio);
    }
    // 还原后可能残留空 style="" 属性：原值清干净的元素把属性一并摘掉，
    // 避免退出后在 DOM 上留下可检测的痕迹（React 不读 style 属性，安全）
    const styled = new Set(txn.styles.map((r) => r.el));
    for (const el of styled) {
      if (el.isConnected && !el.getAttribute("style")) el.removeAttribute("style");
    }
    for (let i = txn.attrs.length - 1; i >= 0; i--) {
      const r = txn.attrs[i];
      if (!r.el.isConnected) continue;
      if (r.had) r.el.setAttribute(r.name, r.val);
      else r.el.removeAttribute(r.name);
    }
    txnReset();
  }

  // 净化后保留的标签白名单（其余仍可见，但本表用于判断"正文内"是否需保留）
  const KEEP_TAGS = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6",
    "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE",
    "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "CAPTION", "COLGROUP", "COL",
    "IMG", "FIGURE", "FIGCAPTION", "PICTURE", "SOURCE",
    "A", "STRONG", "EM", "B", "I", "U", "S", "DEL", "INS", "MARK", "SUB", "SUP", "SMALL",
    "BR", "HR", "SPAN", "DIV", "SECTION", "ARTICLE", "DETAILS", "SUMMARY",
    "DL", "DT", "DD", "ABBR", "CITE", "Q", "KBD", "SAMP", "VAR", "TIME", "ADDRESS"
  ]);

  // 需要从正文容器内删除的选择器（广告/分享/评论等）
  const PRUNE_SELECTORS = [
    "script", "style", "iframe", "noscript", "template", "svg",
    ".ad", ".ads", ".advert", ".advertisement", ".ad-container",
    "[class*='banner']", "[class*='share']", "[class*='social']",
    "[class*='comment']", "[id*='comment']",
    "[class*='recommend']", "[class*='related']",
    "[class*='sidebar']", "[class*='widget']",
    "[class*='subscribe']", "[class*='subscription']", "[class*='newsletter']",
    "[class*='popup']", "[class*='modal']",
    "[class*='breadcrumb']", "[class*='pagination']",
    "[class*='author-bio']", "[class*='tags']",
    // 文末作者信息卡（如 WordPress 老主题 #entry-author-info，头像常是外链
    // 易挂成破图）与"上一篇/下一篇"文章导航：都在正文根内，但属于站点组件
    // 而非正文内容。
    "[class*='author-info']", "[id*='author-info']",
    "[class*='author-box']", "[class*='author-card']",
    "[class*='post-nav']", ".nav-single", "#nav-below",
    ".post-comments", "#comment-list", "#disqus_thread",
    "[role='banner']", "[role='navigation']",
    // "回到顶部"悬浮按钮（如 HubSpot 博客的 a.Evoque_scrollup：fixed 定位
    // 的纯图标站内控件）。阅读模式无用；剪掉后它所在的窄栅格列被
    // hideEmptiedBranches 收拢，正文列才能被 unclampInnerColumns 放开满宽。
    "a[class*='back-to-top']", "a[class*='backtotop']",
    "a[class*='scrollup']", "a[class*='scroll-top']", "a[class*='to-top']",
    "aside",   // 正文内的 <aside> 语义即"与正文间接相关"（目录/推广卡/侧栏）
    // article 内的 <footer> 按语义是文末元信息（标签行/编辑链接/分享条），
    // 属站点组件而非正文。短文本的整条剪除（如 Docusaurus 博客文末的
    // "Tags: …" 行与 "Edit this page" 链接）；罕见把正文装进 footer 的
    // 老主题由回调里的 holdsArticleBody 与长度阈值（600 字符）双重放行。
    "footer",
    "ins.adsbygoogle"
  ];

  // 站点专属剪枝规则：全局 PRUNE_SELECTORS 之外，针对特定站点的干扰元素补充清理。
  // 只清理"交互组件/徽章"，保留有阅读价值的文字型元信息。
  const SITE_PRUNE_RULES = [
    {
      // CSDN 文章头部的图标类组件簇（点赞/收藏是双状态图标的交互组件，
      // 脱离原站布局后易错位破碎；GEO检测是站点推广徽章）。
      // 保留：原创标识、发布/修改时间、阅读数、CC 版权协议声明。
      host: "csdn.net",
      selectors: [
        ".read-count-box",            // 点赞图标 + 点赞数
        "#blog_detail_zk_collection", // 收藏图标 + 收藏数
        ".geo-detection-btn",         // "GEO检测" 徽章
        ".article-bar-top .border-dian", // 隐藏组件后残留的 "·" 分隔点
        ".article-footer-categories-wrap" // 文末 "标签 #xxx" 标签条
      ]
    },
    {
      // ClickHouse 博客：
      //   文章根内残留各类站点交互按钮——头部的"Copy page/More actions"、
      //   文末"Copy URL"与订阅框按钮、代码块自带的复制按钮（插件会注入
      //   自己的复制按钮，且本规则先于注入执行，不会误删插件按钮）。
      host: "clickhouse.com",
      selectors: [
        "button"    // 根范围内的全部站点按钮（交互组件，阅读模式无用）
      ]
    },
    {
      // vonng.com（td 主题，深色）：
      //   文章顶部的页面操作条（Copy Markdown / Open in ChatGPT/Claude /
      //   创建 Issue 的按钮组）。通用剪枝只藏其中的 svg 图标，留下带文字的
      //   破碎按钮残留在标题上方；整条剪除。
      host: "vonng.com",
      selectors: [
        ".td-shell-topline",   // 顶部操作条容器（含页角标线）
        ".td-page-actions"     // 操作按钮组本体（菜单展开态的兜底）
      ]
    },
    {
      // 博客园：
      //   代码块外壳 .cnblogs_code 自带灰底/边框，与插件 pre 样式叠加会变成
      //   "灰色空带 + 双层边框"；其顶部的站方"复制代码"工具条含 copycode.gif，
      //   净化环境外链图挂掉就是一张破图（还被插件的 img 居中规则推到正中）。
      //   文末互动组件簇（点赞收藏/推荐反对/作者卡片/上下篇）一并清理。
      host: "cnblogs.com",
      selectors: [
        ".cnblogs_code_toolbar",      // 代码块顶部"复制代码"工具条（含破图）
        ".cnblogs_code_copy",         // 工具条的 span 容器
        "#green_channel",             // 文末"好文要顶/关注我/收藏该文/微信分享"
        "#blog_post_info",            // 作者信息 + 加关注
        "#author_profile",            // 作者卡片
        "#div_digg",                  // 推荐/反对
        "#post_next_prev"             // 上一篇/下一篇导航
      ]
    },
    {
      // Substack（danolivo.substack.com 等全部托管域名）：
      //   标题下方的 UFI 操作行（点赞/评论/分享/转发按钮）与文末
      //   "Share this post / Restack" 分享栏是站点交互组件。通用剪枝会
      //   藏掉其中的 svg 图标，却留下带文字和计数的破碎按钮残骸。
      //   订阅框/评论区已被通用规则覆盖，这里一并兜底。
      host: "substack.com",
      selectors: [
        ".post-ufi",                  // 标题下点赞/评论/分享/转发按钮行
        ".post-footer",               // 文末 Share this post / Restack 栏
        ".subscription-widget-wrap",  // 邮件订阅框（文中与文末各一个）
        ".comments-section",          // 评论区
        ".share-widget",              // 分享组件
        ".vote-button"                // 投票/推荐按钮
      ]
    }
  ];

  /**
   * 进入净化模式
   */
  function activate() {
    if (window[ACTIVE_FLAG]) return;
    // 每次净化开启新事务：净化期间所有 DOM 改动进日志（SPA 页退出时逆放还原）
    txnReset();

    const article = window.CleanReadability
      ? window.CleanReadability.findArticle(document)
      : (document.querySelector("article") || document.body);

    if (!article) {
      showToast(L("toastNoArticle"), 3000);
      return;
    }

    // 0. 记录当前阅读位置：净化会大幅改变布局（隐藏导航/侧栏/重置宽度），
    //    先取视口内锚点元素及其视口位置，净化完成后把锚点滚回原位置。
    //    （净化只隐藏/删除节点、不重建正文 DOM，锚点节点净化后依然存在）
    const anchor = captureReadingAnchor(article);
    const anchorTopBefore = anchor ? anchor.getBoundingClientRect().top : 0;

    // 1. 快照原 DOM（深克隆，含 head/body 全部内容与状态）
    try {
      window[BACKUP_FLAG] = document.documentElement.cloneNode(true);
    } catch (e) {
      showToast(L("toastSnapshotFail"), 3000);
      return;
    }

    // 1.2 站点主题属性翻转（如 Docusaurus 的 html[data-theme="dark"]）。
    //     必须在所有 computedStyle 采样/锁定（1.4~1.8）之前执行——
    //     翻转后各组件走站点自己的浅色主题配色，采样到的就是浅色值。
    flipSiteThemeToLight();

    // 1.4 图片衬底保留（深底配图保护，如 clickhouse.com 的 *_dark 图表）。
    //     必须在打 data-clean-read-root 标记之前执行——标记一落，clean.css
    //     的 img 白底规则立即生效，图片原本的衬底信息就取不到了。
    preserveImageBackdrops(article);

    // 1.5 作者深底配色块保护（如公众号"黑底白字"章节标题）。
    //     必须在打 data-clean-read-root 标记之前执行——标记一落，clean.css 的
    //     强制字色规则立即生效，computedStyle 就不再是作者原本的配色了。
    guardStyledBoxContrast(article);

    // 1.6 服务端深色主题代码块保护（如 boringsql.com 的 giallo：pre 内联
    //     深底 + 浅色语法 span）。同样必须在打标记之前执行——标记一落，
    //     clean.css 的 pre 浅底规则立即生效，深底信息就取不到了。
    preserveDarkCodeBlocks(article);

    // 1.7 识别"无 <pre> 的代码块"（如 tigerdata.com 的 div 代码卡）。
    //     必须在打标记之前执行——标记一落，行内码规则的 white-space:pre-wrap
    //     立即生效，white-space 采样就不再是作者原意；同时打好的卡片保护
    //     标记要让后续剪枝管线（第 4 步起）看见。
    detectPrelessCodeBlocks(article);

    // 1.8 伪标题规范化（Word 粘贴流：空 h1-h2 净化后成横线、正文段被当
    //     标题放大加粗）。同样必须在打标记之前执行——clean.css 的 h1/h2
    //     规则一落，computedStyle 就不再是作者原样。
    normalizeFakeHeadings(article);

    // 2. 标记正文根，注入 id 供 CSS 定位（保留元素原有 id，仅在为空时设置）
    if (!article.id) txnAttr(article, "id", ROOT_ID);
    txnAttr(article, "data-clean-read-root", "1");

    // 2.5 标记正文的所有祖先元素（body 到 article 之间），并用 inline style 强制重置布局
    //     原因：很多站点正文被包在多层 flex 容器里，外层设了 max-width:90rem 等
    //     超宽限制。只靠 CSS 选择器重置不可靠（可能被原站样式表覆盖），
    //     这里用 inline style + !important 强制重置——inline important 是 CSS 级联
    //     最高优先级，任何外部样式都无法覆盖，保证正文能在视口居中。
    forceAncestorLayout(article);

    // 2.6 强制正文根本身的布局（同样用 inline important 保证生效）
    forceRootLayout(article);

    // 3. 深度隐藏所有非正文分支
    //    关键：很多站点（VitePress/VuePress/Docusaurus/掘金等）是 SPA，
    //    document.body 只有一个 #app 根节点，正文藏在多层 div 里。
    //    旧版"只隐藏 body 直接子节点"的逻辑对此完全失效。
    //    新策略：从 body 向下递归——对每个含正文容器的分支继续深入剥离其兄弟节点；
    //    不含正文的整棵子树直接隐藏。这样无论正文多深都能精确剥离导航/侧边栏/评论。
    hideNonArticleSubtree(document.body, article);

    // 4. 在正文容器内剪枝：删除广告/评论等
    pruneWithin(article);

    // 4.5 钳制正文内残留的负垂直外边距（隐藏横幅后的"标题顶出页面"修复）
    clampNegativeMargins(article);

    // 4.55 归位浮动旁注（float + 负水平边距的 sidenote，净化后不再有旁白区
    //      可浮，右缘会堆出竖排字条——如 boringsql.com 的 .sidenote）
    tuckFloatedMarginalia(article);

    // 4.6 隐藏正文内被掏空的占位容器（隐藏侧栏后残留的空栅格列）
    hideEmptiedBranches(article);

    // 4.7 隐藏正文内的悬浮装饰（站点阅读进度条等）
    hideFloatingDecorations(article);

    // 4.8 放开站点文本列的宽度钳制（Bootstrap 栅格百分比列等），
    //     并拍平侧栏轨道已空的布局栅格（clickhouse.com 的 12 列 grid），
    //     让宽度调节真正作用于正文行宽
    unclampInnerColumns(article);
    flattenLopsidedGrids(article);

    // 5. 高亮代码块 + 注入复制按钮（核心痛点）
    enhanceCodeBlocks(article);

    // 6. 注入右下角悬浮球（悬停/点击展开字号与宽度调节面板）
    showFab();

    // 7. 恢复阅读位置：净化前读到哪，净化后还从哪继续（页面在顶部则保持顶部）
    restoreReadingPosition(anchor, anchorTopBefore);
    window[ACTIVE_FLAG] = true;

    // 8. 自动翻译（设置开启时）：已是目标语言的文章自动跳过
    maybeAutoTranslate();
  }

  /**
   * 检测当前页面是否由前端框架（React/Vue/Nuxt 等）管理。
   * 框架把组件实例挂在原始 DOM 节点上并持有其引用：若退出净化时用快照
   * 整体替换 documentElement，页面上留下的是"克隆树"，而框架仍指向已
   * 游离的旧树——后续任何一次重渲染都写进不可见的旧树，可见页面随即
   * 冻结错位。判定依据：常见框架挂载点标记 + 已知 SPA 站点兜底。
   */
  function looksLikeFrameworkPage() {
    const mountSelectors = [
      "[data-reactroot]",   // React 16 及以前
      "#__next",            // Next.js
      "#__nuxt",            // Nuxt 3
      "#__layout",          // Nuxt 2
      "#___gatsby",         // Gatsby
      "#q-app",             // Quasar
      "#__docusaurus",      // Docusaurus（React SSG，水合后组件树挂在此节点）
      "#app",               // Vue / 通用挂载点
      "#root"               // React CRA / 通用挂载点
    ];
    for (const sel of mountSelectors) {
      try { if (document.querySelector(sel)) return true; } catch (e) { /* 忽略 */ }
    }
    // Next.js App Router 不再有 #__next 挂载点（如 turso.tech），但水合前
    // 会在 window 上预置 __next_f 数组承接 RSC 数据——比挂载点 id 更可靠；
    // 再兜底抓 _next 资源脚本（Pages Router 及全局变量缺失的情形）。
    // 这类站点退出净化必须走 reload：快照替换还原的 DOM 不带框架状态，
    // 残留的 insertCSS 样式还会把深色站点刷成白底。
    if (Array.isArray(window.__next_f)) return true;
    try {
      if (document.querySelector("script[src*='/_next/']")) return true;
    } catch (e) { /* 忽略 */ }
    // DOM 标记缺失时的已知 SPA 站点兜底（如知乎的挂载点不带上述 id）
    const spaHosts = ["zhihu.com", "juejin.cn", "csdn.net", "jianshu.com", "segmentfault.com"];
    const host = (location.hostname || "").toLowerCase();
    return spaHosts.some((h) => host === h || host.endsWith("." + h));
  }

  /**
   * 通知 background 移除 insertCSS 注入的样式。
   * 关键：insertCSS 的样式不属于 DOM，快照替换 documentElement 还原原网页
   * 后它仍然生效——clean.css 的 html,body{background:#fafafa !important}
   * 会把深色站点（如 turso.tech）的底色强制刷成白色，表现为"退出净化后
   * 原网页变白"。必须在还原完成后显式移除（reload 路径无需此调用，
   * 跨文档导航会自动清掉注入样式）。
   */
  function removeInjectedCss() {
    try {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: "CLEAN_READ_REMOVE_CSS" }, () => {
          void chrome.runtime.lastError; // background 未就绪等情形，忽略
        });
      }
    } catch (e) { /* 非扩展环境（本地 harness），忽略 */ }
  }

  /**
   * 退出净化模式
   * - 静态页：用快照整体替换 documentElement，瞬时还原并恢复阅读位置
   * - SPA 页：快照替换必然导致框架写到游离旧树而页面错位，改为逆序回放
   *   净化事务日志原地还原——节点对象未换、框架引用完好，无需刷新页面
   */
  function deactivate() {
    if (!window[ACTIVE_FLAG]) return;
    // 翻译状态随退出复位：译文节点（已在事务日志里）由还原流程摘除或随
    // 快照替换消失，这里作废在途请求并清空单元表，避免旧响应写回新视图
    removeTranslations();
    closeSettingsOverlay();
    if (looksLikeFrameworkPage()) {
      try {
        undoTransaction();
      } catch (e) {
        // 回放异常（极端 DOM 变动等）：刷新兜底完整还原
        location.reload();
        return;
      }
      window[ACTIVE_FLAG] = false;
      window[BACKUP_FLAG] = null;
      return;
    }
    const backup = window[BACKUP_FLAG];
    if (backup) {
      // 还原后的 DOM 是快照克隆（节点对象与当前树不同），
      // 用「标签 + 文本签名」在快照里定位退出前的锚点元素，再对齐滚动位置
      const root = document.querySelector(`#${ROOT_ID}, [data-clean-read-root="1"]`);
      const anchorEl = root ? captureReadingAnchor(root) : null;
      let sig = null;
      let anchorTop = 0;
      if (anchorEl && anchorEl !== root) {
        sig = elementSignature(anchorEl);
        anchorTop = anchorEl.getBoundingClientRect().top;
      }
      // 整体替换：最彻底的还原方式，无任何残留
      document.replaceChild(backup, document.documentElement);
      window[BACKUP_FLAG] = null;
      removeInjectedCss();
      if (sig) {
        const twin = findBySignature(document, sig);
        if (twin) {
          const top = twin.getBoundingClientRect().top;
          window.scrollTo(0, Math.max(0, window.scrollY + top - anchorTop));
        }
      }
    } else {
      // 兜底：手动清理
      cleanupManual();
    }
    window[ACTIVE_FLAG] = false;
  }

  /**
   * SPA 页的事务回放退出：摘掉插件自增的 UI 后逆放日志，原地还原。
   * 节点对象全程未换，退出前的阅读锚点仍有效——直接按锚点位移补偿
   * 对齐滚动位置（无需静态页那套"签名找孪生节点"的流程）。
   */
  function undoTransaction() {
    const root = document.querySelector(`#${ROOT_ID}, [data-clean-read-root="1"]`);
    const anchorEl = root ? captureReadingAnchor(root) : null;
    const anchorTop = anchorEl ? anchorEl.getBoundingClientRect().top : 0;

    // 先摘插件自增 UI（悬浮球/提示条/复制按钮），它们不进事务日志
    removeToolbar();
    document.querySelectorAll(".__clean-read-copy-btn__").forEach((n) => n.remove());

    txnUndo();

    // insertCSS 注入的样式不属于 DOM，逆放后仍挂在标签页上，
    // 通知后台显式移除（否则阅读底色会把原页面刷白）
    removeInjectedCss();

    if (anchorEl && anchorEl.isConnected) {
      const top = anchorEl.getBoundingClientRect().top;
      window.scrollTo(0, Math.max(0, window.scrollY + top - anchorTop));
    }
  }

  /**
   * 捕获当前阅读锚点：视口上部一点所在的、位于正文内的最深元素。
   * 若该点被顶部导航等遮挡（不在正文内），退而取正文里
   * 第一个与视口上部相交的块级元素。返回 null 表示无法定位。
   */
  function captureReadingAnchor(article) {
    try {
      let el = document.elementFromPoint(
        Math.round(window.innerWidth / 2),
        Math.min(Math.round(window.innerHeight * 0.2), 200)
      );
      while (el && el.parentElement && !article.contains(el)) el = el.parentElement;
      if (el && article.contains(el) && el !== article) return el;
      const vh = window.innerHeight;
      const blocks = article.querySelectorAll(
        "p,h1,h2,h3,h4,h5,h6,li,pre,blockquote,img,figure,td,dt,dd"
      );
      for (const b of blocks) {
        const r = b.getBoundingClientRect();
        if (r.height > 0 && r.bottom > 0 && r.top < vh * 0.5) return b;
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  /**
   * 净化完成后把锚点滚回净化前的视口位置。
   * 布局变化引起的位移 = 锚点现在的 top − 净化前的 top，据此补偿滚动量。
   * 锚点已被隐藏/删除时回退到顶部。
   */
  function restoreReadingPosition(anchor, anchorTopBefore) {
    try {
      if (anchor && anchor.isConnected) {
        const r = anchor.getBoundingClientRect();
        if (r.width + r.height > 0) {
          window.scrollTo(0, Math.max(0, window.scrollY + r.top - anchorTopBefore));
          return;
        }
      }
    } catch (e) { /* 回退到顶部 */ }
    window.scrollTo(0, 0);
  }

  /**
   * 元素签名：标签名 + 规整文本前缀。文本为空（如纯图片）时向上取父级。
   * 用于在快照克隆中定位与当前树"同一内容"的元素。
   */
  function elementSignature(el) {
    let cur = el;
    for (let i = 0; i < 3 && cur; i++) {
      const text = (cur.textContent || "").replace(/\s+/g, " ").trim();
      if (text) return cur.tagName + "|" + text.slice(0, 80);
      cur = cur.parentElement;
    }
    return null;
  }

  function findBySignature(doc, sig) {
    try {
      const sep = sig.indexOf("|");
      const tag = sig.slice(0, sep);
      const prefix = sig.slice(sep + 1);
      for (const c of doc.querySelectorAll(tag)) {
        const text = (c.textContent || "").replace(/\s+/g, " ").trim();
        if (text.startsWith(prefix)) return c;
      }
    } catch (e) { /* 忽略 */ }
    return null;
  }

  /**
   * toggle 入口
   */
  function toggle() {
    if (window[ACTIVE_FLAG]) deactivate();
    else activate();
  }

  /**
   * 强制重置正文所有祖先元素的布局（可逆：写入走事务日志）。
   * 用 inline style + !important（CSS 级联最高优先级）保证：
   *   - 去掉所有 flex/grid 布局（display: block）
   *   - 去掉超宽限制（max-width: none）
   *   - 去掉 flex 子项属性（flex/min-height）
   *   - 清零 margin/padding，让正文根能基于视口真正居中
   * 同时打上 data-clean-read-ancestor 标记，供还原时清理。
   */
  function forceAncestorLayout(article) {
    // 这些语义化标签本身是正常的块级容器，重置它们（尤其是改 display/清 padding）
    // 反而会破坏内部布局。遇到它们时只解除 flex 约束，不做破坏性重置。
    const SEMANTIC_TAGS = new Set(["MAIN", "ARTICLE", "SECTION", "ASIDE", "NAV", "HEADER", "FOOTER"]);

    let cur = article.parentElement;
    while (cur && cur !== document.documentElement) {
      txnAttr(cur, "data-clean-read-ancestor", "1");
      const el = cur;
      const isSemantic = SEMANTIC_TAGS.has(cur.tagName);

      if (isSemantic) {
        // 语义容器：只解除 flex 约束，保留其原有 display/padding/width
        // 这样若误选了 main 内的 div，真正的 main 容器不会被破坏
        txnStyle(el, "flex", "none", true);
        txnStyle(el, "flex-grow", "0", true);
        txnStyle(el, "flex-shrink", "0", true);
      } else {
        // 普通 div 容器：完整重置，解除原站 flex 布局和超宽限制
        txnStyle(el, "max-width", "none", true);
        txnStyle(el, "width", "auto", true);
        txnStyle(el, "min-width", "0", true);
        txnStyle(el, "min-height", "0", true);
        txnStyle(el, "display", "block", true);
        txnStyle(el, "flex", "none", true);
        txnStyle(el, "flex-grow", "0", true);
        txnStyle(el, "flex-shrink", "0", true);
        txnStyle(el, "flex-basis", "auto", true);
        txnStyle(el, "margin", "0", true);
        txnStyle(el, "padding", "0", true);
        txnStyle(el, "float", "none", true);
        txnStyle(el, "height", "auto", true);
      }
      cur = cur.parentElement;
    }
    // body/html 也清一下 padding，避免原站给 body 加 padding 导致偏移
    txnStyle(document.body, "margin", "0", true);
    txnStyle(document.body, "padding", "0", true);
  }

  /**
   * 强制正文根本身的布局（居中、限宽、字号）（可逆：写入走事务日志）。
   * 用 inline style + !important 保证覆盖原站样式表。
   * 与 clean.css 的规则配合，双保险。
   */
  function forceRootLayout(article) {
    // 布局：居中，宽度按视口比例（vw）——保证不同屏幕尺寸下旁白比例恒定
    const widthPct = getSavedWidth();
    txnStyle(article, "max-width", "none", true);  // 用 vw 控制，不再用 max-width
    txnStyle(article, "width", widthPct + "vw", true);
    txnStyle(article, "margin-left", "auto", true);
    txnStyle(article, "margin-right", "auto", true);
    txnStyle(article, "display", "block", true);
    txnStyle(article, "float", "none", true);
    txnStyle(article, "flex", "none", true);
    txnStyle(article, "position", "relative", true);
    // 排版：字号（读取用户保存的偏好）、行高（inline important 覆盖 Tailwind）
    const fontSize = getSavedFontSize();
    txnStyle(article, "font-size", fontSize + "px", true);
    txnStyle(article, "line-height", "1.8", true);
    txnStyle(article, "--cr-font-size", fontSize + "px");
  }

  // —— 作者深底配色块的对比度保护 ——
  // 问题背景：公众号文章的章节标题常是作者手工配色的"黑底白字"块（内联
  // background:#111 + color:#fff）。clean.css 会用样式表 !important 给标题/
  // 段落/加粗等强制深色字——样式表 !important 恰好压过内联 color，却压不掉
  // 内联 background，结果黑底保留、文字被改成近黑，表现为"黑框文字不见了"。
  // 解法：净化标记落下前（computedStyle 还是作者本意）扫描正文，找出深底
  // 配色块，把底色与文字色用「内联 style + !important」锁回原值——内联
  // !important 是作者级联的最高优先级，可压过 clean.css 的样式表 !important。
  // 插件会强制文字色的元素集合（与 clean.css 的 color !important 规则对应；
  // th/td 不被强制字色，但需要参与底色边界判定，如深色表头行）
  const CONTRAST_CANDIDATE_SELECTOR =
    "h1,h2,h3,h4,h5,h6,p,blockquote,strong,b,a,code,th,td";

  /**
   * 解析 getComputedStyle 返回的颜色为 [r,g,b,a]（gamma sRGB，0-255），失败返回 null。
   * 关键：现代站点（Tailwind v4 等）大量使用 lab()/oklch() 等广色域格式，
   * 计算值不再是 rgb()/rgba() 字符串（如 clickhouse.com 的 lab(6.77 0 0)
   * 深底），纯正则解析返回 null → 深底判定全部失效，净化后出现"黑底黑字"。
   * 这里按 CSS Color 4 规范自行换算各色彩空间到 sRGB：
   *   rgb/rgba          —— 直读（兼容空格语法与百分比分量）
   *   hsl/hsla          —— 标准六段折线公式（浏览器一般已序列化成 rgb，兜底用）
   *   lab/lch           —— Lab(D50) → XYZ(D50) → 线性 sRGB（Bradford 矩阵）
   *   oklab/oklch       —— OKLab → 线性 sRGB（Björn Ottosson 标准矩阵）
   *   color(srgb/…)     —— srgb 分量即 gamma 值；srgb-linear 补 gamma；
   *                        display-p3 用线性矩阵收敛到 sRGB
   * 结果按原始字符串缓存，避免逐元素扫描时反复触发解析。
   */
  const __crColorCache = new Map();

  function __crSrgbGamma(c) {
    return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }

  function __crLabToLinearRgb(L, a, b) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const k = 24389 / 27;
    // 标准 CIE 阈值：L > κ·ε（=8）走幂次，否则线性段
    const xr = Math.pow(fx, 3) > 216 / 24389 ? Math.pow(fx, 3) : (116 * fx - 16) / k;
    const yr = L > 8 ? fy * fy * fy : L / k;
    const zr = Math.pow(fz, 3) > 216 / 24389 ? Math.pow(fz, 3) : (116 * fz - 16) / k;
    const X = xr * 0.9642956764295677, Y = yr, Z = zr * 0.8251046025104602;
    return [
      3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z,
      -0.9787684 * X + 1.9161415 * Y + 0.0334540 * Z,
      0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z
    ];
  }

  function __crOklabToLinearRgb(L, a, b) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    ];
  }

  // display-p3 线性值 → sRGB 线性值
  function __crP3LinearToSrgbLinear([r, g, b]) {
    return [
      1.2249402 * r - 0.2249402 * g + 0 * b,
      -0.0420569 * r + 1.0420569 * g + 0 * b,
      -0.0196376 * r - 0.0786360 * g + 1.0982401 * b
    ];
  }

  function __crNum(t) { return t === "none" ? 0 : parseFloat(t); }
  function __crAlpha(parts, i) {
    if (parts[i] === undefined || parts[i] === "none") return 1;
    return parts[i].endsWith("%") ? __crNum(parts[i]) / 100 : __crNum(parts[i]);
  }
  // 0-1 线性/伽马通道 → 0-255 整数，越界收敛（lab 换算可能轻微出界）
  function __crChan01(c) { return Math.round(Math.min(1, Math.max(0, c)) * 255); }

  function parseComputedColor(str) {
    if (!str) return null;
    const hit = __crColorCache.get(str);
    if (hit !== undefined) return hit;
    let out = null;
    const s = String(str).trim().toLowerCase();
    const m = /^(rgba?|hsla?|lab|lch|oklab|oklch|color)\(([^)]*)\)$/.exec(s);
    if (m) {
      const fn = m[1], parts = m[2].trim().split(/[\s,/]+/).filter(Boolean);
      // color() 的前 4 段是"色彩空间 + 3 通道"，alpha 在第 5 段
      const alphaIdx = fn === "color" ? 4 : 3;
      const alpha = Math.min(1, Math.max(0, __crAlpha(parts, alphaIdx)));
      if (fn === "rgb" || fn === "rgba") {
        // 分量：数字按 0-255，百分比按 0-100%（先乘 255 再除 100，避免 2.55 浮点误差）
        const val = (t) => Math.round(t.endsWith("%") ? (__crNum(t) * 255) / 100 : __crNum(t));
        out = [val(parts[0]), val(parts[1]), val(parts[2]), alpha];
      } else if (fn === "hsl" || fn === "hsla") {
        const h = ((__crNum(parts[0]) % 360) + 360) % 360;
        const sat = parts[1].endsWith("%") ? __crNum(parts[1]) / 100 : __crNum(parts[1]);
        const lig = parts[2].endsWith("%") ? __crNum(parts[2]) / 100 : __crNum(parts[2]);
        const c = (1 - Math.abs(2 * lig - 1)) * sat;
        const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        const seg = Math.floor(h / 60) % 6;
        const t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg];
        const mm = lig - c / 2;
        out = [__crChan01(t[0] + mm), __crChan01(t[1] + mm), __crChan01(t[2] + mm), alpha];
      } else if (fn === "lab" || fn === "lch") {
        const L = parts[0].endsWith("%") ? __crNum(parts[0]) : __crNum(parts[0]);
        let a, b;
        if (fn === "lab") { a = __crNum(parts[1]); b = __crNum(parts[2]); }
        else {
          const C = parts[1].endsWith("%") ? __crNum(parts[1]) * 1.5 : __crNum(parts[1]);
          const H = (__crNum(parts[2]) * Math.PI) / 180;
          a = C * Math.cos(H); b = C * Math.sin(H);
        }
        out = __crLabToLinearRgb(L, a, b).map((c) => __crChan01(__crSrgbGamma(c))).concat(alpha);
      } else if (fn === "oklab" || fn === "oklch") {
        const L = parts[0].endsWith("%") ? __crNum(parts[0]) / 100 : __crNum(parts[0]);
        let a, b;
        if (fn === "oklab") { a = __crNum(parts[1]); b = __crNum(parts[2]); }
        else {
          const C = parts[1].endsWith("%") ? __crNum(parts[1]) * 0.4 : __crNum(parts[1]);
          const H = (__crNum(parts[2]) * Math.PI) / 180;
          a = C * Math.cos(H); b = C * Math.sin(H);
        }
        out = __crOklabToLinearRgb(L, a, b).map((c) => __crChan01(__crSrgbGamma(c))).concat(alpha);
      } else if (fn === "color" && parts.length >= 4) {
        const space = parts[0];
        const ch = (t) => (t.endsWith("%") ? __crNum(t) / 100 : __crNum(t));
        const rgb01 = [ch(parts[1]), ch(parts[2]), ch(parts[3])];
        let lin;
        if (space === "srgb") {
          lin = rgb01.map((c) => { const g = Math.max(0, c); return g <= 0.04045 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4); });
        } else if (space === "srgb-linear") {
          lin = rgb01;
        } else if (space === "display-p3") {
          lin = __crP3LinearToSrgbLinear(rgb01);
        } else {
          lin = null;  // 未知色彩空间（rec2020 等）不做近似
        }
        out = lin ? lin.map((c) => __crChan01(__crSrgbGamma(c))).concat(alpha) : null;
      }
    }
    __crColorCache.set(str, out);
    return out;
  }

  /** 是否为不透明底色。半透明底叠在未知底色上深浅不可判定，不介入。 */
  function isOpaqueBg(colorStr) {
    const c = parseComputedColor(colorStr);
    return !!c && c[3] >= 0.5;
  }

  /** 是否为"深底"：不透明且加权亮度低于阈值。插件的强制字色全是深色，
      只有深底会被配成"隐身"，浅底/中彩底配深字始终可读，无须介入。 */
  function isDarkBg(colorStr) {
    const c = parseComputedColor(colorStr);
    if (!c || c[3] < 0.5) return false;
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 < 0.55;
  }

  /** 颜色加权亮度（0 黑 ~ 1 白）；透明/解析失败返回 -1。 */
  function colorLuminance(colorStr) {
    const c = parseComputedColor(colorStr);
    if (!c || c[3] < 0.5) return -1;
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  }

  /**
   * 站点主题属性翻转：html[data-theme="dark"] → "light"。
   * 问题背景：很多文档/博客框架（Docusaurus 等）的深色主题是属性驱动的
   * ——全部组件配色（正文灰、插图明暗变体、卡片底、图表标签）挂在
   * html[data-theme=dark] 的 CSS 变量上。插件净化时把页面框架刷成浅色
   * （clean.css 的 html,body 白底），但属性纹丝不动：所有走变量的组件
   * 仍拿深色配色，落在白色阅读底上就是"白字隐身、深卡插浅文"
   * （如 postgres.ai 博客：日期浅灰不可见、3D 架构图标签白字消失、
   * 五张深色插图卡 + 深色 alert 折叠块插在浅色文章里）。
   * 解法：净化开始时把属性翻到浅色，让组件整体切到站点自己的浅色主题
   * ——比逐个锁定/转换组件配色更忠实于作者的浅色设计。时机必须在
   * preserveImageBackdrops / guardStyledBoxContrast 等 computedStyle
   * 采样之前（翻转后采到的就是浅色值，深底锁定、图片深衬底钉死都
   * 不会再误触发）。作者手工深底块（内联深色代码卡等）不依赖主题
   * 变量，翻转后依旧深底，照常走 preserveDarkCodeBlocks 锁定。
   * 判定与验证（宁翻错即回滚，不误伤浅色站）：
   *   1. html[data-theme] 值本身是 dark/night/dim；
   *   2. 站点正以深色渲染——根级文字是浅色（深色主题的第一特征）。
   *      注意不能用 html/body 背景判定：clean.css 在本脚本运行前就已
   *      注入，html/body 背景已被插件强制刷白；
   *   3. 翻转后根级文字变深色（站点确实配有浅色主题）才保留，
   *      否则回滚——没有浅色主题的属性翻转毫无效果，维持原样交给
   *      既有管线（深底锁定/主题底转换）处理。
   * 可逆性：写入走事务日志（txnAttr），SPA 页退出时随日志还原；
   * 静态页走快照整体替换，快照里是翻转前的原属性，同样还原。
   */
  function flipSiteThemeToLight() {
    const html = document.documentElement;
    const attr = (html.getAttribute("data-theme") || "").trim();
    if (!/^(dark|night|dim)$/i.test(attr)) return;
    const rootTextLum = () => {
      let lum = -1;
      for (const el of [document.body, html]) {
        try { lum = Math.max(lum, colorLuminance(getComputedStyle(el).color)); } catch (e) { /* 忽略 */ }
      }
      return lum;
    };
    if (rootTextLum() < 0.6) return;   // 根级文字不是浅色：站点并非深色渲染
    txnAttr(html, "data-theme", "light");
    const after = rootTextLum();
    if (!(after >= 0 && after < 0.45)) txnAttr(html, "data-theme", attr);
  }

  // 渐变背景里的色标提取：抓所有颜色函数片段（rgb()/rgba()/hsl()/lab()/oklch()…）。
  // 正则允许一层括号嵌套（color() 的空间参数等）。计算样式中渐变色标会被
  // 序列化成 rgb()/rgba()（如 linear-gradient(rgba(17,24,39,.82), …)），
  // 直接交给 parseComputedColor 复用全套色彩空间换算。
  const __CR_COLOR_TOKEN_RE =
    /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\((?:[^()]|\([^()]*\))*\)/g;

  /**
   * 是否为"纯深色渐变实底"：background-image 全部是渐变层、无 url() 图片层，
   * 且所有色标都足够不透明（alpha≥0.5）且为深色（亮度<0.55，阈值与 isDarkBg
   * 一致）。任何浅色标、透明标（transparent = 装饰 wash，透出底色，深浅
   * 不可判定）或解析不了的格式都返回 false，维持旧有 backgroundColor 行为。
   * 问题背景：深色主题站点常把深色卡片画成 background: linear-gradient(...)
   * ——background 简写只设 background-image，backgroundColor 计算值为透明，
   * isDarkBg 只查 backgroundColor 会整块漏检（如 documentdb.io 博客的
   * header / content-shell 深色卡）。深底检测失效后既不锁定（浅字不钉）
   * 也不转换（深底不清），插件的强制深字直接落在深渐变上——黑底黑字。
   */
  function isDarkGradientImage(imageStr) {
    if (!imageStr || imageStr === "none") return false;
    if (!/gradient\(/i.test(imageStr)) return false;   // 无渐变层
    if (/url\(/i.test(imageStr)) return false;         // 混有真图片层，不掺和
    if (/(^|[\s,(])transparent([,\s)]|$)/i.test(imageStr)) return false;
    let sawStop = false;
    for (const tok of imageStr.matchAll(__CR_COLOR_TOKEN_RE)) {
      const c = parseComputedColor(tok[0]);
      if (!c) return false;   // 解析不了的色格式：保守放行，不当深底
      if (c[3] < 0.5) return false;
      if ((0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 >= 0.55) return false;
      sawStop = true;
    }
    return sawStop;
  }

  /**
   * 锁定深底块内部（直到下一层自带实底为止）候选元素的原文字色。
   * 继承链上的白色字必须逐个用内联 !important 钉住，否则会被 clean.css
   * 对 p/strong/a 等的强制深色逐层击破。
   */
  // clean.css 会单独强改这些元素的底色（行内码→半透明浅底、表头/斑马纹→浅灰），
  // 叠在深底容器上会形成"深底配深字"的双重隐身，必须连底色一起锁：
  // 作者有实底锁实底，无底/半透明则锁透明，让深底容器的底色透出来。
  const BG_REPAINTED_BY_PLUGIN = new Set(["CODE", "THEAD", "TR"]);
  // clean.css 对这些元素底色+字色一起接管（浅底深字，永远可读），跳过即可，
  // 锁底色反而会让插件的代码高亮配色失去统一浅底。
  const FULLY_RESTYLED_BY_PLUGIN = new Set(["PRE", "BLOCKQUOTE"]);

  // 主题级深底判定：深底块内的文字量达到正文的一半以上，说明它不是作者的
  // "强调块"而是站点的页面底色（如 clickhouse.com 整个博客正文包在
  // bg-neutral-900 深色区块里）。锁定它会把整篇文章钉成黑底、与插件的
  // 白色页面框架形成"背景有黑有白"；转换成交给浅色主题才是净化本意。
  const THEME_BOX_TEXT_RATIO = 0.5;

  // clean.css 会用样式表 !important 强制字色的元素（p/h1-h6/strong/b/a、
  // 行内 code、blockquote、figcaption）。主题底转换时跳过它们——内联
  // inherit 的优先级更高，盖掉反而会让插件配色失效。
  const COLOR_MANAGED_BY_PLUGIN = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6",
    "STRONG", "B", "A", "CODE", "BLOCKQUOTE", "FIGCAPTION"
  ]);

  // 主题底转换遍历时整棵子树跳过的媒体/交互元素：字色对它们无意义
  const THEME_WALK_SKIP_TAGS = new Set([
    "IMG", "PICTURE", "SVG", "VIDEO", "CANVAS", "OBJECT", "EMBED",
    "IFRAME", "BUTTON", "INPUT", "TEXTAREA", "SELECT"
  ]);

  function lockTextColorsBelow(box, info) {
    for (const child of box.children) {
      const tag = child.tagName;
      if (FULLY_RESTYLED_BY_PLUGIN.has(tag) ||
          tag === "IMG" || tag === "SVG" || tag === "BUTTON") continue;
      const c = info.get(child);
      if (!c) continue;               // 不在候选子树内，插件不会动它的颜色
      const gradDark = isDarkGradientImage(c.img);
      if (BG_REPAINTED_BY_PLUGIN.has(tag)) {
        if (isOpaqueBg(c.bg)) txnStyle(child, "background-color", c.bg, true);
        else if (gradDark) txnStyle(child, "background-image", c.img, true);
        else txnStyle(child, "background-color", "transparent", true);
      } else if (isOpaqueBg(c.bg) || gradDark) {
        continue; // 自带实底（含渐变实底）的后代自成一层上下文：深底交给主循环接管
      }
      txnStyle(child, "color", c.color, true);
      lockTextColorsBelow(child, info);
    }
  }

  /**
   * 图片衬底保留（深底配图保护）。
   * 问题背景：深色主题站点的图表常是"深底设计"——透明底 + 白色文字/轴线
   * （如 clickhouse.com 博客的 *_dark 图表，PNG 带透明通道、文字为白色）。
   * 插件给图片定的底色是白底（clean.css 的 img{background:#fff}），深底
   * 图表的白字落进白底——表现为"图片里标题/坐标轴文字全部消失"，只剩
   * 一组悬浮的图形；未加载时还会在深底文章上闪出一块刺眼的白色空框。
   * 解法：在净化标记落下前（图片及其祖先链的计算样式仍是作者原意时），
   * 沿 img → html 找它原本渲染时的实际衬底色（第一个不透明
   * backgroundColor），用内联 !important 钉回 img 自身——内联 !important
   * 可压过 clean.css 的样式表 !important，图片从此始终渲染在它被设计时
   * 的底色上，与净化后的正文主题无关：
   *   - 深底图表继续坐在深底上，白色文字/轴线可见；
   *   - 浅底图片要么自身找到浅色衬底，要么找不到不透明衬底（原页面就是
   *     默认白底），维持插件白底不变。
   */
  function preserveImageBackdrops(article) {
    for (const img of article.querySelectorAll("img")) {
      for (let cur = img; cur; cur = cur.parentElement) {
        let cs;
        try { cs = getComputedStyle(cur); } catch (e) { break; }
        const c = parseComputedColor(cs.backgroundColor);
        if (c && c[3] >= 0.5) {
          txnStyle(img, "background-color", cs.backgroundColor, true);
          break;
        }
      }
    }
  }

  /**
   * 把"主题级深底容器"转换为插件的浅色主题（见 THEME_BOX_TEXT_RATIO 处
   * 的问题背景）。与锁定（保留作者深底）相反，这里做的是"底色还给插件、
   * 字色回归正文"：
   *   - 容器底色清透明，露出正文根的白色阅读底；
   *   - 容器字色改 inherit，沿继承链拿正文根的插件字色（clean.css 的
   *     root 规则已强制 #24292f）；
   *   - 子树里 clean.css 没接管的显式浅字（站点为深底设计的 text-*类）
   *     全部改 inherit——否则 p/li/td/span 会留下"白底白字"。
   * 遍历时的子树跳过规则：
   *   - pre 子树（代码高亮配色由插件统一接管）、已剪枝节点；
   *   - 媒体/交互元素（IMG/SVG/BUTTON…，字色无意义）；
   *   - 计算出深底的后代——那是作者的小块强调底（重点框/深色表头），
   *     仍走原有的"锁定保留"逻辑，子树整棵让给它，避免把它的白字改成
   *     深字造成"黑底黑字"。
   */
  function convertThemeBoxToLight(box, article) {
    if (box !== article) {
      txnStyle(box, "background-color", "transparent", true);
      // 深色画在渐变上的主题卡（documentdb.io 一类）：background 简写只设
      // background-image，只清 background-color 渐变仍会透出来，一并清掉
      txnStyle(box, "background-image", "none", true);
      // 直接钉插件正文字色而非 inherit：容器与正文根之间可能还有显式浅色
      // 祖先，inherit 会把它们引回来；取值与 clean.css 的 root 字色一致。
      txnStyle(box, "color", "#24292f", true);
    }
    convertTextColorsBelow(box, article);
  }

  function convertTextColorsBelow(box, article) {
    for (const child of box.children) {
      if (child === article) continue;
      if (THEME_WALK_SKIP_TAGS.has(child.tagName)) continue;
      if (child.closest("pre")) continue;               // 代码块配色插件统一接管
      if (child.hasAttribute("data-clean-read-hidden")) continue; // 已剪枝
      let cs;
      try { cs = getComputedStyle(child); } catch (e) { continue; }
      if (isDarkBg(cs.backgroundColor) ||
          isDarkGradientImage(cs.backgroundImage)) continue; // 小块作者深底：留给锁定逻辑
      if (!COLOR_MANAGED_BY_PLUGIN.has(child.tagName)) {
        txnStyle(child, "color", "inherit", true);
      }
      convertTextColorsBelow(child, article);
    }
  }

  /**
   * 扫描正文中的"作者深底配色块"，锁定其底色与文字色（见上方问题背景）。
   * 范围控制：只扫描"插件会强制字色的元素"及其祖先链，不做全树遍历。
   * 两遍式（先统一采样、后统一写回）避免读写交错反复触发样式计算。
   * 例外：文字量达到正文一半以上的"主题级深底"不做锁定，转而交给
   * convertThemeBoxToLight 转换为浅色主题——页面底色不是作者强调块。
   */
  function guardStyledBoxContrast(article) {
    const candidates = article.querySelectorAll(CONTRAST_CANDIDATE_SELECTOR);
    if (!candidates.length) return;

    // watched = 候选元素 + 各自到正文根的祖先链（深底可能藏在任意容器层）
    const watched = new Set();
    for (const el of candidates) {
      for (let cur = el; cur && cur !== article.parentElement; cur = cur.parentElement) {
        if (watched.has(cur)) break;
        watched.add(cur);
      }
    }

    const info = new Map();
    for (const el of watched) {
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      info.set(el, { bg: cs.backgroundColor, color: cs.color, img: cs.backgroundImage });
    }

    // 主题级深底判定的分母：正文总文字量（innerText 不含隐藏文字）。
    // 只在存在深底块时才算一次，避免无谓的布局计算。
    let articleTextLen = 0;

    // Set 按插入序迭代 = 文档顺序：外层块先处理，内层自带深底的后代单独接管
    for (const el of watched) {
      const d = info.get(el);
      if (!d) continue;
      // 深底两种画法：实色 backgroundColor，或纯深色渐变 background-image
      //（background 简写只设 image，color 计算值为透明，见 isDarkGradientImage）
      const darkSolid = isDarkBg(d.bg);
      const darkGrad = !darkSolid && isDarkGradientImage(d.img);
      if (!darkSolid && !darkGrad) continue;
      if (!articleTextLen) {
        articleTextLen = (article.innerText || "").length;
      }
      const isThemeBox = articleTextLen > 0 &&
        (el.innerText || "").length >= articleTextLen * THEME_BOX_TEXT_RATIO;
      if (isThemeBox) {
        // 正文根本身深底：底色/字色由 clean.css 的白色阅读底接管，只转换子树字色
        convertThemeBoxToLight(el, article);
        continue;
      }
      if (el === article) continue;    // 正文根本身交给插件的白色阅读底，不锁定
      const tag = el.tagName;
      if (tag === "PRE" || tag === "CODE") continue; // 代码块配色由插件统一接管
      if (darkSolid) txnStyle(el, "background-color", d.bg, true);
      if (darkGrad) txnStyle(el, "background-image", d.img, true);
      txnStyle(el, "color", d.color, true);
      lockTextColorsBelow(el, info);
    }
  }

  /**
   * 服务端深色主题代码块保护（如 boringsql.com 的 giallo 高亮器：pre 内联
   * #24292E 深底 + #E1E4E8 浅字，内部是配深底的浅色内联语法 span）。
   * 问题背景：这类代码块在 enhanceCodeBlocks 里会命中"code 已有子元素"
   * 而跳过重高亮（服务端高亮防重），浅色语法 span 原样保留；但 clean.css
   * 会把 pre 强刷成浅底 #f6f8fa 且不接管 pre 的字色——pre 内联的浅灰字
   * 落在浅底上直接隐身，#79B8FF 一类浅蓝关键字也被洗成几乎不可见；站点
   * 样式表若再给 code 钉了深底 !important，还会形成"浅框套深块"的双层
   * 观感（谁赢级联都是坏的）。
   * 解法：与 preserveImageBackdrops 同一手法——在净化标记落下前（计算
   * 样式仍是作者原意时）识别"pre 自带不透明深底"的代码块，把底色/字色
   * 用内联 !important 钉回 pre 自身（内联 !important 压过 clean.css 的
   * 样式表 !important），整块保持作者设计的深色主题；浅色语法 span 本就
   * 是为这块深底配的，继续原样可读。clean.css 的浅灰边框包深底块很突兀，
   * 边框颜色一并压暗（站点画了可见边框则沿用其颜色）。
   * 同时给这类 pre 标记 data-clean-read-dark：enhanceCodeBlocks 据此跳过
   * hljs 重高亮——插件的 GitHub 浅色主题配色钉在深底上同样会被洗白；
   * 纯文本深底块（无服务端 span）也一并跳过，浅字由钉住的 color 保证。
   * 范围控制：只认 pre 自身的不透明深底；透到祖先底色的深色代码卡
   * （如 ClickHouse 的 .code-block）仍走 enhanceCodeBlocks 的卡片拍平
   * 逻辑，不受本函数影响。
   */
  function preserveDarkCodeBlocks(article) {
    for (const pre of article.querySelectorAll("pre")) {
      let cs;
      try { cs = getComputedStyle(pre); } catch (e) { continue; }
      // 深底两种画法：实色（boringsql.com）或纯深色渐变（documentdb.io 一类）
      const darkSolid = isOpaqueBg(cs.backgroundColor) && isDarkBg(cs.backgroundColor);
      const darkGrad = !darkSolid && isDarkGradientImage(cs.backgroundImage);
      if (!darkSolid && !darkGrad) continue;
      txnAttr(pre, "data-clean-read-dark", "1");
      if (darkSolid) txnStyle(pre, "background-color", cs.backgroundColor, true);
      else txnStyle(pre, "background-image", cs.backgroundImage, true);
      txnStyle(pre, "color", cs.color, true);
      let borderColor = "#30363d"; // GitHub 深色主题的卡片边框色
      try {
        const bw = parseFloat(cs.borderTopWidth) || 0;
        const bc = parseComputedColor(cs.borderTopColor);
        if (cs.borderTopStyle !== "none" && bw > 0 && bc && bc[3] >= 0.5) {
          borderColor = cs.borderTopColor;
        }
      } catch (e) { /* 用默认深色边框 */ }
      txnStyle(pre, "border-color", borderColor, true);
    }
  }

  /**
   * 识别"无 <pre> 的代码块"（如 tigerdata.com：div 深色卡 > code，code 内联
   * white-space:pre 直接承载多行代码）。
   * 问题背景：这类站点的代码不在 <pre> 里，enhanceCodeBlocks 找不到目标
   * 不会接管；clean.css 的行内码规则（:not(pre) > code）会把整段代码当
   * 行内 chip 处理——字号压到 0.88em、white-space 强制 pre-wrap +
   * break-word，长代码行被折行（表现为"代码下面多出一行"）、chip 内边距
   * 圆角套在代码段落上，观感全坏。同时卡片顶栏（mac 三点 + 站点复制按钮）
   * 会因 svg 被剪、innerText 清空而被 hideEmptiedBranches 当空壳整条收走，
   * 代码贴卡片顶。
   * 解法：
   *   1. code 文本多行（trim 后仍含换行）或计算样式 white-space 为
   *      pre/pre-wrap/pre-line/break-spaces —— 二者都是"块级代码"的强信号，
   *      打 data-clean-read-block-code 标记，观感交给 clean.css 的块级代码
   *      规则（block、pre、继承字号、mono 字体），行内码 chip 规则排除之；
   *   2. 从 code 向上找 6 层内最外层"带底色/边框/横向滚动"的卡片祖先，打
   *      data-clean-read-code-card 标记——剪枝管线（通用剪枝/空壳收拢/
   *   悬浮装饰）对卡内元素放行，保留作者的深色代码卡、顶栏装饰与站点
   *      复制按钮（阅读模式不注入插件复制按钮，避免双按钮）。
   *   3. 这类 code 不做 hljs 重高亮：作者深色卡多为"浅字深底"设计，
   *      插件的 GitHub 浅色主题配色钉上去会被洗白（与 preserveDarkCodeBlocks
   *      跳过深底 pre 同理）。
   * 必须在打 data-clean-read-root 标记之前执行——标记一落，行内码规则的
   * white-space:pre-wrap !important 生效，计算样式就不再是作者原意了。
   */
  function detectPrelessCodeBlocks(article) {
    for (const code of article.querySelectorAll("code")) {
      if (code.closest("pre")) continue;          // pre 路径已接管
      let cs;
      try { cs = getComputedStyle(code); } catch (e) { continue; }
      const preWs = /^pre($|-)/i.test(cs.whiteSpace || "");
      const multiLine = (code.textContent || "").trim().includes("\n");
      if (!preWs && !multiLine) continue;
      // 行内 chip 排除（pgedge.com 博客，MUI 主题）：不少站点给正文里的行内
      // <code> 钉 white-space:pre-wrap + display:inline-block——pre-wrap 是
      // 为保留 chip 内空格、inline-block 是让 chip 间可换行，都是行内 chip
      // 手法，不是块级代码。只看 white-space 会把全文行内码都判成块级，
      // clean.css 的 display:block 一落，段落被拆成"每块一行"
      // （"It's a simple DELETE FROM, or UPDATE, ..." 渲染成 7 行碎片）。
      // display 为行内级（inline/inline-block/inline-flex…）且文本确实
      // 单行 → 当 chip 跳过；文本真含换行（作者把多行代码塞进行内 code，
      // 如 tigerdata 的 white-space:pre 多行卡）仍按块级处理。
      if (/^inline/i.test(cs.display || "") && !multiLine) continue;
      txnAttr(code, "data-clean-read-block-code", "1");
      // 中文文案型代码卡（同 pre 路径的 isProseCodeCard）：允许软折行，
      // 窄窗口/大字号下长句不被横向滚动裁断（inline important，理由同上）
      if (isProseCodeCard(code)) {
        txnAttr(code, "data-clean-read-prose-code", "1");
        txnStyle(code, "white-space", "pre-wrap", true);
        txnStyle(code, "overflow-wrap", "anywhere", true);
        txnStyle(code, "overflow-x", "hidden", true);
      }
      // 向上找最外层"卡片样"包装（连续查找 6 层，记住最外层命中者；
      // 中间的素包装层直接穿过，不带任何样式的正文容器不越界）
      let node = code.parentElement;
      let card = null;
      let depth = 0;
      while (node && node !== article && depth < 6) {
        let ncs;
        try { ncs = getComputedStyle(node); } catch (e) { break; }
        const hasBg = ncs.backgroundColor && !/rgba?\(\s*0,\s*0,\s*0\s*,\s*0\s*\)/.test(ncs.backgroundColor);
        const hasBorder = ncs.borderTopStyle !== "none" &&
          (parseFloat(ncs.borderTopWidth) || 0) > 0;
        const scrolls = /auto|scroll|hidden/.test(ncs.overflowX || "");
        if (hasBg || hasBorder || scrolls) card = node;
        node = node.parentElement;
        depth++;
      }
      if (card) txnAttr(card, "data-clean-read-code-card", "1");
    }
  }

  /**
   * 伪标题规范化（Word/Office 文档粘贴流的 h1-h6）。
   * 来源：微信文章 https://mp.weixin.qq.com/s/QU7caXnXJjnyaouItx2jdw——
   * Word 粘贴把大量普通段落与空行分隔都标成了 <h1>/<h2>（inline
   * font-weight:400、font-size:medium，与正文完全一致；该文 97 个 h1/h2
   * 中 40 个是纯空行）。clean.css 给 h1/h2 一律大字号加粗 + 底边框分隔线，
   * 套上去就是：空标题→一根 9px 高的下划横线（满屏几十根"横线"），
   * 带字伪标题→正文每段被错误放大加粗并画上下划线。
   * 判据（必须在打 root 标记前采样——标记一落 clean.css 的标题规则立即
   * 生效，computedStyle 就不再是作者原样）：
   *   字重 < 600 且 字号 ≤ 正文字号 × 1.15 → 判为伪标题：
   *     · 无文本且无媒体（纯空行/换行分隔）→ 整个移除（横线本体）
   *     · 有文本或媒体 → 打 data-clean-read-plain-heading 标，
   *       clean.css 按正文段落渲染（保留内层 <b>/<strong> 的作者加粗）
   */
  function normalizeFakeHeadings(article) {
    // 正文字号：取根内文本量最大的段落字号（正文段远多于其它，众数即正文）
    const fsWeight = new Map();
    article.querySelectorAll("p").forEach((p) => {
      const t = (p.innerText || "").trim();
      if (!t) return;
      let fs;
      try { fs = parseFloat(getComputedStyle(p).fontSize); } catch (e) { return; }
      if (!(fs > 0)) return;
      fsWeight.set(fs, (fsWeight.get(fs) || 0) + t.length);
    });
    let bodyFs = 0;
    let best = 0;
    fsWeight.forEach((n, fs) => { if (n > best) { best = n; bodyFs = fs; } });
    if (!(bodyFs > 0)) {
      try { bodyFs = parseFloat(getComputedStyle(article).fontSize) || 16; }
      catch (e) { bodyFs = 16; }
    }
    for (const h of article.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      if (h.hasAttribute("data-clean-read-plain-heading")) continue;
      const text = (h.innerText || "").replace(/\s+/g, "");
      const hasMedia = h.querySelector("img,video,svg,canvas,iframe,picture,object,embed");
      // 纯空标题（无文本无媒体）：内容为零，净化后只能是空白或一根下划
      // 横线（Word 粘贴流的空 h1/h2 常从 UA/站点样式继承加粗，不能只按
      // 字重判伪），任何站点上都直接移除。
      if (!text && !hasMedia) { txnRemove(h); continue; }
      let cs;
      try { cs = getComputedStyle(h); } catch (e) { continue; }
      const w = parseInt(cs.fontWeight, 10);
      const fs = parseFloat(cs.fontSize);
      // 字重未知（NaN）或确属大字号标题 → 尊重作者标题样式，不视为伪标题
      if (!(w > 0 && w < 600) || !(fs > 0) || fs > bodyFs * 1.15 + 0.5) continue;
      txnAttr(h, "data-clean-read-plain-heading", "1");
    }
  }

  /**
   * 递归隐藏所有不含正文容器的子树分支。
   * 算法：对当前节点的每个子节点，
   *   - 如果该子节点自己就是正文容器 → 保留，不再深入
   *   - 如果该子节点的子树里含正文容器 → 递归进入它继续剥离其兄弟
   *   - 否则（子树里没有正文容器）→ 整棵子树隐藏
   * @param {Element} parent - 当前遍历的父节点
   * @param {Element} article - 正文容器
   * @param {Set} visited - 防御性去重（避免极端情况下死循环）
   */
  function hideNonArticleSubtree(parent, article, visited) {
    if (!parent || parent.nodeType !== 1) return;
    visited = visited || new Set();
    if (visited.has(parent)) return;
    visited.add(parent);

    // 子节点快照（避免遍历中修改影响）
    const children = Array.from(parent.children);
    for (const child of children) {
      if (child === article) continue; // 命中正文，保留

      // 判断 child 子树是否包含 article
      if (child.contains(article)) {
        // 含正文，递归进入剥离其兄弟分支
        hideNonArticleSubtree(child, article, visited);
      } else {
        // 不含正文：整棵子树隐藏
        // 防御：不隐藏 <script> <style> <link>（保留站点脚本与样式链，避免破坏）
        const tag = child.tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "link" || tag === "meta") continue;
        txnAttr(child, "data-clean-read-hidden", "1");
        txnStyle(child, "display", "none", true);
      }
    }
  }

  /**
   * 判定待剪节点是否圈住了"文章本体"：内部含有与 document.title 双向包含
   * 吻合的标题（h1-h3，规则与 readability.findMainHeading 一致），且可见
   * 文字达到正文根的一半。两个条件同时满足才放行——评论区可能占过半文字
   * 但不含主标题，"相关文章"块可能含同名标题链接但文字量小，都照常剪除。
   */
  function holdsArticleBody(node, rootTextLen) {
    const nodeTextLen = ((node.innerText || "").trim()).length;
    if (nodeTextLen * 2 < rootTextLen) return false;
    const docTitle = (document.title || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!docTitle) return false;
    for (const h of node.querySelectorAll("h1,h2,h3")) {
      const t = (h.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (t && (docTitle.includes(t) || t.includes(docTitle))) return true;
    }
    return false;
  }

  /**
   * 判定 [class*='sidebar'] 命中的节点是否为"标题之后的正文布局列"：
   * 持有正文根过半可见文字，且与 document.title 双向包含吻合的标题
   * （h1-h3，规则同 holdsArticleBody）出现在它的某个前置兄弟节点里
   * （兄弟自身或其内部）。真侧栏（导航/标签云/订阅框）只占正文根的
   * 少量文字，"过半文字"守卫即排除。
   */
  function isSidebarLayoutBody(node, rootTextLen) {
    const nodeTextLen = ((node.innerText || "").trim()).length;
    if (nodeTextLen * 2 < rootTextLen) return false;
    const docTitle = (document.title || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!docTitle) return false;
    const titleMatches = (el) => {
      const t = (el.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
      return t && (docTitle.includes(t) || t.includes(docTitle));
    };
    for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
      if (/^H[1-3]$/.test(sib.tagName) && titleMatches(sib)) return true;
      for (const h of sib.querySelectorAll("h1,h2,h3")) {
        if (titleMatches(h)) return true;
      }
    }
    return false;
  }

  // Elementor 框架类名：组件外壳 elementor-widget + elementor-widget-<类型>，
  // 旧版的内外包装层 elementor-widget-container / elementor-widget-wrap，
  // 以及自定义宽度修饰类 elementor-widget__width-auto / elementor-widget-mobile__width-*
  const ELEMENTOR_WIDGET_TOKEN_RE = /^elementor-widget([-_][\w-]*)?$/;
  const ELEMENTOR_WRAPPER_TOKENS = new Set([
    "elementor-widget", "elementor-widget-container", "elementor-widget-wrap", "elementor-widget-empty"
  ]);
  // 不属于正文的 Elementor 组件类型：嵌入的 WordPress 侧栏小工具、侧栏、导航菜单、
  // 文章列表/循环网格（相关文章）、表单（订阅/联系）、搜索、登录、站点 logo/标题、
  // 推广框（call-to-action）。
  // share-buttons / post-comments / social-icons / author-box / post-navigation /
  // breadcrumbs 的类型名本身会被 share/comment/social 等其他剪枝规则命中，无需列入。
  const ELEMENTOR_NOISE_TYPE_RE =
    /^(wp-widget-|sidebar$|(nav|mega)-menu$|posts$|archive-posts$|loop-|portfolio$|form$|login$|search|(theme-)?site-(logo|title)$|sitemap$|call-to-action$)/;

  /**
   * 判定 [class*='widget'] 命中的节点是否为 Elementor 正文组件：节点上所有含
   * "widget" 的类名都是 Elementor 框架类名，且组件类型不在非正文名单内。
   * Elementor 把每一块正文（文本/标题/图片/代码/视频）都包在
   * div.elementor-widget.elementor-widget-<类型> 里，"widget" 只是框架命名，
   * 与侧栏小工具无关。
   */
  function isElementorContentWidget(node) {
    const cls = typeof node.className === "string" ? node.className : "";
    const widgetTokens = cls.split(/\s+/).filter((t) => /widget/i.test(t));
    if (!widgetTokens.length || !widgetTokens.every((t) => ELEMENTOR_WIDGET_TOKEN_RE.test(t))) {
      return false;
    }
    // 组件类型：data-widget_type="text-editor.default" 最可靠，退到类名后缀
    // （跳过 __width 修饰类）；纯包装层（-container / -wrap）没有类型，按结构容器放行
    let type = (node.getAttribute("data-widget_type") || "").split(".")[0];
    if (!type) {
      const typed = widgetTokens.find((t) => !ELEMENTOR_WRAPPER_TOKENS.has(t) && !t.includes("__"));
      type = typed ? typed.slice("elementor-widget-".length) : "";
    }
    return !ELEMENTOR_NOISE_TYPE_RE.test(type);
  }

  // HubSpot 框架类名：栅格列 widget-span、内容模块 widget-type-<类型>
  //（cell/rich_text/blog_content/custom_widget/linked_image/…），
  // 以及包装输出层的 hs_cos_wrapper(_widget/_type-*/_meta_field/…)。
  // 与 Elementor 同理，"widget" 只是框架命名；正文列（span9）、单元格
  // （span12）都会命中 [class*='widget']。真正的站内小部件（订阅表单、
  // 话题筛选等）都在带 sidebar 特征类的整列里，由 [class*='sidebar']
  // 规则先行剪除，不受本防御影响。
  function isHubspotFrameworkWidget(node) {
    const cls = typeof node.className === "string" ? node.className : "";
    const widgetTokens = cls.split(/\s+/).filter((t) => /widget/i.test(t));
    if (!widgetTokens.length) return false;
    return widgetTokens.every((t) =>
      t === "widget-span" ||
      /^widget-type-[\w-]+$/.test(t) ||
      /^hs_cos_wrapper(_[\w-]+)*$/.test(t)
    );
  }

  /**
   * 在正文容器内删除广告、评论、推荐等
   * 严格匹配：只删除明显是干扰元素的节点，避免误伤正文
   */
  function pruneWithin(root) {
    const rootTextLen = ((root.innerText || "").trim()).length;
    PRUNE_SELECTORS.forEach((sel) => {
      try {
        const nodes = root.querySelectorAll(sel);
        nodes.forEach((node) => {
          // 防御：不要删除 <pre>/<code>（即使 class 含 banner 也保留）；
          // 更不能删 pre/code 内部的任何节点——服务端预高亮的站点
          // （如 clickhouse.com）代码里自带 .hljs-comment 等类名，会被
          // 下面的 [class*='comment'] 等宽泛选择器整批隐藏，注释全部消失
          const tag = node.tagName.toLowerCase();
          if (tag === "pre" || tag === "code") return;
          // 防御：语义 <article>/<main> 几乎总是正文本体，绝不能被 class
          // 子串误剪。典型事故：根选中 article 的祖先（如 Substack 的
          // div.single-post-container[role=main]），而 <article> 自带
          // "newsletter-post" class 命中 [class*='newsletter']（本意剪邮件
          // 订阅框）——现有防护只覆盖根自身与根的祖先，保护不了"根的后代
          // article"，剪掉它等于整篇文章消失。
          if (tag === "article" || tag === "main") return;
          // 防御（footer 长度阈值）：正文根内的 <footer> 几乎都是短文本的
          // 文末站点组件（标签行/编辑链接），整条剪除；个别老主题把大段
          // 正文装进 footer 的，超过 600 字符即视为正文内容放行。
          if (tag === "footer" && ((node.innerText || "").trim().length > 600)) return;
          // 防御（同类的无语义版本）：有些站点（Blogger/blogspot 全系主题）
          // 连语义标签都没有，正文容器直接是带 "widget" class 的 div（如
          // #Blog1.widget.Blog——Blogger 把整站内容区都叫 widget，与广告
          // 小部件无关）。根选中 main 时它是根的后代，会被 [class*='widget']
          // 整条隐藏，净化后白屏。判定"圈住了文章主标题（与 document.title
          // 双向包含吻合，与 readability.findMainHeading 同规则）且占根内
          // 过半可见文字"的待剪节点视为正文本体，放行。评论区/分享栏不含
          // 主标题，照常剪除。
          if (holdsArticleBody(node, rootTextLen)) return;
          // 防御（布局容器假侧栏）：Every Layout 风格的站点（如 data-bene.io
          // 博客）把"标题之后包住全部正文的布局列"命名为 sidebar——.sidebar
          // 是 flex 布局原语（正文 .prose 与作者旁注 aside 并排/换行堆叠），
          // "sidebar" 只是布局模式的名字，与真正的侧栏小部件无关。该列自身
          // 不含主标题（标题是它的前置兄弟节点），holdsArticleBody 的"圈主
          // 标题"防御管不住，整条正文列会被 [class*='sidebar'] 隐藏，净化后
          // 只剩标题与题图、正文整篇消失。判定：命中节点持有正文根过半可见
          // 文字、且前置兄弟（含其内部）存在与 document.title 吻合的标题时，
          // 视为标题后的正文布局列放行。真侧栏只占少量文字，照常剪除。
          if (sel === "[class*='sidebar']" && isSidebarLayoutBody(node, rootTextLen)) return;
          // 防御（页面构建器版本）：Elementor 站点（如 stormatics.tech）的正文
          // 被拆成多个 div.elementor-widget-text-editor / -image 组件，每块
          // 既不含主标题也不占过半文字，上面的防护放不过它们——
          // [class*='widget'] 会逐块隐藏全部段落、代码与配图，外层
          // .entry-content 随即被 hideEmptiedBranches 当空壳收掉，净化后只剩
          // 标题与上下篇导航。widget 字样仅来自 Elementor 框架类名时不作为
          // 剪枝依据；分享/评论等组件的类型名仍会被对应规则剪除。
          if (sel === "[class*='widget']" && isElementorContentWidget(node)) return;
          // 防御（HubSpot 框架版本）：HubSpot CMS 博客（如
          // postgresql.fastware.com）把栅格列/内容模块全部命名为
          // widget-span / widget-type-*，正文列 div.span9.widget-span 是根的
          // 后代、自身不含主标题（标题在顶部 hero 横幅里，已被 [class*='banner']
          // 规则剪掉）——holdsArticleBody 的"圈主标题且占过半文字"防御管不住，
          // 整条正文列会被 [class*='widget'] 隐藏，净化后白屏。widget 字样仅
          // 来自 HubSpot 框架类名时不作为剪枝依据；sidebar 特征类照常剪除。
          if (sel === "[class*='widget']" && isHubspotFrameworkWidget(node)) return;
          if (node.closest("pre")) return;
          // 防御：已识别的"无 pre 代码卡"（detectPrelessCodeBlocks 打标）内部
          // 放行——mac 三点装饰栏、站点复制按钮（含 svg）都是作者代码卡设计
          // 的一部分，剪掉顶栏会让代码贴卡顶、复制功能丢失
          if (node.closest("[data-clean-read-code-card]")) return;
          // 防御：<summary> 内的 svg 是折叠块（FAQ 等）的展开指示箭头，
          // 剪掉后折叠项失去开合提示，净化后表现为"FAQ 只有光秃秃的问题行"
          if (node.closest("summary")) return;
          // 防御：选择器误配到正文根本身或其祖先时，剪枝会连正文一起隐藏
          if (node === root || node.contains(root)) return;
          txnAttr(node, "data-clean-read-hidden", "1");
          txnStyle(node, "display", "none", true);
        });
      } catch (e) {
        // 选择器在某些页面可能无效，忽略
      }
    });

    // 站点专属剪枝
    const host = (location.hostname || "").toLowerCase();
    for (const rule of SITE_PRUNE_RULES) {
      if (!host.includes(rule.host)) continue;
      rule.selectors.forEach((sel) => {
        try {
          root.querySelectorAll(sel).forEach((node) => {
            txnAttr(node, "data-clean-read-hidden", "1");
            txnStyle(node, "display", "none", true);
          });
        } catch (e) { /* 忽略 */ }
      });
    }

    // 图表操作按钮：figure 内的 icon-only button（放大镜/灯箱触发器等）。
    // 其 svg 图标已被通用剪枝清走，只剩一个空壳小按钮悬在图上；它打开的
    // 灯箱 modal 又在净化中随非正文分支隐藏——阅读模式里没有任何作用，
    // 整颗剪除（图表内嵌播放器等带文字的按钮保留）。
    try {
      root.querySelectorAll("figure button").forEach((btn) => {
        if ((btn.innerText || "").trim().length <= 2) {
          txnAttr(btn, "data-clean-read-hidden", "1");
          txnStyle(btn, "display", "none", true);
        }
      });
    } catch (e) { /* 忽略 */ }

    pruneShareBars(root);
  }

  // 分享意图链接：URL 带固定的分享端点特征，是"分享栏"最可靠的指纹。
  // 只匹配 intent/sharer/submitlink 这类分享端点，不碰指向社交主页的普通链接。
  const SHARE_INTENT_SELECTOR = [
    "a[href*='twitter.com/intent']",
    "a[href*='x.com/intent']",
    "a[href*='facebook.com/sharer']",
    "a[href*='sharer.php']",
    "a[href*='linkedin.com/share']",
    "a[href*='news.ycombinator.com/submitlink']"
  ].join(",");

  /**
   * 剪掉正文根内的"分享栏"（Share article + Twitter/HN/LinkedIn/Email 图标串）。
   * 这类组件常无 share/sidebar 等特征 class（如 turso.tech 只有
   * bg-white/5 rounded-full），通用 PRUNE 选择器够不着，净化后残留一条
   * "Share article + sr-only 文字标签"的孤儿组件。策略：由分享意图链接
   * 反查所在容器——容器内聚着 ≥2 个分享链接（或自身文字很短）即整条隐藏；
   * 单个孤立分享链接只藏链接自身，避免误伤含正文的大容器。
   * 外层的空壳定位容器（flex justify-center 等）由 hideEmptiedBranches 收拢。
   */
  function pruneShareBars(root) {
    let nodes;
    try { nodes = root.querySelectorAll(SHARE_INTENT_SELECTOR); } catch (e) { return; }
    nodes.forEach((link) => {
      if (link.hasAttribute("data-clean-read-hidden")) return;
      const box = link.parentElement;
      if (!box || box === root) {
        txnAttr(link, "data-clean-read-hidden", "1");
        txnStyle(link, "display", "none", true);
        return;
      }
      let shareCount = 0;
      try { shareCount = box.querySelectorAll(SHARE_INTENT_SELECTOR).length; } catch (e) { /* 忽略 */ }
      const textLen = (box.innerText || "").trim().length;
      const target = (shareCount >= 2 || textLen <= 80) ? box : link;
      txnAttr(target, "data-clean-read-hidden", "1");
      txnStyle(target, "display", "none", true);
    });
  }

  /**
   * 钳制正文内所有元素的负垂直外边距。
   * 背景：很多站点用负 margin-top 把正文卡片"压"到顶部横幅图上
   * （如 commandprompt.com 的 .post-item{margin-top:-18vh}）。净化后横幅
   * 被隐藏，卡片失去了被压覆的对象，负边距会把标题连同部分正文一起顶出
   * 文档顶端——表现为"净化后文章标题不见了"（scrollY 无法为负，永远看不到）。
   * 正文里的负垂直边距几乎都是这类依赖外围装饰的排版技巧，统一钳到 0。
   * 只动垂直方向：水平负边距（如 Bootstrap .row 的 -12px 沟槽）不影响内容
   * 可达性，钳掉反而会明显改变原站观感。
   */
  function clampNegativeMargins(root) {
    const targets = root.querySelectorAll(
      "div,section,article,aside,p,ul,ol,li,figure,figcaption,blockquote," +
      "pre,table,thead,tbody,tr,td,th,h1,h2,h3,h4,h5,h6,form,img,picture,footer,header"
    );
    for (const el of targets) {
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      if (cs.display === "none") continue;
      const mt = parseFloat(cs.marginTop);
      const mb = parseFloat(cs.marginBottom);
      if (mt < 0) txnStyle(el, "margin-top", "0", true);
      if (mb < 0) txnStyle(el, "margin-bottom", "0", true);
    }
  }

  /**
   * 归位"浮动旁注"（margin notes / sidenotes）。
   * 背景：学术风博客常把旁注用 float + 负水平边距浮到正文列右侧的旁白区
   * （如 boringsql.com 的 .sidenote：float:right + width:200px +
   * margin-right:-240px，只在 ≥1100px 宽屏成立）。净化把正文列放开到
   * 阅读宽度后，旁白区不复存在，这些 200px 窄条仍带着负边距往右溢出，
   * 堆在视口右缘逐词折行——表现为"页面右侧一串竖排乱码字条"。
   * 判定：计算样式 float 为 left/right 且带负水平边距（拉出正文列是
   * 旁注的标志性手法；普通 float 不带负边距，不受影响）。命中即打
   * data-clean-read-inline-note 标记，观感交给 clean.css 的注释卡规则
   * （归位文档流 + 浅底左框小字），与站点自己的窄屏方案同形。
   * 与 clampNegativeMargins 互补：那边只钳垂直负边距，这边处理水平。
   */
  function tuckFloatedMarginalia(root) {
    const targets = root.querySelectorAll(
      "div,aside,p,span,figure,figcaption,blockquote,img"
    );
    for (const el of targets) {
      if (el.closest("pre")) continue;          // 代码块内无旁注，别误伤
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      if (cs.display === "none") continue;
      if (cs.float !== "left" && cs.float !== "right") continue;
      const ml = parseFloat(cs.marginLeft);
      const mr = parseFloat(cs.marginRight);
      if (!(ml < 0 || mr < 0)) continue;
      txnAttr(el, "data-clean-read-inline-note", "1");
      txnStyle(el, "float", "none", true);
      txnStyle(el, "clear", "none", true);
      txnStyle(el, "width", "auto", true);
      txnStyle(el, "max-width", "100%", true);
      if (ml < 0) txnStyle(el, "margin-left", "0", true);
      if (mr < 0) txnStyle(el, "margin-right", "0", true);
    }
  }

  // 空壳容器判定时跳过的表格内部元素：空 td/th 隐藏会破坏表格结构；
  // BR/WBR 是排版占位（无文字无边框是常态），隐藏会让正文段落内的
  // 手工换行全部丢失（文字连成一片）
  const EMPTIED_SKIP_TAGS = new Set([
    "TD", "TH", "TR", "THEAD", "TBODY", "TFOOTER", "CAPTION", "COL", "COLGROUP",
    "BR", "WBR"
  ]);

  // 空壳容器判定时跳过的媒体元素自身：canvas/video 等无文字无边框，
  // 但它们是要靠脚本驱动的有效内容（如 turso.tech 博客的 DOOM 演示画布），
  // 当作空壳隐藏后，站点的播放按钮点开就是一块黑屏。
  const EMPTIED_SKIP_MEDIA = new Set(["IMG", "PICTURE", "VIDEO", "CANVAS", "OBJECT", "EMBED"]);

  /**
   * 隐藏正文内"内容已被清空"的占位容器分支。
   * 背景：侧栏/推荐栏整体隐藏后，它们的外层栅格列（如 Bootstrap 的
   * .col-lg-3）仍占着自身列宽——flex 行里留下一根空列，把正文列挤向
   * 一边，表现为"正文不居中、旁边一大块空白"（commandprompt.com 即此例）。
   * 判定（全部满足才隐藏，宁缺勿滥）：
   *   1. innerText 为空——innerText 不含 display:none 子树的文字，恰好能
   *      识别"孩子全被剪枝"的空壳容器（textContent 做不到）；
   *   2. 没有可见的媒体/交互/代码/表格元素（getClientRects 判可见性）；
   *   3. 没有边框、实底色、背景图——空但带样式的大多是分隔线/占位装饰，
   *      保留给作者排版；
   *   4. ::before/::after 无 content——图标字体（fa fa-clock-o 等）全靠
   *      伪元素出字形，innerText 看不见，不能当空元素误删；
   *   5. 不在 pre 内（代码块里的空白 span 是有效缩进，绝不能动），不在
   *      details 折叠块内（关闭态答案不可见是折叠的常态），不是表格内部
   *      元素或 canvas/video 等媒体元素自身，也不是插件/站点定位用的
   *      fixed/absolute 元素。
   * 倒序遍历（先子后父）：子容器被隐藏后，父容器的 innerText 才能反映
   * "彻底掏空"的最终状态，一层层收拢整条空分支。
   */
  function hideEmptiedBranches(root) {
    const MEDIA_SEL =
      "img,picture,video,canvas,iframe,svg,object,embed,pre,table," +
      "form,button,input,textarea,select";
    const pseudoHasContent = (el) => {
      for (const pseudo of ["::before", "::after"]) {
        let cs;
        try { cs = getComputedStyle(el, pseudo); } catch (e) { return true; }
        const c = cs.content;
        if (c && c !== "none" && c !== "normal" && c !== '""' && c !== "''") return true;
      }
      return false;
    };
    const nodes = root.querySelectorAll("*");
    for (let i = nodes.length - 1; i >= 0; i--) {
      const el = nodes[i];
      if (el === root || EMPTIED_SKIP_TAGS.has(el.tagName)) continue;
      if (el.hasAttribute("data-clean-read-hidden")) continue;
      if (el.closest("pre")) continue;
      // 代码卡内的装饰栏（mac 三点 + 复制按钮）在 svg 被剪后 innerText 为空，
      // 但它是作者代码卡的一部分，不当空壳收走（否则代码贴卡顶）
      if (el.closest("[data-clean-read-code-card]")) continue;
      // 折叠块（<details>/<summary>，如 turso.tech 博客的 FAQ）关闭态的
      // 答案内容不参与渲染，innerText 为空——这是折叠的常态而非"被掏空"，
      // 逐层判定会把整个答案子树打成 display:none，用户展开后永远是一块
      // 空白。折叠块子树整体跳过，开合行为交还给浏览器。
      if (el.closest("details")) continue;
      if (EMPTIED_SKIP_MEDIA.has(el.tagName)) continue;
      if ((el.innerText || "").trim()) continue;
      if (pseudoHasContent(el)) continue;
      let hasVisibleMedia = false;
      for (const m of el.querySelectorAll(MEDIA_SEL)) {
        if (m.getClientRects().length > 0) { hasVisibleMedia = true; break; }
      }
      if (hasVisibleMedia) continue;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      if (cs.display === "none" || cs.position === "fixed" || cs.position === "absolute") continue;
      const hasBorder = ["Top", "Right", "Bottom", "Left"].some(
        (s) => cs["border" + s + "Style"] !== "none" &&
               (parseFloat(cs["border" + s + "Width"]) || 0) > 0);
      // 只有"不透明实底"才算装饰性底色；bg-white/5 这类极低透明度底色
      // 视觉上近乎没有，空壳照样收拢（parseComputedColor 已支持 lab 等格式）
      const bg = parseComputedColor(cs.backgroundColor);
      const hasBg = !!bg && bg[3] >= 0.5;
      if (hasBorder || hasBg ||
          (cs.backgroundImage && cs.backgroundImage !== "none")) continue;
      txnAttr(el, "data-clean-read-hidden", "1");
      txnStyle(el, "display", "none", true);
    }
  }

  /**
   * 隐藏正文内的"悬浮装饰"：站点阅读进度条、悬浮小组件等。
   * 它们 position 为 sticky/fixed，不在文档流里，净化后依然悬浮在阅读
   * 视图上——如 clickhouse.com 的阅读进度条（sticky 钉在视口顶部的深色
   * 细条），在浅色文章顶部是一条突兀的深色悬浮线。hideEmptiedBranches
   * 收不掉它们：无文字但有实底/边框的元素被"装饰保留"例外放行。
   * 判定（全部满足才隐藏，宁缺勿滥）：
   *   1. 不在 pre 内（代码块行号 span 也是 sticky，且由 enhanceCodeBlocks
   *      统一接管配色定位）；
   *   2. 自身无任何文字（进度条/装饰条都是空内容）；
   *   3. 无媒体后代（img/svg 等图标按钮不属于此类）；
   *   4. computed position 为 sticky 或 fixed。
   */
  function hideFloatingDecorations(root) {
    root.querySelectorAll("*").forEach((el) => {
      if (el.closest("pre")) return;
      if (el.closest("[data-clean-read-code-card]")) return; // 代码卡装饰不属于悬浮装饰
      if ((el.textContent || "").trim()) return;
      if (el.querySelector("img,picture,video,canvas,svg,object,embed")) return;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { return; }
      if (cs.display === "none") return;
      if (cs.position !== "sticky" && cs.position !== "fixed") return;
      txnAttr(el, "data-clean-read-hidden", "1");
      txnStyle(el, "display", "none", true);
    });
  }

  /**
   * 放开正文内站点"文本列"的宽度钳制（百分比列宽 / flex-basis）。
   * 背景：clean.css 已把根内块级包装层的 max-width 放开，但站点还有第二种
   * 钳法——栅格列直接钉百分比宽度（Bootstrap 的 .col-lg-8 是
   * flex:0 0 66.67% + width:66.67%，如 commandprompt.com）。行宽于是永远
   * 卡在阅读区的固定比例上，宽度调节只能改变两旁空白，表现为"调节行宽无效"
   * （白色阅读区变了，正文列宽始终按站点比例缩着）。
   * 判定（全部满足才放开，宁缺勿滥）：
   *   1. 是块级包装层（div/section/article/main/nav/header/footer，与
   *      clean.css 的 max-width 放开名单一致），且不在 pre/table 内；
   *   2. 在自己的"行"里独占——父容器没有其他占位（可见、非零尺寸、
   *      非 absolute/fixed）的兄弟。作者有意排的多列布局（对比卡、图文
   *      并排）不满足此条，原样保留；
   *   3. 渲染宽度明显小于父容器内容宽（<92%）——满宽的层无需处理。
   * 放开方式与 forceAncestorLayout 一致：inline !important 压过站点样式
   * 表，行宽交还给正文根的 vw 调节；flex:1 1 auto 让列撑满所在行。
   * 必须在所有隐藏/剪枝步骤之后执行，"独占一行"的可见性才是最终状态。
   */
  function unclampInnerColumns(root) {
    let nodes;
    try {
      nodes = root.querySelectorAll("div,section,article,main,nav,header,footer");
    } catch (e) { return; }
    for (const el of nodes) {
      if (el.closest("pre,table")) continue;
      const parent = el.parentElement;
      if (!parent) continue;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      if (cs.display === "none") continue;

      // 独占判定：父容器里是否还有其他真正占位的兄弟
      let alone = true;
      for (const sib of parent.children) {
        if (sib === el) continue;
        let scs;
        try { scs = getComputedStyle(sib); } catch (e) { continue; }
        if (scs.display === "none") continue;
        if (scs.position === "absolute" || scs.position === "fixed") continue;
        const r = sib.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue; // 空壳/装饰挂件不占行
        alone = false;
        break;
      }
      if (!alone) continue;

      // 钳制判定：渲染宽明显小于父容器内容宽（百分比列/flex-basis/定宽列）
      const pcs = getComputedStyle(parent);
      const pr = parent.getBoundingClientRect();
      const parentContent =
        pr.width - (parseFloat(pcs.paddingLeft) || 0) - (parseFloat(pcs.paddingRight) || 0);
      if (parentContent <= 0) continue;
      if (el.getBoundingClientRect().width >= parentContent * 0.92) continue;

      txnStyle(el, "width", "auto", true);
      txnStyle(el, "flex", "1 1 auto", true);
      txnStyle(el, "max-width", "none", true);
      txnStyle(el, "min-width", "0", true);
    }
  }

  // 空轨道判定阈值：可见 item 的行右/左边缘距离容器内容边缘超过
  // 容器宽度的该比例，认为这一侧的轨道全空（隐藏的侧栏轨道）。
  const GRID_EDGE_SLACK = 0.05;

  /**
   * 拍平"一侧轨道全空"的站点布局栅格。
   * 背景：unclampInnerColumns 管不住 CSS Grid——grid item 的 width:auto
   * 仍被所在轨道钳住。站点常用 12 列栅格布局（如 clickhouse.com 博客的
   * lg:grid lg:grid-cols-12：正文 article 跨 9 列、右侧 aside 跨 3 列），
   * 侧栏被剪枝隐藏后，12 列模板**纹丝不动**（轨道不因 item 隐藏而收缩），
   * 正文被钉死在左侧 9 列里，右侧留出一条空轨道——表现为"净化后文章
   * 偏左/偏右显示"。
   * 判定（全部满足才拍平，宁缺勿滥）：
   *   1. 是块级包装层且 computed display 为 grid/inline-grid，不在
   *      pre/table 内；
   *   2. 有可见占位 item；把垂直区间重叠的 item 聚成"行"，**每一行**的
   *      右边缘都够不着容器内容右缘（或左边缘都够不着左缘，取同一侧），
   *      即该侧轨道在所有行上全空。作者排的内容卡栅格（每行都占满），
   *      或仅个别行缺卡的栅格，都不满足此条，原样保留；
   *   3. 空出的宽度超过容器宽 5%（吸收 gap 之类的正常缝隙）。
   * 拍平方式：容器 display:block（inline !important）。item 上的
   * col-span/order 等 grid 属性随容器失效，块级子元素自然满宽铺开，
   * 行宽交还给正文根。
   * 必须在所有隐藏/剪枝步骤之后执行，轨道占用才是最终状态。
   */
  function flattenLopsidedGrids(root) {
    let nodes;
    try {
      nodes = root.querySelectorAll("div,section,article,main,nav,header,footer");
    } catch (e) { return; }
    for (const el of nodes) {
      if (el.closest("pre,table")) continue;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      if (cs.display !== "grid" && cs.display !== "inline-grid") continue;

      const items = [];
      for (const child of el.children) {
        let scs;
        try { scs = getComputedStyle(child); } catch (e) { continue; }
        if (scs.display === "none") continue;
        if (scs.position === "absolute" || scs.position === "fixed") continue;
        const r = child.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        items.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      }
      if (!items.length) continue;

      // 聚行：垂直区间有重叠的 item 属于同一行
      const rows = [];
      for (const it of [...items].sort((a, b) => a.top - b.top)) {
        const row = rows[rows.length - 1];
        if (row && it.top < row.bottom) {
          row.left = Math.min(row.left, it.left);
          row.right = Math.max(row.right, it.right);
          row.bottom = Math.max(row.bottom, it.bottom);
        } else {
          rows.push({ top: it.top, bottom: it.bottom, left: it.left, right: it.right });
        }
      }

      const pr = el.getBoundingClientRect();
      const slack = pr.width * GRID_EDGE_SLACK;
      const contentRight = pr.right - (parseFloat(cs.paddingRight) || 0);
      const contentLeft = pr.left + (parseFloat(cs.paddingLeft) || 0);
      const rightEmpty = rows.every((row) => row.right < contentRight - slack);
      const leftEmpty = rows.every((row) => row.left > contentLeft + slack);
      if (!rightEmpty && !leftEmpty) continue;

      txnStyle(el, "display", "block", true);
      txnStyle(el, "grid-template-columns", "none", true);
    }
  }

  // 站点脚本注入到 <pre> 内部的"代码块工具"元素：
  // 不清理会残留在净化后的代码块里（悬浮工具条/广告/折叠遮罩），遮挡首行代码。
  // 全部是站点强相关选择器，避免误伤其他站点的正文。
  const PRE_JUNK_SELECTORS = [
    ".opt-box",            // CSDN：语言名 + "登录复制" + 推广位工具条
    ".hide-preCode-box",   // CSDN：长代码折叠后的底部渐变遮罩/展开按钮
    ".look-more-preCode",  // CSDN：折叠代码的"展开"图标
    ".hljs-button",        // CSDN 未登录态的"登录复制"悬浮按钮
    ".code-toolbar",       // highlight.js 常见工具条容器
    ".toolbar"             // pre 内的工具条（仅 pre 范围内匹配，安全）
  ];

  /**
   * 识别"中文文案型代码卡"：mdnice（微信公众号）等编辑器常把流程句、
   * 提示句（如"[任务派发] ➔ [秒级拉起独立 DB 沙箱] ➔ ……"）装进代码卡
   * 当高亮框用。这类卡里不是代码：
   *   - 含 CJK 字符；
   *   - 行数少（≤4 行非空行）；
   *   - 所有非空行都顶格（无前导空格/制表符，真代码几乎必有缩进）。
   * 注意不能用 textContent 直接分行：它不含 <br> 的换行语义（微信
   * mdnice 用 <br> 分行，SQL 代码会整段挤成一行被误判"超长单行"），
   * 先用 TreeWalker 把 BR 归一成 \n。
   * 命中后打 data-clean-read-prose-code 标记，clean.css 据此允许软折行：
   * 窄窗口或调大字号后，长句不再被 white-space:pre + 横向滚动裁掉后半段
   * （真代码仍保持不折行 + 横向滚动，缩进语义不受影响）。
   */
  function isProseCodeCard(el) {
    if (!el) return false;
    let text = "";
    try {
      const walk = document.createTreeWalker(
        el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walk.nextNode())) {
        if (node.nodeType === Node.TEXT_NODE) text += node.nodeValue;
        else if (node.tagName === "BR") text += "\n";
      }
    } catch (e) { return false; }
    if (!text) return false;
    if (!/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(text)) return false;
    const lines = text.replace(/\u00a0/g, " ").split("\n");
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (!lines.length || lines.length > 4) return false;
    return lines.every((l) => !/^[ \t]/.test(l));
  }

  /**
   * 增强代码块：语法高亮 + 复制按钮
   * 关键：不修改代码文本本身，保留原始缩进/换行
   */
  function enhanceCodeBlocks(root) {
    const hljs = window.hljs;
    if (!hljs) return;

    // 处理所有 <pre>（无论是否含 <code>）
    const pres = root.querySelectorAll("pre");
    pres.forEach((pre, idx) => {
      // 防重复处理
      if (pre.getAttribute("data-clean-read-enhanced") === "1") return;
      txnAttr(pre, "data-clean-read-enhanced", "1");

      // 清理站点注入 pre 内部的工具元素（广告/登录复制/折叠遮罩等）。
      // 删除走事务日志——SPA 页退出净化时原节点会被移回原位。
      PRE_JUNK_SELECTORS.forEach((sel) => {
        try { pre.querySelectorAll(sel).forEach((n) => txnRemove(n)); } catch (e) { /* 忽略 */ }
      });

      // pre 被站点"代码卡片"容器包裹（父容器自带底色/边框，如 thebuild.com 的
      // .code-block）时，插件的浅底 pre 嵌在深色卡片里会"有黑有白"，卡片的
      // 负外边距还会溢出正文列。把最近的一层卡片祖先拍平：透明底、无边框、
      // 无内边距，块间距改挂在卡片上（pre 自身外边距清零，避免双重间距）。
      // 只向 root 方向回溯，绝不触碰正文根本身（root 的白底由插件统一控制）。
      try {
        let node = pre.parentElement;
        while (node && node !== root) {
          const pcs = getComputedStyle(node);
          const hasCardBg = pcs.backgroundColor && pcs.backgroundColor !== "rgba(0, 0, 0, 0)";
          const hasCardBorder = pcs.borderTopStyle !== "none" &&
            (parseFloat(pcs.borderTopWidth) || 0) > 0;
          if (hasCardBg || hasCardBorder) {
            txnStyle(node, "background", "transparent", true);
            txnStyle(node, "border", "none", true);
            txnStyle(node, "padding", "0", true);
            txnStyle(node, "margin", "1.2em 0", true);
            txnStyle(node, "overflow", "visible", true);
            txnStyle(pre, "margin", "0", true);
            break;
          }
          node = node.parentElement;
        }
      } catch (e) { /* 忽略 */ }

      // 接管站点行号列的 li 样式（如 CSDN ul.pre-numbering > li）：
      // 原站给每个 li 画 border-right 分隔线并钉死行高/颜色（部分带 !important），
      // 与净化后的行号列冲突——会出现双竖线，且 li 行高与代码行高不一致导致
      // 行号逐行下漂、长代码块末尾行号错位（看起来像缺失）。
      // 用 inline !important 接管，优先级高于任何站点样式表规则。
      pre.querySelectorAll("ul[class*='numbering'] > li").forEach((li) => {
        txnStyle(li, "border", "none", true);
        txnStyle(li, "margin", "0", true);
        txnStyle(li, "padding", "0", true);
        txnStyle(li, "height", "auto", true);
        txnStyle(li, "line-height", "inherit", true);
        txnStyle(li, "color", "inherit", true);
      });

      // 接管"行内行号徽标"（如 ClickHouse 的 span.line-number：深底 + sticky
      // 钉在行首，为原站深色代码卡设计）。插件把 pre 换成浅底后，徽标成为
      // 压在代码首字符上的深色小块。保留它当行号留白，只重置配色与定位：
      // 透明底、插件行号灰、去 sticky/z-index。深底锁定的 pre（作者深色
      // 主题保留）行号灰换 GitHub 深色主题的置灰，避免深底上"黑字隐身"。
      const lineNumberColor =
        pre.getAttribute("data-clean-read-dark") === "1" ? "#8b949e" : "#6e7781";
      pre.querySelectorAll("span[class*='line-number']").forEach((el) => {
        txnStyle(el, "background-color", "transparent", true);
        txnStyle(el, "color", lineNumberColor, true);
        txnStyle(el, "position", "static", true);
        txnStyle(el, "z-index", "auto", true);
      });

      // 解除站点对长代码的折叠限制（如 CSDN 的 set-code-height：max-height +
      // 渐变遮罩）。净化模式要求代码完整可见，统一强制展开。
      // CSDN 用 class 控制折叠，直接移除（先记 class 原值，退出可还原）；
      // 再兜底解除一切有限的 max-height。
      txnAttr(pre, "class");
      pre.classList.remove("set-code-height", "set-code-hide");
      try {
        const cs = getComputedStyle(pre);
        const mh = parseFloat(cs.maxHeight);
        if (cs.maxHeight !== "none" && !isNaN(mh) && mh < window.innerHeight * 4) {
          txnStyle(pre, "max-height", "none", true);
          txnStyle(pre, "overflow-x", "auto", true);
          txnStyle(pre, "overflow-y", "hidden", true);
        }
      } catch (e) { /* 忽略 */ }

      // 高亮目标：优先 pre 内的 code，否则 pre 自身
      let target = pre.querySelector("code");
      if (!target) {
        // 没 code 子节点，把 pre 的原内容包成 code。用"移动原节点"而非
        // textContent 复制重建——子节点对象保持不变，SPA 页退出时事务日志
        // 才能把它们原样移回 pre（复制重建会让框架引用失效）。
        txnChildren(pre);
        target = document.createElement("code");
        while (pre.firstChild) target.appendChild(pre.firstChild);
        pre.appendChild(target);
        txnAdded(target);
      }

      // 代码字号/行高必须严格继承 pre：部分站点（如博客园）用带 ID 的高
      // 特异性 !important 规则给 code 钉死小字号，能压过样式表里的继承
      // 规则（clean.css 的 pre code 已试过会输）。这里用 inline style 做
      // 最终裁决——inline 优先级高于一切外部样式表。字号调节改的是 pre 上
      // 的 CSS 变量，code 走 inherit 依然跟随。
      txnStyle(target, "font-size", "inherit", true);
      txnStyle(target, "line-height", "inherit", true);

      // 中文文案型代码卡（流程句/提示句装进代码卡当高亮框）：打标允许软折行，
      // 窄窗口/大字号下长句不再被横向滚动裁断。同时清理卡头装饰条——
      // 作者的深色代码卡顶部常有 mac 三点装饰 span（无文本、带不透明深底，
      // 如微信 mdnice），插件把卡片接管成浅底后，深色条残留在浅卡顶部很突兀。
      // 只去实底色、保留背景图（三点 svg 本身），装饰仍在但不再冲突；
      // 浅色装饰条与浅底不冲突，保留作者原样。深底锁定的卡（作者主题
      // 保留）不动。
      if (isProseCodeCard(target)) {
        txnAttr(pre, "data-clean-read-prose-code", "1");
        // 折行样式用 inline !important 落地:微信等站点的样式表会以
        // ID 选择器 + !important 压过 clean.css 的同意图规则(pre 仍 pre),
        // inline important 是级联最高优先级,任何外部样式表都盖不住
        txnStyle(pre, "white-space", "pre-wrap", true);
        txnStyle(pre, "overflow-x", "hidden", true);
        if (target !== pre) {
          txnStyle(target, "white-space", "pre-wrap", true);
          txnStyle(target, "overflow-wrap", "anywhere", true);
          txnStyle(target, "overflow-x", "hidden", true);
        }
      }
      if (pre.getAttribute("data-clean-read-dark") !== "1") {
        pre.querySelectorAll(":scope > span").forEach((el) => {
          if ((el.textContent || "").trim()) return;
          let cs;
          try { cs = getComputedStyle(el); } catch (e) { return; }
          if (isOpaqueBg(cs.backgroundColor) && isDarkBg(cs.backgroundColor)) {
            txnStyle(el, "background-color", "transparent", true);
          }
        });
      }

      // 仅当未被高亮时执行。检测四种"无需处理"情况，全部跳过避免重复处理：
      //   a) 已有 hljs class（我们之前处理过）
      //   b) 已有 data-clean-read-highlighted 标记
      //   c) code 内已有子元素节点（说明被服务端高亮器如 Hugo/Chroma 处理过，
      //      内含 <span> 标签 —— 对它再调 highlightElement 会触发 hljs 的
      //      "unescaped HTML" 安全警告并可能破坏原有高亮）
      //   d) 语言声明为纯文本（text/plain/plaintext），高亮无意义
      const alreadyHasChildren = target.childElementCount > 0;
      const alreadyMarked = target.classList.contains("hljs") ||
                            target.dataset.cleanReadHighlighted === "1";
      const langClass = Array.from(target.classList).find((c) =>
        c.startsWith("language-") || c.startsWith("lang-")
      );
      const isPlainText = !!langClass &&
        /language-(txt|text|plain|plaintext|none)/i.test(langClass);
      // 深底锁定的代码块（preserveDarkCodeBlocks 钉住了作者的深色主题）：
      // hljs 的 GitHub 浅色主题配色钉在深底上会被洗白，整块跳过。
      const darkPinned = pre.getAttribute("data-clean-read-dark") === "1";

      if (!alreadyHasChildren && !alreadyMarked && !isPlainText && !darkPinned) {
        try {
          // 高亮前登记可逆事务：子节点序列 + class 原值。撤销时把原始
          // 子节点移回来（节点对象不变，框架引用不失效），hljs 生成的高亮
          // span 随之丢弃。
          txnChildren(target);
          txnAttr(target, "class");
          if (langClass) {
            // 已声明语言，直接 highlightElement（hljs 会按 class 识别）
            hljs.highlightElement(target);
          } else {
            // 自动检测语言
            const result = hljs.highlightAuto(target.textContent);
            target.innerHTML = result.value;
            target.classList.add("hljs");
            // 记录检测出的语言，Markdown 导出的代码围栏会带上它
            if (result.language) {
              txnAttr(target, "data-clean-read-lang", result.language);
            }
          }
          txnAttr(target, "data-clean-read-highlighted", "1");
        } catch (e) {
          // 高亮失败也无所谓，文本已保留
          console.warn("[CleanRead] 代码高亮失败:", e);
        }
      }

      // 注入复制按钮（绝对定位，零侵入）
      injectCopyButton(pre);
    });

    // 处理独立的行内 <code>（不在 pre 内）：不做高亮，保持原样
    // 行内 code 一般已带样式，无需额外处理
  }

  /**
   * 给 pre 注入复制按钮
   */
  function injectCopyButton(pre) {
    // 确保 pre 是 relative，让按钮能定位
    const oldPos = getComputedStyle(pre).position;
    if (oldPos === "static") {
      txnStyle(pre, "position", "relative");
    }

    const btn = document.createElement("button");
    btn.className = "__clean-read-copy-btn__";
    btn.type = "button";
    btn.textContent = L("copy");
    btn.setAttribute("aria-label", L("copyAria"));
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      btn.textContent = L("copying");
      extractCodeText(pre).then((text) => {
        copyText(text).then((ok) => {
          btn.textContent = ok ? L("copied") : L("copyFailed");
          btn.classList.toggle("__clean-read-copy-ok__", ok);
          setTimeout(() => {
            btn.textContent = L("copy");
            btn.classList.remove("__clean-read-copy-ok__");
          }, 1500);
        });
      });
    });

    txnAdded(btn);
    pre.appendChild(btn);
  }

  /**
   * 提取代码文本：
   * - 常规布局：code.textContent，保留原始缩进/换行；
   * - 表格式布局（pre > code > table，行号列+代码列，如 thebuild.com）：
   *   textContent 会把行号和各行搅在一起，改为按行取"内容列"还原。
   *   网络复制是异步的，返回 Promise 统一入口。
   */
  function extractCodeText(pre) {
    const code = pre.querySelector("code") || pre;
    const table = code.querySelector("table");
    if (table) {
      const rows = table.querySelectorAll("tr");
      if (rows.length) {
        const lines = Array.from(rows).map((tr) => {
          const cells = tr.querySelectorAll("td, th");
          if (!cells.length) return tr.textContent;
          // 优先取带内容列语义 class 的单元格，否则取最后一个
          //（行号列惯例排第一，如 thebuild 的 td.line-num）
          const contentCell = Array.from(cells).find((td) =>
            /line-content|line-code|code-line|code-content/i.test(td.className));
          return (contentCell || cells[cells.length - 1]).textContent;
        });
        return Promise.resolve(lines.join("\n"));
      }
    }
    return Promise.resolve(code.textContent);
  }

  /**
   * 复制文本：优先 navigator.clipboard，回退 execCommand
   */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  // 当前显示中的 toast（自管生命周期：定时器只删 toast 自身，不碰悬浮球）
  let __crToastEl = null;

  /**
   * 显示提示气泡（顶部居中，到期自动消失）。
   * toast 与悬浮球相互独立：旧实现给 toast 挂 TOOLBAR_ID 并先调
   * removeToolbar()，在净化模式中会把悬浮球一并删掉；现在 toast 用
   * 独立节点追踪，只替换/移除上一个 toast 自己。
   * @param {string} text - 提示文本
   * @param {number} autoHideMs - 自动隐藏毫秒（缺省 2400ms）
   */
  function showToast(text, autoHideMs) {
    if (autoHideMs === undefined) autoHideMs = 2400;
    if (__crToastEl && __crToastEl.isConnected) __crToastEl.remove();
    const toast = document.createElement("div");
    toast.className = "__clean-read-toast__";
    toast.innerHTML = `<span class="__cr-tb-text__">${text}</span>`;
    document.documentElement.appendChild(toast);
    __crToastEl = toast;
    if (autoHideMs > 0) {
      setTimeout(() => {
        toast.remove();
        if (__crToastEl === toast) __crToastEl = null;
      }, autoHideMs);
    }
  }

  // ===================== 翻译（双语对照） =====================
  // 设计共识：GLOSSARY.md 与 docs/adr/0002、0003、0004。
  //   - 引擎三选一：免费谷歌（默认）/ DeepL / LLM(OpenAI 兼容)，
  //     请求经 background 发出（MV3 内容脚本跨域 fetch 受页面 CORS 限制）
  //   - optional_host_permissions：首次使用引擎时经授权页按需申请对应 origin
  //   - 双语对照：可翻译单元（标题/段落/列表项/引用块）原文后插入译文；
  //     代码块、表格、已剪枝节点不翻
  //   - 会话缓存（内存，页面刷新即失效）；失败段落标红可重试；并发限制防限流

  const TRANS_ATTR = "data-clean-read-tr";
  const TRANS_UNIT_SELECTOR = "h1,h2,h3,h4,h5,h6,p,li,blockquote,dd,dt,figcaption";
  const TRANS_CONCURRENCY = 4;     // 并发请求上限（免费接口防限流）
  const TRANS_BATCH_SIZE = 16;     // DeepL 单请求最多条数
  const TRANS_BATCH_CHARS = 4500;  // DeepL 单请求最大总字符
  const TRANS_LLM_BATCH_SIZE = 8;  // LLM 单请求最多段数（JSON 数组协议合批）
  const TRANS_LLM_BATCH_CHARS = 4500; // LLM 单请求最大总字符
  const TRANS_GOOGLE_BATCH_SIZE = 5;  // 谷歌单请求最多段数（换行拼接合批）
  const TRANS_GOOGLE_BATCH_CHARS = 2500; // 谷歌单请求最大总字符
  const TRANS_RETRY = 2;           // 失败重试次数（带退避）
  // 风控类错误特征：谷歌免费接口按出口 IP 风控（429 限流 / 人机验证页 /
  // 302 重定向 sorry），连续多组命中即熔断暂停，避免对已标记 IP 继续猛打
  const TRANS_RC_ERROR_RE = /429|异常流量|风控|限流|重定向|拒绝访问|sorry/i;
  const TRANS_RC_TRIP_STREAK = 3;   // 连续风控失败组数达到即熔断
  const TRANS_RC_COOLDOWN_MS = 60000; // 熔断冷却：期间滚动不再派发新请求

  const DEFAULT_TRANS_SETTINGS = {
    engine: "google",      // google | deepl | llm
    target: "zh-CN",
    autoTranslate: false,
    deeplKey: "",
    llmBaseUrl: "",
    llmKey: "",
    llmModel: ""
  };

  let transSettings = Object.assign({}, DEFAULT_TRANS_SETTINGS);

  // 目标语言表（设置层规范码；各引擎语言码由 background 映射）
  const TARGET_LANGS = [
    { id: "zh-CN", label: "简体中文" },
    { id: "zh-TW", label: "繁體中文" },
    { id: "en", label: "English" },
    { id: "ja", label: "日本語" },
    { id: "ko", label: "한국어" },
    { id: "fr", label: "Français" },
    { id: "de", label: "Deutsch" },
    { id: "es", label: "Español" },
    { id: "ru", label: "Русский" },
    { id: "pt", label: "Português" }
  ];

  /** 引擎对应的运行时授权 origin（ADR-0003：按需申请，安装零警告） */
  function transEngineOrigins(engine, s) {
    if (engine === "google") return ["https://translate.googleapis.com/*"];
    if (engine === "deepl") {
      return String(s.deeplKey || "").endsWith(":fx")
        ? ["https://api-free.deepl.com/*"]
        : ["https://api.deepl.com/*"];
    }
    if (engine === "llm") {
      try { return [new URL(s.llmBaseUrl).origin + "/*"]; } catch (e) { return []; }
    }
    return [];
  }

  const transState = {
    active: false,     // 双语对照已开启（含翻译进行中）
    running: false,    // 派发循环在跑（有在途/排队任务）
    token: 0,          // 每次取消/重开 +1，旧任务的结果一律作废
    units: [],         // {el, source, result, node, status: pending|loading|done|error, error}
    cache: new Map(),  // engine|target|source → 译文（会话缓存，仅内存）
    queue: [],         // 待请求任务组：只含滚动到视口附近的部分（按需翻译）
    dispatching: false,// 派发循环是否在跑
    done: 0,
    total: 0,
    pendingAfterGrant: false,  // 已打开授权页，等授权完成后自动续翻
    onScroll: null,            // 滚动监听（按需翻译用，恢复原文时摘除）
    scrollTimer: null,
    rcCooldownUntil: 0         // 风控熔断冷却截止时间（0=不在冷却期）
  };

  function normalizeTransText(s) {
    return String(s || "").replace(/\u00a0/g, " ")
      .split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim())
      .filter(Boolean).join("\n");
  }

  function transRootEl() {
    return document.querySelector(`[data-clean-read-root="1"], #${ROOT_ID}`);
  }

  /**
   * 收集可翻译单元：可翻译选择器命中 + 嵌套去重（blockquote>p、li>ul>li
   * 只取最外层，外层译文已覆盖内层文字）+ 排除代码块/表格/已剪枝/译文自身。
   */
  function collectTranslatableUnits(root) {
    const out = [];
    let nodes;
    try { nodes = root.querySelectorAll(TRANS_UNIT_SELECTOR); } catch (e) { return out; }
    for (const el of nodes) {
      if (el.hasAttribute("data-clean-read-hidden")) continue;      // 已剪枝
      if (el.closest("pre")) continue;                              // 代码块
      if (el.closest("table")) continue;                            // 表格（v1 边界）
      if (el.closest(`[${TRANS_ATTR}]`)) continue;                  // 译文容器内部
      // 嵌套去重：祖先也是可翻译单元时跳过（整个祖先作为一个单元翻译）
      let nested = false;
      for (let cur = el.parentElement; cur && cur !== root.parentElement; cur = cur.parentElement) {
        if (cur.nodeType === 1 && cur.matches(TRANS_UNIT_SELECTOR)) { nested = true; break; }
      }
      if (nested) continue;
      const source = normalizeTransText(el.innerText || el.textContent || "");
      if (!source || !/[\p{L}]/u.test(source)) continue;            // 无文字（纯图/空段）
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      if (cs.display === "none") continue;
      out.push(el);
    }
    return out;
  }

  /** 译文插入：li/blockquote 内嵌（保持列表/引用结构），其余插在原文之后。
      li 含嵌套子列表时插在本层文字与子列表之间，而不是整个 li 末尾 */
  function insertTransBox(el, box) {
    if (el.tagName === "LI") {
      const subList = el.querySelector(":scope > ul, :scope > ol");
      if (subList) el.insertBefore(box, subList);
      else el.appendChild(box);
    } else if (el.tagName === "BLOCKQUOTE") {
      el.appendChild(box);
    } else if (el.parentNode) {
      el.parentNode.insertBefore(box, el.nextSibling);
    }
    txnAdded(box);
    return box;
  }

  function makeTransBox() {
    const box = document.createElement("div");
    box.className = "__clean-read-tr__";
    box.setAttribute(TRANS_ATTR, "1");
    return box;
  }

  function insertTranslationNode(unit) {
    const box = makeTransBox();
    const span = document.createElement("span");
    span.className = "__clean-read-tr-text__";
    span.textContent = unit.result || "";
    box.appendChild(span);
    unit.node = insertTransBox(unit.el, box);
  }

  function insertErrorNode(unit) {
    const box = makeTransBox();
    box.classList.add("__clean-read-tr-error__");
    const span = document.createElement("span");
    span.className = "__clean-read-tr-text__";
    span.textContent = L("translateFailUnit");
    // 底层错误透出：悬停可见具体原因，控制台留全量日志，便于诊断
    const detail = String(unit.error || "").slice(0, 200);
    if (detail) {
      span.title = detail;
      console.warn("[CleanRead] 段落翻译失败:", detail);
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "__clean-read-tr-retry__";
    btn.textContent = L("trRetry");
    if (detail) btn.title = detail;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      retryUnit(unit);
    });
    box.appendChild(span);
    box.appendChild(btn);
    unit.node = insertTransBox(unit.el, box);
  }

  /** 发送一次翻译请求到 background（texts 与返回的 translations 一一对应） */
  function sendTranslateRequest(texts) {
    return new Promise((resolve) => {
      try {
        if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) {
          resolve({ ok: false, error: "no-extension-env" });
          return;
        }
        const s = transSettings;
        chrome.runtime.sendMessage({
          type: "CLEAN_READ_TRANSLATE",
          engine: s.engine,
          target: s.target,
          texts,
          apiKey: s.engine === "deepl" ? s.deeplKey : s.llmKey,
          baseUrl: s.llmBaseUrl,
          model: s.llmModel
        }, (resp) => {
          void chrome.runtime.lastError;
          resolve(resp || { ok: false, error: "no-response" });
        });
      } catch (e) {
        resolve({ ok: false, error: String((e && e.message) || e) });
      }
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** 带退避重试的一次翻译（网络/限流为主的重试对象）。
      谷歌免费接口对突发流量敏感：用更低的退避基数放缓重试节奏 */
  async function translateWithRetry(texts, token) {
    let lastErr = "";
    const backoffBase = transSettings.engine === "google" ? 1500 : 600;
    for (let attempt = 0; attempt <= TRANS_RETRY; attempt++) {
      if (token !== transState.token) return { ok: false, error: "cancelled" };
      const resp = await sendTranslateRequest(texts);
      if (resp && resp.ok && Array.isArray(resp.translations)) return resp;
      lastErr = (resp && resp.error) || "unknown";
      await sleep(backoffBase * (attempt + 1));
    }
    return { ok: false, error: lastErr };
  }

  function cacheKey(u) {
    return transSettings.engine + "|" + transSettings.target + "|" + u.source;
  }

  // —— 按需翻译（滚动到哪翻到哪）——
  // 一次性全量翻译有两个问题：百段文章瞬间打几十个请求，极易触发谷歌等
  // 免费接口的风控；用户没读到的部分白白消耗额度。改为滚动增量：翻译开启
  // 时只请求视口附近（下方 2 屏、上方 1 屏内）的单元，window scroll 事件
  // （250ms 节流）把新进入范围的部分增量入队。任务组消费用 shift()——
  // 派发循环退出后滚动再入队的新组不会被旧循环的已消费索引重复处理。

  /** 把 pending 单元按引擎合组入队（DeepL 原生批量、LLM JSON 数组协议合批、
      谷歌换行拼接合批）。免费接口按请求次数风控：LLM 免费档限速严（Gemini
      2.5-flash 约 10 次/分钟）逐段一请求必触发 429；谷歌此前逐段一请求，
      一篇百段文章要打上百个请求。合批把请求数压掉一个数量级。 */
  function pushTransGroups(units) {
    const limits = {
      google: { size: TRANS_GOOGLE_BATCH_SIZE, chars: TRANS_GOOGLE_BATCH_CHARS },
      deepl: { size: TRANS_BATCH_SIZE, chars: TRANS_BATCH_CHARS },
      llm:   { size: TRANS_LLM_BATCH_SIZE, chars: TRANS_LLM_BATCH_CHARS }
    }[transSettings.engine];
    if (!limits) {
      for (const u of units) transState.queue.push([u]);
      return;
    }
    let cur = [];
    let chars = 0;
    for (const u of units) {
      if (cur.length &&
          (cur.length >= limits.size || chars + u.source.length > limits.chars)) {
        transState.queue.push(cur);
        cur = [];
        chars = 0;
      }
      cur.push(u);
      chars += u.source.length;
    }
    if (cur.length) transState.queue.push(cur);
  }

  /** 筛出视口附近的 pending 单元入队，并确保派发循环在跑。
      display:none 的元素（如未展开的 details）rect 为零尺寸，天然跳过，
      用户展开后再滚到附近仍会被拾起。 */
  function enqueueVisibleUnits(token) {
    if (token !== transState.token) return;
    const vh = window.innerHeight;
    const fresh = [];
    for (const u of transState.units) {
      if (u.status !== "pending") continue;
      const r = u.el.getBoundingClientRect();
      if (r.width + r.height <= 0) continue;                 // 隐藏/未展开
      if (r.top > vh * 2 || r.bottom < -vh) continue;        // 距视口过远
      const hit = transState.cache.get(cacheKey(u));
      if (hit !== undefined) {
        u.status = "done";
        u.result = hit;
        insertTranslationNode(u);
        transState.done++;
      } else {
        fresh.push(u);
      }
    }
    if (fresh.length && Date.now() >= transState.rcCooldownUntil) {
      // 入队即标记 queued：worker 处理完才变 done，期间滚动事件可能再次
      // 触发本函数——不标记会把在途单元重复入队（重复插入、恢复时漏删）。
      // 风控熔断冷却期内 fresh 单元保持 pending，不请求、冷却后滚动再拾起
      fresh.forEach((u) => { u.status = "queued"; });
      pushTransGroups(fresh);
    }
    updateTranslateButton();
    dispatchTransQueue(token);
  }

  /** 派发循环：worker 池消费共享队列直到排空；滚动入队的新组会被在跑的
      worker 自然接手，队列空了循环退出、滚动回调再拉起新一轮。 */
  async function dispatchTransQueue(token) {
    if (transState.dispatching || token !== transState.token) return;
    if (Date.now() < transState.rcCooldownUntil) return;   // 风控熔断冷却中
    if (!transState.queue.length) return;
    transState.dispatching = true;
    transState.running = true;
    updateTranslateButton();
    let hadNewError = false;
    let tripped = false;             // 风控熔断已触发
    let rcStreak = 0;                // 连续风控类失败组数（任一组成功即清零）
    // 谷歌免费接口与 LLM 免费档对突发流量都敏感：并发压到 2（DeepL 保持 4）
    const workerLimit = transSettings.engine === "deepl" ? TRANS_CONCURRENCY : 2;
    const worker = async () => {
      while (token === transState.token) {
        const group = transState.queue.shift();
        if (!group) return;
        const resp = await translateWithRetry(group.map((u) => u.source), token);
        if (token !== transState.token) return;
        if (resp.ok && Array.isArray(resp.translations)) {
          rcStreak = 0;
          group.forEach((u, i) => {
            const t = String(resp.translations[i] || "").trim();
            if (t) {
              u.status = "done";
              u.result = t;
              transState.cache.set(cacheKey(u), t);
              insertTranslationNode(u);
            } else {
              u.status = "error";
              u.error = resp.error;
              hadNewError = true;
              insertErrorNode(u);
            }
            transState.done++;
          });
        } else if (!resp.ok && TRANS_RC_ERROR_RE.test(resp.error || "")) {
          // 风控类失败（IP 被限流/人机验证/重定向）：重试与拆分都无济于事——
          // 同一 IP 短时间内怎么打都是同样结果，打得越多标记越深。连续
          // TRANS_RC_TRIP_STREAK 组命中即熔断：队列里剩余单元放回 pending
          //（冷却结束后滚动或重开会自动续翻），本组单元标红可手动重试。
          rcStreak++;
          if (rcStreak >= TRANS_RC_TRIP_STREAK) {
            tripped = true;
            for (const g of transState.queue) {
              g.forEach((u) => { u.status = "pending"; u.error = ""; });
            }
            transState.queue.length = 0;
            transState.rcCooldownUntil = Date.now() + TRANS_RC_COOLDOWN_MS;
            return;
          }
          group.forEach((u) => {
            u.status = "error";
            u.error = resp.error;
            hadNewError = true;
            insertErrorNode(u);
            transState.done++;
          });
        } else if (group.length > 1) {
          // 整组失败（非风控）：拆成单条重试一次（批里个别坏条目不拖垮整组）
          group.forEach((u) => { u.error = resp.error; });
          for (const u of group) {
            if (token !== transState.token) return;
            await retryUnitCore(u, token);
            if (u.status === "error") hadNewError = true;
            transState.done++;
            updateTranslateButton();
          }
          updateTranslateButton();
          continue;
        } else {
          group.forEach((u) => {
            u.status = "error";
            u.error = resp.error;
            hadNewError = true;
            insertErrorNode(u);
            transState.done++;
          });
        }
        updateTranslateButton();
      }
    };
    await Promise.all(Array.from({ length: workerLimit }, worker));
    if (token !== transState.token) return;
    transState.dispatching = false;
    transState.running = false;
    updateTranslateButton();
    if (tripped) {
      // 熔断退出：面板保持展开（用户需要看到引擎/设置入口），只弹熔断提示
      showToast(L("translateRatePaused"), 5000);
      return;
    }
    // 本轮可见部分翻完：收起面板（失败详情已标在正文里）
    collapseFabPanel();
    if (hadNewError) showToast(L("translatePartialFail"), 3200);
  }

  /** 滚动节流入队：按需翻译的驱动源 */
  function attachTransScrollListener(token) {
    transState.onScroll = () => {
      if (token !== transState.token) { detachTransScrollListener(); return; }
      if (transState.scrollTimer) return;
      transState.scrollTimer = setTimeout(() => {
        transState.scrollTimer = null;
        enqueueVisibleUnits(token);
      }, 250);
    };
    window.addEventListener("scroll", transState.onScroll, { passive: true });
  }

  function detachTransScrollListener() {
    if (transState.onScroll) {
      window.removeEventListener("scroll", transState.onScroll);
      transState.onScroll = null;
    }
    if (transState.scrollTimer) {
      clearTimeout(transState.scrollTimer);
      transState.scrollTimer = null;
    }
  }

  /** 单条重试的核心（供重试按钮与整组拆分重试共用） */
  async function retryUnitCore(u, token) {
    u.status = "loading";
    if (u.node) { u.node.remove(); u.node = null; }
    const resp = await translateWithRetry([u.source], token);
    if (token !== transState.token) return;
    const t = resp.ok && Array.isArray(resp.translations)
      ? String(resp.translations[0] || "").trim() : "";
    if (t) {
      u.status = "done";
      u.result = t;
      u.error = "";
      transState.cache.set(cacheKey(u), t);
      insertTranslationNode(u);
    } else {
      u.status = "error";
      u.error = resp.error;
      insertErrorNode(u);
    }
  }

  /** 错误节点上的「重试」按钮入口 */
  async function retryUnit(u) {
    if (u.status !== "error") return;
    await retryUnitCore(u, transState.token);
  }

  /**
   * 运行时权限检查（ADR-0003）：chrome.permissions 不暴露给内容脚本——
   * contains/request 都只能由扩展上下文调用。内容脚本改问后台是否已授权；
   * 未授权时请后台打开授权页 grant.html（用户在扩展页面里点击授权，
   * 授权后后台会回发 CLEAN_READ_PERMISSION_GRANTED 通知本页自动续翻）。
   * 返回：true=已授权；false=已打开授权页，等待用户操作；
   *       null=非扩展环境（harness 无响应桩），放行不拦。
   */
  function ensureOriginsGranted(origins) {
    return new Promise((resolve) => {
      try {
        if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) {
          resolve(null);
          return;
        }
        chrome.runtime.sendMessage({ type: "CLEAN_READ_CHECK_PERMISSIONS", origins }, (resp) => {
          void chrome.runtime.lastError;
          if (!resp || !resp.ok) { resolve(null); return; }  // 无后台应答（测试桩）不拦
          if (resp.granted) { resolve(true); return; }
          chrome.runtime.sendMessage({ type: "CLEAN_READ_OPEN_GRANT", origins }, () => {
            void chrome.runtime.lastError;
            resolve(false);
          });
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  /** 翻译正文主流程（按需翻译）：权限 → 收集全部单元 → 只调度视口附近的
      部分，滚动增量补翻。不再有"全文翻完"的时刻——按钮在派发循环跑动时
      显示进度，排空后显示"恢复原文"。 */
  async function runTranslation(opts) {
    opts = opts || {};
    if (transState.active || transState.running) return;
    const s = transSettings;
    if (s.engine === "deepl" && !String(s.deeplKey || "").trim()) {
      showToast(L("toastNoEngineConfig"), 3000);
      if (!opts.auto) openSettingsOverlay();
      return;
    }
    if (s.engine === "llm" &&
        (!String(s.llmBaseUrl || "").trim() || !String(s.llmModel || "").trim())) {
      showToast(L("toastNoEngineConfig"), 3000);
      if (!opts.auto) openSettingsOverlay();
      return;
    }
    const origins = transEngineOrigins(s.engine, s);
    if (!origins.length) {
      showToast(L("toastNoEngineConfig"), 3000);
      if (!opts.auto) openSettingsOverlay();
      return;
    }
    const grantState = await ensureOriginsGranted(origins);
    if (grantState === false) {
      // 授权页已打开：标记挂起，授权完成后由 CLEAN_READ_PERMISSION_GRANTED 续翻
      transState.pendingAfterGrant = true;
      showToast(L("toastGrantPrompt"), 4200);
      return;
    }
    const root = transRootEl();
    if (!root) return;
    const els = collectTranslatableUnits(root);
    if (!els.length) {
      showToast(L("toastNothingToTranslate"), 2400);
      return;
    }

    transState.active = true;
    transState.rcCooldownUntil = 0; // 用户主动重开：不再受上一轮风控冷却限制
    const token = ++transState.token;
    transState.units = els.map((el) => ({
      el,
      source: normalizeTransText(el.innerText || el.textContent || ""),
      result: "",
      node: null,
      status: "pending"
    }));
    transState.total = transState.units.length;
    transState.done = 0;
    updateTranslateButton();

    // 只翻当前视口附近的部分；滚动到哪，翻到哪
    attachTransScrollListener(token);
    enqueueVisibleUnits(token);
  }

  /** 恢复原文：摘掉全部译文节点，状态复位（缓存保留，重开秒回） */
  function removeTranslations() {
    transState.token++;
    transState.active = false;
    transState.running = false;
    transState.pendingAfterGrant = false;
    transState.rcCooldownUntil = 0;
    detachTransScrollListener();
    transState.queue = [];
    transState.dispatching = false;
    for (const u of transState.units) {
      if (u.node) { u.node.remove(); u.node = null; }
    }
    transState.units = [];
    transState.done = 0;
    transState.total = 0;
    updateTranslateButton();
  }

  function toggleTranslation() {
    if (transState.active) removeTranslations();
    else runTranslation();
  }

  function updateTranslateButton() {
    const btn = document.querySelector(`#${TOOLBAR_ID} [data-action="translate"]`);
    if (!btn) return;
    btn.classList.toggle("__cr-tb-translate-busy__", transState.running);
    btn.classList.toggle("__cr-tb-translate-active__", transState.active && !transState.running);
    if (transState.running) {
      btn.textContent = `${L("translating")} ${transState.done}/${transState.total}…`;
    } else if (transState.active) {
      btn.textContent = L("restoreOriginal");
    } else {
      btn.textContent = L("translateBtn");
    }
  }

  /** 收起悬浮球面板：只移除展开类不够——刚点过的按钮还持有焦点，
      CSS 的 :focus-within 会继续把面板钉在展开态（表现为"要再点一下才收起"）。
      同时清焦点，悬停中的鼠标移开后面板即自然收起。 */
  function collapseFabPanel() {
    const fab = document.getElementById(TOOLBAR_ID);
    if (!fab) return;
    fab.classList.remove("__cr-fab-open__");
    const active = document.activeElement;
    if (active && fab.contains(active) && typeof active.blur === "function") active.blur();
  }

  /** 自动翻译：正文以目标语言为主时跳过（目标为中文时按 CJK 占比判定） */
  function maybeAutoTranslate() {
    const s = transSettings;
    if (!s.autoTranslate || transState.active) return;
    const root = transRootEl();
    if (!root) return;
    if (String(s.target).startsWith("zh") && articleMostlyCjk(root)) {
      showToast(L("toastAutoSkip"), 2600);
      return;
    }
    runTranslation({ auto: true });
  }

  function articleMostlyCjk(root) {
    const text = root.innerText || "";
    const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, "");
    if (letters.length < 200) return false;   // 文本太短不判定，宁翻勿跳
    const cjk = (letters.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || []).length;
    return cjk / letters.length > 0.3;
  }

  // ===================== 翻译设置浮层 =====================
  // 工具栏齿轮按钮弹出页内 overlay：引擎/目标语言/自动翻译 + DeepL Key
  // + LLM(Base URL/Key/模型名)。字号/宽度仍留在悬浮球面板内。

  function engineOptionsHtml(selected) {
    const opts = [
      ["google", L("engineGoogle")],
      ["deepl", L("engineDeepl")],
      ["llm", L("engineLlm")]
    ];
    return opts.map(([v, label]) =>
      `<option value="${v}"${v === selected ? " selected" : ""}>${label}</option>`
    ).join("");
  }

  function targetOptionsHtml(selected) {
    return TARGET_LANGS.map((t) =>
      `<option value="${t.id}"${t.id === selected ? " selected" : ""}>${t.label}</option>`
    ).join("");
  }

  function openSettingsOverlay() {
    closeSettingsOverlay();
    const overlay = document.createElement("div");
    overlay.className = "__clean-read-settings__";
    overlay.setAttribute("data-clean-read-settings", "1");
    const s = transSettings;
    overlay.innerHTML = `
      <div class="__clean-read-settings-card__">
        <div class="__clean-read-settings-title__">${L("settingsTitle")}</div>
        <label class="__clean-read-settings-field__">
          <span>${L("labelEngine")}</span>
          <select data-set="engine">${engineOptionsHtml(s.engine)}</select>
        </label>
        <label class="__clean-read-settings-field__">
          <span>${L("labelTarget")}</span>
          <select data-set="target">${targetOptionsHtml(s.target)}</select>
        </label>
        <label class="__clean-read-settings-field__ __clean-read-settings-check__">
          <input type="checkbox" data-set="autoTranslate"${s.autoTranslate ? " checked" : ""}>
          <span>${L("labelAutoTranslate")} · ${L("autoTranslateHint")}</span>
        </label>
        <div data-group="deepl"${s.engine === "deepl" ? "" : " hidden"}>
          <label class="__clean-read-settings-field__">
            <span>${L("labelDeeplKey")}</span>
            <input type="password" data-set="deeplKey" value="" placeholder="xxxxxxxx:fx">
          </label>
          <div class="__clean-read-settings-tip__">
            <a href="https://www.deepl.com/pro-api" target="_blank" rel="noopener noreferrer">${L("deeplHint")}</a>
          </div>
        </div>
        <div data-group="llm"${s.engine === "llm" ? "" : " hidden"}>
          <label class="__clean-read-settings-field__">
            <span>${L("labelLlmBaseUrl")}</span>
            <input type="text" data-set="llmBaseUrl" value="" placeholder="https://api.openai.com/v1">
          </label>
          <label class="__clean-read-settings-field__">
            <span>${L("labelLlmKey")}</span>
            <input type="password" data-set="llmKey" value="">
          </label>
          <label class="__clean-read-settings-field__">
            <span>${L("labelLlmModel")}</span>
            <input type="text" data-set="llmModel" value="" placeholder="gpt-4o-mini">
          </label>
          <div class="__clean-read-settings-tip__">
            <a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer">${L("llmHintGemini")}</a>
          </div>
          <div class="__clean-read-settings-tip__">
            <a href="https://siliconflow.cn" target="_blank" rel="noopener noreferrer">${L("llmHintSilicon")}</a>
          </div>
        </div>
        <div class="__clean-read-settings-actions__">
          <button type="button" class="__clean-read-settings-save__" data-action="settings-save">${L("settingsSave")}</button>
          <button type="button" class="__clean-read-settings-cancel__" data-action="settings-cancel">${L("settingsCancel")}</button>
        </div>
      </div>`;
    document.documentElement.appendChild(overlay);

    // 引擎切换：显隐对应的 Key/配置字段组
    const engineSel = overlay.querySelector('[data-set="engine"]');
    const syncGroups = () => {
      const v = engineSel.value;
      const deepl = overlay.querySelector('[data-group="deepl"]');
      const llm = overlay.querySelector('[data-group="llm"]');
      if (deepl) deepl.hidden = v !== "deepl";
      if (llm) llm.hidden = v !== "llm";
    };
    engineSel.addEventListener("change", syncGroups);

    // 保存：收集控件值写入设置（Key 字段留空 = 保留原值，避免回显泄露）
    overlay.addEventListener("click", (ev) => {
      const action = ev.target && ev.target.closest && ev.target.closest("[data-action]");
      if (!action) {
        // 点击遮罩空白处关闭
        if (ev.target === overlay) closeSettingsOverlay();
        return;
      }
      if (action.getAttribute("data-action") === "settings-save") {
        const val = (name) => {
          const el = overlay.querySelector(`[data-set="${name}"]`);
          return el ? (el.type === "checkbox" ? el.checked : String(el.value).trim()) : undefined;
        };
        const patch = {
          engine: val("engine"),
          target: val("target") || DEFAULT_TRANS_SETTINGS.target,
          autoTranslate: !!val("autoTranslate")
        };
        const deeplKey = overlay.querySelector('[data-set="deeplKey"]');
        if (transGroupVisible(overlay, "deepl") && String(deeplKey.value).trim()) {
          patch.deeplKey = String(deeplKey.value).trim();
        }
        const llmBase = overlay.querySelector('[data-set="llmBaseUrl"]');
        const llmKey = overlay.querySelector('[data-set="llmKey"]');
        const llmModel = overlay.querySelector('[data-set="llmModel"]');
        if (transGroupVisible(overlay, "llm")) {
          if (String(llmBase.value).trim()) patch.llmBaseUrl = String(llmBase.value).trim();
          if (String(llmKey.value).trim()) patch.llmKey = String(llmKey.value).trim();
          if (String(llmModel.value).trim()) patch.llmModel = String(llmModel.value).trim();
        }
        saveTransSettings(patch);
        closeSettingsOverlay();
        showToast(L("toastSettingsSaved"), 2200);
      } else if (action.getAttribute("data-action") === "settings-cancel") {
        closeSettingsOverlay();
      }
    });
  }

  /** 配置字段组当前是否可见（保存时只收集可见组的输入，避免误覆盖） */
  function transGroupVisible(overlay, name) {
    const group = overlay.querySelector(`[data-group="${name}"]`);
    return !!group && !group.hidden;
  }

  function closeSettingsOverlay() {
    document.querySelectorAll("[data-clean-read-settings]").forEach((n) => n.remove());
  }

  function settingsOverlayOpen() {
    return !!document.querySelector("[data-clean-read-settings]");
  }

  // ===================== Markdown 导出（净化视图 → .md 文件） =====================
  // 入口：悬浮球面板的「导出 Markdown」按钮。导出的是净化后的正文根
  // （[data-clean-read-root]）——剪枝已完成的阅读视图，导航/广告/评论/
  // 侧栏天然不在导出里；代码块复用复制按钮同一套文本提取（extractCodeText，
  // 兼容表格式行号布局），语言标记取 hljs class / 站点 data-lang。
  // 纯手写 DOM→Markdown 走访器（项目零运行时依赖）：
  //   mdFlow  —— 容器层：把子节点流拆成"块序列"（内联碎片攒成段落，
  //               块级元素交给 mdBlock）
  //   mdBlock —— 块级分派：标题/段落/代码围栏/列表/引用/表格/图片…
  //   mdInline—— 行内标记：粗斜删/行内码/链接/图片/换行
  // 导出的节点过滤与净化视图一致：已剪枝（data-clean-read-hidden）、
  // 站点脚本隐藏（display:none）、纯装饰（aria-hidden/读屏专用类）、
  // 插件自身 UI（复制按钮）一律跳过。

  /** 导出走访时跳过的元素（插件 UI / 已剪枝 / 无文本价值的元素） */
  function mdSkipEl(el) {
    if (el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEMPLATE" ||
        tag === "BUTTON" || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" ||
        tag === "CANVAS" || tag === "SVG" || tag === "IFRAME" || tag === "OBJECT" ||
        tag === "EMBED" || tag === "FORM") return true;
    if (el.hasAttribute("data-clean-read-hidden") || el.hasAttribute("hidden")) return true;
    // 翻译译文节点（双语对照）：导出语义是「这篇文章的 Markdown」，始终只导出原文
    if (el.hasAttribute(TRANS_ATTR) || el.closest(`[${TRANS_ATTR}]`)) return true;
    if (el.getAttribute("aria-hidden") === "true") return true;
    const cls = el.getAttribute("class") || "";
    if (/(^|\s)(__clean-read-copy-btn__|sr-only|visually-hidden)(\s|$)/.test(cls)) return true;
    let cs;
    try { cs = getComputedStyle(el); } catch (e) { return false; }
    return cs.display === "none" || cs.visibility === "hidden";
  }

  /** 行内文本卫生：NBSP 转普通空格、空白折叠（不动代码块——那边单独处理） */
  const mdCollapse = (s) => String(s || "").replace(/\u00A0/g, " ").replace(/[ \t\r\n]+/g, " ");

  /** 绝对化 URL（相对链接/图片在导出后仍可用） */
  function mdAbsUrl(url) {
    try { return new URL(url, location.href).href; } catch (e) { return url || ""; }
  }

  function mdImage(el) {
    const alt = (el.getAttribute("alt") || "").replace(/[[\]]/g, " ").trim();
    return `![${alt}](${mdAbsUrl(el.getAttribute("src") || "")})`;
  }

  /** 行内 code：内容含反引号时加长围栏 */
  function mdCodeSpan(text) {
    const t = text.replace(/\u00A0/g, " ").trim();
    if (!t) return "";
    if (t.includes("`")) {
      const ticks = "`".repeat(Math.max(...(t.match(/`+/g) || ["``"]).map(s => s.length)) + 1);
      return ticks + t + ticks;
    }
    return "`" + t + "`";
  }

  function mdInline(node) {
    if (node.nodeType === 3) return mdCollapse(node.nodeValue);
    if (node.nodeType !== 1) return "";
    if (mdSkipEl(node)) return "";
    const tag = node.tagName;
    const inner = () => {
      let out = "";
      for (const c of node.childNodes) out += mdInline(c);
      return out;
    };
    if (tag === "BR") return "  \n";
    if (tag === "IMG") return mdImage(node);
    if (tag === "STRONG" || tag === "B") {
      const s = inner(); return s.trim() ? "**" + s + "**" : "";
    }
    if (tag === "EM" || tag === "I" || tag === "CITE") {
      const s = inner(); return s.trim() ? "*" + s + "*" : "";
    }
    if (tag === "DEL" || tag === "S" || tag === "STRIKE") {
      const s = inner(); return s.trim() ? "~~" + s + "~~" : "";
    }
    if (tag === "CODE" || tag === "KBD" || tag === "SAMP") {
      // 块级 code（无 pre 代码卡）不该出现在行内上下文，退化为纯文本避免丢内容
      if (node.hasAttribute("data-clean-read-block-code")) return node.textContent || "";
      return mdCodeSpan(node.textContent || "");
    }
    if (tag === "A") {
      const href = node.getAttribute("href") || "";
      const inl = inner().trim();
      if (!href || href.startsWith("javascript:")) return inl;
      const img = node.querySelector("img");
      // 链接只包着图片：输出图片本身（Markdown 不支持图片链接嵌套）
      if (img && !inl.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim()) {
        return inl || mdImage(img);
      }
      if (!inl) return "<" + mdAbsUrl(href) + ">";
      return "[" + inl.replace(/\s+/g, " ") + "](" + mdAbsUrl(href) + ")";
    }
    return inner();
  }

  /** 块级元素分派表 */
  const MD_BLOCK_TAGS = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "PRE", "BLOCKQUOTE",
    "TABLE", "HR", "FIGURE", "FIGCAPTION", "DIV", "SECTION", "ARTICLE", "ASIDE",
    "DETAILS", "DL", "ADDRESS", "FOOTER", "HEADER", "MAIN", "NAV"
  ]);
  const mdIsBlockEl = (el) =>
    MD_BLOCK_TAGS.has(el.tagName) ||
    (el.tagName === "CODE" && el.hasAttribute("data-clean-read-block-code"));

  /**
   * 容器走访：子节点流 → 块序列。连续的内联碎片（文本/span/a/img…）
   * 攒成一段，遇到块级子元素就落盘交给 mdBlock——正文容器里最常见的
   * "div 直接套裸文本 + 混排块级子元素"结构由此正确分段。
   * depth 为列表嵌套深度（嵌套列表要随层级缩进，见 mdList）。
   */
  async function mdFlow(el, out, depth, skipNode) {
    depth = depth || 0;
    let buf = "";
    const flush = () => {
      const t = buf.split("  \n").map(s => s.replace(/\s+/g, " ").trim()).join("  \n").trim();
      if (t) out.push(t);
      buf = "";
    };
    for (const node of el.childNodes) {
      if (skipNode && node === skipNode) continue;
      if (node.nodeType === 3) { buf += mdCollapse(node.nodeValue); continue; }
      if (node.nodeType !== 1 || mdSkipEl(node)) continue;
      if (mdIsBlockEl(node)) {
        flush();
        await mdBlock(node, out, depth);
      } else {
        buf += mdInline(node);
      }
    }
    flush();
  }

  /** 代码块语言探测：hljs class → 站点 data-lang → 插件记录的自动检测语言 */
  function mdDetectLang(el) {
    const code = el.tagName === "CODE" ? el : el.querySelector("code");
    const target = code || el;
    const m = Array.from(target.classList || []).find((c) => /^(language|lang)-/i.test(c));
    if (m) return m.replace(/^(language|lang)-/i, "").toLowerCase();
    const dl = target.getAttribute("data-lang") || target.getAttribute("data-clean-read-lang") ||
      el.getAttribute("data-lang");
    return dl ? dl.toLowerCase() : "";
  }

  /** 代码围栏（内容自身含 ``` 时自动加长） */
  function mdFence(text, lang) {
    const t = String(text || "").replace(/\u00A0/g, " ").replace(/\n+$/, "");
    const runs = t.match(/`{3,}/g) || [];
    const fence = "`".repeat(Math.max(3, ...runs.map((s) => s.length + 1), 3));
    return fence + (lang || "") + "\n" + t + "\n" + fence;
  }

  async function mdCodeBlock(pre) {
    let text = "";
    try { text = await extractCodeText(pre); } catch (e) { text = pre.textContent || ""; }
    return mdFence(text, mdDetectLang(pre));
  }

  async function mdBlock(el, out, depth) {
    depth = depth || 0;
    const tag = el.tagName;
    if (tag === "H1" || tag === "H2" || tag === "H3" || tag === "H4" || tag === "H5" || tag === "H6") {
      // 伪标题（Word 粘贴流，normalizeFakeHeadings 打标）按正文段落导出
      if (el.hasAttribute("data-clean-read-plain-heading")) {
        let s = "";
        for (const c of el.childNodes) s += mdInline(c);
        const t = s.split("  \n").map((x) => x.replace(/\s+/g, " ").trim()).join("  \n").trim();
        if (t) out.push(t);
        return;
      }
      const t = mdCollapse(el.innerText || el.textContent).trim();
      if (t) out.push("#".repeat(+tag[1]) + " " + t);
      return;
    }
    if (tag === "P") {
      let s = "";
      for (const c of el.childNodes) s += mdInline(c);
      const t = s.split("  \n").map((x) => x.replace(/\s+/g, " ").trim()).join("  \n").trim();
      if (t) out.push(t);
      return;
    }
    if (tag === "PRE") { out.push(await mdCodeBlock(el)); return; }
    if (tag === "CODE") {
      // 无 pre 的块级代码卡（tigerdata 等）
      if (el.hasAttribute("data-clean-read-block-code")) {
        out.push(mdFence(el.textContent || "", mdDetectLang(el)));
      }
      return;
    }
    if (tag === "HR") { out.push("---"); return; }
    if (tag === "IMG") { out.push(mdImage(el)); return; }
    if (tag === "FIGCAPTION") {
      let s = "";
      for (const c of el.childNodes) s += mdInline(c);
      const t = s.replace(/\s+/g, " ").trim();
      if (t) out.push("*" + t + "*");
      return;
    }
    if (tag === "BLOCKQUOTE" || el.hasAttribute("data-clean-read-inline-note")) {
      // 站点引用块 + 插件归位的浮动旁注（sidenote）都导出为引用块
      const inner = [];
      await mdFlow(el, inner, depth);
      if (inner.length) {
        out.push(inner.map((b) => b.split("\n").map((l) => "> " + l).join("\n")).join("\n>\n"));
      }
      return;
    }
    if (tag === "UL" || tag === "OL") {
      const md = await mdList(el, depth);
      if (md) out.push(md);
      return;
    }
    if (tag === "TABLE") {
      const md = mdTable(el);
      if (md) out.push(md);
      return;
    }
    if (tag === "DETAILS") {
      const sum = el.querySelector("summary");
      if (sum) {
        const t = mdCollapse(sum.innerText || sum.textContent).trim();
        if (t) out.push("**" + t + "**");
      }
      // summary 已单独导出，走访其余子节点时跳过它，避免重复
      const inner = [];
      await mdFlow(el, inner, depth, sum || null);
      for (const b of inner) out.push(b);
      return;
    }
    // 通用容器（div/section/figure/…）：递归走访
    await mdFlow(el, out, depth);
  }

  /** 列表（含嵌套）：ol 自动编号，嵌套列表缩进 4 空格 */
  async function mdList(el, depth) {
    const ordered = el.tagName === "OL";
    const lines = [];
    const pad = " ".repeat(depth * 4);
    let n = 0;
    for (const li of el.children) {
      if (mdSkipEl(li)) continue;
      if (li.tagName !== "LI") {
        if (li.tagName === "UL" || li.tagName === "OL") {
          const sub = await mdList(li, depth + 1);
          if (sub) lines.push(...sub.split("\n"));
        }
        continue;
      }
      n++;
      const blocks = [];
      await mdFlow(li, blocks, depth + 1);
      const marker = ordered ? n + ". " : "- ";
      if (!blocks.length) { lines.push(pad + marker.trim()); continue; }
      lines.push(pad + marker + blocks[0].split("\n").join(" "));
      for (let i = 1; i < blocks.length; i++) {
        const b = blocks[i];
        if (/^(\s*)([-*]|\d+\.)\s/.test(b)) { lines.push(...b.split("\n")); continue; }
        const ind = pad + " ".repeat(marker.length);
        lines.push(...b.split("\n").map((l) => (l ? ind + l : "")));
      }
    }
    return lines.join("\n");
  }

  /** GFM 管道表：首行做表头，单元格内 | 转义 */
  function mdTable(el) {
    const rows = Array.from(el.querySelectorAll("tr")).filter((tr) => !mdSkipEl(tr));
    if (!rows.length) return "";
    const cellsOf = (tr) => Array.from(tr.children).filter((c) => c.tagName === "TD" || c.tagName === "TH");
    const lineOf = (tr) => cellsOf(tr).map((c) => {
      let s = "";
      for (const ch of c.childNodes) s += mdInline(ch);
      return s.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim() || " ";
    }).join(" | ");
    const head = lineOf(rows[0]);
    const out = ["| " + head + " |"];
    out.push("| " + cellsOf(rows[0]).map(() => "---").join(" | ") + " |");
    for (let i = 1; i < rows.length; i++) out.push("| " + lineOf(rows[i]) + " |");
    return out.join("\n");
  }

  /** 净化视图 → Markdown 文本（导出与测试共用） */
  async function buildMarkdown() {
    const root = document.querySelector(`[data-clean-read-root="1"], #${ROOT_ID}`);
    if (!root) return null;
    const blocks = [];
    await mdFlow(root, blocks);
    return blocks.filter((b) => b && b.trim())
      .join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }

  /** 文件名：正文主标题优先，站点 title 兜底，去除文件系统非法字符 */
  function exportFilename() {
    const root = document.querySelector(`[data-clean-read-root="1"], #${ROOT_ID}`);
    const h1 = root && root.querySelector("h1");
    const base = ((h1 && (h1.innerText || "").trim()) || document.title || "article")
      .replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    return (base || "article") + ".md";
  }

  async function exportMarkdown() {
    try {
      const md = await buildMarkdown();
      if (!md || !md.trim()) { showToast(L("toastNoExport"), 2600); return; }
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFilename();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(L("toastExported"), 2200);
    } catch (e) {
      console.warn("[CleanRead] 导出失败:", e);
      showToast(L("toastExportFail"), 3200);
    }
  }
  // 测试钩子：harness 里直接取转换结果校验内容
  window.__crBuildMarkdown = buildMarkdown;

  /**
   * 显示右下角悬浮球：悬停（或点击、键盘聚焦）展开字号/宽度调节面板
   */
  function showFab() {
    removeToolbar();
    const fab = document.createElement("div");
    fab.id = TOOLBAR_ID;
    fab.className = "__clean-read-fab__";
    const currentFont = getSavedFontSize();
    const currentWidth = getSavedWidth();
    fab.innerHTML = `
      <div class="__cr-fab-panel__">
        <div class="__cr-fab-card__">
          <div class="__cr-fab-row__">
            <span class="__cr-fab-label__">${L("labelFont")}</span>
            <span class="__cr-tb-font-group__">
              <button type="button" class="__cr-tb-btn__" data-action="font-dec" title="${L("fontDecTitle")}" aria-label="${L("fontDecTitle")}">A−</button>
              <span class="__cr-tb-font-size__">${currentFont}px</span>
              <button type="button" class="__cr-tb-btn__" data-action="font-inc" title="${L("fontIncTitle")}" aria-label="${L("fontIncTitle")}">A+</button>
            </span>
          </div>
          <div class="__cr-fab-row__">
            <span class="__cr-fab-label__">${L("labelWidth")}</span>
            <span class="__cr-tb-font-group__">
              <button type="button" class="__cr-tb-btn__" data-action="width-dec" title="${L("widthDecTitle")}" aria-label="${L("widthDecTitle")}"><svg class="__cr-tb-icon__" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8h4M4.5 5.5 7 8l-2.5 2.5"/><path d="M13.5 8h-4M11.5 5.5 9 8l2.5 2.5"/></svg></button>
              <span class="__cr-tb-width-size__">${currentWidth}%</span>
              <button type="button" class="__cr-tb-btn__" data-action="width-inc" title="${L("widthIncTitle")}" aria-label="${L("widthIncTitle")}"><svg class="__cr-tb-icon__" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 8h-4M4 5.5 1.5 8 4 10.5"/><path d="M9.5 8h4M12 5.5 14.5 8 12 10.5"/></svg></button>
            </span>
          </div>
          <button type="button" class="__cr-tb-translate__" data-action="translate" title="${L("translateTitle")}">${L("translateBtn")}</button>
          <button type="button" class="__cr-tb-export__" data-action="export-md" title="${L("exportTitle")}">${L("exportBtn")}</button>
          <button type="button" class="__cr-tb-settings__" data-action="settings" title="${L("settingsTitle")}">${L("settingsBtn")}</button>
          <button type="button" class="__cr-tb-exit__" data-action="exit" title="${L("exitTitle")}">${L("exitBtn")}</button>
        </div>
      </div>
      <button type="button" class="__cr-fab-btn__" aria-label="${L("fabAria")}" aria-expanded="false" title="${L("fabAria")}"><svg class="__cr-fab-icon__" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg></button>`;
    document.documentElement.appendChild(fab);

    // 退出按钮
    const exitBtn = fab.querySelector('[data-action="exit"]');
    if (exitBtn) exitBtn.addEventListener("click", deactivate);
    // 翻译开关（双语对照 ⇄ 恢复原文）：
    //   开始翻译 → 面板留着展开显示进度，翻译完成后自动收起（collapseFabPanel）；
    //   恢复原文 → 立即收起
    const trBtn = fab.querySelector('[data-action="translate"]');
    if (trBtn) trBtn.addEventListener("click", () => {
      if (transState.active) collapseFabPanel();
      else fab.classList.remove("__cr-fab-open__");
      toggleTranslation();
    });
    // 导出 Markdown（净化视图 → .md 下载），导出后收起面板
    const mdBtn = fab.querySelector('[data-action="export-md"]');
    if (mdBtn) mdBtn.addEventListener("click", () => {
      collapseFabPanel();
      exportMarkdown();
    });
    // 翻译设置浮层
    const setBtn = fab.querySelector('[data-action="settings"]');
    if (setBtn) setBtn.addEventListener("click", () => {
      collapseFabPanel();
      openSettingsOverlay();
    });
    // 字号调节
    const decBtn = fab.querySelector('[data-action="font-dec"]');
    const incBtn = fab.querySelector('[data-action="font-inc"]');
    if (decBtn) decBtn.addEventListener("click", () => adjustFontSize(-1));
    if (incBtn) incBtn.addEventListener("click", () => adjustFontSize(1));
    // 宽度调节（inc = 缩窄旁白/正文变宽，dec = 加宽旁白/正文变窄）
    const wDecBtn = fab.querySelector('[data-action="width-dec"]');
    const wIncBtn = fab.querySelector('[data-action="width-inc"]');
    if (wDecBtn) wDecBtn.addEventListener("click", () => adjustWidth(-1));
    if (wIncBtn) wIncBtn.addEventListener("click", () => adjustWidth(1));

    // 点击悬浮球切换面板（触屏无 hover）；点击面板外自动收起
    const fabBtn = fab.querySelector(".__cr-fab-btn__");
    fabBtn.addEventListener("click", () => {
      const open = fab.classList.toggle("__cr-fab-open__");
      fabBtn.setAttribute("aria-expanded", String(open));
    });
    const onDocClick = (ev) => {
      if (!fab.isConnected) {
        document.removeEventListener("click", onDocClick);
        return;
      }
      if (!fab.contains(ev.target)) fab.classList.remove("__cr-fab-open__");
    };
    document.addEventListener("click", onDocClick);
  }

  function removeToolbar() {
    // 悬浮球本身（id 删除；历史版本 toast 也用此 id，一并兜底）
    document.querySelectorAll(`[id="${TOOLBAR_ID}"]`).forEach((n) => n.remove());
    // 残留的 toast（现在是独立节点，退出净化时统一清掉）
    document.querySelectorAll(".__clean-read-toast__").forEach((n) => n.remove());
    // 翻译设置浮层（页内 overlay，同样随退出清理）
    closeSettingsOverlay();
    __crToastEl = null;
  }

  /**
   * 兜底手动清理（无快照时）
   */
  function cleanupManual() {
    // 还原所有被隐藏的节点
    document.querySelectorAll("[data-clean-read-hidden]").forEach((n) => {
      n.removeAttribute("data-clean-read-hidden");
      n.style.removeProperty("display");
      if (!n.style.cssText) n.removeAttribute("style");
    });
    // 移除祖先/正文根标记（兜底，正常情况快照替换已清掉）
    ["data-clean-read-ancestor", "data-clean-read-root",
     "data-clean-read-enhanced"].forEach((attr) => {
      document.querySelectorAll(`[${attr}]`).forEach((n) => n.removeAttribute(attr));
    });
    // 清理 hljs 高亮标记（如果加上去的）
    document.querySelectorAll("[data-clean-read-highlighted]").forEach((n) => {
      n.removeAttribute("data-clean-read-highlighted");
      n.classList.remove("hljs");
    });
    // 移除复制按钮
    document.querySelectorAll(".__clean-read-copy-btn__").forEach((n) => n.remove());
    removeToolbar();
    removeInjectedCss();
  }

  /**
   * 接收来自 background 的 toggle 消息
   * 用 hasOwnProperty 防止覆盖同名函数；
   * chrome 不存在时（非扩展环境，如本地测试 harness）跳过注册，不抛错
   */
  if (!window.__cleanReadMsgListenerAdded &&
      typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg && msg.type === "CLEAN_READ_TOGGLE") {
        // 先装载偏好与翻译设置（chrome.storage 异步读取，首次含 localStorage
        // 迁移），activate 的同步布局流程才能拿到正确的字号/宽度
        loadPrefs().then(() => {
          toggle();
          sendResponse({ ok: true, active: !!window[ACTIVE_FLAG] });
        });
      } else if (msg && msg.type === "CLEAN_READ_PERMISSION_GRANTED") {
        // 授权页完成授权：续翻刚才被权限拦下的那次翻译（自动/手动通用）
        if (transState.pendingAfterGrant && !transState.active && !transState.running) {
          transState.pendingAfterGrant = false;
          runTranslation();
        }
        sendResponse({ ok: true });
      }
      return true;
    });
    window.__cleanReadMsgListenerAdded = true;
  }

  /**
   * 快捷键（仅在净化模式激活时响应）：
   *   Esc           →  关闭翻译设置浮层（浮层打开时）；否则退出净化阅读
   *   Alt+T         →  翻译开关（双语对照 ⇄ 恢复原文）
   *   Alt+- / Alt+=  →  字号缩小/放大
   *   Alt+[ / Alt+]  →  加宽旁白/缩窄旁白（正文变窄/变宽）
   */
  if (!window.__cleanReadKeyListenerAdded) {
    document.addEventListener("keydown", (ev) => {
      if (!window[ACTIVE_FLAG]) return; // 非净化模式不响应
      // Esc：设置浮层打开时只关浮层；否则退出净化模式。
      // 焦点在输入框/下拉框/可编辑元素内时不拦截，交给元素默认行为
      //（如关闭 select 下拉、取消输入），移出焦点后再按才生效。
      if (ev.key === "Escape") {
        const t = ev.target;
        const inEditable = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" || t.isContentEditable === true);
        if (settingsOverlayOpen()) {
          ev.preventDefault();
          closeSettingsOverlay();
          return;
        }
        if (!inEditable) {
          ev.preventDefault();
          deactivate();
        }
        return;
      }
      if (!ev.altKey) return;
      // 翻译开关：Alt + T
      if (ev.key === "t" || ev.key === "T") {
        ev.preventDefault();
        toggleTranslation();
        return;
      }
      // 字号：Alt + "=" / "+" 放大
      if (ev.key === "=" || ev.key === "+") {
        ev.preventDefault();
        adjustFontSize(1);
      }
      // 字号：Alt + "-" 缩小
      else if (ev.key === "-" || ev.key === "_") {
        ev.preventDefault();
        adjustFontSize(-1);
      }
      // 宽度：Alt + "]" 缩窄旁白（正文变宽）
      else if (ev.key === "]") {
        ev.preventDefault();
        adjustWidth(1);
      }
      // 宽度：Alt + "[" 加宽旁白（正文变窄）
      else if (ev.key === "[") {
        ev.preventDefault();
        adjustWidth(-1);
      }
    });
    window.__cleanReadKeyListenerAdded = true;
  }
})();
