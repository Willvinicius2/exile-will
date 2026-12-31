import { onUnmounted, Ref, shallowRef, watch } from "vue";
import type { ItemRarity, ParsedItem } from "@/parser";
import { ModifierType, sumStatsByModType } from "@/parser/modifiers";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";
import {
  linesToStatStrings,
  ParsedStat,
  tryParseTranslation,
} from "@/parser/stat-translations";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { usePoeninja } from "@/web/background/Prices";
import {
  createSimilarRequest,
  firstMatching,
  modChoices,
  priceRange,
  roomForMods,
  searchSteps,
  sellerPrices,
} from "@/web/price-check/compact/estimate";
import {
  isForSale,
  itemPreset,
  toDivine,
  waitForPrices,
} from "@/web/price-check/compact/market";
import {
  requestResults,
  requestTradeResultList,
} from "@/web/price-check/trade/pathofexile-trade";
import { TAKES_A_SLOT } from "./item";
import type { Sim, SimMod } from "./simulate";

/**
 * What the item on the bench is worth: the price of the ones for sale that
 * have its modifiers. The same search as the price next to the mouse, made
 * again after each material, so one moment can be compared with another.
 */

const RANGE = /\((-?[\d.]+)-(-?[\d.]+)\)/g;

/** "+(85-99) to maximum Life" as the game writes it: "+92(85-99) to…" */
export function gameText({ template, rolls, factor = 1 }: SimMod): string {
  let i = 0;
  return template.replace(RANGE, (range: string, from: string, to: string) => {
    const digits = Math.max(
      ...[from, to].map((number) => number.split(".")[1]?.length ?? 0),
    );
    const value = (+from + (+to - +from) * (rolls[i++] ?? 0.5)) * factor;
    return `${+value.toFixed(digits)}${range}`;
  });
}

const TYPES: Partial<Record<NonNullable<SimMod["kind"]>, ModifierType>> = {
  fractured: ModifierType.Fractured,
  desecrated: ModifierType.Desecrated,
  crafted: ModifierType.Crafted,
};

/**
 * Damage, armour and so on change with the modifiers of the item itself, and
 * what they would be is not known. Without them the search compares by those
 * modifiers, in every moment, so the values can be compared with each other.
 */
const NO_PROPERTIES: Partial<ParsedItem> = {
  armourAR: undefined,
  armourEV: undefined,
  armourES: undefined,
  armourRW: undefined,
  armourBLOCK: undefined,
  basePercentile: undefined,
  weaponCRIT: undefined,
  weaponAS: undefined,
  weaponPHYSICAL: undefined,
  weaponELEMENTAL: undefined,
  weaponFIRE: undefined,
  weaponCOLD: undefined,
  weaponLIGHTNING: undefined,
  weaponCHAOS: undefined,
  weaponSPIRIT: undefined,
};

function isSlotMod({ info }: ParsedModifier) {
  return (
    TAKES_A_SLOT.has(info.type) &&
    (info.generation === "prefix" || info.generation === "suffix")
  );
}

function readMod(
  mod: SimMod,
  item: ParsedItem,
  written?: ParsedModifier,
): ParsedModifier {
  const type =
    (mod.kind && TYPES[mod.kind]) ??
    written?.info.type ??
    ModifierType.Explicit;
  const stats: ParsedStat[] = [];
  const strings = linesToStatStrings(gameText(mod).split("\n"));
  let next = strings.next();
  while (!next.done) {
    const stat = tryParseTranslation(next.value, type, {
      itemCategory: item.category,
      itemRarity: item.rarity,
      refName: item.info.refName,
    });
    if (stat) stats.push(stat);
    next = strings.next(stat !== undefined);
  }
  return {
    info: { type, generation: mod.gen, tier: mod.tier, tags: [] },
    // the game wrote it in a way that only the whole item explains
    stats: stats.length || !written ? stats : written.stats,
  };
}

/** The item of the player as it is on the bench now. */
export function simToItem(item: ParsedItem, sim: Sim): ParsedItem {
  const written = item.newMods.filter(isSlotMod);
  const newMods = [
    ...item.newMods.filter((mod) => !isSlotMod(mod)),
    ...sim.item.mods.map((mod) => {
      const idx = /^item(\d+)$/.exec(mod.uid)?.[1];
      return readMod(mod, item, idx ? written[+idx] : undefined);
    }),
  ];
  return {
    ...item,
    ...NO_PROPERTIES,
    rarity: sim.item.rarity as string as ItemRarity,
    isCorrupted:
      sim.closed === "corrupted" ? (item.isCorrupted ?? {}) : item.isCorrupted,
    isSanctified: sim.closed === "sanctified" || item.isSanctified,
    isFractured:
      newMods.some(({ info }) => info.type === ModifierType.Fractured) ||
      undefined,
    newMods,
    statsByType: sumStatsByModType(newMods),
    unknownModifiers: [],
  };
}

export interface ItemValue {
  /** "off" is before the first search and when it is paused */
  state: "off" | "wait" | "ok" | "none" | "error";
  /** in divines, from the cheapest to the middle of the listings */
  range?: { min: number; max: number };
  /** similar ones for sale, "100+" when the trade site stops counting */
  count?: string;
  /** only some of the modifiers had to match */
  isLoose?: boolean;
  /** why there is no value, in words for the player */
  text?: string;
}

/** The trade site sends the details of 10 listings at a time. */
const PAGE = 10;

function secondsToWait(error: unknown): number {
  return Number(/Retry after (\d+)/.exec((error as Error).message)?.[1] ?? 0);
}

