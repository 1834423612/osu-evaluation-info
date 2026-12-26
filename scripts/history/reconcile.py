"""Postgres staging and independent, null-preserving package projections."""

from pathlib import Path

if __package__:
    from .package import schedule_covers
else:
    from package import schedule_covers

KEY = "campus,subject,catalog,strm"
LABELS = [
    "A",
    "A-",
    "B+",
    "B",
    "B-",
    "C+",
    "C",
    "C-",
    "D+",
    "D",
    "E",
    "No Grade",
    "EN",
    "I",
    "IX",
    "NEN",
    "NP",
    "P",
    "PA",
    "S",
    "U",
    "UEN",
    "W",
]
FACTS = {
    "source": ("doc", "kind,url,sha256,labels,filename,eari_check"),
    "section": (
        "strm,class_number",
        "campus,subject,catalog,grade_doc,grade_total,counts,source_lines,original_strm,schedule_doc,locator,enrolled,capacity",
    ),
    "enrollment": (
        KEY,
        "doc,row_no,basis,enrolled_sections,enrollment,capacity,open_seats",
    ),
}
CORRECTION = "75354908c45acf583b0d8fc00bfe638efa224c2ac1c706b102f368c484759ee0"


def load(db, table, path, columns=""):
    # HEADER MATCH prevents an unnoticed order change, including grade bins.
    with path.open("rb") as f, db.cursor().copy(
        f"COPY {table}{columns} FROM STDIN (FORMAT csv, HEADER MATCH)"
    ) as dest:
        while block := f.read(256 * 1024):
            dest.write(block)


def stage(db, root, schema, legacy=False):
    for relation, (keys, fields) in FACTS.items():
        db.execute(
            f"""CREATE TEMP TABLE incoming_{relation}
            (LIKE {schema}.{relation} INCLUDING INDEXES INCLUDING DEFAULTS INCLUDING CONSTRAINTS)
            ON COMMIT DROP;
            ALTER TABLE incoming_{relation} ALTER batch_id SET DEFAULT 0"""
        )
        load(
            db,
            "incoming_" + relation,
            root / f"data/{relation}.csv",
            f"({keys},{fields})",
        )
        db.execute(f"ANALYZE incoming_{relation}")
    if legacy:
        # The source manifest and this explicit release mode preserve the
        # original heading. Never rewrite a live catalog or a grade alias.
        db.execute(
            """UPDATE incoming_section s SET subject='CLAS' FROM incoming_source d
          WHERE s.subject='CLASSICS' AND campus IN ('MNS','MRN','NWK')
          AND schedule_doc=d.doc AND d.kind='regional' AND grade_doc IS NULL"""
        )
    # Check each document against every term it appears in, even when a
    # source substitution would leave all course and grade totals unchanged.
    schedules = db.execute(
        """SELECT DISTINCT d.kind,d.url,s.campus,s.strm,s.locator IS NOT NULL
           FROM incoming_section s LEFT JOIN incoming_source d ON d.doc=s.schedule_doc
           WHERE s.schedule_doc IS NOT NULL"""
    )
    for kind, url, campus, term, located in schedules:
        if not located or not schedule_covers(kind, url, campus, term):
            raise ValueError("invalid schedules")
    checks = {
        "labels": """SELECT FROM incoming_source d WHERE
          (kind IN ('A_E_only','reported_all_marks'))<>(labels IS NOT NULL)
          OR (labels IS NOT NULL AND (array_lower(labels,1)<>1 OR array_ndims(labels)<>1
          OR cardinality(labels) NOT IN (11,21,23) OR cardinality(labels)<>(
          SELECT count(DISTINCT label) FROM unnest(labels) label WHERE label=ANY(%s))))
          OR (kind='A_E_only' AND NOT (labels @> %s::text[] AND cardinality(labels)=11))
          OR (kind='reported_all_marks' AND NOT (labels @> %s::text[] AND cardinality(labels)>=21))""",
        "grades": f"""SELECT FROM incoming_section s LEFT JOIN incoming_source g ON g.doc=grade_doc
          WHERE grade_doc IS NOT NULL AND (g.doc IS NULL OR g.labels IS NULL OR grade_total IS DISTINCT FROM
          (SELECT sum(x) FROM unnest(counts) x) OR 0>ANY(counts) OR cardinality(source_lines)=0
          OR CASE right(g.url,8) WHEN 'c995479e' THEN strm NOT BETWEEN 1194 AND 1248
          WHEN '2cf72a17' THEN strm<>1252 WHEN 'b857eb39' THEN strm<>1254
          WHEN '71e861cb' THEN strm<>1258 WHEN '36e4d3bb' THEN strm<>1262
          WHEN '43eeb95c' THEN strm<>1264 ELSE false END
          OR array_lower(counts,1)<>1 OR array_ndims(counts)<>1 OR cardinality(counts)<>cardinality(g.labels)
          OR (original_strm IS NOT NULL AND (original_strm,strm,g.sha256,g.filename)
          IS DISTINCT FROM (1208,1202,'{CORRECTION}'::text,'osu-c995479e-2025-03-01-6.xlsx'::text))
          OR (g.sha256='{CORRECTION}' AND strm=1202 AND original_strm IS NULL))""",
        "reports": """SELECT FROM incoming_enrollment e LEFT JOIN incoming_source d USING(doc)
          WHERE d.doc IS NULL OR kind<>'eari' OR eari_check IS DISTINCT FROM 'equal'
          OR (basis='prior_15_day' AND open_seats IS NOT NULL)
          OR split_part(split_part(url,'DPT=',2),'&',1)<>subject
          OR split_part(split_part(url,'YrQtr=',2),'&',1)<>(1900+right(url,4)::int/10)::text||
             CASE right(url,1) WHEN '2' THEN '2' WHEN '4' THEN '3' ELSE '4' END
          OR right(url,4)::int<>strm+CASE WHEN basis='prior_15_day' THEN 10 ELSE 0 END""",
    }
    for name, sql in checks.items():
        if db.execute(
            "SELECT EXISTS(" + sql + ")",
            (
                (LABELS, LABELS[:11], [k for k in LABELS if k not in ("NEN", "NP")])
                if name == "labels"
                else None
            ),
        ).fetchone()[0]:
            raise ValueError("invalid " + name)


