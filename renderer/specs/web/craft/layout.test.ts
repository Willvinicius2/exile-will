import { describe, expect, it } from "vitest";
import type { BenchMaterial } from "@/web/craft/bench";
import { arrange, CAPACITY } from "@/web/craft/layout";

const material = (ref: string, group?: string): BenchMaterial => ({
  ref,
  group,
  kind: "use",
  does: "",
  blocked: null,
});
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => material(`m${i}`));
const cellsOf = (list: Array<{ column: number; row: number }>) =>
  new Set(list.map(({ column, row }) => `${column}:${row}`));

describe("bench layout", () => {
  it.each([1, 7, 24, 25, CAPACITY])("shows all of %i materials", (count) => {
    const { slots, empty } = arrange(many(count));
    expect(slots).toHaveLength(count);
    expect(cellsOf([...slots, ...empty]).size).toBe(CAPACITY);
  });

  it("leaves the middle for the item", () => {
    const { slots } = arrange(many(CAPACITY));
    const over = slots.filter(
      ({ column, row }) => column > 2 && column < 7 && row > 1 && row < 8,
    );
    expect(over).toEqual([]);
  });

  it("keeps a group on the same side", () => {
    const { slots } = arrange([
      ...many(4),
      ...["a", "b", "c"].map((ref) => material(ref, "group")),
    ]);
    const group = slots.filter(({ materials }) => materials[0].group);
    expect(new Set(group.map(({ column }) => column)).size).toBe(1);
  });

  it("shares slots when there are too many, from the lowest grade", () => {
    const names = Array.from({ length: 20 }, (_, i) => `Essence ${i}`);
    const { slots } = arrange(
      names.flatMap((name) => [
        material(`Perfect ${name}`, name),
        material(name, name),
        material(`Lesser ${name}`, name),
        material(`Greater ${name}`, name),
      ]),
    );
    expect(slots).toHaveLength(20);
    expect(slots[0].materials.map(({ ref }) => ref)).toEqual([
      "Lesser Essence 0",
      "Essence 0",
      "Greater Essence 0",
      "Perfect Essence 0",
    ]);
  });
});
