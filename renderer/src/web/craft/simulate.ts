import {
  addOne,
  asCurrent,
  canSpawn,
  CraftItem,
  CraftMod,
  CurrentMod,
  eligibleMods,
  familyKey,
  Generation,
  Outcome,
  pick,
  pickByChance,
  removable,
  rollStep,
  slotsOf,
  slotsPerSide,
  Step,
  tryStep,
  WeightOf,
} from "./engine";
import type { CraftEnchant, EssenceMod } from "./data";
import {
  isJewel,
  isMartialOrArmour,
  isWandOrStaff,
  LORD_TAGS,
  Material,
  BenchOmen,
} from "./materials";

/**
 * Uses the materials on an item, one after the other, as in the game.
 * Knows nothing about prices or the screen.
 *
 * GGG doesn't publish some of the rules. The ones that are an estimate:
 * - Vaal Orb: every result is equally likely (maxroll.gg, mobalytics.gg);
 * - Well of Souls: two of the three options are exclusive to desecration and
 *   equally likely, the other one is a normal modifier;
 * - Omen of Catalysing Exaltation: each 1% of quality is 20% more chance;
 * - a Forgemark or Bloodmark puts the new modifier on the side of the old one.
 */

export type ModKind = "fractured" | "desecrated" | "crafted" | "bloodmark";

export interface SimMod extends CurrentMod {
  uid: string;
  kind?: ModKind;
  /** in the game data, when it is known */
  source?: CraftMod;
  tier?: number;
  /** the numbers that vary are written as "(10-20)" */
  template: string;
  /** 0 is the first number of "(10-20)" and 1 the last one */
  rolls: number[];
  /** Sanctification multiplies the numbers */
  factor?: number;
}

export interface SimEnchant {
  id?: string;
  template: string;
  rolls: number[];
}

export type Closed = "corrupted" | "sanctified" | "destroyed";

export type Pending =
  | { kind: "pick"; ref: string; ids: string[] }
  | {
      kind: "reveal";
      options: SimMod[];
      canReroll: boolean;
      gen: Generation;
      bone: Bone;
      /** sides that are still to be revealed, with Omen of Putrefaction */
      next: Generation[];
    };

interface Bone {
  minLevel?: number;
  isAltered?: boolean;
  lord?: string;
}

export interface Sim {
  item: Omit<CraftItem, "mods"> & { mods: SimMod[] };
  enchants: SimEnchant[];
  quality?: { tag?: string; label: string; amount: number };
  notes: string[];
  closed?: Closed;
  /** marks go on together, before the item goes to the forge */
  isForging?: boolean;
  /** modifiers that came with the last material */
  fresh: string[];
  pending?: Pending;
  nextUid: number;
}

export interface World {
  /** only the ones that this base can have, see `modsForPool` */
  mods: CraftMod[];
  enchants: CraftEnchant[];
  weightOf: WeightOf;
  tierOf: (mod: CraftMod) => number | undefined;
  textOf: (mod: Pick<CraftMod, "en" | "pt">) => string;
  isWanted: (mod: CraftMod) => boolean;
  random: () => number;
}

export interface Change {
  sim: Sim;
  added: string[];
  removed: string[];
}

export const MAX_QUALITY = 20;
const ALTERED = "breach_desecration";
const SIDES: Generation[] = ["prefix", "suffix"];
const NAME = { prefix: "prefixo", suffix: "sufixo" };
const RANGE = /\((-?[\d.]+)-(-?[\d.]+)\)/g;

/** Every modifier that can be on the base, in any way. */
export function modsForPool(
  all: CraftMod[],
  pool: CraftItem["pool"],
): CraftMod[] {
  const tags = new Set(pool.tags);
  // a modifier can bring a tag that lets others come
  const added = new Set(
    all
      .filter((mod) => mod.adds && canSpawn(mod, pool.domain, tags))
      .flatMap((mod) => mod.adds!),
  );
  return all.filter(
    (mod) =>
      [pool.domain, "desecrated", "conquerors"].includes(mod.domain) &&
      mod.spawn.some(
        ([tag, weight]) =>
          weight > 0 && (tags.has(tag) || added.has(tag) || tag === ALTERED),
      ),
  );
}

/** "+(10-20) to Strength" with the numbers that came. */
export function writeRolls(
  template: string,
  rolls: number[],
  factor = 1,
): string {
  let i = 0;
  return template.replace(RANGE, (_, from: string, to: string) => {
    const digits = Math.max(
      ...[from, to].map((number) => number.split(".")[1]?.length ?? 0),
    );
    const value = +from + (+to - +from) * (rolls[i++] ?? 0.5);
    return String(+(value * factor).toFixed(digits));
  });
}

export function modText(mod: SimMod) {
  return writeRolls(mod.template, mod.rolls, mod.factor);
}

function newRolls(template: string, random: () => number) {
  return [...template.matchAll(RANGE)].map(() => random());
}

function take(sim: Sim): Sim {
  return { ...sim, fresh: [], pending: undefined };
}

function newMod(sim: Sim, mod: CraftMod, world: World, kind?: ModKind): SimMod {
  const template = world.textOf(mod);
  return {
    ...asCurrent(mod),
    isFractured: kind === "fractured" || kind === "bloodmark",
    isDesecrated: kind === "desecrated",
    uid: `sim${sim.nextUid++}`,
    kind,
    source: mod,
    tier: world.tierOf(mod),
    template,
    rolls: newRolls(template, world.random),
  };
}

/** Prefixes first, as in the game. */
const sorted = (mods: SimMod[]) =>
  SIDES.flatMap((gen) => mods.filter((mod) => mod.gen === gen));

