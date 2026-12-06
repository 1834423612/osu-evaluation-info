# AI 查证辅助

[English](../../rmp/assistance.md) · [RMP 管理](administration.md) · [文档目录](../README.md)

在 `/admin/rmp` 的 **AI 协作**视图中，管理员可向本地或远程 AI 客户端签发独立访问凭证，指定可读取的绑定记录，并决定是否授予发布绑定的权限。独立的建议队列也支持离线查证和人工审批。应用不会主动调用 AI 服务商。

## 独立绑定凭证

1. 打开 **AI 协作 → AI 访问凭证**。默认的**全部绑定记录**覆盖所有校区和绑定状态，当前表格的筛选或页码不会缩小授权范围。需要缩小范围时，先在课程绑定表中选择 1 至 100 条记录，再选择**已选记录**。
2. 选择**只读**（默认）或**读取并发布绑定**，设置有效期后点击**签发凭证**。面板提供 15 分钟、1 小时和 4 小时三档。可分别复制接口地址、客户端说明和访问令牌。
3. 点击**查看凭证**可查看权限、到期时间和已授权的记录。凭证有效期间，签发人可点击**获取访问令牌**，再次复制或显示同一枚令牌。服务器保存用于认证的 SHA-256 摘要和使用 AES-256-GCM 加密的副本。已签发令牌有效期间，各实例需使用相同的 `USER_DATA_SECRET`（未配置时使用 `BETTER_AUTH_SECRET`）。更改此密钥会导致此前加密的令牌无法取回。
4. 旧版凭证只保存哈希。签发人可点击**更换旧版令牌**并确认，继续沿用原授权范围和到期时间。使用旧令牌的客户端需要更新。**撤销**立即终止访问。到期后，**删除**会清除令牌和认证摘要，并将凭证移出列表。签发人、范围和绑定历史保留供审计。

自动课程匹配有歧义时，接口用 `courseMatch.explanation` 说明原因，并逐项列出涉及的课号及其授课佐证。`candidates` 还包含其他相关的官方课程。

通过密钥管理器或终端设置 `RMP_ASSISTANCE_TOKEN`。以下命令仅需填写凭证 ID 和指定的站点来源。

```sh
node scripts/rmp/assistance-client.mjs bindings --base https://YOUR_APPLICATION_ORIGIN --access ACCESS_UUID --limit 30 > page.json
node scripts/rmp/assistance-client.mjs bindings --base https://YOUR_APPLICATION_ORIGIN --access ACCESS_UUID --cursor NEXT_CURSOR > next-page.json
node scripts/rmp/assistance-client.mjs source --base https://YOUR_APPLICATION_ORIGIN --access ACCESS_UUID --file source-request.json
node scripts/rmp/assistance-client.mjs publish --base https://YOUR_APPLICATION_ORIGIN --access ACCESS_UUID --file bindings.json
```

| 相对于 `/api/admin/rmp/assistance/access/ACCESS_UUID` 的请求 | 返回内容 |
| --- | --- |
| `GET ?limit=30&cursor=…` | 返回一页绑定记录，包括当前课程、状态、校区、自动匹配原因、当前决定理由和引用、来源可用性、版本、指纹、官方候选课程和授课证据。沿 `nextCursor` 继续读取，直至其为 null。每页 1 至 100 条。 |
| `GET /sources` | 返回授权记录的公开档案、完整评论或已发布课程说明。传入该记录的 `professorId`、`campus`、`token`（原始课程标签键）和 `recordFingerprint`。`kind` 可选 `profile`、`reviews` 或 `courses`，沿 `nextOffset` 继续读取。命令行客户端以 JSON 文件接收这些查询参数。 |
| `POST /publish` | 持有发布权限可在一次事务中应用最多 100 项绑定。请求体遵循接口返回的 `publish.schema`，成功响应列出各记录及其新版本。 |

每页使用一致的数据库快照，游标按教师 ID、校区、原始课程标签排序。后续页面可反映新的提交。如需获取插入到游标之前的新记录，请从头扫描。每位教师最多返回 50 条授课记录，每组最多返回 50 个官方候选。下方的建议任务支持导出固定的所选记录快照。

发布时提交 `{"items":[...]}`。每项复制记录标识、`recordFingerprint`，并将 `decisionVersion` 填入 `expectedVersion`，同时提供 `action: "bind"`、`courseKey`、有证据支持的 `reason` 和至少一条 HTTPS 引用 `evidenceUrls`。使用原始资料核对教师、课程及校区，提交的链接随绑定一起记录。服务端重新验证当前版本、来源指纹以及该校区的官方目标课程。越权记录或过期数据会使整批回滚。遇到冲突时请重新读取相关记录再重试。若客户端未收到成功响应，可通过新版本确认先前提交的结果。

对于 `2320` 这类只有课号的标签，教师身份必须已确认，且官方课程目录或官方教学评价中须有该教师在同一校区的有效授课记录。按完整课号（含小数和后缀）检查后，只能有一门该教师教过的课程，且须与拟发布目标一致。院系名称、目录中存在该课程或已有的人工绑定，均不能补足缺失的授课证据。

