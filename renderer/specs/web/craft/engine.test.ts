import { beforeAll, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init, ITEM_BY_REF } from "@/assets/data";
import { parseClipboard } from "@/parser";
import {
  loadCraftData,
  CraftData,
  essencesOf,
  weightsFor,
} from "@/web/craft/data";
import { essencesFor } from "@/web/craft/advice";
import { toCraftItem } from "@/web/craft/item";
import {
  CraftItem,
  CraftMod,
  eligibleMods,
  tryStep,
  WeightOf,
  Step,
} from "@/web/craft/engine";
import { CURRENCIES, OMENS, OTHERS } from "@/web/craft/currencies";
import {
  RareItem,
  MagicItem,
  NormalItem,
  HighDamageRareItem,
  ArmourHighValueRareItem,
  WandRareItem,
  FracturedItem,
  RequiresOneAttribute,
} from "@specs/Parser/items";

const equal = () => 1;
const exalt: Step = { adds: 1, to: "Rare" };

function mod(id: string, more: Partial<CraftMod> = {}): CraftMod {
  return {
    id,
    domain: "item",
    gen: "prefix",
    type: id,
    groups: [id],
    level: 1,
    tags: [],
    spawn: [["ring", 1]],
    en: id,
    pt: id,
    ...more,
  };
}
const ring: CraftItem = {
  pool: { domain: "item", tags: ["ring", "default"] },
  rarity: "Rare",
  itemLevel: 80,
  mods: [],
  maxPerSide: 3,
};
const on = (id: string, more = {}) => ({
  gen: "prefix" as const,
  groups: [id],
  isFractured: false,
  level: 1,
  ...more,
});
const outcomes = (
  all: CraftMod[],
  item: CraftItem,
  step: Step,
  weightOf: WeightOf,
) => tryStep(all, item, step, weightOf, () => false).outcomes;
const chanceOf = (list: ReturnType<typeof outcomes>, id: string) =>
  list.find((o) => o.mod.id === id)?.chance ?? 0;

describe("craft engine", () => {
  it("shares the chance by weight", () => {
    const all = [mod("a"), mod("b", { gen: "suffix" })];
    const result = outcomes(all, ring, exalt, (m) => (m.id === "a" ? 3 : 1));
    expect(chanceOf(result, "a")).toBeCloseTo(0.75);
    expect(chanceOf(result, "b")).toBeCloseTo(0.25);
  });

  it("never repeats a group, passes the item level or fills a full side", () => {
    const all = [
      mod("a"),
      mod("b", { level: 81 }),
      mod("c"),
      mod("d", { gen: "suffix" }),
    ];
    const ids = (mods: ReturnType<typeof on>[]) =>
      eligibleMods(all, ring, mods, exalt).map((m) => m.id);
    expect(ids([on("a")])).toEqual(["c", "d"]);
    expect(ids([on("x"), on("y"), on("z")])).toEqual(["d"]);
  });

  it("uses the first tag that matches, with the tags of the modifiers", () => {
    const all = [
      mod("a", {
        spawn: [
          ["no_fire", 0],
          ["ring", 1],
        ],
      }),
    ];
    expect(eligibleMods(all, ring, [], exalt)).toHaveLength(1);
    expect(
      eligibleMods(all, ring, [on("b", { adds: ["no_fire"] })], exalt),
    ).toHaveLength(0);
  });

  it("keeps the best tier of a modifier that is below the minimum", () => {
    const all = [
      mod("a1", { type: "a", level: 10 }),
      mod("a2", { type: "a", level: 20 }),
      mod("b1", { type: "b", level: 10 }),
      mod("b2", { type: "b", level: 60 }),
    ];
    const step = { ...exalt, minLevel: 50 };
    expect(eligibleMods(all, ring, [], step).map((m) => m.id)).toEqual([
      "a2",
      "b2",
    ]);
  });

  it("chaos opens the slot of what it removes, but never of a fractured", () => {
    const all = [mod("a"), mod("b"), mod("c", { gen: "suffix" })];
    const mods = [on("a"), on("x"), on("y", { isFractured: true })];
    const step: Step = { adds: 1, removes: "any", to: "Rare" };
    const result = outcomes(all, { ...ring, mods }, step, equal);
    // without "a": a, b, c. without "x": b, c
    expect(chanceOf(result, "a")).toBeCloseTo(1 / 6);
    expect(chanceOf(result, "b")).toBeCloseTo(1 / 6 + 1 / 4);
    const locked = [on("a", { isFractured: true })];
    expect(outcomes(all, { ...ring, mods: locked }, step, equal)).toEqual([]);
  });

  it("removes the lowest modifier with whittling", () => {
    const all = [mod("a"), mod("b")];
    const mods = [on("a", { level: 5 }), on("b", { level: 50 })];
    const step: Step = { adds: 1, removes: "lowest", to: "Rare" };
    const result = outcomes(all, { ...ring, mods }, step, equal);
    expect(chanceOf(result, "a")).toBe(1);
  });

  it("adds two different modifiers, and alchemy adds four", () => {
    const all = ["a", "b", "c", "d"].flatMap((id) => [
      mod(id),
      mod(`${id}2`, { gen: "suffix" }),
    ]);
    const sum = (step: Step) =>
      outcomes(all, ring, step, equal).reduce((s, o) => s + o.chance, 0);
    expect(sum({ ...exalt, adds: 2 })).toBeCloseTo(2);
    expect(sum({ adds: 4, clears: true, to: "Rare" })).toBeCloseTo(4);
    // 1/8 for the first one, 1/6 for the second if "a" is not in the way
    const two = tryStep(
      all,
      ring,
      { ...exalt, adds: 2 },
      equal,
      (m) => m.id === "a",
    );
    expect(two.wanted).toBeCloseTo(1 / 8 + (7 / 8) * (1 / 7));
  });
});

