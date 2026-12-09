# 净化阅读 (Clean Read)

<div align="center">
  <a href="https://chromewebstore.google.com/detail/%E5%87%80%E5%8C%96%E9%98%85%E8%AF%BB-clean-read/nniclgmhjbbnkoneololigbplbnjaaoe"><img src="store-assets/promo-marquee-1400x560.png" alt="净化阅读 Clean Read" width="700"/></a>
  <p>
    <a href="https://chromewebstore.google.com/detail/%E5%87%80%E5%8C%96%E9%98%85%E8%AF%BB-clean-read/nniclgmhjbbnkoneololigbplbnjaaoe"><img src="https://img.shields.io/chrome-web-store/v/nniclgmhjbbnkoneololigbplbnjaaoe?label=%E5%87%80%E5%8C%96%E9%98%85%E8%AF%BB&logo=googlechrome&logoColor=white" alt="Chrome Web Store 版本"/></a>
    <a href="https://chromewebstore.google.com/detail/%E5%87%80%E5%8C%96%E9%98%85%E8%AF%BB-clean-read/nniclgmhjbbnkoneololigbplbnjaaoe"><img src="https://img.shields.io/chrome-web-store/users/nniclgmhjbbnkoneololigbplbnjaaoe" alt="Chrome Web Store 用户数"/></a>
    <a href="https://chromewebstore.google.com/detail/%E5%87%80%E5%8C%96%E9%98%85%E8%AF%BB-clean-read/nniclgmhjbbnkoneololigbplbnjaaoe"><img src="https://img.shields.io/chrome-web-store/rating/nniclgmhjbbnkoneololigbplbnjaaoe" alt="Chrome Web Store 评分"/></a>
  </p>
</div>

一个为**技术博客/文档**打造的 Chrome 净化阅读插件。

专门解决现有净化插件的两个核心痛点：
- ❌ **代码内容丢失** —— 直接用 `textContent` 提取，代码缩进、换行、语法信息全没了
- ❌ **格式错乱** —— 暴力重写 HTML，类名丢失、布局崩坏

本插件采用 **"DOM 克隆备份 + 白名单裁剪 + CSS 隔离覆盖 + 代码原样保留"** 策略，保证：
- ✅ 代码块完整保留原始缩进、换行、语言标识
- ✅ 自动语法高亮（GitHub 主题，支持 20+ 语言）
- ✅ 每个代码块一键复制（悬停显示按钮）
- ✅ 一键还原，零残留（深克隆快照机制）
- ✅ **双语翻译**（v1.0.29+）：谷歌免费引擎零配置开箱，DeepL / LLM 可选，见下方「双语翻译」

---

## 安装方式

### 方式一：Chrome 应用商店（推荐）

直接访问商店页面，点击 **"添加至 Chrome"** 即可：

