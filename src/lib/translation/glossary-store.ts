import {
  DEFAULT_ACADEMIC_GLOSSARY,
  GLOSSARY_FORMAT,
  parseAcademicGlossary,
  validateGlossaryEntries,
  type AcademicGlossary,
} from "./glossary.ts";

type GlossaryDatabase = {
  query: (
    sql: string,
    values?: unknown[],
  ) => Promise<{ rows: Record<string, unknown>[] }>;
};

/** Existing translation-domain pool; no schema setup or writes happen during normal reads. */
export function createAcademicGlossaryStore(
  pool: GlossaryDatabase,
  schema = "osu_translation",
) {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema))
    throw Error("Invalid translation schema.");
  const table = `${schema}.academic_glossary`;
  function snapshot(
    row: Record<string, unknown> | undefined,
  ): AcademicGlossary {
    if (!row) throw Error("Academic glossary schema is not initialized.");
    const revision = Number(row.revision);
    if (revision === 0) return DEFAULT_ACADEMIC_GLOSSARY;
    const result = parseAcademicGlossary({
      revision,
      version: `${GLOSSARY_FORMAT}:${revision}`,
      entries: row.entries,
    });
    if (!result) throw Error("Invalid stored academic glossary.");
    return result;
  }
  return {
    async read() {
      return snapshot(
        (
          await pool.query(
            `SELECT revision,entries FROM ${table} WHERE id='university'`,
          )
        ).rows[0],
      );
    },
    async replace(value: unknown, expectedRevision: number) {
      const entries = validateGlossaryEntries(value);
      if (
        !Number.isSafeInteger(expectedRevision) ||
        expectedRevision < 0 ||
        expectedRevision >= Number.MAX_SAFE_INTEGER
      )
        throw Error("A valid expected glossary revision is required.");
      const result = await pool.query(
        `UPDATE ${table} SET entries=$1::jsonb,revision=revision+1,updated_at=clock_timestamp() WHERE id='university' AND revision=$2 RETURNING revision,entries`,
        [JSON.stringify(entries), expectedRevision],
      );
      if (!result.rows.length)
        throw Error(
          "Academic glossary changed: export the current revision before updating.",
        );
      return snapshot(result.rows[0]);
    },
  };
}
