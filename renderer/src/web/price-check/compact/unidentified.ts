import { BaseType, ITEMS_ITERATOR, TRADE_UNIQUES_BY_BASE } from "@/assets/data";
import { ItemRarity, ParsedItem } from "@/parser";
import type { ItemFilters } from "../filters/interfaces";

const isUnknownUnique = (item: ParsedItem) =>
  item.rarity === ItemRarity.Unique && item.isUnidentified && !item.info.unique;

/**
 * Every unique that the base type can turn out to be. The trade site is asked
 * too, because it has the new ones before our list does.
 */
export function possibleUniques(item: ParsedItem): BaseType[] {
  if (!isUnknownUnique(item)) return [];
  const { refName, name } = item.info;
  const possible: BaseType[] = [];
  for (const match of ITEMS_ITERATOR(JSON.stringify(refName))) {
    if (match.namespace !== "UNIQUE" || match.unique?.base !== refName) {
      continue;
    }
    // some entries of the list came without a name
    if (!match.name || possible.some((u) => u.refName === match.refName)) {
      continue;
    }
    possible.push(match);
  }
  for (const unique of TRADE_UNIQUES_BY_BASE(name)) {
    if (possible.some((u) => u.name === unique || u.refName === unique)) {
      continue;
    }
    possible.push({
      name: unique,
      refName: unique,
      namespace: "UNIQUE",
      icon: "%NOT_FOUND%",
      tags: [],
      unique: { base: refName },
    });
  }
  return possible;
}

/** With a single possibility there is nothing left to identify. */
export function resolveUnidentified(item: ParsedItem): ParsedItem {
  const possible = possibleUniques(item);
  return possible.length === 1 ? { ...item, info: possible[0] } : item;
}

/**
 * What to search for, from strict to loose, at most two searches.
 * An unidentified item is only worth as much as other unidentified ones,
 * unless it is already known what it will be.
 */
export function unidentifiedSteps(
  item: ParsedItem,
  filters: ItemFilters,
): ItemFilters[] {
  if (!item.isUnidentified) return [filters];

  const strict: ItemFilters = {
    ...filters,
    unidentified: { value: true, disabled: false },
  };
  if (item.rarity === ItemRarity.Unique) {
    strict.unidentifiedTier = undefined;
    if (!item.info.unique) return [strict];
    return [strict, { ...strict, unidentified: undefined }];
  }
  if (item.rarity === ItemRarity.Rare) {
    strict.rarity = { value: "rare", disabled: false };
  }
  if (!strict.itemLevel && !strict.unidentifiedTier) return [strict];
  return [
    strict,
    { ...strict, itemLevel: undefined, unidentifiedTier: undefined },
  ];
}