function swap(
  sim: Sim,
  removed: SimMod[],
  added: SimMod[],
  more: Partial<Sim["item"]> = {},
): Change {
  return {
    sim: {
      ...sim,
      item: {
        ...sim.item,
        ...more,
        mods: sorted([
          ...sim.item.mods.filter((mod) => !removed.includes(mod)),
          ...added,
        ]),
      },
      fresh: [...sim.fresh, ...added.map((mod) => mod.uid)],
    },
    added: added.map(modText),
    removed: removed.map(modText),
  };
}

const isFull = (sim: Sim, gen: Generation, mods = sim.item.mods) =>
  mods.filter((mod) => mod.gen === gen).length >=
  slotsOf(sim.item, sim.item.rarity, mods, gen);

/** The step of an orb with the omens that are on. */
export function stepWith(sim: Sim, step: Step, omens: BenchOmen[]): Step {
  const all = omens.reduce<Step>(
    (sum, omen) => ({ ...sum, ...omen.change }),
    step,
  );
  if (omens.some((omen) => omen.about.includes("boost"))) {
    const { tag, amount = 0 } = sim.quality ?? {};
    if (tag) all.boost = { tag, factor: 1 + amount * 0.2 };
  }
  return all;
}

/** Two omens about the same thing can't be used together. */
export function withOmen(chosen: BenchOmen[], omen: BenchOmen): BenchOmen[] {
  return [
    ...chosen.filter(
      (other) =>
        other.with !== omen.with ||
        other.about.every((about) => !omen.about.includes(about)),
    ),
    omen,
  ];
}

const isOn = (omens: BenchOmen[], ref: string) =>
  omens.some((omen) => omen.ref === ref);
const sideOfOmen = (omens: BenchOmen[], about: string): Generation | null => {
  const omen = omens.find((each) => each.about.includes(about));
  if (omen?.ref.includes("Sinistral")) return "prefix";
  return omen?.ref.includes("Dextral") ? "suffix" : null;
};

// #region what each material can touch

function annulTargets(sim: Sim, omens: BenchOmen[]): SimMod[] {
  const side = sideOfOmen(omens, "annulled");
  const mods = sim.item.mods.filter((mod) => !mod.isFractured);
  if (isOn(omens, "Omen of Light")) {
    return mods.filter((mod) => mod.isDesecrated);
  }
  return side ? mods.filter((mod) => mod.gen === side) : mods;
}

const fracturable = (sim: Sim) =>
  sim.item.mods.filter((mod) => !mod.isFractured && !mod.isDesecrated);

/** The modifier of an essence is often one that also comes by chance. */
export function essenceMod(
  mod: EssenceMod,
  ref: string,
  sim: Sim,
  world: World,
): CraftMod {
  const { domain } = sim.item.pool;
  const same = world.mods.filter(
    (other) =>
      other.domain === domain &&
      other.gen === mod.gen &&
      other.groups.some((group) => mod.groups.includes(group)),
  );
  return (
    same.find((other) => other.en === mod.en) ?? {
      ...mod,
      id: `${ref} ${mod.gen} ${mod.groups}`,
      domain,
      type: same[0]?.type ?? mod.groups[0],
      spawn: [],
    }
  );
}

interface EssenceWay {
  mod: EssenceMod;
  /** one of them goes away */
  targets: SimMod[];
}

function essenceWays(
  sim: Sim,
  mods: EssenceMod[],
  omens: BenchOmen[],
): EssenceWay[] {
  const side = sideOfOmen(omens, "crystal");
  const taken = new Set(sim.item.mods.flatMap((mod) => mod.groups));
  return mods.flatMap<EssenceWay>((mod) => {
    if (mod.groups.some((group) => taken.has(group))) return [];
    if (!mod.removes) return { mod, targets: [] };
    const targets = removable(sim.item.mods, side ?? "any").filter(
      (gone) =>
        !isFull(
          sim,
          mod.gen,
          sim.item.mods.filter((other) => other !== gone),
        ),
    ) as SimMod[];
    return targets.length ? { mod, targets } : [];
  });
}

function fluxWays(
  sim: Sim,
  { from, to }: { from: string[]; to: string },
  world: World,
): Array<{ gone: SimMod; mod: CraftMod }> {
  const { mods, pool } = sim.item;
  const options = world.mods.filter(
    (mod) => mod.domain === pool.domain && mod.type === to,
  );
  if (mods.some((mod) => mod.source?.type === to) || !options.length) return [];
  return mods
    .filter(
      (mod) => mod.source && from.includes(mod.source.type) && !mod.isFractured,
    )
    .map((gone) => ({
      gone,
      mod: options.reduce((best, mod) =>
        Math.abs(mod.level - gone.level) < Math.abs(best.level - gone.level)
          ? mod
          : best,
      ),
    }));
}

const nextTier = (mod: SimMod, world: World) =>
  mod.source &&
  world.mods
    .filter(
      (other) =>
        other.domain === mod.source!.domain &&
        familyKey(other) === familyKey(mod.source!) &&
        other.level > mod.source!.level,
    )
    .sort((a, b) => a.level - b.level)[0];

function bloodMods(sim: Sim, tag: string, gone: SimMod, world: World) {
  const tags = new Set(sim.item.pool.tags);
  const taken = new Set(
    sim.item.mods.filter((mod) => mod !== gone).flatMap((mod) => mod.groups),
  );
  return world.mods.filter(
    (mod) =>
      mod.tags.includes(tag) &&
      mod.level <= sim.item.itemLevel &&
      canSpawn(mod, "conquerors", tags) &&
      !mod.groups.some((group) => taken.has(group)),
  );
}

