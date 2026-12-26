# 测试说明

[English](../testing.md) · 简体中文

## 规划工作区

在回环地址的 DEV 服务和临时浏览器资料中测试[迁移、模拟排课和文件预览](planning/workspace.md)。将 `TRANSFER_SCREENSHOTS` 和 `PLANNING_SCREENSHOT_DIR` 指向仓库外的截图目录。

```sh
node --test tests/planning/plan-transfer.test.mjs tests/planning/simulation-smart.test.mjs tests/planning/semester-export.test.mjs tests/planning/study-recovery.test.mjs
node --test tests/planning/program-directory.test.mjs tests/gestures/drawer-dismiss.test.mjs
node tests/gestures/drawer.browser.mjs "$BASE_URL"
node tests/planning/plan-transfer.browser.mjs "$BASE_URL"
PLANNING_TEST_BASE_URL="$BASE_URL" node tests/planning/simulation.browser.mjs
```

核对双向整份替换、保留 BDP、局部迁移、存储不足、并发修改和撤回。用独立的穷举结果对照小规模搜索。用模拟余位数据检查候补队列显示。在下文的导出套件中，保持网站语言不变并切换导出语言，勾选已修课程，解析实际下载的 PDF、PNG 和 JSON。独立 PDF 套件使用未导入参考库的合成开发环境。

用真实触摸事件验证慢拖、取消、展开、内容滚动、退回和关闭。切换两份资料并刷新，核对项目和表单隔离。迁移后检查倒计时、抽屉外恢复、存储失败和过期。阻塞保存请求检查等待状态。解析下载文件核对课程、校区、时间戳和网站域名。

## 公开开课历史

离线测试 tests/history/test_bulletin_editions.py 与 tests/history/test_bulletin_audit.py 由 `pnpm test:python` 运行，核对 PDF 分栏、课号后缀、版次、冲突和标题依据，不调用外部服务。真实 PDF 使用下方独立复验流程。

参见[历史运维](catalog/history.md)与[独立复验](../../tests/history/README.md)。本机使用 Node 24、Python 3.11+、psycopg 3 及复验指南中的依赖。将 `WORK` 设在仓库外。前三条由 `pnpm test` 和 `pnpm test:python` 覆盖，含 tests/history/test_import.py 和 tests/history/test_enrich_bulletin.py。其余需单跑。

```sh
node --test tests/catalog/term-context.test.mjs
node --test tests/history/client.test.mjs tests/history/source-link.test.mjs tests/history/observation.test.mjs
node --test tests/planning/history-holdout.test.mjs tests/planning/offering-history.test.mjs
python3 -m unittest discover -s tests/history -p 'test_*.py'
node --test tests/history/cache.pg18.mjs tests/history/stock.pg18.mjs
node --test tests/history/projection.test.mjs tests/history/review-boundaries.test.mjs tests/history/benchmark-metrics.test.mjs
node --test --test-concurrency=1 tests/history/cache-auth.pg18.mjs tests/history/review-transition.pg18.mjs tests/history/review-random.pg18.mjs
HISTORY_ZIP="$HISTORY_ZIP" node tests/history/benchmark.pg18.mjs --versions base,work --profile smoke --output "$WORK/history-smoke"
node --test tests/history/review.test.mjs tests/history/review.pg18.mjs
python3 tests/history/deltas.pg18.py
python3 tests/history/recovery.pg18.py "$HISTORY_ZIP" "$TITLES"
PATH="$PG16_BIN:$PATH" python3 tests/history/verify_reference.py "$HISTORY_ZIP"
node scripts/planning/history-backtest.mjs --seasonal "$HISTORY_DIR" "$RELEASE_DATES"
node tests/history/performance.pg18.mjs --local
export HISTORY_SCREENSHOT_DIR="$WORK/screens"
export BASE_URL=http://127.0.0.1:3000
node --test tests/history/api.http.mjs
node tests/history/course.browser.mjs
node tests/history/edge.browser.mjs
node tests/history/review.browser.mjs
node tests/history/planning.browser.mjs
node tests/history/plan-settings.browser.mjs
node tests/history/review-design.browser.mjs
node tests/history/visual.browser.mjs
node tests/history/grades.browser.mjs
node --test tests/evaluations/rating-palette.test.mjs
node tests/evaluations/rating-palette.browser.mjs
node --test tests/preferences/course-views.test.mjs tests/history/selection.test.mjs
node tests/preferences/course-views.browser.mjs
node tests/planning/study-workspace.browser.mjs
node --test tests/planning/exploration-source.test.mjs tests/planning/exploration-fields.test.mjs tests/planning/program-stage.test.mjs tests/planning/progress-destination.test.mjs tests/planning/transition-import.test.mjs tests/planning/nursing-entry.test.mjs tests/planning/transition-programs.test.mjs tests/planning/transition-solver.test.mjs
node tests/planning/exploration.browser.mjs
node scripts/planning/exploration.mjs
node tests/history/fallback.browser.mjs
```

探索方向测试用合成学生区分正式学籍、模拟报告、预专业与未定专业，覆盖六校区、竞争录取、学期边界、成绩依据、申请条件和导出隐私。浏览器测试使用本地 release02 目录和临时浏览器，检查切换浏览方向是否保留原学籍、先修组合能否展开、刷新能否复用结果，覆盖中英文桌面和手机。将 `HISTORY_SCREENSHOT_DIR` 指向仓库外。最后一条命令单独联网比对 OSU 的 19 个公开页面与仓库快照。只有在复核数据更新时才加 `--write`。这两个操作均不写入学生记录或数据库。

校历边界按美国东部时间核对考试结束日、假期及开课日。成绩场景区分缺失值与明确的零，检查来源、样本和多期截止点，对比按记录汇总与近期加权。切换时须保留课程卡、弹窗、焦点和滚动位置，不得重新搜索。评分场景核对来源色、档位、零值以及深浅色下的键盘提示文字对比度。排课场景使用 release02，检查中英文手机与桌面布局中的学期负荷、学分、导出和设置的键盘操作。刷新时暂缓返回课程目录，比较自动重算前后的设置区位置、输入框焦点和滚动位置，并验证首次保存、修改条件、主动跳到课表和从专业要求切回排课的布局。

独立 PostgreSQL 18 测试创建新库，核对评价生效、目录发布、权限撤销、重复导入、回滚和恢复。PostgreSQL 16 独立对照要求原始完整 ZIP。没有已复核的标题数据时省略 `TITLES` 参数。回测使用核验后的解压目录和可选发布日期清单。性能测试使用已导入的开发库，先停止开发服务。

复核测试在一次性 PG18 环境核对批量原子性、证据失效、撤回和只读降级。分别查询新旧课号，再一起查，确保班次仅展示一次、评教班数随之调整且排课不变。改号后未确认目标课号或确认错误时，整批提交必须失败。浏览器测试用合成管理员和模拟班次检查 31 + 3 混合批次、证据链接和确认顺序，不会提交真实复核决定。

HTTP 和 Chromium 测试前用 `pnpm dev` 启动开发服务。完整规划与审核界面场景使用已导入核验版 v2 历史数据的 release02 沙箱。降级场景另用导入同一份历史数据的合成沙箱，因为它需要公开参考目录中没有的合成项目 DEV-INFO（990001）。tests/history/session.browser.mjs 覆盖中英文手机和桌面，tests/history/methodology.browser.mjs 从课程流程检查鸣谢和链接。必要时将 `PLAYWRIGHT_MODULE` 指向本地 Playwright 模块。边界用例用合成数据，课程和规划流程检查真实响应、焦点、失败恢复和本地保存重开。测试阻断外部跳转、遥测和账户写入。

降级场景单独使用默认合成开发库。它模拟证据接口故障，检查恢复后仍能保留原计划。

### 历史缓存与查询性能

历史 PG18 工作流只跑隔离合成测试。缓存测试覆盖列授权、行级策略、角色切换、反序请求、取消、嵌套修改和淘汰。审核测试用不同连接池交错提交、复核实时证据，并按固定种子独立比对物理班次。测试创建本地集群和角色，无需共享数据库或邮件服务。将 `TMPDIR` 放在空间充足的磁盘。

基准的输出父目录应在仓库外且仅自己可读，每次使用一个新子目录。没有经核验的 v2 包时会报告 `BLOCKED`。另加 `--synthetic` 才会切换到合成数据。使用原包时，目录和评教关联仍为本地样本。需安装 psycopg 3 和 tar。使用 `--versions parent,base,work` 前获取基线提交，三者依次对应 47350f61、531b17fa 和当前工作区。默认只跑 `work`。每次选择一个测试模式。

- `screen` 覆盖六校区。`core` 对 200 门卡片和单门详情跑三轮。`reviews` 改变放行比例和日志长度。
- `load` 通过本机 HTTP 测量读取函数，含 200 个模拟客户端分批请求。Next.js 另测。`scale` 配合 `--scale 3` 或 `--scale 10` 增加合成学期。`restart` 只重启本次临时 PostgreSQL。
- 环境、计划、原始样本与汇总只保存在私有目录。统计错误、排队、降级、响应字节和临时块。至少有 1,000 个可比响应才使用 p99。两版对照须固定数据、池大小与进程资源上限。

## 排课搜索与学术证据验证

准备 Node 24、安装项目依赖的 Python 和库外空报告目录。将 PLANNING_ORTOOLS_PYTHON 导出为已安装 OR-Tools 的 Python 绝对路径，把含 pg_dump 和 pg_restore 的 PostgreSQL 18 工具放入 PATH。严格验证使用非 root 账号和空闲本地端口启动隔离临时数据库。套件缺失、跳过、零用例或缺少 S、R、M 编号都会失败。K 系列由[知识库审计](planning/knowledge.md)单独检查。浏览器命令需要下文所述的本地开发站、Playwright 和 Chromium，使用合成本地记录与模拟目录响应。

```sh
export REPORT_DIR="$(mktemp -d)"
KNOWLEDGE_PG18_TEST=1 node scripts/planning/check-suites.mjs
node scripts/planning/audit-engine.mjs --suite exact --seed 20261223 --cases 1000 --out "$REPORT_DIR/exact"
node scripts/planning/audit-engine.mjs --suite adversarial --seed 20261224 --cases 10000 --out "$REPORT_DIR/stress"
node scripts/planning/audit-engine.mjs --suite mutation --out "$REPORT_DIR/mutation"
node scripts/planning/audit-degree.mjs --seed 20261223 --cases 300 --cp --out "$REPORT_DIR/degree-cp"
node scripts/planning/knowledge/audit.mjs --offline --fixtures tests/planning/knowledge --out "$REPORT_DIR/kb"
node scripts/planning/knowledge/rehearse.mjs --local-ephemeral --out "$REPORT_DIR/restore"
PLANNING_TEST_BASE_URL=http://127.0.0.1:3000 node tests/planning/section-witness.browser.mjs
```

只重放生成的失败描述文件，把 CASE 换成实际样例编号。文件仅含生成器、种子、序号和摘要。没有失败时，变异套件通过注入截断自测缩减。每次使用新的输出路径。十种子门禁将 exact 的种子从 20261223 逐一换到 20261232。

```sh
node scripts/planning/audit-engine.mjs --replay "$REPORT_DIR/exact/failures/CASE.json" --shrink --out "$REPORT_DIR/replay"
```

严格入口逐文件运行以下测试。[多学期独立对照](planning/degree-search.md)另按路线统计两种覆盖模式。

```text
tests/planning/simulation-exact.test.mjs
tests/planning/simulation-audit.test.mjs
tests/planning/simulation-worker.test.mjs
tests/planning/next-term-search.test.mjs
tests/planning/next-term-sections.test.mjs
tests/planning/recommendation-campuses.test.mjs
tests/planning/reference-solver-impact.test.mjs
tests/planning/reference-solver-knowledge.test.mjs
tests/planning/reference-solver-mansfield.test.mjs
tests/planning/reference-solver-oracle.test.mjs
tests/planning/reference-solver-search.test.mjs
tests/planning/reference-cp-sat.test.mjs
tests/planning/knowledge-postgres.test.mjs
tests/planning/knowledge-rules.test.mjs
tests/planning/knowledge.integration.test.mjs
tests/syllabus/workload.test.mjs
tests/analytics/privacy.test.mjs
tests/catalog/browser-transport.test.mjs
```

