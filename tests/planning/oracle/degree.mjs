// Deliberately imports neither the reference compiler nor its placement logic.
// A synthetic student must choose exactly k courses from the pool and a
// capstone. All offered terms and half-credit amounts are explicit.
export function* degreeCases(seed, count) {
  let state = seed;
  const draw = (n) =>
    ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  for (let i = 0; i < count; i++) {
    const subSeed = state;
    const terms = ["1272", "1278", "1282"].slice(0, 2 + draw(2));
    const courses = ["TEST 1001", "TEST 1002", "TEST 1003", "TEST 1004"].map(
      (code) => {
        const slots = terms.filter(() => draw(4) !== 0);
        return {
          code,
          slots: slots.length ? slots : [terms[draw(terms.length)]],
          credits: [0.5, 1.5, 2, 3][draw(4)],
        };
      },
    );
    const order = ["before", "by", "together"][draw(3)];
    const condition = draw(2) ? "all" : "any";
    const refs = courses.slice(0, 2 + draw(2)).map((c) => c.code);
    const take = 1 + draw(3);
    const limit = 1 + draw(6);
    yield {
      id: i,
      seed,
      subSeed,
      terms,
      courses,
      order,
      condition,
      refs,
      take,
      limit,
    };
  }
}
export const signature = (codes) => [...codes].sort().join("|");
export function enumerateDegree(f) {
  const { courses, terms, take, condition, order, refs, limit } = f;
  const pool = courses.slice(0, -1),
    last = courses.at(-1);
  const outcomes = new Map();
  for (let mask = 0; mask < 2 ** pool.length; mask++) {
    const required = pool.filter((_, i) => (mask >> i) & 1);
    if (required.length !== take) continue;
    required.push(last);
    const rows = [],
      loads = terms.map(() => 0),
      assignment = {};
    function visit(i) {
      if (i === required.length) {
        const finish = assignment[last.code];
        if (finish !== undefined) {
          const supports = refs.map((code) => {
            const at = assignment[code];
            if (at === undefined) return false;
            if (order === "before") return at < finish;
            if (order === "by") return at <= finish;
            return at === finish;
          });
          if (
            !(condition === "all"
              ? supports.every(Boolean)
              : supports.some(Boolean))
          )
            return;
        }
        const omitted = required.length - Object.keys(assignment).length;
        const score = loads.reduce(
          (sum, load, at) => sum + (load * 10) ** 2 + at * load * 10,
          0,
        );
        rows.push({ assignment: { ...assignment }, omitted, score });
        return;
      }
      const { code, slots, credits } = required[i];
      visit(i + 1);
      for (const slot of slots) {
        const at = terms.indexOf(slot);
        if (loads[at] + credits > limit) continue;
        assignment[code] = at;
        loads[at] += credits;
        visit(i + 1);
        loads[at] -= credits;
        delete assignment[code];
      }
    }
    visit(0);
    rows.sort((x, y) => x.omitted - y.omitted || x.score - y.score);
    outcomes.set(signature(required.map((c) => c.code)), rows);
  }
  return outcomes;
}