/** The modifiers that the player can choose, for the marks. */
export function markTargets(sim: Sim, { action }: Material, world: World) {
  const mods = fracturable(sim);
  if (action.do === "bloodmark") {
    return mods.filter(
      (mod) =>
        mod.gen === "suffix" && bloodMods(sim, action.tag, mod, world).length,
    );
  }
  return action.do === "upgrade"
    ? mods.filter((mod) => nextTier(mod, world))
    : mods;
}

const markStep = (minLevel: number | undefined, only: Generation): Step => ({
  adds: 1,
  minLevel,
  only,
  to: "Rare",
});

// #endregion

// #region the bones of Abyss

const isExclusive = (mod: CraftMod) => mod.domain === "desecrated";

function exclusives(
  sim: Sim,
  mods: SimMod[],
  gen: Generation,
  bone: Bone,
  world: World,
): CraftMod[] {
  const tags = new Set(sim.item.pool.tags);
  if (bone.isAltered) tags.add(ALTERED);
  const taken = new Set(mods.flatMap((mod) => mod.groups));
  return world.mods.filter(
    (mod) =>
      isExclusive(mod) &&
      mod.gen === gen &&
      mod.level <= sim.item.itemLevel &&
      !mod.groups.some((group) => taken.has(group)) &&
      canSpawn(mod, "desecrated", tags),
  );
}

function boneOf({ action }: Material, omens: BenchOmen[]): Bone {
  if (action.do !== "bone") return {};
  const lord = omens.map(({ ref }) => LORD_TAGS[ref]).find(Boolean);
  return { minLevel: action.minLevel, isAltered: action.isAltered, lord };
}

function reveal(sim: Sim, gen: Generation, bone: Bone, world: World): SimMod[] {
  const { mods } = sim.item;
  const options: CraftMod[] = [];
  let special = exclusives(sim, mods, gen, bone, world);
  const lord = pick(
    special.filter((mod) => bone.lord && mod.tags.includes(bone.lord)),
    world.random,
  );
  if (lord) options.push(lord);
  while (options.length < 2) {
    special = special.filter((mod) => !options.includes(mod));
    const next = pick(special, world.random);
    if (!next) break;
    options.push(next);
  }
  let normal = addOne(
    world.mods,
    sim.item,
    mods,
    markStep(bone.minLevel, gen),
    world.weightOf,
  );
  while (options.length < 3) {
    const total = normal.reduce((sum, { chance }) => sum + chance, 0);
    if (!total) break;
    const next = pickByChance(normal, () => world.random() * total)!;
    options.push(next);
    normal = normal.filter(({ mod }) => familyKey(mod) !== familyKey(next));
  }
  return options.map((mod) => newMod(sim, mod, world, "desecrated"));
}

/** Where the new modifier goes, and what goes away for it. */
function boneWays(
  sim: Sim,
  omens: BenchOmen[],
): Array<{ gen: Generation; gone?: SimMod }> {
  const side = sideOfOmen(omens, "necromancy");
  const sides = side ? [side] : SIDES;
  const open = sides.filter((gen) => !isFull(sim, gen));
  if (open.length) return open.map((gen) => ({ gen }));
  return sim.item.mods
    .filter((mod) => !mod.isFractured && sides.includes(mod.gen))
    .map((gone) => ({ gen: gone.gen, gone }));
}

const isPutrefied = (omens: BenchOmen[]) => isOn(omens, "Omen of Putrefaction");

/** Every side that is still free, after everything else goes away. */
function freeSides(sim: Sim): Generation[] {
  const kept = sim.item.mods.filter((mod) => mod.isFractured);
  return SIDES.flatMap((gen) =>
    Array<Generation>(
      Math.max(
        0,
        slotsPerSide(sim.item, "Rare") -
          kept.filter((mod) => mod.gen === gen).length,
      ),
    ).fill(gen),
  );
}

// #endregion

// #region corruption

type VaalEvent =
  "nothing" | "chaos" | "enchant" | "socket" | "quality" | "jewel";

export function vaalEvents(sim: Sim, omens: BenchOmen[]): VaalEvent[] {
  const { item } = sim;
  const events: VaalEvent[] = ["nothing", "chaos", "enchant"];
  if (isJewel(item)) events.push("jewel");
  else if (isMartialOrArmour(item)) events.push("socket");
  else if (isWandOrStaff(item)) events.push("quality");
  return events.filter(
    (event) => event !== "nothing" || !isOn(omens, "Omen of Corruption"),
  );
}

const isUpgraded = (id: string) => id.startsWith("CorruptionUpgrade");
const upgradeOf = ({ id }: SimEnchant, world: World) =>
  id && !isUpgraded(id)
    ? world.enchants.find(
        (other) => other.id === id.replace("Corruption", "CorruptionUpgrade"),
      )
    : undefined;

export function enchantsFor(sim: Sim, world: World): CraftEnchant[] {
  const tags = new Set(sim.item.pool.tags);
  return world.enchants.filter(
    (enchant) =>
      !isUpgraded(enchant.id) &&
      canSpawn(enchant, sim.item.pool.domain, tags) &&
      !sim.enchants.some((other) => other.id === enchant.id),
  );
}

function newEnchant(enchant: CraftEnchant, world: World): SimEnchant {
  const template = world.textOf(enchant);
  return {
    id: enchant.id,
    template,
    rolls: newRolls(template, world.random),
  };
}
const enchantText = (enchant: SimEnchant) =>
  writeRolls(enchant.template, enchant.rolls);
export { enchantText };

/** A jewel can pass the limit when it is corrupted. */
const NO_LIMIT = 99;

