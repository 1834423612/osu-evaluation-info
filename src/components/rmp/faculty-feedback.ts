/** RMP's profile-level aggregate fields are untyped JSON. A missing bin is not a recorded zero. */
export function profileDistribution(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const bins: { score: number; count: number }[] = [];
  for (let score = 5; score >= 1; score--) {
    const count = (input as Record<string, unknown>)[`r${score}`];
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0)
      return null;
    bins.push({ score, count });
  }
  const total = bins.reduce((sum, item) => sum + item.count, 0);
  return total > 0 ? { bins, total } : null;
}

export function profileTags(input: unknown) {
  const tags = new Map<string, number>();
  if (Array.isArray(input))
    for (const item of input) {
      const name = typeof item?.tagName === "string" ? item.tagName.trim() : "";
      const count = item?.tagCount;
      if (!name || !Number.isSafeInteger(count) || count < 1) continue;
      tags.set(name, Math.max(tags.get(name) ?? 0, count));
    }
  return Array.from(tags, ([tag, count]) => ({ tag, count })).sort(
    (a, b) => b.count - a.count,
  );
}
