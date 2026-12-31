import type { CraftMod, Generation, Pool, WeightOf } from "./engine";

/** One modifier that an essence can put on the item. */
export interface EssenceMod {
  gen: Generation;
  groups: string[];
  level: number;
  tags: string[];
  /** goes on a Rare item, in place of a random modifier */
  removes?: true;
  en: string;
  pt: string;
}

/** Estimates from PoE2DB, the game files don't have them. */
export interface Estimates {
  /** page of the site for each one of `CraftData.pools` */
  pools: Array<string | null>;
  /** a number, or one for each page when they are different */
  weights: Record<string, number | Record<string, number>>;
  essences: Record<string, Record<string, EssenceMod[]>>;
}

/** A corrupted enchantment, `CorruptionUpgrade…` are the improved ones. */
export type CraftEnchant = Omit<CraftMod, "gen">;

export interface CraftData {
  /** version of the game that the data comes from */
  game: string;
  pools: Pool[];
  /** English name of the base -> index in `pools` */
  bases: Record<string, number>;
  mods: CraftMod[];
  enchants: CraftEnchant[];
  estimates?: Estimates;
}

let loading: Promise<CraftData> | undefined;

async function readJson<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${name}`);
  return await response.json();
}

/** Only read from the disk when the player opens the craft screen. */
export async function loadCraftData(): Promise<CraftData> {
  loading ??= Promise.all([
    readJson<
      Omit<CraftData, "mods" | "enchants"> & {
        mods: Record<string, Omit<CraftMod, "id">>;
        enchants: Record<string, Omit<CraftEnchant, "id">>;
      }
    >("craft.json"),
    // the screen still works without them
    readJson<Estimates>("craft-poe2db.json").catch(() => undefined),
  ]).then(([raw, estimates]) => ({
    ...raw,
    mods: Object.entries(raw.mods).map(([id, mod]) => ({ ...mod, id })),
    enchants: Object.entries(raw.enchants).map(([id, mod]) => ({ ...mod, id })),
    estimates,
  }));
  try {
    return await loading;
  } catch (e) {
    loading = undefined;
    throw e;
  }
}

function pageOf(data: CraftData, pool: Pool): string | null {
  return data.estimates?.pools[data.pools.indexOf(pool)] ?? null;
}

/** Null when there is no estimate for this kind of item. */
export function weightsFor(data: CraftData, pool: Pool): WeightOf | null {
  const page = pageOf(data, pool);
  if (!page) return null;
  const { weights } = data.estimates!;
  const find = (id: string) => {
    const weight = weights[id];
    return typeof weight === "object" ? weight[page] : weight;
  };
  // the few that the site doesn't have count as rare ones
  const rarest = data.mods.reduce((least, { id }) => {
    const weight = find(id);
    return weight ? Math.min(least, weight) : least;
  }, 1000);
  return ({ id }) => find(id) ?? rarest;
}

export function essencesOf(
  data: CraftData,
  pool: Pool,
): Record<string, EssenceMod[]> {
  const page = pageOf(data, pool);
  return (page && data.estimates!.essences[page]) || {};
}