function corrupt(sim: Sim, omens: BenchOmen[], world: World): Change {
  const { random } = world;
  const closed: Sim = { ...sim, closed: "corrupted" };
  const { item } = sim;
  const chaos: Step = { adds: 1, removes: "any", to: item.rarity };
  switch (pick(vaalEvents(sim, omens), random)) {
    case "chaos": {
      let change: Change = { sim: closed, added: [], removed: [] };
      const before = item.mods;
      for (let n = Math.floor(random() * 3); n >= 0; n -= 1) {
        const { mods } = change.sim.item;
        if (!mods.some((mod) => !mod.isFractured)) break;
        change = applyStep(change.sim, chaos, world);
      }
      const after = change.sim.item.mods;
      return {
        sim: change.sim,
        added: after.filter((mod) => !before.includes(mod)).map(modText),
        removed: before.filter((mod) => !after.includes(mod)).map(modText),
      };
    }
    case "enchant": {
      const found = pick(enchantsFor(sim, world), random);
      if (!found) break;
      const enchant = newEnchant(found, world);
      return {
        sim: { ...closed, enchants: [...sim.enchants, enchant] },
        added: [`Encantamento: ${enchantText(enchant)}`],
        removed: [],
      };
    }
    case "socket":
      return {
        sim: { ...closed, notes: [...sim.notes, "+1 engaste"] },
        added: ["+1 engaste"],
        removed: [],
      };
    case "quality":
      return {
        sim: { ...closed, notes: [...sim.notes, "Qualidade alterada"] },
        added: ["A qualidade mudou, podendo passar de 20%"],
        removed: [],
      };
    case "jewel": {
      const gone = pick(removable(item.mods, "any"), random) as SimMod;
      if (gone && random() < 0.5) return swap(closed, [gone], []);
      const found = pickByChance(
        addOne(
          world.mods,
          { ...item, maxPerSide: NO_LIMIT },
          item.mods,
          { adds: 1, to: "Rare" },
          world.weightOf,
        ),
        random,
      );
      if (found) return swap(closed, [], [newMod(sim, found, world)]);
    }
  }
  return {
    sim: closed,
    added: ["Nada mudou, só ficou corrompido"],
    removed: [],
  };
}

// #endregion

function applyStep(sim: Sim, step: Step, world: World): Change {
  const { removed, added } = rollStep(
    world.mods,
    sim.item,
    step,
    world.weightOf,
    world.random,
  );
  return swap(
    sim,
    removed as SimMod[],
    added.map((mod) => newMod(sim, mod, world)),
    { rarity: step.to },
  );
}

/** Why the material can't be used now, in words for the player. */
export function whyBlocked(
  sim: Sim,
  material: Material,
  omens: BenchOmen[],
  world: World,
): string | null {
  const { item, closed } = sim;
  const { action } = material;
  if (sim.pending) return "Escolha primeiro o modificador";
  if (closed === "destroyed") return "O item foi destruído";
  if (closed === "sanctified") return "O item está santificado";
  if (action.do === "architect") {
    if (!closed) return "Só funciona em item corrompido";
    if (sim.enchants.length > 1) return "O item já tem dois encantamentos";
    return null;
  }
  if (action.do === "sacrifice") {
    if (!sim.enchants.some((enchant) => upgradeOf(enchant, world))) {
      return "Precisa de um encantamento de corrupção para melhorar";
    }
    return item.rarity === "Rare" ? null : "Só funciona em item raro";
  }
  if (closed) return "O item está corrompido";
  if (!material.from.includes(item.rarity)) {
    const names = { Normal: "normal", Magic: "mágico", Rare: "raro" };
    return `Só funciona em item ${material.from
      .map((rarity) => names[rarity])
      .join(" ou ")}`;
  }
  if (material.maxItemLevel && item.itemLevel > material.maxItemLevel) {
    return `Só em item até o nível ${material.maxItemLevel}, o seu é ${item.itemLevel}`;
  }

  switch (action.do) {
    case "step": {
      const step = stepWith(sim, action.step, omens);
      const start = step.clears
        ? item.mods.filter((mod) => mod.isFractured)
        : item.mods;
      if (step.removes) {
        const targets = removable(start, step.removes);
        if (!targets.length) return "Não há o que tirar";
        const works = targets.some(
          (gone) =>
            eligibleMods(
              world.mods,
              item,
              start.filter((mod) => mod !== gone),
              step,
            ).length,
        );
        return works ? null : "Nada pode vir no lugar";
      }
      const isOpen = SIDES.some(
        (gen) =>
          (!step.only || step.only === gen) &&
          start.filter((mod) => mod.gen === gen).length <
            slotsOf(item, step.to, start, gen),
      );
      if (!isOpen) {
        return `Não cabe mais ${step.only ? NAME[step.only] : "nenhum modificador"}`;
      }
      return eligibleMods(world.mods, item, start, step).length
        ? null
        : "Nenhum modificador pode vir";
    }
    case "annul":
      return annulTargets(sim, omens).length ? null : "Não há o que tirar";
    case "divine":
      return item.mods.length ? null : "O item não tem modificadores";
    case "fracture":
      return fracturable(sim).length >= 4
        ? null
        : "Precisa de 4 modificadores que possam ser travados";
    case "essence": {
      if (essenceWays(sim, action.mods, omens).length) return null;
      const taken = new Set(item.mods.flatMap((mod) => mod.groups));
      return action.mods.every((mod) =>
        mod.groups.some((group) => taken.has(group)),
      )
        ? "O item já tem um modificador deste tipo"
        : "Não há o que tirar para abrir espaço";
    }
    case "flux":
      if (item.mods.some((mod) => mod.source?.type === action.to)) {
        return "O item já tem essa resistência";
      }
      return fluxWays(sim, action, world).length
        ? null
        : "Não há resistência que ele possa trocar";
    case "bone":
      if (item.mods.some((mod) => mod.isDesecrated)) {
        return "O item já tem um modificador dessacrado";
      }
      return isPutrefied(omens) || boneWays(sim, omens).length
        ? null
        : "Não há o que tirar para abrir espaço";
    case "forgemark":
    case "upgrade":
    case "bloodmark": {
      if (
        action.do === "bloodmark" &&
        item.mods.some((mod) => mod.kind === "bloodmark")
      ) {
        return "Só cabe uma marca de sangue por item";
      }
      if (!sim.isForging && item.mods.some((mod) => mod.isFractured)) {
        return "Item com modificador travado não vai à forja";
      }
      if (markTargets(sim, material, world).length) return null;
      if (action.do === "bloodmark") {
        return item.itemLevel < 65
          ? "Só em item de nível 65 para cima"
          : "Precisa de um sufixo para trocar";
      }
      return "Não há modificador para marcar";
    }
    case "catalyst":
      return sim.quality?.tag === action.tag &&
        sim.quality.amount >= MAX_QUALITY
        ? "Já está com essa qualidade no máximo"
        : null;
    default:
      return null;
  }
}

