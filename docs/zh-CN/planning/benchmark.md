# 四年方案比较与复验

[English](../../planning/benchmark.md) · [学期规划](guide.md) · [资料依据](reference.md) · [测试](../testing.md)

冻结比较覆盖 Columbus 本科专业，六种场景复用同一组专业。建议变化和已保存记录失效须分别统计。[离线验收](../testing.md)另含合成的转校、联选、课程负担与顺序用例，不能据此推断未见分校目录上的准确率。

## 如何读结果

2026 年 12 月 15 日首轮全样本检查使用 `20261212-r02` 的 30 棵本科要求树和 2026 年 12 月 14 日 02:14 UTC 的目录。对照[IPEDS 2023–24 学位授予数据](https://nces.ed.gov/ipeds/datacenter/data/C2024_A.zip)的 `UNITID=204796`、`AWLEVEL=5`、`MAJORNUM=1`，按 CIP 参考 `CTOTALT`，兼顾不同学院、选课结构和可核对资料。一个 CIP 可能涵盖多个项目。样本有代表性限制，不能解读成申请人数前 30 名。

三个独立小组按专业收集课程表、手册和要求，先设计八学期 AI 模拟方案，再比较本地算法。119 次引用涉及 89 个网址。其中 68 个可直接或经跳转读取，11 个按公开索引核对，10 个 BDP 页面要求登录。来源支持各自的要求或假设，学校没有认证这些组合。1,232 个课程位置中，1,230 个有同季固定学分依据，两个为社会工作实习预留位。旧提案、旧制号码、手册学分均不能覆盖当期目录。

算法只读取题设，包括项目、版本、方向和语言。模拟学生从 2026 秋到 2030 春在 Columbus 修读本科，无暑期、无转入，按已具备入门条件和 2026 秋进入专业模拟。院系示例可能另有录取与临床前提。使用 2026 夏、秋和 2027 春的目录，后续按同季预测。分校可行性和个人进度另测。对照答案、关键课期限和课程顺序留给评分。网址、情景和每学期课程可在 `tests/planning/study-examples.json` 复核。

| 首轮默认方案 | 按时安排关键课 | 安排关键课 | 可比较的课对中顺序相反或同学期 | 每学期负荷平均绝对误差 |
| --- | ---: | ---: | ---: | ---: |
| 原流程，30 个 | 109/352 | 198/352 | 25/138 | 8.79 |
| 开发组，24 个 | 218/281 | 230/281 | 1/174 | 0.85 |
| 首轮留出组，6 个 | 51/71 | 62/71 | 3/51 | 0.83 |
| 合计，30 个 | 269/352 | 292/352 | 4/225 | 0.84 |

原流程来自 `b3f2eb4b`，主要覆盖专业内课程。新增通识和补充目录扩大了可排范围，不能把全部改善归因于排序。保留组在首轮后用于排查同号不同学科、指定专业先修与保存复算问题，后续结果均为回归验证。新一轮泛化评估需要另外留出未检查的专业。

发布前复测按时排入 270/352 门关键课。334 对课程中 226 对两门都排入，其中 1 对同学期或逆序。学期负荷平均绝对误差为 0.85 学分。默认组 30 个方案重开后全部一致。将数学设为较吃力后，定量课叠加量从 32 降至 19，定量课程总数从 113 降至 104，关键课覆盖从 292 变成 291。数学硬限组有 1/30、低学分上限组有 19/30 在复算时改变了未决建议。180 次重开均未重复添加同一门课或让既有安排失效。

有界搜索在默认组有 28 个方案达到示例学分下限。心理学差 3 学分，社会工作在未计浮动实习学分时差 4 学分。7 个方案还有未解决的缺口。默认组自动检查留下 50 条待核记录和 1,060 条人工判断事项，无法认证录取、成绩、替代和毕业资格。比如信息系统专业用 MATH 1131 代替示例的 MATH 1151，按精确课号评分会少命中一项，但该版本的微积分要求允许二选一。

## 复跑

在 Linux 或 WSL 仓库根目录使用 Node 24。将 `SNAPSHOT` 设为受信任的冻结公开数据目录，`REPORT_DIR` 设为仓库外已有的可写目录。输入为 30 份 tree、30 份 catalog、3 份 workload JSON 和散列清单。首轮清单 SHA-256 为 `dbec6ff3ba1e5c3d881558c352e056aba307ccf6ec78c3fdf57ce31df66450df`。不需要账号、个人备份、日志或原始 HAR。

```sh
set -eu
: "${SNAPSHOT:?}" "${REPORT_DIR:?}"
(cd "$SNAPSHOT" && sha256sum -c --quiet SHA256SUMS)
out=$(mktemp -d "$REPORT_DIR/study-XXXXXXXX")
node scripts/planning/generate-simulated-examples.mjs --check
node scripts/planning/check-study-examples.mjs --snapshot-dir "$SNAPSHOT" --cohort all --json > "$out/ai-review.json"
changed=0
for s in default gentle confident coding math light
do
  node scripts/planning/run-study-comparison.mjs --snapshot-dir "$SNAPSHOT" --cohort all --scenario "$s" --report "$out/$s.json"
  node scripts/planning/run-study-comparison.mjs --verify "$out/$s.json" --cohort all --scenario "$s"
  node scripts/planning/check-study-examples.mjs --snapshot-dir "$SNAPSHOT" --cohort all --solver-report "$out/$s.json" --json > "$out/$s-review.json"
  node scripts/planning/recheck-study-schedules.mjs --snapshot-dir "$SNAPSHOT" --cohort all --scenario "$s" > "$out/$s-recheck.json" || changed=1
done
node scripts/planning/render-study-comparison.mjs --cohort all --report "$out/default.json" --math "$out/math.json" --light "$out/light.json" --gentle "$out/gentle.json" --coding "$out/coding.json" --confident "$out/confident.json" --out "$out/comparison.html"
echo "$out"
test "$changed" -eq 0
```

`default` 每学期最多 18 学分。`gentle`、`confident` 分别把数学与数据设为较吃力和较轻松，`coding` 把编程设为较吃力。`math` 将 MATH、STAT 合计限制为每学期一门，`light` 加入 PHYSICS 并限 14 学分。最后一组最多 112 学分，专测无法完成时能否指出缺口。定量叠加量按每学期 MATH、STAT、STATISTICS、PHYSICS、BUSOBA 超过一门的部分累加，同时看总门数和必修覆盖。

`--verify` 只重新评分。复算脚本还会保存、序列化、读回、重新排课。出现变化时命令最终返回非零。逐项查阅 `*-recheck.json` 的新增课程、缺口和变化学期，区分硬上限下的未决候选变化和无效安排。对照 `*-review.json` 的错误、待核及人工规则，不能用学分达标推断毕业。实习预留计入负担，不计入已获学分。相同学期也算未满足先后偏好，允许的替代链需另外检查。

## 刷新

先保留旧版输入和散列。仅对已核对过的公开站点使用 `--base-url ORIGIN --save-snapshot DIR` 替换首个求解命令的 `--snapshot-dir`。这会发出公开 GET 请求。若目录刷新，重新核对版本、课程后缀、期次、学分区间、开课和排除条件，在新目录创建新批次和散列。不要只改时间戳。公开页面只用白名单投影，运行 `node scripts/planning/generate-simulated-examples.mjs` 后复核差异。禁止混入学生记录、会话标识或完成状态。

### 对照候选版本

基准与候选版使用不同目录，核对快照校验值、专业版本、情景、随机种子和节点限制。按专业分别记录新增建议、覆盖损失、学期负荷、复核原因、非法安排和重开变化。既测保留九条锁定记录，也测仅保留六条的对照，区分沿用和自主找到。独立进程预热五次后测 30 次，分别报告成功耗时的中位数和第 95 百分位、超时和内存。一期的班次见证只适用于该期。重开后建议发生变化时，即使安排合法也要逐条调查。
