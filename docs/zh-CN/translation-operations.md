# 翻译节点状态与运维

[English](../translation-operations.md) · 简体中文 · [翻译行为](translation.md)

通过 `pnpm translation:status` 或 `osu_translation.v_provider_status` 检查。历史失败、当前健康与当前准入分开表示。服务端调用 Bilibili 35B／9B 和已配置 NAS Ollama；Google 由浏览器直连。

## 初始化或升级

升级前备份整个 `osu_translation` schema，包括表、约束与视图。使用受保护的 PostgreSQL 连接环境变量与私有备份存储，不把连接串放入命令参数或报告。检查归档可读性，并在隔离数据库试恢复。[账号备份](user-data.md#部署前备份数据库)属于另一数据域，不能替代此备份。

```sh
pnpm db:translation:init
pnpm translation:status --json
```

初始化可重复、采用增量结构变更，但会写 schema；部署新适配器前显式执行。它升级已有提供方／来源 CHECK 约束以接受两个 Bilibili 模型，保留旧状态与用量，并创建学术术语记录。网站部署不会自动迁移数据库。翻译域备份与恢复必须包含 `academic_glossary`。

## 数据职责

| 表 | 用途 | 路由权限 |
| --- | --- | --- |
| `provider_nodes` | 执行位置、启用、超时、并发与冷却 | 服务端配置；浏览器行仅描述客户端策略 |
| `provider_state` | 各服务端节点健康、失败串、重试、结果和代数 | 共享当前状态 |
| `provider_attempts` | 真实调用、探测、结果、耗时和过期租约 | 活租约限制并发 |
| `provider_transitions` | 状态变化、原因与运维来源 | 只用于审计 |
| `browser_provider_state` | 匿名页面会话最近报告 | 只供观测 |
| `usage_daily` | 带服务端／浏览器／应用来源的汇总 | 不作为健康状态 |
| `daily_usage` | 标记 `legacy_unknown` 的旧汇总 | 保留，不再写入 |
| `academic_glossary` | 一条版本化 JSONB 大学术语记录 | 模型语境与缓存版本 |

状态／用量表不含任意原文、译文、提示词、IP、账号、模型 URL 或 Access 凭据。配置使用不可逆指纹，CLI 隐藏指纹与凭据。术语表为刻意公开的配置，不得放入私有内容。

## 健康与准入

| 健康状态 | 含义与下一步 |
| --- | --- |
| `unconfigured` | 补齐有效配置，再重启或显式同步 |
| `disabled` | 人工停用；用 `enable` 恢复 |
| `unknown` | 允许一个验证请求 |
| `healthy` | 使用已配置并发 |
| `degraded` | 响应慢或首次普通失败；暂时分流后探测 |
| `cooldown` | 等待 `next_retry_at` 后允许一个探测 |
| `recovering` | 一个探测执行中，其他任务分流 |
| `per_device` | Google 由每个浏览器独立控制 |

`bilibili-35b`、`bilibili-9b`、`ollama` 各自独立状态、许可与冷却。通常按 `unknown → recovering → healthy` 恢复。失败探测始终可重试，退避最多五分钟；成功探测清除当前等待和连续失败但保留历史。超过五分钟的健康需要新单探测。缓存命中不是探测。

`availability` 表示当下可执行情况：`ready`、`ready_to_probe`、`waiting_retry`、`busy`、`disabled`、`unconfigured`、`per_device`。冷却过期无需后台写入就可显示 `ready_to_probe`。报告时间为 UTC。HTTP 429 遵从有界上游 `Retry-After`，某节点冷却不阻止其他可用节点。

PostgreSQL 短事务和行锁跨进程分配服务端槽位，推理在事务外。过期租约回收并记录为 `expired`，旧代结果不能覆盖当前状态或缓存。已启动调用在完成或租约过期前保留槽位，计入 `draining_requests`。并发晚成功不能清除更新的失败冷却。

已配置数据库不可用时暂停服务端准入，浏览器仍可尝试 Google。无数据库时为进程内协调。请求或显式探测触发恢复，无轮询守护进程。

## 命令

```sh
pnpm translation:status
pnpm translation:status --json
pnpm translation:manage attempts bilibili-35b
pnpm translation:manage history bilibili-9b
pnpm translation:manage retry bilibili-35b
pnpm translation:manage probe bilibili-35b
pnpm translation:manage sync-config bilibili-35b
pnpm translation:manage disable bilibili-9b
pnpm translation:manage enable bilibili-9b
pnpm translation:manage configure bilibili-35b --timeout-ms 5000 --slow-ms 4000 --cooldown-ms 30000 --concurrency 2
pnpm translation:manage attempts ollama
```

`status`、`attempts`、`history` 只检查元数据，`attempts` 显示最近 30 次调用。`retry`、`enable`、`disable`、`configure` 修改状态／策略；`probe` 发一次真实外部模型请求。`sync-config` 显式替换当前 shell 配置指纹，之后重启全部网站进程。只读和普通状态命令不会隐式登记 shell 凭据，探测要求指纹一致。

策略范围：超时 500–8000 ms、慢阈值 250–8000 ms、冷却 1000–300000 ms、并发 1–8。环境默认：35B 5000/4000 ms、9B 4000/3500 ms，两者并发 2、冷却 30000 ms；NAS 6000/2500 ms、并发 1、冷却 30000 ms。初始环境变量见[翻译配置](translation.md#服务端节点与配置)。登记后数据库策略跨重启保留，用 `configure` 修改。Bilibili 地址／模型固定，NAS 地址／模型／凭据仍由环境管理。`BILIBILI_TRANSLATION_ENABLED=false` 禁用两项 Bilibili 适配器。

配置、启停与重试变更推进 `generation`，隔离旧准入／结果并记来源。旧配置工作进程需重启。Google 没有全局重试／禁用开关，每设备自行探测冷却；浏览器序列号拒绝重复与乱序报告，不能控制另一设备。

## Academic glossary

`osu_translation.academic_glossary` 只有 `id='university'` 一条记录，含修订号、JSONB `entries` 与更新时间。修订 0 使用内置术语，版本为 `academic-v1:REVISION`。公开 `GET /api/translate/glossary` 只读快照，没有公开 HTTP 写接口。

```sh
node scripts/translation/glossary.mjs seed > academic-glossary.json
node --env-file-if-exists=.env.local scripts/translation/glossary.mjs show > academic-glossary.json
# 编辑本地 entries，保留导出的 revision。
node scripts/translation/glossary.mjs validate academic-glossary.json
node --env-file-if-exists=.env.local scripts/translation/glossary.mjs apply academic-glossary.json
```

`seed` 只输出内置修订 0，不写入或覆盖现有数据库。已有安装从 `show` 开始。`show` 只读；`seed` 与 `validate` 无需数据库，`show` 与 `apply` 需要 `DATABASE_URL`。CLI 只读本地文件，不下载输入。

文件含导出 `revision` 与 1–128 项 `entries`。每项只允许 `en`、`zh`、可选 `note`，两种术语非空且各最多 80 字符，备注最多 240。术语／备注必须单行，拒绝控制字符与标记分隔符，英文术语忽略大小写后唯一。序列化条目最多 32 KiB，输入文件另允许 2048 字节快照元数据。

`apply` 先验证完整替换内容，再按导出修订条件执行一次原子更新并递增版本。旧修订失败不产生部分写入；重新导出、协调修改、验证后重试。服务端／浏览器缓存身份包含版本与语境，重新显示缓存强制检查版本；元数据失败保留最近有效快照，普通检查复用最多 15 秒。修改由请求触发发现，不是即时推送。

## 视图与保留

```sql
SELECT provider,execution,health,reason,availability,active_requests,
       consecutive_failures,next_retry_at,last_success_at,last_failure_kind
FROM osu_translation.v_provider_status ORDER BY priority;
SELECT * FROM osu_translation.v_daily_attempts ORDER BY day DESC;
SELECT * FROM osu_translation.v_daily_routing ORDER BY day DESC;
SELECT id,revision,updated_at FROM osu_translation.academic_glossary;
```

`v_daily_attempts` 区分真实报告调用和 cache、shared、busy、circuit 路由决定。旧数据仍为 `legacy_unknown`，不猜测执行位置。Google 观测覆盖最近 30 分钟，不是全局服务测量。

请求触发维护保留调用 30 天、转换／计数 90 天、匿名浏览器观测一天。`TRANSLATION_USAGE_ENABLED=false` 关闭历史汇总，不关闭必要状态／审计或术语读取。术语配置持久保存并纳入域备份。

失败种类有 `auth`、`rate_limit`、`network`、`http`、`invalid_response`、`timeout`、`lease_expired`。NAS Access 认证需检查两项凭据变量与 Service Auth 策略；重定向、HTML 登录页均算失败。Access 通过后的 Tunnel 502 指向连接器至 Ollama 连通性。诊断中不公开凭据或原始正文。