/** How many of the material one click uses. */
export function timesOf(sim: Sim, { action }: Material): number {
  if (action.do !== "catalyst") return 1;
  const { tag, amount = 0 } = sim.quality ?? {};
  return MAX_QUALITY - (tag === action.tag ? amount : 0);
}

/** Uses the material once. The answer to a question comes with `answer`. */
export function use(
  before: Sim,
  material: Material,
  omens: BenchOmen[],
  world: World,
): Change {
  const { random } = world;
  const { action } = material;
  const isMark = ["forgemark", "upgrade", "bloodmark"].includes(action.do);
  const sim: Sim = { ...take(before), isForging: isMark };
  const same: Change = { sim, added: [], removed: [] };

  switch (action.do) {
    case "step": {
      const step = stepWith(sim, action.step, omens);
      const change = applyStep(sim, step, world);
      if (step.boost) change.sim = { ...change.sim, quality: undefined };
      return change;
    }
    case "annul": {
      const count = isOn(omens, "Omen of Greater Annulment") ? 2 : 1;
      const gone: SimMod[] = [];
      for (let i = 0; i < count; i += 1) {
        const next = pick(
          annulTargets(sim, omens).filter((mod) => !gone.includes(mod)),
          random,
        );
        if (next) gone.push(next);
      }
      return swap(sim, gone, []);
    }
    case "fracture": {
      const locked = pick(fracturable(sim), random)!;
      const mods = sim.item.mods.map((mod) =>
        mod === locked
          ? { ...mod, isFractured: true, kind: "fractured" as const }
          : mod,
      );
      return {
        sim: { ...sim, item: { ...sim.item, mods }, fresh: [locked.uid] },
        added: [`Travou: ${modText(locked)}`],
        removed: [],
      };
    }
    case "divine": {
      const isHoly = isOn(omens, "Omen of Sanctification");
      const mods = sim.item.mods.map((mod) => {
        if (isHoly) return { ...mod, factor: 0.78 + random() * 0.44 };
        return mod.isFractured
          ? mod
          : { ...mod, rolls: newRolls(mod.template, random) };
      });
      const changed = mods.filter(
        (mod, i) => modText(mod) !== modText(sim.item.mods[i]),
      );
      return {
        sim: {
          ...sim,
          item: { ...sim.item, mods },
          fresh: changed.map((mod) => mod.uid),
          closed: isHoly ? "sanctified" : undefined,
        },
        added: changed.map(modText),
        removed: [],
      };
    }
    case "essence": {
      const way = pick(essenceWays(sim, action.mods, omens), random)!;
      const gone = pick(way.targets, random);
      const mod = essenceMod(way.mod, material.ref, sim, world);
      return swap(
        sim,
        gone ? [gone] : [],
        [newMod(sim, mod, world, essenceKind(material))],
        { rarity: "Rare" },
      );
    }
    case "flux": {
      const way = pick(fluxWays(sim, action, world), random)!;
      return swap(sim, [way.gone], [newMod(sim, way.mod, world)]);
    }
    case "bone": {
      const bone = boneOf(material, omens);
      const canReroll = isOn(omens, "Omen of Abyssal Echoes");
      let change = same;
      let next: Generation[] = [];
      let gen: Generation;
      if (isPutrefied(omens)) {
        change = swap(
          sim,
          sim.item.mods.filter((mod) => !mod.isFractured),
          [],
        );
        [gen, ...next] = freeSides(sim);
      } else {
        const way = pick(boneWays(sim, omens), random)!;
        gen = way.gen;
        if (way.gone) change = swap(sim, [way.gone], []);
      }
      return ask(change, { gen, bone, canReroll, next }, world);
    }
    case "forgemark":
    case "upgrade":
    case "bloodmark":
      return {
        ...same,
        sim: {
          ...sim,
          pending: {
            kind: "pick",
            ref: material.ref,
            ids: markTargets(sim, material, world).map((mod) => mod.uid),
          },
        },
      };
    case "catalyst":
      return {
        sim: {
          ...sim,
          quality: {
            tag: action.tag,
            label: action.label,
            amount: MAX_QUALITY,
          },
        },
        added: [`Qualidade de ${action.label.toLowerCase()}: 20%`],
        removed: sim.quality?.amount
          ? [`Qualidade: ${sim.quality.amount}%`]
          : [],
      };
    case "vaal":
      return corrupt(sim, omens, world);
    case "architect": {
      const found = pick(enchantsFor(sim, world), random);
      if (!found || random() < 0.5) {
        return {
          sim: { ...sim, closed: "destroyed" },
          added: [],
          removed: ["O item foi destruído"],
        };
      }
      const enchant = newEnchant(found, world);
      return {
        sim: { ...sim, enchants: [...sim.enchants, enchant] },
        added: [`Encantamento: ${enchantText(enchant)}`],
        removed: [],
      };
    }
    case "sacrifice": {
      const old = sim.enchants.find((each) => upgradeOf(each, world))!;
      const enchant = newEnchant(upgradeOf(old, world)!, world);
      const gone = pick(removable(sim.item.mods, "any"), random) as
        SimMod | undefined;
      const change = swap(sim, gone ? [gone] : [], []);
      return {
        sim: {
          ...change.sim,
          enchants: sim.enchants.map((each) => (each === old ? enchant : each)),
        },
        added: [`Encantamento: ${enchantText(enchant)}`],
        removed: change.removed,
      };
    }
  }
}

