# 按需翻译

[English](../translation.md) · 简体中文 · [节点运维](translation-operations.md)

翻译在读者请求时于现有 Next.js 应用中启动，无需独立进程或健康轮询任务。有效译文返回前保留原文；失败时仍可阅读。支持英文和简体中文，`zh` 规范化为 `zh-CN`。学术正文根据内容判断翻译方向。

公开评论译至读者当前的界面语言。本机识别会降低课号、链接、缩写、成绩等对判断的影响。浏览器已具备语言识别模型时可进一步校正，不主动下载模型。识别为其他语言时显示手动翻译入口，同语言或没有正文的消息保留原状。过短或多语混合的评论可能误判。即使开启学术内容自动翻译，评论也只会在点击后翻译。本机翻译不支持的语种需主动选择兼容的服务端模型。隔离开发环境可使用完全匹配的双语演示译文，无需向外部服务发请求。

## 路由与模型选择

```text
自动：已就绪的 Chrome 本机模型
      → Bilibili Index-Translate-35B-A3B
      → Bilibili Index-Translate-9B
      → kjch ai service（NAS Ollama）
      → 浏览器直连 Google
```

每个服务端请求先按顺序检查节点，再使用 Google。繁忙、禁用、冷却、未配置、结果无效或调用失败时转向下一可用节点；各提供方独立维护健康状态和租约。译文旁显示实际返回结果的提供方，选定 Bilibili 优先模型不代表最终一定由其返回。

| 菜单选项 | 行为 |
| --- | --- |
| 自动 | 已就绪本机模型优先，再按 35B → 9B → NAS → 浏览器 Google 回退 |
| 本机运行 | 只用 Chrome Translator API，下载模型需同意 |
| Index-Translate-35B-A3B | 35B 优先，再按 9B → NAS → 浏览器 Google 回退；注明 Bilibili · 故障时自动切换 |
| Index-Translate-9B | 9B 优先，再按 35B → NAS → 浏览器 Google 回退；注明 Bilibili · 故障时自动切换 |
| kjch ai service | 只用 NAS，使用有限队列，不回退 Google |
| Google 翻译 | 只尝试三个浏览器直连 Google 端点 |

模型、自动翻译与双语／替换显示是相互独立的本机偏好。Google 按设备健康状态依次尝试 `dict-chrome-ex`、`clients5`、`gtx`。本站服务端不代理 Google 正文或结果；浏览器省略凭据与 referrer，并以固定白名单验证端点元数据。Google 端点没有正式稳定性保证，CORS 与可用性可能变化。

## 服务端节点与配置

Bilibili 使用固定地址 `https://index-translate.bilibili.com/v1/chat/completions` 和模型名 `Index-Translate-35B-A3B`、`Index-Translate-9B`。请求采用非流式 chat、温度 0、4096 token 上限、`enable_thinking: false`，不配置 Bilibili 密钥。`BILIBILI_TRANSLATION_ENABLED=false` 关闭两个节点，浏览器输入不能指定地址或模型名。

| 策略 | 35B 默认值 | 9B 默认值 | 范围 |
| --- | ---: | ---: | --- |
| `BILIBILI_TRANSLATION_TIMEOUT_MS` | 5000 ms | 4000 ms | 500–8000 ms |
| `BILIBILI_TRANSLATION_SLOW_MS` | 4000 ms | 3500 ms | 250–8000 ms |
| `BILIBILI_TRANSLATION_MAX_CONCURRENCY` | 2 | 2 | 每节点 1–8 |
| `BILIBILI_TRANSLATION_COOLDOWN_MS` | 30000 ms | 30000 ms | 1000–300000 ms |

无效的可选策略值回退默认值。首次登记后调度设置由数据库管理，仅更改 shell 不会替换已存策略，见[节点运维](translation-operations.md)。

NAS 只在服务端配置，之后重启应用：

```ini
KJCH_AI_SERVICES_API_URL=https://YOUR_NAS_ORIGIN
KJCH_AI_SERVICES_CF_CLIENT_ID=YOUR_SERVICE_TOKEN_ID
KJCH_AI_SERVICES_CF_CLIENT_SECRET=YOUR_SERVICE_TOKEN_SECRET
KJCH_AI_SERVICES_MODEL=HY-MT1.5-1.8B-GGUF:Q4_K_M
```

