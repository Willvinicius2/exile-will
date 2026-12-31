import { describe, expect, it } from "vitest";
import { closest } from "@/web/craft/gamepad";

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
});
