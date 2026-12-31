import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import {
  ArmourHighValueRareItem,
  HighDamageRareItem,
  ItemAllTheModifierTypes,
  NewExplicitTypeDefinitions,
  RareItem,
  RareWithImplicit,
  WandRareItem,
} from "@specs/Parser/items";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTestCreateOptions } from "@specs/helper";
import type { PricingResult } from "@/web/price-check/trade/pathofexile-trade";
import {
  complexityOf,
  createSimilarRequest,
  FIRST_COMPARED,
  MAX_COMPLEXITY,
  modChoices,
  priceRange,
  roomForMods,
  searchSteps,
  sellerPrices,
} from "@/web/price-check/compact/estimate";
import {
  emptyMods,
  emptySides,
  emptyLabel,
} from "@/web/price-check/compact/empty";
import { pickCurrentLeague } from "@/web/background/Leagues";

function requestFor(text: string, matching: number) {
  const item = parseClipboard(text)._unsafeUnwrap();
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    listingType: "securable",
    collapseListings: "api",
    searchStatRange: 15,
  } as Parameters<typeof createPresets>[1]);
  const preset = presets.find((p) => p.id === active)!;
  return createSimilarRequest(preset.filters, preset.stats, item, { matching });
}

const listing = (
  accountName: string,
  priceAmount: number,
  priceCurrency = "divine",
) => ({ accountName, priceAmount, priceCurrency }) as PricingResult;

function ringChoices() {
  const item = parseClipboard(RareWithImplicit.rawText)._unsafeUnwrap();
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    listingType: "securable",
    collapseListings: "api",
    searchStatRange: 15,
  } as Parameters<typeof createPresets>[1]);
  const preset = presets.find((p) => p.id === active)!;
  return { choices: modChoices(preset.stats, item), preset, item };
}

