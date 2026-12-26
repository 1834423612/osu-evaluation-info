# Offering history checks · 开课历史核验

For a new schedule-backed delivery add `--bind-text` to `enrich_bulletin.py` and review the new SHA-256. Only the original reviewed 3,554-title delivery can omit text proof. The importer verifies the text hash but stores only the title and provenance. Use [history operations](../../docs/catalog/history.md) for a separate comparison against observed courses.

新的课表补全批次运行 `enrich_bulletin.py` 时加 `--bind-text` 并核对新摘要。只有原先审定的 3,554 条课名文件可省略正文。导入时重算正文摘要，库中只保存标题与依据。与历史课程逐条比对的单独流程见[历史数据运维](../../docs/zh-CN/catalog/history.md)。

Run from the repository root on Linux or WSL as a non-root user. Keep the external archive, originals, logs, and generated output outside Git. The tests use their own local PostgreSQL processes and never need a production connection. Install the project dependencies with the Node and pnpm versions in `package.json`.

请在 Linux 或 WSL 的项目根目录以普通用户运行。整包、原件、日志和输出均放在仓库外。测试自行启动独立的 PostgreSQL 进程，无需生产连接。项目依赖请用 `package.json` 指定的 Node 和 pnpm 安装。

## Setup · 环境

Set `HISTORY_ZIP` to the reviewed full v2 ZIP and `PG16_BIN` to the PostgreSQL 16 binary directory. Use Python 3.11+ in a virtual environment. The recovery drill uses PostgreSQL 18 client tools, so scope the PostgreSQL 16 path to the reference command.

将 `HISTORY_ZIP` 指向已审阅的 v2 完整 ZIP，将 `PG16_BIN` 指向 PostgreSQL 16 可执行文件目录。使用 Python 3.11 及以上版本的虚拟环境。恢复演练使用 PostgreSQL 18 客户端，请仅对独立复验命令设置 16 版路径。

```sh
python3 -m pip install -r scripts/evaluations/requirements.txt lxml PyMuPDF==1.26.7
pnpm test:python
PATH="$PG16_BIN:$PATH" python3 tests/history/verify_reference.py "$HISTORY_ZIP"
python3 tests/history/deltas.pg18.py
python3 tests/history/recovery.pg18.py "$HISTORY_ZIP"
```

Only the Python unit tests run under `pnpm test:python`. The other three commands are explicit integration tests outside the default test suites.

只有 Python 单元测试由 `pnpm test:python` 自动执行。还需单独运行其余三条集成测试命令。

- `verify_reference.py` accepts only the reviewed ZIP with SHA-256 `b9fd1df984247c5f95501ec18edc1a184aa609145b7d4bbeaca828c1ad9d9ae0`. It verifies the manifest and all members before running the supplied reference scripts in a new PostgreSQL 16 cluster. The private Unix socket uses port number 26216 with TCP disabled. Expect 26 passing SQL checks, zero row differences, unchanged table fingerprints after the second import and synthetic rollback, 43 EARI report terms, four matching controls per term, and 182,852 matched positive observations.
- 独立复验只接受上述摘要的完整包，校验清单及全部成员后才执行附带脚本。PG16 仅使用独立目录中的 Unix 套接字，端口号 26216，关闭 TCP。预期 26 项 SQL 检查通过，双向逐行差集为零，重导及合成回滚后三表摘要不变。43 个 EARI 报告学期的四项控制数全部相符，182,852 条注册人数大于零的记录逐键匹配。
- `deltas.pg18.py` builds synthetic CSV deliveries. It tests scoped legacy aliases, leading zeros, grade label order, empty cells, duplicate keys, source mismatches, a two-bin change preserving the total, reversible enrichment, approved report replacement, and title provenance.
- 增量测试只生成合成 CSV，覆盖旧版别名适用范围、前导零、成绩档位顺序、空值、重复键、错误来源、总量不变的两档篡改、补值和回滚、经批准的回看报表替换及标题出处。
- `recovery.pg18.py` uses the full ZIP. Both PG18 tests create new project sandboxes. The recovery drill intentionally terminates its own writer before publication. It checks readers during publication, lock contention, unchanged tuple versions on retry, rollback and reimport. It dumps the sandbox history schema, renames it in the disposable database, restores it alongside the required catalog and evaluation schemas, and tests verification and undo. Expect a final `PASS` line. Earlier rejection messages for interruption and concurrent import are intentional. The temporary directories and their dumps are removed on exit.
- 恢复演练使用完整 ZIP。两项 PG18 测试各自新建项目沙箱。恢复演练在发布前主动中断自身写入，检查并发读取、双导入互斥、重跑物理行版本、回滚及重导。再在同一临时库中备份历史域、更名、保留 Catalog 和评价依赖、恢复、校验并撤销。中断与并发拒绝是预期结果，最终应出现 `PASS`。退出时自动清理临时目录及备份。

