import { ModifierType } from "@/parser/modifiers";
import { ItemCategory, ParsedItem } from "@/parser";
import { itemIsModifiable } from "@/parser/ParsedItem";
import { getMaxSockets } from "@/parser/Parser";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";
import type { CraftData } from "./data";
import type { Pool, Rarity } from "./engine";
import { findMod, statShape, TAKES_A_SLOT } from "./item";
import { augmentsFor, QUALITY_TYPES } from "./materials";
import { withSockets } from "./simulate";
import type { ModKind, Sim, SimAugment, SimMod } from "./simulate";

const KINDS: Partial<Record<ModifierType, ModKind>> = {
  [ModifierType.Fractured]: "fractured",
  [ModifierType.Desecrated]: "desecrated",
  [ModifierType.Veiled]: "desecrated",
  [ModifierType.Crafted]: "crafted",
};

/** The numbers of the item, with what they could be: "+95(80-99)". */
const ROLLED = /(-?\d+(?:\.\d+)?)\((-?[\d.]+)-(-?[\d.]+)\)/g;

/** "+95(80-99) to maximum Life" -> "+(80-99) to maximum Life" and 0.79 */
export function readRolls(text: string): Pick<SimMod, "template" | "rolls"> {
  const rolls: number[] = [];
  const template = text.replace(ROLLED, (_, value, from, to) => {
    rolls.push(+to === +from ? 0 : (+value - +from) / (+to - +from));
    return `(${from}-${to})`;
  });
  return { template, rolls };
}

/** The lines under each "{ Prefix Modifier … }", as the game wrote them. */
function textBlocks(rawText: string): string[] {
  const blocks: string[] = [];
  let lines: string[] | undefined;
  for (const line of rawText.split(/\r?\n/)) {
    if (line.startsWith("{")) {
      if (lines) blocks.push(lines.join("\n"));
      lines = [];
    } else if (line.startsWith("---")) {
      if (lines) blocks.push(lines.join("\n"));
      lines = undefined;
    } else if (lines && line.trim() && !line.startsWith("(")) {
      lines.push(
        line
          // "(fractured)" and "— Unscalable Value"
          .replace(/\s\([^()\d]+\)\s*$/, "")
          .replace(/\s\u2014\s.*$/, "")
          .trim(),
      );
    }
  }
  if (lines) blocks.push(lines.join("\n"));
  return blocks;
}