镜像校区与发布版本测试还需一次性本地 PostgreSQL 实例。只对以下命令启用本地测试开关。

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/mirror-publication.test.mjs
```

## BDP 毕业审核、报告更新与大批量导入

离线测试用合成数据检查标准版、紧凑版、展开版、学生计划和转学成绩单，覆盖来源匹配、公开模板脱敏、旧客户端写入保护和三个专业共 3,600 门备选课。浏览器检查需要本地开发站、Playwright 和 Chromium，请按下文配置。双语测试只在隔离环境导入合成 PDF、写入本地存储并模拟下载，不修改 BDP 账号。可设置 PLANNING_TEST_OUTPUT 保存毕业审核截图，设置 PLANNING_SCREENSHOT_DIR 保存导出教程和恢复流程截图。禁止提交真实报告、姓名、提取文本或个人账号截图。

```sh
node --test tests/planning/audit-groups.test.mjs tests/planning/bdp-layouts.test.mjs tests/planning/compact-report.test.mjs tests/planning/generic-template.test.mjs tests/planning/import-limits.test.mjs tests/planning/report-refresh.test.mjs tests/planning/format-version.test.mjs
BASE_URL=http://127.0.0.1:3000 node tests/planning/audit-groups.browser.mjs
PLANNING_TEST_BASE_URL=http://127.0.0.1:3000 node tests/planning/import-limits.browser.mjs
PLANNING_TEST_BASE_URL=http://127.0.0.1:3000 node tests/planning/report-guide.browser.mjs
```

## 课单自由编排与规划班次联动

离线测试覆盖学期移动、读者版式、各示例版本补全和校准、预排参考学分、目录学分区间及班次联动。浏览器测试使用模拟账号、独立浏览器环境和本地样例，编辑器测试会使用 PGlite 并读取本地专业课单数据。按下文准备本地网站和 Playwright，不操作真实账号或学校注册。可分别用 LIST_SCREENSHOTS、TIMETABLE_SCREENSHOTS、SECTION_SCREENSHOTS 指定截图目录。

```sh
node --test tests/lists/studio.test.mjs tests/lists/study-completion.test.mjs tests/lists/pathway-estimates.test.mjs tests/lists/course-selections.test.mjs tests/calendar/timetable-source.test.mjs tests/planning/section-links.test.mjs
origin=http://127.0.0.1:3000
node tests/lists/review.browser.mjs "$origin"
node tests/calendar/timetable-source.browser.mjs "$origin"
node tests/planning/section-links.browser.mjs "$origin"
```

## 学年管理与整学期课表预览

使用 Node 24、Playwright 和已有专业课单数据的隔离本地应用。单元测试覆盖学分来源、移除学年、重复报告、混合分区和拼课总分。浏览器测试使用临时上下文、模拟账号和本地目录读取，覆盖跨页过期响应、重新聚焦与真实课单更新、移除学年后重载、班次校正、导出预览和手机 SSLE 提醒切换。可选截图目录变量包括 SSLE_OUTPUT、YEAR_SCREENSHOTS、GPA_SCREENSHOTS、LIST_SCREENSHOTS 和 TIMETABLE_SCREENSHOTS。

```sh
node --test tests/gpa/credit-origin.test.mjs tests/planning/year-management.test.mjs tests/planning/course-results.test.mjs tests/lists/sections.test.mjs tests/lists/pathway-bundles.test.mjs
origin=http://127.0.0.1:3000
node tests/planning/tabs.browser.mjs "$origin"
node tests/planning/year-management.browser.mjs "$origin"
node tests/lists/focus.browser.mjs "$origin"
node tests/lists/pathway-bundles.browser.mjs "$origin"
node tests/lists/review.browser.mjs "$origin"
node tests/gpa/calculator.browser.mjs "$origin"
node tests/calendar/timetable.browser.mjs "$origin"
node tests/calendar/ssle-banner.browser.mjs "$origin"
```

## 先修课反查和拼写纠错回归

- 运行 `node --test tests/search/*.test.mjs` 检查编辑器范围、字段候选、纠错和排除条件。默认使用本地样例。可选 PostgreSQL 检查需要独立测试库。课单和教师库合成测试使用 PGlite。
- 在本机应用上运行 `SEARCH_TEST_BASE_URL=http://127.0.0.1:3000 node tests/search/query-builder.browser.mjs`。检查旧课号、键盘选取、模拟候选服务故障、手动输入和命中原文。开发沙盒禁用外部路由，模拟官方查询的 `tests/search/live-routing.browser.mjs` 需使用非沙盒构建。对已发布索引的 `tests/search/search.browser.mjs` 使用 `GUIDE_TEST_BASE_URL`，会读取真实目录。浏览器测试需要 Playwright，会写入截图。
- 仅在开发沙盒运行 `DEV_TEST_LOOPBACK_ONLY=1 node tests/development/sandbox.browser.mjs`，它使用样例账号登录并打开课单选课器。先修课测试不发布课单。Columbus 和 Mansfield 的样例都包含 PSYCH 1100 反查数据，样例规模小于完整目录。
- 在已发布目录中分别固定学期和校区，遍历 `prereq:"PSYCH 1100"` 与 `prereq:PSYHC1100` 的全部分页，复查先修原文中的同系简写和跨系清单。按课号去重并比对集合。目录更新可能改变命中总数。

## 数据库连接与浏览器备用服务

启用 `CATALOG_DATABASE_TEST=1` 或 `CATALOG_LIVE_TEST=1` 前，在进程中提供本机临时库的 `DATABASE_URL`，远程临时库则单独设置 `CATALOG_TEST_DATABASE_URL`。目录集成测试不再加载应用的环境文件。测试会建表、写入并清理随机模式，进程异常退出仍可能留下测试对象。

运行 `node --test tests/development/database-url.test.mjs tests/user-data/backup.test.mjs tests/user-data/publication-geo.test.mjs`。合成连接串验证托管入口、凭据保留、主机名校验、备份根证书、拒绝无效配置和开发库隔离。模拟浏览器请求检查 IPv4 优先、429 退避和本地存储不可用时的行为。无需额外开关、数据库或外部请求。

## 站内讨论、网站反馈与课单

使用 Node 24 并安装项目依赖，运行 `node --test tests/community/*.test.mjs tests/feedback/*.test.mjs tests/lists/*.test.mjs`。这些用例也包含在 `pnpm test` 中，仅写入临时内存 PostgreSQL，不请求外部服务。

- `tests/community/community.test.mjs` 检查访客凭证过期、校园网共享地址下的不同访客、改票、限流、响应字段和审核。`tests/community/http.test.mjs` 检查接口权限、切换账号、输入上限和撤销公开。
- `tests/feedback/feedback.test.mjs` 检查提交同意、日志脱敏、标注边界、重试去重、报告分页、状态冲突和过期。
- `tests/lists/editor.test.mjs` 检查收藏课程和班次转换、安全格式、排序与冲突选择。`tests/lists/storage.test.mjs` 检查不可变存储、共享快照、副本、私有权限与合并。`tests/lists/http.test.mjs` 执行接口、学校邮箱验证、条件读取、来源核验与删除后维护。

在同一 Git 版本下执行 `pnpm build` 和 `pnpm start -H 127.0.0.1 -p 3218`。另行安装 Playwright 和 Chromium，或用 `PLAYWRIGHT_MODULE` 指定 ESM 入口、`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定浏览器。以下脚本使用隔离浏览器和模拟接口，验证界面写入，不修改应用数据库或调用学校服务。

```sh
node tests/ui-review/community.mjs http://127.0.0.1:3218
USER_DATA_TEST_BASE_URL=http://127.0.0.1:3218 node tests/feedback/widget.browser.mjs
node tests/ui-review/course-lists.mjs http://127.0.0.1:3218
```

社区流程涵盖投票、匿名评论、切换账号、举报和审核。在 320 像素等宽度下，讨论标题与编辑区须左对齐，三种评论意向须保持在同一行。反馈流程在电脑和手机上检查主题选择、运行时提示、多项标注、元素类型本地化、诊断选择、课程弹窗和后台查看，并验证各主题标签高度一致，三个审核操作保持在同一行。后台展开布局快照后才显示滚动坐标。课单流程在 320、390、768 和 1280 像素下验证页头标题、新建按钮和首张封面左对齐，以及新建按钮高度至少为 44 像素。还检查手机贴边入口、封面与列表视图、创建、导入课程、富文本、链接、解决冲突时的课程号和班号显示、冲突决策、分享预览、可见范围变化和草稿隔离。

`tests/test_quarter_semester.py` 以离线样本检查注册处课号转换指南的解析，包括历史年份、组合课程、小数课号范围和学分审核例外。运行 `python3 -m unittest tests.test_quarter_semester`。如需重建并核对全部 405 页，安装 `PyMuPDF==1.26.7`，将 `CONVERSION_GUIDE_TEST_PDF` 设为官方 PDF 的本地路径。测试把输出写入临时目录，无需联网或连接数据库。

单元测试把一条规则放在可控输入下执行，并核对输出，通常不需要浏览器或外部服务。例如课程代码解析、评分权重、身份判定和滚动手势归属。它能防止改代码时破坏既有行为，但通过单元测试不能证明官方接口、真实数据库和页面布局都正常。

集成测试核对多个模块协作，包括 SQL、事务和恢复；浏览器脚本核对实际渲染、键盘／触摸、导航和接口到页面的链路。三者互补，不能相互代替。

## 规划、课程发现与发布回归

### 课程表、GPA 与导航

使用 Playwright、Chromium 和隔离的本地应用执行浏览器测试。可通过 PLAYWRIGHT_MODULE、PLAYWRIGHT_CHROMIUM_EXECUTABLE 指定路径，TIMETABLE_SCREENSHOTS、GPA_SCREENSHOTS、NAV_TEST_OUTPUT 设置截图目录。测试覆盖停课日、按周导出、链接撤销、成绩试算、响应式导航及账号隔离。分享测试使用隔离授权，不连接外部日历账号。

```bash
node --test tests/calendar/timetable.test.mjs tests/calendar/timetable-week.test.mjs tests/calendar/timetable-sharing.test.mjs tests/gpa/calculation.test.mjs tests/layout/navigation.test.mjs
node tests/calendar/timetable.browser.mjs "$origin"
node tests/calendar/timetable-share.browser.mjs "$origin"
node tests/gpa/calculator.browser.mjs "$origin"
NAV_TEST_BASE_URL="$origin" node tests/layout/navigation.browser.mjs
```

### 公开专业课单

```sh
node --test tests/lists/course-finder.test.mjs tests/lists/plan-match.test.mjs tests/lists/course-selections.test.mjs tests/lists/substitution-options.test.mjs tests/lists/substitution-publication.test.mjs
node tests/lists/plan-match.browser.mjs "$origin"
node --test tests/lists/pathway-publication.test.mjs tests/lists/study.test.mjs
node tests/lists/review.browser.mjs "$origin"
node --test tests/lists/pathways.test.mjs tests/lists/pathway-comparison.test.mjs tests/lists/semester-layout.test.mjs tests/planning/check-gallery-paths.test.mjs tests/planning/study-examples.test.mjs
node tests/lists/pathways.browser.mjs "$origin"
LIST_ALL_PATHWAYS=1 node tests/lists/pathways.browser.mjs "$origin"
```

新增测试检查数据版本、半学分 Survey 配套、实验搭配、学分合计、重复占用与逐门匹配。建课单检索覆盖官方和索引结果、失败重试及历史开课。沿用课单测试的隔离服务器和 Playwright 配置。浏览器使用合成的个人数据，读取本地发布库。可设置 `LIST_SCREENSHOTS` 写截图到指定目录。

刷新替换数据时，将 `PLANNING_DATABASE_URL` 指向同版公开规划资料库。使用已核对的 BDP 快照目录和新的本地输出路径运行 `node scripts/planning/substitution-generate.mjs "$SNAPSHOT" "$OUTPUT"`。数据库事务只读。核对 JSONL 和适用范围后再更新 `data/planning/pathway-substitutions.jsonl`。从 v2.7 开始，下方发布命令同时校验并新增第五张表 `pathway_substitution`。部署账号与应用账号不同时，请授予应用读取权限。先发布数据再部署应用。回退到不含备选的旧数据前先回退应用。

使用 `pnpm dev:db` 播种的隔离数据库。发布测试在 PGlite 验证导入、回读、重复发布、版本切换和损坏数据拒绝。自建课单测试往返检查 30 个专业、189 个方案及 1,197 次备选替换。浏览器检查空选、手动对比、对照私人规划、切换校区与年份、改名、模板创建和刷新。 `tests/lists/review.browser.mjs` 在 PGlite 写入合成课单并读取本地公开证据。

部署使用目标环境的 PostgreSQL 凭据、准确的 `PLANNING_SCHEMA` 和 `NODE_ENV=production`。plan 离线生成摘要，status 只读查询。核对目标摘要及当前活动版本，首次填 `none`，备份路径须为新的私有文件。backup 调用 pg_dump 并验证归档。publish 增量创建五张表，完整回读核对后才切换。保留各版本，不自动删除。activate 核对保留版本并要求当前摘要。首次发布没有前一版时可切回原应用。回退须保留作者快照，避免不支持学期字段的旧客户端覆盖编辑。

```sh
node scripts/planning/pathway-database.mjs plan
node scripts/planning/pathway-database.mjs status
node scripts/planning/database.mjs backup "$BACKUP" --apply
node scripts/planning/pathway-database.mjs publish --schema "$PLANNING_SCHEMA" --expected-current "$PREVIOUS" --expected-sha256 "$TARGET" --apply
node scripts/planning/pathway-database.mjs status
```

仅回退到已有版本时运行 `node scripts/planning/pathway-database.mjs activate --schema "$PLANNING_SCHEMA" --expected-current "$TARGET" --expected-sha256 "$PREVIOUS" --apply`。

课单比较按实际学期配对检查所有同专业组合。学期布局测试禁止在课程列表中重新引入长文折叠栏。常规浏览器测试覆盖中英文手机和桌面、键盘选择、对比与采用、学期跳转、课程面板、换课和独立保存。可选的 `LIST_ALL_PATHWAYS=1` 在同一浏览器环境额外以 320 px 宽度逐一打开所有专业与课单版本，按生成数据核对柱图学分、跳转锚点、条目数和比较行数。

离线测试覆盖校区和学期、学分、先修、方向分支、主选和备选、外修待审和独立方案。浏览器命令使用本地开发站 `origin` 与 Chromium，可用 `PLAYWRIGHT_MODULE` 指定 Playwright 模块，用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 选择浏览器。列表与账户接口隔离，读取开发库中的发布版本，只写临时浏览器存储和 JSON 下载。可将 `LIST_SCREENSHOTS` 设为仓库外的目录保存截图。覆盖手机和桌面、中英文、筛选回退、下载、跨标签页冲突与写入失败重试。

按[基准复验说明](planning/benchmark.md)准备可信的 `SNAPSHOT`，含同一版 30 棵树、30 份 Columbus 目录、三学期工作量及 `SHA256SUMS`。以下是维护者刷新步骤。前两条 Node 命令离线生成语料及带校验值的审核报告。退出码 1 表示安排矛盾，2 表示输入或快照无效。核对分级、审批、BDP 缺口、班次与监考政策后再发布。

```sh
set -e
(cd "$SNAPSHOT" && sha256sum -c --quiet SHA256SUMS)
out=$(mktemp -d)
node scripts/planning/gallery-export.mjs --snapshot-dir "$SNAPSHOT" --output "$out/paths.json"
node scripts/planning/check-gallery-paths.mjs "$out/paths.json" --snapshot-dir "$SNAPSHOT" --json > "$out/audit.json"
node --env-file=.env.local scripts/planning/gallery-evidence.mjs "$out/paths.json" "$out/stats.json"
node scripts/planning/gallery-publish.mjs "$SNAPSHOT" "$out/paths.json" "$out/audit.json" "$out/stats.json"
```

证据步骤依赖已授权的 PostgreSQL 连接，只读查询公开课程、教学大纲匹配、评教统计、已核对的 RMP 汇总与院系样例。工作文件写入临时目录。最后一步核对语料摘要、规则、版本和课时，覆盖 `data/planning/pathway-index.json` 与 `data/planning/pathway-details.json`。人工复查外校班次和对照表，按需更新 `data/planning/pathway-transfers.json`。普通测试和构建不执行刷新。

运行 `node --test tests/calendar/ssle-roster-*.test.mjs` 检查空名单、日历过期、活动期错误及 PGlite 归档保护。测试默认离线，真实官网预览和写入影响见[同步说明](catalog/scheduled-sync.md)。

### 按专业排课与四年方案比较

离线组覆盖版本、分校开课、转校、导入证据、分支配额与重复计入、专业和学院规则、先修顺序、负担偏好、本地草稿和多端同时修改目标。还检查公开示例的来源以及混用不同目录批次的拒绝路径。无需账号、网络或生产数据库。

```sh
node --test \
  tests/planning/campus-feasibility.test.mjs \
  tests/planning/degree-checklist.test.mjs \
  tests/planning/degree-college.test.mjs \
  tests/planning/degree-targets.test.mjs \
  tests/planning/format-version.test.mjs \
  tests/planning/guided-accounting.test.mjs \
  tests/planning/guided-branches.test.mjs \
  tests/planning/guided-budget.test.mjs \
  tests/planning/guided-campus-boundaries.test.mjs \
  tests/planning/guided-catalog-boundaries.test.mjs \
  tests/planning/guided-college.test.mjs \
  tests/planning/guided-continuity.test.mjs \
  tests/planning/guided-degree.test.mjs \
  tests/planning/guided-distribution.test.mjs \
  tests/planning/guided-draft.test.mjs \
  tests/planning/guided-evidence-boundaries.test.mjs \
  tests/planning/guided-evidence.test.mjs \
  tests/planning/guided-impact.test.mjs \
  tests/planning/guided-mix.test.mjs \
  tests/planning/guided-overlap.test.mjs \
  tests/planning/guided-pathways.test.mjs \
  tests/planning/guided-practicum.test.mjs \
  tests/planning/guided-preferences.test.mjs \
  tests/planning/guided-recheck.test.mjs \
  tests/planning/guided-replay-boundaries.test.mjs \
  tests/planning/guided-scope.test.mjs \
  tests/planning/guided-seasonal.test.mjs \
  tests/planning/guided-sequence-catalog.test.mjs \
  tests/planning/guided-sequence.test.mjs \
  tests/planning/mixed-campus.test.mjs \
  tests/planning/preserve-draft.test.mjs \
  tests/planning/reference-evidence.test.mjs \
  tests/planning/regional-programs.test.mjs \
  tests/planning/sample-numbers.test.mjs \
  tests/planning/simulated-examples.test.mjs \
  tests/planning/study-catalog.test.mjs \
  tests/planning/study-comparison-report.test.mjs \
  tests/planning/study-comparison.test.mjs \
  tests/planning/study-alternatives.test.mjs \
  tests/planning/study-adjustments.test.mjs \
  tests/planning/study-export.test.mjs \
  tests/planning/college-entry.test.mjs \
  tests/planning/college-entry-source.test.mjs \
  tests/planning/study-draft-move.test.mjs \
  tests/planning/study-examples.test.mjs \
  tests/planning/study-mix.test.mjs \
  tests/planning/study-pace.test.mjs \
  tests/planning/study-relevance.test.mjs \
  tests/planning/study-route-edits.test.mjs \
  tests/planning/report-campus.test.mjs \
  tests/planning/study-recovery.test.mjs \
  tests/planning/study-subjects.test.mjs \
  tests/planning/study-settings.test.mjs \
  tests/planning/sync-study-goals.test.mjs
```

草稿调课测试使用内存中的模拟记录，检查先修课受阻、五个分校有条件地到哥伦布修课、延后排课、受保护的课程及保存后重算的学分。无需启动服务，不写入学生数据。

设置 `STUDY_REPORT_BROWSER=1`，用 Playwright 和 Chromium 检查中英双语离线报告和窄屏渲染。公开输入、六种情景、报告复核和保存后重算见[四年方案比较](planning/benchmark.md)。

下列流程使用后文的 release02 隔离开发服务。将 `BASE_URL` 设为本机回环地址，必要时用 `PLAYWRIGHT_MODULE` 指定本地 Playwright 模块。可将 `PLANNING_REFERENCE_OUTPUT` 和 `PLANNING_TEST_OUTPUT` 分别设为仓库外截图目录。测试在临时浏览器环境操作本地方案，部分使用模拟目录，不写入学生云端备份。

```sh
node tests/planning/regional.browser.mjs
node tests/planning/requirement-tree.browser.mjs
node tests/planning/simulated-examples.browser.mjs
node tests/planning/study-settings.browser.mjs
node tests/planning/study-width.browser.mjs
node tests/planning/study-recovery.browser.mjs
node tests/planning/study-retention.browser.mjs
PLANNING_TEST_BASE_URL="$BASE_URL" node tests/planning/report-campus.browser.mjs
```

留存测试仅使用本机临时账号和拦截的认证响应。推进时钟并延迟登录，检查刷新、跳转和再次预览不会启动求解，修改学分上限只会求解一次，退出登录后清除对应结果。

自选调整测试会改变目录中的候选课、最低学分和分校路线，再核对排课及另存结果。预览恢复浏览器测试还会在隔离浏览器中确认 PDF、PNG 和 JSON 先预览再下载。学院来源测试使用离线样例。每周只读工作流运行 `node scripts/planning/college-entry.mjs` 对比 OSU 官网，抓取失败或快照变化时需核对。详见[学院录取与注册手续](planning/college-entry.md)。

单测覆盖 PDF 校区来源、学期冲突选择、学科检索和预览隔离。浏览器用合成 PDF 验证手动及批量确认，检查 320 至 1536 像素布局、中英文学科标签、已有课关联和刷新恢复。刷新或切换后统计求解调用次数，验证核对最新依据后能复用相同结果，修改条件则清除旧结果。另查偏好保留、最终确认重置和另存后原方案不变。用合成目录检查更早的跨校学期和延后方案，确保提示不改写课表。跨校回归会展开及收起原安排说明，验证不触发重算，再检查锁定班次时不显示错误的毕业学分预测。校区导入使用回环地址 `PLANNING_TEST_BASE_URL`，截图目录可用 `PLANNING_SCREENSHOT_DIR` 指定，默认写入临时目录。

分校测试检查开课缺口、计划转校、保留单课校区和键盘导航。设置测试检查日期分离和关联值清除。课程树和示例测试检查状态、分级、筛选、键盘操作与加载失败恢复。

### 离线检查

使用 Node 24 并安装项目依赖。以下测试使用合成记录、模拟服务和临时内存 PostgreSQL（PGlite），无需启动应用、提供个人学业报告、服务密钥或真实账号。默认的 `pnpm test` 也会发现下文的可选测试，记录覆盖范围前请核对跳过数量。

```sh
node --test tests/database/inventory.test.mjs tests/translation/comment-language.test.mjs \
  tests/community/*.test.mjs tests/feedback/*.test.mjs tests/lists/*.test.mjs \
  tests/user-data/institutional-policy.test.mjs tests/user-data/recommendations.test.mjs \
  tests/user-data/discovery.test.mjs tests/user-data/publication.test.mjs \
  tests/user-data/publication-geo.test.mjs tests/user-data/publication-transport.test.mjs \
  tests/planning/recommendation.test.mjs tests/planning/next-term.test.mjs \
  tests/planning/reference-http.test.mjs tests/planning/reference-solver.test.mjs
```

- 数据库清单检查验证连接强制只读，并在不导出数据行或定义的情况下识别依赖关系和可比较的索引。评论语言识别应区分课程代码和正文，且不触发模型下载。
- 讨论测试覆盖学期上下文和审核。课单测试覆盖匿名及非所有者访问、历史恢复、连续书写的课程号、学期别名、过期提议和分区顺序。若一方移动课程而另一方删除目标分区，选择任意一侧布局后该课都应保留且只出现一次。
- 昵称测试拒绝不安全的默认署名。课程发现测试区分数据缺失与零评价，跨学期去重时保留校区及小数课程号差异，并按本机进度、学业要求和先修条件筛选推荐。
- 规划测试将公开示例的修课顺序限定在相应专业、版本和校区内。未经核实的示例不能引入候选课程或提高排名。检查接口范围、缓存边界、学分和负担上限、先修、同修、互斥、主动启用预测及预览失效。排课可行性本身无法证明已满足毕业要求。
- 发布测试验证加密记录与操作、签发人和可信入口的关联。地理信息测试覆盖 IPv4/IPv6 选择、超时、大小限制、过期、关闭功能和沙箱模式。传输测试解压请求头，确认仅符合条件的同源写入携带观测信息。服务异常不能导致重复写入或重新发送已取消的请求。

以下离线用例使用相同的 Node 环境。名称含 `education-browser` 的测试直接检查通识目录查询逻辑，无需安装浏览器。

```sh
node --test tests/calendar/publication-update.test.mjs \
  tests/lists/draft-review.test.mjs tests/planning/academic-evidence.test.mjs \
  tests/planning/import-evidence.test.mjs tests/planning/education-browser.test.mjs \
  tests/planning/reference-coverage.test.mjs tests/planning/reference-placement.test.mjs \
  tests/planning/reference-workload.test.mjs tests/planning/next-term-constraints.test.mjs \
  tests/lists/equivalence.test.mjs tests/lists/merge-identity.test.mjs \
  tests/planning/share-snapshot.test.mjs \
  tests/planning/reference-standing.test.mjs tests/planning/next-term-placement.test.mjs \
  tests/development/transfer-practice.test.mjs tests/user-data/folder-import.test.mjs \
  tests/user-data/publication-retries.test.mjs tests/user-data/publication-storage.test.mjs
```

### 可选的本地数据库与求解器检查

使用 Linux 或 WSL 普通用户，预留临时磁盘空间和本机回环端口。前两项测试各自启动嵌入式 PostgreSQL 18，生成合成数据，使用并发连接，结束后清理临时目录。课程目录检查分页、统计信息和锁争用。RMP 检查评价汇总是否按教师、校区和快照隔离。性能结果仅代表本机测试负载。

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/catalog-performance.test.mjs
RMP_LOCAL_BENCHMARK=1 node --test tests/rmp/rollup-performance.test.mjs
node --test tests/development/planning-backup.test.mjs
WAHO_PLANNING_REFERENCE_DUMP=/absolute/path/osu_planning_reference_20261212-release02.dump \
  node --test tests/development/planning-reference.test.mjs
```

备份和恢复测试需要将 PostgreSQL 18 的 `pg_dump` 和 `pg_restore` 加入 `PATH`。工具版本不匹配或使用原生 Windows 时，备份测试会跳过。该测试将选定的规划 schema 恢复到另一个临时数据库，确认不包含其他 schema。未指定归档时，参考库测试仍检查沙箱密钥和无效输入。提供 [release02 归档](../../scripts/dev-db/README.md) 的绝对路径后，测试通过私有套接字恢复数据，主动破坏临时副本以验证自动修复，并确认规划备份不含参考库。输入归档保持不变。

```sh
PLANNING_ORTOOLS_PYTHON=/absolute/path/venv/bin/python \
  node --test tests/planning/reference-cp-sat.test.mjs
REFERENCE_TEST_SOCKET=/absolute/path/private-socket REFERENCE_TEST_PORT=53643 \
  node --test tests/planning/reference.integration.test.mjs
```

- 第一条命令需要已安装 `ortools` 的 Python 解释器。它通过管道向 `scripts/planning/verify_schedule.py` 传入限定规模的合成排课问题，用 CP-SAT 独立比对结果。此检查不验证学业规则的提取准确性。
- 第二条命令使用 `$USER` 只读访问**独立恢复到本机的副本**，数据库名为 `postgres`。指定私有套接字目录的绝对路径（权限 0700）和匹配端口。检查该版本的 784 个专业、2,111 个版本、别名、示例归属及缺失的开课数据。设置 `REFERENCE_TEST_ALL=1` 可遍历全部要求树与示例上下文。仅在副本还包含预期的本地课程快照时设置 `REFERENCE_TEST_LIVE_COPY`。无需连接上游。
- 以下集成测试会**创建和删除 schema**。请在当前终端将 `DISPOSABLE_LOCAL_URL` 指向允许建 schema 的本机专用临时 PostgreSQL 测试库。测试覆盖审计记录保留、分享导入、接收迁移与撤销。避免凭证进入日志，也不要依赖环境文件中的默认数据库。

```sh
USER_DATA_INTEGRATION=1 USER_DATA_TEST_DATABASE_URL="${DISPOSABLE_LOCAL_URL:?}" \
  node --test tests/user-data/maintenance.integration.test.mjs \
    tests/user-data/sharing.integration.test.mjs tests/user-data/transfers.integration.test.mjs
```

以下四条命令各自创建并清理临时 PostgreSQL 18 数据库，无需启动 Next 或提供数据库连接。使用 Linux 或 WSL 普通用户，关闭当前终端的生产模式。两个 DEV 测试使用合成数据，功能矩阵还会重启沙箱以核对数据是否保留。未设置 `DEV_MATRIX_TEST` 时，仅运行文件中的离线检查。发布审计测试仅在 Linux 上启用，通过私有 Unix 套接字执行实际迁移，注入失败后检查回滚、旧版写入兼容和多连接锁等待。

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/snapshot-writes.test.mjs tests/user-data/discovery-offerings.test.mjs
DEV_MATRIX_TEST=1 node --test tests/development/feature-matrix.test.mjs
LIST_DISCUSSION_FIXTURES=1 node --test tests/development/list-discussions.test.mjs
PUBLICATION_PG18_TEST=1 node --test tests/user-data/publication-postgres.test.mjs
```

使用上文独立恢复的 release02 只读副本验证通识清单。没有 `REFERENCE_TEST_SOCKET` 时跳过。仅有参考库时请取消设置 `REFERENCE_TEST_LIVE_COPY`，此时应返回未知学分和空的目录匹配结果。副本另含符合样例的本地公开课程快照时，设置 `REFERENCE_TEST_LIVE_COPY=1` 验证标签、校区差异和配套实验课。

```sh
REFERENCE_TEST_SOCKET=/absolute/path/private-socket REFERENCE_TEST_PORT=53643 \
  node --test tests/planning/education-reference.integration.test.mjs
```

### 浏览器验收

按上文配置回环地址上的本地构建和 Chromium，在新的终端运行。脚本模拟访客、账号、贡献者和所有者会话，拦截应用接口并使用临时浏览器存储。运行期间可能写入本地截图和下载文件。无需真实登录、发送邮件、调用翻译服务或实际发布。

```sh
origin=http://127.0.0.1:3218
export BASE_URL=$origin USER_DATA_TEST_BASE_URL=$origin CALENDAR_TEST_BASE_URL=$origin
export PLANNING_TEST_BASE_URL=$origin SEARCH_TEST_BASE_URL=$origin RMP_TEST_BASE_URL=$origin
node tests/community/comment-translation.browser.mjs
node tests/lists/review.browser.mjs "$origin"
node tests/user-data/nickname.browser.mjs
node tests/user-data/discovery.browser.mjs
node tests/user-data/favorite-picker.browser.mjs
node tests/user-data/collections.browser.mjs
node tests/user-data/compact-tabs.browser.mjs
node tests/catalog/responsive-layout.browser.mjs
node tests/catalog/course-drawer.browser.mjs
node tests/catalog/section-details-layout.browser.mjs
node tests/rmp/period-layout.browser.mjs
node tests/calendar/agenda-and-sharing.browser.mjs
CALENDAR_TEST_WIDTH=390 node tests/calendar/workspace.browser.mjs
node tests/planning/next-term.browser.mjs
node tests/planning/board-assignment.browser.mjs
node tests/planning/sample-gallery.browser.mjs
node tests/planning/search.browser.mjs
node tests/planning/workspace.browser.mjs
node tests/planning/course-results.browser.mjs
node tests/planning/report-guide.browser.mjs
node tests/planning/simulation.browser.mjs
```

- **讨论与课单。** 上文讨论流程中的官方汇总应为只读，发言后学期选择应重置。翻译流程按需发送选中的评论和目标语言，并可切回原文。课单审核在 1280、390 和 320 像素下使用 PGlite。审核期间若提议被替换，旧版合并必须停用，并要求重新选择。检查版本恢复、撤回、脱离原课单及署名隐私。
- **账号与收藏。** 分别检查新用户和已配置资料用户的昵称可见性。课程发现使用合成计划在本机筛选课程、教师和班次。收藏夹测试让两个标签页在同一把 IndexedDB 写锁后排队，验证双击、存储配额不足及其他标签移除收藏后浮层关闭。检查收藏夹操作、按范围导出和紧凑的科目分组。
- **课程与评价。** 长标题应在课程号和学期下方换行。检查各类评价情绪计数、课程组成与授课方式多选，以及教师评价范围是否位于邮箱下方。
- **日程。** 官方日期使用限制尺寸的只读面板。另一标签页修改日程或删除所属日历时应保留草稿并停用保存。省略 `CALENDAR_TEST_WIDTH` 可覆盖全部视口。检查提醒、ICS 导出及分享响应延迟时的撤销结果。
- **规划。** 检查专业对应的示例、分页、依据、推荐不可用状态和目标学期放置。遇到 429 后重试应保留查询内容。移动课程后焦点应跟随。取消删除或替换课表应保留原数据。禁止重复添加相同的避开时段。

使用 `COMMENT_TRANSLATION_OUTPUT` 和 `LIST_SCREENSHOTS` 可以启用截图。课程发现、下一学期推荐和示例课表默认分别写入 `.cache/discovery-browser`、`.cache/next-term`、`.cache/sample-plans`。可分别用 `USER_DATA_SCREENSHOT_DIR`、`PLANNING_NEXT_TERM_OUTPUT`、`PLANNING_SAMPLE_OUTPUT` 更改目录。每次运行使用独立目录，可避免覆盖已有证据。

课程抽屉截图默认写入 `.cache/course-drawer`，可用 `COURSE_DRAWER_OUTPUT` 改到单独目录。以下传输检查只需要 Node 和 Playwright Chromium。脚本拦截页面、模块、地理服务和提交请求，不需要启动应用、提供凭证或查询真实 IP。

```sh
node tests/user-data/publication-transport.browser.mjs
```

### 使用本地 release02 的浏览器检查

在单独的本地副本中，按[本地规划参考库指南](../../scripts/dev-db/README.md)配置 `WAHO_PLANNING_REFERENCE_DUMP`，运行 `pnpm dev --no-tailscale -H 127.0.0.1 -p 3219`。确认启动日志已核实 release02，且当前端口对应这份沙箱。在另一终端运行下列检查。

```sh
BASE_URL=http://127.0.0.1:3219 node tests/planning/reference.browser.mjs
```

默认读取沙箱中的真实参考库，验证 784 个专业、版本、规则、通识及规划请求不会携带私人选课依据。若要验证八学期负荷、草案保存和开班信息不可用时的恢复流程，在测试终端同时提供 `REFERENCE_TEST_LIVE_COPY=1`、`REFERENCE_TEST_SOCKET` 和 `REFERENCE_TEST_PORT`。套接字目录必须由当前用户持有，权限为 0700，并指向含预期公开课程快照的本地只读副本。截图默认保存在 `.cache/planning-reference`，可通过 `PLANNING_REFERENCE_OUTPUT` 更改。

### 仅在一次性 DEV 沙箱中写入

**以下两个浏览器测试会实际写入本地数据库。** 每轮使用独立、可丢弃的本地项目副本和全新的默认合成数据。在启动终端取消设置 `WAHO_PLANNING_REFERENCE_DUMP`，使用专用回环端口。仅换端口无法隔离同一项目副本的数据库。

```sh
pnpm dev --no-tailscale -H 127.0.0.1 -p 3220
```

确认服务使用本机 DEV 样例账号后，在另一终端选择一条命令。社区脚本要求显式指定不小于 1024 且不为 3000 的端口。

```sh
LIST_SANDBOX_WRITE=1 node tests/lists/collaboration.browser.mjs http://127.0.0.1:3220
COMMUNITY_SANDBOX_WRITE=1 node tests/development/community-samples.browser.mjs http://127.0.0.1:3220
TRANSFER_SANDBOX_WRITE=1 node tests/development/transfer-practice.browser.mjs http://127.0.0.1:3317
```

课单测试会创建并删除原课单，解除关联后保留作者的私有副本。社区测试用 Alex 和 Robin 验证手动样例翻译与未认证拒写，会留下收藏、投票、评论和操作历史。两者均阻止浏览器访问外部站点。可分别用 `LIST_SCREENSHOTS` 和 `COMMUNITY_SCREENSHOTS` 指定工作树外的截图目录。

换机练习仅接受端口 3317 上的临时样例服务。Alex 与 Jordan 分别登录两个隔离浏览器上下文，完成一笔转存，验证授权前禁止领取、重复项处理与刷新后的收藏。操作记录留在样例库中，无需手填凭据。课单测试还会延迟同一账号创建副本后的跳转，检查等待期间不能删除主课单，并验证取消确认与刷新后恢复。

## 界面与开发环境回归

[界面参考](design/interaction-patterns.md)按功能列出设计依据。浏览器检查使用上文的回环地址构建、模拟数据、浏览器存储和本地检查文件，不发布内容或调用学校服务。Node 测试需安装项目依赖并使用非 root 账号，无需预先启动网站或外部数据库。

```sh
node --test tests/development/dev-session.test.mjs tests/layout/core-icons.test.mjs
origin=http://127.0.0.1:3218
export GUIDE_TEST_BASE_URL=$origin NAV_TEST_BASE_URL=$origin USER_DATA_TEST_BASE_URL=$origin
node tests/reference/legal.browser.mjs
node tests/layout/floating-actions.browser.mjs
node tests/layout/component-contracts.browser.mjs
node tests/user-data/landscape-focus.browser.mjs
node tests/user-data/share-transfer-codes.browser.mjs
node tests/translation/onboarding.browser.mjs
node tests/catalog/experience.browser.mjs
node tests/diagnostics/diagnostics.browser.mjs
BASE_URL=$origin node tests/catalog/evaluation-tabs.browser.mjs
BASE_URL=$origin node tests/catalog/section-details-layout.browser.mjs
CALENDAR_TEST_BASE_URL=$origin node tests/calendar/workspace.browser.mjs
REVIEW_STRICT=1 node tests/ui-review/catalog-recovery.mjs "$origin" "$(mktemp -d)/notices" notice
```

- 启动器测试创建临时 PostgreSQL 18 实例，确认重复启动不影响现有数据，随后关闭并移除临时实例。还会校验进程和端口，以及 `--no-tailscale` 的两种传参方式。图标测试在本地比对源码与已打包的 Lucide 图标。
- 条款测试在 320、768 和 1440 像素下核对语言和章节锚点。悬浮操作测试实际点击收藏和反馈，并检查目录同步状态和统计排行中的一位数搜索次数未被遮挡。触屏用例在屏幕边角放置教师姓名和课程评分，核对返回按钮没有挡字且可回到页首。发现好课列表在四种宽度下检查反馈入口旁的整行点击区域。SSLE 名单实测还会检查手机上日期与截止说明保持在同一行。课单用例检查标签按钮的无障碍名称和导入后标签计数的可见性。课程抽屉检查问卷截止日期、时间与时区同一行显示。最近记录只在有隐藏内容的一侧显示阴影。把 `NAV_TEST_BASE_URL` 指向开发服务，还会检查弹窗中的 DEV 面板和 Escape 关闭顺序。组件检查包含找不到页面时的反馈入口。
- 横屏焦点测试检查收藏夹与学期规划的键盘操作。分享和转存测试点击、替换和粘贴验证码。翻译引导检查首次可见时机、行内位置、滚动、重试和设置。诊断检查逐项同意、部分勾选和失败重试，报告提交被拦截。
- 课程交互测试在本机运行生产构建，拦截接口请求，检查课程信息、缩放与返回、更新通知和 DEV 操作。重放翻译引导时，验证手机面板挡住翻译按钮期间不显示提示，关闭面板后引导出现，跳过后原偏好不变。
- 评价页签区分问卷开放和选课余位，同一班次多位教师只计一次。班次详情检查键盘焦点位于固定页签下方。日历检查新增和编辑事件的字段。首次语言提示测试检查导航和页脚的实际点击位置，每次使用新的输出目录。
- 课单检查还涵盖编辑提示、专业别名、候选项、自定义标签、长收藏夹名、跨分组选择与合并选项。反馈检查涵盖可选的日志预览、单独同意附上日志及提交回执。

验证本地数据库时，在另一终端启动 `pnpm dev -H 127.0.0.1`。使用未修改的样例数据。下列命令读取本地测试库，建立本地会话，可能写入本地统计或偏好，无需生产库。

```sh
DEV_TEST_LOOPBACK_ONLY=1 node tests/development/sandbox.browser.mjs http://127.0.0.1:3000
RMP_TEST_SEED=1 RMP_TEST_BASE_URL=http://127.0.0.1:3000 RMP_TEST_OUTPUT=.cache/rmp-seed node tests/rmp/library.browser.mjs
```

第一项模拟两秒登录限流，验证重试提示与恢复，再验证最近记录样例不影响原有搜索、记录偏好或标签页位置，还会验证访客和学生不能读取后台报告，Alex 可以进入开发库的账号与 RMP 工作台。Chromium 把局域网和 Tailscale 测试地址映射至回环地址。启用回环测试标志时，独立预览端口应拒绝这两个地址，回环来源仍完整验证来回切换。在受信任的网络使用默认启动方式时，去掉该标志以验证手机预览往返。教师库测试使用哥伦布样例并拦截历史补充数据。省略 `RMP_TEST_SEED=1` 时要求具备完整教师数据集。

## 课程存储与历史搜索

将 `DATABASE_URL` 指向一次性 PostgreSQL，执行 `CATALOG_DATABASE_TEST=1 node --test tests/catalog/compact-storage.integration.test.mjs tests/catalog/changes.integration.test.mjs tests/search/shared-archives.integration.test.mjs`。测试创建并移除唯一命名的 schema，重放迁移及中断的变化整理，核对全部逻辑字段，并在多次相同发布后恢复固定历史搜索。全程无需访问上游。

搜索回归覆盖旧存储格式的固定游标、v11 清单原位升级、六类产物损坏、并发维护锁和冷归档恢复。测试通过数据库触发器中断块清理，再运行维护任务，检查失败运行留下的无引用块被回收，已发布索引仍然可读。搜索结果测试核对候选过滤后的匹配项和排序。

存储测试交错插入多个学期和失败的发布，迁移中从另一连接核对全部逻辑行和采集时间，验证写入锁互斥，并在隔离后将已归档的递补版本恢复到热表。

## 本地测试库覆盖

`tests/development/sandbox.browser.mjs` 还会从新库读取公开、个人和已收藏课单、RMP 评价下的讨论及两个审核收件箱。请使用尚未修改过的样例数据运行该测试。

- `tests/development/database.test.mjs` 检查开发库隔离、同源模拟登录和拒绝非私网连接。
- `tests/development/preview.test.mjs` 检查公开接口白名单与凭据隔离。
- `tests/development/scenarios.test.mjs` 要求每个 API 路由都登记测试场景。
- `tests/development/catalog-seed.test.mjs` 在 PGlite 中验证搜索、余位、历史转换和大纲。

浏览器检查还会在 Chromium 内把两个私网地址映射至回环地址。请用默认网络配置运行 `pnpm dev`，以检查手机视图下的模拟登录与预览端口切换。执行 `node --test tests/development/*.test.mjs`。数据库保护、公开预览、场景清单和目录种子测试检查连接隔离、匿名路由、API 覆盖、搜索、快照、余位、大纲和历史课号，使用本地样例、注入的请求处理器与内存 PostgreSQL。执行 `pnpm dev:db` 可在真实本地 PostgreSQL 中初始化并检查行数。启动 `pnpm dev` 后，按下文配置 Playwright，执行 `node tests/development/sandbox.browser.mjs http://127.0.0.1:3000`。该流程创建本地测试会话，检查有数据库支持的接口和预览切换，浏览器隔离外部请求，无需生产数据库。

## 默认检查

`tests/catalog/coverage.integration.test.mjs` 在内存 PGlite 中执行目录迁移和真实 SQL，检查运行与学期的索引条件、热数据与归档班次计数、旧记录的空分类、原只读角色权限，以及发布触发器，覆盖异常发布拦截、正常变化与新学期、隔离备份、归档不可变性和变更历史过滤。仅使用合成数据和本地临时文件，不连接外部服务或生产数据库。运行 `node --test tests/catalog/coverage.integration.test.mjs`。

`tests/search/generation-fallback.test.mjs` 通过注入加载器验证同学期回退、最多三个版本、循环拦截、请求和排队截止时间以及固定游标隔离；默认不调用外部服务、不持久写入。设置 `CATALOG_DATABASE_TEST=1` 后还会验证真实 PostgreSQL 只读查询取消与唯一池连接名额的复用。运行 `node --test tests/search/generation-fallback.test.mjs`，或 `CATALOG_DATABASE_TEST=1 node --env-file-if-exists=.env.local --test tests/search/generation-fallback.test.mjs`。

`tests/catalog/sync-safety.test.mjs` 还覆盖 null 学期占位、异常筛选项分类、受限重试日志和维护错误凭据脱敏；使用合成响应，不请求网络。

使用 `node --test tests/catalog/pagination-repair.test.mjs` 离线验证合成分页，无需数据库。测试覆盖教学形式统计不完整时，使用完整的教学时段计数补回跨页重叠造成的遗漏。按时段拆分后，选中的筛选项和每个班次的 `sessionCode` 必须与请求一致，结果必须覆盖已暂存的班次，且不同时段之间不能出现相同的班次号。

若要验证断点补查、校区分布冲突、暂存时段冲突、准备索引时中断和保留旧版，将 `DATABASE_URL` 指向一次性 PostgreSQL，运行 `CATALOG_DATABASE_TEST=1 node --test tests/catalog/sync-cli.integration.test.mjs`。该测试模拟 OSU 响应并调用实际同步命令，创建独立测试模式，结束时移除该模式。

课程诊断回归还覆盖父子身份核验与依据缺失／矛盾时拒绝处理、来源 JSON 路径、校验代码位置、传输底层原因，以及 Actions 摘要保留身份差异。运行 `node --test tests/catalog/sync-safety.test.mjs tests/catalog/workflow-diagnostics.test.mjs tests/catalog/inspection.test.mjs`。检查脚本测试按学期／班级比较身份，用注入的官方响应启动 CLI，并在内存 PGlite 中执行 SQL，验证校区变化仍能关联旧身份。它创建和删除临时预加载文件，不请求网络或连接外部数据库。`CATALOG_DATABASE_TEST=1 node --test tests/catalog/sync-cli.integration.test.mjs` 额外在隔离 PostgreSQL schema 中发布核验后的合成记录，再通过检查 CLI 的只读事务比对该存档。它需要 `DATABASE_URL`，只创建和删除随机测试 schema，不请求官方服务。

规划审查回归覆盖失败修读后的重修、独立审计记录、重复占位项、JSONB 键顺序变化后的重试，以及仅含明确可选课程的通用模板。`tests/planning/import-profile.test.mjs` 还使用 PDF.js 提取浏览器合成 PDF 后验证自动识别。浏览器工作区脚本通过自定义选择框选项操作，并在刷新后核对恢复的标签。私有 HAR 对比遇到学分冲突会失败。统计隐私测试覆盖规划页面访问、元数据白名单、弹窗与私密选择器浮层回放屏蔽、自定义选择器埋点和分享路径脱敏。可通过 `pnpm test` 执行，浏览器与私有文件脚本仍按下文说明显式运行。

在仓库根目录使用 Node.js 24+ 并安装依赖后运行：

```sh
pnpm test
pnpm test:python
pnpm typecheck
pnpm lint
pnpm lint:docs
pnpm build
```

`pnpm test` 使用 Node 测试运行器执行 `tests/**/*.test.mjs`，数据库／在线项目默认跳过。Python 使用 unittest discovery，需要采集和研究模块的 Python 依赖。类型、lint、CSS、文档及构建检查与单元测试分开。

```sh
node --test tests/search/exact-route.test.mjs
python3 -m unittest tests.rmp.test_course_matching
```

## 数据库与外部服务开关

使用独立测试库或已备份的开发库。schema 测试建立随机临时 schema，结束后回滚或清理，需要建 schema 权限。按需开启的 RMP 数据查询使用只读事务。默认的原始数据保护测试在 PGlite 内存库中重复执行迁移，验证三张源表的删除和清空保护，全程不读 `DATABASE_URL`。普通迁移／采集命令不一定具备同样隔离，不能把它们当成测试直接执行。

| 开关                           | 范围与影响                                       |
| ------------------------------ | ------------------------------------------------ |
| `CATALOG_DATABASE_TEST=1`      | 临时 schema 中的快照、学期主版本和命令恢复       |
| `SYLLABUS_DATABASE_TEST=1`     | 临时 schema 中的大纲索引、正文留存与往年参考匹配 |
| `TRANSLATION_DATABASE_TEST=1`  | 临时 schema 中的节点协调与使用汇总               |
| `RMP_INTEGRATION_TESTS=1`      | 只读现有 RMP、课程和评价数据                     |
| `RMP_RESEARCH_DATABASE_TEST=1` | Python 身份证据的临时数据库测试                  |
| `CATALOG_LIVE_TEST=1`          | 真实请求 OSU 并写入隔离存储，不属于默认检查      |

```sh
RMP_INTEGRATION_TESTS=1 CATALOG_DATABASE_TEST=1 SYLLABUS_DATABASE_TEST=1 TRANSLATION_DATABASE_TEST=1 \
  node --env-file-if-exists=.env.local --test tests/**/*.test.mjs
