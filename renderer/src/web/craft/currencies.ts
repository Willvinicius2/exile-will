import type { Generation, Rarity, Step } from "./engine";

/**
 * Names are the English ones, the same as in the items data.
 * What each one does is in its description in the game files.
 */
export interface CraftCurrency {
  ref: string;
  from: Rarity[];
  step: Step;
}

export interface Omen {
  ref: string;
  /** crafting items that use it up, without the Greater and Perfect */
  works: "Exalted Orb" | "Regal Orb" | "Chaos Orb" | "Orb of Alchemy";
  change: Partial<Step>;
}

const GRADES = ["", "Greater ", "Perfect "];

function graded(
  ref: string,
  minLevels: [number, number, number],
  from: Rarity[],
  step: Step,
): CraftCurrency[] {
  return GRADES.map((grade, i) => ({
    ref: grade + ref,
    from,
    step: { ...step, minLevel: minLevels[i] || undefined },
  }));
}

export const CURRENCIES: CraftCurrency[] = [
  ...graded("Orb of Transmutation", [0, 44, 70], ["Normal"], {
    adds: 1,
    to: "Magic",
  }),
  ...graded("Orb of Augmentation", [0, 44, 70], ["Magic"], {
    adds: 1,
    to: "Magic",
  }),
  ...graded("Regal Orb", [0, 35, 50], ["Magic"], { adds: 1, to: "Rare" }),
  {
    ref: "Orb of Alchemy",
    from: ["Normal", "Magic"],
    step: { adds: 4, clears: true, to: "Rare" },
  },
  ...graded("Exalted Orb", [0, 35, 50], ["Rare"], { adds: 1, to: "Rare" }),
  ...graded("Chaos Orb", [0, 35, 50], ["Rare"], {
    adds: 1,
    removes: "any",
    to: "Rare",
  }),
];

const sides: Array<[name: string, only: Generation]> = [
  ["Sinistral", "prefix"],
  ["Dextral", "suffix"],
];

export const OMENS: Omen[] = [
  ...sides.flatMap<Omen>(([name, only]) => [
    {
      ref: `Omen of ${name} Exaltation`,
      works: "Exalted Orb",
      change: { only },
    },
    { ref: `Omen of ${name} Coronation`, works: "Regal Orb", change: { only } },
    {
      ref: `Omen of ${name} Erasure`,
      works: "Chaos Orb",
      change: { removes: only },
    },
  ]),
  {
    ref: "Omen of Greater Exaltation",
    works: "Exalted Orb",
    change: { adds: 2 },
  },
  {
    ref: "Omen of Whittling",
    works: "Chaos Orb",
    change: { removes: "lowest" },
  },
];

export function omensFor(currency: CraftCurrency): Omen[] {
  return OMENS.filter((omen) => currency.ref.endsWith(omen.works));
}

/** Useful at some point, but none of them adds a random modifier. */
export const OTHERS: Array<{ ref: string; from: Rarity[]; does: string }> = [
  {
    ref: "Orb of Annulment",
    from: ["Magic", "Rare"],
    does: "Remove um modificador aleatório",
  },
  {
    ref: "Fracturing Orb",
    from: ["Rare"],
    does: "Trava para sempre um modificador aleatório (precisa de 4 ou mais)",
  },
  {
    ref: "Divine Orb",
    from: ["Magic", "Rare"],
    does: "Sorteia de novo os números dos modificadores",
  },
  {
    ref: "Vaal Orb",
    from: ["Normal", "Magic", "Rare"],
    does: "Corrompe: o resultado é imprevisível e o item não muda mais",
  },
];