/** When the text of the game can't be used. */
function writeStats({ stats }: ParsedModifier): string {
  return stats
    .map(({ translation, roll }) =>
      roll
        ? translation.string.replace(/#/g, String(Math.abs(roll.value)))
        : translation.string,
    )
    .join("\n");
}

/** The runes that the item already has. */
function readSockets(
  item: ParsedItem,
  pool: Pool,
  data: CraftData,
): Sim["sockets"] {
  const { augmentSockets } = item;
  if (!augmentSockets) {
    // a Normal item can have no line left for the parser to look at
    const max = itemIsModifiable(item) && getMaxSockets(item);
    return max ? { max, augments: [] } : undefined;
  }
  const known = augmentsFor(pool, data.augments);
  const augments = augmentSockets.augments
    // the others are the ones that the settings put in the empty sockets
    .filter((augment) => augment?.existing)
    .map<SimAugment>((augment, i) => {
      const { refName, displayString, socketBound } = augment!;
      return {
        ...(known.get(refName) ?? {
          ref: refName,
          en: displayString,
          pt: displayString,
          bound: socketBound || undefined,
        }),
        uid: `rune-item${i}`,
      };
    });
  const free = Math.max(0, augmentSockets.current - augments.length);
  return {
    max: Math.max(augmentSockets.normal, augmentSockets.current),
    augments: [...augments, ...Array<null>(free).fill(null)],
  };
}

export interface StartItem {
  sim: Sim;
  /** without what the runes add to it */
  pool: Pool;
  /** modifiers that are not in the data, so their group is a guess */
  unknown: number;
}

export function toSim(item: ParsedItem, data: CraftData): StartItem | null {
  const poolIdx = data.bases[item.info.refName];
  if (poolIdx === undefined || !item.rarity) return null;
  const pool = data.pools[poolIdx];
  const normal = data.mods.filter((mod) => mod.domain === pool.domain);
  const special = data.mods.filter((mod) =>
    ["desecrated", "conquerors"].includes(mod.domain),
  );

  // the enchantments and the implicits have no "{" in some languages
  const hasBlock = item.newMods.filter(({ info }) =>
    TAKES_A_SLOT.has(info.type),
  );
  const blocks = textBlocks(item.rawText);
  const texts = new Map<ParsedModifier, string>();
  const own = blocks.slice(blocks.length - hasBlock.length);
  const implicits = item.newMods.filter(
    ({ info }) => info.type === ModifierType.Implicit,
  );
  if (blocks.length === hasBlock.length + implicits.length) {
    implicits.forEach((mod, i) => texts.set(mod, blocks[i]));
  }
  hasBlock.forEach((mod, i) => {
    texts.set(mod, own[i] || writeStats(mod));
  });

  const start: StartItem = {
    pool,
    unknown: 0,
    sim: {
      item: {
        pool,
        rarity: item.rarity as string as Rarity,
        itemLevel: item.itemLevel ?? 100,
        maxPerSide: item.category === ItemCategory.Jewel ? 2 : 3,
        mods: [],
      },
      enchants: [],
      implicits: [],
      notes: [],
      fresh: [],
      nextUid: 0,
      closed: item.isCorrupted ? "corrupted" : undefined,
    },
  };
  const { sim } = start;

  if (item.quality) {
    const type = item.qualityType?.toLowerCase() ?? "";
    const known = QUALITY_TYPES.find(
      ({ tag, label }) =>
        type.includes(label.toLowerCase()) || type.includes(tag),
    );
    sim.quality = {
      tag: known?.tag,
      label: known?.label ?? "",
      amount: item.quality,
    };
  }

  for (const parsed of item.newMods) {
    const { type, generation, tier } = parsed.info;
    if (type === ModifierType.Implicit) {
      const text = texts.get(parsed) || writeStats(parsed);
      sim.implicits.push(readRolls(text));
      continue;
    }
    if (type === ModifierType.Enchant && item.isCorrupted) {
      const shape = shapeOf(parsed);
      const known = data.enchants.find(
        (enchant) => shapeOfText(enchant.en) === shape,
      );
      sim.enchants.push({
        id: known?.id,
        template: writeStats(parsed),
        rolls: [],
      });
      continue;
    }
    if (!TAKES_A_SLOT.has(type)) continue;
    if (generation !== "prefix" && generation !== "suffix") continue;
    // the same text can be on a normal modifier and on a desecrated one
    const known = findMod(parsed, normal) ?? findMod(parsed, special);
    if (!known) start.unknown += 1;
    const uid = `item${sim.item.mods.length}`;
    sim.item.mods.push({
      uid,
      gen: generation,
      groups: known?.groups ?? [],
      adds: known?.adds,
      tags: known?.tags,
      level: known?.level ?? 1,
      isFractured: type === ModifierType.Fractured,
      isDesecrated: KINDS[type] === "desecrated",
      isCrafted: type === ModifierType.Crafted,
      kind: known?.domain === "conquerors" ? "bloodmark" : KINDS[type],
      source: known,
      tier: tier ?? undefined,
      ...readRolls(texts.get(parsed)!),
    });
  }
  start.sim = withSockets(sim, readSockets(item, pool, data));
  return start;
}

const shapeOfText = (text: string) =>
  text.split("\n").map(statShape).sort().join("\n");
const shapeOf = (parsed: ParsedModifier) =>
  parsed.stats
    .map((stat) => statShape(stat.stat.ref))
    .sort()
    .join("\n");
