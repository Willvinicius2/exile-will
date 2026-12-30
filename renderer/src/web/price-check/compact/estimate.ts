import type { ParsedItem } from "@/parser";
import { ItemCategory, ItemRarity } from "@/parser";
import {
  FilterTag,
  INTERNAL_TRADE_IDS,
  ItemFilters,
  StatFilter,
} from "../filters/interfaces";
import {
  createTradeRequest,
  PricingResult,
  tradeIdToQuery,
} from "../trade/pathofexile-trade";
import type { ModChoice } from "./types";

/** Listing counts below this are not enough to call it a market price. */
export const ENOUGH_LISTINGS = 3;
/**
 * Item properties worth searching by. Everything else (aps, crit, block...)
 * is already implied by these or by the modifiers.
 */
const KEY_PROPERTIES = new Set([
  "item.total_dps",
  "item.armour",
  "item.evasion_rating",
  "item.energy_shield",
  "item.runic_ward",
  "item.spirit",
]);

/** Rolls together with other modifiers and adds nothing to the price. */
const WORTHLESS_STAT = /light radius/i;

const isInternal = (stat: StatFilter) =>
  INTERNAL_TRADE_IDS.includes(stat.tradeId[0]);

export function splitStats(stats: StatFilter[]) {
  const required: StatFilter[] = [];
  const similar: StatFilter[] = [];

  for (const stat of stats) {
    if (stat.not || isInternal(stat)) {
      if (!stat.disabled || KEY_PROPERTIES.has(stat.tradeId[0])) {
        required.push({ ...stat, disabled: false });
      }
    } else if (
      !stat.hidden &&
      !WORTHLESS_STAT.test(stat.statRef) &&
      stat.tradeId.length > 0 &&
      stat.tag !== FilterTag.Augment &&
      stat.tag !== FilterTag.AddedAugment
    ) {
      similar.push({ ...stat, disabled: false });
    }
  }
  return { required, similar };
}

/** What the player can compare by, with the default choice already made. */
export function modChoices(
  stats: StatFilter[],
  compareMods: boolean,
): ModChoice[] {
  return stats.flatMap((stat) => {
    const enabled = compareMods || !stat.disabled;
    const { required, similar } = splitStats([stat]);
    return [
      ...required.map((stat) => ({ stat, enabled, isProperty: true })),
      ...similar.map((stat) => ({ stat, enabled, isProperty: false })),
    ];
  });
}

/**
 * How many modifiers have to match, first strict and then loose.
 * Five or six exact modifiers practically never match anything, so skip that.
 * Never more than two: the trade site allows 30 searches per 5 minutes, and
 * each one is another wait for the player. The price alone starts looser, so
 * one search is usually enough.
 */
export function matchSteps(
  total: number,
  purpose: "list" | "price" = "list",
): number[] {
  if (total === 0) return [0];
  const strict = total >= 5 ? total - 1 : total;
  const lowest = Math.max(1, Math.ceil(total / 2));
  const start =
    purpose === "price" && total > 2 ? Math.max(lowest, strict - 1) : strict;
  return start > lowest ? [start, lowest] : [start];
}

export function createSimilarRequest(
  filters: ItemFilters,
  stats: StatFilter[],
  item: ParsedItem,
  matching: number,
) {
  const { required, similar } = splitStats(stats);
  const body = createTradeRequest(filters, required, item);
  if (similar.length && matching > 0) {
    body.query.stats.push({
      type: "count",
      value: { min: matching },
      filters: similar.map((stat) => tradeIdToQuery(stat.tradeId[0], stat)),
    });
  }
  return body;
}

export function shouldCompareMods(item: ParsedItem): boolean {
  return (
    (item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare) &&
    !item.isUnidentified &&
    item.category !== ItemCategory.Map &&
    item.category !== ItemCategory.Tablet
  );
}

/** One price per seller, cheapest first, in divines. */
export function sellerPrices(
  listings: PricingResult[],
  toDivine: (currency: string, amount: number) => number | undefined,
): number[] {
  const bySeller = new Map<string, number>();
  for (const listing of listings) {
    if (listing.isMine || listing.gone) continue;
    const price = toDivine(listing.priceCurrency, listing.priceAmount);
    if (price === undefined || !(price > 0)) continue;
    const known = bySeller.get(listing.accountName);
    if (known === undefined || price < known) {
      bySeller.set(listing.accountName, price);
    }
  }
  return [...bySeller.values()].sort((a, b) => a - b);
}

/**
 * Listings far below their neighbours are usually bait, so they are dropped.
 * The rest gives a range from the cheapest to the middle of the first page.
 */
export function priceRange(
  sorted: number[],
): { min: number; max: number } | null {
  if (!sorted.length) return null;
  const median = (list: number[]) => list[Math.floor((list.length - 1) / 2)];

  let prices = sorted;
  if (sorted.length >= 4) {
    const floor = median(sorted) * 0.4;
    prices = sorted.filter((price) => price >= floor);
  }
  return { min: prices[0], max: median(prices) };
}
