import { describe, expect, it } from "vitest";
import { closest, walk } from "@/web/craft/gamepad";

const box = (left: number, top: number, width = 10, height = 10) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe("walking through the bench", () => {
  const right = box(20, 0);
  const below = box(0, 20);
  const diagonal = box(20, 20);
  const boxes = [diagonal, right, below];

  it("goes to the closest button on that side", () => {
    expect(closest(box(0, 0), boxes, "right")).toBe(1);
    expect(closest(box(0, 0), boxes, "down")).toBe(2);
    expect(closest(diagonal, [right, below], "left")).toBe(1);
  });

  it("stays when there is nothing there", () => {
    expect(closest(box(0, 0), boxes, "up")).toBe(-1);
  });

  it("crosses the item to the slots on the other side", () => {
    expect(closest(box(0, 40), [box(80, 40), box(30, 0)], "right")).toBe(0);
  });

  it("prefers what is straight ahead to a closer one off to the side", () => {
    // the ring of the bench: a slot of the left column, the far column in the
    // same row and the top row right next to it
    const cell = (column: number, row: number) => box(column * 11, row * 11);
    const others = [cell(3, 1), cell(7, 3), cell(2, 2)];
    expect(closest(cell(2, 3), others, "right")).toBe(1);
    expect(closest(cell(3, 1), [cell(3, 8), cell(2, 2)], "down")).toBe(0);
    // nothing in the same row: the closest one of that side
    expect(closest(cell(7, 5), [cell(2, 4), cell(6, 8)], "left")).toBe(0);
  });

  describe("from one column to the next", () => {
    // suggestions, then the ring of materials, then the chances
    const suggestions = [box(0, 0, 30), box(0, 30, 30)];
    const ring = [box(40, 0), box(60, 0), box(40, 30), box(60, 30)];
    const chances = [box(80, 10, 30), box(80, 30, 30)];
    const zones = [suggestions, ring, chances];
    const without = (zone: number, idx: number) =>
      zones.map((boxes, at) =>
        at === zone ? boxes.filter((_, i) => i !== idx) : boxes,
      );

    it("stays among the materials while there is one on that side", () => {
      expect(walk(ring[0], without(1, 0), 1, "right")).toEqual({
        zone: 1,
        idx: 0,
      });
      expect(walk(ring[0], without(1, 0), 1, "down")).toEqual({
        zone: 1,
        idx: 1,
      });
    });

    it("leaves the ring only at its edge, to the side", () => {
      expect(walk(ring[3], without(1, 3), 1, "right")).toEqual({
        zone: 2,
        idx: 1,
      });
      expect(walk(ring[0], without(1, 0), 1, "left")).toEqual({
        zone: 0,
        idx: 0,
      });
      expect(walk(ring[0], without(1, 0), 1, "up")).toBeNull();
      expect(walk(ring[2], without(1, 2), 1, "down")).toBeNull();
    });

    it("comes back to the materials", () => {
      expect(walk(suggestions[1], without(0, 1), 0, "right")).toEqual({
        zone: 1,
        idx: 2,
      });
      expect(walk(chances[0], without(2, 0), 2, "left")).toEqual({
        zone: 1,
        idx: 1,
      });
    });

    it("skips a column with nothing to stop on", () => {
      const empty = [suggestions, [], chances];
      expect(
        walk(suggestions[0], [[suggestions[1]], [], chances], 0, "right"),
      ).toEqual({ zone: 2, idx: 0 });
      expect(
        walk(chances[1], [suggestions, [], [chances[0]]], 2, "left"),
      ).toEqual({ zone: 0, idx: 1 });
      expect(walk(chances[1], empty, 2, "right")).toBeNull();
    });
  });
});
