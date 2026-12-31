import { beforeAll, describe, expect, it } from "vitest";
import { ref } from "vue";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { isUsuallyWanted, tierNumbers } from "@/web/craft/advice";
import {
  CraftData,
  essencesOf,
  loadCraftData,
  weightsFor,
} from "@/web/craft/data";
import { canSpawn, seededRandom, slotsOf } from "@/web/craft/engine";
import {
  Material,
  materialsFor,
  omensForItem,
  runesFor,
  BenchOmen,
} from "@/web/craft/materials";
import { readRolls, toSim } from "@/web/craft/sim-item";
import {
  answer,
  bestTargets,
  forecast,
  modsForPool,
  modText,
  Sim,
  use,
  whyBlocked,
  withOmen,
  World,
  writeRolls,
} from "@/web/craft/simulate";
import { suggest } from "@/web/craft/suggest";
import { useBench } from "@/web/craft/useBench";
import {
  ArmourHighValueRareItem,
  FracturedItem,
  HighDamageRareItem,
  MagicItem,
  NormalItem,
  RareItem,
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
  const { sim, pool } = toSim(item, data)!;
  const mods = modsForPool(data.mods, pool);
  const tags = new Set(pool.tags);
  const tiers = tierNumbers(
    mods.filter((mod) => canSpawn(mod, pool.domain, tags)),
  );
  const world: World = {
    mods,
    enchants: data.enchants,
    weightOf: weightsFor(data, pool) ?? (() => 1),
    tierOf: (mod) => tiers.get(mod),
    textOf: (mod) => mod.en,
    isWanted: (mod) => isUsuallyWanted(mod) && (tiers.get(mod) ?? 1) <= 3,
    random: seededRandom(),
    uniques: { ofBase: ["Same base"], ofClass: ["Same base", "Other"] },
  };
  const materials = [
    ...materialsFor(sim.item, essencesOf(data, pool), mods),
    ...(sim.sockets ? runesFor(sim.item, data.augments, ({ en }) => en) : []),
  ];
  return { sim, world, materials, omens: omensForItem(sim.item, materials) };
}
type Opened = ReturnType<typeof open>;

const find = ({ materials }: Opened, name: string) =>
  materials.find(({ ref }) => ref === name)!;
const omensOf = ({ omens }: Opened, ...names: string[]) =>
  names.map((name) => omens.find(({ ref }) => ref === name)!);

function isLegal({ item, closed, sockets }: Sim) {
  if (closed) return;
  for (const gen of ["prefix", "suffix"] as const) {
    expect(
      item.mods.filter((mod) => mod.gen === gen).length,
    ).toBeLessThanOrEqual(slotsOf(item, item.rarity, item.mods, gen));
  }
  // Fire and Cold turned into Lightning are two of the same
  if (sockets?.augments.some((each) => each?.ref.endsWith("of Aldur"))) return;
  const groups = item.mods.flatMap((mod) => mod.groups);
  expect(new Set(groups).size).toBe(groups.length);
}

/** Uses it many times and compares with what the screen says. */
function compare(opened: Opened, material: Material, on: BenchOmen[] = []) {
  const { sim, world } = opened;
  const TIMES = 2500;
  const told = forecast(sim, material, on, world);
  const seen = new Map<string, number>();
  const gone = new Map<string, number>();
  let wanted = 0;
  const count = (map: Map<string, number>, key: string) =>
    map.set(key, (map.get(key) ?? 0) + 1 / TIMES);
  for (let i = 0; i < TIMES; i += 1) {
    let change = use(sim, material, on, world);
    if (change.sim.pending?.kind === "pick") {
      const targets = bestTargets(sim, material, world);
      const { uid } = targets[i % targets.length];
      change = answer(change.sim, uid, opened.materials, world)!;
    }
    const { pending, item } = change.sim;
    const fresh =
      pending?.kind === "reveal"
        ? pending.options
        : item.mods.filter((mod) => change.sim.fresh.includes(mod.uid));
    if (told.outcomes.length) {
      fresh.forEach((mod) => count(seen, mod.source!.id));
      if (fresh.some((mod) => world.isWanted(mod.source!))) wanted += 1 / TIMES;
    }
    sim.item.mods
      .filter((mod) => !item.mods.some(({ uid }) => uid === mod.uid))
      .forEach((mod) => count(gone, mod.uid));
    if (i < 50 && !pending) isLegal(change.sim);
  }
  const at = [material.ref, ...on.map(({ ref }) => ref)].join(" + ");
  if (told.wanted !== undefined) {
    expect(Math.abs(told.wanted - wanted), `${at}: wanted`).toBeLessThan(0.05);
  }
  for (const { mod, chance } of told.outcomes) {
    const off = Math.abs(chance - (seen.get(mod.id) ?? 0));
    expect(off, `${at}: ${mod.id}`).toBeLessThan(0.05);
  }
  for (const { id, chance } of told.losses) {
    const off = Math.abs(chance - (gone.get(id) ?? 0));
    expect(off, `${at}: loses ${id}`).toBeLessThan(0.05);
  }
  const known = new Set(told.outcomes.map(({ mod }) => mod.id));
  if (told.outcomes.length) {
    for (const id of seen.keys()) expect(known, at).toContain(id);
  }
}

