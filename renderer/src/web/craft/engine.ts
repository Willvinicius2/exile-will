/**
 * What a crafting item can add to an item, and how likely each modifier is.
 * Knows nothing about the screen, the prices or the language.
 */

export type Generation = "prefix" | "suffix";
export type Rarity = "Normal" | "Magic" | "Rare";

export interface CraftMod {
  id: string;
  domain: string;
  gen: Generation;
  /** the same modifier in every tier */
  type: string;
  /** an item can't have two modifiers of one group */
  groups: string[];
  level: number;
  tags: string[];
  /** the first tag that the item has decides the weight */
  spawn: Array<[tag: string, weight: number]>;
  /** tags that the item gets with this modifier */
  adds?: string[];
  en: string;
  pt: string;
}

export interface Pool {
  domain: string;
  tags: string[];
}

/** How often each modifier is picked. Without it, all are equally likely. */
export type WeightOf = (mod: CraftMod) => number;

export interface CurrentMod {
  gen: Generation;
  groups: string[];
  adds?: string[];
  isFractured: boolean;
  /** lowest one goes first with Omen of Whittling */
  level: number;
  /** what the modifier is about: life, fire, attack and so on */
  tags?: string[];
  isDesecrated?: boolean;
}

export interface CraftItem {
  pool: Pool;
  rarity: Rarity;
  itemLevel: number;
  mods: CurrentMod[];
  /** jewels have less room */
  maxPerSide: number;
}

export interface Step {
  /** lowest modifier level that the crafting item adds */
  minLevel?: number;
  only?: Generation;
  /** as many as possible go to this side, the others to the other one */
  fills?: Generation;
  /** only modifiers of a type that the item already has */
  sameType?: boolean;
  /** modifiers with this tag are more likely */
  boost?: { tag: string; factor: number };
  /** modifiers that are added, one after the other */
  adds: number;
  /** a random modifier is removed before adding */
  removes?: "any" | "lowest" | Generation;
  /** everything on the item goes away before adding */
  clears?: boolean;
  /** rarity after the crafting item is used */
  to: Rarity;
}

export interface Outcome {
  mod: CraftMod;
  /** 0 to 1 */
  chance: number;
}

export function slotsPerSide(
  item: Pick<CraftItem, "maxPerSide">,
  rarity: Rarity,
): number {
  if (rarity === "Normal") return 0;
  return rarity === "Magic" ? 1 : item.maxPerSide;
}

/** One liquid emotion gives a jewel more room on the other side. */
const MORE_ROOM = "MaxPrefixMaxSuffix";

export function slotsOf(
  item: Pick<CraftItem, "maxPerSide">,
  rarity: Rarity,
  mods: Array<Pick<CurrentMod, "gen" | "groups">>,
  gen: Generation,
): number {
  const more = mods.filter(
    (mod) => mod.gen !== gen && mod.groups.includes(MORE_ROOM),
  ).length;
  return slotsPerSide(item, rarity) + (rarity === "Rare" ? more : 0);
}

/** Tags that the game shows on the modifier, the others are for the engine. */
const TYPES = new Set(
  (
    "attribute life mana defences damage elemental fire cold lightning chaos " +
    "physical resistance attack caster speed critical minion ailment aura " +
    "curse gem charm"
  ).split(" "),
);

export function typesOf(mods: Array<Pick<CurrentMod, "tags">>): Set<string> {
  return new Set(
    mods.flatMap((mod) => (mod.tags ?? []).filter((tag) => TYPES.has(tag))),
  );
}

/** Without weights, or in the game files, 0 means that it never happens. */
export function canSpawn(
  mod: Pick<CraftMod, "domain" | "spawn">,
  domain: string,
  tags: ReadonlySet<string>,
) {
  if (mod.domain !== domain) return false;
  return (mod.spawn.find(([tag]) => tags.has(tag))?.[1] ?? 0) > 0;
}

/** Every modifier that fits on the item right now. */
export function eligibleMods(
  all: CraftMod[],
  item: Pick<CraftItem, "pool" | "itemLevel" | "maxPerSide">,
  current: CurrentMod[],
  step: Pick<Step, "minLevel" | "only" | "sameType" | "to">,
): CraftMod[] {
  const isOpen = (gen: Generation) =>
    (!step.only || step.only === gen) &&
    current.filter((mod) => mod.gen === gen).length <
      slotsOf(item, step.to, current, gen);
  const open = { prefix: isOpen("prefix"), suffix: isOpen("suffix") };
  const taken = new Set(current.flatMap((mod) => mod.groups));
  const tags = new Set([
    ...current.flatMap((mod) => mod.adds ?? []),
    ...item.pool.tags,
  ]);

  const types = step.sameType ? typesOf(current) : null;

  const possible = all.filter(
    (mod) =>
      open[mod.gen] &&
      mod.level <= item.itemLevel &&
      !mod.groups.some((group) => taken.has(group)) &&
      canSpawn(mod, item.pool.domain, tags) &&
      (!types || mod.tags.some((tag) => types.has(tag))),
  );
  const { minLevel } = step;
  if (!minLevel) return possible;

  // a modifier without any tier that high keeps its best one
  const best = new Map<string, number>();
  for (const mod of possible) {
    const key = familyKey(mod);
    best.set(key, Math.max(best.get(key) ?? 0, mod.level));
  }
  return possible.filter(
    (mod) => mod.level >= Math.min(minLevel, best.get(familyKey(mod))!),
  );
}

export function familyKey(mod: Pick<CraftMod, "gen" | "type">) {
  return `${mod.gen}:${mod.type}`;
}