适配器只追加一次 `/api/generate`，使用 Ollama 实际登记名而非 GGUF 文件名。无 Access 的端点可同时省略两项凭据；只配置一项会禁用 NAS。凭据只附在服务端 NAS 请求中。拒绝重定向，避免将 Cloudflare 登录页当作模型结果；认证失败时检查 Access Service Auth 策略。Ollama 结果必须有 `done: true`、有效 `response` 且未因长度截断。

NAS 默认超时 6000 ms、慢阈值 2500 ms、并发 1、冷却 30000 ms。`KJCH_AI_SERVICES_TIMEOUT_MS`、`KJCH_AI_SERVICES_SLOW_MS`、`KJCH_AI_SERVICES_MAX_CONCURRENCY`、`KJCH_AI_SERVICES_COOLDOWN_MS` 的边界与上表相同。

## 学术语境与术语表

服务端模型提示词明确美国大学课程、教学评价和大纲语境。可选的条目 `context` 含 `kind`（`course`、`syllabus`、`student-review`）及各不超过 160 字符的可选 `course`／`term`。语境、术语和原文均编码为数据，不授予原文中的指令执行权。提示词保留课程代码、分数、日期、网址与段落，并区分课程加分与学分。

共享术语表位于现有翻译域 `osu_translation.academic_glossary`，只有 `id='university'` 一条记录，内容为 JSONB 并带单调递增修订号。修订 0 使用内置大学术语，例如 `extra credit` 为额外加分，`credit hours` 为学分。每次模型请求最多附加 16 个匹配术语，不会无差别发送全表。