RMP_RESEARCH_DATABASE_TEST=1 python3 -m unittest tests.test_identity_research_db
```

`DATABASE_URL` 只从环境或 `.env.local` 读取，不复制到命令和报告。Python 数据库测试需先将变量加载到当前 shell。跳过表示未执行，不算通过；在线验证受源服务影响，结果单独报告。

## 浏览器验证

课程更新脚本使用 `CHANGES_TEST_BASE_URL`／`CHANGES_TEST_OUTPUT`；`CATALOG_CHANGES_REAL_TEST=1` 额外只读检查实际数据库分页。

先启动开发服务，或 build 后 start。`.browser.mjs` 是独立脚本，不包含在 `pnpm test` 中；需安装 Playwright、Chromium 及其系统依赖。环境无法解析模块时，`PLAYWRIGHT_MODULE` 可指定绝对模块文件 URL，`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 可指定浏览器程序。

| 分类           | 地址／输出变量                                                             | 数据与网络                                              |
| -------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| 导航           | `NAV_TEST_BASE_URL`、`NAV_TEST_OUTPUT`                                     | 模拟数据不可用，真实操作导航、表单和键盘                |
| RMP            | `RMP_TEST_BASE_URL`、`RMP_TEST_OUTPUT`                                     | 教师库／线索读取真实本地 API；分区布局使用夹具          |
| 大纲           | `SYLLABUS_TEST_BASE_URL`、`SYLLABUS_TEST_OUTPUT`                           | 体验使用夹具，真实布局读取保存正文，字体直连官方 CDN    |
| 搜索           | `SEARCH_TEST_BASE_URL`、`SEARCH_TEST_OUTPUT`                               | 精确直连／索引回退使用确定性响应                        |
| 日历工作区     | `CALENDAR_TEST_BASE_URL`、`CALENDAR_SCREENSHOT_DIR`、`CALENDAR_TEST_WIDTH` | 隔离的合成日历，全部 API 请求使用模拟响应               |
| 结课与成绩 | `PLANNING_TEST_BASE_URL`、`PLANNING_SCREENSHOT_DIR` | 合成学期、模拟全部 API、仅写浏览器测试存储与截图 |
| 模拟排课       | `PLANNING_TEST_BASE_URL`、`PLANNING_SCREENSHOT_DIR`                        | 合成可选班次，全部 API 请求使用模拟响应                 |
| 独立规划工作区 | `PLANNING_TEST_BASE_URL`、`PLANNING_WORKSPACES_SCREENSHOT_DIR`             | 独立方案、收藏及公开方案转存，全部 API 请求使用模拟响应 |

其他脚本的专用变量在文件开头列出，默认通常为 localhost:3000 与临时输出目录。使用独立浏览器上下文：测试会更改本机收藏／偏好、拦截请求，并可能下载文件，不会发布评价或投票。翻译和引导使用受控模型响应，模型下载相关检查应使用隔离浏览器配置。

```sh
node tests/layout/navigation.browser.mjs
node tests/rmp/library.browser.mjs
node tests/syllabus/experience.browser.mjs
node tests/syllabus/fonts.browser.mjs
```

Windows 测试进程无法解析 Linux 包链接时，`FONT_TEST_DOCUMENT_FILE` 可传入 `officialSyllabusFrame` 生成的文件；`SYLLABUS_DOCUMENT_FILE` 可传入官方文档响应进行真实版式和 PDF 检查。截图、PDF、基准 JSON 和源捕获应放在未跟踪的产物目录。

## 逐脚本目录

每行说明一个脚本的主要目的。完整夹具、断言和启用条件在源文件内；某些集成文件同时含有确定性单元检查和受开关控制的数据库检查。

### 学业依据、目录写入和协作回归

