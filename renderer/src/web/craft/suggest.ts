import type { BenchSuggestion } from "./bench";
import type { BenchOmen, Material } from "./materials";
import {
  forecast,
  isGoodMod,
  modText,
  Sim,
  timesOf,
  whyBlocked,
  withOmen,
  World,
} from "./simulate";

export type PriceOf = (ref: string) => number | undefined;

/** Undefined when one of the prices is not known. */
export function priceOfUse(
  sim: Sim,
  material: Material,
  omens: BenchOmen[],
  priceOf: PriceOf,
): number | undefined {
  const prices = [
    timesOf(sim, material) * (priceOf(material.ref) ?? NaN),
    ...omens.map(({ ref }) => priceOf(ref) ?? NaN),
  ];
  const price = prices.reduce((sum, each) => sum + each, 0);
  return Number.isNaN(price) ? undefined : price;
}

interface Option {
  material: Material;
  omens: BenchOmen[];
  wanted: number;
  price?: number;
  perHit?: number;
  /** chance to lose a modifier that the player wants */
  risk: number;
  losesAny: boolean;
}

/** They are for a moment that the player chooses, not to go on crafting. */
const NEVER = new Set([
  "Omen of Putrefaction",
  "Omen of Sanctification",
  "Omen of Corruption",
]);
/** Below this it is better to say nothing. */
const MIN_CHANCE = 0.005;
const MAX_RISK = 0.34;
const MAX_SHOWN = 5;

export function percent(value: number) {
  const number = value * 100;
  if (number === 0) return "0%";
  if (number < 0.1) return "<0,1%";
  return `${number.toFixed(number < 10 ? 1 : 0).replace(".", ",")}%`;
}

export function suggest(
  sim: Sim,
  materials: Material[],
  omens: BenchOmen[],
  world: World,
  priceOf: PriceOf,
): BenchSuggestion[] {
  if (sim.closed || sim.pending) return [];
  const isGood = isGoodMod(world);
  const good = new Set(sim.item.mods.filter(isGood).map(({ uid }) => uid));

  const evaluate = (material: Material, on: BenchOmen[]): Option | null => {
    if (whyBlocked(sim, material, on, world)) return null;
    const { wanted = 0, losses } = forecast(sim, material, on, world);
    const price = priceOfUse(sim, material, on, priceOf);
    return {
      material,
      omens: on,
      wanted,
      price,
      perHit: price !== undefined && wanted ? price / wanted : undefined,
      risk: losses
        .filter(({ id }) => good.has(id))
        .reduce((sum, { chance }) => sum + chance, 0),
      losesAny:
        losses.length > 0 ||
        ["forgemark", "bloodmark"].includes(material.action.do),
    };
  };

  const options = materials.flatMap((material) => {
    const plain = evaluate(material, []);
    const usable = omens.filter(
      (omen) =>
        !NEVER.has(omen.ref) &&
        omen.works(material) &&
        (!omen.about.includes("boost") || sim.quality?.tag),
    );
    const single = usable.flatMap((omen) => evaluate(material, [omen]) ?? []);
    // the best omen, together with each one of the others
    const [best] = [...single].sort((a, b) => score(b) - score(a));
    const double = best
      ? usable.flatMap((omen) => {
          const both = withOmen(best.omens, omen);
          return both.length > 1 && !best.omens.includes(omen)
            ? (evaluate(material, both) ?? [])
            : [];
        })
      : [];
    return [...(plain ? [plain] : []), ...single, ...double].filter(
      ({ wanted }) => wanted >= MIN_CHANCE,
    );
  });
  const calm = options.filter(({ risk }) => risk <= MAX_RISK);

  const shown: BenchSuggestion[] = [];
  const add = (
    option: Option | undefined,
    badge?: BenchSuggestion["badge"],
  ) => {
    if (!option) return;
    const { material, omens: on, wanted, perHit } = option;
    const known = shown.find(({ ref }) => ref === material.ref);
    if (known || shown.length >= MAX_SHOWN) return;
    shown.push({
      ref: material.ref,
      omens: on.map(({ ref }) => ref),
      why: explain(option, world, sim),
      badge,
      wanted,
      perHit,
    });
  };

  add(top(calm, score), "chance");
  add(
    top(
      calm.filter(({ perHit }) => perHit !== undefined),
      ({ perHit }) => -perHit!,
    ),
    "cost",
  );
  add(
    top(
      options.filter(({ losesAny }) => !losesAny),
      score,
    ),
    "safe",
  );

  const tip = finish(sim, materials, good, world);
  if (tip) shown.push(tip);
  // different ways to go on: the best of each tab, then of each kind
  for (const kindOf of [
    ({ material }: Option) => material.tab,
    ({ material }: Option) => material.group,
  ]) {
    [...new Set(calm.map(kindOf))]
      .flatMap(
        (kind) =>
          top(
            calm.filter((option) => kindOf(option) === kind),
            score,
          ) ?? [],
      )
      .sort((a, b) => score(b) - score(a))
      .forEach((option) => add(option));
  }
  return shown;
}