`GET /api/translate/glossary` 为公开只读接口，以 `no-store` 返回带版本的术语快照，不得放入私有记录或凭据。运维人员通过[术语表命令](translation-operations.md#academic-glossary)导出、验证并原子替换本地 JSON。

服务端和浏览器译文缓存身份都包含术语版本与语境。浏览器元数据刷新有界且合并并发，普通读取复用 15 秒内检查。重新显示已有缓存译文会强制检查版本，避免术语更新后静默沿用旧结果。元数据失败时保留最近有效快照或内置修订 0。这是请求触发刷新，不是推送或后台轮询。本机模型已就绪时不会等待在线术语元数据才启动。

## 健康、负载与重试

服务端为 `bilibili-35b`、`bilibili-9b`、`ollama` 分别保存配置指纹、健康状态、调用／租约和转换历史。初次、过期观测或冷却到期允许一个恢复探测；成功探测清除连续失败，历史失败仍保留。只有人工禁用会使已配置节点无限期停用。冷却上限五分钟，HTTP 429 尊重有界 `Retry-After`。

PostgreSQL 短事务跨应用进程分配许可，推理在事务外执行。过期租约会回收，旧代结果不能覆盖现有健康或缓存。已配置数据库不可用时暂停服务端节点准入，浏览器 Google 仍可使用；无数据库安装在内存中运行同样状态机。译文缓存与 HTTP 限额仍为进程级：32 个唯一等待任务、512 条服务端缓存、2048 个限流键、每客户端每分钟 30 条文本。

手动 NAS 使用一个设备通道与每服务端进程最多 32 个等待项的 FIFO 队列，等待上限 30 秒。等待／溢出不算节点失败。成功但慢的 NAS 可继续串行手动调用，自动模式在慢冷却时分流；真实失败冷却、禁用、未配置在两种模式下都生效。全部 Google 失败时，自动任务可再加入 NAS 队列。

Google 健康只属于当前设备，各端点独立租约、每次 2.5 秒超时和有限冷却。可读 `Retry-After` 上限 60 秒；瞬态错误从五秒冷却增长至最多 40 秒。匿名递增序列报告仅供观测，不能禁用其他用户节点或改变服务端路由。CSP 需允许 `https://translate.googleapis.com`、`https://clients5.google.com`。

## HTTP 契约

`POST /api/translate` 保留版本 1 批量和旧单文本契约。每批最多八项、输入总计 12000 字符；每项 ID 唯一、原文最多 4000 字符、目标受支持。请求体上限 48 KiB、读取期限三秒；上游体 64 KiB、译文 8000 字符；浏览器规范化响应 256 KiB。服务端节点链推理期限 16 秒。浏览器普通路由最多等 20 秒，手动 NAS 最多 51 秒，含排队和传输余量。

```json
{
  "items": [{
    "id": "review-1",
    "text": "Extra credit is available during office hours.",
    "target": "zh-CN",
    "context": { "kind": "student-review", "course": "MATH 1131" }
  }],
  "mode": "auto"
}
```

`mode` 接受 `auto`、`bilibili-35b`、`bilibili-9b`、`ollama`，未知值为 400。`ollama` 对各项独立排队。成功结果包含 `id`、`target`、`status: "translated"`、`translation`、实际 `provider`、`cache`（`miss`／`hit`／`shared`）及 `durationMs`。不可用结果含身份、`status: "unavailable"`、耗时与有界重试提示。批量响应还含固定公开 Google 回退元数据；Google 译文留在浏览器。

单项失败仍返回批量 HTTP 200；请求无效为 400，限流 429 且 `Retry-After: 60`，异常为 503。响应使用 `Cache-Control: no-store`。旧 `{ "text": "Hello", "target": "zh-CN" }` 仍返回原有 `translation` 字段，或通用 503 与回退元数据。上游逐条翻译，不要求模型重建批量 JSON。

## 浏览器行为与首次引导

Chrome 先检查模型是否就绪，不自动下载。需下载时通过复用对话框取得同意。下载前无可靠大小，只在提供真实字节总数时显示体积，规范化进度显示百分比。下载期限三分钟且可取消，已就绪模型翻译期限 12 秒。自动模式下本机拒绝、无效或超时结果允许在线回退。

自动正文翻译只处理可见片段，最多四项并发；预览和详情共享相同任务，等待显示排队标签。所有使用者都无关后才取消任务，手动详情请求可在预览滚出屏幕后继续。成功调度缓存 30 秒到期，让新请求重新考虑恢复的节点。失败自动片段从五秒到五分钟退避，并遵从更长节点提示；手动点击可立即重试，片段变化重置退避。可见性变化保留剩余等待，关闭自动或卸载取消计时。Chrome 专用模式缺少 API 时不自动重试。

词云自动翻译独立选择，存于 `course-atlas:translation-word-cloud-auto:v1`，缺失、无效、旧偏好默认关闭；手动翻译独立可用。双语／替换显示保留空白与段落。

非英文界面在滚动稳定后，于可见翻译控件旁显示首次引导。手动成功翻译才进入设置步骤，自动和失败请求不推进。卡片跟随同一控件，离屏后停靠，滚动不改变步骤。设置说明自动、显示、模型和词云真实控件。外部点击、Escape、关闭详情和快速切换保留进度。只有完成或跳过结束引导，前 350 ms 忽略携带／重复点击。进度存于 `course-atlas:translation-guide:v1`，跨标签同步，存储阻止时使用会话状态；支持嵌套抽屉、键盘与减少动态效果，不替用户修改偏好。

## 存储与验证

健康与用量记录只含元数据，不保存任意原文、提示词、译文、凭据、IP 或账号。刻意公开的学术术语表是单独配置。`TRANSLATION_USAGE_ENABLED=false` 关闭汇总收集但保留必要状态与审计。调用保留 30 天，转换／计数 90 天，匿名浏览器观测一天。译文仅进程缓存，不创建持久预译课程库。

```sh
node --test --test-isolation=none tests/translation/*.test.mjs
TRANSLATION_DATABASE_TEST=1 node --env-file-if-exists=.env.local --test --test-isolation=none tests/translation/provider-state.integration.test.mjs tests/translation/translation-usage.integration.test.mjs
BILIBILI_TRANSLATION_TEST=1 node --test tests/translation/bilibili-api.integration.test.mjs
```

数据库选择测试创建临时隔离 schema。Bilibili 选择测试向两个固定模型发真实外部请求，发送合成文本。本机下载同意、引导、优先模型回退、术语刷新等浏览器检查需运行测试应用并安装 Playwright，见[测试说明](testing.md)。命令说明待执行检查，不代表某次部署已经通过。
