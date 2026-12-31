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

/** With fewer than this the list goes on with the less similar ones. */
export const ENOUGH_LISTINGS = 10;
/**
 * Without a login the trade site refuses "at least X of Y" for more modifiers
 * than this, whatever the X. Asking for all of them has no such limit.
 */
export const MAX_COUNTED = 4;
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

/** What moves the price of most items, the rest is only nice to have. */
const VALUABLE_STAT =
  /\blife\b(?!.*(regen|leech|flask))|energy shield|spirit|level of|movement speed|critical|(attack|cast) speed|(increased|adds|gain|deals?) .*damage|rarity/i;
const USEFUL_STAT = /resistance|penetrat|armour|evasion|accuracy|mana/i;

function importance({ statRef }: StatFilter) {
  if (VALUABLE_STAT.test(statRef)) return 2;
  return USEFUL_STAT.test(statRef) ? 1 : 0;
}

/** The ones to compare by when the trade site doesn't take them all. */
export function mostImportant(stats: StatFilter[]): StatFilter[] {
  const best = [...stats]
    .sort((a, b) => importance(b) - importance(a))
    .slice(0, MAX_COUNTED);
  return stats.filter((stat) => best.includes(stat));
}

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
  const choices = stats.flatMap((stat) => {
    const enabled = compareMods || !stat.disabled;
    const { required, similar } = splitStats([stat]);
    return [
      ...required.map((stat) => ({ stat, enabled, isProperty: true })),
      ...similar.map((stat) => ({ stat, enabled, isProperty: false })),
    ].map((choice) => ({ ...choice, firstMin: choice.stat.roll?.min }));
  });
  if (compareMods) {
    const mods = choices.filter((c) => !c.isProperty).map((c) => c.stat);
    const best = mostImportant(mods);
    for (const choice of choices) {
      choice.enabled = choice.isProperty || best.includes(choice.stat);
    }
  }
  return choices;
}

/** How many modifiers have to match at first. The price alone starts looser. */
export function firstMatching(total: number, purpose: "list" | "price") {
  return purpose === "price" && total > 2 ? total - 1 : total;
}

export interface SearchStep {
  stats: StatFilter[];
  matching: number;
}

/**
 * First strict and then loose. Never more than two: the trade site allows 30
 * searches per 5 minutes, and each one is another wait for the player.
 */
export function searchSteps(
  properties: StatFilter[],
  mods: StatFilter[],
  needed: number,
): SearchStep[] {
  if (mods.length > MAX_COUNTED) {
    const best = mostImportant(mods);
    return [
      { stats: [...properties, ...mods], matching: mods.length },
      { stats: [...properties, ...best], matching: MAX_COUNTED - 1 },
    ];
  }
  const stats = [...properties, ...mods];
  const strict = { stats, matching: needed };
  const lowest = Math.ceil(mods.length / 2);
  return needed > lowest ? [strict, { stats, matching: lowest }] : [strict];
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
    const filters = similar.map((s) => tradeIdToQuery(s.tradeId[0], s));
    body.query.stats.push(
      matching >= similar.length
        ? { type: "and", filters }
        : { type: "count", value: { min: matching }, filters },
    );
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
