# RMP 课程关联

[English](../../rmp/course-matching.md) · 简体中文

保留 RMP 原始课程标注，通过完整官方课程词汇、教师任课证据、校区与编号进行可重复关联。大小写、空格和缩写可用于候选发现，但不能仅删除标点或写死几个别名就确认关系。

纯数字标签需要同校区已核验教授的官方授课学科与精确课程候选；单凭院系名称只列线索，多学科同号仍保持歧义。数字课号推断不能反过来证明教授身份。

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