/** Which modifiers can be removed. Each one is equally likely. */
export function removable(
  mods: CurrentMod[],
  removes: NonNullable<Step["removes"]>,
): CurrentMod[] {
  const loose = mods.filter((mod) => !mod.isFractured);
  if (removes === "any") return loose;
  if (removes === "lowest") {
    const lowest = Math.min(...loose.map((mod) => mod.level));
    return loose.filter((mod) => mod.level === lowest);
  }
  return loose.filter((mod) => mod.gen === removes);
}

/** The side of each modifier that a step adds, when it is not random. */
function sideOf(step: Step, item: CraftItem, n: number) {
  if (!step.fills) return step.only;
  if (n < item.maxPerSide) return step.fills;
  return step.fills === "prefix" ? "suffix" : "prefix";
}

/** Chance of each modifier that can be the next one on the item. */
export function addOne(
  all: CraftMod[],
  item: CraftItem,
  current: CurrentMod[],
  step: Step,
  weightOf: WeightOf,
): Outcome[] {
  const mods = eligibleMods(all, item, current, step);
  const { boost } = step;
  const weights = mods.map((mod) =>
    boost && mod.tags.includes(boost.tag)
      ? weightOf(mod) * boost.factor
      : weightOf(mod),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!total) return [];
  return mods
    .map((mod, i) => ({ mod, chance: weights[i] / total }))
    .filter(({ chance }) => chance > 0);
}

export const asCurrent = (mod: CraftMod): CurrentMod => ({
  gen: mod.gen,
  groups: mod.groups,
  adds: mod.adds,
  isFractured: false,
  level: mod.level,
  tags: mod.tags,
});

const SAMPLES = 3000;

/** The same item must always show the same numbers. */
export function seededRandom() {
  let state = 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Result {
  /**
   * The chance of each modifier to be on the item because of this step.
   * They add up to more than 1 when more than one modifier is added.
   */
  outcomes: Outcome[];
  /** chance that at least one of the added modifiers is a wanted one */
  wanted: number;
}

export function tryStep(
  all: CraftMod[],
  item: CraftItem,
  step: Step,
  weightOf: WeightOf,
  isWanted: (mod: CraftMod) => boolean,
): Result {
  const kept = step.clears
    ? item.mods.filter((mod) => mod.isFractured)
    : item.mods;
  const starts = step.removes
    ? removable(kept, step.removes).map((gone) =>
        kept.filter((mod) => mod !== gone),
      )
    : [kept];
  if (!starts.length) return { outcomes: [], wanted: 0 };

  let wanted = 0;
  const chances = new Map<CraftMod, number>();
  const count = (mod: CraftMod, chance: number) =>
    chances.set(mod, (chances.get(mod) ?? 0) + chance);

  if (step.adds <= 2) {
    for (const start of starts) {
      for (const first of addOne(all, item, start, step, weightOf)) {
        const chance = first.chance / starts.length;
        count(first.mod, chance);
        const isGood = isWanted(first.mod);
        if (isGood) wanted += chance;
        if (step.adds < 2) continue;
        const after = [...start, asCurrent(first.mod)];
        for (const second of addOne(all, item, after, step, weightOf)) {
          count(second.mod, chance * second.chance);
          if (!isGood && isWanted(second.mod)) wanted += chance * second.chance;
        }
      }
    }
  } else {
    // too many combinations to go through all of them
    const random = seededRandom();
    // what is left depends only on the groups, the sides and the added tags
    const cache = new Map<string, Outcome[]>();
    for (let i = 0; i < SAMPLES; i += 1) {
      let mods = starts[i % starts.length];
      let isGood = false;
      for (let n = 0; n < step.adds; n += 1) {
        const key = mods
          .map((mod) => `${mod.gen}${mod.groups}${mod.adds ?? ""}`)
          .sort()
          .join("|");
        let options = n < 2 ? cache.get(key) : undefined;
        if (!options) {
          const only = sideOf(step, item, n);
          options = addOne(all, item, mods, { ...step, only }, weightOf);
          if (n < 2) cache.set(key, options);
        }
        let left = random();
        const picked = options.find(({ chance }) => (left -= chance) <= 0);
        if (!picked) break;
        count(picked.mod, 1 / SAMPLES);
        isGood ||= isWanted(picked.mod);
        mods = [...mods, asCurrent(picked.mod)];
      }
      if (isGood) wanted += 1 / SAMPLES;
    }
  }
  return {
    outcomes: [...chances].map(([mod, chance]) => ({ mod, chance })),
    wanted,
  };
}

/** Uses a step once, as in the game. */
export function rollStep(
  all: CraftMod[],
  item: CraftItem,
  step: Step,
  weightOf: WeightOf,
  random: () => number,
): { removed: CurrentMod[]; added: CraftMod[] } {
  let mods = step.clears
    ? item.mods.filter((mod) => mod.isFractured)
    : item.mods;
  if (step.removes) {
    const gone = pick(removable(mods, step.removes), random);
    mods = mods.filter((mod) => mod !== gone);
  }
  const removed = item.mods.filter((mod) => !mods.includes(mod));
  const added: CraftMod[] = [];
  for (let n = 0; n < step.adds; n += 1) {
    const only = sideOf(step, item, n);
    const next = pickByChance(
      addOne(all, item, mods, { ...step, only }, weightOf),
      random,
    );
    if (!next) break;
    added.push(next);
    mods = [...mods, asCurrent(next)];
  }
  return { removed, added };
}

export function pick<T>(list: T[], random: () => number): T | undefined {
  return list[Math.floor(random() * list.length)];
}

export function pickByChance(outcomes: Outcome[], random: () => number) {
  let left = random();
  return (
    outcomes.find(({ chance }) => (left -= chance) < 0) ?? outcomes.at(-1)
  )?.mod;
}
