import type { Family } from "./advice";
import type { Generation, Rarity } from "./engine";

/**
 * What the crafting bench shows. The screen only reads this and calls the
 * actions, every rule and every number comes from the simulation.
 * Texts are already in the language of the player.
 */

/** One tab of the stash: currency, essences, ritual, abyss and so on. */
export interface BenchTab {
  id: string;
  label: string;
  materials: BenchMaterial[];
}

export interface BenchMaterial {
  /** English name, the icon and the translated name come from it */
  ref: string;
  /** an omen is turned on, and is spent by the next item that uses it */
  kind: "use" | "omen";
  /** one short sentence */
  does: string;
  /** why it can't be used on the item now, null when it can */
  blocked: string | null;
  /** in divines */
  price?: number;
  /** only for omens */
  isOn?: boolean;
}

export interface BenchMod {
  /** the same while the modifier stays on the item */
  id: string;
  gen: Generation;
  text: string;
  tier?: number;
  kind?: "fractured" | "desecrated" | "crafted";
  /** came with the last item that was used */
  isNew?: boolean;
  isWanted?: boolean;
}

export interface BenchItem {
  rarity: Rarity;
  itemLevel: number;
  maxPerSide: number;
  mods: BenchMod[];
  /** corrupted and so on, nothing else can be used */
  closed?: string;
}

/** What can happen with one material and the omens that are on. */
export interface BenchPreview {
  ref: string;
  does: string;
  /** when something that is on the item can be lost */
  warning?: string;
  /** 0 to 1, undefined when no modifier is added */
  wanted?: number;
  /** in divines, average price until a wanted one comes */
  perHit?: number;
  /** modifiers that can come */
  can: Family[];
  /** modifiers of this base that can't come now, and why */
  cannot: Array<{ key: string; gen: Generation; text: string; why: string }>;
  /** chance of each modifier on the item to be lost, by `BenchMod.id` */
  loses: Array<{ id: string; chance: number }>;
  /** results that are not a modifier, like the ones of the Vaal Orb */
  others: Array<{ text: string; chance?: number }>;
}

export interface BenchSuggestion {
  ref: string;
  /** omens to turn on together */
  omens: string[];
  /** why, in one short sentence */
  why: string;
  badge?: "chance" | "cost" | "safe";
  wanted?: number;
  /** in divines */
  perHit?: number;
}

export interface BenchStep {
  ref: string;
  omens: string[];
  /** what came and what went away */
  added: string[];
  removed: string[];
  /** in divines */
  price?: number;
}

export interface BenchState {
  item: BenchItem;
  tabs: BenchTab[];
  suggestions: BenchSuggestion[];
  history: BenchStep[];
  /** in divines, undefined while a price is not known */
  spent?: number;
  /** where the chances come from, shown at the bottom */
  note: string;
}

export interface Bench {
  state: BenchState;
  preview: (ref: string) => BenchPreview | null;
  /** uses the material on the item, with the omens that are on */
  use: (ref: string) => void;
  toggleOmen: (ref: string) => void;
  undo: () => void;
  /** back to the item of the player */
  reset: () => void;
  isStarred: (key: string) => boolean;
  toggleWanted: (key: string) => void;
}