const score = ({ wanted, risk }: Option) => wanted * (1 - risk);

function top(options: Option[], valueOf: (option: Option) => number) {
  return options.reduce<Option | undefined>(
    (best, option) =>
      // with the same result, the one that uses less comes first
      !best || valueOf(option) > valueOf(best) + 1e-9 ? option : best,
    undefined,
  );
}

function explain(
  { material, risk, losesAny, wanted }: Option,
  world: World,
  sim: Sim,
): string {
  const { action } = material;
  // the chance is already shown beside it
  let gain = "Pode vir um que você quer";
  if (action.do === "essence" && wanted > 0.99) {
    gain = `Sempre vem ${world.textOf(action.mods[0]).replace(/\n/g, " e ")}`;
  } else if (action.do === "upgrade") {
    gain = "Sobe a faixa de um que você quer";
  } else if (action.do === "bone") {
    gain = "Aparecem 3 e você escolhe 1";
  }
  if (action.do === "forgemark" || action.do === "bloodmark") {
    return `${gain}, e você escolhe qual sai`;
  }
  if (!sim.item.mods.length) return gain;
  if (!losesAny) return `${gain}, sem tirar nada do item`;
  if (risk > 0) return `${gain}, mas ${percent(risk)} de perder um bom`;
  return `${gain}, e só pode sair um que você não quer`;
}

/** What to do with an item that is almost ready. */
function finish(
  sim: Sim,
  materials: Material[],
  good: Set<string>,
  world: World,
): BenchSuggestion | undefined {
  const { mods, maxPerSide } = sim.item;
  const canUse = (ref: string) =>
    materials.some(
      (material) =>
        material.ref === ref && !whyBlocked(sim, material, [], world),
    );
  const bad = mods.filter((mod) => !good.has(mod.uid));
  if (mods.length >= 2 * maxPerSide && !bad.length && canUse("Divine Orb")) {
    return {
      ref: "Divine Orb",
      omens: [],
      why: "O item está completo com o que você quer: agora é melhorar os números",
    };
  }
  if (
    good.size >= 2 &&
    !mods.some((mod) => mod.isFractured) &&
    canUse("Fracturing Orb")
  ) {
    const count = mods.filter((mod) => !mod.isDesecrated).length;
    const chance = mods.filter(
      (mod) => good.has(mod.uid) && !mod.isDesecrated,
    ).length;
    return {
      ref: "Fracturing Orb",
      omens: [],
      why: `${percent(chance / count)} de travar um bom, para poder arriscar o resto`,
      badge: undefined,
    };
  }
  if (good.size >= 3 && bad.length === 1 && canUse("Orb of Annulment")) {
    return {
      ref: "Orb of Annulment",
      omens: [],
      why: `${percent(1 / mods.length)} de tirar o que sobra (${modText(bad[0])}), mas pode tirar um bom`,
    };
  }
}