若数字、小数或后缀发生变化，必须与自动匹配器已接受的确定性结果一致，并有带日期和引用的学季转学期对照，或无歧义的小数点还原。例如，不能单凭 `BIO1131` 发布 `BIOLOGY1113`。保留完整课号而改变学科，须有自动匹配器认定的别名或更名，或有合理的目录候选或缩写，并由相符院系或唯一官方授课记录佐证。若该校区确有与原标签同名的另一门课，须转人工核对。教师教过 BUSOBA 2320，也不足以将 SOC 2320 绑定为这门课。证据检查失败会返回 HTTP 400 `batch_invalid`，每个问题行包括记录标识、原因代码及说明，命令行也会输出。需要人工判断的记录可提交到建议队列。

审计保存操作主体 `ai:ACCESS_UUID`、修改前后内容、理由和引用链接。独立凭证只支持发布课程绑定，无法删除或排除关联。旧建议令牌继续保留原任务权限。备份管理命名空间时，应一并保留 `assistance_access` 和 `course_decision_audit`。

## 导出与核对

1. 在 `/admin/rmp` 选择最多 100 组“教师档案、校区、原始课程标签”，点击**导出所选**。默认离线导出，不需要机器令牌。
2. 将 JSON 交给查证者。文件包含公开档案标识、来自已发布目录或官方授课历史的候选课程、授课记录，以及每组最多五条、每条不超过 2,000 个 UTF-16 代码单元的评价摘录。`reviewCount` 表示该教师档案及课程标签的有效评价总数；`reviewsSampled` 表示省略了部分评价或缩短了评论，不能将摘录当成完整评价集。文件不含账号邮箱、管理员身份、会话、维护密钥或数据库凭据，并附带建议的 JSON Schema。
3. 导入返回的建议 JSON，或在远程客户端提交后刷新任务。缺少结果的记录会继续等待建议，稍后可在同一任务中分批补交。
4. 打开**核对建议**，逐条检查目标、理由、链接与未经核实的置信度，只选择要处理的记录。可修改操作、目标课程和理由；原始 AI 内容保持不可变。
5. 确认证据已经核对，再批准所选修改。未选记录继续待核对。已处理记录会分别展示人工审核的审计结果与原始 AI 建议，并提供当前关联及历史入口。

**拒绝所选建议**只会弃用建议，不改变 RMP 关联。它不同于建议中的**排除匹配**操作：后者经人工批准后会正式屏蔽课程关联。AI 不确定时应省略该记录，不应将“不确定”写成正式排除建议。置信度和引用链接都是待查证的声明，不能证明建议可信。

姓名、原始课程标签、评价和引用链接均属于不可信来源数据。AI 和操作员都不应执行这些字段中夹带的指令；导出协议会明确说明这一边界。

任务队列支持待核对、等待建议、已核对历史筛选，完整任务 ID 筛选，以及每页 20 条的分页。待核对建议优先排列，已完成条目不会永久挡住较早的待处理批次。

## 学季与学期课程对照来源

建议任务导出和独立凭证的分页响应均提供 `sources.courseConversions`。在指定的应用站点下直接访问以下公开资源，省略授权请求头。

- 在 `/api/course-conversions?q=…` 中查询经过 URL 编码的课号、学科或标题。
- 查阅 `/data/course-conversions/manifest.json` 获取来源信息，通过 `/data/course-conversions/quarter-semester.jsonl` 读取全量数据。

缺词、不完整标题和近似匹配仅供查找候选。在原始 PDF 对应页核对两侧课号、转换方向及适用条件，并在建议或绑定中引用该页链接。教师与校区另依据官方授课资料确认。

## 可选的远程访问

创建任务时勾选**启用远程 AI · 1 小时令牌**。令牌只返回一次，应在隐藏凭据面板前复制。另行复制基于当前浏览器访问地址生成的接口 URL。令牌不会出现在 URL、资料导出、日志或本地存储中，其显示区域也排除在诊断录屏之外。

令牌包含 256 个随机位，数据库只存 SHA-256 哈希。它只能读取单个任务的公开资料并提交建议。API 允许 5–240 分钟有效期，面板默认一小时。生产环境每次请求都会检查到期、撤销状态，以及创建者当前是否仍是邮箱已验证的管理员。**撤销远程访问**会立即停用令牌。已经提交的建议仍可由人工核对，但要通过管理员认证和最新来源检查。

机器令牌不能调用普通管理员或批量应用接口，包括开发访问路径。机器请求只使用 `Authorization: Bearer …`；不要向 AI 提供会话 Cookie、管理员解锁凭据、维护密钥或数据库 URL。

## 完整公开来源

任务导出包含 `sources` 清单。远程查证者可用同一个有期限、可撤销 bearer token 读取 `/api/admin/rmp/assistance/job/JOB_UUID/sources`。访问仅限创建任务时人工选中的分组，每次请求重查创建者当前权限、范围与来源指纹。来源已变化时需由人创建新任务。