describe("compact price", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    setupTests();
    await init("en");
  });

  it("compares a ring by its modifiers", () => {
    const { query } = requestFor(RareWithImplicit.rawText, 3);
    const count = query.stats.find(
      (group) => group.type === "count" && group.value?.min === 3,
    )!;
    expect(count.filters.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(count)).not.toContain("stat_1263695895"); // light radius
    expect(count.filters.every((f) => !f.disabled)).toBe(true);
  });

  it("lets the player choose the modifiers", () => {
    const item = parseClipboard(RareWithImplicit.rawText)._unsafeUnwrap();
    const { presets, active } = createPresets(item, {
      ...createTestCreateOptions(),
      searchStatRange: 15,
    } as Parameters<typeof createPresets>[1]);
    const preset = presets.find((p) => p.id === active)!;

    const choices = modChoices(preset.stats, item);
    expect(choices.length).toBeGreaterThanOrEqual(3);
    expect(choices.every((c) => !c.stat.disabled)).toBe(true);
    expect(
      choices.filter((c) => c.enabled && !c.isProperty).length,
    ).toBeLessThanOrEqual(FIRST_COMPARED);

    const [first, second] = choices.filter((c) => !c.isProperty);
    first.stat.roll!.min = 7;
    const { query } = createSimilarRequest(
      preset.filters,
      [first.stat, second.stat],
      item,
      { matching: 2 },
    );
    const count = query.stats.find(
      (group) => group.type === "and" && group.filters.length === 2,
    )!;
    expect(count.filters[0].value?.min).toBe(7);
  });

  it("compares a weapon by dps", () => {
    const { query } = requestFor(RareItem.rawText, 1);
    expect(JSON.stringify(query.filters)).toContain('"dps":{"min":');
  });

  it("counts the cost of a search like the trade site does", () => {
    // each of these was sent to the real site, which answers with the cost
    type Request = Parameters<typeof complexityOf>[0];
    const stat = { id: "explicit.stat_3299347043", value: { min: 10 } };
    const lines = (count: number) => Array.from({ length: count }, () => stat);
    const type = {
      filters: { category: { option: "ring" }, rarity: { option: "x" } },
    };
    const request = (query: object) =>
      ({ query: { status: { option: "securable" }, ...query } }) as Request;

    const cost = (stats: object[], filters: object = { type_filters: type }) =>
      complexityOf(request({ stats, filters }));
    expect(cost([{ type: "and", filters: lines(1) }], {})).toBe(30);
    expect(cost([{ type: "and", filters: lines(1) }])).toBe(45);
    expect(cost([{ type: "and", filters: lines(6) }])).toBe(70);
    expect(cost([{ type: "and", filters: lines(9) }])).toBe(85);
    expect(cost([{ type: "count", filters: lines(4) }])).toBe(65);
    expect(cost([{ type: "count", filters: lines(9) }])).toBe(90);
    expect(
      cost([
        { type: "and", filters: [] },
        { type: "and", filters: lines(1) },
      ]),
    ).toBe(50);
    expect(
      cost([
        { type: "not", filters: lines(1) },
        { type: "and", filters: lines(1) },
      ]),
    ).toBe(55);
    expect(
      cost([{ type: "and", filters: [stat, { ...stat, disabled: true }] }]),
    ).toBe(45);

    const and1 = [{ type: "and", filters: lines(1) }];
    const flag = { option: "false" };
    expect(
      cost(and1, {
        type_filters: type,
        trade_filters: { filters: { collapse: { option: "true" } } },
      }),
    ).toBe(55);
    expect(
      cost(and1, {
        type_filters: type,
        misc_filters: {
          filters: { corrupted: flag, mirrored: flag, sanctified: flag },
        },
      }),
    ).toBe(65);
    expect(
      cost(and1, {
        type_filters: type,
        equipment_filters: {
          filters: { rune_sockets: { min: 2 }, dps: {}, edps: {} },
        },
      }),
    ).toBe(65);
    expect(
      complexityOf(
        request({ type: "Anel de Safira", stats: and1, filters: { type } }),
      ),
    ).toBe(50);
  });

  it("never asks for something that the trade site refuses", () => {
    const samples = [
      RareWithImplicit,
      NewExplicitTypeDefinitions,
      ItemAllTheModifierTypes,
      HighDamageRareItem,
      ArmourHighValueRareItem,
      WandRareItem,
    ];
    for (const sample of samples) {
      const item = parseClipboard(sample.rawText)._unsafeUnwrap();
      const { presets, active } = createPresets(item, {
        ...createTestCreateOptions(),
        listingType: "securable",
        collapseListings: "api",
        searchStatRange: 15,
      } as Parameters<typeof createPresets>[1]);
      const preset = presets.find((p) => p.id === active)!;
      const choices = modChoices(preset.stats, item);
      const properties = choices.filter((c) => c.isProperty).map((c) => c.stat);
      const mods = choices.filter((c) => !c.isProperty).map((c) => c.stat);
      // more than any item has
      const many = [...mods, ...mods, ...mods, ...mods, ...mods]
        .slice(0, 14)
        .map((stat) => ({ ...stat }));
      const room = roomForMods(preset.filters, properties, item);
      expect(room.all).toBeGreaterThanOrEqual(6);
      expect(room.counted).toBe(room.all - 1);

      for (let total = 1; total <= many.length; total += 1) {
        const picked = many.slice(0, total);
        for (let needed = 1; needed <= total; needed += 1) {
          const steps = searchSteps(properties, picked, needed, room);
          expect(steps.length).toBeLessThanOrEqual(2);
          for (const step of steps) {
            const { stats, matching } = step;
            const request = createSimilarRequest(
              preset.filters,
              stats,
              item,
              step,
            );
            expect(complexityOf(request)).toBeLessThanOrEqual(MAX_COMPLEXITY);
            expect(matching).toBeGreaterThan(0);
            expect(request.query.filters.type_filters).toBeDefined();
          }
        }
      }
    }
  });

  it("keeps every filter while the search is cheap", () => {
    const { choices, preset, item } = ringChoices();
    const mods = choices.filter((c) => !c.isProperty).map((c) => c.stat);
    const [all, looser] = searchSteps([], mods.slice(0, 4), 4);
    expect(all.matching).toBe(4);
    expect(looser).toMatchObject({ matching: 2 });

    const few = createSimilarRequest(preset.filters, mods.slice(0, 2), item, {
      matching: 2,
    });
    expect(few.query.filters.trade_filters?.filters.collapse).toBeDefined();
    expect(few.query.filters.misc_filters?.filters.mirrored).toBeDefined();
    // the empty group costs as much as a modifier
    expect(few.query.stats.every((group) => group.filters.length)).toBe(true);

    const six = [...mods, ...mods].slice(0, 6).map((stat) => ({ ...stat }));
    const many = createSimilarRequest(preset.filters, six, item, {
      matching: 6,
    });
    expect(many.query.stats.at(-1)!.filters).toHaveLength(6);
    expect(complexityOf(many)).toBeLessThanOrEqual(MAX_COMPLEXITY);
  });

  it("compares by the ones that matter when there is no room", () => {
    const { choices } = ringChoices();
    const mods = choices.filter((c) => !c.isProperty).map((c) => c.stat);
    const many = [...mods, ...mods].slice(0, 6).map((stat) => ({ ...stat }));
    const [all, looser] = searchSteps([], many, 6, { all: 5, counted: 4 });
    expect(all.stats).toHaveLength(5);
    expect(all.matching).toBe(5);
    expect(looser.stats).toHaveLength(4);
    expect(looser.matching).toBe(2);

    const [some] = searchSteps([], many, 5, { all: 5, counted: 4 });
    expect(some.stats).toHaveLength(4);
    expect(some.matching).toBe(4);
  });

  it("searches without a minimum", () => {
    const { choices, preset, item } = ringChoices();
    const [first] = choices.filter((c) => !c.isProperty);
    expect(first.firstMin).toBe(first.stat.roll!.min);
    first.stat.roll!.min = undefined;
    const { query } = createSimilarRequest(preset.filters, [first.stat], item, {
      matching: 1,
    });
    const sent = query.stats.flatMap((group) => group.filters);
    expect(sent.at(-1)!.value?.min).toBeUndefined();
  });

  it("compares only with items that have as much room left", () => {
    // two modifiers: one prefix and one suffix
    const text = RareWithImplicit.rawText;
    const [head, ...rest] = text.split(/(?=\{ (?:Prefix|Suffix) Modifier)/);
    const prefix = rest.find((mod) => mod.startsWith("{ Prefix"))!;
    const suffix = rest.find((mod) => mod.startsWith("{ Suffix"))!;
    const item = parseClipboard(
      head + prefix.replace(/\n-+[^]*$/, "\n") + suffix,
    )._unsafeUnwrap();
    const { presets, active } = createPresets(item, {
      ...createTestCreateOptions(),
      listingType: "securable",
      searchStatRange: 15,
    } as Parameters<typeof createPresets>[1]);
    const preset = presets.find((p) => p.id === active)!;
    const choices = modChoices(preset.stats, item);
    expect(choices[0]).toMatchObject({
      enabled: true,
      empty: { prefix: 2, suffix: 2 },
    });
    expect(emptyLabel(choices[0].empty!)).toBe("4 modificadores vazios");
    expect(emptySides(choices[0].empty!)).toBe("2 prefixos e 2 sufixos");
    expect(emptyLabel({ prefix: 0, suffix: 1 })).toBe("1 modificador vazio");
    expect(emptySides({ prefix: 0, suffix: 1 })).toBe("1 sufixo");

    const properties = choices.filter((c) => c.isProperty).map((c) => c.stat);
    const mods = choices.filter((c) => !c.isProperty).map((c) => c.stat);
    const room = roomForMods(preset.filters, properties, item);
    const search = (required: typeof properties) =>
      searchSteps(required, mods, mods.length, room).map((step) =>
        createSimilarRequest(preset.filters, step.stats, item, step)
          .query.stats.flatMap((group) => group.filters)
          .filter(({ id }) => id.includes("number_of_empty"))
          .map(({ id, value }) => [id.split("_").at(-2), value?.min]),
      );
    const [strict, loose] = search(properties);
    expect(strict).toEqual([
      ["prefix", 2],
      ["suffix", 2],
    ]);
    expect(loose).toEqual([["affix", 4]]);
    // the player turned it off
    const off = search(properties.filter((stat) => stat !== choices[0].stat));
    expect(off.flat()).toEqual([]);
  });

  it("says nothing about room on a full item", () => {
    const item = parseClipboard(HighDamageRareItem.rawText)._unsafeUnwrap();
    expect(emptyMods(item, [])).toBeNull();
  });

  it("keeps one price per seller and skips unknown currency", () => {
    const rates: Record<string, number> = { divine: 1, exalted: 0.01 };
    const prices = sellerPrices(
      [
        listing("a", 3),
        listing("a", 2),
        listing("b", 100, "exalted"),
        listing("c", 1, "odd"),
      ],
      (currency, amount) =>
        currency in rates ? rates[currency] * amount : undefined,
    );
    expect(prices).toEqual([1, 2]);
  });

  it("drops bait listings", () => {
    expect(priceRange([0.01, 3, 3, 4, 5])).toEqual({ min: 3, max: 3 });
    expect(priceRange([2, 6])).toEqual({ min: 2, max: 2 });
    expect(priceRange([])).toBeNull();
  });

  it("picks the current league in any order", () => {
    const ids = (...list: string[]) => list.map((id) => ({ id }));
    expect(
      pickCurrentLeague(
        ids(
          "Conquerors of Wraeclast",
          "HC Conquerors of Wraeclast",
          "Standard",
          "Hardcore",
        ),
      ),
    ).toBe("Conquerors of Wraeclast");
    expect(pickCurrentLeague(ids("Standard", "Hardcore", "New"))).toBe("New");
    expect(pickCurrentLeague(ids("Standard", "Hardcore"))).toBe("Standard");
  });
});
