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
import { emptyMods, emptyQuery, emptyStat, isEmptyStat } from "./empty";
import type { ModChoice } from "./types";

/** With fewer than this the list goes on with the less similar ones. */
export const ENOUGH_LISTINGS = 10;
/** How many modifiers are compared before the player chooses. */
export const FIRST_COMPARED = 4;
/**
 * Without a login the trade site refuses a search that costs more than this.
 * Measured on the real site on 31 Dec 2026: 100 is answered and 105 is not.
 */
export const MAX_COMPLEXITY = 100;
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

/** The ones to compare by when there is no room for all of them. */
export function mostImportant(
  stats: StatFilter[],
  count = FIRST_COMPARED,
): StatFilter[] {
  if (stats.length <= count) return stats;
  const best = [...stats]
    .sort((a, b) => importance(b) - importance(a))
    .slice(0, Math.max(0, count));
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
export function modChoices(stats: StatFilter[], item: ParsedItem): ModChoice[] {
  const compareMods = shouldCompareMods(item);
  // the preset has its own line, that is off and only looks at one side
  const known = stats.filter((stat) => !isEmptyStat(stat));
  const empty = compareMods && emptyMods(item, known);
  const choices: ModChoice[] = known.flatMap((stat) => {
    const enabled = compareMods || !stat.disabled;
    const { required, similar } = splitStats([stat]);
    return [
      ...required.map((stat) => ({ stat, enabled, isProperty: true })),
      ...similar.map((stat) => ({ stat, enabled, isProperty: false })),
    ].map((choice) => ({ ...choice, firstMin: choice.stat.roll?.min }));
  });
  if (compareMods) {
    const mods = choices.filter((c) => !c.isProperty).map((c) => c.stat);
    const best = mostImportant(mods, FIRST_COMPARED);
    for (const choice of choices) {
      choice.enabled = choice.isProperty || best.includes(choice.stat);
    }
  }
  if (empty) {
    const stat = emptyStat(empty);
    choices.unshift({ stat, enabled: true, isProperty: true, empty });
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
  /** the empty modifiers can be on the other side of the item */
  anySide?: boolean;
}

type TradeRequest = ReturnType<typeof createTradeRequest>;

/**
 * What the trade site charges for a search. Worked out from its answers:
 * 20 for any search, 5 for the name and 5 for the base type, 5 for each group
 * of filters or of modifiers and 5 for each line in it, and 5 more for a group
 * of "at least X of them". The values and the kind of listing cost nothing.
 */
export function complexityOf({ query }: TradeRequest): number {
  let total = 20 + (query.name ? 5 : 0) + (query.type ? 5 : 0);
  for (const group of Object.values(query.filters)) {
    total += 5 + 5 * Object.keys(group.filters).length;
  }
  for (const group of query.stats) {
    const lines = group.filters.filter((filter) => !filter.disabled).length;
    total += 5 + (group.type === "count" ? 5 : 0) + 5 * lines;
  }
  return total;
}

/**
 * What only narrows the search a little, the least missed one first.
 * "not" stands for the modifiers that the item must not have.
 */
const OPTIONAL: Array<[group: string, filter: string] | "not"> = [
  ["misc_filters", "sanctified"],
  ["misc_filters", "mirrored"],
  ["equipment_filters", "rune_sockets"],
  ["trade_filters", "collapse"],
  "not",
  ["misc_filters", "fractured_item"],
  ["misc_filters", "corrupted"],
  ["misc_filters", "twice_corrupted"],
  ["type_filters", "quality"],
  ["type_filters", "ilvl"],
  ["req_filters", "lvl"],
];

type FilterGroups = Record<string, { filters: Record<string, unknown> }>;

/** A group of filters with nothing in it would still cost 5. */
function withoutFilter(groups: FilterGroups, groupId: string, id: string) {
  const left = Object.entries(groups).map(([name, group]) => {
    if (name !== groupId) return [name, group] as const;
    const filters = Object.entries(group.filters).filter(([key]) => key !== id);
    return [name, { ...group, filters: Object.fromEntries(filters) }] as const;
  });
  return Object.fromEntries(
    left.filter(([, group]) => Object.keys(group.filters).length),
  );
}

/**
 * Lets go of what matters less until the trade site takes the search.
 * @param extra what is going to be added to the search after this
 * @returns false when it is still too much
 */
function makeRoom(body: TradeRequest, extra = 0): boolean {
  const { query } = body;
  const fits = () => complexityOf(body) + extra <= MAX_COMPLEXITY;

  // the same items are found with or without these
  query.stats = query.stats.filter(
    (group) => !group.disabled && group.filters.some((f) => !f.disabled),
  );

  for (const optional of OPTIONAL) {
    if (fits()) break;
    if (optional === "not") {
      query.stats = query.stats.filter((group) => group.type !== "not");
    } else {
      query.filters = withoutFilter(query.filters, ...optional);
    }
  }
  return fits();
}

/** The search before the modifiers of the item are added to it. */
function requestWithout(
  filters: ItemFilters,
  properties: StatFilter[],
  item: ParsedItem,
  anySide = false,
): TradeRequest {
  const empty = properties.find(isEmptyStat);
  const others = properties.filter((stat) => stat !== empty);
  const body = createTradeRequest(filters, others, item);
  if (empty) body.query.stats.push(emptyQuery(empty, anySide));
  return body;
}

/** How many modifiers the trade site takes together with these properties. */
export function roomForMods(
  filters: ItemFilters,
  properties: StatFilter[],
  item: ParsedItem,
): { all: number; counted: number } {
  const body = requestWithout(filters, properties, item);
  makeRoom(body, Infinity);
  // a group costs 5, and 5 more when only some of its lines have to match
  const all = Math.floor((MAX_COMPLEXITY - complexityOf(body) - 5) / 5);
  return { all: Math.max(0, all), counted: Math.max(0, all - 1) };
}

/**
 * First strict and then loose. Never more than two: the trade site allows 30
 * searches per 5 minutes, and each one is another wait for the player.
 * @param room how many modifiers fit in one search
 */
export function searchSteps(
  properties: StatFilter[],
  mods: StatFilter[],
  needed: number,
  room = { all: Infinity, counted: Infinity },
): SearchStep[] {
  const wantsAll = needed >= mods.length;
  const compared = mostImportant(mods, wantsAll ? room.all : room.counted);
  const strict = {
    stats: [...properties, ...compared],
    matching: wantsAll ? compared.length : Math.min(needed, compared.length),
  };
  const counted = mostImportant(mods, room.counted);
  const lowest = Math.ceil(counted.length / 2);
  const anySide = properties.some(isEmptyStat) || undefined;
  if (strict.matching <= lowest) {
    return anySide ? [strict, { ...strict, anySide }] : [strict];
  }
  return [
    strict,
    { stats: [...properties, ...counted], matching: lowest, anySide },
  ];
}

export function createSimilarRequest(
  filters: ItemFilters,
  stats: StatFilter[],
  item: ParsedItem,
  { matching, anySide }: Omit<SearchStep, "stats">,
) {
  const { required, similar } = splitStats(stats);
  const body = requestWithout(filters, required, item, anySide);
  if (similar.length && matching > 0) {
    const filters = similar.map((s) => tradeIdToQuery(s.tradeId[0], s));
    body.query.stats.push(
      matching >= similar.length
        ? { type: "and", filters }
        : { type: "count", value: { min: matching }, filters },
    );
  }
  makeRoom(body);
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