| 脚本                                                                                                                     | 类型      | 用途                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------- |
| [tests/calendar/publication-update.test.mjs](../../tests/calendar/publication-update.test.mjs)                           | PGlite    | 备份与公开日历更新在同一事务内记录审计，核验隐私字段、过期链接与回滚                           |
| [tests/lists/draft-review.test.mjs](../../tests/lists/draft-review.test.mjs)                                             | 单元      | 草稿错误定位、完整开课标识及按显示顺序复制去重课程号并保留小数后缀                             |
| [tests/planning/academic-evidence.test.mjs](../../tests/planning/academic-evidence.test.mjs)                             | 单元      | 先修、年级和课程发现分别使用已修、在修和计划记录                                               |
| [tests/planning/import-evidence.test.mjs](../../tests/planning/import-evidence.test.mjs)                                 | 单元      | 考试和转学分标题不能证明修读，重新导入仅保留匹配修读记录的个人选择                             |
| [tests/planning/education-browser.test.mjs](../../tests/planning/education-browser.test.mjs)                             | 单元      | 通识清单有效期、本科课程标签、适用范围及数据库访问前的请求校验                                 |
| [tests/planning/reference-coverage.test.mjs](../../tests/planning/reference-coverage.test.mjs)                           | 单元      | 独立子组、课程门数、学分、精确门槛、重复归属及进度估算                                         |
| [tests/planning/reference-placement.test.mjs](../../tests/planning/reference-placement.test.mjs)                         | 单元      | 从通识及示例添加时保留已有落点、校区和学期，不采用纸面学分                                     |
| [tests/planning/reference-workload.test.mjs](../../tests/planning/reference-workload.test.mjs)                           | 单元      | 利用公开学期数据在本机核对已排负荷，拒绝不匹配的发布批次、校区和学段                           |
| [tests/planning/next-term-constraints.test.mjs](../../tests/planning/next-term-constraints.test.mjs)                     | 单元      | 生成和保存时复核已排课程的先修、同修、排他、年级、剩余选择数及负荷                             |
| [tests/user-data/publication-retries.test.mjs](../../tests/user-data/publication-retries.test.mjs)                       | PGlite    | 报告幂等性、重试不匹配、链接复用、复制权限及审计失败回滚                                       |
| [tests/user-data/publication-storage.test.mjs](../../tests/user-data/publication-storage.test.mjs)                       | PGlite    | 分别校验加密双栈地址与入口证据，服务时钟变化不重复存储当日相同观测                             |
| [tests/catalog/snapshot-writes.test.mjs](../../tests/catalog/snapshot-writes.test.mjs)                                   | 本地 PG18 | 快照数据行与 WAL 开销、分页重叠、检查点中断及并发恢复                                          |
| [tests/user-data/discovery-offerings.test.mjs](../../tests/user-data/discovery-offerings.test.mjs)                       | 本地 PG18 | 按校区及课号合并课程发现结果，要求学段依据一致                                                 |
| [tests/development/feature-matrix.test.mjs](../../tests/development/feature-matrix.test.mjs)                             | 本地 PG18 | 精确样例翻译和安全表名，启用数据库后核验隐私、加密证据及重启后的样例身份                       |
| [tests/development/list-discussions.test.mjs](../../tests/development/list-discussions.test.mjs)                         | 本地 PG18 | 认证发布与审核权限、课单归属、评论学期、投票、分页及反馈版本                                   |
| [tests/user-data/publication-postgres.test.mjs](../../tests/user-data/publication-postgres.test.mjs)                     | 本地 PG18 | 迁移回滚、旧记录兼容、报告和规划分享并发重试、受众核验及链接复制与撤销竞争                     |
| [tests/planning/education-reference.integration.test.mjs](../../tests/planning/education-reference.integration.test.mjs) | 只读      | 用有或无本地目录快照的 release02 副本核实通识范围、来源版本和配套实验课                        |
| [tests/user-data/publication-transport.browser.mjs](../../tests/user-data/publication-transport.browser.mjs)             | 浏览器    | 拦截 Chromium 全部请求，核对双栈、备用路径、停用模式和请求头隐私                               |
| [tests/catalog/course-drawer.browser.mjs](../../tests/catalog/course-drawer.browser.mjs)                                 | 浏览器    | 320、390 和 1280 像素中英界面检查课名换行、书签、筛选、讨论与反馈图标、教师关联及 RMP 只读赞踩 |
| [tests/planning/board-assignment.browser.mjs](../../tests/planning/board-assignment.browser.mjs)                         | 浏览器    | 看板按实际落点查询，匹配不唯一或学期、校区、学段不符时学分保留未知                             |
| [tests/planning/reference.browser.mjs](../../tests/planning/reference.browser.mjs)                                       | 浏览器    | 专业版本、要求树、通识与目录可用性，可选逐学期负荷、创建草案和异常恢复                         |
| [tests/lists/collaboration.browser.mjs](../../tests/lists/collaboration.browser.mjs)                                     | DEV 写入  | Alex、Jordan 与访客验证发布、私有副本、冲突提议、合并、恢复及解除关联                          |
| [tests/development/community-samples.browser.mjs](../../tests/development/community-samples.browser.mjs)                 | DEV 写入  | MATH 1151 跨学期评论、手动样例翻译、收藏、投票、指定学期发布和未认证用户拒写                   |

### 新增规划、日历与分享检查

| 脚本                                                                                             | 类型   | 目的                                                                                                                                               |
| ------------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/planning/scenarios.test.mjs](../../tests/planning/scenarios.test.mjs)                     | 单元   | 独立方案隔离、合并恢复、账号日历归属、公开副本白名单及旧版读取／新版写入兼容                                                                       |
| [tests/planning/sharing.test.mjs](../../tests/planning/sharing.test.mjs)                         | 集成   | 内存 PGlite 验证能力链接权限、账号间重试隔离、快照和期限冲突、所有者撤销、过期、容量与规划快照脱敏                                                 |
| [tests/planning/favorites.test.mjs](../../tests/planning/favorites.test.mjs)                     | 单元   | 混合收藏导入课程、避免重复移动及保留历史课程事实                                                                                                   |
| [tests/planning/favorites-export.test.mjs](../../tests/planning/favorites-export.test.mjs)       | 单元   | 收藏与分类的原子转存、容量校验及本地存储失败回滚                                                                                                   |
| [tests/planning/course-results.test.mjs](../../tests/planning/course-results.test.mjs) | 单元 | 按次修读成绩、整学期结课、重复报告、重修、校区与先修学分边界。使用内存数据，不写入数据库。 |
| [tests/planning/course-results.browser.mjs](../../tests/planning/course-results.browser.mjs) | 浏览器 | 中英文四种宽度。检查整学期和单课结课、迟到的学分响应、成绩冲突、撤销、重载与隐私。 |
| [tests/planning/export-steps.test.mjs](../../tests/planning/export-steps.test.mjs) | 单元 | 核对 Student Plan 与两种审核视图的步骤、格式切换及版本选择顺序。 |
| [tests/planning/export-timeline.test.mjs](../../tests/planning/export-timeline.test.mjs) | 单元 | 核对播放边界、时间进度、复选框和菜单点击次序、曲线移动与精确落点。 |
| [tests/planning/report-sources.test.mjs](../../tests/planning/report-sources.test.mjs) | 单元 | 按来源区分报告，检查移除与清空的边界、备注保留、日历、独立方案及混合来源保护。 |
| [tests/planning/report-guide.browser.mjs](../../tests/planning/report-guide.browser.mjs) | 浏览器 | 在 320、390、768、1440 像素下，用中英文合成数据检查两种审核视图的推荐星标、三种格式说明、键盘切换、动画、减少动态效果、选择文件、确认移除和重载。使用 `PLANNING_TEST_BASE_URL` 与 `PLANNING_SCREENSHOT_DIR`。 |
| [tests/planning/course-status.test.mjs](../../tests/planning/course-status.test.mjs)             | 单元   | 个人注册标注独立保存、原状态保留及刷新报告后保留标注                                                                                               |
| [tests/user-data/share-groups.test.mjs](../../tests/user-data/share-groups.test.mjs)             | 单元   | 课程／学期／校区分组、教师身份隔离及旧版父课程上下文的保守恢复                                                                                     |
| [tests/catalog/workflow-diagnostics.test.mjs](../../tests/catalog/workflow-diagnostics.test.mjs) | 单元   | 可定位的工作流注解与摘要、覆盖率差异表、日志上限及凭据／命令注入保护                                                                               |
| [tests/calendar/workspace.browser.mjs](../../tests/calendar/workspace.browser.mjs)               | 浏览器 | 重新进入和延迟订阅刷新时的日历选中状态、受限滚动、不同来源的周预览、预览下方的个人日历操作、方向键导航、手机详情、多次提醒及模拟登录分享／撤销时序 |
| [tests/planning/simulation.browser.mjs](../../tests/planning/simulation.browser.mjs)             | 浏览器 | 精准课次冲突与满班并列提示、主按钮悬停对比度、关闭按钮焦点方向键、实时余位／候补、自动／固定方案与响应式保存 覆盖会议详情开关、外部控件焦点和 Escape。                         |
| [tests/planning/workspaces.browser.mjs](../../tests/planning/workspaces.browser.mjs)             | 浏览器 | 检查方案隔离、导入导出、分享重试与复制权限，以及桌面和手机的备选课边框、选择与移除操作和紧凑培养要求。                                             |

上述 `.test.mjs` 文件通过 `pnpm test` 运行，也可用 `node --test <脚本>` 单独执行。它们使用受控本地输入，不请求网络服务。分享集成测试在内存 PGlite 数据库中执行迁移与权限、过期、容量检查，不需要外部数据库或启用开关。工作流诊断测试创建并删除临时日志和摘要文件；其他单元测试使用内存存储，不做持久写入。

这些浏览器脚本需要已启动的本地应用，以及上文的 Playwright／Chromium 配置。它们使用独立浏览器上下文，全部 API 请求均为模拟响应，只写入合成浏览器存储和截图产物，不写生产数据或请求外部来源。地址与输出变量见上表；workspaces 使用的输出变量与模拟排课不同。

只检查某个日历布局时，可将 `CALENDAR_TEST_WIDTH` 设为 `320`、`375`、`376`、`380`、`384`、`389`、`390`、`768` 或 `1440`。完整验收时不设置此变量，以执行九个尺寸；检查实际事件位置和时长、时间标签可读性，以及窄屏断点附近课程代码的完整字符边界。模拟登录的分享生命周期仍会执行。

```sh
node tests/calendar/workspace.browser.mjs
node tests/planning/course-results.browser.mjs
node tests/planning/report-guide.browser.mjs
node tests/planning/simulation.browser.mjs
node tests/planning/workspaces.browser.mjs
```

### 新增账号与大纲检查

| 脚本                                                                                                 | 类型 | 目的                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| [tests/user-data/draft-guard.test.mjs](../../tests/user-data/draft-guard.test.mjs)                   | 单元 | 草稿注册表、链接／刷新提示及前进后退恢复；模拟历史，不联网或写入                                             |
| [tests/user-data/institutional-policy.test.mjs](../../tests/user-data/institutional-policy.test.mjs) | 单元 | 学校邮箱精确域名和主动公开字段；无服务或写入                                                                 |
| [tests/user-data/network-fallback.test.mjs](../../tests/user-data/network-fallback.test.mjs)         | 单元 | 模拟降级、取消边界、无坐标／凭据及内网地址排除；不发送外部请求                                               |
| [tests/user-data/share-scope.test.mjs](../../tests/user-data/share-scope.test.mjs)                   | 单元 | 内存存储验证账号与游客切换时的能力缓存隔离                                                                   |
| [tests/syllabus/translation.test.mjs](../../tests/syllabus/translation.test.mjs)                     | 单元 | 覆盖 Unicode 分块、双语与替换 HTML、安全换行、取消操作及翻译时间线中的活动和链接。模拟翻译，无需服务或写入。 |
| [tests/syllabus/cjk-font.test.mjs](../../tests/syllabus/cjk-font.test.mjs)                           | 单元 | 本地 WOFF2 解码、真实中文字形和 OFL 署名；无写入                                                             |

### analytics

| 脚本                                                                                       | 类型 | 用途                             |
| ------------------------------------------------------------------------------------------ | ---- | -------------------------------- |
| [tests/analytics/audit.test.mjs](../../tests/analytics/audit.test.mjs)                     | 单元 | 统计分页、生产流量隔离与隐私过滤 |
| [tests/analytics/search-outcomes.test.mjs](../../tests/analytics/search-outcomes.test.mjs) | 单元 | 搜索结果状态、计数口径与错误区分 |
| [tests/analytics/umami.test.mjs](../../tests/analytics/umami.test.mjs)                     | 单元 | 事件字段、搜索标签与输入规范化   |

### catalog

| 脚本                                                                                                       | 类型   | 用途                                                                                                 |
| ---------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| [tests/calendar/presentation.test.mjs](../../tests/calendar/presentation.test.mjs)                         | 单元   | 手机完整课号、同日／全天紧凑时间和有效分享过期边界                                                   |
| [tests/planning/simulation-availability.test.mjs](../../tests/planning/simulation-availability.test.mjs)   | 单元   | 每次模拟实时读取、受限并发、取消、清除旧值及余位／候补状态                                           |
| [tests/catalog/availability.test.mjs](../../tests/catalog/availability.test.mjs)                           | 单元   | 实时席位与归档数据隔离                                                                               |
| [tests/catalog/browser-transport.test.mjs](../../tests/catalog/browser-transport.test.mjs)                 | 单元   | 官方直连、发现配置与副本回退                                                                         |
| [tests/catalog/detail-refresh.test.mjs](../../tests/catalog/detail-refresh.test.mjs)                       | 单元   | 详情去重、取消和过期响应隔离                                                                         |
| [tests/catalog/empty-card.browser.mjs](../../tests/catalog/empty-card.browser.mjs)                         | 浏览器 | 搜索卡片无数据时只显示文本                                                                           |
| [tests/catalog/exact-search.test.mjs](../../tests/catalog/exact-search.test.mjs)                           | 单元   | 完整课程代码解析与学科筛选                                                                           |
| [tests/catalog/experience.browser.mjs](../../tests/catalog/experience.browser.mjs)                         | 浏览器 | 完整页面操作、响应式布局与滚动                                                                       |
| [tests/catalog/filters.browser.mjs](../../tests/catalog/filters.browser.mjs)                               | 浏览器 | 在七种宽度验证校区顺序、双语选项层级、收起菜单的单行值、分类边框、官方选项原文、键盘导航和面板高度。 |
| [tests/catalog/floating-controls.test.mjs](../../tests/catalog/floating-controls.test.mjs)                 | 单元   | 回顶等悬浮控件的视口避让                                                                             |
| [tests/catalog/live-sync.integration.test.mjs](../../tests/catalog/live-sync.integration.test.mjs)         | 集成   | 真实官方全量同步到隔离存储                                                                           |
| [tests/catalog/inspection.test.mjs](../../tests/catalog/inspection.test.mjs)                               | 单元   | 稳定身份差异、校区变化及失败上下文；注入 HTTP、内存 SQL、临时文件，无外部服务                        |
| [tests/catalog/official-availability.test.mjs](../../tests/catalog/official-availability.test.mjs)         | 单元   | 固定官方空位地址、限流与匿名请求                                                                     |
| [tests/catalog/official-exact.test.mjs](../../tests/catalog/official-exact.test.mjs)                       | 单元   | 精确编号、筛选、跨页和校区边界                                                                       |
| [tests/catalog/pagination-repair.test.mjs](../../tests/catalog/pagination-repair.test.mjs)                 | 单元   | 校区漏班、重复命中、拆分歧义与身份冲突                                                               |
| [tests/catalog/permanent-archive.test.mjs](../../tests/catalog/permanent-archive.test.mjs)                 | 单元   | 永久副本不会被旧清理选项删除                                                                         |
| [tests/catalog/presentation.test.mjs](../../tests/catalog/presentation.test.mjs)                           | 单元   | 学生层级与线上授课显示证据                                                                           |
| [tests/catalog/ranked-search.test.mjs](../../tests/catalog/ranked-search.test.mjs)                         | 单元   | 字段相关性、排序与分页边界                                                                           |
| [tests/catalog/related-search.test.mjs](../../tests/catalog/related-search.test.mjs)                       | 单元   | 近似学科与官方请求次数边界                                                                           |
| [tests/catalog/request-pool.test.mjs](../../tests/catalog/request-pool.test.mjs)                           | 单元   | 请求并发、去重、优先级与取消                                                                         |
| [tests/catalog/search-debug.browser.mjs](../../tests/catalog/search-debug.browser.mjs)                     | 浏览器 | 调试模拟与真实搜索隔离                                                                               |
| [tests/catalog/search-query.test.mjs](../../tests/catalog/search-query.test.mjs)                           | 单元   | 学科名、简称、歧义和筛选冲突                                                                         |
| [tests/catalog/search.browser.mjs](../../tests/catalog/search.browser.mjs)                                 | 浏览器 | 检索页面的匹配、分页与来源                                                                           |
| [tests/catalog/section-availability.test.mjs](../../tests/catalog/section-availability.test.mjs)           | 单元   | 班次实时空位与课程身份                                                                               |
| [tests/catalog/active-filters.test.mjs](../../tests/catalog/active-filters.test.mjs)                       | 单元   | 默认校区、取消校区限制与实际筛选计数；无服务或写入                                                   |
| [tests/catalog/section-filters.test.mjs](../../tests/catalog/section-filters.test.mjs)                     | 单元   | 多个筛选必须匹配同一班次                                                                             |
| [tests/catalog/smart-search.test.mjs](../../tests/catalog/smart-search.test.mjs)                           | 单元   | 检索规划、回退与原输入保留                                                                           |
| [tests/catalog/snapshots.integration.test.mjs](../../tests/catalog/snapshots.integration.test.mjs)         | 集成   | 不可变版本、发布与失败恢复                                                                           |
| [tests/catalog/sync-cli.integration.test.mjs](../../tests/catalog/sync-cli.integration.test.mjs)           | 集成   | 真实命令的断点恢复和损坏数据拒绝                                                                     |
| [tests/catalog/sync-safety.test.mjs](../../tests/catalog/sync-safety.test.mjs)                             | 单元   | 同步分页、计数和安全发布                                                                             |
| [tests/catalog/term-archives.integration.test.mjs](../../tests/catalog/term-archives.integration.test.mjs) | 集成   | 学期消失、删改和历史恢复                                                                             |
| [tests/catalog/transactions.test.mjs](../../tests/catalog/transactions.test.mjs)                           | 单元   | 事务提交、回滚与版本边界                                                                             |
| [tests/catalog/watch-selection.test.mjs](../../tests/catalog/watch-selection.test.mjs)                     | 单元   | 班次监控选择与本机偏好                                                                               |
| [tests/catalog/workflow.test.mjs](../../tests/catalog/workflow.test.mjs)                                   | 单元   | 目录计划任务与主分支手动重试限制                                                                               |

| [tests/catalog/changes.test.mjs](../../tests/catalog/changes.test.mjs) | 单元 | 变化筛选和固定游标校验 |
| [tests/catalog/changes.integration.test.mjs](../../tests/catalog/changes.integration.test.mjs) | 集成 | 完整快照变化、基线、噪声和只追加保护 |
| [tests/catalog/changes.browser.mjs](../../tests/catalog/changes.browser.mjs) | 浏览器 | 响应式更新列表、筛选、跳转及可选真实 API 分页 |

### evaluations

| 脚本                                                                                   | 类型 | 用途                         |
| -------------------------------------------------------------------------------------- | ---- | ---------------------------- |
| [tests/evaluations/batch-input.test.mjs](../../tests/evaluations/batch-input.test.mjs) | 单元 | 评价批量输入校验与数量边界   |
| [tests/evaluations/scoring.test.mjs](../../tests/evaluations/scoring.test.mjs)         | 单元 | SEI／SSLE 加权、阈值与样本量 |

### gestures

| 脚本                                                                                   | 类型 | 用途                       |
| -------------------------------------------------------------------------------------- | ---- | -------------------------- |
| [tests/gestures/drawer-dismiss.test.mjs](../../tests/gestures/drawer-dismiss.test.mjs) | 单元 | 抽屉关闭手势与正文滚动隔离 |

### layout

| 脚本                                                                             | 类型   | 用途                                                                                                   |
| -------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------ |
| [tests/layout/navigation.browser.mjs](../../tests/layout/navigation.browser.mjs) | 浏览器 | 检查含课单和反馈在内的导航选中状态、菜单入口唯一性、手机宽度、键盘和表单值，同时检查个人菜单没有空标记 |

### people

| 脚本                                                                                     | 类型   | 用途                                     |
| ---------------------------------------------------------------------------------------- | ------ | ---------------------------------------- |
| [tests/people/identity-research.test.mjs](../../tests/people/identity-research.test.mjs) | 单元   | 姓名证据与来源判定                       |
| [tests/people/evidence.browser.mjs](../../tests/people/evidence.browser.mjs)             | 浏览器 | 公开人员来源、历史任职、无资料和失败重试 |
| [tests/people/people-cache.test.mjs](../../tests/people/people-cache.test.mjs)           | 单元   | 人员缓存、失败与过期状态                 |
| [tests/people/people-directory.test.mjs](../../tests/people/people-directory.test.mjs)   | 单元   | 官方账号、姓名查询及员工标签             |
| [tests/people/photo.test.mjs](../../tests/people/photo.test.mjs)                         | 单元   | 固定照片来源与响应校验                   |

### preferences

| 脚本                                                                                                 | 类型 | 用途                         |
| ---------------------------------------------------------------------------------------------------- | ---- | ---------------------------- |
| [tests/preferences/build-info.test.mjs](../../tests/preferences/build-info.test.mjs)                 | 单元 | 构建版本读取和显示           |
| [tests/preferences/debug-services.test.mjs](../../tests/preferences/debug-services.test.mjs)         | 单元 | 模拟服务、缓存和调试隔离     |
| [tests/preferences/debug-ui-state.test.mjs](../../tests/preferences/debug-ui-state.test.mjs)         | 单元 | 调试工具展开、授权与界面状态 |
| [tests/preferences/debug.test.mjs](../../tests/preferences/debug.test.mjs)                           | 单元 | 调试参数和入口规则           |
| [tests/preferences/locale.test.mjs](../../tests/preferences/locale.test.mjs)                         | 单元 | 语言检测、切换与本机记忆     |
| [tests/preferences/logo-clicks.test.mjs](../../tests/preferences/logo-clicks.test.mjs)               | 单元 | 品牌连续点击和手势去重       |
| [tests/preferences/release-time.test.mjs](../../tests/preferences/release-time.test.mjs)             | 单元 | 版本时间与时区格式           |
| [tests/preferences/storage-migrations.test.mjs](../../tests/preferences/storage-migrations.test.mjs) | 单元 | 旧偏好和收藏的安全升级       |
| [tests/preferences/update-notice.test.mjs](../../tests/preferences/update-notice.test.mjs)           | 单元 | 更新提示、版本比较和确认     |

### reference

