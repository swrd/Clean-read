# Chrome Web Store 发布文案（复制即用）

> 每个板块对应开发者后台的一个填写位置。简短描述注意字符上限 132；
> 详细说明不支持 Markdown，已用纯文本排版，直接粘贴即可。

---

## 0. 谷歌商店多语言配置步骤（中文 + 英文）

> 扩展本体自 v1.0.21 起中英双语（`_locales/{zh_CN,en}/messages.json`，跟随浏览器界面语言自动切换），商店页英文按下述步骤配置，两边独立、互不影响。

1. 打开 [开发者控制台](https://chrome.google.com/webstore/devconsole) → 选择本项目 → 左侧 **Store listing（商店一览）**。
2. 页面上方有语言下拉（默认显示现有语言，如"简体中文"），点 **Add a language / 添加语言** → 选择 **English (United States)**（或 English）。
3. 为英文语言页填写：商店名称、简短描述（≤132 字符）、详细描述（文案见下方第 7 节，直接粘贴）。**截图、分类、图形资产是全语言共享的**，不用重传。
4. 上传含 `_locales` 的新版本 zip（v1.0.21+，`pack.ps1` 已自动打包并校验语言包齐全）→ 提交审核。
5. 生效规则：英文界面浏览器用户看到英文 listing + 英文扩展名（Clean Read）；其他语言用户回落到**默认语言**的 listing（当前为简体中文）。扩展内的悬浮球/提示文案则始终按用户浏览器界面语言自动切换，与商店页无关。

---

## 1. 商店名称

```
净化阅读 Clean Read
```

> 若提示重名，备选：净化阅读 · 代码友好 / Clean Read 净化阅读

---

## 2. 简短描述（≤132 字符）

```
为技术文章一键开启专注阅读，自动清空页面干扰，代码排版原样保留，支持双语翻译，可导出 Markdown，随时完整还原原网页。
```

（62 字符。注意：简短描述写一句自然的话即可，不要罗列功能关键词——罗列过多关键词会触发"关键词堆砌"拒审）

---

## 3. 详细说明（粘贴到"详细说明"文本框）

```
📖 净化阅读——为写代码、读代码的人打造的专注阅读模式

打开一篇技术文章，点一下图标：侧边栏、广告、推荐、评论区全部消失，只剩干净的正文和排版完好的代码块。再点一下，原页面完整还原。

【为什么选它】
· 代码块原样保留：缩进、换行一丝不乱，自动语法高亮覆盖 JavaScript、Python、Go 等常用语言，未识别的语言会自动检测；悬停即可一键复制
· 一键导出 Markdown：把净化后的正文（导航、广告、评论区已去除）导出为 .md 文件——标题、表格、列表、引用与带语言标识的代码围栏齐全，链接图片自动转绝对地址；全程本地生成，无任何网络请求
· 双语翻译：正文一键译成目标语言，译文插在原文下方，滚动到哪翻到哪（按需翻译，请求数降到最低）——谷歌翻译免费引擎零配置开箱，也可选 DeepL 或 OpenAI 兼容的 LLM（Google AI Studio 免费档约 10 次/分钟、250 次/天，自动合批省额度）；代码块与表格保持原样，失败段落可单独重试；仅在净化后的阅读视图内生效，与其他翻译插件互不冲突
· 不重写页面：只隐藏非正文节点、不改写 HTML，原作者的排版意图被完整保留——这是本插件与其他"阅读模式"最大的区别
· 阅读位置记忆：读到一半点净化，从刚才的位置继续；退出时也回到原位置，不会跳回顶部
· 字号与正文宽度随时可调：右下角悬浮球，悬停即展开，也支持快捷键微调
· 零残留还原：净化前对整页做快照，退出时整体还原，无需刷新
· 最小权限：仅在用户主动触发时作用于当前标签页，不读历史；翻译接口域名采用运行时按需授权，安装时不新增任何权限警告

【怎么用】
1. 打开一篇技术文章（主流技术社区和博客均支持）
2. 点击工具栏图标，或按 Ctrl+Shift+R（Mac: Command+Shift+R）
3. 退出：再按一次快捷键，或按 Esc，或点击悬浮球面板中的退出按钮
4. 导出：展开右下角悬浮球面板，点击「导出 Markdown」即下载 .md 文件
5. 翻译：展开悬浮球面板，点击「翻译」或按 Alt+T——译文插在原文下方，再点一次恢复原文；「翻译设置」里可选引擎与目标语言，开启自动翻译后进入阅读视图即自动翻译

【快捷键】
· Ctrl+Shift+R / Command+Shift+R —— 开启 / 退出净化模式
· Esc —— 退出净化模式（翻译设置浮层打开时先关闭浮层）
· Alt + T —— 翻译开关（双语对照 ⇄ 恢复原文）
· Alt + - / = —— 缩小 / 放大字号
· Alt + [ / ] —— 加宽 / 缩窄旁白（正文变窄 / 变宽）

【站点适配】
掘金、CSDN、博客园、知乎专栏、微信公众号文章、Medium、Stack Overflow、MDN 等常见站点已深度适配；其他站点会自动回退到通用正文识别算法（按文字密度、代码块数量、段落数打分），同样可用。

【常见问题】
Q: 会让页面排版乱掉吗？
A: 不会。插件不动 HTML 结构，只隐藏非正文节点并用 CSS 覆盖布局，退出后整页快照还原，和没来过一样。

Q: 快捷键不生效？
A: 可能与其他扩展冲突，访问 chrome://extensions/shortcuts 修改。

Q: 导出的 Markdown 会被上传吗？
A: 不会。导出完全在你的浏览器本地完成：从当前净化视图生成文本并直接下载为 .md 文件，没有任何网络请求。

Q: 会上传我的数据吗？
A: 平时不会：净化阅读与导出 Markdown 全程本地完成，不做任何网络请求；阅读偏好与翻译设置（含 API Key）只保存在本机，不进入浏览器账号同步。唯一的数据出站是翻译功能——仅当你主动点击翻译时，正文文本才会发送给你自己选择的翻译服务商（谷歌/DeepL 或你配置的 LLM 端点）用于翻译。

Q: 翻译为什么要授权一次？
A: 首次使用某个翻译引擎时，会自动打开一个"翻译接口授权"页面，列出当前引擎要访问的域名（例如谷歌引擎对应 translate.googleapis.com）——点击「授权并继续翻译」后该页自动关闭、回到文章继续翻译，只授权当前使用的接口域名；安装扩展时不会出现任何新权限警告。拒绝授权则翻译功能不发起任何请求，可随时在 Chrome 扩展管理页撤销。

Q: 和沉浸式翻译等其他翻译插件冲突吗？
A: 不冲突。本插件的翻译只在净化后的阅读视图内生效，仅对正文段落插入译文，不处理原网页，可以与其他翻译插件共存。
```

---

## 4. 隐私规范页（Privacy）填写内容

**单一用途描述：**

```
为技术文章/博客页面提供专注阅读模式：用户主动触发后，隐藏当前页面中的非正文内容（导航、广告、评论等），保留正文与代码块的原始排版，可随时一键还原；并提供面向该阅读视图的可选双语翻译。
```

**权限理由（逐条）：**

`activeTab`：
```
仅当用户点击工具栏图标或按下快捷键时，临时访问当前标签页，用于在用户正在看的这一个页面上开启/关闭阅读模式。扩展不在任何页面常驻，也不访问其他标签页。
```

`scripting`：
```
在用户主动开启阅读模式时，向当前标签页注入正文识别脚本、本地打包的语法高亮库与样式文件，实现页面净化与退出还原。不向后台页面、未激活页面注入任何内容。
```

`storage`：
```
在本机（chrome.storage.local）保存用户的阅读偏好（字号、正文宽度）与翻译设置（引擎、目标语言、API Key）。仅存本机，不进入浏览器账号云同步，不上传任何数据。
```

`optional_host_permissions（https://*/*）`：
```
仅作为翻译功能的运行时授权入口：用户首次使用某个翻译引擎时，扩展会打开一个授权页面，列出该引擎要访问的接口域名（如 translate.googleapis.com、api.deepl.com，或用户自行配置的 LLM 服务端点），由用户点击授权。安装和更新时不会出现任何新的权限警告；用户拒绝授权时，翻译功能不发起任何网络请求，授权可随时在扩展管理页撤销。
```

**远程代码：** 勾选"否"（所有第三方库 highlight.js、Readability 均已本地打包在扩展内；翻译通过浏览器原生 fetch 调用用户所选服务的 HTTP 接口，不加载任何远程脚本）

**数据使用披露：** 净化阅读与导出 Markdown 全程本地完成，无统计 SDK。唯一的数据出站是翻译功能：仅在用户主动触发翻译时，将正文文本发送至用户所选的翻译服务商（谷歌/DeepL 或用户配置的 LLM 端点）用于翻译。商店隐私表单请如实勾选：**"网站内容"会在用户主动使用翻译功能时传输至用户选定的第三方服务商处理**；偏好与 API Key 仅存本机 chrome.storage.local，不收集个人身份信息、不用于其他用途。

**隐私政策 URL：** 无需强制提供（如实填写上述披露即可；如审核要求补充，可后续提供说明页）。

---

## 5. 截图清单（7 张，1280×800，已生成在 store-assets/）

| 文件 | 内容 |
|------|------|
| `screenshot-1-before.png` | 净化前：典型技术博客原文（导航+广告+侧栏杂乱） |
| `screenshot-2-after.png` | 净化后：只剩正文与高亮代码块（前后对比是最强卖点） |
| `screenshot-3-translate.png` | 双语翻译：英文技术文章 + 中文译文对照，代码块保持原样（新功能主卖点） |
| `screenshot-4-code.png` | 代码块特写：语法高亮 + 右上角"复制"按钮 |
| `screenshot-5-panel.png` | 悬浮球面板：翻译 / 字号 / 宽度 / 导出 / 设置 / 退出 |
| `screenshot-6-settings.png` | 翻译设置浮层：引擎与目标语言选择 |
| `screenshot-7-export.png` | 导出的 .md 文件在编辑器中的预览 |

> 生成方式：截图由 `store-assets/demo_page.html`（中文文章）与 `demo_page_translate.html`（英文文章 + 模拟中文译文）加载真实的扩展脚本与样式渲染后截图；宣传图由 `tests/gen_promo.py`（Playwright + headless Chrome，渲染 `store-assets/promo.html` 参数化页面）生成——**请用该脚本重生成宣传图**（先起 `python -m http.server 8141`），浏览器扩展截屏工具有合成重影问题，勿用。旧版截图备份在 `store-assets/_old/`。
>
> **中英文两套截图**：中文商店页用 `store-assets/` 下的 7 张（扩展 UI 文案为中文）；英文商店页（第 7 节）用 `store-assets/en/` 下的 7 张（扩展 UI 文案为英文；双语截图两套均为英文文章 + 中文译文）。旧英文截图备份在 `store-assets/en/_old/`。

---

## 6. 提交前 Checklist

- [ ] zip 已打包：`clean_read_v1.0.35.zip`（manifest.json 在压缩包根目录，pack.ps1 已校验引用文件与语言包齐全）
- [ ] 开发者账号已注册（一次性 $5）
- [ ] 截图已准备（至少 1 张 1280×800；建议补一张双语翻译效果图）
- [ ] 分类：生产力工具；语言：中文（简体）+ English (United States)；可见性：公开
- [ ] 隐私规范四个板块（单一用途 / 权限理由 / 远程代码 / 数据披露）按上文填写——**注意数据披露需包含翻译功能向用户所选服务商传输正文文本的说明**
- [ ] 上传前在真机验证一次翻译功能：首次点「翻译」出现授权页、谷歌免费引擎真实返回译文
- [ ] 提交审核（最小权限扩展通常 1–7 天出结果；含 optional_host_permissions 时审核方可能要求补充权限用途说明，直接引用第 4 节文案）

---

## 7. 英文版商店文案（English listing，粘贴到 English 语言页）

**Store name（≤45 字符）：**

```
Clean Read: Focus Reading Mode
```

> 备选：Clean Read for Tech Articles / Clean Read – Reader Mode

**Short description（129 字符，≤132 限制内）：**

```
Focus reading for tech articles: strips clutter, keeps code intact, adds bilingual translation, Markdown export, instant restore.
```

**Detailed description（纯文本，直接粘贴；与线上中文版逐段对应，【】标题按英文惯例改为普通标题行）：**

```
📖 Clean Read — a focused reading mode for people who write and read code

Open a tech article, click the icon: sidebars, ads, recommendations and comment sections all disappear, leaving only the clean article and properly formatted code blocks. Click again and the original page is fully restored.

Why Clean Read
· Code blocks preserved as-is: indentation and line breaks stay exactly as written. Automatic syntax highlighting covers JavaScript, Python, Go and other common languages; unrecognized languages are auto-detected. Hover a block to copy it in one click
· One-click Markdown export: save the cleaned article (navigation, ads and comments removed) as a .md file — headings, tables, lists, quotes and fenced code blocks with language tags included; links and images are converted to absolute URLs. Everything is generated locally, with zero network requests
· Built-in bilingual translation: translate the article into your target language with the translation shown under each paragraph, lazily as you scroll (on-demand translation keeps request counts minimal) — the free Google engine works out of the box; DeepL or any OpenAI-compatible LLM can be configured (Google AI Studio free tier: about 10 requests/min and 250/day, batched automatically to stay within limits). Code blocks and tables stay untouched, failed segments can be retried individually. Active only inside the reading view, so it coexists with other translation extensions
· No page rewriting: only non-article nodes are hidden; the HTML is never rewritten, so the original author's layout intent is fully preserved — the biggest difference between this extension and other "reader modes"
· Reading position memory: switch to reading mode mid-article and continue exactly where you were; exiting returns to the same spot instead of jumping to the top
· Adjustable font size and column width: floating ball in the bottom-right corner, expands on hover, also fine-tunable with keyboard shortcuts
· Zero-residue restore: the whole page is snapshotted before cleaning and restored on exit — no reload needed
· Minimal permissions: only acts on the current tab when you explicitly trigger it. No history access. Translation service domains are granted at runtime on first use — no new permission warnings at install time

How to use
1. Open a tech article (major dev communities and blogs are supported)
2. Click the toolbar icon, or press Ctrl+Shift+R (Mac: Command+Shift+R)
3. Exit: press the shortcut again, press Esc, or click the Exit button in the floating panel
4. Export: open the floating panel and click "Export Markdown" to download a .md file
5. Translate: open the floating panel and click "Translate" or press Alt+T — translations appear under each paragraph; click again to show the original. Pick an engine and target language in "Translation settings", or enable auto-translate to translate on entering reading view

Keyboard shortcuts
· Ctrl+Shift+R / Command+Shift+R — enter / exit reading mode
· Esc — exit reading mode (closes the translation settings overlay first if it is open)
· Alt + T — toggle translation (bilingual ⇄ show original)
· Alt + - / = — smaller / larger font
· Alt + [ / ] — widen / narrow the margins (text column gets narrower / wider)

Site support
Common sites like Juejin and CSDN are deeply adapted; other sites automatically fall back to a generic article-detection algorithm (scoring by text density, code block count and paragraph count) and work just as well.

FAQ
Q: Will it break the page layout?
A: No. The extension never touches the HTML structure — it only hides non-article nodes and overrides layout with CSS. On exit, the full-page snapshot is restored, as if nothing ever happened.

Q: The shortcut doesn't work?
A: It may conflict with another extension. Change it at chrome://extensions/shortcuts.

Q: Is the exported Markdown uploaded anywhere?
A: No. Export happens entirely in your browser: the text is generated from the current reading view and downloaded directly as a .md file, with no network requests at all.

Q: Does it collect my data?
A: Not in normal use: reading mode and Markdown export run entirely locally with no network requests, and your preferences and translation settings (including API keys) are stored on your machine only — never synced to a browser account. The only outbound data is the translation feature: only when you actively trigger a translation, the article text is sent to the translation provider you chose (Google, DeepL or your own configured LLM endpoint).

Q: Why does translation ask for permission once?
A: The first time you use a translation engine, a "Translation API permission" page opens, listing the domains that engine accesses (e.g. translate.googleapis.com for the Google engine). Click "Grant and continue" — the page closes and returns you to the article. Nothing is added at install time, only the domains you actually use are requested, and you can revoke them anytime from chrome://extensions. If you deny it, the extension simply makes no translation requests.

Q: Does it conflict with Immersive Translate or other translation extensions?
A: No. Translation only works inside the cleaned reading view and only inserts translations for article paragraphs — the original page is left alone, so other translation extensions keep working as usual.
```

> 英文隐私规范（Privacy）各栏与中文版第 4 节语义一致：净化阅读与导出为全本地处理；翻译功能需如实披露"用户主动触发时向用户所选翻译服务商传输正文文本"。权限理由（storage / optional_host_permissions）可按第 4 节对应条目直译填写。
