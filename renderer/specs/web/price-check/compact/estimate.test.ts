import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { RareItem, RareWithImplicit } from "@specs/Parser/items";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTestCreateOptions } from "@specs/helper";
import type { PricingResult } from "@/web/price-check/trade/pathofexile-trade";
import {
  createSimilarRequest,
  matchSteps,
  modChoices,
  priceRange,
  sellerPrices,
} from "@/web/price-check/compact/estimate";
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
  return createSimilarRequest(preset.filters, preset.stats, item, matching);
}

const listing = (
  accountName: string,
  priceAmount: number,
  priceCurrency = "divine",
) => ({ accountName, priceAmount, priceCurrency }) as PricingResult;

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

    const choices = modChoices(preset.stats, true);
    expect(choices.length).toBeGreaterThanOrEqual(3);
    expect(choices.every((c) => c.enabled && !c.stat.disabled)).toBe(true);

    const [first, second] = choices.filter((c) => !c.isProperty);
    first.stat.roll!.min = 7;
    const { query } = createSimilarRequest(
      preset.filters,
      [first.stat, second.stat],
      item,
      2,
    );
    const count = query.stats.find(
      (group) => group.type === "count" && group.value?.min === 2,
    )!;
    expect(count.filters).toHaveLength(2);
    expect(count.filters[0].value?.min).toBe(7);
  });

  it("compares a weapon by dps", () => {
    const { query } = requestFor(RareItem.rawText, 1);
    expect(JSON.stringify(query.filters)).toContain('"dps":{"min":');
  });

  it("relaxes the number of matching modifiers, at most 2 searches", () => {
    expect(matchSteps(6)).toEqual([5, 3]);
    expect(matchSteps(4)).toEqual([4, 2]);
    expect(matchSteps(1)).toEqual([1]);
    expect(matchSteps(0)).toEqual([0]);
    expect(matchSteps(6, "price")).toEqual([4, 3]);
    expect(matchSteps(3, "price")).toEqual([2]);
    expect(matchSteps(1, "price")).toEqual([1]);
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
