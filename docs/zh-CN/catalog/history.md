# 公开开课历史

[English](../../catalog/history.md) · 简体中文

## 证据与归属

[OSU EARI](https://eari.osu.edu/course_enrollment.aspx) · [Grades LLC](https://grades.llc/terms) · [OSU / Grades LLC](https://foia.grades.llc/schools/osu/requests/c995479e)

2026-12-25 的 v2 数据覆盖 SU2012 到 AU2026 共 44 个学期。正式课程和班次由 Catalog 发布。评价只在当前有效来源下按班次计一次，二者均不用于推算历史注册人数。参见[归档策略](lifecycle.md)、[学业规划](../planning/degree-search.md)。双语方法页 `/methodology#offering-history` 给出各个申请及排除条件。

命名空间函数在本地选择 `osu_history_dev`，在生产选择 `osu_history`。发布计数、批次日志、文档元数据、班次扩展和哥伦布课程学期注册均独立于热表。数字文档标识仅在 PostgreSQL 或 Python 内使用。只为已补值的旧行保留回滚记录。经多方核实的标题带有历史版次和定位，不生成课程或开课结论。成绩仅指已公开班次的分布。A–E 与全部报告档位分别统计，空格、模板缺档和明确的零分别保留。禁止混入个人上传、按 GPA 排名、批量采集 Grades 或训练模型。

按班号和 STRM 定位，核对校区、学科、完整课号与可用的开课身份。EARI 优先使用次年正注册的第 15 天人数。规划排除晚于证据截止学期的回看报表。零注册、缺资料和取消三者有别。推断的 SP2020 纠正限于指定的第六份工作簿且原码为 1208。严格模式排除这些成绩。详见[测试说明](../testing.md)。

`POST /api/catalog/history` 接收至多 200 个公开课号和 48 KiB 请求。详情一次查询一门。卡片取摘要，详情按需取分布，规划批次绑定发布版本。历史投影缓存按连接池隔离且限制容量。命中缓存也会重查权限、归档头、有效评价和冲突。过去的启用状态无法重建，过往时间戳请求保守返回空结果。服务失败显示重试，规划沿用原求解器。构建时设置 `NEXT_PUBLIC_WAHO_STUDY_DISABLED=historyEvidence` 可停用规划历史依据。

## 学期制公报对照

历史库从 2012 夏季开始，只对照 2012–13 学年以后的学期制公报。参考[校档案馆](https://library.osu.edu/node/12471)和[2026–27 补充年册](https://hdl.handle.net/1811/107180)。按[复验说明](../../../tests/history/README.md)重建 `$WORK/semester` 的三份提取文件。2025–26 两份相同内容仅计一次。公报只提供历史课名和原文位置，具体校区是否开课仍须查学期记录。

先完成基础批次，再分别在每个目标上比对。程序在同一个只读事务内读取公开历史学期和已发布目录，在新的私有目录写出观测、现有标题、差异、统计与候选文件。核实目标、版次、差异和摘要后再使用下列写入命令。标题文件上限为 128 MiB，单行上限为 256 KiB。保留原始产物以便复验和回退。

```bash
pnpm history local compare-bulletins --input "$HISTORY_ZIP" --editions "$WORK/semester" --output "$WORK/audit"
sha256sum "$WORK/audit/titles.jsonl"
```

```bash
: "${APPROVED_SHA:?请设置核对后的标题文件摘要}"
args=(--input "$HISTORY_ZIP" --batch bulletin-2012-2026-r1 --editions "$WORK/semester" --titles "$WORK/audit/titles.jsonl" --titles-sha256 "$APPROVED_SHA")
pnpm history local dry-run "${args[@]}" --report "$WORK/bulletin-preview.json"
pnpm history local apply "${args[@]}"
pnpm history local verify "${args[@]}"
pnpm history local apply "${args[@]}"
```

导入后重新比对应为零新增。原批次复验仍须使用最初的候选文件。生产操作去掉 `local`，传入 `--production --target "$TARGET"`，先备份和迁移。迁移增加评价发布标记视图 `osu_history.evaluation_head`，迁移者需要读取 `osu_eval.ingest_run`，网站角色只需增加视图的 SELECT 权限。仅可撤销最新活动批次，本地命令为 `pnpm history local rollback --batch bulletin-2012-2026-r1`。重放原文件即可重新启用。

秋季和次年春季采用同一版。夏季、学科名称无法核实、层级不明、分校版本不一致、班次身份存疑或现行标题冲突均留待核对。学科只接受原名直接匹配，或同一版次分校课表能够一一对应的代码和原名。注册或成绩记录须有完整课号和索引正文依据才可补入年册标题。已有课表的记录继续核对行号、原件和版次。公报更新、缺件、关联冲突或目标库不同均可能需要重新比对。

## 查看记录与规划

搜索结果显示上一个有记录的学期。点开**历年记录**，选择校区、年份和季节，即可核对具体人数、来源及已公开成绩。学期图区分缺记录与零注册。数据与方法页集中说明来源政策和公开范围，课程条件按实际贡献提供原始文档链接。

**多学期排课**中的路线跟随转校设置变化。点击学期负荷柱可定位到对应学期，用前后箭头切换学期，点图表按钮可返回原柱并恢复键盘焦点。明细区分已知学分、预测及预留课时。即使学分总量达到目标，仍要核对资格和毕业要求。参考同季记录需主动开启，只在其他条件相当的可行预测之间择优。无法确认公开日期的记录不参加严格回测。

## 新建本地开发库

使用 Linux 或 WSL、Node 24、项目指定 pnpm、带 psycopg 3 的 Python 3.11+ 和 PostgreSQL 18 客户端工具。将 `HISTORY_ZIP` 设为外部完整包路径，`WORK` 设为仓库外已创建的私有目录。不叠加 v1 或精简包。ZIP 的 SHA-256 为 `b9fd1df984247c5f95501ec18edc1a184aa609145b7d4bbeaca828c1ad9d9ae0`。解压目录使用 SHA256SUMS 文件摘要。离线核验所有文件，不运行包内代码。使用本地启动器前先关闭开发服务。它只打开带标记的项目沙箱。结构或种子变更可能选中新一代数据库。

```sh
export HISTORY_PYTHON="$(command -v python3)"
pnpm history validate --input "$HISTORY_ZIP"
pnpm dev:db
pnpm history local migrate
pnpm history local dry-run --input "$HISTORY_ZIP" --batch osu-v2 --report "$WORK/preflight.json"
pnpm history local apply --input "$HISTORY_ZIP" --batch osu-v2
pnpm history local verify --input "$HISTORY_ZIP" --batch osu-v2
pnpm history local apply --input "$HISTORY_ZIP" --batch osu-v2
node tests/history/performance.pg18.mjs --local
pnpm dev
```

空历史域预期导入 8,510 条来源、110,208 个班次、182,852 条 EARI 记录。验证对 198,913 个课程学期和 58,222 组成绩进行双向差集和逐档比较。同批重跑不改事实。查看 Columbus 和 Mansfield 的 `ACCTMIS 2200`。停服后演练撤销与恢复。

```sh
pnpm history local rollback --batch osu-v2
pnpm history local apply --input "$HISTORY_ZIP" --batch osu-v2
pnpm history local verify --input "$HISTORY_ZIP" --batch osu-v2
```

标题补充参见[独立复验](../../../tests/history/README.md)。试算、导入和复核均带相同的 `--titles "$TITLES" --titles-sha256 "$TITLES_SHA"`。备份和清单需私存，禁止原位修改已发布批次。

外部 JSON 报告在 `links`、`facts` 保留逐校区和学期的明细，`summary.links`、`summary.facts` 提供汇总。身份冲突和字段冲突单列。导入时隔离的班次在评价失活或快照替换后仍保持隔离。新发现的实时冲突也会让相应缓存失效。核实纠正依据后，通过回滚和重新导入解决冲突。

## 已有项目库

先在隔离副本演练。通过机密管理器提供 `DATABASE_URL`，启用严格 TLS 并设置对应 `PGSSLROOTCERT`。首次迁移需要建域权限和已发布目录及评价表的读权限。DDL 由专用所有者管理，运行账号仅授予域使用和必要读权限。导入账号需要临时表、历史域增删改查与序列权限，无需修改目录或评价。先在目标主机执行 inspect 取得 `TARGET` 并设置唯一 `BATCH`，指纹和地址留在私有环境。

已有历史域先备份再迁移。恢复时使用**另一个隔离项目库**，其中应已有 Catalog 和评价域，历史域为空。备份不含角色及 ACL。重新按最小权限授权并复核恢复结果。开发库备份在 `history` 后加 `local`，去掉生产参数。

```sh
pnpm history backup --production --target "$TARGET" --output "$WORK/before.dump"
pg_restore --exit-on-error --no-owner --no-acl -d "$RESTORE_DB" "$WORK/before.dump"
```

首次安装没有旧历史域备份。先执行 inspect，确认目标后逐条执行其余命令。导入前检查字段冲突及外部汇总。报告路径若已有文件会拒绝覆盖。

```sh
pnpm history inspect --production
pnpm history migrate --production --target "$TARGET"
pnpm history dry-run --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH" --report "$WORK/review.json"
pnpm history apply --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
pnpm history verify --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
```

仅允许回滚最近的有效批次，重新应用原已核验输入即可恢复。

```sh
pnpm history rollback --production --target "$TARGET" --batch "$BATCH"
pnpm history apply --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
pnpm history verify --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
```

写入采用事务级互斥锁，并发冲突立即返回。锁等待 3 秒，单条语句限时 100 秒。输入错误或核对失败自动回滚。COPY 中断产生的废弃页可由自动清理回收。有效批次期间保留输入、最近一份核验通过的备份及撤销链。目录快照清理不得带走历史事实。写入冲突时待前一任务结束，核查后再执行失败命令。

## 新学期增量

提供独立对账的 ZIP 或目录，保持三份数据 CSV、两份审计 CSV、表头、来源种类和成绩模板一致，补全校验清单。指定已复核摘要和新批次，原始依据另存。缺页不会撤回旧事实。冲突阻止发布。仅当次年第 15 天正注册数字经过字段对比后，才可加 `--approve-prior` 切换统计时点。采用此标准化格式的分校 v1 升级可指定 `--batch v1-regional`，把有据可查的 CLASSICS 标题映射到 CLAS，不改当前目录。

```sh
pnpm history local dry-run --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local apply --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local verify --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
```
