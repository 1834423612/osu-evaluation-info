import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  inspectDatabase,
  findings,
  render,
  connectionOptions,
} from "../../scripts/database/inventory.mjs";

test("startup enforces read only and discards caller-supplied PG options", () => {
  const options = connectionOptions(
    "postgresql://localhost/unit?options=-cdefault_transaction_read_only%3Doff",
  );
  assert.match(
    new URL(options.connectionString).searchParams.get("options"),
    /default_transaction_read_only=on/,
  );
  assert.ok(options.connectionTimeoutMillis > 0);
  assert.throws(() => connectionOptions("https://localhost/"), /PostgreSQL/);
});

test("catalog snapshot identifies references and comparable indexes without data or definitions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA app; CREATE SCHEMA empty;
 CREATE TABLE app.parent(id int primary key);
 CREATE TABLE app.child(id integer generated always as identity primary key, parent_id integer references app.parent(id), note text default 'private-default', extra int generated always as (id+1) stored);
 CREATE TABLE app.other (id int primary key);
 CREATE INDEX c1 ON app.child(note); CREATE INDEX c2 ON app.child(note); CREATE INDEX c3 ON app.child(note,parent_id);
 CREATE INDEX part ON app.child(parent_id) WHERE note = 'private-filter';
 CREATE INDEX iex ON app.child(lower(note)); CREATE INDEX included ON app.child(note) INCLUDE(parent_id);
 CREATE VIEW app.summary AS SELECT id FROM app.child WHERE note='private-view';
 CREATE FUNCTION app.notify() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE NOTICE 'private-body'; RETURN NEW; END; $$;
 INSERT INTO app.child(note) VALUES('private-note');
 CREATE TRIGGER watch AFTER INSERT ON app.child FOR EACH ROW EXECUTE FUNCTION app.notify();`);
  await assert.rejects(inspectDatabase(db), /read.only/i);
  await db.exec("SET default_transaction_read_only=on");
  const report = await inspectDatabase(db);
  const issues = findings(report);
  const child = report.relations.find((r) => r.name === "child");
  assert.ok(report.schemas.includes("empty"));
  assert.ok(
    report.relations.some((r) => r.kind === "v" && r.name === "summary"),
  );
  assert.ok(!report.schemas.includes("pg_catalog"));
  assert.ok(
    report.columns.find((c) => c.relation === child.oid && c.name === "id")
      .identity,
  );
  assert.ok(report.columns.find((c) => c.name === "extra").generated);
  assert.ok(report.triggers.some((t) => t.name === "watch"));
  assert.ok(report.dependencies.length > 0);
  assert.equal(issues.duplicateIndexes.length, 1);
  assert.ok(issues.prefixIndexes.length > 0);
  assert.equal(issues.foreignKeys.length, 1);
  assert.ok(issues.lookalikeTables.length > 0);
  assert.doesNotMatch(
    JSON.stringify(report) + render(report),
    /private-|pg_authid|password/i,
  );
  await db.exec("SET default_transaction_read_only=off");
  await db.exec(
    "CREATE INDEX fixed ON app.child(parent_id,note);SET default_transaction_read_only=on",
  );
  assert.equal(findings(await inspectDatabase(db)).foreignKeys.length, 0);
});
