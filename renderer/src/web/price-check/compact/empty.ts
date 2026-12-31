import { pseudoStatByRef } from "@/assets/data";
import { ItemRarity, ParsedItem } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { explicitModifierCount } from "../filters/common";
import { itemMaxModifiersBySlot } from "../filters/create-stat-filters";
import {
  FilterTag,
  ItemHasEmptyModifier,
  StatFilter,
} from "../filters/interfaces";

/**
 * How many modifiers are still missing on the item. One with two modifiers is
 * not worth the same as one that has those two and four more, so it is only
 * compared with the ones that have as much room left.
 */
export interface EmptyMods {
  prefix: number;
  suffix: number;
}

const { Any, Prefix, Suffix } = ItemHasEmptyModifier;
const TRADE_ID = "item.has_empty_modifier";
const STAT_REFS = {
  [Any]: "# Empty Modifiers",
  [Prefix]: "# Empty Prefix Modifiers",
  [Suffix]: "# Empty Suffix Modifiers",
};

/** @returns null when the item has all the modifiers that it can have */
export function emptyMods(
  item: ParsedItem,
  stats: StatFilter[],
): EmptyMods | null {
  if (item.rarity !== ItemRarity.Magic && item.rarity !== ItemRarity.Rare) {
    return null;
  }
  const max = itemMaxModifiersBySlot(item, stats);
  const { prefixes, suffixes } = explicitModifierCount(item);
  const prefix = Math.max(0, max[Prefix] - prefixes);
  const suffix = Math.max(0, max[Suffix] - suffixes);
  return prefix + suffix ? { prefix, suffix } : null;
}

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** "3 modificadores vazios" */
export function emptyLabel({ prefix, suffix }: EmptyMods): string {
  return counted(prefix + suffix, "modificador vazio", "modificadores vazios");
}

/** "1 prefixo e 2 sufixos" */
export function emptySides({ prefix, suffix }: EmptyMods): string {
  return [
    ...(prefix ? [counted(prefix, "prefixo", "prefixos")] : []),
    ...(suffix ? [counted(suffix, "sufixo", "sufixos")] : []),
  ].join(" e ");
}

export const isEmptyStat = ({ tradeId }: StatFilter) => tradeId[0] === TRADE_ID;

/** The line that the player can turn off in the list. */
export function emptyStat({ prefix, suffix }: EmptyMods): StatFilter {
  return {
    tradeId: [TRADE_ID],
    text: STAT_REFS[Any],
    statRef: STAT_REFS[Any],
    disabled: false,
    tag: FilterTag.Pseudo,
    sources: [],
    additionalInfo: {
      emptyModifierInfo: {
        [Any]: prefix + suffix,
        [Prefix]: prefix,
        [Suffix]: suffix,
      },
    },
  };
}

/** @param anySide the same room, no matter if for prefixes or for suffixes */
export function emptyQuery(stat: StatFilter, anySide: boolean) {
  const counts = stat.additionalInfo!.emptyModifierInfo!;
  const sides = anySide ? [Any] : [Prefix, Suffix];
  return {
    type: "and" as const,
    filters: sides
      .filter((side) => counts[side])
      .map((side) => ({
        id: pseudoStatByRef(STAT_REFS[side])!.trade.ids[ModifierType.Pseudo][0],
        value: { min: counts[side] },
      })),
  };
}
