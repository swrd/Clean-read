# 翻译功能采用 optional_host_permissions 运行时授权

翻译需要向第三方服务（谷歌翻译接口、DeepL、用户自定义 LLM 端点）发起跨域请求，而本扩展的安装权限刻意保持极简（仅 `activeTab` + `scripting`，零 `host_permissions`）。决定：不新增任何安装时 `host_permissions`，改用 `optional_host_permissions`，在用户首次使用对应引擎时以用户手势按需申请对应源（origin）——首次点翻译申请 `translate.googleapis.com`，配置 DeepL 或自定义 LLM 端点时再申请对应域名。原因：保持安装/更新零新增权限警告的产品特色；且自定义 LLM 端点在发布时无法枚举，运行时申请是唯一可行解。代价：首次使用各引擎时多一次授权弹窗；翻译请求须经 background service worker 发出（MV3 内容脚本跨域请求的标准做法）。

## Considered Options

- 安装时声明已知翻译域名集合：商店页新增权限警告劝退用户，且覆盖不了用户自定义 LLM 端点（否决）
- optional_host_permissions + 按需申请（采纳）
