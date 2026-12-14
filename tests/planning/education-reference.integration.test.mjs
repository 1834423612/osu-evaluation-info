import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import pg from "pg";
import { educationReader } from "../../src/lib/planning/education-database.ts";
import { readEducation } from "../../src/lib/planning/education-http.ts";
const socket = process.env.REFERENCE_TEST_SOCKET;

test(
  "release02 GE lists retain source roles, edition, windows and exact catalog comparisons",
  { skip: !socket, timeout: 60000 },
  async (t) => {
    assert.ok(socket.startsWith("/") && (statSync(socket).mode & 0o077) === 0);
    const pool = new pg.Pool({
      host: socket,
      database: "postgres",
      user: process.env.USER,
      port: Number(process.env.REFERENCE_TEST_PORT || 53643),
      max: 2,
      options: "-c default_transaction_read_only=on",
      statement_timeout: 15000,
    });
    t.after(() => pool.end());
    const reader = educationReader(pool);
    const index = await reader.index();
    assert.deepEqual(
      index.lists.map((l) => l.scope),
      ["BA", "BS", "PPA"],
    );
    assert.equal(index.categories.length, 23);
    assert.ok(
      index.lists.every(
        (l) =>
          l.url?.startsWith("https://artsandsciences.osu.edu/") &&
          l.edition === "AU2026",
      ),
    );
    assert.ok(
      index.rules.some((r) => r.scope === "UG" && r.id === "GEN.themes"),
    );
    assert.equal(
      index.rules.filter((r) => r.topic === "civic_literacy").length,
      3,
    );
    assert.ok(!index.rules.some((r) => r.scope === "faculty"));
    const sel = { scope: "BA", category: "F5", campus: "COL", term: "1272" };
    await assert.rejects(
      reader.courses({ ...sel, scope: "PPA", category: "F8" }),
      /invalid_context/,
    );
    const expected = { BA: 1564, BS: 1506, PPA: 1534 };
    for (const l of index.lists) {
      let count = 0;
      for (const category of l.categories) {
        const { rows } = await reader.courses({
          ...sel,
          category,
          scope: l.scope,
        });
        assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
        assert.ok(
          rows.every((r) => !r.flags.includes("curriculum_development_only")),
        );
        if (category === "F8")
          assert.ok(
            rows.every((r) => r.code === null && r.credits === null && r.line),
          );
        count += rows.length;
      }
      assert.equal(count, expected[l.scope]);
    }
    const pair = (await reader.courses(sel)).rows.find(
      (r) => r.code === "ANIMSCI 2200.01",
    );
    assert.equal(pair.partner, "ANIMSCI 2200.02");
    const request = new Request(
      "http://localhost/api/planning/education?view=courses&scope=UG&term=1272&campus=COL&category=F5",
    );
    const response = await readEducation(request, () => reader);
    assert.equal(response.status, 200);
    const result = await response.json();
    if (process.env.REFERENCE_TEST_LIVE_COPY) {
      assert.ok(result.tagsAvailable);
      assert.ok(
        result.rows.length > 0 &&
          result.rows.every((r) => r.role === "catalog" && r.tag === true),
      );
      assert.equal(pair.credits, 3);
      assert.equal(pair.partnerOffered, true);
      const other = await reader.courses({
        ...sel,
        campus: "MNS",
        scope: "UG",
      });
      assert.ok(other.publishedAt);
      assert.ok(other.rows.length < result.rows.length);
    } else {
      assert.equal(pair.credits, null);
      assert.deepEqual(result.rows, []);
    }
  },
);
