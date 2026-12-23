# 定时来源同步

[English](../../catalog/scheduled-sync.md) · 简体中文

三个任务均使用现有 Actions secret `DATABASE_URL`。运行前显式迁移课程、大纲和 RMP 数据库结构。计划时间采用 America/New_York；GitHub 可能延迟启动。

| 任务 | 纽约时间 | 每轮检查范围 |
| --- | --- | --- |
| 课程目录及校历 | 每四小时的第 17 分钟 | 当前可检索学期的所有学科和分页，以及两个官方校历来源 |
| 教学大纲 | 每日 03:43 | 所有可用学期的索引和每份文档的正文 |
| RMP | 周六 03:30 | 六个校区的教师清单、每位教师的全部评价分页 |

每轮从来源重新发现数据。GitHub 作业限时设为 360 分钟。采集器按单项设置超时，记录失败项后继续独立的工作。覆盖不完整时工作流报错。课程历史回填和归档压缩使用各自的维护预算。

## 课程目录

所有学期搜索清单通过验证后才发布目录。独立进程按块提交最后课程游标和暂存事件，最后一次事务发布整个学期。预算耗尽时，Actions 摘要报告已提交课程数和游标，下次从该处继续。存储压缩单独处理符合条件的历史记录。见[存储迁移](operations.md#共享归档迁移)。

用 `gh workflow run <filename> --ref master -f apply=true` 对 `osu-catalog-sync.yml`、`osu-syllabus-sync.yml` 或 `ssle-roster.yml` 执行一次主分支重试。这样会使用最新修复，沿用定时任务的数据库和并发组。未明确指定写入时，目录和大纲任务跳过，名单仅作只读检查。

目录多页重叠且无法继续拆分时，在原请求预算内独立重读一次。新大纲任务遇到总数或分页大小变化时，保留旧页证据，从发现阶段重新开始一次。再次不一致仍会阻止发布。以下命令可在本地按有限预算回填历史。

```sh
node scripts/catalog/backfill_changes.mjs --max-batches 1 --max-seconds 60
```

该命令写入待补齐的变化历史，不重新抓取或删除课程快照。官方删除、当前版本和旧学期归档规则见[保留与学期生命周期](lifecycle.md)。

### 排查失败的运行

打开该次运行的 **Summarize catalog maintenance** 输出。摘要分别列出配置、检出、运行时、依赖、课程目录、RMP 依据、变化历史、搜索索引及校历的结果，并提供完整步骤日志链接。展开每个阶段可查看最后 40 行记录，每行最多 1,000 字符。Node 报告器无法启动时，环境安装失败仍有备用摘要。摘要会脱敏数据库网址、凭据和令牌字段，并将日志内容与工作流命令、Markdown 隔离。

结构化课程同步错误保留失败阶段与错误代码，GitHub 错误注解直接显示原因。`CATALOG_COVERAGE_REGRESSION` 拒绝还提供学期、校区、学科的差异表，比较上次通过与候选数据的班次数量，同时显示受影响比较总数。这类拒绝有意保留红色失败状态：不完整官方数据不会发布，也不会伪装为更新成功。上次通过的课程目录及其已接受索引继续可用。依赖安装成功且运行未取消时，索引修复与校历更新仍独立执行，应分别查看其结果，不要根据课程同步失败推断其他步骤状态。

入库错误还指出操作（`official-request`、`page-validation` 或 `page-write`）、候选运行、分区、页码、官方网址、JSON 字段、期望／实际值以及课程和班级 ID。注解包含校验器的仓库文件与行号。传输诊断保留 HTTP 状态、尝试次数和底层原因。候选运行保存的错误包含相同的受限脱敏上下文，不输出查询文本、响应正文或 SQL 参数。

已核验的父子身份差异单独列入摘要表，后续进度超出最后 40 行也仍可查看。只有选中筛选项与显式班级依据一致时才调和学科／课号分歧，并保留原父级身份。无法核验的分歧仍报错。[11 月 25 日对比](source-audit-2026-11-25.md)记录了 AIRSCI、MILSCI 实例及全量来源／存档数量。

在本地复现一个学科，不写断点或发布：

```sh
node scripts/catalog/inspect-official.mjs --term 1272 --subject airsci
node scripts/catalog/inspect-official.mjs --term 1272 --subject airsci --compare-archive
```

检查需要已安装运行依赖及官方请求，两分钟预算，命中数须低于 10,000。可附加 `--campus col` 缩小来源范围。不加 `--compare-archive` 时不加载数据库配置；加上该开关后，从环境或 `.env.local` 加载 `DATABASE_URL`，在只读事务中比较最新已接受存档。JSON 结果区分新增、本次学科遍历未返回、身份变化和存档父子关联异常。这些是带日期的差异，不代表确认删除或来源一定正确。异常响应以非零状态退出并提供字段诊断。

## SSLE 日程

课程目录工作流每四小时通过[注册处 SSLE 主页](https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/)发现当前发布的日期表。每个授课时段分别保存开放和截止时间；报告日期按学期保存。来源字段保留原始时区和公告链接，未公布的报告日期不推算。仅替换已成功读取学期的 SSLE 事件，保留历史学期及其他官方日历。

```sh
node scripts/calendar/sync-ssle.mjs
node scripts/calendar/sync-ssle.mjs --apply
```

默认命令仅预览官方数据。写入时使用现有的 `DATABASE_URL` 和规划库命名空间。

## AU 26 学生端评价

注册处预计在美东时间 2026 年 12 月 22 日向教师发布报告。次日起横幅提示等待发布。Blue 首次返回有效的 AU 26 记录后显示同步中。数据验证通过并提交入库后，发布横幅显示 14 天，允许动效的浏览器只播放一次彩带。

`master` 上的 `ssle-release.yml` 每两个小时在 UTC 偶数小时的第 17 分钟运行，也可手动触发，两种方式都会写入 PostgreSQL。请在仓库 Actions Secrets 中配置私密 Canvas 入口 `SSLE_BLUE_URL` 和已有评价库的 `DATABASE_URL`。不要把链接写入源码、命令参数或日志。经授权并注入这两个环境变量后，依次执行 `python -m pip install -r scripts/evaluations/requirements.txt` 和 `python scripts/evaluations/sync_ssle.py`。

采集器在现有 `osu_eval` 中执行 `db/schemas/ssle-release.sql`。查询 `osu_eval.ssle_release` 中 `term_label = 'AU 26'` 的 `expected_date`、`first_detected_at`、`synced_at`、`row_count` 和 `course_count` 即可核对三个时间及数量。零条结果不改变状态。发生错误时任务失败，下次重试保留首次检测时间并重新采集该学期。非空时完整采集两次，忽略行序后数据必须一致。发布前检查来源总数、学期、字段、重复记录及库内有效行数。完成后跳过 Blue 请求，可停用工作流以停止调度。

## 参与 SSLE 的班次

2026 年 12 月 23 日，名单已出现春季激活日期，但注册处日历仍只列出秋季。若名单完整且数据日期一致，采样日期晚于秋季的最后一个窗口，所有激活日期均在未来且落在下一春季范围内，任务返回 `roster-awaiting-calendar` 并提示保留旧归档。开始激活后证据仍缺失或冲突，任务会报错。

[注册处班次名单](https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp)按夜更新。独立工作流 `ssle-roster.yml` 每天美东时间 06:43 检查全部校区，在哥伦布校区逐系查询。无需账号、Cookie 或 HAR。可在仓库根目录运行：

```sh
node scripts/calendar/sync-ssle-roster.mjs
node scripts/calendar/sync-ssle-roster.mjs --apply
```

默认预览完整批次。加上 `--apply` 会初始化规划库中的归档表，并在分区、学期及官方数据日期全部通过检查后写入事务。缺页或学期不明时沿用上一完整版本。快照保留同班多名教师、不同班次开放日期、原始备注和空分区。同一版本重复运行不增加明细。往期可按快照和发布顺序查询。班次表只公布激活日期，学期日程另列常规截止时间和报告日期。

按学期、校区和班号查询最新一份完整记录：

```sql
SELECT r.subject, r.catalog_number, r.component, r.class_number,
       r.first_name, r.last_name, r.activation_date, r.comments,
       s.accurate_as_of
FROM osu_planning.ssle_roster_current AS c
JOIN osu_planning.ssle_roster_snapshot AS s ON s.id = c.snapshot_id
JOIN osu_planning.ssle_roster_row AS r ON r.snapshot_id = s.id
WHERE c.term = 'Autumn 2026' AND r.campus = 'COL' AND r.class_number = '39002'
ORDER BY r.ordinal;
```

若发现页连续三次只有校区和系别的占位选项、提交禁用且没有表格，同步器会核对美东当前学期的官方日历。仅在日历完整、当前不在各学期首次开放至最后截止的区间内时，返回 `roster-not-published` 并在 Actions 提示警告，保留上一批。调查期内空表、过期日历、部分名单和页面结构错误仍会失败。2026 年 12 月 21 日注册处处于这一未发布状态。

在已登录 GitHub CLI 且具备 Actions 权限时，用 `gh workflow run ssle-roster.yml --ref master` 核验当前主分支。这会启动一次访问注册处的只读运行，不注入数据库密钥。定时任务继续使用 `--apply`。

## 大纲刷新

每次从第一页重新发现各学期的文档，逐份访问正文，包括刚刚检查过、目录元数据未变和先前无法读取的文档。默认每项最长 120 秒，匿名请求保持 350 毫秒间隔。索引缺页时仍按上次完整清单核查已知文档。正文错误会记录学期或文档编号，并保留之前的可读版本。成功的网络检查才更新核验时间。

```sh
pnpm syllabus:sync --new-run --item-timeout-seconds 120
```

## RMP 采集

定时和手动运行采用相同的全量遍历。每批最多 20 位教师，请求间隔至少 10 秒，每页最多 180 秒。批量查询失败会拆分以定位教师。失败档案和校区保留断点，继续其他档案；完整性核对通过后才进行全局缺失标记与来源关联。

## 已验证结果

2026 年 11 月 15 日，两次请求的 RMP Actions 在约三分钟内完成采集与关联。一次有限预算大纲同步复用了当前索引全部 7,851 条检查记录，没有请求正文。200 门课程的比较约耗时一秒；临时数据库结构测试还验证了结果与原 SQL 一致，以及中断后的事务回滚。这些是当日观察，不是性能承诺。
