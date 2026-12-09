# 用户设置迁移至 chrome.storage.local

原有字号/宽度偏好存于 localStorage，按域名隔离——换个网站即丢失。翻译设置（引擎、API Key、目标语言、自动翻译）若同样入 localStorage 则是硬伤：每个网站都得重新配置 Key。决定：翻译设置新增即存 `chrome.storage.local`，字号/宽度一并迁移过去（语义从「按站点」变为「全局」）。选 `local` 而非 `sync`：API Key 只留本机，不进入 Chrome 账号云同步数据。实现时需保留 localStorage → chrome.storage 的读取迁移，兼容旧用户的字号/宽度偏好。