| 脚本                                                                                           | 类型   | 用途                                                         |
| ---------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------ |
| [tests/reference/experience.browser.mjs](../../tests/reference/experience.browser.mjs)         | 浏览器 | 完整页面操作、响应式布局与滚动                               |
| [tests/reference/methodology.browser.mjs](../../tests/reference/methodology.browser.mjs)       | 浏览器 | 数据方法文章的语言和布局                                     |
| [tests/reference/nested-drawer.browser.mjs](../../tests/reference/nested-drawer.browser.mjs)   | 浏览器 | 课程内二级说明抽屉的视口和焦点                               |
| [tests/reference/dialog-actions.browser.mjs](../../tests/reference/dialog-actions.browser.mjs) | 浏览器 | 普通课程和规划弹层内的真实点击、参考链接、焦点恢复及撤回收藏 |

### rmp

| 脚本                                                                                                         | 类型   | 用途                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/rmp/course-groups.test.mjs](../../tests/rmp/course-groups.test.mjs)                                   | 单元   | 本学期／历史教师分区及歧义姓名                                                                                                                                                                                                                              |
| [tests/rmp/course-leads.browser.mjs](../../tests/rmp/course-leads.browser.mjs)                               | 浏览器 | 真实校区课程线索与待确认档案                                                                                                                                                                                                                                |
| [tests/rmp/course-leads.integration.test.mjs](../../tests/rmp/course-leads.integration.test.mjs)             | 集成   | 真实校区课程线索与待确认档案                                                                                                                                                                                                                                |
| [tests/rmp/course-matching.integration.test.mjs](../../tests/rmp/course-matching.integration.test.mjs)       | 集成   | RMP 课程证据映射与校区约束                                                                                                                                                                                                                                  |
| [tests/rmp/course.browser.mjs](../../tests/rmp/course.browser.mjs)                                           | 浏览器 | 课程内 RMP 展开、分页与评分                                                                                                                                                                                                                                 |
| [tests/rmp/display.test.mjs](../../tests/rmp/display.test.mjs)                                               | 单元   | 缺失分数、百分比和姓名缩写                                                                                                                                                                                                                                  |
| [tests/rmp/inline-unconfirmed.integration.test.mjs](../../tests/rmp/inline-unconfirmed.integration.test.mjs) | 集成   | 未确认档案在课程内显示且不混分                                                                                                                                                                                                                              |
| [tests/rmp/library-input.test.mjs](../../tests/rmp/library-input.test.mjs)                                   | 单元   | 教师库输入、过滤与分页边界                                                                                                                                                                                                                                  |
| [tests/rmp/counts.browser.mjs](../../tests/rmp/counts.browser.mjs)                                           | 浏览器 | 英文教师目录中 0、1、2 个教师档案及评价数的单复数。                                                                                                                                                                                                         |
| [tests/rmp/library.browser.mjs](../../tests/rmp/library.browser.mjs)                                         | 浏览器 | 教师库、原始课程过滤与返回导航                                                                                                                                                                                                                              |
| [tests/rmp/library.integration.test.mjs](../../tests/rmp/library.integration.test.mjs)                       | 集成   | 教师库、原始课程过滤与返回导航                                                                                                                                                                                                                              |
| [tests/rmp/period-layout.browser.mjs](../../tests/rmp/period-layout.browser.mjs)                             | 浏览器 | 课程和教师评分、学期准确数据、教师直达链接与浏览器历史、邮箱复制、身份、分页及嵌套滚动                                                                                                                                                                      |
| [tests/rmp/review-facts.test.mjs](../../tests/rmp/review-facts.test.mjs)                                     | 单元   | 评论字段、未知值与只读点赞                                                                                                                                                                                                                                  |
| [tests/rmp/review-fields.integration.test.mjs](../../tests/rmp/review-fields.integration.test.mjs)           | 集成   | 预览、日期筛选分页与教师页的计数及完整评论字段                                                                                                                                                                                                              |
| [tests/rmp/rmp-input.test.mjs](../../tests/rmp/rmp-input.test.mjs)                                           | 单元   | RMP 请求身份和参数校验                                                                                                                                                                                                                                      |
| [tests/rmp/rmp-insights.test.mjs](../../tests/rmp/rmp-insights.test.mjs)                                     | 单元   | 已确认评分汇总和未确认隔离                                                                                                                                                                                                                                  |
| [tests/rmp/rmp-pagination.test.mjs](../../tests/rmp/rmp-pagination.test.mjs)                                 | 单元   | 评论分页、数量和可达范围                                                                                                                                                                                                                                    |
| [tests/rmp/source-retention.integration.test.mjs](../../tests/rmp/source-retention.integration.test.mjs)     | 集成   | 内存库迁移与三张源表删除保护                                                                                                                                                                                                                                |
| [tests/rmp/test_course_matching.py](../../tests/rmp/test_course_matching.py)                                 | 单元   | 课程别名、小数点恢复、后缀和姓名变体证据                                                                                                                                                                                                                    |
| [tests/rmp/test_mapping_batches.py](../../tests/rmp/test_mapping_batches.py)                                 | 单元   | 关联批次、事务和冲突重试                                                                                                                                                                                                                                    |
| [tests/rmp/test_mapping_coverage.py](../../tests/rmp/test_mapping_coverage.py)                               | 单元   | 全目录证据覆盖与可重复映射                                                                                                                                                                                                                                  |
| [tests/rmp/test_review_resume.py](../../tests/rmp/test_review_resume.py)                                     | 集成   | 验证校区遗漏档案补查、评论分页偏移恢复、断点重试、请求上限和停用保护。提供用于测试的 PostgreSQL 连接串 `RMP_COLLECTOR_TEST_DSN` 后运行 `python3 -m unittest discover -s tests/rmp -p test_review_resume.py`。需要 psycopg 和建库权限。每个用例创建并清理独立数据库，使用模拟 RMP 响应。 |
| [tests/rmp/test_rmp_collector.py](../../tests/rmp/test_rmp_collector.py)                                     | 单元   | RMP 查询、游标、限额与异常恢复                                                                                                                                                                                                                              |
| [tests/rmp/test_rmp_mapping.py](../../tests/rmp/test_rmp_mapping.py)                                         | 单元   | 教师身份候选、证据和人工决定                                                                                                                                                                                                                                |
| [tests/rmp/test_rmp_supplement.py](../../tests/rmp/test_rmp_supplement.py)                                   | 单元   | 旧 SQLite 补充导入与幂等                                                                                                                                                                                                                                    |
| [tests/rmp/word-cloud.test.mjs](../../tests/rmp/word-cloud.test.mjs)                                         | 单元   | 中英文词云的字号权重、不同宽度下的排布与碰撞检测                                                                                                                                                                                                            |

### search

| 脚本                                                                                 | 类型   | 用途                                         |
| ------------------------------------------------------------------------------------ | ------ | -------------------------------------------- |
| [tests/search/cache.test.mjs](../../tests/search/cache.test.mjs)                     | 单元   | 索引缓存与版本并发加载                       |
| [tests/search/client.test.mjs](../../tests/search/client.test.mjs)                   | 单元   | 索引查询、游标与官方回退                     |
| [tests/search/engine.test.mjs](../../tests/search/engine.test.mjs)                   | 单元   | 全词汇召回、拼写和课程号容错                 |
| [tests/search/exact-route.test.mjs](../../tests/search/exact-route.test.mjs)         | 单元   | 元数据简称、官方单页和超时回退               |
| [tests/search/live-routing.browser.mjs](../../tests/search/live-routing.browser.mjs) | 浏览器 | 官方单页查找、部分排课与模糊结果按需读取详情 |
| [tests/search/result-cache.test.mjs](../../tests/search/result-cache.test.mjs)       | 单元   | 相同查询合并与内存／队列上限                 |
| [tests/search/results.test.mjs](../../tests/search/results.test.mjs)                 | 单元   | 排名结果、同班次筛选和固定版本游标           |
| [tests/search/search.browser.mjs](../../tests/search/search.browser.mjs)             | 浏览器 | 检索页面的匹配、分页与来源                   |

### styles

| 脚本                                                                         | 类型 | 用途                             |
| ---------------------------------------------------------------------------- | ---- | -------------------------------- |
| [tests/styles/css-hygiene.test.mjs](../../tests/styles/css-hygiene.test.mjs) | 单元 | 重复选择器、属性与响应式规则顺序 |

### syllabus

| 脚本                                                                                             | 类型     | 用途                                                                                                                                           |
| ------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/syllabus/assets.test.mjs](../../tests/syllabus/assets.test.mjs)                           | 单元     | 字体／图片白名单、文件签名和字节上限                                                                                                           |
| [tests/syllabus/check-pdf.py](../../tests/syllabus/check-pdf.py)                                 | PDF 检查 | 生成 PDF 的页面、文本、链接与布局检查                                                                                                          |
| [tests/syllabus/choices.test.mjs](../../tests/syllabus/choices.test.mjs)                         | 单元     | 大纲默认顺序、教师与评分筛选                                                                                                                   |
| [tests/syllabus/experience.browser.mjs](../../tests/syllabus/experience.browser.mjs)             | 浏览器   | 页面操作、响应式布局、滚动及大纲标题旁翻译按钮与所选分区的关联                                                                                 |
| [tests/syllabus/fonts.browser.mjs](../../tests/syllabus/fonts.browser.mjs)                       | 浏览器   | 真实官方 CDN 字体的跨域和 CSP                                                                                                                  |
| [tests/syllabus/insights.test.mjs](../../tests/syllabus/insights.test.mjs)                       | 单元     | 归档周次列举、混合区间、原始日期、双语标签与主题链接                                                                                           |
| [tests/syllabus/normalize.test.mjs](../../tests/syllabus/normalize.test.mjs)                     | 单元     | 官方大纲结构、分页和精确身份                                                                                                                   |
| [tests/syllabus/official-render.test.mjs](../../tests/syllabus/official-render.test.mjs)         | 单元     | 官方 DOM、样式清理与隔离 CSP                                                                                                                   |
| [tests/syllabus/pdf-content.test.mjs](../../tests/syllabus/pdf-content.test.mjs)                 | 单元     | PDF 文字、标题、链接及下划线范围                                                                                                               |
| [tests/syllabus/pdf-typography.test.mjs](../../tests/syllabus/pdf-typography.test.mjs)           | 单元     | 嵌入字体高度与 CSS 行距                                                                                                                        |
| [tests/syllabus/save.test.mjs](../../tests/syllabus/save.test.mjs)                               | 单元     | 原生保存取消、写入和失败分支                                                                                                                   |
| [tests/syllabus/saved.test.mjs](../../tests/syllabus/saved.test.mjs)                             | 单元     | 收藏更新基线、通知与显式确认                                                                                                                   |
| [tests/syllabus/scroll-chain.test.mjs](../../tests/syllabus/scroll-chain.test.mjs)               | 单元     | 容器边界和外层滚动距离计算                                                                                                                     |
| [tests/syllabus/scroll-intent.test.mjs](../../tests/syllabus/scroll-intent.test.mjs)             | 单元     | 连续手势归属、速度与边界交接                                                                                                                   |
| [tests/syllabus/selection.test.mjs](../../tests/syllabus/selection.test.mjs)                     | 单元     | 首份可读大纲和异步选择顺序                                                                                                                     |
| [tests/syllabus/source-layout.browser.mjs](../../tests/syllabus/source-layout.browser.mjs)       | 浏览器   | 真实官方日期课表及窄屏阅读                                                                                                                     |
| [tests/syllabus/history.integration.test.mjs](../../tests/syllabus/history.integration.test.mjs) | 集成     | 科目／校区／教师精确匹配、最近参考、别名、未发布及未来班次排除；`SYLLABUS_DATABASE_TEST=1`，读取环境数据库并建立／删除随机临时模式，不请求上游 |
| [tests/syllabus/storage.integration.test.mjs](../../tests/syllabus/storage.integration.test.mjs) | 集成     | 索引版本、归档、断点和数据库回退                                                                                                               |
| [tests/syllabus/teacher-data.test.mjs](../../tests/syllabus/teacher-data.test.mjs)               | 单元     | 教师精确评分、来源和颜色                                                                                                                       |
| [tests/syllabus/time.test.mjs](../../tests/syllabus/time.test.mjs)                               | 单元     | 浏览器时区中的官方更新时间                                                                                                                     |
| [tests/syllabus/transport.test.mjs](../../tests/syllabus/transport.test.mjs)                     | 单元     | 官方大纲直连、转发和缓存更新，模拟官方学期筛选，验证春季 STAT 1350.01 不混入秋季班次                                                           |

### tests

| 脚本                                                                             | 类型 | 用途                         |
| -------------------------------------------------------------------------------- | ---- | ---------------------------- |
| [tests/test_identity_pdf_research.py](../../tests/test_identity_pdf_research.py) | 单元 | 历史 PDF 证据提取与有限读取  |
| [tests/test_identity_research.py](../../tests/test_identity_research.py)         | 单元 | 人员与网页证据判定           |
| [tests/test_identity_research_db.py](../../tests/test_identity_research_db.py)   | 集成 | 临时数据库中的证据应用与重放 |

### translation

| 脚本                                                                                                                       | 类型   | 用途                                                                  |
| -------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| [tests/translation/local-model.browser.mjs](../../tests/translation/local-model.browser.mjs)                               | 浏览器 | 浏览器模型检测、授权下载和恢复                                        |
| [tests/translation/onboarding.browser.mjs](../../tests/translation/onboarding.browser.mjs)                                 | 浏览器 | 翻译首次引导及设置流程                                                |
| [tests/translation/provider-state.integration.test.mjs](../../tests/translation/provider-state.integration.test.mjs)       | 集成   | 提供者状态、租约与过期结果隔离                                        |
| [tests/translation/provider-state.test.mjs](../../tests/translation/provider-state.test.mjs)                               | 单元   | 提供者状态、租约与过期结果隔离                                        |
| [tests/translation/translation-browser-usage.test.mjs](../../tests/translation/translation-browser-usage.test.mjs)         | 单元   | 匿名浏览器报告、限额和状态维度                                        |
| [tests/translation/translation-browser.test.mjs](../../tests/translation/translation-browser.test.mjs)                     | 单元   | Chrome 模型能力检测与资源释放                                         |
| [tests/translation/translation-concurrency.test.mjs](../../tests/translation/translation-concurrency.test.mjs)             | 单元   | 共享并发名额、FIFO 和缓存复用                                         |
| [tests/translation/translation-gateway.test.mjs](../../tests/translation/translation-gateway.test.mjs)                     | 单元   | NAS 请求格式、凭据和安全边界                                          |
| [tests/translation/translation-handler.test.mjs](../../tests/translation/translation-handler.test.mjs)                     | 单元   | 批量输入、限流和错误脱敏                                              |
| [tests/translation/translation-management.test.mjs](../../tests/translation/translation-management.test.mjs)               | 单元   | 管理命令校验与配置同步边界                                            |
| [tests/translation/translation-model.test.mjs](../../tests/translation/translation-model.test.mjs)                         | 单元   | 手动提供者选择与自动回退隔离                                          |
| [tests/translation/translation-onboarding.test.mjs](../../tests/translation/translation-onboarding.test.mjs)               | 单元   | 引导进度、显式完成和重复点击                                          |
| [tests/translation/translation-recovery.test.mjs](../../tests/translation/translation-recovery.test.mjs)                   | 单元   | 临时故障、冷却和单次恢复探测                                          |
| [tests/translation/translation-retry.test.mjs](../../tests/translation/translation-retry.test.mjs)                         | 单元   | 指数退避、Retry-After 和重试恢复                                      |
| [tests/translation/translation-scheduler.test.mjs](../../tests/translation/translation-scheduler.test.mjs)                 | 单元   | 可见文本调度、取消与去重                                              |
| [tests/translation/translation-service.test.mjs](../../tests/translation/translation-service.test.mjs)                     | 单元   | 目标语言、解析和译文校验 覆盖译文、JSON、代码与文件路径中的转义换行。 |
| [tests/translation/translation-usage.integration.test.mjs](../../tests/translation/translation-usage.integration.test.mjs) | 集成   | 汇总缓冲、失败重试与隐私                                              |
| [tests/translation/translation-usage.test.mjs](../../tests/translation/translation-usage.test.mjs)                         | 单元   | 汇总缓冲、失败重试与隐私                                              |
| [tests/translation/word-cloud-preference.test.mjs](../../tests/translation/word-cloud-preference.test.mjs)                 | 单元   | 新旧配置均默认关闭词云自动翻译                                        |

夹具文件（如 `tests/syllabus/fixtures.mjs` 与 HTML 样本）提供输入，不是独立测试命令。`scripts/catalog/benchmark-search.mjs` 测量本机并发，`scripts/search/evaluate.mjs` 评估完整语料召回，均不包含在默认单元测试中。

## 账号、收藏和回放测试

`USER_DATA_INTEGRATION=1` 启用认证、分享和同步的数据库测试；创建随机临时表或 schema 并在结束时删除，不发送真实邮件。可用 `USER_DATA_TEST_DATABASE_URL` 指向专用测试数据库；默认读取环境文件中的数据库。分享浏览器测试需 `ALLOW_SERVER_WRITES=1`，会创建并最终撤销测试访客分享，留下审计行；非本机目标另需 `ALLOW_REMOTE_USER_DATA_TESTS=1`。同步和回放浏览器测试拦截认证、同步或统计请求，不写服务器收藏。浏览器测试使用 `USER_DATA_TEST_BASE_URL`；分享、同步截图使用 `USER_DATA_SCREENSHOT_DIR`。

| 脚本                                                                                                           | 类型        | 用途                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/analytics/privacy.test.mjs](../../tests/analytics/privacy.test.mjs)                                     | Unit        | 回放默认值、所有页面可用、序列化过滤与分享凭据处理                                                                                                                                                                          |
| [tests/analytics/replay.browser.mjs](../../tests/analytics/replay.browser.mjs)                                 | Browser     | 模拟统计服务，检查逐页加载、沿用远端参数和已保存的关闭设置                                                                                                                                                                  |
| [tests/user-data/history.test.mjs](../../tests/user-data/history.test.mjs)                                     | Unit        | 本机历史去重、保留期限、条数上限和安全导航                                                                                                                                                                                  |
| [tests/user-data/workspace.test.mjs](../../tests/user-data/workspace.test.mjs)                                 | Unit        | 本机快照写入、逐字段改动、修订确认和损坏数据处理                                                                                                                                                                            |
| [tests/user-data/local.test.mjs](../../tests/user-data/local.test.mjs)                                         | Unit        | 导入、移除、撤销保留完整快照和中途改动                                                                                                                                                                                      |
| [tests/user-data/exchange.test.mjs](../../tests/user-data/exchange.test.mjs)                                   | Unit        | 四类交换格式验证、上限、公开信息筛减和导入身份                                                                                                                                                                              |
| [tests/user-data/auth.test.mjs](../../tests/user-data/auth.test.mjs)                                           | Unit        | 固定来源验证、Tailscale 网段边界与同源校验、流式请求上限、开发环境命名空间隔离                                                                                                                                              |
| [tests/user-data/auth-errors.test.mjs](../../tests/user-data/auth-errors.test.mjs)                             | 单元        | 区分密码、验证码、来源、节流和通行密钥错误；不访问服务或写入数据                                                                                                                                                            |
| [tests/user-data/auth-boundary.integration.test.mjs](../../tests/user-data/auth-boundary.integration.test.mjs) | 集成        | `USER_DATA_INTEGRATION=1`；PostgreSQL 临时模式；真实认证路由防护、条款确认、八位密码、模式内外键、学校验证码限次和一次性使用、回环及 Tailscale 登录、回调、会话和退出，以及真实签名通行密钥的邮箱匹配；模拟邮件，结束后清理 |
| [tests/user-data/auth.integration.test.mjs](../../tests/user-data/auth.integration.test.mjs)                   | Integration | 真实验证码、密码、密钥、会话和恢复协议；注入邮件投递，使用临时认证表                                                                                                                                                        |
| [tests/user-data/sharing.integration.test.mjs](../../tests/user-data/sharing.integration.test.mjs)             | Integration | 真实 SQL 验证凭据、过期、短码、归属、计数、并发上限和重试                                                                                                                                                                   |
| [tests/user-data/sharing.browser.mjs](../../tests/user-data/sharing.browser.mjs)                               | Browser     | 创建并撤销测试分享；部分转存、原地详情、重试和手机管理                                                                                                                                                                      |
| [tests/user-data/sync-model.test.mjs](../../tests/user-data/sync-model.test.mjs)                               | Unit        | 请求期间改动、删除冲突、游标过期和账号存储键                                                                                                                                                                                |
| [tests/user-data/sync.integration.test.mjs](../../tests/user-data/sync.integration.test.mjs)                   | Integration | 真实 SQL 验证版本、重试、并发冲突、删除、账号隔离和过期合并                                                                                                                                                                 |
| [tests/user-data/sync.browser.mjs](../../tests/user-data/sync.browser.mjs)                                     | Browser     | 模拟认证与同步；双设备、响应丢失与刷新、冲突、暂停恢复和游客隔离                                                                                                                                                            |
| [tests/user-data/sync-initialization.browser.mjs](../../tests/user-data/sync-initialization.browser.mjs)       | 浏览器      | 使用隔离的登录账号验证延迟返回的自动初始化、仅合并一次及手动暂停                                                                                                                                                            |

```sh
USER_DATA_INTEGRATION=1 node --test tests/user-data/*.integration.test.mjs
node tests/analytics/replay.browser.mjs
node tests/user-data/sync.browser.mjs
node tests/user-data/sync-initialization.browser.mjs
ALLOW_SERVER_WRITES=1 node tests/user-data/sharing.browser.mjs
```

初始化测试暂缓第一次自动同步响应，待账号页完成一次合并或用户暂停同步后再返回。测试核对界面按钮和持久化设置，并验证新设备的正常自动初始化。用 `USER_DATA_TEST_BASE_URL` 指向本地运行的应用，`USER_DATA_SCREENSHOT_DIR` 指定截图目录（默认 `/tmp/osu-sync-initialization`）。API 请求使用模拟响应，写入限于隔离浏览器和本地截图目录。

临时转存测试使用与分享测试相同的数据库和浏览器开关；浏览器测试创建并最终撤销测试转存，保留审计行。