def reconcile(db, root, schema, published, legacy=False):
    # Reconstruct this delivery's contribution only. Another batch might add
    # a schedule to an existing grade or vice versa.
    for r, (keys, fields) in FACTS.items():
        if published:
            columns = ",".join(
                f"CASE WHEN i.{f} IS NOT NULL THEN p.{f} END {f}"
                for f in fields.split(",")
            )
            sql = f"SELECT {keys},{columns} FROM incoming_{r} i JOIN {schema}.{r} p USING({keys})"
        else:
            sql = "SELECT * FROM incoming_" + r
        db.execute(f"CREATE TEMP VIEW scope_{r} AS {sql}")
    db.execute(
        f"""CREATE TEMP TABLE courses ON COMMIT DROP AS
      WITH x AS (SELECT {KEY},count(grade_doc) g,sum(grade_total) grade_total,count(schedule_doc) s,
        count(*) FILTER(WHERE enrolled>0) pos,count(*) FILTER(WHERE enrolled=0) zeros,
        count(grade_doc) FILTER(WHERE schedule_doc IS NOT NULL) both_sources
        FROM scope_section GROUP BY 1,2,3,4)
      SELECT {KEY}, (CASE strm%10 WHEN 2 THEN 'SP' WHEN 4 THEN 'SU' ELSE 'AU' END)||(1900+strm/10)::text term,
        CASE WHEN g>0 AND (pos>0 OR enrollment>0) THEN 'grade_and_enrolled'
        WHEN g>0 THEN 'grade_observed' WHEN pos>0 OR enrollment>0 THEN 'enrolled'
        WHEN zeros=s AND zeros>0 THEN 'listed_zero' ELSE 'schedule_only' END evidence,
        nullif(g,0) grade_sections,grade_total,nullif(s,0) listed_sections,
        CASE WHEN s>0 THEN pos END schedule_positive,CASE WHEN s>0 THEN both_sources END overlap,
        enrolled_sections eari_sections,enrollment eari_enrolled
      FROM x FULL JOIN scope_enrollment USING({KEY})"""
    )
    marks = ",".join(
        f"""sum(counts[array_position(labels,'{x}')]) AS "{x}" """ for x in LABELS
    )
    db.execute(
        f"""CREATE TEMP TABLE grades ON COMMIT DROP AS SELECT {KEY},grade_doc,kind basis,
        count(*) covered_sections,sum(grade_total) reported_total,
        sum((SELECT sum(n) FROM unnest(labels,counts) u(label,n) WHERE label=ANY(%s))) letters_ae,
        {marks} FROM scope_section JOIN scope_source ON doc=grade_doc GROUP BY 1,2,3,4,5,6""",
        (LABELS[:11],),
    )
    counts = {}
    for view, filename in [("courses", "course_term"), ("grades", "grade_summary")]:
        db.execute(
            f"CREATE TEMP TABLE expected_{view} (LIKE {view}, PRIMARY KEY ({KEY})) ON COMMIT DROP"
        )
        load(db, "expected_" + view, root / f"audit/{filename}.csv")
        if legacy and view == "courses":
            db.execute(
                """UPDATE expected_courses c SET subject='CLAS' WHERE subject='CLASSICS'
              AND EXISTS (SELECT FROM incoming_section s WHERE s.subject='CLAS'
              AND s.schedule_doc IS NOT NULL AND s.campus IN ('MNS','MRN','NWK')
              AND (s.campus,s.catalog,s.strm)=(c.campus,c.catalog,c.strm))"""
            )
        if db.execute(
            f"""SELECT EXISTS ((TABLE {view} EXCEPT ALL TABLE expected_{view})
                              UNION ALL (TABLE expected_{view} EXCEPT ALL TABLE {view}))"""
        ).fetchone()[0]:
            raise ValueError("bidirectional comparison failed: " + view)
        counts[view] = db.execute("SELECT count(*) FROM " + view).fetchone()[0]
    return counts


def reuse(db, schema):
    sql = (
        Path(__file__).with_name("reuse.sql").read_text().replace("__HISTORY__", schema)
    )
    db.execute("CREATE TEMP TABLE links ON COMMIT DROP AS " + sql)
    db.execute("ALTER TABLE links ADD PRIMARY KEY (strm,class_number)")
    if not db.execute(
        "SELECT (SELECT count(*) FROM links WHERE in_package)=(SELECT count(*) FROM incoming_section)"
    ).fetchone()[0]:
        raise ValueError("incomplete identity coverage")
    return dict(db.execute("SELECT decision,count(*) FROM links GROUP BY 1").fetchall())
