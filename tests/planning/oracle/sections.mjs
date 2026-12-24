// Independent, deliberately narrow oracle. No production helpers or exported student data.
export const preferences = { buffer: 10, compact: true, blocked: [] };
export function course(id, rows) {
  return {
    subject: "TEST",
    catalogNumber: String(id),
    sections: rows.map((days, i) => ({
      classNumber: String(id * 100 + i + 1),
      section: String(id * 100 + i + 1),
      component: "Lecture",
      instructionMode: "P",
      availabilityState: "error",
      meetings: [{ days, startTime: "10:00", endTime: "11:00" }],
    })),
  };
}
export function* examples(seed, count, stress = false) {
  const draw = (n) =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  for (let i = 0; i < count; i++) {
    const subSeed = seed;
    const sizes = stress
      ? [1 + draw(6), 1 + draw(5), 1 + draw(5), 1 + draw(4)]
      : [5, 5, 5, 1];
    const cs = sizes.map((n, j) =>
      course(
        j + 1,
        Array.from({ length: n }, () => [draw(5)]),
      ),
    );
    if (stress) {
      for (const c of cs)
        for (const s of c.sections) {
          const m = s.meetings[0];
          const h = 8 + draw(5);
          m.startTime = String(h).padStart(2, "0") + ":00";
          m.endTime = String(h + 1).padStart(2, "0") + ":00";
          m.startDate = draw(2) ? "2027-03-08" : "2027-03-15";
          m.endDate = draw(2) ? "2027-03-21" : "2027-03-28";
        }
      if (i % 3 === 0)
        cs.forEach((c, j) => (c.sections[0].meetings[0].days = [j]));
      if (i % 3 === 1) {
        cs[0].sections = [cs[0].sections[0]];
        cs[1].sections = [
          {
            ...cs[1].sections[0],
            meetings: structuredClone(cs[0].sections[0].meetings),
          },
        ];
      }
    }
    yield { i, subSeed, courses: cs };
  }
}
function minutes(str) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(str)) return null;
  const [h, m] = str.split(":").map(Number);
  return h * 60 + m;
}
function events(section, closed) {
  const result = [];
  if (!section.meetings.length) return null;
  for (const m of section.meetings) {
    const start = minutes(m.startTime),
      end = minutes(m.endTime);
    if (start === null || end === null || end <= start || !m.days.length)
      return null;
    if (!m.startDate && !m.endDate) {
      for (const day of m.days) result.push({ date: day, day, start, end });
    } else {
      const date = new Date(m.startDate + "T12:00Z");
      if (!Number.isFinite(+date) || !m.endDate || m.endDate < m.startDate)
        return null;
      for (
        let j = 0;
        date.toISOString().slice(0, 10) <= m.endDate;
        j++, date.setUTCDate(date.getUTCDate() + 1)
      ) {
        if (j > 370) return null;
        const day = (date.getUTCDay() + 6) % 7,
          d = date.toISOString().slice(0, 10);
        if (m.days.includes(day) && !closed.includes(d))
          result.push({ date: d, day, start, end });
      }
    }
  }
  return result;
}
export function fingerprint(choices) {
  return JSON.stringify(
    choices
      .map((c) => [c.key, c.sections.map((s) => s.classNumber).sort()])
      .sort(),
  );
}
export function oracle(courses, fixed = {}, pref = preferences, closed = []) {
  let partial = false;
  const legal = new Map();
  const domains = courses.map((c) => {
    const key = c.subject + " " + c.catalogNumber;
    const groups = Map.groupBy(c.sections, (s) => s.component);
    if (!groups.size || c.sectionsPartial) partial = true;
    let options = groups.size ? [[]] : [];
    for (const optionsInGroup of groups.values()) {
      options = options.flatMap((xs) => optionsInGroup.map((s) => [...xs, s]));
    }
    return options
      .filter((xs) =>
        (fixed[key] ?? []).every((id) => xs.some((s) => s.classNumber === id)),
      )
      .map((sections) => ({ key, sections }));
  });
  function dfs(chosen) {
    if (chosen.length < domains.length) {
      for (const option of domains[chosen.length]) dfs([...chosen, option]);
      return;
    }
    const times = [];
    for (const { key, sections } of chosen)
      for (const s of sections) {
        const rows = events(s, closed);
        if (!rows) {
          partial = true;
          return;
        }
        for (const row of rows) {
          if (
            pref.blocked.some(
              (b) =>
                b.days.includes(row.day) &&
                row.start < b.end &&
                row.end > b.start,
            )
          )
            return;
          for (const old of times) {
            const buffer = key === old.key ? 0 : pref.buffer;
            if (
              old.date === row.date &&
              old.start < row.end + buffer &&
              row.start < old.end + buffer
            )
              return;
          }
          times.push({ ...row, key });
        }
      }
    let gaps = 0;
    const days = Map.groupBy(times, (t) => t.date);
    for (const meetings of days.values()) {
      meetings.sort((a, b) => a.start - b.start);
      for (let i = 1; i < meetings.length; i++)
        gaps += meetings[i].start - meetings[i - 1].end;
    }
    legal.set(fingerprint(chosen), { days: days.size, gaps });
  }
  dfs([]);
  return { legal, partial };
}
export function check(cs, result, truth = oracle(cs)) {
  const { legal, partial } = truth;
  if (partial) return "unsupported";
  if (
    legal.size &&
    (!result.choices.length ||
      result.conflicts.length ||
      result.unavailable.length ||
      !legal.has(fingerprint(result.choices)))
  )
    return "miss";
  if (
    !legal.size &&
    (result.report?.result === "feasible" ||
      (!result.conflicts.length && result.choices.length))
  )
    return "false-witness";
  if (result.report?.result !== (legal.size ? "feasible" : "infeasible"))
    return "status";
  const ids = new Set();
  for (const a of result.alternatives) {
    const id = fingerprint(a.choices);
    if (a.conflicts.length || a.unknown.length || !legal.has(id) || ids.has(id))
      return "invalid-alternative";
    if (
      a.choices.some(
        (c, j) =>
          c.key !== cs[j].subject + " " + cs[j].catalogNumber ||
          c.sections.some(
            (s) =>
              !cs[j].sections.some(
                (input) =>
                  input.classNumber === s.classNumber &&
                  JSON.stringify(input.meetings) === JSON.stringify(s.meetings),
              ),
          ),
      )
    )
      return "identity";
    ids.add(id);
  }
  if (ids.size !== Math.min(24, legal.size)) return "coverage";
  if (legal.size) {
    const best = legal.get(fingerprint(result.choices));
    if (
      [...legal.values()].some(
        (x) =>
          x.days < best.days || (x.days === best.days && x.gaps < best.gaps),
      )
    )
      return "objective";
  }
  return null;
}