export function essenceKind({ ref, tab }: Material): ModKind | undefined {
  // these two say it in the patch notes of 1.0.0
  if (ref === "Essence of the Breach" || ref === "Potent Liquid Contempt") {
    return "fractured";
  }
  return tab === "delirium" ? "crafted" : undefined;
}

function ask(
  change: Change,
  question: Omit<Extract<Pending, { kind: "reveal" }>, "kind" | "options">,
  world: World,
): Change {
  const { sim } = change;
  return {
    ...change,
    sim: {
      ...sim,
      pending: {
        kind: "reveal",
        options: reveal(sim, question.gen, question.bone, world),
        ...question,
      },
    },
  };
}

/** Null when the answer is not one of the possible ones. */
export function answer(
  before: Sim,
  id: string,
  materials: Material[],
  world: World,
): Change | null {
  const { pending } = before;
  if (!pending) return null;

  if (pending.kind === "reveal") {
    if (id === "reroll") {
      if (!pending.canReroll) return null;
      const same = { sim: before, added: [], removed: [] };
      return ask(same, { ...pending, canReroll: false }, world);
    }
    const chosen = pending.options.find((mod) => mod.uid === id);
    if (!chosen) return null;
    // the modifiers of the other reveals stay marked as new
    const change = swap({ ...before, pending: undefined }, [], [chosen]);
    const [gen, ...next] = pending.next;
    if (gen) return ask(change, { ...pending, gen, next }, world);
    // only Omen of Putrefaction puts more than one of them
    const count = change.sim.item.mods.filter((mod) => mod.isDesecrated).length;
    if (count > 1) change.sim = { ...change.sim, closed: "corrupted" };
    return change;
  }

  const gone = before.item.mods.find((mod) => mod.uid === id);
  const material = materials.find(({ ref }) => ref === pending.ref);
  if (!gone || !material || !pending.ids.includes(id)) return null;
  const sim = take(before);
  const { action } = material;
  let mod: CraftMod | undefined;
  if (action.do === "forgemark") {
    mod = pickByChance(
      addOne(
        world.mods,
        sim.item,
        sim.item.mods.filter((other) => other !== gone),
        markStep(action.minLevel, gone.gen),
        world.weightOf,
      ),
      world.random,
    );
  } else if (action.do === "bloodmark") {
    mod = pick(bloodMods(sim, action.tag, gone, world), world.random);
  } else {
    mod = nextTier(gone, world);
  }
  if (!mod) return null;
  const kind = action.do === "bloodmark" ? "bloodmark" : "fractured";
  return swap(sim, [gone], [newMod(sim, mod, world, kind)]);
}

// #region what can happen

export interface Forecast {
  outcomes: Outcome[];
  /** chance of a wanted modifier, undefined when none is added */
  wanted?: number;
  /** chance of each modifier to go away, by `SimMod.uid` */
  losses: Array<{ id: string; chance: number }>;
  others: Array<{ text: string; chance?: number }>;
}

const evenly = (mods: SimMod[], times = 1) =>
  mods.map(({ uid }) => ({
    id: uid,
    chance: Math.min(1, times / mods.length),
  }));

const pairs = (n: number) => (n * (n - 1)) / 2;

/** What the Well of Souls shows for one side. */
function revealChances(
  sim: Sim,
  mods: SimMod[],
  gen: Generation,
  bone: Bone,
  world: World,
): { outcomes: Outcome[]; wanted: number } {
  const special = exclusives(sim, mods, gen, bone, world);
  const n = special.length;
  const wantedCount = special.filter(world.isWanted).length;
  const lords = special.filter(
    (mod) => bone.lord && mod.tags.includes(bone.lord),
  );
  let missed = 1;
  let chanceOf: (mod: CraftMod) => number = () => (n ? Math.min(1, 2 / n) : 0);
  if (lords.length) {
    const second = n > 1 ? 1 / (n - 1) : 0;
    const first = 1 / lords.length;
    chanceOf = (mod) =>
      lords.includes(mod) ? first + (1 - first) * second : second;
    missed =
      (1 - lords.filter(world.isWanted).length * first) *
      (1 - wantedCount * second);
  } else if (n > 1) {
    missed = pairs(n - wantedCount) / pairs(n);
  } else if (n) {
    missed = 1 - wantedCount;
  }

  const normals = 3 - Math.min(2, n);
  const atLeastOnce = (chance: number) => 1 - (1 - chance) ** normals;
  const normal = addOne(
    world.mods,
    sim.item,
    mods,
    markStep(bone.minLevel, gen),
    world.weightOf,
  );
  const good = normal
    .filter(({ mod }) => world.isWanted(mod))
    .reduce((sum, { chance }) => sum + chance, 0);
  return {
    outcomes: [
      ...special.map((mod) => ({ mod, chance: chanceOf(mod) })),
      ...normal.map(({ mod, chance }) => ({
        mod,
        chance: atLeastOnce(chance),
      })),
    ],
    wanted: 1 - Math.max(0, missed) * (1 - atLeastOnce(good)),
  };
}

