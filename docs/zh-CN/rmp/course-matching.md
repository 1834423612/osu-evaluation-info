# RMP 课程关联

[English](../../rmp/course-matching.md) · 简体中文

保留 RMP 原始课程标注，通过完整官方课程词汇、教师任课证据、校区与编号进行可重复关联。大小写、空格和缩写可用于候选发现，但不能仅删除标点或写死几个别名就确认关系。

纯数字标签需要同校区已核验教授的官方授课学科与精确课程候选；单凭院系名称只列线索，多学科同号仍保持歧义。数字课号推断不能反过来证明教授身份。

### 历史课程证据

每条评论只记录教授档案。历史课程推断要求档案只能对应一个已知校区，才能确定评论归属。

- OSU 将旧学季制 Biology 113 对应到学期制 Biology 1113。`BIO113` 所在档案的院系须能明确识别为 Biology，同校区须有无后缀的 `BIOLOGY1113`，该组所有有效评论的发布日期均须早于 2012 年 6 月 18 日。日期缺失或跨越切换日时保留待核。无后缀标签无法区分普通班、荣誉班及小数后缀。[注册处课号转换指南](https://registrar.osu.edu/media/1526/q2s_guide.pdf#page=50) · [OSU 学期制切换日期](https://news.osu.edu/ohio-state-marks-400th-commencement/)
- Biology 1131 是配合 Biology 1113 的独立一学分同伴学习研讨课，2025 年 5 月进入学校的 limbo 名单。仅凭 `BIO1131` 无法归入 1113。[OSU 研讨课大纲](https://ascnet.osu.edu/storage/request_documents/3474/Biology%201131%20New%20Course.pdf#page=4) · [注册处 limbo 名单](https://registrar.osu.edu/media/ia4mt3v2/final-limbo-courses-report_summer-2025.pdf#page=6)
- Fisher 的旧 `BUSMGT 2320` 与新 `BUSOBA 2320` 同为决策科学统计方法课，旧 `BUSMGT 7334` 与新 `BUSOBA 7334` 同为体育分析课。程序要求同校区有精确目标，所有评论均发布于学期制开始之后，7334 则须在 2019 年夏季学期开始后。`BMGT2320`、`BMNGT2320`、`BUSMG2320` 等已核查的学生缩写还要求已确认身份的教师在同校区教过该门课，并且没有教过其他同号课程。纯数字 `2320` 沿用既有规则。这些依据只用于判断课程标签。[Fisher 2320 大纲](https://files.fisher.osu.edu/public/2320_fall_2017.pdf) · [注册处 7334 课程审批](https://registrar.osu.edu/media/2057/feb2019.pdf#page=2) · [Fisher 系名变更](https://fisher.osu.edu/news/fisher-announces-renamed-department-focusing-operations-and-business-analytics) · [Fisher 课程清单](https://fisher.osu.edu/people/draper.34)

课程号、小数及 Honors 后缀保留，各校区独立核对。带学科前缀的四位课号与两位后缀连写时，只有同校区完整发布的课程目录或官方授课证据包含恢复小数点后的编号，且不存在竞争解释，才可确认映射。若同校区还开设无小数点的基础课号，须用官方授课证据区分小数课号与班次号。多个同等级候选保持歧义，不强行选一个；课程与教师身份是两个独立确认层级。未知身份的原始评论仍保留，并在课程线索或教师库中标注状态。

教师自动绑定须有正式姓名、同校区、学科及课程证据。省略或缩写中间名时还须有两门不同的同校区课程作为佐证。存在另一个受支持账号或历史核查结果仍为歧义时，保持待核验。

运行脚本会刷新证据支持的映射与审计，显式人工接受／拒绝决定保留。正常重复采集后可重新执行，不需要人工逐条修补数据库。dry-run 只读，写入前先完成必要的增量 schema 安装。

预览、分页和汇总使用一致的课程约束。未确认档案自己的评分可显示，但不混入课程总分。

## 命令与格式示例

以下示例与英文版使用相同命令、字段和参数；运行前按上文核对环境与影响范围。

```sh
python3 -m venv .cache/rmp-python
. .cache/rmp-python/bin/activate
python -m pip install -r scripts/rmp/requirements.txt
pnpm rmp:mappings --coverage-only
pnpm rmp:mappings --dry-run --audit-report /tmp/rmp-audit.json
pnpm rmp:mappings --audit-report /tmp/rmp-applied.json
```

按已核对的方案写入时，使用新的报告路径。脚本使用已安装的 schema 和定时映射任务共用的 PostgreSQL 锁。

```sh
umask 077
pnpm rmp:mappings --require-schema --dry-run --audit-report /tmp/rmp-plan.json
plan_sha=$(python3 -c 'import json; print(json.load(open("/tmp/rmp-plan.json"))["plan_sha256"])')
pnpm rmp:mappings --require-schema --audit-report /tmp/rmp-applied.json --expected-plan-sha256 "$plan_sha"
```

写入前会复算全库方案，指纹变化时需重新预演。提交成功后在写入报告旁生成回执。人工核实的账号可在两次调用中传入同一份 `--reviewed-identities <file>`。该 JSON 对象以 `RMP_ID:OSU_USERNAME` 为键，以包含官方链接的逐条证据为值。重复提交相同决定不会重复写审计。无人值守时直接使用定时任务的既有命令。JSON 报告包括所有活跃档案、课程标签、原始计数及指纹、身份变化和课程变化，保存在 Git 之外。

```sh
python3 -m unittest discover -s tests/rmp -p 'test_*.py'
RMP_INTEGRATION_TESTS=1 node --env-file=.env.local --test tests/rmp/course-matching.integration.test.mjs
```


[管理后台、持久人工覆盖与运维核对](administration.md)
