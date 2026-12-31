import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { effectScope, EffectScope, nextTick, shallowRef } from "vue";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { ParsedItem, parseClipboard } from "@/parser";
import { CraftData, loadCraftData } from "@/web/craft/data";
import { toSim } from "@/web/craft/sim-item";
import type { Sim } from "@/web/craft/simulate";
import { ItemValue, useItemValue } from "@/web/craft/value";
import { RareWithImplicit, WandRareItem } from "@specs/Parser/items";

let data: CraftData;
beforeAll(async () => {
  setupTests();
  await init("en");
  data = await loadCraftData();
});

function open(rawText: string) {
  const item = parseClipboard(rawText).unwrapOr(null)!;
  return { item, sim: toSim(item, data)!.sim };
}
const without = (sim: Sim, count: number): Sim => ({
  ...sim,
  item: { ...sim.item, mods: sim.item.mods.slice(count) },
});
const worth = (min: number): ItemValue => ({
  state: "ok",
  range: { min, max: min + 1 },
  count: "9",
});

describe("asking for the value on the bench", () => {
  let scope: EffectScope;
  beforeEach(() => {
    vi.useFakeTimers();
    scope = effectScope();
  });
  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
  });

  function bench(estimate: (item: ParsedItem) => Promise<ItemValue>) {
    const { item, sim } = open(RareWithImplicit.rawText);
    const parsed = shallowRef<ParsedItem | null>(item);
    const moments = shallowRef([sim]);
    const value = scope.run(() => useItemValue(parsed, moments, estimate))!;
    return { parsed, moments, sim, ...value };
  }

  it("never searches on its own", async () => {
    const estimate = vi.fn(async () => worth(2));
    const { moments, sim, value, parsed } = bench(estimate);
    await vi.advanceTimersByTimeAsync(60_000);
    moments.value = [sim, without(sim, 1)];
    await vi.advanceTimersByTimeAsync(60_000);
    const other = open(WandRareItem.rawText);
    parsed.value = other.item;
    moments.value = [other.sim];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(estimate).not.toHaveBeenCalled();
    expect(value.value.state).toBe("off");
  });

  it("searches the item of that moment, and remembers it", async () => {
    const estimate = vi
      .fn<(item: ParsedItem) => Promise<ItemValue>>()
      .mockResolvedValueOnce(worth(2))
      .mockResolvedValueOnce(worth(5));
    const { moments, sim, value, before, search } = bench(estimate);
    await search();
    expect(value.value.range!.min).toBe(2);
    expect(before.value).toBeUndefined();

    const used = without(sim, 1);
    moments.value = [sim, used];
    expect(value.value.state).toBe("off");
    expect(before.value!.range!.min).toBe(2);
    await search();
    expect(value.value.range!.min).toBe(5);
    expect(estimate.mock.calls[1][0].newMods.length).toBe(
      estimate.mock.calls[0][0].newMods.length - 1,
    );

    // undo
    moments.value = [sim];
    expect(value.value.range!.min).toBe(2);
    expect(before.value).toBeUndefined();
    expect(estimate).toHaveBeenCalledTimes(2);
  });

  it("counts one search when the button is pressed again", async () => {
    let answer!: (value: ItemValue) => void;
    const estimate = vi.fn(
      async () => await new Promise<ItemValue>((resolve) => (answer = resolve)),
    );
    const { moments, sim, value, before, search } = bench(estimate);
    const first = search();
    search();
    expect(estimate).toHaveBeenCalledTimes(1);
    // a material is used before the answer comes
    moments.value = [sim, without(sim, 1)];
    answer(worth(3));
    await first;
    expect(value.value.state).toBe("off");
    expect(before.value!.range!.min).toBe(3);
  });

  it("waits for the limit of the trade site", async () => {
    const estimate = vi
      .fn<(item: ParsedItem) => Promise<ItemValue>>()
      .mockRejectedValueOnce(new Error("Retry after 4 seconds"))
      .mockRejectedValueOnce(new Error("Retry after 40 seconds"))
      .mockResolvedValue(worth(2));
    const { value, wait, search } = bench(estimate);
    const first = search();
    await vi.advanceTimersByTimeAsync(4000);
    await first;
    expect(estimate).toHaveBeenCalledTimes(2);
    expect(wait.value).toBe(40);
    expect(value.value.state).toBe("off");
    await search();
    expect(estimate).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(39_000);
    expect(wait.value).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(wait.value).toBe(0);
    expect(estimate).toHaveBeenCalledTimes(2);
    await search();
    expect(value.value.state).toBe("ok");
  });

  it("drops an answer of the item before", async () => {
    let answer!: (value: ItemValue) => void;
    const { parsed, moments, value, search } = bench(
      async () => await new Promise<ItemValue>((resolve) => (answer = resolve)),
    );
    const first = search();
    // the same item copied again
    parsed.value = open(RareWithImplicit.rawText).item;
    moments.value = [...moments.value];
    answer(worth(3));
    await first;
    await nextTick();
    expect(value.value.state).toBe("off");
  });
});
