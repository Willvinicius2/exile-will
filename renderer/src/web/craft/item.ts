import {
  ItemCategory,
  itemIsModifiable,
  ItemRarity,
  ParsedItem,
} from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";
import type { CraftItem, CraftMod, CurrentMod, Rarity } from "./engine";
import type { CraftData } from "./data";

const TAKES_A_SLOT = new Set([
  ModifierType.Explicit,
  ModifierType.Fractured,
  ModifierType.Crafted,
  ModifierType.Desecrated,
  ModifierType.Veiled,
]);

/** Why nothing can be crafted, in words for the player. */
export function whyNot(item: ParsedItem): string | null {
  if (item.rarity === ItemRarity.Unique) {
    return "Item único não aceita modificador novo";
  }
  if (item.isCorrupted) return "Item corrompido não pode mais ser modificado";
  if (item.isMirrored) return "Item espelhado não pode ser modificado";
  if (item.isSanctified) return "Item santificado não pode ser modificado";
  if (item.isUnidentified) return "Identifique o item primeiro";
  if (!itemIsModifiable(item)) return "Este item não é de craft";
  return null;
}

/** "+(10-19) to maximum Life" and "# to maximum Life" become the same. */
export function statShape(text: string): string {
  return text
    .replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, "#")
    .replace(/[+-]?\d+(\.\d+)?/g, "#")
    .replace(/\+#/g, "#")
    .replace(/\breduced\b/g, "increased")
    .replace(/\bless\b/g, "more")
    .toLowerCase()
    .trim();
}

const shapeCache = new WeakMap<CraftMod, string>();
function modShape(mod: CraftMod) {
  let shape = shapeCache.get(mod);
  if (shape === undefined) {
    shape = mod.en.split("\n").map(statShape).sort().join("\n");
    shapeCache.set(mod, shape);
  }
  return shape;
}

/** Finds in the game data the modifier that is written on the item. */
function findMod(
  parsed: ParsedModifier,
  candidates: CraftMod[],
): CraftMod | undefined {
  const shape = parsed.stats
    .map((stat) => statShape(stat.stat.ref))
    .sort()
    .join("\n");
  const tiers = candidates
    .filter(
      (mod) => mod.gen === parsed.info.generation && modShape(mod) === shape,
    )
    .sort((a, b) => b.level - a.level);
  // the game counts tiers from the best one
  return tiers[(parsed.info.tier ?? 1) - 1] ?? tiers.at(-1);
}

export interface CraftableItem extends CraftItem {
  /** modifiers that are not in the data, so their group is a guess */
  unknown: number;
}

export function toCraftItem(
  item: ParsedItem,
  data: CraftData,
): CraftableItem | null {
  const poolIdx = data.bases[item.info.refName];
  if (poolIdx === undefined || !item.rarity) return null;
  const pool = data.pools[poolIdx];
  const candidates = data.mods.filter((mod) => mod.domain === pool.domain);

  let unknown = 0;
  const mods = item.newMods.flatMap<CurrentMod>((parsed) => {
    const { type, generation } = parsed.info;
    if (!TAKES_A_SLOT.has(type)) return [];
    if (generation !== "prefix" && generation !== "suffix") return [];
    const known = findMod(parsed, candidates);
    if (!known) unknown += 1;
    return {
      gen: generation,
      groups: known?.groups ?? [],
      adds: known?.adds,
      isFractured: type === ModifierType.Fractured,
      level: known?.level ?? 1,
    };
  });

  return {
    pool,
    rarity: item.rarity as string as Rarity,
    itemLevel: item.itemLevel ?? 100,
    mods,
    maxPerSide: item.category === ItemCategory.Jewel ? 2 : 3,
    unknown,
  };
}
