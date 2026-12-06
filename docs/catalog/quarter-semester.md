# Historical OSU course numbers

English · [简体中文](../zh-CN/catalog/quarter-semester.md)

Ohio State first used semesters in summer 2012. Its Registrar published the *Quarter to Semester Conversion Guide* on August 7, 2014, with equivalencies finalized on July 3. The printed table starts on PDF page 3. Each heading names a semester course and the text beneath it describes its quarter predecessors. Some entries combine multiple courses, cover only part of a course, or give different instructions for degree audits. [Registrar’s original guide](https://registrar.osu.edu/media/1526/q2s_guide.pdf)

## Download and query

- [Gzip download](https://osu-course.kjch.net/data/course-conversions/editions/844e3e08a6b28cc7d652c6bbc3e2097b2948bc7ac9574e46e88eace091edc730/quarter-semester.jsonl.gz)
- [Full JSON Lines dataset](https://osu-course.kjch.net/data/course-conversions/quarter-semester.jsonl)
- [Source and coverage manifest](https://osu-course.kjch.net/data/course-conversions/manifest.json)
- [Query Biology 113](https://osu-course.kjch.net/api/course-conversions?q=Biology%20113)

The original PDF, gzipped JSONL and verification manifest are stored in PostgreSQL in `osu_catalog.course_conversion_edition`. The source and dataset SHA-256 together select an immutable edition. This edition contains 11,847 source blocks under 240 semester subjects and 14,128 structured rows.

Read JSON Lines one UTF-8 line at a time. Separate `noteReferences` identify course numbers mentioned in credit conditions, which can include exclusions. Each record identifies its printed course block with `group`, its physical PDF page with `page`, and the courses with `quarter` and `semester`. Course numbers are strings. Preserve decimals and suffixes. Rows sharing a group describe one entry. Read its complete `raw` wording and `note` before interpreting an individual pair. Add `#page=N` to the original PDF URL to inspect the source. A missing course identifier stays null.

The public endpoint accepts `q`, `page` and `pageSize`. A result contains candidate courses, the original grouped rows, the match type and the total before pagination. Exact labels, alternate spellings and ambiguous candidates have distinct match types. For example, a search for Dance 489 can retrieve the note on page 110, where the main entry lists Dance 689. Inspect `matchedSide` to distinguish quarter, semester and note hits. Run a lookup from the checkout with the following command.

```sh
node scripts/rmp/query-course-conversions.mjs "Biology 113"
```

Prefer the pinned gzip URL for bulk downloads. It transfers 489,003 bytes for 6,552,095 bytes of JSONL. Fetch `manifest.json` from the same `/data/course-conversions/editions/{datasetSha256}/` directory, check the SHA-256 after decompression, and reuse the local copy. Immutable edition URLs allow long-lived caches. Current-edition links use short cache lifetimes and ETags. The manifest covers public Registrar records.

## Use in RMP research

Open a binding’s evidence panel and expand **Quarter course lookup**. The initial query is the original label. You can also enter a historical subject or course title. Open the cited page to check the conversion and any conditions. `BIO113` can refer to a quarter course. `BIO1131` also refers to a separately documented semester seminar. Check the date before interpreting the number. [Biology conversion on page 50](https://registrar.osu.edu/media/1526/q2s_guide.pdf#page=50) · [Biology 1131 approval](https://ascnet.osu.edu/storage/request_documents/3474/Biology%201131%20New%20Course.pdf#page=4)

For a binding, compare the candidate with the review date, campus, verified instructor and available course or teaching records. An approximate hit or an entry with multiple destinations remains a research lead. The scheduled RMP collector can continue acquiring reviews independently. [Course matching](../rmp/course-matching.md) · [AI research access](../rmp/assistance.md)

## Rebuild and verify

Download the original PDF linked above. Run these commands from a Python environment.

```sh
python -m pip install PyMuPDF==1.26.7
python scripts/catalog/extract_quarter_semester.py /path/to/q2s_guide.pdf --output /tmp/osu-conversions
curl -fsS --compressed https://osu-course.kjch.net/data/course-conversions/manifest.json -o /tmp/osu-conversions/published-manifest.json
cmp /tmp/osu-conversions/published-manifest.json /tmp/osu-conversions/manifest.json
node scripts/rmp/query-course-conversions.mjs "Bio 113" --data-dir /tmp/osu-conversions
```

The builder checks the source SHA-256 and reads both columns in order. On December 6, 2026 an independent coordinate check compared every semester number, title and complete equivalency paragraph with the PDF across 11,847 blocks on 403 course pages. The two introductory pages appear separately in the manifest. The guide does not enumerate every course ever taught under quarters. It also predates later department renames.

## Catalog archive operations

The importer creates the edition table and validates all three fingerprints before publishing. Reimporting the same edition is idempotent. Supply the application’s shared catalog connection through `DATABASE_URL`. An isolated development write uses `COURSE_CONVERSION_DEV_DATABASE_URL` and omits `--production`. Query and download requests select the pinned edition. Only an operator verifying or backing up the archive reads the stored PDF.

```bash
pins=(--source-sha256 4048f20b4a33af1238b09d047821f748a99460eec30b71ac1693035e41b446d4
      --dataset-sha256 844e3e08a6b28cc7d652c6bbc3e2097b2948bc7ac9574e46e88eace091edc730
      --manifest-sha256 c62a601736c7332990dbf6691caa46042159215f119b0daa5775c42e21c09d80)
archive=scripts/catalog/course-conversion-archive.mjs
node "$archive" import --production "${pins[@]}" --pdf /path/to/q2s_guide.pdf --jsonl /tmp/osu-conversions/quarter-semester.jsonl --manifest /tmp/osu-conversions/manifest.json
node "$archive" verify --production "${pins[@]}"
node "$archive" backup --production "${pins[@]}" --directory /path/to/new-backup
```

To restore the portable three-file backup, run the same CLI with `restore`, the same pins and its `--directory` on the target database. For an offline query, pass the backup directory to `--data-dir`. Normal public searches and downloads need no credentials.

See the [PostgreSQL storage benchmark](course-conversion-storage-benchmark.md) for measured import, export, point lookup and update costs.