| 脚本                                                                                                   | 类型        | 用途                                                                        |
| ------------------------------------------------------------------------------------------------------ | ----------- | --------------------------------------------------------------------------- |
| [tests/user-data/transfers.integration.test.mjs](../../tests/user-data/transfers.integration.test.mjs) | Integration | 真实 SQL 的配对确认、权限、并发租约、过期、幂等完成和只读访问               |
| [tests/user-data/transfers.browser.mjs](../../tests/user-data/transfers.browser.mjs)                   | Browser     | 真实接口的双浏览器配对、部分导入、刷新恢复、确认响应丢失及 320/390 像素布局 |
| [tests/user-data/transfer-recovery.browser.mjs](../../tests/user-data/transfer-recovery.browser.mjs)   | Browser     | 终态转存链接、可重试错误及 390／1440 像素中英文法律正文行宽                 |

页面分享浏览器测试使用 `ALLOW_SERVER_WRITES=1`，创建测试公开链接并在结束时通过所有者接口删除；课程来源请求和外部统计被拦截。数据库测试使用 `USER_DATA_INTEGRATION=1` 和临时 schema，开关及目标地址与其他分享测试一致。

| 脚本                                                                                                     | 类型        | 用途                                                                   |
| -------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------- |
| [tests/user-data/page-links.test.mjs](../../tests/user-data/page-links.test.mjs)                         | Unit        | 公开 URL 白名单、凭据剔除及课程、来源与教师选择                        |
| [tests/user-data/page-links.integration.test.mjs](../../tests/user-data/page-links.integration.test.mjs) | Integration | 真实 SQL 的规范链接复用、公开快照和独立预览/打开计数                   |
| [tests/user-data/page-links.browser.mjs](../../tests/user-data/page-links.browser.mjs)                   | Browser     | 真实链接创建与清理、爬虫预览、缺失结果时的课程抽屉、文档锚点和取消分享 |

站内统计的数据库测试使用 `USER_DATA_INTEGRATION=1`；浏览器测试拦截统计与其他数据请求，不写真实统计记录。浏览器目标仍使用 `USER_DATA_TEST_BASE_URL`，设备和会话标识仅在独立测试浏览器环境生成。

| 脚本                                                                                                   | 类型        | 用途                                                                 |
| ------------------------------------------------------------------------------------------------------ | ----------- | -------------------------------------------------------------------- |
| [tests/user-data/telemetry.test.mjs](../../tests/user-data/telemetry.test.mjs)                         | Unit        | 事件字段筛减、查询归一化、教师稳定标识和可信网络请求头               |
| [tests/user-data/telemetry.integration.test.mjs](../../tests/user-data/telemetry.integration.test.mjs) | Integration | 批量 SQL 幂等确认、每日统计维度、IP 来源；临时 schema                |
| [tests/user-data/telemetry.browser.mjs](../../tests/user-data/telemetry.browser.mjs)                   | Browser     | 模拟收集接口；持久重试、严格模式、跨标签收藏、实际打开课程和关闭统计 |

清理和统计数据库测试使用 `USER_DATA_INTEGRATION=1`，仅操作随机临时 schema。热门收藏浏览器测试模拟接口，不写真实排名或访问统计；地址与截图变量沿用 `USER_DATA_TEST_BASE_URL`、`USER_DATA_SCREENSHOT_DIR`。

| 脚本                                                                                                       | 类型        | 用途                                                                   |
| ---------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------- |
| [tests/user-data/maintenance.integration.test.mjs](../../tests/user-data/maintenance.integration.test.mjs) | Integration | 带归属检查的保留期限、预览、永久来源保留、有效收藏和过期游标合并       |
| [tests/user-data/statistics.integration.test.mjs](../../tests/user-data/statistics.integration.test.mjs)   | Integration | 账号有效收藏计数、删除、排除不明确身份、公开摘要和环境隔离聚合         |
| [tests/user-data/popular.browser.mjs](../../tests/user-data/popular.browser.mjs)                           | Browser     | 模拟中英文 320/390/1440 像素列表、首屏渲染错误、导航、原地详情和空状态 |

诊断数据库测试使用 `USER_DATA_INTEGRATION=1`，创建随机临时 schema 并在结束后移除。诊断浏览器测试仅在主动开启后读取本机能力，统计请求和报告提交 API 均被拦截，不会上传报告。可配置 `USER_DATA_TEST_BASE_URL`、`USER_DATA_SCREENSHOT_DIR` 及通常的 Playwright 模块／浏览器路径。统计检查使用合成响应，并覆盖管理端未解锁状态。

| 脚本                                                                                                   | 类型   | 用途                                                                     |
| ------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------ |
| [tests/diagnostics/protocol.test.mjs](../../tests/diagnostics/protocol.test.mjs)                       | 单元   | 完整清单、授权分类、报告限制、凭据字段拒绝、可信请求头与受限 JPEG 元数据 |
| [tests/diagnostics/reports.integration.test.mjs](../../tests/diagnostics/reports.integration.test.mjs) | 集成   | 绑定会话的幂等提交、独立观察值、七天访问期及精确游标分页                 |
| [tests/diagnostics/diagnostics.browser.mjs](../../tests/diagnostics/diagnostics.browser.mjs)           | 浏览器 | 本机检测、指纹主动开启、权限隔离、预览重试及 320/390/1440 像素布局       |
| [tests/diagnostics/statistics.browser.mjs](../../tests/diagnostics/statistics.browser.mjs)             | 浏览器 | 权限加载、长请求字段、报告预览及 320/390/768/1440 像素布局               |

容量浏览器检查在独立配置中放入合成收藏，模拟数据／统计 API，并检查新增项目之后的撤回失败，不写入服务器数据。与其他浏览器检查相同，可配置 `USER_DATA_TEST_BASE_URL` 和 `USER_DATA_SCREENSHOT_DIR`。

| 脚本                                                                               | 类型   | 用途                                                                         |
| ---------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------- |
| [tests/user-data/capacity.browser.mjs](../../tests/user-data/capacity.browser.mjs) | 浏览器 | 收藏已满提示、撤回失败不覆盖数据、保留中途新增项目、拒绝空导出及手机提示布局 |

真实回放检查不包含在 `pnpm test` 中，需显式设置 `ALLOW_UMAMI_WRITES=1`。它使用真实 Umami 脚本／配置，创建合成远端事件和录制；应用 API 均被模拟。`REPLAY_REQUIRE_ROUND_TRIP=1` 要求用仅服务端的 `UMAMI_API_KEY` 认证读取录制，`REPLAY_TEST_WIDTH=390` 用于手机检查。生产构建和浏览器设置见[回放运维](analytics/umami.md)。

| 脚本                                                                                     | 类型           | 用途                                                               |
| ---------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------ |
| [tests/analytics/replay-live.browser.mjs](../../tests/analytics/replay-live.browser.mjs) | 真实浏览器集成 | 分块接收、同一访问初始化、认证读回、完整快照、菜单、暂停浮层和滚动 |

收藏并发检查在同一个独立浏览器配置中打开两个标签页，共享 localStorage／IndexedDB，模拟全部 API。它观察真实事务回调，验证同时删除／撤回操作保留两个项目，不写入服务器数据。

| 脚本                                                                                               | 类型   | 用途                                                  |
| -------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------- |
| [tests/user-data/concurrent-saved.browser.mjs](../../tests/user-data/concurrent-saved.browser.mjs) | 浏览器 | 32 次跨标签提交、共享事务覆盖、保留独立修改及手机布局 |

管理区隔离检查使用合成账号、本地快照和暂停的云端快照，模拟认证及全部 API。另一个标签退出登录后，原页面必须在不重载的情况下清除上个账号的管理行、选择状态和名称草稿。

| 脚本                                                                                                 | 类型   | 用途                             |
| ---------------------------------------------------------------------------------------------------- | ------ | -------------------------------- |
| [tests/user-data/scoped-management.browser.mjs](../../tests/user-data/scoped-management.browser.mjs) | 浏览器 | 管理区工作区隔离及跨标签退出登录 |

分组与备份浏览器检查沿用上述 Node／Playwright 环境，模拟全部 API，仅写入隔离浏览器存储和本地下载文件。迁移集成检查需 `USER_DATA_INTEGRATION=1`，会创建随机前缀表、调用真实 CLI，最后移除临时表。备份单元测试不连接 PostgreSQL。

| 脚本                                                                                                             | 类型       | 用途                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/collections.test.mjs](../../tests/user-data/collections.test.mjs)                               | 单元       | 私人分组校验、保留分组结构、批次体积限制与重命名冲突                                                                |
| [tests/user-data/compact-tabs.browser.mjs](../../tests/user-data/compact-tabs.browser.mjs)                       | 浏览器     | 1440／768／390／320 像素下简略列表分类标签位于结果上方；使用本地合成数据并阻止外部请求                              |
| [tests/user-data/collections.browser.mjs](../../tests/user-data/collections.browser.mjs)                         | 浏览器     | 1440／768／390／320 像素下的新建、整理、改名、删除撤销、分组导出和私人恢复                                          |
| [tests/user-data/rmp-favorites.test.mjs](../../tests/user-data/rmp-favorites.test.mjs)                           | 单元       | RMP 来源身份、评分保留及公开交换格式校验                                                                            |
| [tests/user-data/rmp-favorites.browser.mjs](../../tests/user-data/rmp-favorites.browser.mjs)                     | 浏览器     | 教师库、档案、收藏页操作，以及同名已确认／待确认档案与撤回                                                          |
| [tests/user-data/backup.test.mjs](../../tests/user-data/backup.test.mjs)                                         | 单元       | 认证表精确白名单及安全的备份连接凭据传递                                                                            |
| [tests/user-data/auth-migration.integration.test.mjs](../../tests/user-data/auth-migration.integration.test.mjs) | 集成       | 拒绝接管当前搜索路径 schema 中无归属标记的认证表                                                                    |
| [tests/user-data/history.browser.mjs](../../tests/user-data/history.browser.mjs)                                 | 浏览器     | 检查清理后的导出、清空与取消、跨标签删除，以及英文 1440px 和中文 320px 下长短记录按列对齐、键盘横滚时操作位置稳定。 |
| [tests/user-data/email-login.live.browser.mjs](../../tests/user-data/email-login.live.browser.mjs)               | 真实浏览器 | 两封实际投递的验证码、拒绝重复使用、独立设备登录同一账号与分别退出                                                  |

运行 `BASE_URL="$TEST_ORIGIN" node tests/search/history-navigation.browser.mjs`，在英文 1440px、中文 320px 下检查修改关键词后直接切换筛选或排序、同一词的多组条件、从最近和历史恢复、从课程详情返回，以及长行横向滚动。通过 `HISTORY_TEST_OUTPUT` 将截图保存在仓库之外。还会检查仅含筛选条件的搜索是否等到本次响应确定学期后才保存，以及缺少学期数据的结果是否跳过历史记录。 打开并关闭课程详情后，未提交的关键词仍保留在搜索框，改变筛选时会应用该词。

筛选浏览器测试在九个学科选项与两个上课时段之间切换，比对面板高度及底部操作栏位置。日历与规划的浏览器 fixture 检查七门课的模拟结果、全天事件整列及缩略图、手机长标题、日程详情和位于学年上方的待安排课程。

通过 `node tests/user-data/history.browser.mjs` 运行记录界面检查。脚本使用隔离浏览器存储和本地下载，不发送真实邮件或外部统计。

真实邮件检查需要已配置的 SMTP 和交互式终端。设置 `ALLOW_SMTP_TEST_EMAILS=1`，将 `AUTH_TEST_EMAIL` 设为自己控制的邮箱，再运行 `node tests/user-data/email-login.live.browser.mjs`。按提示依次输入收到的六位验证码，终端不回显。脚本实际发送两封邮件，可能在目标服务的认证空间中创建账号，并创建、退出两个会话，不上传收藏。默认使用开发服务器；远程目标额外要求 `ALLOW_REMOTE_USER_DATA_TESTS=1`。浏览器模块、可执行文件及 `USER_DATA_TEST_BASE_URL` 与其他用户数据检查一致。不要把验证码写入脚本、日志或 CI 变量。

```sh
node --test tests/user-data/collections.test.mjs tests/user-data/rmp-favorites.test.mjs tests/user-data/backup.test.mjs
node tests/user-data/collections.browser.mjs
node tests/user-data/compact-tabs.browser.mjs
node tests/user-data/rmp-favorites.browser.mjs
USER_DATA_INTEGRATION=1 node --test tests/user-data/auth-migration.integration.test.mjs
```

## 浏览器兼容与同步预算回归

以下单元测试包含在默认 `pnpm test` 中，不请求外部来源。大纲集成测试需要 `SYLLABUS_DATABASE_TEST=1` 和 `DATABASE_URL`，会创建、写入并移除随机临时 schema，官方请求使用夹具，不改写业务归档。课程历史集成测试另外比较分块结果与原 SQL，并验证中断回滚。`telemetry.browser.mjs` 还覆盖禁用 randomUUID 和完全缺少 crypto 时页面仍可打开；采集接口均被模拟。RMP Python 采集器测试覆盖时间／请求预算、长冷却暂停及 pipeline 刷新后再校验提交。

| 脚本                                                                                                         | 类型 | 目的                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ---- | --------------------------------------------------------------------------- |
| [tests/user-data/uuid.test.mjs](../../tests/user-data/uuid.test.mjs)                                         | 单元 | 缺少 randomUUID 时的安全 UUID 回退、原生方法绑定及无安全随机源时拒绝生成    |
| [tests/catalog/change-budgets.test.mjs](../../tests/catalog/change-budgets.test.mjs)                         | 单元 | 历史批次与运行时间上限，以及预算耗尽时不写完成标记                          |
| [tests/syllabus/refresh-budget.test.mjs](../../tests/syllabus/refresh-budget.test.mjs)                       | 单元 | 请求间隔和 Retry-After 遵守运行预算，不额外请求                             |
| [tests/syllabus/refresh-cache.test.mjs](../../tests/syllabus/refresh-cache.test.mjs)                         | 单元 | 当前／旧学期及缺失文档缓存、结束前一周和学期结束后检查                      |
| [tests/syllabus/refresh-cache.integration.test.mjs](../../tests/syllabus/refresh-cache.integration.test.mjs) | 集成 | 真实 SQL 验证缓存复用、元数据变化、暂停后新索引、迁移初始化、失败与归档保留 |

## 个人空间与账号验证

以下单元测试随 `pnpm test` 执行，不访问外部服务。账号集成测试需要 PostgreSQL 和 `USER_DATA_INTEGRATION=1`，只创建、删除随机测试模式，使用内存邮件投递替身，不发送真实邮件；覆盖注册、邮箱验证、密码登录、验证码登录及已消费验证码的拒绝。其他个人数据集成测试也使用随机一次性命名空间。

| 脚本                                                                                                             | 类型 | 用途                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------ |
| [tests/user-data/storage-status.test.mjs](../../tests/user-data/storage-status.test.mjs)                         | 单元 | 云端确认、尚未入队的本地修改和待同步删除不会误报已保存       |
| [tests/user-data/domains.test.mjs](../../tests/user-data/domains.test.mjs)                                       | 单元 | 账号／分析／诊断命名空间隔离与安全的响应式验证码邮件         |
| [tests/user-data/recommendations.test.mjs](../../tests/user-data/recommendations.test.mjs)                       | 单元 | 按评价证据推荐、无评价课程参与、跨视图选择保留及权限数据拒绝 |
| [tests/user-data/account-domain.integration.test.mjs](../../tests/user-data/account-domain.integration.test.mjs) | 集成 | 显式一次性模式内的完整邮箱验证账号流程，模拟邮件             |

使用 `USER_DATA_INTEGRATION=1 node --test tests/user-data/*.integration.test.mjs tests/diagnostics/reports.integration.test.mjs` 执行相关数据库测试。只写入一次性测试模式，不调用生产应用接口或真实 SMTP。

## 预构建搜索回归测试

`tests/search/results.test.mjs` 用合成数据验证单批读取上限、最后不足一批或空批次的处理和后续批次传输中断，无需数据库或网络。

`tests/search/prepared-corpus.test.mjs` 使用合成公开课程样本和模拟数据库响应，
检查引擎等价性、压缩索引完整性、版本匹配、请求侧无 DDL、预构建复用与发布顺序。
它不联网，也不写数据库。`tests/catalog/sync-cli.integration.test.mjs` 在明确开启
`CATALOG_DATABASE_TEST=1` 时包含迁移 6 和暂存索引构建，仅写入隔离的临时目录 schema。
跳过集成测试不代表生产 PostgreSQL 性能通过验证。

```sh
node --test tests/search/results.test.mjs tests/search/prepared-corpus.test.mjs
```

`tests/translation/translation-release.test.mjs` 使用内存提供商与状态存储模拟，
覆盖已确认完成、完成状态被拒绝或写入失败、超时后结束及清理竞态。
六个案例都不调用外部服务，也不写数据库。

```sh
node --test tests/translation/translation-release.test.mjs
```

`tests/search/prepared-corpus.integration.test.mjs` 可通过 `PGLITE_MODULE`
加载已经安装的 PGlite 模块，仅创建内存表，验证迁移 6、分批读取中断后的回滚与重试、压缩 bytea 恢复、
损坏修复与保护已发布版本的保留策略。它不使用 `DATABASE_URL`、凭据、
网络数据库或外部服务。原生 PostgreSQL 连接与多会话并发行为仍需单独验证。

```sh
PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node --test tests/search/prepared-corpus.integration.test.mjs
```

## 账号就绪状态回归

运行 `node --test tests/user-data/account-status.test.mjs`（也包含在 `pnpm test` 中）。内存测试覆盖扩展表缺失、就绪请求等待或失败、完整配置以及游客入口的安全关闭行为。不连接数据库、不修改账号，也不调用外部服务。有效会话在扩展功能不可用时仍显示账号工作区；学校邮箱设置须等相关表就绪后才能使用。这是界面降级处理，不能替代用户数据迁移。

## 分组图标选择器

`node --test tests/user-data/collection-icons.test.mjs` 检查全部内置图标标识与收藏分组结构的兼容性、中英文离线搜索和类别、Lucide SVG 必需的描边属性，以及搜索框回车和选中提示。需要 Node.js 24+ 及已安装的依赖，不写入数据、不调用外部服务。这些断言不能替代浏览器验收。

选择器内置 99 个本地图标，分为八类。搜索不会向图标服务发送关键词，现有图标标识保持有效。中性图标卡使用统一的前景与背景颜色变量；选中时增加强调色边框和勾选标记，不仅依赖颜色区分。

浏览器回归：新建分组，分别用中英文搜索、切换类别、检查无结果提示，并确认搜索框回车不会保存。选择图标，保存合成测试分组，刷新后重新打开，确认图标保留。仅改变筛选条件不应触发未保存警告，改变图标则应触发。检查 320、390、768、1440px 下的描边和焦点轮廓。使用不含生产凭据的独立本地站点；保存分组会写入该站点的浏览器存储。

## 学期规划

- `tests/planning/model.test.mjs`: 白名单、本地序列化、存储失败和课程链接. `node --test tests/planning/model.test.mjs`. 不连接服务、不写外部数据。
- `tests/planning/parser.test.mjs`: 合成版式、未知学分、占位项、冲突版本及打印顺序. `node --test tests/planning/parser.test.mjs`. 不连接服务、不写外部数据。
- `tests/planning/curriculum.test.mjs`: 官方候选、独立域和导入验证. `node --test tests/planning/curriculum.test.mjs`. 不连接服务、不写外部数据。
- `tests/planning/test_sync.py`: 公开 URL 限制和未知布局。 `python3 -m unittest discover -s tests/planning -p 'test_*.py'`. 离线，无数据库或网络写入。
- `tests/planning/workspace.browser.mjs`: 验证本地报告导入、课程移动、备份、双语布局与隐私。学业要求用例覆盖键盘导航、切换报告和专业、课程详情、按实际排课校区计入固定学分、指定学期、展开控件的键盘焦点，以及跨规划切换时旧查询不会中断新报告导入。320、390、768、1440 像素宽度的截图展示状态标记、候选课程名称和转学分，保存于 `/tmp/planning-evidence`。 `node tests/planning/workspace.browser.mjs`. 需本地运行应用、Playwright 和 Chromium；可设 `BASE_URL`、`PLAYWRIGHT_MODULE`、`PLAYWRIGHT_CHROMIUM_EXECUTABLE`。仅向隔离浏览器存储写入合成数据，截图保存在临时目录；不访问官方来源或生产数据库。
- `tests/planning/pdf.integration.test.mjs`: 使用内存生成的 PDF 验证 PDF.js 提取到白名单规划的完整链路；`node --test tests/planning/pdf.integration.test.mjs`. 无需浏览器、数据库或网络。
- `tests/planning/synthetic-pdf.mjs`: 上述浏览器和 PDF 集成测试共享的合成 PDF 生成器，不单独执行，不写私人数据。
- `tests/planning/import-guard.test.mjs`: 导入较晚完成与编辑、载入、删除、新导入之间的竞争. `node --test tests/planning/import-guard.test.mjs`. 只用合成数据，不需网络服务、生产配置或凭据。
- `tests/planning/snapshots.test.mjs`: 多来源标识、项目独立版本、要求层级及分配去重. `node --test tests/planning/snapshots.test.mjs`. 只用合成数据，不需网络服务、生产配置或凭据。
- `tests/planning/database.integration.test.mjs`: 在隔离内存 PGlite PostgreSQL 中执行真实规划 SQL，测试迁移、外键、审核约束和回滚. `node --test tests/planning/database.integration.test.mjs`. 只用合成数据，不需网络服务、生产配置或凭据。
- `tests/planning/private-regression.mjs`: 明确选择运行的本地私人 PDF 回归。设置 `PLANNING_PRIVATE_PDF_DIR` 指向本地附件目录，然后运行 `node tests/planning/private-regression.mjs`。默认仅读取 PDF；显式设置 `PLANNING_PRIVATE_HAR_COMPARE=1` 可启用仅响应正文的离线 HAR 对照。不写原文，仅输出类型级计数、失败数量和一致性汇总。不得在公共 CI 提供附件或上传输出以外的数据。

