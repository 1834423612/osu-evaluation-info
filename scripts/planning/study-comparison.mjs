// Offline, synthetic evaluation only. The runtime solver never imports this module.
const sum = (list) => list.reduce((a, b) => a + b, 0);
const ratio = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : null);
export function measure(example, plan) {
  const periods = new Map(plan.terms.map((t, i) => [t.term, i + 1]));
  const placement = new Map(
    plan.picks.map((p) => [p.code, periods.get(p.term)]),
  );
  const expected = new Map(
    example.terms.flatMap((codes, i) =>
      codes.filter((c) => !c.startsWith("@")).map((c) => [c, i + 1]),
    ),
  );
  const hours = plan.terms.map((t) => t.load);
  const workload = plan.terms.map((t) => t.load + (t.reservedHours ?? 0));
  const reference = example.units.map(sum);
  const closed = example.milestones.filter(([c]) => placement.has(c));
  const reached = closed.filter(([c, latest]) => placement.get(c) <= latest);
  const comparable = example.edges.filter(
    ([from, to]) => placement.has(from) && placement.has(to),
  );
  const reversed = comparable.filter(
    ([from, to]) => placement.get(from) >= placement.get(to),
  );
  const overlap = [...expected.keys()].filter((c) => placement.has(c));
  const quant = plan.terms.map(
    (t) =>
      plan.picks.filter(
        (p) =>
          p.term === t.term &&
          /^(?:MATH|STAT|STATISTICS|PHYSICS|BUSOBA) /.test(p.code),
      ).length,
  );
  const duplicate = placement.size !== plan.picks.length;
  const reconcile = plan.terms.every((t) => {
    const seats = plan.picks.filter((p) => p.term === t.term);
    // Pre-guidance builds did not include projected credit per course.
    if (seats.some((p) => p.credits == null && p.estimatedHours == null))
      return true;
    return (
      Math.abs(
        t.locked +
          sum(seats.map((p) => p.credits ?? p.estimatedHours)) -
          t.load,
      ) < 0.00001
    );
  });
  const changed = example.milestones
    .filter(([c, latest]) => !placement.has(c) || placement.get(c) > latest)
    .map(([code, target]) => ({
      code,
      target,
      at: placement.get(code) ?? null,
    }));
  return {
    id: example.id,
    code: example.code,
    picks: plan.picks.length,
    referenceCourses: expected.size,
    overlap: overlap.length,
    nearby: overlap.filter(
      (c) => Math.abs(placement.get(c) - expected.get(c)) <= 1,
    ).length,
    milestones: example.milestones.length,
    met: closed.length,
    onTime: reached.length,
    changed,
    pairs: example.edges.length,
    comparable: comparable.length,
    reversed,
    actual: sum(hours),
    target: example.minimum,
    deficit: Math.max(0, example.minimum - sum(hours)),
    band: workload.filter((h) => h >= 12 && h <= 18).length,
    balanced: workload.filter((h) => h >= 14 && h <= 16).length,
    absolute: sum(reference.map((h, i) => Math.abs(h - (workload[i] ?? 0)))),
    peak: Math.max(0, ...quant),
    stack: sum(quant.map((n) => Math.max(0, n - 1))),
    quant: sum(quant),
    missing: (plan.degree ?? [])
      .filter((r) => ["missing", "partial"].includes(r.state))
      .map((r) => r.key),
    gaps: plan.gaps.length,
    conditional: plan.picks.filter((p) => p.conditional || p.review.length)
      .length,
    limited: plan.limited,
    reconcile,
    duplicate,
    over: workload.filter((h) => h > (plan.options?.limit ?? 18)).length,
  };
}
export function summarize(rows) {
  const total = (k) => sum(rows.map((r) => r[k]));
  const n = rows.length,
    terms = 8 * n;
  const reversed = sum(rows.map((r) => r.reversed.length));
  return {
    programs: n,
    terms,
    milestones: total("milestones"),
    met: total("met"),
    onTime: total("onTime"),
    hitPct: ratio(total("met"), total("milestones")),
    onTimePct: ratio(total("onTime"), total("milestones")),
    pairs: total("pairs"),
    comparable: total("comparable"),
    reversed,
    orderedPct: ratio(total("comparable") - reversed, total("pairs")),
    common: total("overlap"),
    reference: total("referenceCourses"),
    commonPct: ratio(total("overlap"), total("referenceCourses")),
    withinOne: ratio(total("nearby"), total("referenceCourses")),
    averageLoadError: terms
      ? Math.round((total("absolute") * 100) / terms) / 100
      : null,
    inBandPct: ratio(total("band"), terms),
    typicalPct: ratio(total("balanced"), terms),
    credits: total("actual"),
    deficit: total("deficit"),
    atFloor: rows.filter((r) => !r.deficit).length,
    gaps: total("gaps"),
    issues: rows.filter((r) => r.gaps || r.missing.length).length,
    quantitative: total("quant"),
    stacked: total("stack"),
    peak: Math.max(0, ...rows.map((r) => r.peak)),
    over: total("over"),
    invalid: rows.filter((r) => !r.reconcile || r.duplicate).length,
  };
}