/** The average of what happens in each case, all of them equally likely. */
function average(cases: Array<{ outcomes: Outcome[]; wanted: number }>) {
  const chances = new Map<CraftMod, number>();
  let wanted = 0;
  for (const each of cases) {
    wanted += each.wanted / cases.length;
    for (const { mod, chance } of each.outcomes) {
      chances.set(mod, (chances.get(mod) ?? 0) + chance / cases.length);
    }
  }
  return {
    outcomes: [...chances].map(([mod, chance]) => ({ mod, chance })),
    wanted,
  };
}

export function forecast(
  sim: Sim,
  material: Material,
  omens: BenchOmen[],
  world: World,
): Forecast {
  const { item } = sim;
  const { action } = material;
  const none: Forecast = { outcomes: [], losses: [], others: [] };
  const isGood = (mod: CraftMod) => (world.isWanted(mod) ? 1 : 0);

  switch (action.do) {
    case "step": {
      const step = stepWith(sim, action.step, omens);
      const result = tryStep(
        world.mods,
        item,
        step,
        world.weightOf,
        world.isWanted,
      );
      let losses: Forecast["losses"] = [];
      if (step.clears) {
        losses = item.mods
          .filter((mod) => !mod.isFractured)
          .map(({ uid }) => ({ id: uid, chance: 1 }));
      } else if (step.removes) {
        losses = evenly(removable(item.mods, step.removes) as SimMod[]);
      }
      return { ...none, ...result, losses };
    }
    case "annul": {
      const count = isOn(omens, "Omen of Greater Annulment") ? 2 : 1;
      return { ...none, losses: evenly(annulTargets(sim, omens), count) };
    }
    case "fracture": {
      const mods = fracturable(sim);
      return {
        ...none,
        others: mods.map((mod) => ({
          text: `Travar: ${modText(mod)}`,
          chance: 1 / mods.length,
        })),
      };
    }
    case "divine":
      return {
        ...none,
        others: [
          {
            text: isOn(omens, "Omen of Sanctification")
              ? "Todos os números são multiplicados por 0,78 a 1,22 e o item não muda mais"
              : "Todos os números mudam, para melhor ou para pior",
          },
        ],
      };
    case "essence": {
      const ways = essenceWays(sim, action.mods, omens);
      const losses = new Map<string, number>();
      for (const { targets } of ways) {
        for (const { uid } of targets) {
          const chance = 1 / targets.length / ways.length;
          losses.set(uid, (losses.get(uid) ?? 0) + chance);
        }
      }
      return {
        ...none,
        ...average(
          ways.map((way) => {
            const mod = essenceMod(way.mod, material.ref, sim, world);
            return { outcomes: [{ mod, chance: 1 }], wanted: isGood(mod) };
          }),
        ),
        losses: [...losses].map(([id, chance]) => ({ id, chance })),
      };
    }
    case "flux": {
      const ways = fluxWays(sim, action, world);
      return {
        ...none,
        ...average(
          ways.map(({ mod }) => ({
            outcomes: [{ mod, chance: 1 }],
            wanted: isGood(mod),
          })),
        ),
        losses: evenly(ways.map(({ gone }) => gone)),
      };
    }
    case "bone": {
      const bone = boneOf(material, omens);
      let result: { outcomes: Outcome[]; wanted: number };
      let losses: Forecast["losses"] = [];
      if (isPutrefied(omens)) {
        const kept = item.mods.filter((mod) => mod.isFractured);
        const sides = freeSides(sim);
        const shown = SIDES.map((gen) => ({
          count: sides.filter((side) => side === gen).length,
          ...revealChances(sim, kept, gen, bone, world),
        }));
        result = {
          outcomes: shown.flatMap(({ count, outcomes }) =>
            outcomes.map(({ mod, chance }) => ({
              mod,
              chance: 1 - (1 - chance) ** count,
            })),
          ),
          wanted:
            1 -
            shown.reduce(
              (missed, { count, wanted }) => missed * (1 - wanted) ** count,
              1,
            ),
        };
        losses = item.mods
          .filter((mod) => !mod.isFractured)
          .map(({ uid }) => ({ id: uid, chance: 1 }));
      } else {
        const ways = boneWays(sim, omens);
        result = average(
          ways.map(({ gen, gone }) =>
            revealChances(
              sim,
              item.mods.filter((mod) => mod !== gone),
              gen,
              bone,
              world,
            ),
          ),
        );
        losses = evenly(ways.flatMap(({ gone }) => gone ?? []));
      }
      if (isOn(omens, "Omen of Abyssal Echoes")) {
        const twice = (chance: number) => 1 - (1 - chance) ** 2;
        result = {
          outcomes: result.outcomes.map(({ mod, chance }) => ({
            mod,
            chance: twice(chance),
          })),
          wanted: twice(result.wanted),
        };
      }
      return { ...none, ...result, losses };
    }
    case "forgemark":
    case "upgrade":
    case "bloodmark": {
      const targets = bestTargets(sim, material, world);
      return {
        ...none,
        ...average(
          targets.map((gone) => {
            const outcomes = markOutcomes(sim, material, gone, world);
            const wanted = outcomes.reduce(
              (sum, { mod, chance }) => sum + isGood(mod) * chance,
              0,
            );
            return { outcomes, wanted };
          }),
        ),
      };
    }
    case "catalyst":
      return {
        ...none,
        others: [
          {
            text: `Os modificadores de ${action.label.toLowerCase()} ficam 20% mais fortes`,
          },
        ],
      };
    case "vaal": {
      const events = vaalEvents(sim, omens);
      const chance = 1 / events.length;
      const loose = item.mods.filter((mod) => !mod.isFractured);
      const enchants = enchantsFor(sim, world);
      // each modifier in one, two or three draws
      const replaced = [1, 2, 3].reduce(
        (sum, k) => sum + (1 - (1 - 1 / loose.length) ** k) / 3,
        0,
      );
      let loss = chance * replaced;
      if (events.includes("jewel")) loss += chance / 2 / loose.length;
      const texts: Record<Exclude<VaalEvent, "enchant">, string> = {
        nothing: "Nada muda, só fica corrompido",
        chaos: "Troca de 1 a 3 modificadores por outros aleatórios",
        socket: "+1 engaste, mesmo passando do limite",
        quality: "Muda a qualidade, até 23%",
        jewel: "Ganha ou perde 1 modificador, mesmo passando do limite",
      };
      return {
        ...none,
        losses: loose.map(({ uid }) => ({ id: uid, chance: loss })),
        others: events.flatMap((event) =>
          event === "enchant"
            ? enchants.map((enchant) => ({
                text: `Encantamento: ${world.textOf(enchant)}`,
                chance: chance / enchants.length,
              }))
            : { text: texts[event], chance },
        ),
      };
    }
    case "architect": {
      const enchants = enchantsFor(sim, world);
      return {
        ...none,
        others: [
          { text: "O item é destruído", chance: 0.5 },
          ...enchants.map((enchant) => ({
            text: `Encantamento: ${world.textOf(enchant)}`,
            chance: 0.5 / enchants.length,
          })),
        ],
      };
    }
    case "sacrifice": {
      const better = sim.enchants
        .map((enchant) => upgradeOf(enchant, world))
        .find(Boolean);
      return {
        ...none,
        losses: evenly(removable(item.mods, "any") as SimMod[]),
        others: better
          ? [{ text: `Encantamento: ${world.textOf(better)}`, chance: 1 }]
          : [],
      };
    }
  }
}