- `tests/planning/private-har.test.mjs`：合成 XSSI/base64 响应解码、学术字段最小化、学分与年份一致性汇总，以及重复课程歧义排除测试。不使用真实附件 fixture。

- `tests/planning/audit-evidence.test.mjs`: 区分 audit 选项与课程记录，验证明确学分、版式提示和未核对层级。 `node --test tests/planning/audit-evidence.test.mjs`. 仅合成/公开 fixture；无外部服务、网络或持久化写入（PGlite 位于内存）。

- `tests/planning/batch-import.test.mjs`: 多文件追加/替换原子性、受限 JSON 恢复及取消。 `node --test tests/planning/batch-import.test.mjs`. 仅合成/公开 fixture；无外部服务、网络或持久化写入（PGlite 位于内存）。

- `tests/planning/schedule.test.mjs`: 独立排课覆盖、锁定学分组和去重学期汇总。 `node --test tests/planning/schedule.test.mjs`. 仅合成/公开 fixture；无外部服务、网络或持久化写入（PGlite 位于内存）。

- `tests/planning/template.test.mjs`: 仅要求规则的种子白名单、明确审核、引用重映射和循环拒绝。 `node --test tests/planning/template.test.mjs`. 仅合成/公开 fixture；无外部服务、网络或持久化写入（PGlite 位于内存）。

- `tests/planning/archive.integration.test.mjs`: 真实 PGlite 原文件归档、哈希验证、不可变解析版本、Unicode 兼容、版本冲突拒绝、回滚和恢复。 `node --test tests/planning/archive.integration.test.mjs`. 仅合成/公开 fixture；无外部服务、网络或持久化写入（PGlite 位于内存）。

- `tests/planning/recommendation.test.mjs`: 负担/前缀上限、已完成排除、评分收缩/请求白名单、待审核样表、保留来源的建议应用、接受推荐时的备选选择和互斥课程组合。 `node --test tests/planning/recommendation.test.mjs`. 仅合成/公开 fixture；无外部服务、网络或持久化写入（PGlite 位于内存）。

- `tests/planning/test_inventory.py`: 官方学院索引、标题/版本元数据和发现边界。 `python3 -m unittest discover -s tests/planning -p 'test_*.py'`. 离线合成 fixture；无服务或外部写入。

- `tests/planning/test_public_layouts.py`: 官方前缀别名、HTML 年级双列、可选暑期、音乐/工程/护理/建筑/公共卫生 PDF、换行学分、替代课和页脚排除。 `python3 -m unittest discover -s tests/planning -p 'test_*.py'`. 离线合成 fixture；无服务或外部写入。

- `tests/planning/directory.test.mjs`: 学院/专业覆盖、有界分页、明确要求学期分面及公开元数据最小化。仅合成/公开输入，无外部网络、数据库或写入。 `node --test tests/planning/directory.test.mjs`.

- `tests/planning/import-profile.test.mjs` 验证最小报告组合、明确的 Official/Planned 视图及专业标题。运行 `node --test tests/planning/import-profile.test.mjs`，仅合成输入，无网络或写入。

- `tests/planning/course-catalog.test.mjs` 验证公开标识白名单、重复查询合并、失败重试与成功元数据缓存、所选目录和校区的固定与浮动学分、先修前缀继承。运行 `node --test tests/planning/course-catalog.test.mjs`，模拟传输，无网络或写入。

- `tests/planning/workspace.test.mjs` 验证课程位置复用、跨来源修读保护和学期默认值。运行 `node --test tests/planning/workspace.test.mjs`，仅合成输入，无网络或写入。

- `tests/test_planning_samples.py` 验证已检查的 CSE 表格与 Earth Sciences 选择组。运行 `python3 -m unittest discover -s tests -p test_planning_samples.py`，离线执行，无服务或写入。

- `tests/planning/automatic-import.test.mjs` 验证跨报告修读状态优先级、完整学业标题、自动保存及元数据隐私。运行 `node --test tests/planning/automatic-import.test.mjs`。仅合成数据，无网络或持久化写入。

- `tests/planning/requirement-search.test.mjs` 验证准确 GE 属性筛选和受限课程族回退。运行 `node --test tests/planning/requirement-search.test.mjs`。离线合成数据，无网络或写入。

- `tests/planning/cloud.test.mjs` 在内存 PGlite 中执行真实迁移，验证账户隔离、版本冲突、幂等重试、删除版本、通用模板脱敏、去重及客户端与服务端重复模板转换。运行 `node --test tests/planning/cloud.test.mjs`。仅合成数据，无网络、外部服务或持久写入。

- `tests/planning/reconcile.test.mjs` 验证跨设备规划并发编辑、删除、请求期间修改及首次同步标识重映射，同时覆盖重复推荐生成的同学期容器与超过 100 门课程的合并。运行 `node --test tests/planning/reconcile.test.mjs`。仅使用合成输入与模拟请求，无外部服务或持久写入。

- `tests/planning/groups.test.mjs` 课程与学分配额、保留已规划课程的学期并关联原记录、受保护的学分和审核候选项、备选组、已选备选课程跨学期移动或退回待安排区、重复审计视图和重复导入。 `node --test tests/planning/groups.test.mjs`. 仅使用合成输入与模拟请求，无外部服务或持久写入。

- `tests/planning/simulation.test.mjs` 学分与待安排区域的课程缓存、固定班次、避开时段、分段学期重叠、未知日期及已满班次提示。 `node --test tests/planning/simulation.test.mjs`. 仅使用合成输入与模拟请求，无外部服务或持久写入。

- `tests/planning/timetable.test.mjs` 逐次授课区分线上与线下，覆盖混合授课班次、未知地点、时间待定课程及周末时段。 `node --test tests/planning/timetable.test.mjs`. 仅使用合成输入，无外部服务或持久写入。

- `tests/planning/requirement-catalog.test.mjs` 学业类别课程筛选、分页和严格属性匹配。 `node --test tests/planning/requirement-catalog.test.mjs`. 仅使用合成输入与模拟请求，无外部服务或持久写入。

- `tests/planning/course-details.test.mjs` 共用课程详情面板、翻译、防止点击外侧误关及手机下拉关闭手柄。规划弹窗跨响应式断点保留子组件状态。 `node --test tests/planning/course-details.test.mjs`. 仅使用合成输入与模拟请求，无外部服务或持久写入。

- `tests/planning/backup.test.mjs` 验证跨环境备份恢复、稳定 ID、学期校区、班次选择、模拟偏好、旧版本升级、隐私字段白名单和取消操作。运行 `node --test tests/planning/backup.test.mjs`。只用内存样例，无外部服务和持久化写入。

`tests/catalog/detail-refresh.test.mjs` 覆盖收藏卡片的自动补全入口。`tests/catalog/change-budgets.test.mjs` 同时验证查询超时后的回滚与缩小批次重试。规划数据库集成测试通过内存 PGlite 和仓库公开样例验证不可变目录版本、重复发布、完整模板往返和事务回滚。这些测试均通过 `pnpm test` 运行，无需网络服务，不写外部数据库。

- `node --test tests/calendar/academic-sync.test.mjs` 在内存 PGlite 中写入临时样本，模拟上游响应，检查回滚、重复同步和重试。无需外部 PostgreSQL、网络或标志。
- `node --test tests/calendar/academic-source.test.mjs` 使用内置样本检查多日日期范围、匹配歧义、退费和选课条件。无需标志或服务，不写数据库，不访问网络。
- `tests/calendar/sharing.test.mjs` 在隔离数据库中以同一分享地址和订阅地址复验发布者的显示设置、原文、UID 和个人日程。
- `tests/calendar/ical.test.mjs` 验证有限 ICS 重复事件、排除日期、稳定标识、全天日历、UTF-8 折行、假期停课、夏令时换算及官方来源分区与稳定标识、东部时区的今天和跨月边界、全天事件排他结束及失效来源替换容量。运行 `node --test tests/calendar/ical.test.mjs`。仅合成样例，无外部服务或持久写入。
- `tests/planning/eligibility.test.mjs` 验证同学期的计划先修课不能解锁后续课程，以及年级限制维持待核对状态。运行 `node --test tests/planning/eligibility.test.mjs`。离线合成输入，无写入。

- `tests/calendar/security.test.mjs` 验证保留地址、无效协议、跨午夜事件拆分和过量旧重复规则。运行 `node --test tests/calendar/security.test.mjs`。离线合成输入，无网络或持久写入。
- `tests/calendar/sharing.test.mjs` 验证稳定订阅、实时修改、来源地址隐私、撤销、刷新租约、失败保留、实时官方来源引用与叠加去重、永久收藏链接及手动更新数字码。运行 `node --test tests/calendar/sharing.test.mjs`。内存 PGlite 迁移和模拟来源，无网络或外部数据库写入。
- `tests/development/accounts.test.mjs` 验证加密、自动拉取、三方冲突、过期预览、手动生产合并、多轮合并保留生产端独有修改、撤销和原子回滚。运行 `node --test tests/development/accounts.test.mjs`。内存 PGlite 与模拟生产传输，不访问或写入真实生产账号。
- `tests/user-data/share-selection.test.mjs` 验证按分类选择的初始状态、部分成员关系、重叠分类隐私、去重计数及还原选择后的草稿指纹。运行 `node --test tests/user-data/share-selection.test.mjs`。仅内存合成收藏，不使用服务或网络，不做持久写入。

## 同步、版本与完整性回归

