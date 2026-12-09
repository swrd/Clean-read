# 移除微软免费翻译引擎

微软免费翻译的两条端点在 2026-11 实测均已失效：`api.edge.microsoft.com` DNS 已注销；`edge.microsoft.com/translate/auth` 对浏览器请求（带/不带 Origin）一律返回 404/空响应——仅存的可用响应来自第三方抓取服务的陈旧缓存（JWT `exp` 已过期 5 个月，两次请求返回逐字节相同的 token 证明是缓存）。沉浸式翻译保留的「微软翻译」选项极可能经其自家中转服务器实现，本地扩展无中转无法复刻。决定：v1.0.35 起从引擎列表移除微软引擎（background 的 `transMicrosoft`、目标语言码表、授权 origin、设置浮层选项一并删除）；已在设置中选中微软的老用户自动回落到谷歌引擎。免费翻译由谷歌引擎（默认）+ DeepL 免费档 + 免费 LLM 路线（Google AI Studio 免费档 / 硅基流动免费模型，配置指南内置于设置浮层）覆盖。若微软未来恢复开放端点，按 `transHandle` 现有分派结构可低成本加回。

## Considered Options

- 保留微软选项并接入 Bing 网页版（`ttranslatev3`）：实测页面已不再内嵌 token，请求一律返回 statusCode 205，不可行（否决）
- 接入有道/腾讯/百度网页接口：需复刻网页签名，同为爬虫级接口，稳定性不可控（否决）
- 移除引擎，免费需求由谷歌/DeepL/免费 LLM 覆盖（采纳）
