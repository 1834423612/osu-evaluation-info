import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  applyReferenceSchedule,
  solveReference,
  studyProblems,
} from "../../src/lib/planning/reference-solver.ts";
import {
  optimizePlacement,
  validateAssignment,
} from "../../src/lib/planning/reference-optimizer.ts";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { statSync } from "node:fs";
import { referenceReader } from "../../src/lib/planning/reference-database.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";

const socket = process.env.REFERENCE_TEST_SOCKET;
test(
  "restored release02 · tree identity, sample attribution, aliases and coverage",
  { skip: !socket },
  async (t) => {
    assert.ok(socket.startsWith("/") && (statSync(socket).mode & 0o077) === 0);
    const pool = new Pool({
      host: socket,
      database: "postgres",
      user: process.env.USER,
      port: Number(process.env.REFERENCE_TEST_PORT || 53643),
      max: 2,
      options: "-c default_transaction_read_only=on",
      statement_timeout: 15000,
    });
    t.after(() => pool.end());
    const reader = referenceReader(pool);
    const index = await reader.index();
    assert.equal(index.programs.length, 784);
    const all = index.programs.flatMap((p) => p.versions);
    assert.equal(all.length, 2111);
    assert.equal(all.filter((v) => v.treeId).length, 784);
    assert.equal(all.filter((v) => v.state === "metadata_only").length, 1327);
    const fisher = index.programs.find((p) => p.id === 918);
    assert.equal(fisher.code, "INFOSYS-BS");
    assert.equal(fisher.versions.length, 4);
    const current = await reader.tree(918, 30392);
    assert.equal(current.version.label, "AU2022");
    assert.equal(current.nodes.length + current.omitted, 68);
    assert.deepEqual(
      current.nodes.find((n) => n.path === "0.000005.000001.000005").options,
      ["CSE 3241"],
    );
    assert.equal(
      current.nodes
        .find((n) => n.path === "0.000005.000002")
        .rules.find((r) => r.kind === "minxunits").threshold,
      6,
    );
    assert.equal(
      current.nodes.find((n) => n.path === "0.000005.000003").check,
      true,
    );
    const legacy = await reader.tree(918, 27791);
    assert.equal(legacy.version.state, "metadata_only");
    assert.deepEqual(legacy.nodes, []);
    assert.throws(() => projectReference(emptyPlan(), legacy));
    await assert.rejects(reader.tree(145, 30392), /not_found/);
    const applied = projectReference(emptyPlan(), current);
    assert.equal(applied.programs[0].reference.versionId, 30392);
    assert.equal(applied.semesters.length, 0);
    assert.equal(applied.allocations.length, 0);
    assert.ok(
      applied.requirements.every((r) => r.reportedStatus === undefined),
    );
    assert.deepEqual(projectReference(applied, current), applied);
    assert.deepEqual(planSchema.parse(applied), applied);
    const examples = await reader.examples();
    assert.equal(examples.samples.length, 733);
    const linked = examples.samples.filter((p) => p.programIds.includes(918));
    assert.equal(linked.length, 3);
    assert.ok(linked.every((p) => !p.candidate));
    const arts = await reader.sample(
      (
        await pool.query(
          "select plan_id from osu_planning_reference_20261212.resolved_plan_courses where program_id=145 and confirmed_expansion='ARTEDUC 4189.02' limit 1",
        )
      ).rows[0].plan_id,
      145,
    );
    const confirmed = arts.periods
      .flatMap((s) => s.items.flatMap((i) => i.courses))
      .find((c) => c.status === "confirmed" && c.printed === "ARTEDUC 4189");
    assert.equal(confirmed?.code, "ARTEDUC 4189.02");
    assert.equal(confirmed?.versionId, 30808);
    assert.equal(confirmed?.route, "licensure");
    assert.doesNotMatch(
      JSON.stringify(arts),
      /"credits"|printed_credits|reportedStatus|gpa/i,
    );
    await assert.rejects(reader.sample(arts.sample.id, 918), /not_found/);
    if (!process.env.REFERENCE_TEST_LIVE_COPY)
      assert.equal(
        (await reader.offerings(918, 30392, "COL")).status,
        "unavailable",
      );
    else {
      const art = await reader.offerings(145, 30808, "COL");
      assert.equal(art.status, "published");
      const practicum = art.offerings.find(
        (o) => o.code === confirmed.code && o.term === "1272",
      );
      assert.equal(practicum?.credits, 12);
      assert.equal(practicum.verifiedRules, true);
      const law = await reader.offerings(1004, 34866, "COL");
      assert.equal(law.offerings.length, 74);
      assert.ok(
        law.offerings.every(
          (c) => c.career === "Law" && c.code.startsWith("LAW "),
        ),
      );
      const current = await reader.offerings(918, 30392, "COL");
      const db = current.offerings.find(
        (o) => o.code === "CSE 3241" && o.term === "1272",
      );
      assert.equal(db?.credits, 3);
      assert.equal(
        db.rules.find((r) => r.kind === "prerequisite").expression.op,
        "all",
      );
      const work = await reader.workload("COL", "1272", "UGRD");
      assert.equal(work.publication, current.publication);
      assert.equal(work.offerings.length, 3976);
      assert.ok(Buffer.byteLength(JSON.stringify(work)) < 4 * 1024 * 1024);
      assert.ok(
        work.offerings.every(
          (o) =>
            o.campus === "COL" &&
            o.term === "1272" &&
            o.career === "Undergraduate",
        ),
      );
      assert.deepEqual(
        work.offerings.find((o) => o.code === "CSE 3241"),
        db,
      );
      assert.equal(
        (await reader.workload("COL", "1298", "UGRD")).offerings.length,
        0,
      );
    }
  },
);
test(
  "release02 plus local catalog · Fisher standing, load, dependencies and exact-term draft",
  {
    skip: !socket || process.env.REFERENCE_TEST_LIVE_COPY !== "1",
    timeout: 80000,
  },
  async (t) => {
    assert.ok(socket.startsWith("/") && (statSync(socket).mode & 0o077) === 0);
    const db = new Pool({
      host: socket,
      database: "postgres",
      user: process.env.USER,
      port: Number(process.env.REFERENCE_TEST_PORT || 53643),
      max: 2,
      options: "-c default_transaction_read_only=on",
      statement_timeout: 15000,
    });
    t.after(() => db.end());
    const reader = referenceReader(db);
    const tree = await reader.tree(918, 30392);
    const catalog = await reader.offerings(918, 30392, "COL");
    const problems = [];
    for (const priorCredits of [0, 36]) {
      const input = {
        tree,
        catalog,
        plan: emptyPlan(),
        options: {
          priorCredits,
          start: "1272",
          count: 8,
          forecast: true,
          summer: false,
          limit: 15,
          heavyLimit: 1,
          sensitive: ["MATH", "STAT"],
        },
      };
      const result = solveReference(input);
      assert.equal(result.priorCredits, priorCredits);
      assert.equal(result.limited, true);
      assert.ok(
        result.checks.length > 0,
        "review required even when everything was placed",
      );
      assert.ok(
        result.terms.every((term) => term.load <= 15 && term.heavy <= 1),
      );
      const order = Object.fromEntries(
        result.picks.map((c) => [c.code, c.term]),
      );
      assert.equal(order["BUSADM 1100"], "1272");
      assert.ok(
        order["MATH 2366"] <= order["CSE 3241"] &&
          order["CSE 3241"] < order["CSE 3232"],
      );
      if (priorCredits === 0) {
        assert.equal(order["BUSMHR 4490"], undefined);
        assert.ok(
          result.gaps.some(
            (g) => g.kind === "standing" && g.title === "BUSMHR 4490",
          ),
        );
      } else {
        assert.ok(order["BUSMHR 4490"]);
        assert.deepEqual(result.gaps, []);
      }
      const plan = applyReferenceSchedule(input, result, randomUUID, {
        acknowledge: true,
      });
      assert.deepEqual(
        plan.semesters.map((s) => s.term),
        ["Spring2027"],
      );
      assert.equal(
        plan.semesters[0].courses.length,
        result.picks.filter((p) => p.credits !== null).length,
      );
      assert.ok(
        plan.semesters[0].courses.every(
          (c) => c.status === "planned" && c.credits > 0,
        ),
      );
      assert.ok(result.picks.some((c) => c.credits === null));
      assert.deepEqual(
        input.plan,
        emptyPlan(),
        "preview and save leave the old workspace untouched",
      );
      problems.push(studyProblems(input).choices[0].problem);
    }
    await t.test(
      "compare with a CP-SAT oracle on the same candidate set",
      { skip: !process.env.PLANNING_ORTOOLS_PYTHON },
      () => {
        const run = spawnSync(
          process.env.PLANNING_ORTOOLS_PYTHON,
          ["scripts/planning/verify_schedule.py"],
          {
            input: JSON.stringify(problems),
            encoding: "utf8",
            timeout: 45000,
          },
        );
        assert.equal(run.status, 0, run.stderr);
        const results = JSON.parse(run.stdout);
        assert.equal(results.length, problems.length);
        for (const [i, problem] of problems.entries()) {
          const oracle = results[i],
            browser = optimizePlacement(problem, 48);
          assert.equal(oracle.proven[0], true);
          assert.ok(validateAssignment(problem, oracle.assignment));
          assert.ok(
            validateAssignment(
              problem,
              Object.fromEntries(
                Object.entries(browser.selection)
                  .filter(([, slot]) => slot)
                  .map(([code, slot]) => [code, slot.at]),
              ),
            ),
          );
          assert.equal(browser.omitted, oracle.omitted);
          // A feasible schedule under a time limit is not an optimality certificate.
          if (oracle.proven[1]) assert.ok(browser.caution >= oracle.caution);
          if (oracle.proven[2] && browser.caution === oracle.caution)
            assert.ok(browser.score >= oracle.score);
          t.diagnostic(
            JSON.stringify({
              priorCredits: i ? 36 : 0,
              certified: oracle.proven,
              missing: browser.omitted,
              review: browser.caution,
            }),
          );
        }
      },
    );
  },
);

