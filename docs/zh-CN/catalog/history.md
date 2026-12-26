# 公开开课历史

[English](../../catalog/history.md) · 简体中文

## 证据与归属

[OSU EARI](https://eari.osu.edu/course_enrollment.aspx) · [Grades LLC](https://grades.llc/terms) · [OSU / Grades LLC](https://foia.grades.llc/schools/osu/requests/c995479e)

2026-12-25 的 v2 数据覆盖 SU2012 到 AU2026 共 44 个学期。正式课程和班次由 Catalog 发布。评价只在当前有效来源下按班次计一次，二者均不用于推算历史注册人数。参见[归档策略](lifecycle.md)、[学业规划](../planning/degree-search.md)。双语方法页 `/methodology#offering-history` 给出各个申请及排除条件。

命名空间函数在本地选择 `osu_history_dev`，在生产选择 `osu_history`。发布计数、批次日志、文档元数据、班次扩展和哥伦布课程学期注册均独立于热表。数字文档标识仅在 PostgreSQL 或 Python 内使用。只为已补值的旧行保留回滚记录。经多方核实的标题带有历史版次和定位，不生成课程或开课结论。成绩仅指已公开班次的分布。A–E 与全部报告档位分别统计，空格、模板缺档和明确的零分别保留。禁止混入个人上传、按 GPA 排名、批量采集 Grades 或训练模型。

按班号和 STRM 定位，核对校区、学科、完整课号与可用的开课身份。EARI 优先采用次年报表中的第 15 天注册人数，且人数须大于零。规划排除晚于证据截止学期的回看报表。零注册、缺资料和取消三者有别。推断的 SP2020 纠正限于指定的第六份工作簿且原码为 1208。严格模式排除这些成绩。详见[测试说明](../testing.md)。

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

## 管理班号冲突

管理员打开 **管理 → 历年记录复核**（`/admin/history`）。从课程详情点 **在后台复核** 可带入校区和课号。列表按学期和班号列出历史文件、已发布目录及有效评教记录之间的分歧。搜索支持任一方的课号、学期、班号，保留小数点和零。状态与差异类型是不同筛选维度，数量有重叠。

1. 选择 **对照**，打开原始成绩工作簿，或查看校区当期课表及其链接的课程详情。逐一与评教核对学期、校区、班号、学科和完整课号。如有当期课程 ID、开课编号和层级，也要核对。按文本读取各类编号，保留前导零和尾零。EARI 注册统计可以佐证课程和学期，不能单独确定班号。
2. 对 **仅差尾零** 的记录，核实评教课号只在小数末尾少写或多写了零。双方学科和整数部分须完全一致，小数部分须非零且数值相同。还要排除两种写法对应不同课程的情况。缺少前导零、丢失 `.01` 或从 `1234.0` 变为 `1234` 都须另查。
3. 在 **已查证变更** 中分别打开 **变更依据** 和 **校方佐证**。查阅 OSU 注册处变更表中的生效学期，比对变更前后的课程年册，再回到当期成绩文件或课表核对班号。仅凭变更提案、同名或禁止重复计学分条款无法认定同一课程。没有证据确认变更适用于该班次时，选择 **跟进调查** 或 **保留隔离**。来源缺失、学期靠推断、班次取消、归属不清或存在课号冲突时均不能恢复。
4. 只勾选已核实的班次（最多 50 条），确认每条变更后的课号，选择 **恢复展示**，将来源和理由写入复核日志。**退回复核** 可撤销决定并保留日志，对照区显示最近五次操作。并发修改会拒绝整批提交。来源证据变化时，原决定失效，须重新核对。仅由当前评教或目录引起的冲突消失后，班次离开列表。导入时已隔离的班次仍需有效的恢复决定。

复核仅影响公开的历年记录。保留两边的原始文本，禁止跨学期或整学科替换。恢复展示的班次不能作为选课资格、未来排课预测、转学分等效或毕业学分认定的依据。多开课编号且课程身份一致时，按校区及课号展示并标明未分层级，不跨编号合并多期成绩。无法确认课程身份时继续隔离。

使用 `pnpm user-data:migrate` 预览迁移，在目标环境核对命名空间并备份后才用 `--apply`。已运行的旧开发沙箱可重启 `pnpm dev`。缺少复核表时可只读查看，学生端保持隔离。回退单项用 **退回复核**，回退代码时保留复核表及审计记录。

### 2026-12-26 复核的 34 个班次及依据

**31 个班次仅差尾零。** 哥伦布的 30 个班次保留成绩文件中的完整课号。例如，AU2024 #37638 在评教中为 ARTEDUC `7000.1`，[原始成绩](https://foia.grades.llc/schools/osu/requests/c995479e)和 [OSU 注册统计](https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=ARTEDUC&YrQtr=20254&strm=1258)均为 `7000.10`。马里昂 AU2025 #36797 的[当期课表](https://solutions.org.ohio-state.edu/MRN/_Flat/MRN20254.html)和[课程详情](https://solutions.org.ohio-state.edu/MRN/_Flat/_CLARK/x1258165831.html)均为 EEOB `3310.20`。评教导出文件中已缺尾零，具体原因未知。

**3 个班次有校方改号或改码依据。** 每条决定仅适用于表中对应的校区、学期和班号。

| 校区、学期与班号         | 仅在此课号下展示一次 | 核验依据                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 曼斯菲尔德 AU2023 #37114 | ENGLISH 3271         | [当期课表](https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20234.html)显示 2271，该行链接的[课程详情](https://solutions.org.ohio-state.edu/MNS/_CLARK/x1238150482.html)与评教均为 3271。[学术事务委员会纪要第 5 页](https://oaa.osu.edu/sites/default/files/links_files/CAAM20170322.pdf#page=5)确认改号。仅显示排课记录，无成绩分布，2271 下不再重复展示。                                                                                                                    |
| 哥伦布 SP2024 #4980      | BUSOBA 7332.01       | [注册处变更表第 1 页](https://registrar.osu.edu/media/vjxc3zud/dec2023.pdf#page=1)明确自 SP2024 起由 7332 改号。评教沿用 7332，[成绩文件第 2 份工作簿第 483 行](https://foia.grades.llc/schools/osu/requests/c995479e)为 7332.01。[注册统计的 2024 栏](https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=BUSOBA&YrQtr=20252&strm=1252)分列两门课。该课为 3 学分，[第 3 页的 7332.02](https://registrar.osu.edu/media/vjxc3zud/dec2023.pdf#page=3)虽同名，只有 1.5 学分。 |
| 哥伦布 AU2025 #11452     | TLCTE 8610           | [注册处变更表第 1–2 页](https://registrar.osu.edu/media/kf2dght0/08-2025-august-circulating-form.pdf#page=2)明确 EDUTL 8610 自 AU2025 起改用 TLCTE。评教沿用 EDUTL，[成绩文件第 1 份工作簿第 5679 行](https://foia.grades.llc/schools/osu/requests/71e861cb)和 [OSU 当期统计](https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=TLCTE&YrQtr=20254&strm=1258)均为 TLCTE。                                                                                                 |

## 查看记录与规划

搜索结果显示上一个有记录的学期。点开**历年记录**，选择校区、年份和季节，即可核对具体人数、来源及已公开成绩。学期图区分缺记录与零注册。数据与方法页集中说明来源政策和公开范围，课程条件按实际贡献提供原始文档链接。

学期图按美国东部时间和 [Ohio State 校历](https://registrar.osu.edu/academic-calendar/academic-calendar-5-year-view-2023-2028/)判断开课首日至全学期最后一场期末考试的日期范围。2026 年 12 月 18 日至 2027 年 1 月 10 日期间，AU2026 已结束，SP2027 显示为下学期。学期标记只表示时间，余位请查看具体班次。

在学期图中点选 AU2026，外层搜索仍停留在原学期。浏览器按课号、学生类型、原校区、原学期和查看历史时所选校区，分别记住最近 64 组学期选择与筛选条件。清空最近记录或关闭记录功能会删除这些选择。课程详情页签、评价来源和成绩显示方式（列表或条形图）则由本机跨课程共用。直接点选某个班次时，仍会打开相应班次。

有效的详情链接优先于本机偏好。历年记录使用独立的 `historyCampus`、`historyTerm`、`historyYear`、`historySeason`、`historyStrict`、`historyView` 和 `historyGlossary` 参数。后两项分别记住成绩图表形式和其他成绩的释义是否展开。即使浏览器禁用本地存储，刷新也能从链接还原这些选择。关闭详情会清除对应参数，分享课程时只保留当前页签支持的控件值。

**成绩**显示同校区、同课号在所选学期之前最近一次公开成绩的学期。它可能早于上次开课时间。记录总数包括公开班次中的所有成绩记号，色条和占比只统计 A–E，正负等级合并。W 和其他成绩单列人次。展开**其他成绩**可查看 [OSU 成绩单说明](https://registrar.osu.edu/student-hub/transcripts-and-verifications/transcript-key/)中的释义。空白代表没有列出数字，仅提供 A–E 的批次没有 W 栏。按 [OSU 退课规则](https://trustees.osu.edu/bylaws-and-rules/3335-8)，部分提前退课不会留下记录，因此不能用 W 计算全部退课率。该行只展示单期结果。成绩分布不用于评价教师或预测个人成绩。

从缩略条到课程详情，翠绿、蓝、紫、橙和玫红依次表示 A、B、C、D、E 五档。A 档包含 A−，D 档包含 D+。图标和文字说明该校区该期的成绩分布。字母成绩不足 30 条时标记「样本少」。达到 30 条时，按以下顺序用未取整的记录数判断。

1. D/E 占 A–E 至少 15% 时，用三角符号标出 D/E 占比。
2. W 占全部公开记号至少 10% 时，单列 W 数量。其他非字母记号与 W 合计占至少 10% 时，显示中性提示。
3. A 档占 A–E 至少 75%，且 A、B 两档合计占至少 95% 时，用勾号标出 A 档占比。
4. 其他情况在有公开数字时用蓝色图标显示 A、B 两档的合计占比。

这些阈值只控制界面显示，不影响搜索排序、排课、GPA 或教师评分。

同校区、同课号有至少两期符合条件的 A–E 成绩时，最近一期下方显示**历年**。同一次查询会核对课程身份、取消、争议和学期截止点，剔除推断学期。最近一期只计一次。目录覆盖有限时，结果描述该校区该课号的公开分布。展开学期与来源可逐期查看。

**近期加权**以最近一个有字母成绩的合格学期为起点。每条成绩的权重为 `2^(-间隔学期数/9)`。春、夏、秋各算一期，缺期也按实际间隔计算，每往前 3 年权重减半。各档加权数量除以 A–E 加权总量，人数较多的学期自然占较大权重。加权总量低于 30 时保留小样本提示。**按记录汇总**则将每条记录等权合并。标题始终显示实际公开的 A–E 数量。两种方式都不推算历年退课率。浏览器会记住 `gradeMode=decay` 或 `gradeMode=pooled`，上层学期选择保持独立。

课程卡片与**历年记录**共用批量请求。只有指定 `latestBefore` 的响应可以包含 `gradeSummary`。推断学期、有争议或已取消的开课记录、课程身份冲突均不能作为摘要依据。规划按开课身份发起的请求不返回成绩人数。每个批次都链接到相应的公开资料申请页，例如 [Ohio State University 经 Grades LLC 发布的 SU2026 数据](https://foia.grades.llc/schools/osu/requests/43eeb95c)。

**多学期排课**中的路线跟随转校设置变化。点击学期负荷柱可定位到对应学期，用前后箭头切换学期，点图表按钮可返回原柱并恢复键盘焦点。明细区分已知学分、预测及预留课时。即使学分总量达到目标，仍要核对资格和毕业要求。主动开启[参考同季记录](../planning/degree-search.md)后，规划器可根据最近连续两个同季的开课依据补充目录整季缺失的候选课，也可在其他条件相当的方案中择优。无法确认公开日期的记录不参加严格回测。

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

外部 JSON 报告在 `links`、`facts` 保留逐校区和学期的明细，`summary.links`、`summary.facts` 提供汇总。身份冲突和字段冲突单列。导入时隔离的班次在评价失活或快照替换后仍保持隔离。新发现的实时冲突也会让相应缓存失效。展示决定通过复核日志处理。只有需要纠正导入批次本身时，才回滚并重新导入。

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

提供独立对账的 ZIP 或目录，保持三份数据 CSV、两份审计 CSV、表头、来源种类和成绩模板一致，补全校验清单。指定已复核摘要和新批次，原始依据另存。缺页不会撤回旧事实。冲突阻止发布。仅当次年报表中的第 15 天注册人数大于零且已逐项核实后，才可加 `--approve-prior` 切换统计时点。采用此标准化格式的分校 v1 升级可指定 `--batch v1-regional`，把有据可查的 CLASSICS 标题映射到 CLAS，不改当前目录。

```sh
pnpm history local dry-run --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local apply --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local verify --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
```