const ITEMS = {
  normal: NormalItem,
  magic: MagicItem,
  bow: RareItem,
  strongBow: HighDamageRareItem,
  armour: ArmourHighValueRareItem,
  wand: WandRareItem,
  fractured: FracturedItem,
};

describe("craft simulation", () => {
  it("reads the numbers of the item and writes them again", () => {
    const text = "Adds 32(26-39) to 59(44-66) Physical Damage";
    const { template, rolls } = readRolls(text);
    expect(template).toBe("Adds (26-39) to (44-66) Physical Damage");
    expect(writeRolls(template, rolls)).toBe("Adds 32 to 59 Physical Damage");
    expect(writeRolls("(-25--15)% to X", [1])).toBe("-15% to X");
    expect(writeRolls("(3.81-4.4)%", [1])).toBe("4.4%");
  });

  it("shows the modifiers as the game wrote them", () => {
    const { sim } = open(FracturedItem.rawText);
    expect(sim.item.mods.map(modText)).toContain(
      "54% increased Physical Damage\n+113 to Accuracy Rating",
    );
    expect(sim.item.mods.map(modText)).toContain(
      "+4.4% to Critical Hit Chance",
    );
    expect(sim.item.mods.find((mod) => mod.isFractured)?.kind).toBe(
      "fractured",
    );
  });

  it.each(Object.entries(ITEMS))(
    "says the same chances that come, on a %s item",
    (_, { rawText }) => {
      const opened = open(rawText);
      for (const material of opened.materials) {
        // nothing in the runes depends on luck
        if (["runes", "uniqueRunes", "cores"].includes(material.tab)) continue;
        if (whyBlocked(opened.sim, material, [], opened.world)) continue;
        compare(opened, material);
      }
    },
    120_000,
  );

  it("says the same chances with omens", () => {
    const opened = open(RareItem.rawText);
    for (const material of opened.materials) {
      for (const omen of opened.omens.filter((each) => each.works(material))) {
        if (omen.ref === "Omen of Putrefaction") continue;
        if (omen.ref === "Omen of Abyssal Echoes") continue;
        if (whyBlocked(opened.sim, material, [omen], opened.world)) continue;
        compare(opened, material, [omen]);
      }
    }
  }, 120_000);

  it("lets the player choose one of the three desecrated modifiers", () => {
    const opened = open(ArmourHighValueRareItem.rawText);
    const { sim, world, materials } = opened;
    const [echoes] = omensOf(opened, "Omen of Abyssal Echoes");
    const bone = find(opened, "Ancient Rib");
    const { sim: asked } = use(sim, bone, [echoes], world);
    expect(asked.pending?.kind).toBe("reveal");
    expect(whyBlocked(asked, bone, [], world)).toBeTruthy();
    const { sim: again } = answer(asked, "reroll", materials, world)!;
    const { pending } = again;
    if (pending?.kind !== "reveal") throw new Error("no options");
    expect(pending.options).toHaveLength(3);
    expect(answer(again, "reroll", materials, world)).toBeNull();
    const [chosen] = pending.options;
    const { sim: done } = answer(again, chosen.uid, materials, world)!;
    expect(done.pending).toBeUndefined();
    expect(done.item.mods).toContain(chosen);
    isLegal(done);
    expect(whyBlocked(done, bone, [], world)).toMatch(/dessacrado/);
  });

  it("replaces everything with Omen of Putrefaction", () => {
    const opened = open(ArmourHighValueRareItem.rawText);
    const { world, materials } = opened;
    const on = omensOf(opened, "Omen of Putrefaction");
    let { sim } = use(opened.sim, find(opened, "Preserved Rib"), on, world);
    for (let i = 0; i < 6; i += 1) {
      if (sim.pending?.kind !== "reveal") throw new Error("no options");
      const { uid } = sim.pending.options[0];
      sim = answer(sim, uid, materials, world)!.sim;
    }
    expect(sim.item.mods).toHaveLength(6);
    expect(sim.item.mods.every((mod) => mod.isDesecrated)).toBe(true);
    expect(sim.closed).toBe("corrupted");
  });

  it("marks the modifier that the player chooses", () => {
    const opened = open(ArmourHighValueRareItem.rawText);
    const { sim, world, materials } = opened;
    const mark = find(opened, "Undying Hide");
    const { sim: asked } = use(sim, mark, [], world);
    if (asked.pending?.kind !== "pick") throw new Error("no question");
    const [id] = asked.pending.ids;
    const old = sim.item.mods.find((mod) => mod.uid === id)!;
    const { sim: done } = answer(asked, id, materials, world)!;
    isLegal(done);
    const fresh = done.item.mods.find(({ uid }) => done.fresh.includes(uid))!;
    expect(fresh).toMatchObject({ gen: old.gen, isFractured: true });
    // more marks go together, until something else is used
    expect(whyBlocked(done, mark, [], world)).toBeNull();
    const { sim: later } = use(done, find(opened, "Divine Orb"), [], world);
    expect(whyBlocked(later, mark, [], world)).toMatch(/travado/);
  });

  it("closes the item with a Vaal Orb", () => {
    const opened = open(RareItem.rawText);
    const { sim } = use(opened.sim, find(opened, "Vaal Orb"), [], opened.world);
    expect(sim.closed).toBe("corrupted");
    for (const material of opened.materials) {
      const { do: what } = material.action;
      if (["architect", "sacrifice", "socket"].includes(what)) continue;
      expect(whyBlocked(sim, material, [], opened.world)).toBeTruthy();
    }
  });

  it("goes on for a long time without breaking the rules", () => {
    const random = seededRandom();
    const choose = <T>(list: T[]) => list[Math.floor(random() * list.length)];
    for (const { rawText } of Object.values(ITEMS)) {
      const opened = open(rawText);
      const { world, materials, omens } = opened;
      for (let round = 0; round < 12; round += 1) {
        let { sim } = opened;
        for (let i = 0; i < 25 && sim.closed !== "destroyed"; i += 1) {
          const on = withOmen([], choose(omens));
          const usable = materials.filter(
            (each) =>
              !whyBlocked(
                sim,
                each,
                on.filter((omen) => omen.works(each)),
                world,
              ),
          );
          const material = choose(usable);
          if (!material) break;
          const works = on.filter((omen) => omen.works(material));
          forecast(sim, material, works, world);
          sim = use(sim, material, works, world).sim;
          while (sim.pending) {
            const id =
              sim.pending.kind === "pick"
                ? choose(sim.pending.ids)
                : choose(sim.pending.options).uid;
            sim = answer(sim, id, materials, world)!.sim;
          }
          isLegal(sim);
        }
      }
    }
  }, 120_000);

  it("suggests only what can be used, and fast", () => {
    for (const { rawText } of Object.values(ITEMS)) {
      const { sim, world, materials, omens } = open(rawText);
      const from = performance.now();
      const list = suggest(sim, materials, omens, world, () => 0.1);
      const time = performance.now() - from;
      expect(list.length).toBeGreaterThan(0);
      expect(time).toBeLessThan(2000);
      for (const { ref: name, omens: refs } of list) {
        const on = omens.filter((omen) => refs.includes(omen.ref));
        const material = materials.find((each) => each.ref === name)!;
        expect(whyBlocked(sim, material, on, world)).toBeNull();
      }
    }
  });

  it("gives the screen the same item after undoing", async () => {
    const item = ref(parseClipboard(RareItem.rawText).unwrapOr(null));
    const { bench, problem } = useBench(item, { wanted: {} } as never);
    await expect.poll(() => bench.value, { timeout: 5000 }).toBeTruthy();
    expect(problem.value).toBeNull();
    const before = bench.value!.state;
    const names = before.tabs.flatMap((tab) => tab.materials);
    for (const { ref: name } of names) bench.value!.preview(name);
    expect(before.tabs.map(({ id }) => id)).toContain("abyss");
    expect(before.tabs.map(({ id }) => id)).toContain("runes");
    bench.value!.use("Divine Orb");
    bench.value!.use("Chaos Orb");
    expect(bench.value!.state.history).toHaveLength(2);
    const { can, cannot } = bench.value!.preview("Chaos Orb")!;
    const keys = new Set(can.map(({ key }) => key));
    expect(cannot.some(({ key }) => keys.has(key))).toBe(false);
    bench.value!.undo();
    bench.value!.undo();
    expect(bench.value!.state.item).toEqual(before.item);
    expect(bench.value!.state.history).toHaveLength(0);
  });
});