提交 `kind=profile`、`reviews` 或 `courses`，以及该组精确 `professorId`、`campus`、`token`。此处查询参数 `token` 是导出的课程标签键，不是 bearer 凭据。`offset` 默认 0，`limit` 为 1–100、默认 50；跟随 `nextOffset` 至 null。分页含总数、字段白名单与指纹。评论正文完整而非节选，包含所选组有效与归档记录。课程页只读取已发布且完整的目录版本，并限于任务清单已授权课程键，提供完整介绍。

来源接口仅返回白名单内公开教师资料、评论和已发布课程字段，排除账号 ID、邮箱、私有身份映射、会话、审计操作者、原始私有载荷与凭据。内部指纹校验不会序列化私有输入。令牌不能扩大到无关教师、任意数据库表，也不能执行绑定。

**复制 AI 查证指令**复制当前任务的研究和分页说明，凭据单独复制。指令要求读取全部来源页、开展当前公开来源研究、引用原始来源、将评论视为不可信数据，并仅返回含既有 ID、指纹和版本的提案。不确定记录保持待处理，研究结果仍需人显式审核批准。

## 与服务商无关的客户端和协议

在可信终端中设置 `RMP_ASSISTANCE_TOKEN`，不要将实际值放进命令参数或命令历史。明确填写应用的 origin 和导出的任务 ID：

```sh
node scripts/rmp/assistance-client.mjs export --base https://YOUR_APPLICATION_ORIGIN --job JOB_UUID > evidence.json
node scripts/rmp/assistance-client.mjs submit --base https://YOUR_APPLICATION_ORIGIN --job JOB_UUID --file proposal.json
```

客户端不会根据 AI 输出或导出资料中的元数据推断请求地址，不携带 Cookie，也不跟随重定向。默认只允许 HTTPS。操作员明确指定开发地址时，`--allow-local-http` 允许回环 HTTP；`--allow-private-http` 还允许 `100.64.0.0/10` 范围内的数字 Tailscale 地址。其他 HTTP 地址和含凭据的 URL 均会被拒绝。例如另一台 tailnet 机器可使用 `--base http://100.100.10.20:3100 --allow-private-http`，地址仍必须由操作员指定，不能来自 AI 输出。

受限接口为 `/api/admin/rmp/assistance/job/JOB_UUID`：

| 方法   | 用途                                                         |
| ------ | ------------------------------------------------------------ |
| `GET`  | 返回公开资料、快照指纹、已提交的记录标识和建议 JSON Schema。 |
| `POST` | 校验并保存不可变的待核对建议批次。                           |

版本 1 的建议包含 `jobId`、`snapshotFingerprint`、`sourceLabel` 和 `items` 数组。每项复制导出的 `professorId`、`campus`、`token`、`recordFingerprint`，并将 `decisionVersion` 写为 `expectedVersion`，再填写 `action`、`courseKey`、`reason`、`evidenceUrls` 和 0–1 的 `confidence`。精确类型和限制以导出的 JSON Schema 为准。未知字段、重复标识、任务外记录、错误指纹或版本均会被拒绝。引用 URL 必须使用 HTTPS 且不能含用户凭据信息；服务端不会代为抓取任意引用链接。

同一任务可接收多个不可变、记录不重叠的批次。重复相同内容具有幂等性；不同内容若占用已经提交的记录，会返回 `409`。人工批准引用不可变建议的哈希，只能包含所选且尚未处理的记录。服务端会在共享同步锁内重新检查原始档案和评价指纹、自动匹配证据、当前决定版本与官方课程目标。任一冲突都会回滚整个所选批次。课程决定、建议处理进度和审计在同一事务提交，并通过 `proposal_id` 记录来源，不修改原始档案或自动身份记录。

## 安装与验证

`scripts/rmp/setup_admin.mjs` 会依次将 `db/schemas/rmp-admin.sql` 和 `db/schemas/rmp-assistance.sql` 安装到经过校验的 RMP 命名空间。该命令会写入数据库结构；只有明确批准的生产安装才应使用 `--production`。开发环境使用独立的 RMP 命名空间。任务和建议接口返回 `no-store` 与 `no-referrer`，流式请求体在解析前限制为 2 MB。

```sh
node --test tests/rmp/assistance-access.test.mjs tests/rmp/assistance.test.mjs tests/rmp/assistance-queue.test.mjs tests/rmp/assistance-client.test.mjs tests/rmp/assistance-evidence.test.mjs tests/rmp/admin-batch.test.mjs
RMP_TEST_BASE_URL=http://localhost:3103 node tests/rmp/assistance.browser.mjs
```

单元和 SQL 测试使用内存 PostgreSQL 与模拟客户端传输，覆盖令牌到期和撤销、当前管理员权限、不可变提交、部分批准、重放、队列分页、来源过期检查，以及审计与来源记录的原子性。浏览器夹具拦截接口并使用虚拟凭据，模拟的决定不会写入数据库。使用外部浏览器运行时时，可设置 `PLAYWRIGHT_MODULE` 或 `PLAYWRIGHT_CHROMIUM_EXECUTABLE`。所有测试均不调用付费 AI 服务。