test(
  "every tree projects without invented attempts, every linked and orphan plan resolves in its own context",
  { skip: !socket || process.env.REFERENCE_TEST_ALL !== "1", timeout: 180000 },
  async (t) => {
    assert.ok(socket.startsWith("/") && (statSync(socket).mode & 0o077) === 0);
    const pool = new Pool({
      host: socket,
      database: "postgres",
      user: process.env.USER,
      port: Number(process.env.REFERENCE_TEST_PORT || 53643),
      max: 2,
      options: "-c default_transaction_read_only=on",
      statement_timeout: 15000,
    });
    t.after(() => pool.end());
    const reader = referenceReader(pool);
    const index = await reader.index();
    let observed = 0,
      held = 0,
      skipped = 0,
      projected = 0,
      contexts = 0,
      maxBytes = 0;
    const problems = [];
    for (const program of index.programs) {
      for (const version of program.versions) {
        if (!version.treeId) {
          skipped++;
          continue;
        }
        try {
          const tree = await reader.tree(program.id, version.id);
          observed += tree.nodes.length + tree.omitted;
          for (const node of tree.nodes) {
            assert.ok(!node.check || !node.options.length);
            assert.ok(!node.options.some((c) => node.excluded.includes(c)));
          }
          if (program.hold || version.state === "hold") {
            held++;
            assert.throws(() => projectReference(emptyPlan(), tree));
            continue;
          }
          const plan = projectReference(emptyPlan(), tree);
          assert.equal(plan.semesters.length + plan.allocations.length, 0);
          assert.ok(plan.requirements.every((rule) => !rule.reportedStatus));
          assert.equal(plan.requirements.length, tree.nodes.length);
          maxBytes = Math.max(
            maxBytes,
            Buffer.byteLength(JSON.stringify(plan)),
          );
          projected++;
        } catch (e) {
          problems.push([program.id, version.id, e.message.slice(0, 100)]);
        }
      }
    }
    const examples = await reader.examples();
    for (const sample of examples.samples) {
      for (const program of sample.programIds.length
        ? sample.programIds
        : [undefined]) {
        try {
          const result = await reader.sample(sample.id, program);
          assert.equal(result.programId, program ?? null);
          assert.equal(result.periods.length, sample.periods);
          for (const period of result.periods) {
            assert.ok(
              period.items.every((i) =>
                i.courses.every(
                  (c) => !c.code || c.relation === "example_placement",
                ),
              ),
            );
          }
          contexts++;
        } catch (e) {
          problems.push([sample.id, program, e.message.slice(0, 100)]);
        }
      }
    }
    t.diagnostic(
      JSON.stringify({
        observed,
        projected,
        held,
        skipped,
        contexts,
        maxBytes,
        problems: problems.length,
      }),
    );
    assert.deepEqual(problems.slice(0, 10), []);
    assert.equal(projected + held, 784);
    assert.equal(observed, 46421);
    assert.equal(skipped, 1327);
    assert.equal(contexts, 823);
  },
);
