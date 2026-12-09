# 运行时授权采用扩展授权页（grant.html）模式

ADR-0001 决定用 `optional_host_permissions` + 「首次使用引擎时以用户手势按需申请」，但当时的机制假设——在内容脚本的点击处理器里调 `chrome.permissions.request`——不成立：**`chrome.permissions` API 不暴露给内容脚本**（仅扩展页面可用），而后台 service worker 没有用户手势。结果是静默跳过授权 → 后台 fetch 无 host 权限被 CORS 拦截 → 所有段落翻译失败，且无任何提示。决定：内容脚本只向后台发两条消息（`CLEAN_READ_CHECK_PERMISSIONS` 查询是否已授权、`CLEAN_READ_OPEN_GRANT` 请求打开授权页）；后台用 `chrome.tabs.create` 打开扩展页面 `grant.html`，用户在授权页里真实点击「授权并继续翻译」——扩展页面里的点击是合法用户手势，`chrome.permissions.request` 在此发起；成功后授权页通知原标签页（`CLEAN_READ_PERMISSION_GRANTED`）自动续翻并自毁。自动翻译路径同样受益（手势发生在授权页内，与触发方无关）。教训：涉及权限申请的流程，其「用户手势」必须落在扩展页面里，内容脚本只能做探测与转介。

## Consequences

- 首次翻译会新开一个标签页（授权页），授权后自动关闭并续翻——比浏览器原生弹框多一次页面跳转，但这是内容脚本场景下唯一可靠的申请路径
- 拒绝授权时授权页显示未授权提示，可重试；原文章页保持未翻译状态并提示原因
