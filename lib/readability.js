// lib/readability.js
// 精简版正文提取：基于"文字密度 + 代码块数量 + 段落数"的启发式打分。
// 挂载到 window.CleanReadability，供 content.js 调用。
// 设计原则：
//   1. 不修改原 DOM，只返回最佳正文容器的 Element
//   2. 优先匹配已知技术站选择器，命中即用（更精准）
//   3. 回退到打分算法
//   4. 都失败时返回 document.body

(function (global) {
  "use strict";

  // 已知技术站正文选择器（按 host 匹配，越靠前优先级越高）
  const SITE_RULES = [
    { host: "juejin.cn",          selector: ".article-content" },
    // CSDN：新版页面 .blog-content-box 同时包含标题栏(h1#articleContentId)与正文
    // (article.baidu_pl > #article_content > #content_views)。老版页面没有
    // .blog-content-box，逐级回退到 article.baidu_pl / #article_content。
    { host: "csdn.net",           selector: ".blog-content-box, article.baidu_pl, #article_content" },
    { host: "cnblogs.com",        selector: "#cnblogs_post_body, .postBody, .blogpost-body" },
    { host: "zhuanlan.zhihu.com", selector: ".Post-RichTextContainer, .Post-RichText" },
    { host: "zhihu.com",          selector: ".RichContent-inner, .Post-RichText" },
    { host: "segmentfault.com",   selector: ".article .article__content, article" },
    { host: "mp.weixin.qq.com",   selector: "#js_content" },
    { host: "medium.com",         selector: "article section" },
    // Substack：正文是 <article class="typography newsletter-post post">。
    // 2026-09 起页面给它包了层 <div role="main" class="single-post-container">，
    // 通用选择器 [role='main'] 优先级更高，根会选中这个 article 的祖先；
    // 而 article 自带的 "newsletter-post" class 会命中 content.js 的
    // [class*='newsletter'] 剪枝，整篇文章被 display:none（表现为"文章消失"）。
    // 站点规则直接锚定 article 本身，根不再是它的祖先，剪枝无从命中。
    { host: "substack.com",       selector: "article.post, article" },
    // Blogger/blogspot（Contempo 等现代主题）：文章页 body 带 item-view 标记，
    // 正文是 div.post（含日期/标题/正文）。不锚定 .post 时通用选择器命中 main，
    // #Blog1——Blogger 把整站内容区都叫 "widget"，class 为 "widget Blog"——
    // 作为根的后代会被 content.js 的 [class*='widget'] 剪枝整条隐藏（表现为
    // 净化后白屏）。列表页无 item-view 不命中本规则，仍走通用 main 根。
    { host: "blogspot",           selector: "body.item-view .post" },
    { host: "stackoverflow.com",  selector: ".js-post-body, .post-text, .s-prose" },
    { host: "developer.mozilla.org", selector: "article.main-page-content, #content" },
    { host: "github.com",         selector: "article.markdown-body, .markdown-body" },
    { host: "kubernetes.io",      selector: "article" },
    { host: "ruanyifeng.com",     selector: "#page-body, #main-content" },
    { host: "qq.com",             selector: "#article_content" } // 云开发者等
  ];

  // 文档站点框架选择器（按 class/特征匹配，不依赖 host，更通用）
  // VitePress / VuePress / Docusaurus / Docsify / GitBook / Antd Pro / Nuxt Content 等
  // 文档站点框架选择器（按 class/特征匹配，不依赖 host，更通用）
  // 注意：只列"明确是框架专属"的 class，不要用 .content / [class*=content] 这种
  // 宽泛匹配——它们会误命中正文内的任意 div（如本插件遇到的 div.content 问题）。
  const DOC_FRAMEWORK_SELECTORS = [
    ".vp-doc",                     // VitePress 默认正文容器
    ".theme-default-content",      // VuePress 默认主题正文
    ".content.default",            // VuePress
    ".content__default",           // VuePress 1.x
    ".markdown-body",              // GitHub / VitePress / Docusaurus 通用
    "article .markdown",           // Docusaurus
    ".theme-doc-markdown",         // Docusaurus newer
    ".theme-doc-main",             // Docusaurus layout
    ".markdown-section",           // Docsify
    ".book-body",                  // GitBook older
    ".prose",                      // Tailwind Typography 常见文档站
    ".rno-markdown"                // 华为云开发者社区
  ];

  // 通用语义选择器（不依赖具体站点）
  // 通用语义选择器（不依赖具体站点）。顺序即优先级：从最精准/最窄到最宽泛。
  // 注意：main 排在 article 前——很多站点 article 包含 main + 侧边栏大纲，
  // 而 main 才是纯正文。article 在命中后还会校验"是否含多个 article 子节点"
  // （博客列表/聚合页这种情况会跳过 article）。
  const GENERIC_SELECTORS = [
    "[role='main']",
    "main",
    "article",
    ".post-content",
    ".article-content",
    ".article-body",
    ".entry-content",
    ".markdown-body",
    ".rno-markdown",
    ".postBody",
    ".post-body",
    "#article",
    "#article-content",
    "#main-content",
    "#content"
    // 注意：不放裸 .content —— 它会误匹配正文内任意 class 含 content 的 div
  ];

  // 不应进入正文的负面关键词（class/id 包含则扣分）
  const NEGATIVE_RE = /comment|sidebar|footer|header|nav|menu|banner|advert|promo|recommend|related|share|social|subscribe|popup|cookie|widget|breadcrumb|pagination|toc|author-bio|disqus/i;

  // 正面关键词
  const POSITIVE_RE = /article|post|content|entry|markdown|rich-text|post-body|story|main|body/i;

  /**
   * 计算元素的正文得分
   * - 文字密度：可见文字字符数
   * - 代码块加成：<pre>/<code> 每个 +25 分（技术文章强信号）
   * - 段落加成：<p> 每个 +5
   * - 图片/表格加成：<img> +3，<table> +10
   * - 负面 class/id：×0.2
   */
  function scoreElement(el) {
    if (!el || el.nodeType !== 1) return -Infinity;

    const tag = el.tagName.toLowerCase();
    // 只对块级容器打分
    if (!["DIV", "ARTICLE", "SECTION", "MAIN", "TD"].includes(el.tagName)) return -Infinity;

    // 文字内容（含子节点可见文本）
    const text = (el.innerText || "").trim();
    const textLen = text.length;
    if (textLen < 200) return -Infinity; // 文字太少，几乎不是正文

    let score = 0;
    score += textLen * 0.1; // 文字密度

    // 代码块：技术文章核心信号
    const pres = el.querySelectorAll("pre");
    score += pres.length * 25;
    const codes = el.querySelectorAll("code");
    score += codes.length * 3;

    // 段落、列表、图片、表格
    score += el.querySelectorAll("p").length * 5;
    score += el.querySelectorAll("li").length * 2;
    score += el.querySelectorAll("img").length * 3;
    score += el.querySelectorAll("table").length * 10;
    score += el.querySelectorAll("h1,h2,h3,h4,h5,h6").length * 4;

    // 负面 class/id
    const classId = `${el.className} ${el.id}`;
    if (NEGATIVE_RE.test(classId)) score *= 0.2;
    if (POSITIVE_RE.test(classId)) score *= 1.3;

    // 嵌套惩罚：层级越深得分打折（避免选到 body 这种大容器）
    // 由调用方处理去重，这里暂不调整

    return score;
  }

  // 近优聚焦比例：得分达到最高分该比例的候选视为"同样装着正文"。
  // 文字量打分对外层容器单调不减（外层可见文字是内层的超集），纯最高分
  // 会稳定选中把评论/侧栏一起包进来的最宽容器（如 WordPress 老主题的
  // #post_content），正文内的杂物只能全靠剪枝规则兜底，遇到 class/id 无
  // 特征的干扰块就会残留在净化结果里。因此先取最高分，再在它的子树内、
  // 达到该比例的"近优集合"中改选文字最少（最聚焦）的容器。
  const NEAR_BEST_RATIO = 0.75;

  /**
   * 主标题：与 document.title 双向包含吻合的 h1（规则与 findArticleHeading
   * 一致），找不到返回 null——title 缺失或 h1 是站名/导航时宁可不锚定。
   */
  function findMainHeading(doc) {
    const docTitle = (doc.title || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!docTitle) return null;
    for (const h of doc.querySelectorAll("h1")) {
      const t = (h.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (t && (docTitle.includes(t) || t.includes(docTitle))) return h;
    }
    return null;
  }

  /**
   * 主标题锚定上溯：框架/语义选择器命中的往往是"纯正文内容容器"
   * （Tailwind Typography 的 .prose、.entry-content 等），止步于标题下方——
   * 文章主标题、日期、作者、题图都在容器外，直接净化会连标题带题图一起
   * 裁掉（如 turso.tech 博客：.prose 之外的封面图与作者头像全部不可见）。
   * 沿父链向 body 上溯，找到同时包含"选中容器 + 主标题"的最近祖先；
   * 途中某层比选中容器多出大量可见文字（评论/侧栏/整站外壳被卷入）时
   * 停止，维持原容器——宁可标题缺失，不把无关内容圈进正文。
   */
  function anchorToHeading(pick, doc) {
    const heading = findMainHeading(doc);
    if (!heading || pick.contains(heading)) return pick;
    const pickLen = (pick.innerText || "").trim().length;
    // 新增文字预算：标题区+元信息通常几十字，取正文 30% 与 600 字符的较大者
    const budget = Math.max(600, pickLen * 0.3);
    let target = pick;
    let cur = pick.parentElement;
    while (cur && cur !== doc.body) {
      if ((cur.innerText || "").trim().length > pickLen + budget) break;
      target = cur;
      if (cur.contains(heading)) break;
      cur = cur.parentElement;
    }
    return target.contains(heading) ? target : pick;
  }

  /**
   * 定位文章主标题：优先取与 document.title 相吻合的 h1（站名 h1 常在
   * best 之外的页头，但 best 为页面级容器时可能混入），无 h1 时退到 h2。
   */
  function findArticleHeading(scope, doc) {
    const h1s = scope.querySelectorAll("h1");
    if (!h1s.length) return scope.querySelector("h2");
    const docTitle = (doc.title || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (docTitle) {
      for (const h of h1s) {
        const t = (h.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (t && (docTitle.includes(t) || t.includes(docTitle))) return h;
      }
    }
    return h1s[0];
  }

  /**
   * 从候选中选最佳：遍历所有 div/article/section/main，打分取最高
   * 并保证选中的元素文字不会过短；再做"近优聚焦 + 主标题锚定"收窄。
   */
  function pickByScore(doc) {
    const candidates = doc.querySelectorAll("div, article, section, main, td");
    let best = null;
    let bestScore = 0;
    const scored = [];

    candidates.forEach((el) => {
      const s = scoreElement(el);
      if (s > 0) {
        scored.push({ el, score: s, textLen: (el.innerText || "").trim().length });
        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      }
    });
    if (!best) return null;

    // 二次校验：best 的可见文字应至少 200 字符，不足则顺次取下一个合格候选
    const bestEntry = scored.find((c) => c.el === best);
    if (bestEntry.textLen < 200) {
      const alt = scored
        .filter((c) => c.textLen >= 200)
        .sort((a, b) => b.score - a.score)[0];
      if (!alt) return null;
      best = alt.el;
      bestScore = alt.score;
    }

    // 近优聚焦：在 best 子树内的近优集合里改选文字最少的容器
    //（并列时保持文档序首个，即更靠外的一层）。
    // 注意 pickTextLen 必须独立跟踪：元素上取不到 textLen（undefined 参与
    // 比较恒为 false，会让聚焦分支整个失效）。
    let pick = best;
    let pickTextLen = scored.find((c) => c.el === best).textLen;
    for (const c of scored) {
      if (c.el !== best && !best.contains(c.el)) continue;
      if (c.score < bestScore * NEAR_BEST_RATIO || c.textLen < 200) continue;
      if (c.textLen < pickTextLen) {
        pick = c.el;
        pickTextLen = c.textLen;
      }
    }

    // 主标题锚定：正文根必须包含文章主标题，否则净化会连标题一起裁掉。
    // 聚焦选中的窄容器可能恰好止步于标题的下一层（如 .post_text），
    // 沿 pick → best 链上溯到同时包含标题与聚焦容器的最近祖先。
    const heading = findArticleHeading(best, doc);
    if (heading && !pick.contains(heading)) {
      let cur = pick.parentElement;
      while (cur && cur !== best.parentElement && !cur.contains(heading)) {
        cur = cur.parentElement;
      }
      if (cur && cur.contains(heading)) pick = cur;
    }
    return pick;
  }

  /**
   * 主入口：返回最佳正文容器 Element
   * @param {Document} doc - 通常是 document
   * @returns {Element|null}
   */
  function findArticle(doc) {
    doc = doc || document;

    // 1. 站点规则匹配（host 包含即命中）
    const host = (location.hostname || "").toLowerCase();
    for (const rule of SITE_RULES) {
      if (host.includes(rule.host)) {
        const els = doc.querySelectorAll(rule.selector);
        if (els.length > 0) {
          // 多个时取文字最多的那个
          let best = els[0];
          for (const el of els) {
            if ((el.innerText || "").length > (best.innerText || "").length) best = el;
          }
          if ((best.innerText || "").trim().length >= 50) return best;
        }
      }
    }

    // 2. 文档站点框架选择器（VitePress/VuePress/Docusaurus 等，按 class 匹配）
    for (const sel of DOC_FRAMEWORK_SELECTORS) {
      const el = doc.querySelector(sel);
      if (el && (el.innerText || "").trim().length >= 100) return anchorToHeading(el, doc);
    }

    // 3. 通用语义选择器
    for (const sel of GENERIC_SELECTORS) {
      const el = doc.querySelector(sel);
      if (!el) continue;
      const textLen = (el.innerText || "").trim().length;
      if (textLen < 200) continue;

      // 对 <article> 的额外校验：如果它内部还嵌套了多个 <article>
      // （博客列表/聚合页/问答页多篇回答），说明它是个容器而非单篇正文，跳过
      if (sel === "article") {
        const innerArticles = el.querySelectorAll("article");
        if (innerArticles.length > 1) continue;
      }
      return anchorToHeading(el, doc);
    }

    // 4. 打分算法
    const scored = pickByScore(doc);
    if (scored) return scored;

    // 5. 最终回退：main 或 body
    return doc.querySelector("main") || doc.body;
  }

  global.CleanReadability = {
    findArticle, scoreElement,
    SITE_RULES, DOC_FRAMEWORK_SELECTORS, GENERIC_SELECTORS
  };
})(typeof window !== "undefined" ? window : this);