/** One or two searches on the trade site. */
export async function estimateValue(item: ParsedItem): Promise<ItemValue> {
  const leagues = useLeagues();
  if (!leagues.selectedId.value) await leagues.load();
  const league = leagues.selectedId.value;
  if (!league) return { state: "error", text: "Sem conexão com o trade" };

  const { filters, stats } = itemPreset(item);
  const enabled = modChoices(stats, true).filter((choice) => choice.enabled);
  const properties = enabled.filter((c) => c.isProperty).map((c) => c.stat);
  const mods = enabled.filter((c) => !c.isProperty).map((c) => c.stat);
  if (!mods.length) {
    return { state: "none", text: "Sem modificador para comparar" };
  }

  const steps = searchSteps(
    properties,
    mods,
    firstMatching(mods.length, "price"),
    roomForMods(filters, properties, item),
  );
  await waitForPrices();
  for (const step of steps) {
    const request = createSimilarRequest(
      filters,
      step.stats,
      item,
      step.matching,
    );
    const found = await requestTradeResultList(request, league);
    if (!found.result.length) continue;
    const listings = await requestResults(
      found.id,
      found.result.slice(0, PAGE),
      { accountName: AppConfig().accountName },
    );
    const range = priceRange(
      sellerPrices(listings.filter(isForSale), toDivine),
    );
    if (!range) continue;
    return {
      state: "ok",
      range,
      count: `${found.total}${found.inexact ? "+" : ""}`,
      isLoose: step !== steps[0],
    };
  }
  return { state: "none", text: "Nenhum parecido à venda" };
}

/** What makes two moments of the bench the same item for the trade site. */
function keyOf(sim: Sim) {
  return JSON.stringify([
    sim.item.rarity,
    sim.closed,
    sim.item.mods.map((mod) => [mod.kind, gameText(mod)]),
  ]);
}

/** Time to use more than one material before the trade site is asked. */
const SETTLE_MS = 1500;
/** A wait this short is done here, a longer one is left to the player. */
const SHORT_WAIT_S = 10;
/** The limit of the trade site is also what the price check has to use. */
const SEARCHES = [
  { max: 5, seconds: 60 },
  { max: 12, seconds: 300 },
];

/**
 * Follows the item on the bench. `first` is the item before any material.
 * @param isOn false while nobody looks at the bench
 */
export function useItemValue(
  item: Ref<ParsedItem | null>,
  now: Ref<Sim | null>,
  start: Ref<Sim | null>,
  isOn: () => boolean,
) {
  const value = shallowRef<ItemValue>({ state: "off" });
  const first = shallowRef<ItemValue>({ state: "off" });
  const known = new Map<string, ItemValue>();
  const started: number[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let turn = 0;

  function hasBudget() {
    const time = Date.now();
    return SEARCHES.every(
      ({ max, seconds }) =>
        started.filter((at) => time - at < seconds * 1000).length < max,
    );
  }

  async function estimate(sim: Sim, isAsked: boolean) {
    const parsed = item.value;
    if (!parsed) return;
    const key = keyOf(sim);
    const id = (turn += 1);
    const show = (found: ItemValue) => {
      if (start.value && keyOf(start.value) === key) first.value = found;
      if (id === turn) value.value = found;
    };

    const before = known.get(key);
    if (before) return show(before);
    if (sim.closed === "destroyed") {
      return show({ state: "none", text: "O item foi destruído" });
    }
    if (!isAsked && !hasBudget()) {
      return show({ state: "off", text: "Muitas buscas seguidas" });
    }
    show({ state: "wait" });
    started.push(Date.now());
    const search = async () => await estimateValue(simToItem(parsed, sim));
    try {
      let found: ItemValue;
      try {
        found = await search();
      } catch (e) {
        // the list or the price next to the mouse has just used the limit
        const seconds = secondsToWait(e);
        if (!seconds || seconds > SHORT_WAIT_S || id !== turn) throw e;
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        if (id !== turn) return;
        found = await search();
      }
      known.set(key, found);
      show(found);
    } catch (e) {
      const seconds = secondsToWait(e);
      show(
        seconds
          ? { state: "off", text: `Limite do trade, espere ${seconds} s` }
          : { state: "error", text: "O trade não respondeu" },
      );
    }
  }

  function settle(delay: number) {
    clearTimeout(timer);
    const sim = now.value;
    if (!sim || !isOn() || sim.pending) return;
    const before = known.get(keyOf(sim));
    if (before) {
      turn += 1;
      value.value = before;
      return;
    }
    // the value on screen is of the item before the last material
    turn += 1;
    value.value = { state: "wait" };
    timer = setTimeout(() => {
      estimate(sim, false);
    }, delay);
  }

  watch(
    // the bench can get the item a moment before it is on screen
    [item, now, isOn],
    ([parsed], [before]) => {
      if (parsed !== before) {
        known.clear();
        first.value = { state: "off" };
        value.value = { state: "off" };
      }
      // a new item was not seen yet, so there is nothing to wait for
      settle(parsed !== before ? SETTLE_MS / 3 : SETTLE_MS);
    },
    { flush: "post" },
  );
  settle(SETTLE_MS / 3);

  onUnmounted(() => {
    clearTimeout(timer);
    turn += 1;
  });

  return {
    value,
    first,
    /** the player asked for it, so it does not wait or count the searches */
    refresh() {
      clearTimeout(timer);
      const sim = now.value;
      if (!sim || sim.pending) return;
      known.delete(keyOf(sim));
      estimate(sim, true);
    },
    /** in the currency that reads best */
    priceOf: (found: ItemValue) =>
      found.range &&
      usePoeninja().autoCurrency([found.range.min, found.range.max]),
  };
}
