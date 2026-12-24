// No production imports. A course is either unused or assigned to one
// accepted rule. Use half-credit units to compare exact small integer sums.
export function enumerateTerm({ courses, rules, capacity, quantitative }) {
  let best = 0,
    scarce = 0,
    solutions = 0;
  const used = rules.map(() => 0);
  function visit(i, load, heavy, gain, rare) {
    if (i === courses.length) {
      if (!load) return;
      solutions++;
      if (gain > best || (gain === best && rare > scarce)) {
        best = gain;
        scarce = rare;
      }
      return;
    }
    visit(i + 1, load, heavy, gain, rare);
    const c = courses[i];
    if (c.hours + load > capacity || heavy + c.heavy > quantitative) return;
    for (let r = 0; r < rules.length; r++) {
      const rule = rules[r];
      if (!rule.pool.includes(c.key) || used[r] >= rule.target) continue;
      const add = Math.min(rule.target - used[r], rule.credits ? c.hours : 2);
      used[r] += add;
      visit(
        i + 1,
        load + c.hours,
        heavy + c.heavy,
        gain + add,
        rare + Number(rule.pool.length === 1),
      );
      used[r] -= add;
    }
  }
  visit(0, 0, 0, 0, 0);
  return { gain: best / 2, scarce, solutions };
}

export function* randomTerms(seed, count) {
  const draw = (n) =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  for (let id = 0; id < count; id++) {
    const before = seed;
    const courses = Array.from({ length: 2 + draw(6) }, (_, i) => {
      const heavy = Number(draw(3) === 0);
      return {
        key: (heavy ? "MATH " : "ART ") + (1000 + i),
        hours: 1 + draw(7),
        heavy,
      };
    });
    const rules = Array.from({ length: 1 + draw(4) }, () => {
      const pool = courses.filter(() => draw(3) !== 0).map((c) => c.key);
      if (!pool.length) pool.push(courses[draw(courses.length)].key);
      const credits = !!draw(2);
      return {
        pool,
        credits,
        target: credits ? 1 + draw(10) : 2 * (1 + draw(2)),
      };
    });
    yield {
      id,
      seed: before,
      courses,
      rules,
      capacity: 2 + draw(13),
      quantitative: draw(4),
    };
  }
}
