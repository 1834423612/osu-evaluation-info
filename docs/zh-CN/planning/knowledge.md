# 规划中的学术资料

[English](../../planning/knowledge.md) · [规划指南](guide.md) · [参考版本](reference.md) · [测试](../testing.md)

## 哪些资料能影响建议

补充资料默认关闭。用户主动启用后，已审核的样例可以在同等条件下调整课程顺序，明确的每周小时数可以帮助比较同学期同一课程的班次。资料冲突会提示复核。请先核对官方出处和适用日期。这些信号不能授予学分、确认录取、占用名额或保证没有考试。服务不可用或返回版本混杂时，规划保留基础结果。

公开读取同时绑定参考版本、课程目录发布版本和当前资料发布版本。专业代码、版本、方向、适用人群、学术层级、校区、要求学期和目标学期须全部匹配。生效区间包含起始学期，不含结束学期。`all` 仅匹配同样登记为 `all` 的值。历史版本、其他班次、冲突、已撤回或不完整的规则不能自动生效。检索词仅限学术词典，课程筛选保留小数点及后缀。

当成功记录与撤回或受限记录的时间相同时，撤回或受限记录优先。发布和查询时，系统都会将已审快照编号和内容哈希与该班次的最新大纲核对。大纲更新后，系统会隐藏旧的每周负担，直到新证据通过审核。仅恢复规划库仍可核验历史发布版本。缺少匹配的大纲归档时，每周负担保持隐藏。

[校学术事务办公室目录](https://oaa.osu.edu/about-office/campuses-and-colleges) 提供六个校区和 15 个学院的官方入口。优先复核 Columbus（COL），随后为 Lima（LMA）、Mansfield（MNS）、Marion（MRN）、Newark（NWK）和 CFAES Wooster（WST）。已有本科专业索引按 14 个类别分组，分组名称可能与正式学院名称不同。只有资料明确确认某一专业、版本和规则适用于该校区后，才能消除对应缺口。

## 离线重放

在 Linux 或 WSL 仓库根目录使用 Node 24、锁文件指定的依赖和 Python 3。下列命令分别在仓库外生成报告，已有文件不会被覆盖。

```sh
REPORT_DIR="$(mktemp -d)"
node scripts/planning/knowledge/audit.mjs --offline --fixtures tests/planning/knowledge --out "$REPORT_DIR/audit"
node scripts/planning/knowledge/rehearse.mjs --local-ephemeral --out "$REPORT_DIR/restore"
pnpm planning:refresh --offline --source-id fisher-core --out "$REPORT_DIR/fisher"
node --test tests/planning/knowledge-rules.test.mjs tests/planning/knowledge.integration.test.mjs tests/syllabus/workload.test.mjs
python3 -m unittest discover -s tests/planning -p 'test_*.py'
```

审计读取仓库内的公开索引和合成样本。可用 `--college Business` 或 `--source-id fisher-core` 筛选来源。覆盖表按校区记录缺口。网址总数包含待核线索，名称相似、旧版网页、已登记链接或样例课表都不足以批准一条规则。合成语法测试覆盖课程成员、且、或、最低门数和精确门数。日期、脚注、先修、成绩、学分门槛、扫描件和复杂布局含义不明时需人工复核。该基准无法估计真实院系资料的准确率。

恢复演练使用两个内存 PGlite 实例，检查归档摘要、解析器修订、独立审核、冲突、去重、班次身份、发布失败、回滚和证据损坏。独立 PostgreSQL 18 验证还需要同版本的 `pg_dump` 与 `pg_restore`。请使用非 root 用户并留出临时磁盘和本地回环端口。可选测试创建临时集群，验证两个发布者并将单独的规划 schema 还原到另一数据库。结束后停止服务并清理测试目录。

```sh
KNOWLEDGE_PG18_TEST=1 node --test tests/planning/knowledge-postgres.test.mjs
```

## 采集与审核边界

原有刷新命令未带 `--apply` 时仅打印计划。实际采集需另获授权。以下示例均不发起请求。

```sh
pnpm planning:refresh --discovery --source-id aerospace-curriculum --limit 1 --request-budget 4 --delay 2 --auto-retry
pnpm planning:refresh --college Engineering --request-budget 8
```

局部抓取只更新缓存，不替换完整目录或写入归档。发现流程使用种子清单，已检查样本使用单独的登记清单。两者都检查 robots 和逐跳重定向，同一主机共享至少两秒的请求间隔，单份资料上限为 8 MiB。只有明确登记的 Word 附件可进入样本流程。发现流程指定 `--auto-retry` 时可对临时失败重试一次。请求预算含 robots 和重定向。304 只有在缓存正文的摘要匹配时才可复用。来源暂时不可用时分别保留上次成功和最近待处理的尝试。缺失正文登记为缺口。系统不会自动启动定时采集。

在 `data/planning/academic-sources.json` 维护人工登记的对应关系，机器生成结果单独输出。默认策略不增加采集、归档或展示许可。每次审核只适用于指定规则及其来源、解析器、原文位置和适用范围，换版后须重新审核。课程大纲特征只取自身份完全匹配的归档净化版本。明确肯定、明确否定和未提及分别处理。未知偏好使用中性代价并保留覆盖度和区间。个人成绩、修课历史和报告原文不进入公开读取接口。

## 发布核验与恢复

增量表只用于 `osu_planning_dev`。本地规划数据库初始化时创建证据表，保留全部版本和启用记录。规划备份包含大纲特征值和版本身份。净化后的大纲原文仍在独立的大纲归档中，重新提取时应保留两份备份。恢复演练会先检查公开原文和证据位置是否完整。

内部读取接口 `GET /api/planning/knowledge` 仅在指定 `PLANNING_KNOWLEDGE_READ=1` 且使用隔离开发 schema 时开放。未经审核的资料应保持关闭。仅在旧修订号匹配时切换当前版本。回退时，参考版本和课程目录发布版本均须兼容，否则关闭补充资料。过期预览需要重新读取。恢复不会修改个人规划或实时余位。

### 证据边界

已核实的公开负荷可辅助比较同等可行的班次。教师身份、日期或评价工具不清时不使用评价信号。不能靠课程均分或同名推定任课教师。历史开课只读已发布的快照，按校区、学籍类别和季节区分。少一次发布只表示缺证，不能据此认定停开或可注册。顾问问题只引用允许公开的依据和所选方案中的课程标识，缺少来源时保留待核状态。
