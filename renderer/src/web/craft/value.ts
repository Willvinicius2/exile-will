import { computed, onScopeDispose, Ref, shallowRef, watch } from "vue";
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
 * have its modifiers. The same search as the price next to the mouse, for the
 * moment that the player asks for.
 */

const RANGE = /\((-?[\d.]+)-(-?[\d.]+)\)/g;

/** "+(85-99) to maximum Life" as the game writes it: "+92(85-99) to…" */
export function gameText({
  template,
  rolls,
  factor = 1,
}: Pick<SimMod, "template" | "rolls" | "factor">): string {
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

const isRune = ({ info }: ParsedModifier) =>
  info.type === ModifierType.Augment || info.type === ModifierType.AddedAugment;

function socketsOf(
  { augmentSockets }: ParsedItem,
  { sockets }: Sim,
): ParsedItem["augmentSockets"] {
  if (!augmentSockets || !sockets) return augmentSockets;
  const { augments } = sockets;
  return {
    ...augmentSockets,
    empty: augments.filter((augment) => !augment).length,
    current: augments.length,
    available: augments.filter((augment) => !augment?.bound).length,
    augments: [],
  };
}

function isSlotMod({ info }: ParsedModifier) {
  return (
    TAKES_A_SLOT.has(info.type) &&
    (info.generation === "prefix" || info.generation === "suffix")
  );
}

function readStats(
  mod: Pick<SimMod, "template" | "rolls" | "factor">,
  type: ModifierType,
  item: ParsedItem,
): ParsedStat[] {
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
  return stats;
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
  const stats = readStats(mod, type, item);
  return {
    info: { type, generation: mod.gen, tier: mod.tier, tags: [] },
    // the game wrote it in a way that only the whole item explains
    stats: stats.length || !written ? stats : written.stats,
  };
}

/** The item of the player as it is on the bench now. */
export function simToItem(item: ParsedItem, sim: Sim): ParsedItem {
  const written = item.newMods.filter(isSlotMod);
  let implicit = 0;
  const others = item.newMods.flatMap((mod) => {
    // the buyer puts other runes on it, so they are not compared
    if (isSlotMod(mod) || isRune(mod)) return [];
    if (mod.info.type !== ModifierType.Implicit) return mod;
    const stats = readStats(sim.implicits[implicit++], mod.info.type, item);
    return stats.length ? { ...mod, stats } : mod;
  });
  const newMods = [
    ...others,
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
    augmentSockets: socketsOf(item, sim),
    newMods,
    statsByType: sumStatsByModType(newMods),
    unknownModifiers: [],
  };
}

export interface ItemValue {
  /** "off" is before the player asks for it */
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
  const enabled = modChoices(stats, item).filter((choice) => choice.enabled);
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
    const request = createSimilarRequest(filters, step.stats, item, step);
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
    sim.implicits.map(gameText),
    sim.sockets?.augments.map((augment) => augment?.bound && augment.ref),
    sim.item.mods.map((mod) => [mod.kind, gameText(mod)]),
  ]);
}

/** A wait this short is done here, a longer one is shown to the player. */
const SHORT_WAIT_S = 10;
const NOT_ASKED: ItemValue = { state: "off" };

/**
 * The value of the item on the bench, only when the player asks: the limit of
 * the trade site is also what the price check has to use.
 * @param moments the item after each material, the last one is now
 */
export function useItemValue(
  item: Ref<ParsedItem | null>,
  moments: Ref<Sim[]>,
  estimate: (item: ParsedItem) => Promise<ItemValue> = estimateValue,
) {
  /** what was found for each moment, so undo doesn't need another search */
  const known = shallowRef(new Map<string, ItemValue>());
  const now = computed(() => moments.value.at(-1));

  /** seconds until the trade site takes another search */
  const wait = shallowRef(0);
  let timer: ReturnType<typeof setInterval> | undefined;
  function block(seconds: number) {
    clearInterval(timer);
    const until = Date.now() + seconds * 1000;
    wait.value = seconds;
    timer = setInterval(() => {
      wait.value = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (!wait.value) clearInterval(timer);
    }, 1000);
  }

  // another item can have the same modifiers
  watch(item, () => (known.value = new Map()), { flush: "sync" });
  onScopeDispose(() => clearInterval(timer));

  async function search() {
    const parsed = item.value;
    const sim = now.value;
    if (!parsed || !sim || sim.pending || wait.value) return;
    const key = keyOf(sim);
    const old = known.value.get(key);
    if (old?.state === "wait") return;

    const show = (found: ItemValue) => {
      if (item.value === parsed) {
        known.value = new Map(known.value).set(key, found);
      }
    };
    if (sim.closed === "destroyed") {
      return show({ state: "none", text: "O item foi destruído" });
    }
    if (sim.closed === "unique") {
      return show({ state: "none", text: "Virou único: veja o preço dele" });
    }
    show({ state: "wait" });
    const ask = async () => await estimate(simToItem(parsed, sim));
    try {
      try {
        show(await ask());
      } catch (e) {
        // the list or the price next to the mouse has just used the limit
        const seconds = secondsToWait(e);
        if (!seconds || seconds > SHORT_WAIT_S) throw e;
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        if (item.value === parsed) show(await ask());
      }
    } catch (e) {
      const seconds = secondsToWait(e);
      if (seconds) block(seconds);
      show(
        seconds
          ? (old ?? NOT_ASKED)
          : { state: "error", text: "O trade não respondeu" },
      );
    }
  }

  return {
    value: computed(
      () => (now.value && known.value.get(keyOf(now.value))) ?? NOT_ASKED,
    ),
    /** the last value that was found before the materials used since then */
    before: computed(() =>
      moments.value
        .slice(0, -1)
        .reverse()
        .map((sim) => known.value.get(keyOf(sim)))
        .find((found) => found?.state === "ok"),
    ),
    wait,
    search,
  };
}