/** Nobody chooses to lose a modifier that is good. */
export function bestTargets(sim: Sim, material: Material, world: World) {
  const targets = markTargets(sim, material, world);
  if (material.action.do === "upgrade") {
    const good = targets.filter(isGoodMod(world));
    return good.length ? good : targets;
  }
  const bad = targets.filter((mod) => !isGoodMod(world)(mod));
  return bad.length ? bad : targets;
}

export const isGoodMod = (world: World) => (mod: SimMod) =>
  Boolean(mod.source && world.isWanted(mod.source));

function markOutcomes(
  sim: Sim,
  { action }: Material,
  gone: SimMod,
  world: World,
): Outcome[] {
  if (action.do === "bloodmark") {
    const mods = bloodMods(sim, action.tag, gone, world);
    return mods.map((mod) => ({ mod, chance: 1 / mods.length }));
  }
  if (action.do === "upgrade") {
    const mod = nextTier(gone, world);
    return mod ? [{ mod, chance: 1 }] : [];
  }
  return addOne(
    world.mods,
    sim.item,
    sim.item.mods.filter((mod) => mod !== gone),
    markStep(action.do === "forgemark" ? action.minLevel : undefined, gone.gen),
    world.weightOf,
  );
}

/** Modifiers of this base that the material can't bring now, and why. */
export function impossible(
  sim: Sim,
  material: Material,
  omens: BenchOmen[],
  outcomes: Outcome[],
  world: World,
): Array<{ mod: CraftMod; why: string | null }> {
  const { action } = material;
  if (!["step", "bone", "forgemark"].includes(action.do)) return [];
  const { item } = sim;
  const step =
    action.do === "step" ? stepWith(sim, action.step, omens) : undefined;
  const kept =
    step?.clears || (action.do === "bone" && isPutrefied(omens))
      ? item.mods.filter((mod) => mod.isFractured)
      : item.mods;
  const taken = new Set(kept.flatMap((mod) => mod.groups));
  const possible = new Set(outcomes.map(({ mod }) => familyKey(mod)));
  const only =
    step?.only ??
    (action.do === "bone" ? sideOfOmen(omens, "necromancy") : undefined);
  const rarity = step?.to ?? "Rare";
  const canOpen = Boolean(step?.removes) || action.do !== "step";

  const families = new Map<string, { best: CraftMod; level: number }>();
  for (const mod of world.mods) {
    const key = familyKey(mod);
    if (possible.has(key)) continue;
    const found = families.get(key);
    if (!found) families.set(key, { best: mod, level: mod.level });
    else {
      if (mod.level > found.best.level) found.best = mod;
      found.level = Math.min(found.level, mod.level);
    }
  }
  const why = ({ best, level }: { best: CraftMod; level: number }) => {
    if (best.domain === "conquerors") return "Só vem com frasco de sangue";
    if (isExclusive(best)) {
      const isBreach = best.spawn.some(
        ([tag, weight]) => tag === ALTERED && weight > 0,
      );
      if (isBreach) return "Só vem com a Clavícula Alterada";
      if (action.do !== "bone") return "Só vem com osso do Abismo";
    }
    if (best.groups.some((group) => taken.has(group))) {
      return "O item já tem um deste tipo";
    }
    if (level > item.itemLevel) return `Pede item de nível ${level}`;
    if (only && best.gen !== only) return `O presságio só deixa ${NAME[only]}`;
    const isClosed =
      kept.filter((mod) => mod.gen === best.gen).length >=
      slotsOf(item, rarity, kept, best.gen);
    if (isClosed && !canOpen) return `Não cabe mais ${NAME[best.gen]}`;
    if (step?.sameType) return "Não é do tipo dos que já estão no item";
    if (isClosed) return `O ${NAME[best.gen]} não abre espaço`;
    return null;
  };
  return [...families.values()].map((family) => ({
    mod: family.best,
    why: why(family),
  }));
}

// #endregion
