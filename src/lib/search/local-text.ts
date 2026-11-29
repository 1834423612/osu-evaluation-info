/** Small device/public-release corpora stay local. Cache field normalization
 * rather than rebuilding strings and traversing memberships on every keypress. */
export function normalizeLocalSearchText(value: string) {
  return value
    .normalize("NFKC")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
export function createLocalTextIndex<T>(
  items: readonly T[],
  fields: (item: T) => readonly string[],
) {
  const entries = items.map((item, order) => {
    const normalized = fields(item).map(normalizeLocalSearchText),
      text = normalized.join(" ");
    return {
      item,
      order,
      title: normalized[0] ?? "",
      text,
      compact: text.replace(/\s/g, ""),
    };
  });
  return {
    search(query: string): T[] {
      const wanted = normalizeLocalSearchText(query),
        words = [...new Set(wanted.split(" ").filter(Boolean))];
      if (!words.length) return [...items];
      return entries
        .flatMap((entry) => {
          if (
            !words.every(
              (word) =>
                entry.text.includes(word) ||
                (/^[a-z]{2,20}\d{3,5}(?:\.\d{1,3})?[a-z]{0,2}$/.test(word) &&
                  entry.compact.includes(word)),
            )
          )
            return [];
          const titleWords = words.filter((word) =>
            entry.title.includes(word),
          ).length;
          const score =
            entry.title === wanted
              ? 1000
              : entry.title.startsWith(wanted)
                ? 800
                : titleWords === words.length
                  ? 600
                  : titleWords
                    ? 200 + Math.min(titleWords, 12) * 20
                    : entry.text.includes(wanted)
                      ? 100
                      : 50;
          return [{ ...entry, score }];
        })
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .map((entry) => entry.item);
    },
  };
}