`node --test tests/planning/sync-selection.test.mjs tests/syllabus/diff.test.mjs tests/calendar/security.test.mjs tests/calendar/ical.test.mjs tests/planning/requirement-catalog.test.mjs` 检查暂停恢复同步基线、学期分块、订阅刷新时间合并、并发字段修改、准确且有内存上限的大纲差异、Node DNS 回调约定、Canvas 作业／类别往返及官方要求属性。这些测试使用内存中的受控输入，不写应用数据，也不请求外部服务。`node scripts/user-data/audit.mjs` 是需配置数据库并主动运行的只读审计；参数、输出和失败行为见[用户数据](user-data.md#完整性审计只读)。不要将私密 SQL 导出作为测试语句执行。

## 数据关联、历史比对与工作区交互

默认 JavaScript 测试包含以下规则与真实 SQL 检查：

| 测试                                                                    | 覆盖内容                                                                                                                                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth/admin-roles.test.mjs`                                       | 现有账号授权、前缀隔离、不可修改审计、显式 CLI 授权、同源校验和最后一个管理员保护；使用 PGlite。                                                                          |
| `tests/auth/admin-roles-postgres.integration.test.mjs`                  | 可选的真实 PostgreSQL 锁、并发撤销最后管理员、等待锁期间撤销操作人权限。设置 `ADMIN_ROLES_DATABASE_TEST=1`；只创建并清理隔离临时 schema，不在应用命名空间给真实用户授权。 |
| `tests/calendar/no-class-days.test.mjs`                                 | 官方停课标记、日历校验、日期型节假日结束边界。                                                                                                                            |
| `tests/gestures/tab-swipe.test.mjs`                                     | 已注册可见标签的顺序、滑动方向和不应触发滑动的目标。                                                                                                                      |
| `tests/rmp/admin-auth.test.mjs`                                         | 有效会话、已验证账号、当前角色、拒绝机器令牌与测试库角色校验。                                                                                                            |
| `tests/rmp/dev-ingress.test.mjs`                                        | 真实 HTTP socket 签名、替换伪造请求头、签名过期和可信内网范围。                                                                                                           |
| `tests/rmp/admin-decisions.test.mjs`                                    | 人工覆盖、过期写入冲突、审计保留、事务回滚、重建后人工决定仍有效；使用 PGlite。                                                                                           |
| `tests/rmp/admin-list.test.mjs`                                         | 验证绑定状态、决定来源和校区的组合筛选，以及总数和分页。                                                                                                                  |
| `tests/rmp/admin-batch.test.mjs`                                        | 批量变更的必填源指纹、版本冲突、官方目标校验、原子回滚和逐组审计。                                                                                                        |
| `tests/rmp/official-courses.test.mjs`                                   | 精确课程和校区匹配、已发布目录学期范围、官方授课历史及批量查询。                                                                                                          |
| `tests/rmp/library-overlay.test.mjs`                                    | PGlite 中核验没有有效评论的档案级课程搜索、人工绑定/解绑/排除优先级、校区隔离及原始评论精确搜索回退；`node --test tests/rmp/library-overlay.test.mjs`，无网络或持久写入。 |
| `tests/rmp/assistance-access.test.mjs`                                  | 运行 `node --test tests/rmp/assistance-access.test.mjs`，使用内存 PGlite 样本验证授权范围、读写权限、候选依据、事务审计、到期撤销、限签发人取回、旧令牌更换及过期删除。   |
| `tests/rmp/assistance.test.mjs` · `tests/rmp/assistance-queue.test.mjs` | 任务范围、短期令牌、不可变提案、分页、部分审核、重放及实时授课证据变化失效；PGlite 中执行真实 SQL。                                                                       |
| `tests/rmp/assistance-evidence.test.mjs`                                | 批量导出、校区隔离、抽样标识、公开证据裁剪和 Unicode 边界。                                                                                                               |
| `tests/rmp/assistance-client.test.mjs`                                  | 显式目标、TLS/内网范围、令牌保密及拒绝重定向；模拟传输。                                                                                                                  |
| `tests/search/advanced-query.test.mjs`                                  | 先修要求、标题和单个教师的精确筛选；小数点边界、合并先修标题、语法错误与禁止语义不同的兜底。                                                                              |
| `tests/syllabus/revisions.test.mjs`                                     | 语义文档差异、来源与格式分类、重复版本合并和不完整旧归档。                                                                                                                |
| `tests/syllabus/revision-storage.test.mjs`                              | PGlite 中的真实归档插入与去重，不重写已有内容。                                                                                                                           |

`tests/rmp/test_numeric_reconciliation.py` 检查数字课号的官方学科证据、校区核验和多学科同号冲突。`tests/rmp/test_course_matching.py` 检查学季转换日期、Fisher 更名前后的课程编号以及学生缩写所需的教师证据。`tests/rmp/test_reconciliation_plan.py` 检查仅课程关联的变更计划与摘要。除默认测试外运行 `pnpm test:python`。这些测试使用本地样本，另行启用的课程匹配数据库测试会在只读事务内独立核对已接受的学季制映射中所有评论的日期。

浏览器脚本使用受控 API 样例和本地已安装浏览器，不给生产账号授权，也不修改生产 RMP 记录。配置脚本的基础 URL；需要时通过 `PLAYWRIGHT_MODULE` 与 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指向已安装运行环境。

| 浏览器脚本                                 | 检查内容                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/auth/admin-users.browser.mjs`       | 桌面和手机账号搜索、理由校验、授权请求、审计预览、最后管理员报错和无权限状态隐私。                                                                                             |
| `tests/rmp/admin.browser.mjs`              | 中英文 320/390/768/1440px 列表、组合筛选、分页、歧义原因、候选依据和决定编辑。                                                                                                 |
| `tests/rmp/admin-batch.browser.mjs`        | 中英文批量填充、粘贴单列、键盘移行、跨筛选保留草稿、逐格高亮、原子提交及冲突恢复。使用拦截 API 的浏览器样本，无生产写入。                                                      |
| `tests/rmp/assistance.browser.mjs`         | 中英文桌面和移动端样本验证凭证签发、复看、复制与撤销，旧版令牌更换、过期删除、离线导出及部分审批。                                                                             |
| `tests/calendar/no-class-days.browser.mjs` | 在不同时区和屏宽验证单日与多日假期的日期跨度、整日底色、当日日程、美国东部时间的今天标记、课号字号和真实时长。                                                                 |
| `tests/gestures/course-tabs.browser.mjs`   | 实际触摸切换大纲标签、醒目的官方/RMP 来源及数量。                                                                                                                              |
| `tests/gestures/scroll-chain.browser.mjs`  | 原生与同源 iframe 的滚轮、触摸边界衔接，以及模态框不带动背景。                                                                                                                 |
| `tests/planning/search.browser.mjs`        | 在桌面和手机验证长学期顶部校区、操作栏吸附与解除、小数课号搜索、明确选择、返回路径与高级字段。桌面测试还核对详情面板关联的来源要求、学分配额、原有占位项，以及单独加入先修课。 |

`tests/planning/simulation.browser.mjs` 还会在班次全部完成前观察进度变化，检查足够宽的课程块确实显示准确时间，并继续覆盖余位刷新、排课方案切换、保存和响应式布局。`tests/syllabus/experience.browser.mjs` 增加文档/逐行切换、语义表格、颜色可区分、仅在正文变化时显示入口和手机焦点/布局检查。

## 界面、账号与翻译更新检查

下列新增 `*.test.mjs` 默认通过 `pnpm test` 运行，显式选择的真实外部检查除外。普通单元／SQL 测试使用合成数据、注入传输或一次性内存 PGlite，不修改生产账号、RMP 映射或术语记录。`glossary-command` 创建临时本地输入文件；浏览器脚本独立运行，使用受控应用 API。

| 脚本                                                  | 用途                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/auth/devices.test.mjs`                         | PGlite 检查会话全期有效设备、归属校验、token 不外发及可选归属地失败隔离。                                                                                          |
| `tests/auth/account-session.browser.mjs`              | 旧有效会话、通行密钥／设备错误隔离、实时管理员权限和有界字段比较，并保留分类元数据。                                                                               |
| `tests/rmp/admin-draft.test.mjs`                      | 验证批量目标修改、版本冲突及歧义候选与授课证据的双语说明。                                                                                                         |
| `tests/rmp/assistance-sources.test.mjs`               | 任务组来源范围、严格公开字段白名单、完整评论／课程介绍分页、过期来源与隐私边界。                                                                                   |
| `tests/search/local-text.test.mjs`                    | 一次规范化、重音、词序变化、紧凑课程代码与每快照一次字段提取。                                                                                                     |
| `tests/search/query-builder.test.mjs`                 | 可视字段编辑和移除标签保留关键词、精确条件与查询上限。                                                                                                             |
| `tests/search/query-builder.browser.mjs`              | 受控 API 下检查双语主搜索框按姓名找教师、按校区展示档案、各字段输入提示、联想不可用、字段编辑、验证、条件标签及桌面／手机溢出。                                    |
| `tests/translation/academic-glossary.test.mjs`        | 学术术语辨义、双向匹配、有界验证、提示词数据边界和按版本失效的网关缓存。                                                                                           |
| `tests/translation/bilibili.test.mjs`                 | 模拟传输检查固定官方地址／模型、优先模型回退、输出验证和冷却／限流。                                                                                               |
| `tests/translation/bilibili-api.integration.test.mjs` | 设置 BILIBILI_TRANSLATION_TEST=1 后，向两个 Bilibili 模型发送合成大学文本的真实调用。                                                                              |
| `tests/translation/bilibili.browser.mjs`              | 使用模拟翻译检查服务标识、术语和展开/替换模式；在 320、390、700px 与桌面检查课程简介。手机原文、译文和翻译控件对齐课程标签字号，桌面正文 16px，两个翻译控件 13px。 |
| `tests/translation/glossary-client.test.mjs`          | 公开快照有界读取、合并并发、版本单调、强制刷新和保留最近有效术语表。                                                                                               |
| `tests/translation/glossary-command.test.mjs`         | 注入存储检查 seed/show、本地文件验证与 apply、文件上限及修订保留。                                                                                                 |
| `tests/translation/glossary-store.test.mjs`           | PGlite 检查翻译域 JSONB 快照、修订零内置内容和乐观锁原子替换。                                                                                                     |
| `tests/translation/text-priority.test.mjs`            | 已就绪本机翻译不等待在线术语元数据启动，在线回退保留当前术语。                                                                                                     |
| `tests/user-data/saved-search.test.mjs`               | 私有本机项目／分类／标签索引及成员变化后的刷新。                                                                                                                   |
| `tests/user-data/sync-differences.test.mjs`           | 嵌套变化字段、false／空／删除值和分类成员／标签差异，不改变同步修改规则。                                                                                          |

在仓库根目录运行关联单元／SQL 或独立浏览器检查：

```sh
node --test tests/auth/devices.test.mjs tests/user-data/sync-differences.test.mjs tests/user-data/saved-search.test.mjs
node --test tests/search/local-text.test.mjs tests/search/query-builder.test.mjs tests/rmp/admin-draft.test.mjs tests/rmp/assistance-sources.test.mjs
node --test --test-isolation=none tests/translation/*.test.mjs
USER_DATA_TEST_BASE_URL="$TEST_ORIGIN" node tests/auth/account-session.browser.mjs
SEARCH_TEST_BASE_URL="$TEST_ORIGIN" node tests/search/query-builder.browser.mjs
GUIDE_TEST_BASE_URL="$TEST_ORIGIN" node tests/translation/bilibili.browser.mjs
BILIBILI_TRANSLATION_TEST=1 node --test tests/translation/bilibili-api.integration.test.mjs
```

将 `TEST_ORIGIN` 设为运行中的测试应用。浏览器脚本需要 Playwright，可选 `PLAYWRIGHT_MODULE`／`PLAYWRIGHT_CHROMIUM_EXECUTABLE`。账号脚本接受 `USER_DATA_SCREENSHOT_DIR`；查询编辑器和 Bilibili 脚本保存本地截图证据。模拟翻译请求不调用真实模型；上面的 Bilibili 集成开关会发外部请求，仅发送合成学术文本。跳过项不算已执行。

既有 `tests/rmp/admin-auth.test.mjs` 现覆盖完整有效会话授权、已验证账号、当前角色与机器令牌拒绝。`tests/rmp/library-overlay.test.mjs` 在集合查询改写后继续通过真实 PGlite SQL 校验匹配和人工覆盖语义。`tests/rmp/admin-batch.browser.mjs` 还检查批量目标修正后的错误；`tests/rmp/assistance.browser.mjs` 检查复制研究指令和来源清单。`tests/user-data/sync.browser.mjs` 保留同步与分类事务覆盖。这些是验证范围，不代表当前发布已通过每个脚本。

课程体验检查覆盖任务标题、页脚紧凑版本详情和当前导航分组。调试授权采用夹具模拟，包含错误密钥拒绝，不解锁真实维护端点。日历检查使用共享对话框标题字号，并在受限图表单元格校验完整课程代码与逐字边界。大纲检查读取正式收藏工作区、等待持久化确认，并由父测试进程轮询沙箱 frame 状态，同时使用真实滚轮与触摸输入。

翻译引导使用准确的访客会话／权限响应，并在手机模型子菜单发送真实触摸点击。除滚动、重试与显式完成外，还验证两个 Bilibili 选项和自动模式持久保存，且不会提前完成引导。它仅修改隔离浏览器偏好，翻译请求全部模拟。

`node --test tests/layout/classnames.test.mjs` 检查语义字号与前景色合并、字号覆盖及响应式变体，不需要数据库或外部请求；需 Node.js 和已安装依赖。

`node tests/catalog/responsive-layout.browser.mjs` 检查中英文筛选入口在 800／801／1023／1024px 边界的可达性、筛选标签与数量分离、长课程标题、普通／大纲详情宽度及短横屏视口。540／541／600／639／640px 用例覆盖课程摘要布局切换。320、390 和 1440px 用例还验证校区名称及图标，并检查显示刷新间隔时抢课开关的位置保持稳定。测试数据分别提供 SSLE 回答数量、RMP 教学质量与难度评分数量，以及评论总数。键盘检查覆盖卡内排课与词云展开、详情标签以及关闭后的焦点恢复。390px 和 1440px 用例检查双语与替换译文的预览行数，并区分班次未加载、线上异步和时间待定。手机检查还验证抽屉拖动区保持全宽透明、标题对齐，并使用原生 CDP 触屏事件下拖关闭。用 `SEARCH_TEST_BASE_URL` 指向运行中的测试应用；需要 Playwright，可选 `PLAYWRIGHT_MODULE`／`PLAYWRIGHT_CHROMIUM_EXECUTABLE`。`SEARCH_QA_DIR` 指定本地截图／报告目录，`RESPONSIVE_TEST_WIDTH` 可只选择一个宽度。接口响应均模拟，仅改变隔离浏览器状态和本地产物，不写入生产记录。

### 搜索数据库工具

| 脚本                           | 运行与影响                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/search/audit.mjs`     | `node --env-file-if-exists=.env.local scripts/search/audit.mjs REPORT_FILE`；需要已有数据库，以只读事务执行 EXPLAIN ANALYZE，仅写本地报告。             |
| `scripts/search/benchmark.mjs` | `node --env-file-if-exists=.env.local scripts/search/benchmark.mjs`；可选基线模块与报告文件参数，只读比较数据库并写本地报告。                           |
| `scripts/search/migrate.mjs`   | `node --env-file-if-exists=.env.local scripts/search/migrate.mjs --after-query-release`；增量写 CONCURRENTLY 索引，可创建 pg_trgm，必须先部署集合查询。 |

工具需要 `DATABASE_URL`，均不调用外部 AI 服务。前两项虽只读，仍会占用真实数据库资源；迁移属于运维操作，不在 `pnpm test` 中。安全顺序、部分索引处理与带日期本地基准见[搜索运维](search-operations.md)。测量和样本命中数相同不保证生产耗时或完整语义等价。

## 路由对照与转存草稿

运行 `GUIDE_TEST_BASE_URL=http://localhost:3436 node tests/catalog/exact-preview.browser.mjs`，检查精确搜索是否补齐可见课程的班次，以及按条件筛选后是否保留匹配的子集。Playwright 在本机拦截所有课程与班次数据。`tests/search/query-builder.browser.mjs` 检查关键词与五个高级字段，`tests/catalog/filters.browser.mjs` 检查 768px 起的内联分类面板与更窄屏幕的 Sheet。通过 `SEARCH_QA_DIR` 指定搜索截图目录。

以 `REVIEW_MATRIX_IMAGES=1` 运行 `capture.mjs ... matrix`，可为每个视口保存截图与哈希。为两个版本指定相同参数，即可生成完整的视口对照。

运行 `USER_DATA_TEST_BASE_URL=http://localhost:3436 USER_DATA_SCREENSHOT_DIR=.cache/transfer-draft node tests/user-data/transfer-draft.browser.mjs`，可在 390 和 1440 像素下检查关闭未修改、改后还原和已修改的转存草稿。测试还从收藏页的导出弹窗打开临时转存，验证有效期菜单显示在嵌套弹窗上方，并用指针选择选项。测试拦截 API，在临时浏览器中写入收藏，在本地保存截图，需要本地服务和 Playwright Chromium。

`tests/test_ui_review_package.py` 验证证据压缩包解压后保留所选根目录的 `index.html`，且校验和匹配。仅选择子目录中的索引时，打包工具会生成入口页并链接到该索引。文件链接必须指向证据根目录内的文件，截图清单引用的每张图片都必须纳入打包范围。使用 Python 3.11 或更高版本运行 `python3 -m unittest discover -s tests -p test_ui_review_package.py`，测试在本地临时目录中离线运行。

运行 `CALENDAR_TEST_BASE_URL=http://localhost:3436 CALENDAR_SCREENSHOT_DIR=.cache/calendar-review node tests/calendar/agenda-and-sharing.browser.mjs`，在 390 像素中英文界面检查规划的学期焦点、日程长标题与地点、删除最后一个个人日历时设置面板的退出标题、随后打开的新建面板、共享日历选择、缺失与过期链接和无日程状态。脚本需要回环地址服务和 Playwright Chromium，拦截浏览器 API，在浏览器存储中写入模拟数据，并保存本地截图。

`NAV_TEST_BASE_URL=http://localhost:3436 node tests/layout/browser-zoom.browser.mjs` 使用隔离的 Chromium 扩展和一次性浏览器配置测量原生 200% 浏览器缩放。通过 `PLAYWRIGHT_MODULE` 和 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定 Playwright 和完整 Chromium 程序。测试使用本地模拟数据，检查渲染后的界面，不写入应用数据。

`NAV_TEST_BASE_URL=http://localhost:3436 NAV_TEST_OUTPUT=.cache/component-contracts node tests/layout/component-contracts.browser.mjs` 测量中英文 1024 像素导航换行、筛选 Sheet 关闭目标、360 像素参考目录和账号子标题层级。需要回环地址的模拟数据和 Chromium，读取实际布局并在本地保存证据。

运行 `BASE_URL=http://localhost:3438 EVALUATION_TABS_OUTPUT=.cache/evaluation-tabs node tests/catalog/evaluation-tabs.browser.mjs`。测试使用隔离 fixture，检查 320、390、600、768、1024、1440px 的中英文详情标签组居中、来源卡片与正文边界、键盘切换，以及评价与其他详情标签的水平对齐。

运行 `node --test tests/ui-review/public-ratings.test.mjs` 检查本地只读评价桥接的请求边界。配置隔离数据库后，`node tests/ui-review/dev-public-ratings.mjs 3436` 启动使用公开课程评价的本机开发入口。可用该入口运行 `tests/rmp/course.browser.mjs` 与 `tests/rmp/course-leads.browser.mjs` 对照真实课程记录。

在本机 Chromium 使用 Node 运行 `tests/catalog/section-details-layout.browser.mjs`、`tests/layout/workspace-controls.browser.mjs`、`tests/user-data/receiver-filters.browser.mjs`。三者使用隔离样例，分别复验多段班次与空位、账号及键盘选择、接收页筛选项边界。接收页测试也会刷新分享详情、前进与后退，并检查能否恢复指定条目、屏蔽缺失条目与失效分享。运行 `node tests/ui-review/dev-public-ratings.mjs 3443 --built --public-catalog` 可用已构建的本地应用匿名读取公开课程与评价；个人操作使用配置的本机数据库。 同时检查抽屉外层固定、班次日期分组，以及在手机上从 24 个本地收藏夹中选择最后一项并保存。班次布局测试还测量每位教师与评分之间的距离，检查两组筛选的对齐与宽度。大纲体验测试测量说明与首周、相邻周次之间的间距，并检查两位数周次范围在同一行显示。

### 课程预览、导航与工作区同步

运行 `node --test tests/catalog/section-availability.test.mjs tests/catalog/course-roster.test.mjs`，验证预览缓存、到期和进入详情后的重新查询。为隔离应用设置 `GUIDE_TEST_BASE_URL` 并运行 `node tests/catalog/seat-cache.browser.mjs`，统计刷新页面、进入详情及缓存过期后的官方余位 fixture 请求次数。在同一隔离服务运行 `node tests/catalog/course-roster-cache.browser.mjs` 检查完整班次名册。

设置 `NAV_TEST_BASE_URL` 并运行 `node tests/layout/navigation.browser.mjs`，验证关闭置顶导航后焦点和阅读位置。设置 `USER_DATA_TEST_BASE_URL` 并运行 `node tests/user-data/workspace-sync.browser.mjs`，分别在收藏、规划和日历中对比本地与云端字段并处理冲突。通过 `USER_DATA_SCREENSHOT_DIR` 将私有验证截图保存在仓库外。桌面和手机用例验证暂停同步时旧的检查时间误报会自动清除，并保留本机检查时间。课程号或班号冲突仍显示红色提示和两端的值。同步模型测试覆盖离线检查和请求期间的修改。可选的 PostgreSQL 同步集成测试发送旧客户端的纯时间更新，核对云端版本和重试回执。

### 分类、更新通知与分享控件

- `BASE_URL=http://127.0.0.1:3436 node tests/layout/category-navigation.browser.mjs` 在 320、390、768、1440px 下验证两种语言的筛选排列、单行分类条、历史长标题和关闭菜单后的焦点。通过 `LAYOUT_TEST_OUTPUT` 指定截图目录。
- `GUIDE_TEST_BASE_URL=http://127.0.0.1:3436 node tests/layout/update-notice.browser.mjs` 检查页面和课程弹窗上的更新通知能否用鼠标或键盘操作。
- `USER_DATA_TEST_BASE_URL=http://127.0.0.1:3436 node tests/user-data/share-link-actions.browser.mjs` 验证链接显示、复制提示在视口顶部居中、自动复制一次、剪贴板失败、手动重试及移动端系统分享。更新和分享脚本均可用 `SHELL_TEST_OUTPUT` 指定截图目录。这三项测试都使用本地浏览器夹具。

规划工作区浏览器测试通过合成数据核对报告选择、课程树键盘操作、状态筛选及课程归属。日历分享测试覆盖顶部显示控件和 Google 订阅流程。翻译测试核对六个模型选项及选择后的按钮图标。

RMP 课程面板的双语浏览器夹具还覆盖本课程零评价、已核验教师的跨课程评分、原始课程标注、按需评论预览和相同姓名的未绑定档案。人员缓存测试覆盖最近的院系任职资料；历史名册单独保留日期。

运行 `node tests/people/evidence.browser.mjs` 检查职位、历史名册、无资料及失败重试。设置 `PEOPLE_TEST_BASE_URL` 指向测试站点，`PEOPLE_TEST_OUTPUT` 用于保存截图。默认使用夹具，`PEOPLE_EVIDENCE_LIVE=1` 改为读取指定站点真实资料。真实测试实例使用只读数据库连接。

`node --test tests/rmp/course-conversion-query.test.mjs` 验证历史课号的精确、近似、歧义和信息不足查询。它只读取本地参考数据和测试样例，无需数据库或网络。

运行 `node --test tests/catalog/course-conversion-download.test.mjs` 检查明文和 gzip 下载、清单、HEAD、缓存验证和归档错误。测试使用内存样例，无需联网或连接数据库。

运行 `node --test tests/catalog/course-conversion-archive.test.mjs`，在 PGlite 中检查版次不可变性、校验和、重复导入、备份及还原。测试只写本地临时文件。运行检索测试时设置 `CONVERSION_GUIDE_TEST_DIR` 指向导出目录，可额外核对完整指南。

### 真实课程抽屉截图

以接入课程、官方评价和大纲数据的实例运行。脚本使用干净的匿名上下文，依次检查春季 2027 Mansfield BUSOBA 2320 的三个页签和 320、390、768、1024 像素视口，核对两条会议、课程汇总、已发布的大纲、溢出和关闭路由。截图与清单写入指定的仓库外目录。需要 Chromium 和 Playwright，可设置 `PLAYWRIGHT_MODULE` 和 `PLAYWRIGHT_CHROMIUM_EXECUTABLE`。课程读请求会使用服务正常的缓存逻辑。另用 CSE 2231 #5177 验证长列表独立滚动和「第 2、3 周」。

```sh
BASE_URL=http://localhost:3000 WORKSPACE_SCREENSHOT_DIR=/tmp/workspace-captures node tests/catalog/course-workspace-live.browser.mjs
```

## 全量采集回归

`SYLLABUS_DATABASE_TEST=1 node --test tests/syllabus/refresh-cache.integration.test.mjs` 使用临时 schema 验证连续两轮读取所有正文、单文档超时和缺失索引的恢复。课程目录的对应命令为 `CATALOG_DATABASE_TEST=1 node --test tests/catalog/sync-cli.integration.test.mjs`。两者使用 `DATABASE_URL` 和模拟来源。运行 `python3 -m unittest discover -s tests/rmp` 验证失败教师隔离；设置 `RMP_COLLECTOR_TEST_DSN` 后还会创建并删除独立测试数据库，验证游标恢复和零评价教师。校历双来源失败测试使用模拟 HTTP，运行 `node --test tests/calendar/academic-sync.test.mjs`。

## SSLE 日期和提醒

离线用例覆盖日历发布前的春季名单、目录有限重读和大纲分页变化后的一次重新采集。安装依赖后执行 `node --test tests/calendar/ssle-roster-*.test.mjs tests/catalog/{pagination-repair,workflow}.test.mjs tests/syllabus/revision-storage.test.mjs`。PGlite 数据相互隔离，外部 PostgreSQL 用例需要显式测试库。

安装 `scripts/evaluations/requirements.txt` 后执行 `python3 -m unittest discover -s tests/evaluations -p 'test_*.py'`。[采集器测试](../../tests/evaluations/test_sync_ssle.py)使用临时文件验证 Blue 学期筛选、零条结果、首次检测、分页缺失、重复记录和错误脱敏，不访问网络或数据库。`node --test tests/calendar/ssle.test.mjs` 验证美东跨日、同步条件和发布过期。使用本地合成数据运行 `node tests/calendar/ssle-banner.browser.mjs http://127.0.0.1:3000`，通过 Playwright 和模拟日历响应检查中英文横幅、不同宽度、键盘关闭和减少动态效果偏好。可用 `SSLE_OUTPUT` 指定截图目录。

`node --test tests/calendar/ssle*.test.mjs` 使用离线来源样例和内存 PostgreSQL，检查日期提取、时区、学期结束后的归档、源故障和提醒边界。`tests/catalog/evaluation-tabs.browser.mjs` 用模拟日期检查双语课程提醒、官方报告日边界，以及评价来源切换。

班次解析与归档回归位于 `tests/calendar/ssle-roster-source.test.mjs` / `tests/calendar/ssle-roster-archive.test.mjs`，包含于上述命令。使用固定的注册处表单样例和内存 PostgreSQL，检查空分区、多教师、同日修订、历史学期、回滚及重复写入。

`tests/calendar/ssle-source.test.mjs` 检查日期表解析。`tests/calendar/ssle.test.mjs` 检查校历写入及提醒边界，同时覆盖分批开放、共同截止及阶段切换后的横幅关闭状态。 课程彩带用例还覆盖相同时段启用日期对应不同截止时间、校区及带小数的课程编号。

启动本地应用后运行 `node tests/catalog/evaluation-tabs.browser.mjs`，也会检查首页彩带、共享日程请求、同班多教师合并、班次搜索、名单页面宽度和 iCalendar 下载。脚本沿用上述 Playwright 配置和双语模拟响应，不调用外部服务，也不写入数据库。使用 `EVALUATION_TABS_OUTPUT` 指定临时截图目录。

启动连接到已有班次归档和已发布课程目录的本地应用后，运行 `node tests/calendar/ssle-directory.browser.mjs`，核对真实名单、班次和课程数，并操作日程、整行点击和键盘展开、搜索、分页与日历导出。脚本通过本地 API 只读访问已配置数据库。Chromium 使用隔离存储，截图写到 `SSLE_OUTPUT`（默认系统临时目录下的 `ssle-directory`）。在具有分批调查日程、报告日期及可匹配开放课程的开发服务器上，设置 `SSLE_PREVIEW_CHECK=1` 可额外在名单页和搜索页打开全站 DEV 面板，检查模拟评价更新、自选美东日期和恢复真实时间。分批开放时还会在手机和桌面宽度下核对倒计时的学段名称。若全学期与 7 周时段 2 的窗口重叠，还会检查分批及同时开放的横幅；脚本在 320 和 390 像素宽度下比较横幅与页头副标题的字号，并核对倒计时字号和按钮间距。在 320、390 和 1024 像素宽度下核对报告条是否贴合卡片右上角，并检查课号、标题与按钮的边界。脚本不写入数据库或提交官方问卷。

设置 `SSLE_ROSTER_TEST_DATABASE_URL` 可启用两条真实 PostgreSQL 连接的首次发布竞态测试。请使用测试数据库，脚本会创建并删除独立测试命名空间。

## 学业规划回归用例

在 Node 24 上运行 `node --test tests/planning/waho-infosys-regression.test.mjs tests/planning/study-sample.test.mjs`。六项 CASE 检查课程时机和先修契约，四项 SNAPSHOT 记录原有搜索摘要、预测和跨校限制的兼容行为。七学期合成报表用于检查分类计数、隐私和学分汇总。求解器只接收输入，另测撤去未来固定课的情形。测试不访问网络或数据库，结果只输出到终端。

运行 `node --test tests/planning/study-assessment.test.mjs tests/planning/study-credit-ledger.test.mjs tests/planning/study-export-v2.test.mjs`，检查搜索受限时的排法、学分分账和公开文档边界。离线用例只用合成输入，不写数据库。双语复核流程用 Chromium 和 Playwright 运行 `node tests/planning/study-risk.browser.mjs`。将 `PLANNING_TEST_BASE_URL` 指向独立的 DEV 服务，`PLANNING_TEST_OUTPUT` 指向新的仓库外目录。浏览器存储和截图与真实账号隔离。

在 Node 24 上运行 `node --test tests/planning/study-candidate.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

运行 `node --test tests/planning/study-replay.test.mjs`，比较容量受限的合成计划在应用前后如何处理选修课。无需数据库或网络，结果输出到终端。

在 Node 24 上运行 `node --test tests/planning/rule-resolution.test.mjs tests/planning/visit-policy.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

在 Node 24 上运行 `node --test tests/planning/reference-grade-projection.test.mjs`，核对目录转换、排课和保存校验是否都保留最低成绩要求。测试只使用内存中的合成记录，不访问网络或数据库，结果输出到终端。

在 Node 24 上运行 `node --test tests/planning/study-concurrency.test.mjs tests/planning/study-risk-graph.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

在 Node 24 上运行 `node --test tests/planning/study-history.test.mjs tests/planning/reference-history.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

在仓库根目录用非 root 用户和 Node 24 运行 `node --test tests/planning/reference-history.pg18.mjs`。测试仅使用临时 PostgreSQL 18 集群及合成数据，退出时清理，不使用应用数据库。离线回测执行 `node scripts/planning/history-backtest.mjs /path/to/public-observations.json`，输入为公开记录 JSON 数组，字段包括 campus、career、program、code、courseId、offering、term、publishedAt、state 和 critical。每轮以留出学期的首次发布为截止点，终端分别列出各组结果、缺失真值与弃答数，不表示实际可注册。

在 Node 24 上运行 `node --test tests/planning/study-portfolio.test.mjs tests/planning/study-diff.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

在 Node 24 上运行 `node --test tests/planning/study-source-url.test.mjs tests/planning/study-pdf-preview.test.mjs tests/planning/study-export-privacy.test.mjs tests/planning/study-pdf.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

使用 Node 24 和 Chromium，在独立 DEV 沙盒运行 `node tests/planning/study-pdf.browser.mjs`。将 BASE_URL 和 PLANNING_TEST_BASE_URL 设为该服务的本机回环地址，将 PLANNING_TEST_OUTPUT 设为新建的仓库外目录。另用独立的 release02 开发数据库运行 `node tests/planning/study-recovery.browser.mjs`。两组仅使用临时浏览器存储和本地下载，无生产写入。上方离线测试使用本地字体和 PDF.js 检查严格结构、允许的链接、最少数据、正文、排版和取消预览。

在 Node 24 上运行 `node --test tests/planning/study-section-bridge.test.mjs tests/planning/study-workdays.test.mjs tests/planning/study-witness.test.mjs tests/planning/study-rating.test.mjs`。合成输入只在本机执行，不依赖网络或数据库，结果输出到终端。

使用上述隔离合成环境及 Playwright 运行 `node tests/planning/study-sections.browser.mjs`，验证班次身份、竞态、工作日和恢复。独立 release02 沙箱另设 `PLANNING_SECTIONS_REFERENCE=release02`。应用使用一次性本机数据库，测试提供合成会议和余位。截图及结果写到 `PLANNING_TEST_OUTPUT`。

运行 `node --test tests/planning/study-replay.test.mjs` 检查首轮排课与后续补位。合成样例覆盖容量不足、锁定与暂定课程、伪造的路径标识、共用节点预算和序列化重开。不用数据库，结果输出到终端。

### 本机解释与回退演练

使用 Node 24 运行 `node --test tests/planning/study-explanation.test.mjs tests/planning/study-boundaries.test.mjs tests/planning/study-features.test.mjs`，核验解释来源、小图穷举和独立开关。结果输出到终端，不使用数据库。按上文合成开发库和 Playwright 环境运行 `node tests/planning/study-explanation.browser.mjs`，检查键盘操作和拒绝剪贴板后的恢复。浏览器只使用本机沙箱、临时浏览器配置及 `PLANNING_TEST_OUTPUT`，回环地址由 `PLANNING_TEST_BASE_URL` 指定。

回退演练另启不加载 dump 的独立沙箱，在服务进程设置 `NEXT_PUBLIC_WAHO_STUDY_DISABLED=portfolio,historyEvidence,visitScenarios,nativeStudyPdf,assessmentV2,candidateValidation,explanation,sections`，运行 `node tests/planning/study-rollback.browser.mjs`。核对写入禁用、无历史请求和两版 JSON 的下载字节与预览。移除变量并重启以恢复功能。
