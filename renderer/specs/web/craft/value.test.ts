import { beforeAll, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { CraftData, loadCraftData } from "@/web/craft/data";
import { toSim } from "@/web/craft/sim-item";
import { modsForPool, Sim, SimMod } from "@/web/craft/simulate";
import { gameText, simToItem } from "@/web/craft/value";
import { createPresets } from "@/web/price-check/filters/create-presets";
import {
  complexityOf,
  createSimilarRequest,
  firstMatching,
  MAX_COMPLEXITY,
  modChoices,
  roomForMods,
  searchSteps,
} from "@/web/price-check/compact/estimate";
import { createTestCreateOptions } from "@specs/helper";
import {
  ArmourHighValueRareItem,
  HighDamageRareItem,
  MagicItem,
  NormalItem,
  RareWithImplicit,
  WandRareItem,
} from "@specs/Parser/items";

let data: CraftData;
beforeAll(async () => {
  setupTests();
  await init("en");
  data = await loadCraftData();
});

function open(rawText: string) {
  const item = parseClipboard(rawText).unwrapOr(null)!;
  const { sim } = toSim(item, data)!;
  return { item, sim };
}

const refsOf = (item: { statsByType: Array<{ stat: { ref: string } }> }) =>
  item.statsByType.map(({ stat }) => stat.ref).sort();

function withMods(sim: Sim, mods: SimMod[], rarity = sim.item.rarity): Sim {
  return { ...sim, item: { ...sim.item, rarity, mods } };
}

function searchFor(item: ReturnType<typeof simToItem>) {
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    listingType: "securable",
    collapseListings: "api",
    searchStatRange: 15,
  } as Parameters<typeof createPresets>[1]);
  const preset = presets.find((p) => p.id === active)!;
  const enabled = modChoices(preset.stats, true).filter((c) => c.enabled);
  const properties = enabled.filter((c) => c.isProperty).map((c) => c.stat);
  const mods = enabled.filter((c) => !c.isProperty).map((c) => c.stat);
  const steps = searchSteps(
    properties,
    mods,
    firstMatching(mods.length, "price"),
    roomForMods(preset.filters, properties, item),
  );
  return {
    mods,
    properties,
    requests: steps.map((step) =>
      createSimilarRequest(preset.filters, step.stats, item, step.matching),
    ),
  };
}

describe("value of the item on the bench", () => {
  it("writes a modifier like the game does", () => {
    const mod = {
      template: "+(85-99) to maximum Life\nAdds (1-4) to (60-71) Damage",
      rolls: [0.5, 0, 1],
    } as SimMod;
    expect(gameText(mod)).toBe(
      "+92(85-99) to maximum Life\nAdds 1(1-4) to 71(60-71) Damage",
    );
    expect(gameText({ ...mod, template: "+15% to Fire Resistance" })).toBe(
      "+15% to Fire Resistance",
    );
    expect(
      gameText({ template: "(1.5-2.5)% of Life", rolls: [0.5] } as SimMod),
    ).toBe("2(1.5-2.5)% of Life");
  });

  it("reads the item of the player the same way as the price check", () => {
    for (const sample of [RareWithImplicit, WandRareItem, MagicItem]) {
      const { item, sim } = open(sample.rawText);
      const same = simToItem(item, sim);
      expect(refsOf(same)).toEqual(refsOf(item));
      expect(same.rarity).toBe(item.rarity);
      for (const calc of same.statsByType) {
        const before = item.statsByType.find(
          (other) =>
            other.stat.ref === calc.stat.ref && other.type === calc.type,
        )!;
        expect(calc.sources[0].contributes?.value).toBeCloseTo(
          before.sources[0].contributes?.value ?? NaN,
          0,
        );
      }
    }
  });

  it("compares a weapon and an armour by their modifiers", () => {
    for (const sample of [HighDamageRareItem, ArmourHighValueRareItem]) {
      const { item, sim } = open(sample.rawText);
      const same = simToItem(item, sim);
      // what the item itself says is in the modifiers, not in the damage
      expect(same.weaponPHYSICAL).toBeUndefined();
      expect(same.armourAR).toBeUndefined();
      const { properties, mods, requests } = searchFor(same);
      expect(JSON.stringify(properties)).not.toMatch(
        /item\.(total_dps|armour)/,
      );
      expect(mods.length).toBeGreaterThanOrEqual(3);
      for (const request of requests) {
        expect(request.query.filters.equipment_filters?.filters.dps).toBe(
          undefined,
        );
        expect(complexityOf(request)).toBeLessThanOrEqual(MAX_COMPLEXITY);
      }
    }
  });

  it("knows the modifiers that a material brings", () => {
    const { item, sim } = open(NormalItem.rawText);
    const pool = modsForPool(data.mods, sim.item.pool);
    let known = 0;
    for (const source of pool) {
      const crafted = simToItem(
        item,
        withMods(
          sim,
          [
            {
              uid: "sim0",
              gen: source.gen,
              groups: source.groups,
              level: source.level,
              isFractured: false,
              source,
              template: source.en,
              rolls: [],
            },
          ],
          "Magic",
        ),
      );
      const [mod] = crafted.newMods.slice(-1);
      expect(mod.info.generation).toBe(source.gen);
      if (
        mod.stats.length &&
        mod.stats.every(({ stat }) => ModifierType.Explicit in stat.trade.ids)
      ) {
        known += 1;
      }
    }
    // the few that are left out are not on the trade site either
    expect(known / pool.length).toBeGreaterThan(0.97);
  });

  it("searches for what the bench made", () => {
    const { item, sim } = open(NormalItem.rawText);
    const pool = modsForPool(data.mods, sim.item.pool);
    const life = pool.find((mod) => /to maximum Life$/.test(mod.en))!;
    const crafted = simToItem(
      item,
      withMods(
        sim,
        [
          {
            uid: "sim0",
            gen: life.gen,
            groups: life.groups,
            level: life.level,
            isFractured: true,
            kind: "fractured",
            source: life,
            template: life.en,
            rolls: [1],
          },
        ],
        "Magic",
      ),
    );
    expect(crafted.rarity).toBe("Magic");
    expect(crafted.isFractured).toBe(true);
    const { requests, mods } = searchFor(crafted);
    expect(mods).toHaveLength(1);
    // the same total that the price check uses
    const [, top] = /\((\d+)-(\d+)\)/.exec(life.en)!.slice(1).map(Number);
    expect(mods[0].roll!.value).toBe(top);
    expect(requests[0].query.stats.at(-1)!.filters).toMatchObject([
      { id: "pseudo.pseudo_total_life", value: { min: mods[0].roll!.min } },
    ]);
    expect(mods[0].roll!.min).toBeLessThanOrEqual(top);
  });
});