**[Chrome 应用商店 · 净化阅读 Clean Read](https://chromewebstore.google.com/detail/%E5%87%80%E5%8C%96%E9%98%85%E8%AF%BB-clean-read/nniclgmhjbbnkoneololigbplbnjaaoe)**

商店安装的版本自动更新；同样适用于 Edge、Arc、Brave 等所有 Chromium 内核浏览器（直接访问上述链接安装）。

### 方式二：开发者模式加载源码

1. 打开 Chrome，访问 `chrome://extensions/`
2. 右上角打开 **"开发者模式"** 开关
3. 点击 **"加载已解压的扩展程序"**
4. 选择本项目根目录 `clean_read/`
5. 工具栏出现 📖 图标即安装成功

> 开发者模式适合参与开发/调试；日常使用建议走商店安装。

---

## 使用方法

### 触发净化（三种方式均可，效果相同）
- **点击工具栏图标** 📖
- **快捷键 `Ctrl+Shift+R`**（Mac: `Command+Shift+R`）
- 在已净化页面再次执行上述操作 → **退出净化、还原原页面**
- 净化模式下按 **`Esc`** → **直接退出净化**（最快捷）

### 净化效果
- 自动识别正文容器，去除：顶部导航、侧边栏、广告位、评论区、相关推荐、分享按钮、面包屑、悬浮按钮
- 保留下：标题、正文段落、代码块（含缩进高亮）、图片、表格、列表、引用块
- 右下角出现蓝色悬浮球 📖：悬停（或点击）展开面板，可调字号、正文宽度（旁白）与退出
- 进入/退出净化均**保留当前阅读位置**：净化前读到哪，净化后从哪继续，不会跳回顶部

| 净化前：导航 / 侧栏 / 广告层层干扰 | 净化后：只剩标题与正文 |
|:---:|:---:|
| ![净化前](store-assets/screenshot-1-before.png) | ![净化后](store-assets/screenshot-2-after.png) |

悬浮球面板：调字号、调宽度、翻译、导出 Markdown、退出阅读，都在这里：

<p align="center"><img src="store-assets/screenshot-5-panel.png" width="49%" alt="悬浮球面板"/></p>

### 代码块交互
- 鼠标悬停到任意代码块 → 右上角浮现「复制」按钮
- 点击 → 复制完整代码（保留原始缩进、换行），按钮变为「已复制 ✓」
- 1.5 秒后自动恢复

<p align="center"><img src="store-assets/screenshot-4-code.png" width="49%" alt="代码块高亮与复制按钮"/></p>

### 导出 Markdown
- 净化模式下展开右下角悬浮球面板 → 点「⬇ 导出 Markdown」
- 导出的是**净化后的阅读视图**：导航/广告/评论/侧栏等已剪枝的内容天然不在导出里
- 标题 → `#`，粗斜删/行内码/链接/图片 → 行内 Markdown（URL 自动绝对化）
- 代码块 → 围栏代码（带语言标识，与复制按钮同一套文本提取，兼容表格式行号布局）
- 列表/嵌套列表、表格（GFM 管道表）、引用块、水平线、图片与图注、折叠问答（summary 加粗 + 正文）均支持
- 插件归位的浮动旁注（sidenote）导出为引用块
- 文件名取正文主标题（自动去除文件系统非法字符）
- **始终只导出原文**：翻译开启与否不影响导出内容

<p align="center"><img src="store-assets/screenshot-7-export.png" width="70%" alt="导出的 Markdown 文件"/></p>

---

## 双语翻译（v1.0.29+）

净化阅读模式下，把正文翻译成目标语言，**译文插在原文下方**（双语对照，沉浸式翻译的经典模式），且只在阅读视图内生效——与沉浸式翻译等其他翻译插件互不干扰。

<p align="center"><img src="store-assets/screenshot-3-translate.png" width="49%" alt="双语对照翻译"/></p>

### 触发方式
- 悬浮球面板 → **「译 翻译」** 按钮；翻译中显示进度（`翻译中 12/58…`），完成后按钮变「↩ 恢复原文」，再点一次即摘除全部译文
- 快捷键 **`Alt+T`**（阅读视图内）
- **自动翻译**（可选，默认关）：设置里打开后，进入阅读视图自动翻译；正文已是目标语言（按中文字符占比检测）自动跳过

### 翻译引擎（设置里三选一）
| 引擎 | 配置 | 说明 |
|------|------|------|
| 谷歌翻译（免费） | 无需配置，**默认** | 走免费接口，开箱即用 |
| DeepL | 填 API Key | [免费档申请入口](https://www.deepl.com/pro-api)（每月 50 万字符）；Key 以 `:fx` 结尾自动走免费端点；额度用尽/Key 无效会在失败段落的悬停提示中说明 |
| LLM（OpenAI 兼容） | Base URL + Key + 模型名 | 一套配置覆盖 OpenAI/DeepSeek/SiliconFlow/Ollama 等；免费推荐 Google AI Studio（推荐 `gemini-3.5-flash-lite`；注意 `gemini-2.5` 系列已对新 Key 停用、填了必报 404，插件自动把多个段落合并成一次请求省额度）或硅基流动免费模型 |

> 曾有过的微软免费引擎已在 v1.0.35 移除：微软下线了面向扩展的免费端点（`api.edge.microsoft.com` 与 Edge auth 接口均已失效），存过该偏好的用户会自动回落到谷歌引擎。免费 LLM 路线（Gemini / 硅基流动）可补上高质量免费翻译。

### 翻译范围
- **按需翻译（滚动到哪翻到哪）**：只请求当前视口附近（下方约两屏、上方一屏）的内容，向下滚动时增量补翻——请求数降到最低，显著降低谷歌免费接口的风控触发概率，也不浪费未读部分的额度
- **谷歌引擎合批（v1.0.42+）**：多个段落用换行拼接成**一次请求**翻译后按行拆回（5 段/2500 字符一组），请求数降一个数量级——免费接口按请求次数风控，这是降低失败率的最大杠杆；拆回行数与段落数对不上（段落含手工换行等）时该组自动降级逐条翻译，宁慢勿错；若接口结构性不支持（换行丢失）则本会话不再尝试合批
- **风控熔断（v1.0.42+）**：连续 3 组请求命中限流/风控（429、人机验证、sorry 重定向）即暂停翻译——同一 IP 被标记后继续请求只会越打越死；剩余段落退回待翻队列，提示原因，约 1 分钟冷却后滚动页面自动续翻，也可对红色段落单独点「重试」
- 翻译：标题（h1-h6）、段落、列表项、引用块、图注、定义列表
- 不翻译：**代码块**（技术文章翻译代码反而破坏阅读）、**表格**（v1 边界）、已剪枝的干扰元素
- 嵌套结构（引用内段落、嵌套列表）整体作为一条翻译，避免重复译文
- 逐段渐进渲染；失败段落标红，点击「重试」单段重翻
- **会话缓存**：同一标签页反复进出阅读视图不重复请求，页面刷新即失效

### 翻译设置
- 悬浮球面板 → **「⚙ 翻译设置」**：引擎、目标语言（默认简体中文，可选繁中/英/日/韩/法/德/西/俄/葡）、自动翻译开关、DeepL/LLM 配置
- 设置全局生效（不再按站点隔离）；API Key 只存本机 `chrome.storage.local`，**不进浏览器账号云同步**

<p align="center"><img src="store-assets/screenshot-6-settings.png" width="49%" alt="翻译设置"/></p>

### 权限说明（重要）
翻译需要向翻译服务发起跨域请求。本插件**安装/更新时不新增任何权限警告**：翻译接口域名走 `optional_host_permissions` **运行时按需授权**——首次点「翻译」时会自动打开一个**授权页**（新标签页），列出当前引擎要访问的接口域名（如谷歌引擎的 `translate.googleapis.com`），点击「授权并继续翻译」后授权页自动关闭、回到文章自动继续翻译。只授权当前使用的引擎域名，拒绝则不会发起任何请求；授权可随时在 Chrome 扩展管理页撤销。

### 失败排查
- 翻译失败的段落会标红，**鼠标悬停在「重试」按钮上可看到具体失败原因**（网络超时 / 限流 / 接口变更等），控制台（F12）也有完整日志
- **谷歌免费引擎对出口 IP 敏感（为什么会翻译失败）**：谷歌免费接口不是官方 API，按**出口 IP** 做风控，有三种形态——429 限流、200 +「检测到异常流量」人机验证页、302 重定向到 `google.com/sorry`。国内用户必须走代理，**共享代理节点的出口 IP 常年被其他用户的流量"养热"，即使插件本身请求很克制也可能直接命中风控**——这是失败的最大来源，客户端无法根治。插件能做的（v1.0.42）已全部做到：合批把请求数压掉一个数量级、并发压到 2、拉长重试间隔、风控熔断不再对已标记 IP 猛打、冷却后自动续翻。如果仍整篇失败：更换代理出口节点、等 IP 冷却（一般几小时），或切换 DeepL / LLM 引擎（失败段落悬停「重试」按钮可看到具体原因）
- **Gemini（Google AI Studio）Key 报「无法连接翻译接口」**：`generativelanguage.googleapis.com` 需要代理才能访问（国内直连不通）；确认代理开着且覆盖该域名，或改用硅基流动等国内可直连的服务
- **Gemini 免费档限流（429）**：Gemini 免费档按分钟/每日限速。插件已自动把多段合并为一次请求（JSON 数组协议）并在 429 时按 `Retry-After` 退避重试；如仍失败，通常是当日额度用尽（等次日），或换免费档限额更高的 flash-lite 系模型（如 `gemini-3.5-flash-lite`）
- **LLM 报 401/404**：401 多为 Key 与 Base URL 服务商不匹配（如把 Gemini Key 用到其他接口）；404 多为 Base URL 没填到版本一级（OpenAI 系到 `/v1`，Gemini 到 `/v1beta/openai`）、模型名带了 `models/` 前缀，**或模型已下线**（`gemini-2.5` 系列对新 Key 已停用、必报 404，请换 `gemini-3.5-flash-lite` 等 3.x 系模型）——具体原因悬停失败段落即可看到

---

## 已适配站点（按 host 自动识别正文）

| 站点 | 选择器 |
|------|--------|
| 掘金 juejin.cn | `.article-content` |
| CSDN | `.blog-content-box`（含标题，旧版页面回退 `article.baidu_pl` / `#article_content`） |
| 博客园 cnblogs.com | `#cnblogs_post_body` |
| 知乎专栏 zhuanlan.zhihu.com | `.Post-RichTextContainer` |
| 知乎 zhihu.com | `.RichContent-inner` |
| SegmentFault | `.article .article__content` |
| 微信公众号 mp.weixin.qq.com | `#js_content` |
| Medium | `article section` |
| Blogger/Blogspot *.blogspot.com | `body.item-view .post`（文章页；列表页无 item-view 标记，走通用 `main` 根） |
| Stack Overflow | `.js-post-body` |
| MDN developer.mozilla.org | `article.main-page-content` |
| GitHub 文档/Issue | `article.markdown-body` |
| 阮一峰 ruanyifeng.com | `#page-body` |
| Substack *.substack.com | `article.post`（剪除标题下点赞/分享操作行、文末 Share/Restack 栏、订阅框与评论区） |

其他站点会回退到 **通用语义选择器**（`article` / `[role=main]` / `.post-content` 等），再不行用 **打分算法**（按文字密度、代码块数量、段落数评估最佳正文容器，并在得分相近的候选中自动聚焦到"标题+正文"的最窄容器，避免把评论/侧栏一起圈进正文）。

---

## 支持的代码语言（语法高亮）

JavaScript / TypeScript / Python / Go / Rust / Java / C++ / SQL / Bash / Shell / JSON / XML / YAML / Markdown / PHP / Ruby

未识别语言会调用 `highlightAuto` 自动检测。

---

## 为什么不会"格式错乱"？

| 其他插件的做法 | 问题 | 本插件的做法 |
|----------------|------|--------------|
| `article.textContent` 提取文本 | 代码缩进、换行全丢 | **不动 DOM**，只隐藏非正文节点 |
| `document.body.innerHTML = newHTML` 重写 | 类名丢失、样式链断裂 | 只覆盖 CSS（带 `!important`），保留原 HTML 结构 |
| 把代码当普通 `<p>` 处理 | 高亮信息丢失 | 代码块原样保留，在**原节点上**调 `hljs.highlightElement` |
| 净化后无法还原 | 刷新才能恢复 | 静态页：净化前 `cloneNode(true)` 深克隆 `<html>`，退出时整体替换、瞬时还原；SPA 页（知乎/掘金/CSDN 等）：净化期间所有 DOM 改动记录成事务日志，退出时逆序回放原地还原——节点对象一个不换，框架引用完好，**无需刷新**（回放异常时自动 reload 兜底） |

核心 CSS 策略：所有样式都带 `[data-clean-read-root="1"]` 前缀 + `!important`，只作用于正文容器，**不重写 HTML**，最大保留原作者排版意图。

---

## 文件结构

```
clean_read/
├── manifest.json              # MV3 清单（name/description 经 _locales 本地化）
├── _locales/
│   ├── zh_CN/messages.json    # 中文案（默认语言）
│   └── en/messages.json       # 英文案
├── background.js              # Service Worker：图标点击 + 快捷键分发
├── content.js                 # 净化/还原/代码增强核心逻辑
├── lib/
│   ├── readability.js         # 正文提取算法（站点规则 + 打分）
│   ├── highlight.min.js       # highlight.js 核心
│   └── hl-*.min.js            # 各语言语法包
├── styles/
│   ├── clean.css              # 净化后正文阅读样式
│   ├── highlight-github.css   # 代码高亮 GitHub 主题
│   └── content.css            # 工具条、复制按钮 UI
├── icons/                     # 16/48/128 PNG 图标
└── README.md
```

---

## 权限说明（最小化）

| 权限 | 用途 |
|------|------|
| `activeTab` | 仅在用户主动触发时对当前标签页生效，不预读所有页面 |
| `scripting` | 动态注入内容脚本和样式（按需，不常驻） |
| `storage` | 本地保存字号/宽度/翻译设置与 API Key（`storage.local` 不进账号云同步） |
| `optional_host_permissions: https://*/*` | 翻译接口域名的**运行时按需授权**入口；安装时零警告，首次使用某引擎才弹框授权对应域名 |

**不申请** `tabs`、安装时 `host_permissions`、`cookies` 等敏感权限。

---

## 常见问题

**Q: 快捷键不生效？**
A: 可能与其他扩展冲突，访问 `chrome://extensions/shortcuts` 修改「净化阅读」的快捷键。

**Q: 净化后没变化 / 误删了正文？**
A: 该站点正文选择器未命中且打分算法没识别准。可点击提示条的「退出」按钮还原。欢迎反馈站点 URL，会加入适配规则表。

**Q: WordPress 老主题博客（如 ardentperf.com）净化后文末会残留"About 作者"卡片、上一篇/下一篇导航吗？**
A: 不会。通用剪枝规则覆盖了文末作者信息卡（`entry-author-info`、`author-box/card/info` 等）与文章导航（`post-navigation`、`nav-below`、`nav-single` 等）；打分算法也会把正文根收窄到"标题+正文"层，而不是包住评论与边栏的整页容器。头像这类外链小图挂掉也不会再出现在净化结果里。

**Q: 微信公众号文章里的黑底白字标题/重点框会丢失吗？**
A: 不会。净化前会扫描作者手工配色的深底配色块（黑底标题、重点框、深色表格表头等），把底色和文字色一起锁回作者原值，黑底白字原样保留；作者手工的深底代码块同样保留深色主题（见下一条），插件浅底高亮只接管无配色的普通代码块。

**Q: 深色主题站点（如 ClickHouse 博客）净化后"背景有黑有白"、图表文字不见了？**
A: 已修复，分两层处理。站点为深色主题设计的图表（透明底 + 白色文字轴线，文件名常带 `_dark`）会在净化前记录其原页面衬底色并钉回图片自身——图表继续坐在深底上，文字清晰可见；包裹正文的站点级深色大区块（页面底色）不再保留为黑底，而是转换成插件的浅色阅读主题（白底深字），只有作者手工的小块强调底（黑底标题、重点框、深色表头）仍按原样保留。站点钉在视口顶部的阅读进度条等悬浮装饰条也会一并隐藏。

**Q: 深色卡片画成"渐变背景"的站点（如 documentdb.io 博客）净化后正文大段文字看不见？**
A: 已修复。这类站点的深色主题不是实色 `background-color`，而是 `background: linear-gradient(...)` 画的深色卡片——`background` 简写只设置 background-image，backgroundColor 的计算值是**透明**，而深底检测只查 backgroundColor，于是整块漏检：深色卡片既不会被转换成浅色阅读底、也不会走"深底锁定"，插件的强制深色字（段落/标题/加粗/链接/行内码）直接落在深渐变上——黑底黑字。现在深底判定同时识别"纯深色渐变实底"（所有色标均不透明且为深色；带透明标或浅色标的装饰渐变不算），文字量达到正文一半以上的"主题级渐变深底"转换为浅色阅读主题（渐变图层一并清掉），文字量小的卡片按作者深底块锁定原样保留（深底浅字，如文章题头卡）。

**Q: 在深色主题站点（如 turso.tech）按 Esc 退出净化后，原网页变成白色了？**
A: 已修复。扩展的阅读样式是通过 `chrome.scripting.insertCSS` 注入的，它不属于 DOM——快照替换还原原网页后仍挂在标签页上，其中 `html, body { background: #fafafa }` 会把深色站点刷成白底。现在退出净化（快照还原路径）时会通知后台用 `removeCSS` 显式移除全部注入样式；Next.js 等框架站点则始终走自动 reload 退出，导航本身就会清掉一切注入。

**Q: Tailwind 博客（如 turso.tech）净化后开头的标题、封面图、作者头像不见了？**
A: 已修复。这类站点正文容器是 `.prose`（Tailwind Typography），只包正文不包标题区。现在正文根会沿父链上溯到同时包含"主标题 + 正文"的最近祖先，把日期、作者、题图一起圈进阅读视图；途中某层新增大量可见文字（评论/侧栏被卷入）时会停止上溯，避免把整站外壳圈进来。

**Q: 文末 FAQ 折叠块（`<details>/<summary>`，如 turso.tech 博客）净化后点开是空白？**
A: 已修复。折叠块关闭态的答案内容不可见、`innerText` 为空，旧版会把它当"被掏空的占位容器"隐藏，用户展开后永远看不到答案；折叠箭头 svg 也会被图标剪枝误删。现在折叠块子树整体跳过（开合行为交还浏览器）、summary 内的箭头保留，并补充了 `details/summary` 的阅读视图样式。

**Q: 文末"Share article / 分享到 Twitter·HN·LinkedIn"一串按钮净化后残留？**
A: 已修复。分享意图链接（`twitter.com/intent`、`sharer`、`submitlink` 等 URL 特征）现在会反查所在容器并整条隐藏；这类组件常无 share/sidebar 特征 class，旧版通用剪枝够不着。指向社交主页的普通链接不受影响。

**Q: Substack 文章净化后标题下方残留"点赞/评论/分享"按钮、文末残留 Share/Restack 栏？**
A: 已修复。这些是站点交互组件，通用剪枝只会藏掉其中的 svg 图标，留下带文字和计数的破碎按钮。已按站点规则整条剪除（`*.substack.com` 托管域名生效）；邮件订阅框（`subscription-widget`）与评论区也有对应剪枝兜底。

**Q: Substack 文章净化后整个正文消失，页面只剩零星文字？**
A: 已修复（2026-09 复发的回归）。Substack 改版给正文包了一层 `<div role="main" class="single-post-container">`：通用选择器 `[role='main']` 优先级高于 `article`，净化根选中了这个 article 的**祖先**；而 `<article class="typography newsletter-post post">` 自带的 `newsletter-post` 命中通用剪枝规则 `[class*='newsletter']`（本意剪邮件订阅框），且旧防护只保护"根自身/根的祖先"，管不住"根的后代 article"——整篇文章被 `display:none`。现在两道防线：① 新增 `substack.com` 站点规则，正文根直接锚定 `article.post`；② 剪枝管线对语义 `<article>/<main>` 一律放行，任何站点都不可能再把正文本体剪空。

**Q: 深色主题代码块的站点（如 boringsql.com 的 giallo 高亮）净化后代码"隐形"了？**
A: 已修复。这类站点在服务端就把代码渲染成深底浅字（pre 内联 `#24292E` 深底 + `#79B8FF` 等为深底配的浅色语法 span）。净化时这些代码块会因"已有子元素"跳过重高亮，而旧的 pre 浅底规则不接管字色——浅灰文字落在浅灰底上直接隐身，浅蓝关键字也被洗成几乎不可见。现在净化标记落下前会识别"pre 自身带不透明深底"的代码块，把底色/字色用内联 `!important` 钉回原值、边框同步压暗，并跳过 hljs 重高亮——整块保持作者设计的深色主题（深底代码卡在浅色阅读视图里本就是常见排版，如 GitHub dark 代码块）。深色代码卡透到父容器的（pre 自身透明，如 ClickHouse 旧版卡片）不受影响，仍走卡片拍平。

**Q: 学术风博客的旁注（sidenote）净化后在页面右缘堆成一串"竖排字条"？**
A: 已修复。这类站点用 `float + 负水平边距` 把旁注浮到正文列右侧的旁白区（如 boringsql.com 的 `.sidenote`：`float:right; width:200px; margin-right:-240px`）。净化把正文放开到阅读宽度后旁白区不复存在，窄条旁注带着负边距溢出到视口右缘、逐词折行。现在净化时会识别"float 且带负水平边距"的元素，归位为正文流内的注释卡（浅底 + 左框小字，与站点自己的窄屏方案同形）。普通 float（不带负边距）不受影响。

**Q: 没有 `<pre>` 的代码卡（如 tigerdata.com 的 div 深色卡 + code）净化后代码变小、折行、"多出一行"？**
A: 已修复。这类站点把多行代码直接放在 `code`（内联 `white-space:pre`）里，外面是带 mac 三点装饰栏与复制按钮的深色卡片，没有 `<pre>`。旧版对此完全没接管：行内码规则把整段代码当 chip 处理（字号压到 0.88em、强制 pre-wrap 折行——长行折出的尾巴就是"多出来的一行"）；卡片装饰栏又因 svg 被剪、文字清空而被当"空壳"整条收走，代码贴卡顶、复制按钮丢失。现在净化标记落下前会识别"多行或 white-space:pre 的 code"，按块级代码渲染（block、保留换行不折行、继承站点原字号），外层代码卡打保护标记免于剪枝——作者的深色代码卡、三点装饰、复制按钮整卡原样保留（与深底 pre 同理，不做 hljs 重高亮）。真正的行内 code（单行）仍走浅底 chip 样式。

**Q: 正文段落里的 `<br>` 手工换行，净化后文字连成一片？**
A: 已修复（在做 Markdown 导出时发现的连带 bug）。"空壳容器收拢"会把无文字、无边框、无底色的元素当占位空壳隐藏，而 `<br>` 恰好全部满足——段落内的手工换行被整批隐藏。现在 BR/WBR 豁免空壳判定，换行保留（导出 Markdown 时转为行尾硬换行）。

**Q: 净化后调节宽度，白色阅读区变了但正文行宽没变化？**
A: 已修复，站点钳行宽有两种手法，均已覆盖。其一："文本列"限宽（Tailwind 的 `max-w-3xl`、Tailwind Typography 的 `.prose{max-width:65ch}` 等），根内块级包装层统一放开 `max-width`；其二：栅格列直接钉百分比宽度（Bootstrap 的 `.col-lg-8` = `flex:0 0 66.67%` + `width:66.67%`，如 commandprompt.com），行宽永远卡在阅读区的固定比例上，滑杆只能改变两旁空白。净化收尾时会放开这类"独占一行且宽度被钳"的栅格列（同行还有其他可见列的作者多列布局不动）。阅读视图内行宽只由正文根决定，宽度调节 50%–100% 全程生效。

**Q: 净化后文章偏左（或偏右）显示，旁边留一条空白？**
A: 已修复。站点常用 CSS Grid 布局正文页（如 clickhouse.com 博客的 `lg:grid-cols-12`：正文跨 9 列、右侧目录跨 3 列），侧栏被剪枝隐藏后 **grid 模板纹丝不动**——轨道不因 item 隐藏而收缩，正文仍被钉在左侧轨道里，右侧留下一条空轨道。现在净化收尾会拍平"一侧轨道在所有行上都全空"的布局栅格（容器改块布局，item 满宽铺开）；作者排的内容卡栅格（每行都占满轨道，如三列对比卡）不受影响。

**Q: 净化后用鼠标划选正文、拖到屏幕底边时页面滚得飞快，原网页反而慢（甚至不滚）？**
A: 属正常现象，不是样式错乱。不少站点（文档站、带长侧栏的博客）的正文并不参与页面级滚动，而是装在一个**比视口还高**的内嵌滚动容器里（flex 布局的正文列被更长的侧栏 stretch 撑高、自带 `overflow-y:auto`）。浏览器"划选自动滚动"的感应区在滚动容器底边往内约 20px——这个位置落在视口之外，鼠标拖到屏幕底边也够不到，所以原网页划选时几乎滚不动。净化把正文拍平回页面级滚动，感应区回到屏幕底边：这是 Chrome 原生的划选自动滚动（贴边即每帧约 20px 起步，指针越过边缘越深越快，与 GitHub/维基百科等所有普通网站同速）。该速度由浏览器内核控制，页面 CSS/JS 无法干预（`scroll-behavior:smooth` 对划选滚动同样不生效，已实测）。

**Q: 支持英文吗？英文系统的用户会看到英文界面吗？**
A: 支持，v1.0.21 起中英双语。扩展名、商店内描述、悬浮球面板、复制按钮与提示语全部走 Chrome 标准的 `chrome.i18n`（`_locales/{zh_CN,en}/messages.json`），按**浏览器界面语言**自动切换：中文系统显示中文，其他语言系统显示英文，无法识别时回落中文，无需任何设置。谷歌商店的英文**商品页**需另行配置：开发者后台 → Store listing → 添加 English 语言并填写对应文案（英文文案已备好在 `STORE_LISTING.md` 第 7 节）；商店页语言与扩展内界面语言各自独立，都按用户浏览器语言展示。

**Q: 微信公众号文章里"[任务派发] ➔ [秒级拉起独立 DB 沙箱] ➔ …"这类装在代码卡里的流程句，净化后只剩前半截、后半截要看横向滚动条？**
A: 已修复。mdnice 等微信编辑器常把流程句/提示句装进代码卡当高亮框用，内容其实不是代码。净化会把代码字号提到正文的 0.9 倍（原站常钉 12px 小字），窄窗口或调大字号后长句就超出栏宽，而代码块默认"不折行 + 横向滚动"——后半段被裁进滚动条里不可见。现在净化会识别这类"中文文案型代码卡"（含 CJK、行数少、所有行顶格无缩进），改为软折行：长句完整可见；真代码（有缩进/多行，如文章里的 SQL 卡）仍保持不折行 + 横向滚动，缩进语义不受影响。同一步还会清掉深色代码卡顶部的 mac 三点装饰条底色——卡片被接管成浅底后残留的深色横条一并消失（装饰三点本身保留，深底锁定的作者主题卡不动）。

**Q: 复制按钮点了没反应？**
A: 可能是站点 CSP 限制 `clipboard`，已自动回退到 `execCommand` 兼容方案。

**Q: 知乎/掘金等页面退出净化时会刷新一下？**
A: 已改为原地还原、不再刷新。这类 SPA 页面（React/Vue）持有"原始节点"引用，直接用快照整体替换会让框架写到游离的旧树上、页面错位冻结，旧版只能 reload。现在净化期间的每一笔 DOM 改动（隐藏/内联样式/属性/代码块增强）都记录成**事务日志**，退出时逆序回放：原节点对象全部保留并放回原位，框架引用与状态完好，阅读位置也原地保留。回放遇到极端异常时仍会自动 reload 兜底。

**Q: Blogger/Blogspot 博客（如 karenjex.blogspot.com）净化后整页空白，只剩悬浮球？**
A: 已修复。Blogger 把整站内容区都叫 "widget"：文章页的正文容器是 `#Blog1.widget.Blog`（归档、页脚同理），与现代意义的"侧栏小部件"无关。文章页的通用选择器命中 `main` 后，`#Blog1` 作为根的后代被 `[class*='widget']` 剪枝规则整条隐藏——标题、正文、幻灯片图片全部不可见，净化后表现为白屏。两层修复：① 站点规则按 `body.item-view` 识别 Blogger 文章页，正文根直接锚定 `div.post`（列表页无 item-view，仍走通用 `main` 根，不受影响）；② 剪枝管线新增通用防御：待剪节点若同时圈住"与 document.title 双向包含吻合的文章主标题"且占根内过半可见文字，视为正文本体放行——评论区不含主标题、"相关文章"块文字量小，都照常剪除。自定义域名的 Blogger 博客即使站点规则不命中，也由这条防御兜底。

**Q: Elementor 搭建的 WordPress 博客（如 stormatics.tech）净化后正文全部消失，只剩标题和"上一篇/下一篇"？**
A: 已修复。Elementor 页面构建器把每一块正文（文本、标题、图片、代码）都包在 `div.elementor-widget.elementor-widget-<类型>` 组件里——"widget" 只是框架命名，与侧栏小部件无关，却命中了 `[class*='widget']` 剪枝规则：段落、代码块、配图被逐块隐藏，外层 `.entry-content` 随即被当作"已掏空的空壳"收掉。上一条 Blogger 的"圈住主标题且占过半文字"防御对此无效——正文被拆成多个组件，每块既不含主标题也不占过半文字。现在剪枝管线会识别 Elementor 框架类名：节点上所有含 "widget" 的类名都是 Elementor 框架类（`elementor-widget`、`elementor-widget-<类型>`、`elementor-widget-container/-wrap`、`elementor-widget__width-*` 宽度修饰类），且组件类型属于正文内容时放行。站点组件照常剪除：侧栏小工具（`wp-widget-*`）、导航菜单、文章列表/相关文章（`posts`/`loop-*`）、表单、搜索、logo、推广框（`call-to-action`）按类型名单剪除，分享/评论/作者卡/上下篇导航由各自的通用规则剪除。

**Q: HubSpot 博客（如 postgresql.fastware.com 的 Fujitsu PostgreSQL 博客）净化后整页空白，只剩悬浮球？**
A: 已修复（伴随修复：正文表格被压成"竖排字条"）。HubSpot CMS 把栅格列和内容模块全部命名为 `widget-span` / `widget-type-<模块类型>`（正文列 `div.span9.widget-span`、输出包装层 `span.hs_cos_wrapper-widget`），"widget" 只是框架命名，与侧栏小部件无关，却命中 `[class*='widget']` 剪枝规则。这类页面的正文根会沿父链上溯到包含主标题的最宽容器（`body-container`），而主标题在顶部 hero 横幅里——横幅随后被 `[class*='banner']` 规则剪掉，于是"圈住主标题且占过半文字"的防御（Blogger 修复引入）失效：正文列自身不含任何与 `document.title` 吻合的标题，`div.span9`、`span.hs_cos_wrapper_*` 被逐条隐藏，整篇文章消失，净化后表现为白屏。现在剪枝管线新增 HubSpot 框架类名防御（与 Elementor 防御并列）：节点上所有含 "widget" 的类名都是 HubSpot 框架形态（`widget-span`、`widget-type-*`、`hs_cos_wrapper*`）时放行；真正的站内小部件（订阅表单、话题筛选）都在带 sidebar 特征类的整列里，由 `[class*='sidebar']` 规则先行剪除，不受影响。顺带修复同站点的第二个异常：站点样式给表格钉了 `max-width:fit-content` + `table-layout:fixed`（原站配合自身列宽做窄表），clean.css 的表格皮肤 `width:100%` 会被 max-width 压住——表格被压成"首行等分"的约 200px 窄条、单元格逐字竖排。现在表格皮肤显式 `max-width:none`，阅读视图表格以满宽为准。修复同时新增了"回到顶部"悬浮按钮（如 `a.Evoque_scrollup`）的通用剪枝，按钮所在的窄栅格列随之被空壳收拢，正文列得以放开满宽。

**Q: postgres.ai 博客（Docusaurus 框架）净化后首屏 3D 架构图的标签文字全部消失、五张插图变成深色卡片插在浅色文章里、文章日期浅得看不清、正文缩在左侧 600px、文末还挂着孤零零的 "Tags:"？**
A: 已修复。这个站的深色主题是**属性驱动**的：全部组件配色（正文灰、插图明暗变体、3D 图标签、alert 折叠块底色）都挂在 `html[data-theme=dark]` 的 CSS 变量上。插件把页面框架刷成浅色，但属性纹丝不动——组件们仍拿深色配色落在白色阅读底上，就是"白字隐身、深卡插浅文"。现在净化开始时（快照落盘后、任何配色采样前）会把 `data-theme` 翻转到 `light`，让组件整体切到站点自己的浅色主题（比逐个锁定组件配色更忠实于作者设计）；翻转前先验证"根级文字是浅色"（站点确实以深色渲染）、翻转后验证"文字变深"（站点确实配有浅色主题），任一不满足即回滚。作者手工深底块（内联深色代码卡）不依赖主题变量，翻转后照常走深底锁定保留。退出净化时属性随事务日志/快照还原，页面回到用户原来的主题选择。同站连带修复：① `#__docusaurus` 加入 React 挂载点名单——Docusaurus 水合后是 React SPA，旧版会走快照整体替换退出，框架写游离旧树导致页面冻结；② p/ul/ol/blockquote/figure 的元素级限宽一并放开（该站把行宽钳在 `.pgai-longread>*{max-width:600px}`，p 的 auto 居中 margin 又被插件 margin 归一化清掉——正文贴左、右侧大片空白、宽度调节全程无效）；③ article 内短文本 `<footer>`（文末"Tags: …/Edit this page"行）与 figure 内 icon-only 按钮（放大镜，其灯箱在净化中已隐藏）整条剪除。

**Q: data-bene.io 博客（Eleventy + Every Layout 风格）净化后只剩标题和题图，正文整篇消失？**
A: 已修复。这类站点用 Every Layout 的布局原语搭页面：正文的"内容列 + 旁注列"容器就叫 `.sidebar`（flex 布局原语，正文 `.prose` 与作者旁注 `<aside>` 并排、窄屏换行堆叠）——"sidebar" 只是**布局模式的名字**，与真正的侧栏小部件无关，却命中了 `[class*='sidebar']` 剪枝规则。这个布局列在主标题（h1）的**下一个兄弟位置**、自身不含主标题，所以"圈住主标题且占过半文字"的防御（Blogger 修复引入）管不住：整条正文列被隐藏，净化后表现为只剩标题与题图。现在剪枝管线对 `[class*='sidebar']` 命中的节点新增判定：持有正文根**过半可见文字**、且**前置兄弟（含其内部）存在与 document.title 吻合的标题**时，视为标题之后的正文布局列放行；真侧栏（导航/标签云/订阅框）只占少量文字，照常剪除。

**Q: 在 `chrome://`、Chrome 应用商店页面无法使用？**
A: 浏览器安全策略禁止扩展注入这些页面，图标会显示红色 `!` 标记，属正常现象。

---

## 技术栈

- Manifest V3
- highlight.js 11.9.0（离线本地，不依赖 CDN）
- 纯原生 JS，无构建步骤，无运行时依赖

## 许可

MIT