## Semester course bulletins · 学期制课程公报

The [Registrar's archive](https://registrar.osu.edu/policies-information/about-the-university-registrar/archives/) dates the semester transition to Summer 2012. Keep earlier quarter publications separate. The semester audit covers all 14 academic years from 2012–13 through 2025–26 in the verified ZIP, plus 2012–13 and 2013–14 editions for Lima, Mansfield, Marion, Newark and Wooster (ATI). It also checks the [Knowledge Bank](https://kb.osu.edu/handle/1811/36200) copy of 2025–26 and the new 2026–27 edition. Annual editions do not prove that a section ran. Use the opening year for autumn and the preceding year for spring. Leave summer for review without evidence of the applicable edition.

[注册处档案](https://registrar.osu.edu/policies-information/about-the-university-registrar/archives/)记载学校从 2012 年夏季起改为学期制。更早的学季制公报单独处理。本核验覆盖整包中 2012–13 至 2025–26 的连续 14 份年册，以及 Lima、Mansfield、Marion、Newark、Wooster（ATI）五校区各自的 2012–13 和 2013–14 版。另核对 [Knowledge Bank](https://kb.osu.edu/handle/1811/36200) 的 2025–26 副本与 2026–27 新版。秋季按当年起始版、春季按上一年起始版比较。夏季缺少明确的适用版次时保留待核。年册本身不能证明开课。

### Originals and dependencies · 原件与依赖

Use Python 3.11+ with PyMuPDF 1.26.7. The shell examples require Bash, curl and sha256sum on Linux or WSL. Set `WORK` to a private directory outside Git and `HISTORY_ZIP` to the pinned v2 package above. The ZIP's `bulletin/bulletin_sources.csv` and `bulletin/campus_documents.csv` supply the 24 original URLs, page counts and SHA-256 digests. Each run checks the package manifest. Only the initial `--fetch` run can request missing indexed PDFs. It sends serial requests with a one-second minimum interval per host. Supply `YY.pdf` and the exact campus filenames under `$WORK/raw` or reuse the digest cache to omit `--fetch`.

使用 Python 3.11 以上版本与 PyMuPDF 1.26.7。以下示例需要 Linux 或 WSL 的 Bash、curl、sha256sum。设置仓库外的私有目录 `WORK` 和已固定摘要的 `HISTORY_ZIP`。包内 `bulletin/bulletin_sources.csv` 与 `bulletin/campus_documents.csv` 列出 24 个原件的固定网址、页数和 SHA-256。每次运行均校验包清单。以下步骤只有首次 `--fetch` 会联网获取缺少的索引原件，同一主机串行请求至少间隔一秒。若已有完整摘要缓存，或已在 `$WORK/raw` 备齐 `YY.pdf` 和清单指定的校区文件，可去掉 `--fetch`。

The two additional originals are [2025–26](https://kb.osu.edu/server/api/core/bitstreams/a17bd0c4-e3a8-4775-9467-f0ac2522e669/content) and [2026–27](https://kb.osu.edu/server/api/core/bitstreams/df5465e8-e67f-478a-b1df-c48b3b7abf02/content). The following block downloads these PDFs only if missing. Keep their UUID filenames. If already present from an archive replay, the block verifies them locally.

额外两份原件为 [2025–26](https://kb.osu.edu/server/api/core/bitstreams/a17bd0c4-e3a8-4775-9467-f0ac2522e669/content) 和 [2026–27](https://kb.osu.edu/server/api/core/bitstreams/df5465e8-e67f-478a-b1df-c48b3b7abf02/content)。下面的命令仅在原件缺失时下载，保留 UUID 文件名。若已通过档案重放取得文件，只做本地校验。

```bash
set -euo pipefail
umask 077
: "${WORK:?}" "${HISTORY_ZIP:?}"
ORIGINALS="$WORK/legacy/originals"
mkdir -p "$ORIGINALS"
for id in a17bd0c4-e3a8-4775-9467-f0ac2522e669 df5465e8-e67f-478a-b1df-c48b3b7abf02
do
  if [[ ! -e "$ORIGINALS/$id.pdf" ]]; then
    curl --proto '=https' --fail --silent --show-error --max-filesize 67108864 \
      --output "$ORIGINALS/$id.pdf" "https://kb.osu.edu/server/api/core/bitstreams/$id/content"
    sleep 1
  fi
done
(cd "$ORIGINALS" && sha256sum --check - <<'DIGESTS'
1aa6f0d5cb7e1ccf3e1662ab549f4631552c4cbacf93c29e4cdf50aab0d1b8ca  a17bd0c4-e3a8-4775-9467-f0ac2522e669.pdf
232734a6f42939e0baef4704042b80333311644cff4d30cf27ead6454c8eef0b  df5465e8-e67f-478a-b1df-c48b3b7abf02.pdf
DIGESTS
)
```

### Run all three passes · 三轮提取

Use the same Bash session. The fixture tests use no external PDFs. Full replay is an explicit, read-only check with no database or mail service. The three passes use different report names in one output directory. Keep the reports private because they include extracted text.

在同一 Bash 会话中执行。单元测试无需外部 PDF。全量重放需单独运行，只读原件，不连接数据库或邮件服务。三轮各自在同一目录输出不同文件。报告包含提取的正文，请仅在本机保存。

```bash
python3 -m unittest discover -s tests/history -p 'test_bulletin_editions.py' -v
OUT="$WORK/semester"
args=(--input "$HISTORY_ZIP" --cache "$WORK/cache" --output "$OUT")
python3 scripts/history/bulletin_editions.py "${args[@]}" --local "$WORK/raw" --fetch
python3 scripts/history/bulletin_editions.py "${args[@]}" --recover
python3 scripts/history/bulletin_editions.py "${args[@]}" --supplemental "$ORIGINALS"
(cd "$OUT" && sha256sum --check - <<'DIGESTS'
7bf137a44c6e9a58c2c16da6fdbb54e8081ecb56b25bacf701cb4d9204954de0  editions.jsonl
ce5ec8d4f2d89548f5ae0e9c7fe64e0185b82ea17b14744d5b74fed4a956e57d  recovered.jsonl
196f7643fbcdbe09112d73c38792b41576e77b85c897415ba68a38c429237c00  supplemental.jsonl
DIGESTS
)
```

| Output under `$OUT` · 输出 | Summary · 摘要 | Rows · 条目 | Verified · 单学段核验 | Review · 待核 |
| --- | --- | ---: | ---: | ---: |
| `editions.jsonl` | `summary.json` | 197,894 | 165,177 | 32,717 |
| `recovered.jsonl` | `recovered-summary.json` | 1,391 | 1,304 | 87 |
| `supplemental.jsonl` | `supplemental-summary.json` | 13,837 | 11,460 | 2,377 |
| Total · 共计 | | 213,122 | 177,941 | 35,181 |

- **Index replay** checks 6,987 pages, 189,757 annual entries and 8,137 campus entries. Annual controls include exact text digests and UTF-8 byte lengths. Campus controls cover identity and placement. Corrected fields preserve the prior evidence, including 289 ATI column locations and four annual credit cells. Both 2016 Anatomy 7890 entries remain under review.
- **索引重放**核对 6,987 页，含年册 189,757 条、分校 8,137 条。年册逐条校验正文摘要与 UTF-8 字节数，分校逐条校验身份和定位。保留 289 条 ATI 栏位及 4 个年册学分单元格的原始核验值。2016 版 Anatomy 7890 的两个同键条目均待核。
- **Recovery** independently checks span and word positions in the 22 non-ATI volumes. It finds 1,221 annual and 170 regional entries where a course number and title share a PDF span. These extra rows stay separate from the pinned index. The legacy index can include the next merged heading in the preceding description. Use its text for evidence checks only.
- **漏项复核**对 ATI 以外的 22 卷分别按文本片段和单词坐标提取，经比对找回课号与标题合并的年册条目 1,221 条、分校 170 条。新条目与原索引分开保存。原索引中前一门课的描述可能包含下一门被合并的课头，原文仅用于证据核对。
- **Supplement** checks the cover years, digests, page counts and independent header extractions. Both 463-page 2025–26 copies have the same 13,885 expanded entries. Count them once. The 455-page 2026–27 edition contributes 13,837 entries. The 26 source PDFs total 7,905 pages, or 25 distinct editions with 7,442 pages. Recovery revisits existing pages.
- **补充版次**核对封面年份、摘要、页数和两种独立课头提取结果。两份 463 页的 2025–26 版扩充后 13,885 条完全相同，只计一次。455 页的 2026–27 版新增 13,837 条。26 份 PDF 共 7,905 页，去重后为 25 卷、7,442 页。漏项复核不会增加页数。

A `verified` entry confirms a unique single-level printed candidate. Course identity, campus, term and any existing titles still require separate comparison. No pass rewrites the live catalog, historical records or degree rules. A missing original, digest mismatch, inconsistent edition, missing index row or disagreement between independent extractions fails that pass. Inspect its error, restore the approved file, and use a fresh output directory for a repeat run. Existing reports are never overwritten.

`verified` 表示已核实印刷条目唯一且学段单一，仍需分别比对课程身份、校区、学期和已有标题。上述流程不会改写实时目录、历史记录或学位规则。缺失原件、摘要不符、版次错配、索引缺行或独立提取结果不一致时，该轮失败。根据报错恢复已审阅的文件，重跑时使用新输出目录。已有报告不会被覆盖。

## Targeted title checks · 定向核验历史标题

Set `WORK` to a private directory outside the checkout. Start with one observed key. Supply a CSV with the header below. Keep the exact catalog suffix and leading zeros. Use the subject heading from that edition, the starting year of the academic edition, and the existing title if any. Set `kind` to `annual` or `campus`.

将 `WORK` 指向仓库外的独立目录。先试验一条已有历史记录。目标 CSV 使用下方表头，保留课号后缀、前导零，填写该版学科标题、学年起始年和已知标题。年度目录用 `annual`，早期校区目录用 `campus`。

```sh
mkdir -p "$WORK"
cat > "$WORK/targets.csv" <<'CSV'
campus,subject,catalog,strm,subject_heading,edition,current_title,kind
MNS,ACCTMIS,2200,1258,Accounting and Management Information Systems,2025,,annual
CSV
python3 scripts/history/enrich_bulletin.py --input "$HISTORY_ZIP" \
  --targets "$WORK/targets.csv" --cache "$WORK/cache" --local "$WORK/raw" \
  --output "$WORK/titles.jsonl" --fetch
python3 tests/history/recovery.pg18.py "$HISTORY_ZIP" "$WORK/titles.jsonl"
```

Omit `--fetch` for offline replay. The tool verifies cached files by digest and accepts local originals named `YY.pdf` or the filename from the campus manifest. With `--fetch`, it requests only missing, indexed OSU PDFs. Requests are serial, paced per host, and respect 429/503 retry delays. A subsequent run reuses verified PDFs and atomically replaces the JSON Lines report. For a reviewed compatible edition use `--expected-sha256` with the ZIP digest or the digest of the extracted directory's `SHA256SUMS`. Never use an unverified download's own digest as the trust anchor.

去掉 `--fetch` 即为离线重放。缓存按摘要复验，原件使用 `YY.pdf` 或校区清单中的文件名。开启联网后，只按目标索引请求缺少的 OSU PDF，按主机限速串行执行，遵守 429 和 503 的重试时间。重跑复用已核验的 PDF，原子替换 JSON Lines 报告。已审阅的新兼容版次可用 `--expected-sha256` 传入可信 ZIP 摘要或解压目录的 `SHA256SUMS` 摘要。请独立核对摘要来源。

Review `status` and `reason` before use. Only `enrich` supplies an empty historical title with matching edition, course identity, PDF text, and exact regional schedule provenance. Existing titles are `unchanged` or flagged for review. Ambiguous summer editions, missing subject mappings, changed content, and conflicting titles stay in `review`. Missing files are `unavailable`. No catalog rules, section records, or current seats are generated. The optional second argument to the recovery drill tests title ingestion, verifies omission is rejected, and includes titles in the rollback and restore checks.

使用前检查 `status` 与 `reason`。仅 `enrich` 可为历史空标题补值，须同时匹配版次、课程身份、PDF 正文和分校排课出处。已有标题保持 `unchanged` 或转待审。夏季版次不明、缺少学科映射、内容漂移和标题冲突均为 `review`。无法取得原件标为 `unavailable`。此工具不会创建目录规则、班次和实时余位。恢复演练可传入第二个参数，用于验证标题导入、拒绝遗漏标题输入、回滚与恢复。

## Rebuild the full title report · 复演全量标题核验

After checking the one-key sample, generate the target list directly from the verified delivery. `--regional-targets` groups historical regional HTML rows by campus, subject, exact catalog number and term. It excludes future rows, keeps ambiguous editions for review, and requires every linked section to agree. `--early-lima-targets` adds observed Lima spring and autumn rows with a corresponding campus edition. These schedule rows lack a full title. Require the exact subject code to match the printed heading ignoring case and spacing, and require two distinct PDF versions. The campus and annual entries must agree on title, body hash and level. Both must have unique matching locations. The annual text must also match the pinned index digest.

单键样本通过后，直接从已核验的包生成目标。`--regional-targets` 按校区、学科、完整课号和学期归并历史分校 HTML 行，排除未来记录，保留版次不明的待审项，并核对每个关联班次。`--early-lima-targets` 补充存在对应校区目录的 Lima 春秋季排课。因 Lima 课表没有完整标题，学科代码和印刷学科全名只允许大小写、空格差异。校区目录与年册须为两份不同原件，定位均唯一，标题、正文摘要和层级一致，且年册文本须匹配附件的固定摘要。

```sh
python3 scripts/history/enrich_bulletin.py --input "$HISTORY_ZIP" \
  --regional-targets --early-lima-targets --cache "$WORK/cache" \
  --local "$WORK/raw" --output "$WORK/complete.jsonl" --fetch
python3 scripts/history/enrich_bulletin.py --input "$HISTORY_ZIP" \
  --regional-targets --early-lima-targets --cache "$WORK/cache" \
  --output "$WORK/replay.jsonl"
cmp "$WORK/complete.jsonl" "$WORK/replay.jsonl"
sha256sum "$WORK/complete.jsonl"
python3 tests/history/recovery.pg18.py "$HISTORY_ZIP" "$WORK/complete.jsonl"
```

With all nine pinned PDFs, the reviewed delivery has 6,046 regional and 680 Lima keys. Expect 3,554 enrichment candidates including 207 with companion evidence, 3,172 requiring review and none unavailable. The test compares the published title, URL, digest and locator for every primary and companion source. The sample and any prior run overlap this report. Use only the complete report for one release. The recovery drill is isolated and does not approve an artifact for publication.

取齐 9 份指定 PDF 后，已审阅的完整包有 6,046 个分校 HTML 键和 680 个 Lima 键。预期可补 3,554 条，其中 207 条附两份目录出处，待审 3,172 条，不可得 0 条。恢复测试逐键核对标题和主次来源的链接、摘要、定位。早期试跑和单键样本与完整结果有重叠，同一发布只使用完整报告。独立恢复演练不会批准对外发布。

To reproduce the intermediate regional run, add a distinct Lima comparator using `--targets`. The full subject name cannot be inferred from the short code alone. This example remains under review. Do not also pass `--early-lima-targets`, which already includes this key.

需要复核中间结果时，可用 `--targets` 将一个独立的 Lima 对照键附在分校 HTML 目标之后。仅凭简码不能确认目录全称，这条样本保留待审。该键已含在 `--early-lima-targets` 中，避免两种方式重复指定。

```sh
cat > "$WORK/early.csv" <<'CSV'
campus,subject,catalog,strm,subject_heading,edition,current_title,kind
LMA,ACCTMIS,2200,1138,Accounting and Management Information Systems,2013,,campus
CSV
python3 scripts/history/enrich_bulletin.py --input "$HISTORY_ZIP" \
  --regional-targets --targets "$WORK/early.csv" --cache "$WORK/cache" \
  --output "$WORK/expanded.jsonl"
```
