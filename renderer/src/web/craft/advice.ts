import {
  CraftItem,
  CraftMod,
  familyKey,
  Generation,
  Outcome,
  Result,
  Step,
  tryStep,
  WeightOf,
} from "./engine";
import type { EssenceMod } from "./data";
import { CraftCurrency, CURRENCIES, Omen, omensFor } from "./currencies";

/** A modifier with all of its tiers, the best one first. */
export interface Family {
  key: string;
  gen: Generation;
  chance: number;
  /** the best tier that can come */
  best: CraftMod;
  tiers: Array<{ tier: number; mod: CraftMod; chance: number }>;
}

export const GOOD_TIERS = 3;

/** What most players look for, until this player marks something else. */
const USUALLY_WANTED = [
  /^IncreasedLife$/,
  /^(Fire|Cold|Lightning|Chaos)Resistance$/,
  /^AllResistances$/,
  /^(Fire|Cold|Lightning)AndChaosDamageResistance$/,
  /^MovementVelocity$/,
  /^BaseSpirit$/,
  /^LocalIncreasedSpiritPercent$/,
  /SkillGemLevel(Weapon)?$/,
  /^ItemFoundRarityIncrease/,
  /CriticalStrike(Chance|Multiplier)$/,
  /^(Local)?Increased(AttackSpeed|CastSpeed)$/,
  /^LocalPhysicalDamage(Percent)?$/,
  /^LocalIncreasedPhysicalDamagePercentAndAccuracyRating$/,
  /^Local(Fire|Cold|Lightning)Damage$/,
  /^(Spell|WandMoreSpell|StaffMoreSpell|FocusMoreSpell)Damage$/,
  /^LocalEnergyShield(Percent)?$/,
  /^Local(PhysicalDamageReduction|EvasionRatingIncrease)/,
  /^Local(Armour|Evasion)And(Evasion|EnergyShield)$/,
  /^(GlobalEnergyShieldPercent|EnergyShield)$/,
  /^DamageGainedAs/,
  /^Additional(Ammo|Arrow)/,
];

export function isUsuallyWanted(mod: CraftMod) {
  return USUALLY_WANTED.some((type) => type.test(mod.type));
}

/** Tiers are counted from the best one in the game, not on this item. */
export function tierNumbers(pool: CraftMod[]): Map<CraftMod, number> {
  const tiers = new Map<CraftMod, number>();
  for (const mods of groupBy(pool, familyKey).values()) {
    mods
      .sort((a, b) => b.level - a.level)
      .forEach((mod, i) => tiers.set(mod, i + 1));
  }
  return tiers;
}

function groupBy<T>(list: T[], keyOf: (value: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const value of list) {
    const key = keyOf(value);
    const group = groups.get(key);
    if (group) group.push(value);
    else groups.set(key, [value]);
  }
  return groups;
}

export function toFamilies(
  outcomes: Outcome[],
  tiers: Map<CraftMod, number>,
): Family[] {
  return [...groupBy(outcomes, ({ mod }) => familyKey(mod))]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) => b.mod.level - a.mod.level);
      return {
        key,
        gen: sorted[0].mod.gen,
        best: sorted[0].mod,
        chance: list.reduce((sum, { chance }) => sum + chance, 0),
        tiers: sorted.map(({ mod, chance }) => ({
          mod,
          chance,
          tier: tiers.get(mod) ?? 1,
        })),
      };
    })
    .sort((a, b) => b.chance - a.chance);
}

export interface Advice {
  currency: CraftCurrency;
  /** used together with it */
  omens: Omen[];
  wanted: number;
  /** in divines, undefined while the price is not known */
  price?: number;
  /** average price until one of the wanted modifiers comes */
  perHit?: number;
  result: Result;
}

export function withOmens(step: Step, omens: Omen[]): Step {
  return omens.reduce((all, omen) => ({ ...all, ...omen.change }), step);
}

export interface AdviceInput {
  all: CraftMod[];
  item: CraftItem;
  weightOf: WeightOf;
  isWanted: (mod: CraftMod) => boolean;
  priceOf: (ref: string) => number | undefined;
}

export function evaluate(
  currency: CraftCurrency,
  omens: Omen[],
  { all, item, weightOf, isWanted, priceOf }: AdviceInput,
): Advice {
  const step = withOmens(currency.step, omens);
  const result = tryStep(all, item, step, weightOf, isWanted);
  const prices = [currency.ref, ...omens.map((omen) => omen.ref)].map(priceOf);
  const price = prices.every((each) => each !== undefined)
    ? prices.reduce<number>((sum, each) => sum + each!, 0)
    : undefined;
  return {
    currency,
    omens,
    result,
    price,
    wanted: result.wanted,
    perHit:
      price !== undefined && result.wanted > 0
        ? price / result.wanted
        : undefined,
  };
}

/** Everything that works on the item now, the best one first. */
export function adviceFor(input: AdviceInput): Advice[] {
  return CURRENCIES.filter(({ from }) => from.includes(input.item.rarity))
    .map((currency) => evaluate(currency, [], input))
    .filter(({ result }) => result.outcomes.length > 0)
    .sort((a, b) => b.wanted - a.wanted);
}

/** The omens that change something on this item. */
export function usefulOmens(
  currency: CraftCurrency,
  chosen: Omen[],
  input: AdviceInput,
): Array<{ omen: Omen; isOn: boolean; wanted: number }> {
  return omensFor(currency)
    .map((omen) => {
      const isOn = chosen.includes(omen);
      return {
        omen,
        isOn,
        wanted: evaluate(currency, isOn ? chosen : addOmen(chosen, omen), input)
          .wanted,
      };
    })
    .filter(({ isOn, wanted }) => isOn || wanted > 0);
}

/** Two omens that change the same thing can't be used together. */
export function addOmen(chosen: Omen[], omen: Omen): Omen[] {
  const changes = Object.keys(omen.change);
  return [
    ...chosen.filter(
      (other) =>
        !Object.keys(other.change).some((key) => changes.includes(key)),
    ),
    omen,
  ];
}

export interface EssenceAdvice {
  ref: string;
  /** one of them comes, always */
  mods: EssenceMod[];
  removes: boolean;
  isWanted: boolean;
  price?: number;
}

/** The essences that work on the item now, the wanted and cheap ones first. */
export function essencesFor(
  essences: Record<string, EssenceMod[]>,
  { all, item, isWanted, priceOf }: AdviceInput,
): EssenceAdvice[] {
  const taken = new Set(item.mods.flatMap((mod) => mod.groups));
  const wantedGroups = new Set(
    all
      .filter((mod) => mod.domain === item.pool.domain && isWanted(mod))
      .flatMap((mod) => mod.groups),
  );
  return Object.entries(essences)
    .flatMap<EssenceAdvice>(([ref, options]) => {
      const mods = options.filter(
        (mod) =>
          item.rarity === (mod.removes ? "Rare" : "Magic") &&
          !mod.groups.some((group) => taken.has(group)),
      );
      if (!mods.length) return [];
      return {
        ref,
        mods,
        removes: Boolean(mods[0].removes),
        isWanted: mods.some((mod) =>
          mod.groups.some((group) => wantedGroups.has(group)),
        ),
        price: priceOf(ref),
      };
    })
    .sort(
      (a, b) =>
        Number(b.isWanted) - Number(a.isWanted) ||
        (a.price ?? Infinity) - (b.price ?? Infinity),
    );
}
