"""Preflight field-level deltas, append-only releases and bounded undo."""

from reconcile import FACTS


def compare(db, schema, approve):
    counts = {}
    for relation, (keys, fields) in FACTS.items():
        values = fields.split(",")
        conflict = " OR ".join(
            f"(i.{x} IS NOT NULL AND p.{x} IS NOT NULL AND i.{x}<>p.{x})"
            for x in values
        )
        enrich = " OR ".join(f"(i.{x} IS NOT NULL AND p.{x} IS NULL)" for x in values)
        first = keys.split(",")[0]
        # The sole permitted replacement is a separately reviewed positive
        # next-year 15th-day observation for the same course and semester.
        prior = "false"
        if relation == "enrollment" and approve:
            prior = "p.basis='report_current' AND i.basis='prior_15_day'"
        db.execute(
            f"""CREATE TEMP TABLE delta_{relation} ON COMMIT DROP AS
          SELECT {keys},CASE WHEN p.{first} IS NULL THEN 'insert' WHEN {prior} THEN 'supersede'
          WHEN {conflict} THEN 'conflict' WHEN {enrich} THEN 'enrich' ELSE 'unchanged' END action
          FROM incoming_{relation} i LEFT JOIN {schema}.{relation} p USING({keys})"""
        )
        count = dict.fromkeys(
            ["insert", "enrich", "unchanged", "conflict", "retired", "supersede"], 0
        )
        count.update(
            db.execute(
                f"SELECT action,count(*) FROM delta_{relation} GROUP BY 1"
            ).fetchall()
        )
        counts[relation] = count
        if count["conflict"] or count["supersede"]:
            # Serialize bigint keys and provenance as strings, never JSON numbers.
            diff = ",".join(
                f"""CASE WHEN i.{x} IS DISTINCT FROM p.{x} THEN
                jsonb_build_object('field','{x}','before',p.{x}::text,'after',i.{x}::text) END"""
                for x in values
            )
            names = ",".join(f"{k}::text" for k in keys.split(","))
            for row in db.execute(
                f"""SELECT {names},action,array_remove(ARRAY[{diff}],NULL)
                FROM delta_{relation} JOIN incoming_{relation} i USING({keys})
                JOIN {schema}.{relation} p USING({keys}) WHERE action IN ('conflict','supersede')"""
            ):
                print(relation, *row)
    return counts


def publish(db, schema, batch, changes):
    conflict = """EXISTS(SELECT FROM links l
      WHERE (l.strm,l.class_number)=(i.strm,i.class_number)
      AND l.decision='identity_conflict')"""
    for relation, (keys, fields) in FACTS.items():
        target = f"{schema}.{relation}"
        if changes[relation]["insert"]:
            columns = keys + "," + fields
            extra = ",disputed" if relation == "section" else ""
            disputed = "," + conflict if extra else ""
            db.execute(
                f"""INSERT INTO {target} ({columns},batch_id{extra})
                SELECT {columns},%s{disputed} FROM incoming_{relation} i
                JOIN delta_{relation} d USING({keys}) WHERE action='insert'""",
                (batch,),
            )
        if changes[relation]["enrich"] or changes[relation]["supersede"]:
            db.execute(
                f"""INSERT INTO {schema}.patch SELECT %s,%s,to_jsonb(p) FROM {target} p
              JOIN delta_{relation} USING({keys}) WHERE action IN ('enrich','supersede')""",
                (batch, relation),
            )
            assignments = ",".join(
                f"{x}=CASE WHEN action='supersede' THEN i.{x} ELSE coalesce(p.{x},i.{x}) END"
                for x in fields.split(",")
            )
            if relation == "section":
                # A new source cannot resolve a previous identity conflict.
                assignments += ",disputed=p.disputed OR " + conflict
            same = " AND ".join(f"p.{k}=i.{k}" for k in keys.split(","))
            db.execute(
                f"""UPDATE {target} p SET {assignments} FROM incoming_{relation} i
                JOIN delta_{relation} d USING({keys}) WHERE {same} AND action IN ('enrich','supersede')"""
            )
    db.execute(f"UPDATE {schema}.publication SET revision=revision+1")


def rollback(db, schema, name):
    last = db.execute(
        f"SELECT id,name FROM {schema}.batch WHERE rolled_back_at IS NULL ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if not last or last[1] != name:
        raise ValueError("only the latest active batch can be rolled back")
    batch = last[0]
    db.execute(f"DELETE FROM {schema}.title WHERE batch_id=%s", (batch,))
    for relation, (keys, fields) in reversed(FACTS.items()):
        target = f"{schema}.{relation}"
        same = " AND ".join(f"p.{k}=old.{k}" for k in keys.split(","))
        assignments = ",".join(f"{x}=old.{x}" for x in fields.split(","))
        if relation == "section":
            assignments += ",disputed=old.disputed"
        db.execute(
            f"""UPDATE {target} p SET {assignments} FROM {schema}.patch changes
          CROSS JOIN LATERAL jsonb_populate_record(NULL::{target},changes.previous) old
          WHERE changes.batch_id=%s AND changes.relation=%s AND {same}""",
            (batch, relation),
        )
        db.execute(f"DELETE FROM {target} WHERE batch_id=%s", (batch,))
    db.execute(
        f"UPDATE {schema}.batch SET rolled_back_at=clock_timestamp() WHERE id=%s",
        (batch,),
    )
    db.execute(f"UPDATE {schema}.publication SET revision=revision+1")


def breakdown(db):
    def rows(sql):
        return [
            dict(zip([col.name for col in cur.description], r))
            for cur in [db.execute(sql)]
            for r in cur
        ]

    return {
        "links": rows(
            """SELECT campus,strm,decision,reason,in_package,in_eval,in_catalog,count(*) n
                        FROM links GROUP BY 1,2,3,4,5,6,7 ORDER BY 1,2,3"""
        ),
        "facts": rows(
            """SELECT campus,strm,action,count(*) sections,count(grade_doc) grades,
                    count(schedule_doc) schedules,0 registrations FROM incoming_section
                    JOIN delta_section USING(strm,class_number) GROUP BY 1,2,3 UNION ALL
                    SELECT campus,strm,action,0,0,0,count(*) FROM delta_enrollment GROUP BY 1,2,3 ORDER BY 1,2,3"""
        ),
    }