describe("craft with real items", () => {
  let data: CraftData;
  const parse = (text: string) => parseClipboard(text)._unsafeUnwrap();
  beforeAll(async () => {
    setupTests();
    await init("en");
    data = await loadCraftData();
  });

  it("every crafting item exists in the items data", () => {
    const refs = [...CURRENCIES, ...OMENS, ...OTHERS].map((c) => c.ref);
    expect(refs.filter((ref) => !ITEM_BY_REF("ITEM", ref))).toEqual([]);
  });

  it("reads every modifier of a rare item", () => {
    const item = toCraftItem(parse(RareItem.rawText), data)!;
    expect(item.unknown).toBe(0);
    expect(item.mods.map((m) => m.gen)).toEqual([
      "prefix",
      "prefix",
      "prefix",
      "suffix",
    ]);
    const result = outcomes(data.mods, item, exalt, equal);
    expect(result.length).toBeGreaterThan(20);
    expect(result.every((o) => o.mod.gen === "suffix")).toBe(true);
    expect(result.reduce((s, o) => s + o.chance, 0)).toBeCloseTo(1);
  });

  it("reads the modifiers of every kind of equipment", () => {
    const read = [
      NormalItem,
      MagicItem,
      HighDamageRareItem,
      ArmourHighValueRareItem,
      WandRareItem,
      FracturedItem,
      RequiresOneAttribute,
    ].map(({ rawText }) => {
      const parsed = parse(rawText);
      const item = toCraftItem(parsed, data);
      return [parsed.info.refName, item?.mods.length, item?.unknown];
    });
    expect(read).toEqual([
      ["Divine Crown", 0, 0],
      ["Temple Maul", 2, 0],
      ["Siege Crossbow", 6, 0],
      ["Soldier Cuirass", 6, 0],
      ["Withered Wand", 4, 0],
      // two from essences, and one with numbers from an older patch
      ["Obliterator Bow", 6, 3],
      ["Dunerunner Sandals", 0, 0],
    ]);
  });
});

describe("estimates", () => {
  let data: CraftData;
  beforeAll(async () => {
    setupTests();
    await init("en");
    data = await loadCraftData();
  });
  const poolOf = (base: string) => data.pools[data.bases[base]];

  it("covers every kind of item that players craft", () => {
    for (const base of ["Sapphire Ring", "Stellar Amulet", "Heavy Belt"]) {
      const weightOf = weightsFor(data, poolOf(base))!;
      const outcomesOf = eligibleMods(
        data.mods,
        { pool: poolOf(base), itemLevel: 82, maxPerSide: 3 },
        [],
        exalt,
      );
      expect(outcomesOf.length).toBeGreaterThan(20);
      expect(new Set(outcomesOf.map(weightOf)).size).toBeGreaterThan(1);
      expect(outcomesOf.every((mod) => weightOf(mod) > 0)).toBe(true);
    }
  });

  it("has a page for each pool", () => {
    expect(data.estimates!.pools.length).toBe(data.pools.length);
  });

  it("only has essences that the program knows", () => {
    for (const byRef of Object.values(data.estimates!.essences)) {
      for (const ref of Object.keys(byRef)) {
        expect(ITEM_BY_REF("ITEM", ref), ref).toBeTruthy();
      }
    }
  });

  it("offers the essences that fit the rarity and the free groups", () => {
    const pool = poolOf("Sapphire Ring");
    const refs = (rarity: "Magic" | "Rare", mods: CraftItem["mods"] = []) =>
      essencesFor(essencesOf(data, pool), {
        all: data.mods,
        item: { pool, rarity, itemLevel: 82, mods, maxPerSide: 3 },
        weightOf: equal,
        isWanted: () => false,
        priceOf: () => undefined,
      }).map(({ ref }) => ref);
    expect(refs("Magic")).toContain("Essence of the Body");
    expect(refs("Magic")).not.toContain("Perfect Essence of the Mind");
    expect(refs("Rare")).toContain("Perfect Essence of the Mind");
    expect(refs("Rare")).not.toContain("Essence of the Body");
    expect(refs("Magic", [on("IncreasedLife")])).not.toContain(
      "Essence of the Body",
    );
  });
});
