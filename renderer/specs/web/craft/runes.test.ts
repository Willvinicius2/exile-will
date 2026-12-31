import { beforeAll, describe, expect, it } from "vitest";
import { ref } from "vue";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import type { BenchState } from "@/web/craft/bench";
import { useBench } from "@/web/craft/useBench";
import {
  BowThreeAugments,
  NormalItem,
  RareItem,
  SpectreIncSpirit,
} from "@specs/Parser/items";

beforeAll(async () => {
  setupTests();
  await init("en");
});

async function open(rawText: string) {
  const item = ref(parseClipboard(rawText).unwrapOr(null));
  const { bench } = useBench(item, { wanted: {} } as never);
  await expect.poll(() => bench.value, { timeout: 5000 }).toBeTruthy();
  return {
    get state() {
      return bench.value!.state;
    },
    use: (name: string) => bench.value!.use(name),
    undo: () => bench.value!.undo(),
    toggleOmen: (name: string) => bench.value!.toggleOmen(name),
    /** why the item can't take it now */
    why: (name: string) =>
      bench
        .value!.state.tabs.flatMap((tab) => tab.materials)
        .find((each) => each.ref === name)!.blocked,
  };
}

const refsOf = (state: BenchState, id: string) =>
  state.tabs.find((tab) => tab.id === id)?.materials.map(({ ref }) => ref) ??
  [];
const sockets = (state: BenchState) =>
  state.item.sockets.map((socket) => socket.ref);
const bow = (row: string) =>
  RareItem.rawText.replace(
    /--------\nItem Level/,
    `${row}--------\nItem Level`,
  );
const WITH_SOCKETS = bow("--------\nSockets: S S\n");

describe("runes on the bench", () => {
  it("lists what the item takes now", async () => {
    const { state } = await open(RareItem.rawText);
    expect(refsOf(state, "runes")).toContain("Perfect Iron Rune");
    expect(refsOf(state, "runes")).toContain("Lesser Tempered Rune");
    expect(refsOf(state, "uniqueRunes")).toContain("Serle's Triumph");
    expect(refsOf(state, "essence")).toContain("Bloodbound Essence");
    const omens = state.tabs.flatMap((tab) =>
      tab.materials.map(({ ref }) => ref),
    );
    expect(omens).toContain("Omen of the Blessed");
    expect(omens).toContain("Omen of Chance");
    expect(omens).toContain("Omen of the Ancients");
    expect(omens).not.toContain("Omen of Corruption");
    expect(omens).not.toContain("Omen of Dextral Coronation");
    expect(omens).not.toContain("Omen of Greater Annulment");
  });

  it("reads the runes of the item, and leaves the bound ones", async () => {
    const bench = await open(BowThreeAugments.rawText);
    expect(sockets(bench.state)).toContain("Perfect Iron Rune");
    expect(bench.state.item.sockets).toHaveLength(3);
    bench.use("Greater Iron Rune");
    const { question } = bench.state;
    if (question?.kind !== "pick") throw new Error("no question");
    const bound = bench.state.item.sockets.filter((each) => each.isBound);
    for (const { id } of bound) expect(question.ids).not.toContain(id);
  });

  it("opens the sockets and fills them", async () => {
    const bench = await open(NormalItem.rawText);
    const before = bench.state.item.sockets.length;
    expect(bench.why("Artificer's Orb")).toBeNull();
    bench.use("Artificer's Orb");
    expect(bench.state.item.sockets).toHaveLength(before + 1);
    bench.use("Lesser Iron Rune");
    expect(sockets(bench.state)).toContain("Lesser Iron Rune");
    bench.use("Masterwork Rune");
    expect(sockets(bench.state)).toContain("Iron Rune");
    bench.undo();
    expect(sockets(bench.state)).toContain("Lesser Iron Rune");
  });

  it("gives one more suffix with Serle's Triumph, only once", async () => {
    const bench = await open(WITH_SOCKETS);
    expect(bench.state.item.max).toEqual({ prefix: 3, suffix: 3 });
    bench.use("Serle's Triumph");
    expect(bench.state.item.max).toEqual({ prefix: 3, suffix: 4 });
    expect(bench.why("Serle's Triumph")).toBeTruthy();
    bench.undo();
    expect(bench.state.item.max.suffix).toBe(3);
  });

  it("lets one crafted modifier on the item, two with a rune", async () => {
    const bench = await open(WITH_SOCKETS);
    const essence = refsOf(bench.state, "essence").filter((name) =>
      name.startsWith("Perfect"),
    );
    const usable = essence.filter((name) => !bench.why(name));
    expect(usable.length).toBeGreaterThan(1);
    bench.use(usable[0]);
    const again = usable.filter((name) => !bench.why(name));
    expect(again).toHaveLength(0);
    bench.use("Astrid's Creativity");
    expect(usable.filter((name) => !bench.why(name)).length).toBeGreaterThan(0);
  });

  it("says which rune a modifier needs", async () => {
    const { state } = await open(SpectreIncSpirit.rawText);
    expect(refsOf(state, "idols")).toContain("Bat Idol");
    expect(refsOf(state, "runes")).not.toContain("Artificer's Orb");
  });

  it("only makes uniques from a Normal item", async () => {
    const rare = await open(RareItem.rawText);
    expect(rare.why("Orb of Chance")).toBeTruthy();
    const bench = await open(NormalItem.rawText);
    bench.toggleOmen("Omen of the Ancients");
    bench.use("Orb of Chance");
    expect(bench.state.item.closed).toMatch(/único/i);
    bench.undo();
    bench.toggleOmen("Omen of Chance");
    bench.use("Orb of Chance");
    expect(bench.state.item.closed).not.toBe("Destruído");
  });
});
