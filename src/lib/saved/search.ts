import { createLocalTextIndex } from "../search/local-text.ts";
import {
  itemKey,
  itemTitle,
  itemContext,
  type ExchangeItem,
} from "./exchange.ts";
type Collection = {
  name: string;
  tags: readonly string[];
  members: readonly string[];
};
/** Build once per workspace snapshot. Private favorites never enter a server index. */
export function createSavedSearchIndex(
  items: readonly ExchangeItem[],
  collections: readonly Collection[],
) {
  const labels = new Map<string, string[]>();
  for (const collection of collections) {
    const values = [collection.name, ...collection.tags];
    for (const member of collection.members) {
      const current = labels.get(member) ?? [];
      current.push(...values);
      labels.set(member, current);
    }
  }
  return createLocalTextIndex(items, (item) => [
    itemTitle(item),
    itemContext(item),
    ...(labels.get(itemKey(item)) ?? []),
  ]);
}
