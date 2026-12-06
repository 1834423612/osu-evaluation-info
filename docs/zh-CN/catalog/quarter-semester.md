# OSU 历史课号转换

[English](../../catalog/quarter-semester.md) · 简体中文

OSU 于 2012 年夏季切换为学期制。注册处在 2014 年 8 月 7 日发布了学季制到学期制的转换指南，收录截至 7 月 3 日确定的课程关系。从 PDF 第 3 页开始，每个条目的标题是学期制课程，下面列出旧学季制课程及转换条件。部分新课合并多门旧课、只涵盖旧课的部分内容，或另有学分认定说明。[注册处指南原件](https://registrar.osu.edu/media/1526/q2s_guide.pdf)

## 下载与查询

- [gzip 压缩包](https://osu-course.kjch.net/data/course-conversions/editions/844e3e08a6b28cc7d652c6bbc3e2097b2948bc7ac9574e46e88eace091edc730/quarter-semester.jsonl.gz)
- [全量 JSON Lines 数据集](https://osu-course.kjch.net/data/course-conversions/quarter-semester.jsonl)
- [来源与逐页覆盖清单](https://osu-course.kjch.net/data/course-conversions/manifest.json)
- [查询 Biology 113](https://osu-course.kjch.net/api/course-conversions?q=Biology%20113)

注册处原始 PDF、gzip 压缩的 JSONL 和校验清单共同保存在 PostgreSQL 的 `osu_catalog.course_conversion_edition` 中。每版按原件和数据两项 SHA-256 精确定位。此版包括 240 个学期制学科的 11,847 个原文条目，拆为 14,128 行。

按 UTF-8 逐行读取 JSON。单独的 `noteReferences` 标识在学分认定注释中提到的课号；它可能对应限制或排除条件。每条记录的 `group` 标识原文中的一个课程条目，`page` 是 PDF 实际页码，`quarter` 和 `semester` 分别表示旧学季制课程与新学期制课程。课号按字符串存储，保留小数和后缀。同一组内的多行共同描述一个条目。判断时请结合 `raw` 原文和 `note` 注释；指南未明确给出的课程标识保留为 null。在 PDF 链接后加上 `#page=N` 可直达原页。

公开接口接受 `q`、`page` 和 `pageSize`。响应包括候选课程、同组原始记录、匹配类型和分页前的总数，可以区分直接命中、近似拼写和多种解释。例如搜索 Dance 489 时可找到第 110 页的注释，正文列出的是 Dance 689。接口的 `matchedSide` 可区分旧课、新课和注释。可用以下命令在项目目录查询。

```sh
node scripts/rmp/query-course-conversions.mjs "Biology 113"
```

批量下载优先使用版次固定的 gzip 链接。它只传输 489,003 字节，解压后是 6,552,095 字节 JSONL。在同一 `/data/course-conversions/editions/{datasetSha256}/` 目录读取 `manifest.json`，核对解压后的 SHA-256，再将这份数据用于后续任务。固定版址允许长缓存，当前版入口使用短缓存和 ETag。清单仅涵盖校方公开资料。

## 用于 RMP 核验

在绑定记录的证据面板展开「旧学季课号查询」。默认查询原始标签，也可输入历史学科名或课程标题。点开页码可核对关系和条件。比如 `BIO113` 可能指学季制课程，而 `BIO1131` 也对应一门有独立记录的学期制研讨课，核对时需要考虑评论日期。[第 50 页的 Biology 转换记录](https://registrar.osu.edu/media/1526/q2s_guide.pdf#page=50) · [Biology 1131 课程审批](https://ascnet.osu.edu/storage/request_documents/3474/Biology%201131%20New%20Course.pdf#page=4)

绑定时应对照评价日期、校区、已验证的教师身份以及课程或授课证据。近似命中、同一旧课对应多个目标时，保留为查证线索。RMP 定时采集器可独立获取新评论。[课程匹配说明](../rmp/course-matching.md) · [AI 核验权限](../rmp/assistance.md)

## 重建与验证

从上方注册处链接下载原始 PDF。在独立 Python 环境中运行以下命令。

```sh
python -m pip install PyMuPDF==1.26.7
python scripts/catalog/extract_quarter_semester.py /path/to/q2s_guide.pdf --output /tmp/osu-conversions
curl -fsS --compressed https://osu-course.kjch.net/data/course-conversions/manifest.json -o /tmp/osu-conversions/published-manifest.json
cmp /tmp/osu-conversions/published-manifest.json /tmp/osu-conversions/manifest.json
node scripts/rmp/query-course-conversions.mjs "Bio 113" --data-dir /tmp/osu-conversions
```

重建脚本校验原件 SHA-256，并按双栏阅读顺序提取。2026 年 12 月 6 日的独立复核按 PDF 坐标逐项比对了 403 个课程页上全部 11,847 个条目的学期制课号、标题和完整转换文字。覆盖清单单独标记封面及说明页。未收录到这份指南的停开旧课以及后来的学科更名，需要另查校方资料。

## Catalog 归档运维

导入脚本创建版次表，校验三项指纹后提交。重复导入同一版可安全重试。共享 catalog 使用 `DATABASE_URL`；开发写入使用独立的 `COURSE_CONVERSION_DEV_DATABASE_URL`，省略 `--production`。网站查询和 JSONL 下载都按固定版次读取。只有运维备份或校验时才会读出整份 PDF。

```bash
pins=(--source-sha256 4048f20b4a33af1238b09d047821f748a99460eec30b71ac1693035e41b446d4
      --dataset-sha256 844e3e08a6b28cc7d652c6bbc3e2097b2948bc7ac9574e46e88eace091edc730
      --manifest-sha256 c62a601736c7332990dbf6691caa46042159215f119b0daa5775c42e21c09d80)
archive=scripts/catalog/course-conversion-archive.mjs
node "$archive" import --production "${pins[@]}" --pdf /path/to/q2s_guide.pdf --jsonl /tmp/osu-conversions/quarter-semester.jsonl --manifest /tmp/osu-conversions/manifest.json
node "$archive" verify --production "${pins[@]}"
node "$archive" backup --production "${pins[@]}" --directory /path/to/new-backup
```

恢复三文件备份时，在目标数据库运行同一 CLI 的 `restore`，提供相同的三项指纹及备份目录 `--directory`。离线检索可直接将备份目录传给 `--data-dir`。公开查询与下载无需凭证。

案例中的导入、导出、精确查询和逐行更新开销见 [PostgreSQL 存储基准](course-conversion-storage-benchmark.md)。
