# Offering history checks · 开课历史核验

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
- 独立复验只接受上述摘要的完整包，校验清单及全部成员后才执行附带脚本。PG16 仅使用独立目录中的 Unix 套接字，端口号 26216，关闭 TCP。预期 26 项 SQL 检查通过，双向逐行差集为零，重导及合成回滚后三表摘要不变。43 个 EARI 报告学期的四项控制数全部相符，182,852 条正注册记录逐键匹配。
- `deltas.pg18.py` builds synthetic CSV deliveries. It tests scoped legacy aliases, leading zeros, grade label order, empty cells, duplicate keys, source mismatches, a two-bin change preserving the total, reversible enrichment, approved report replacement, and title provenance.
- 增量测试只生成合成 CSV，覆盖旧版别名适用范围、前导零、成绩档位顺序、空值、重复键、错误来源、总量不变的两档篡改、补值和回滚、经批准的回看报表替换及标题出处。
- `recovery.pg18.py` uses the full ZIP. Both PG18 tests create new project sandboxes. The recovery drill intentionally terminates its own writer before publication. It checks readers during publication, lock contention, unchanged tuple versions on retry, rollback and reimport. It dumps the sandbox history schema, renames it in the disposable database, restores it alongside the required catalog and evaluation schemas, and tests verification and undo. Expect a final `PASS` line. Earlier rejection messages for interruption and concurrent import are intentional. The temporary directories and their dumps are removed on exit.
- 恢复演练使用完整 ZIP。两项 PG18 测试各自新建项目沙箱。恢复演练在发布前主动中断自身写入，检查并发读取、双导入互斥、重跑物理行版本、回滚及重导。再在同一临时库中备份历史域、更名、保留 Catalog 和评价依赖、恢复、校验并撤销。中断与并发拒绝是预期结果，最终应出现 `PASS`。退出时自动清理临时目录及备份。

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
