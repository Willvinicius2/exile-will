import { describe, expect, it } from "vitest";
import {
  anchorOfRect,
  placeOfRect,
  rectOfAnchor,
  rectOfPlace,
} from "@/web/overlay/placement";

const screen = { width: 2560, height: 1440 };

describe("place of a window", () => {
  const size = { width: 1000, height: 800 };

  it("comes back to where it was left", () => {
    const rect = { ...size, x: 300, y: 500 };
    const place = placeOfRect(rect, screen, 8);
    const again = rectOfPlace(place, size, screen, 8);
    expect(again.x).toBeCloseTo(300);
    expect(again.y).toBeCloseTo(500);
  });

  it("stays inside of a smaller screen", () => {
    const rect = rectOfPlace(
      { x: 1, y: 1 },
      size,
      { width: 1280, height: 820 },
      8,
    );
    expect(rect).toMatchObject({ x: 272, y: 12 });
  });

  it("can't be dragged to the outside", () => {
    expect(placeOfRect({ ...size, x: -900, y: 9000 }, screen, 8)).toEqual({
      x: 0,
      y: 1,
    });
  });

  it("is in the middle when it takes the whole screen", () => {
    const full = { width: 2560, height: 1440 };
    expect(rectOfPlace({ x: 0, y: 1 }, full, screen, 12)).toMatchObject({
      x: 0,
      y: 0,
    });
  });
});

describe("anchor of a panel", () => {
  const size = { width: 400, height: 200 };

  it.each([
    [{ x: 10, y: 20 }, "tl"],
    [{ x: 2100, y: 20 }, "tr"],
    [{ x: 10, y: 1200 }, "bl"],
    [{ x: 2100, y: 1200 }, "br"],
  ])("at %o is held by %s and stays there", (point, pos) => {
    const rect = { ...size, ...point };
    const anchor = anchorOfRect(rect, screen);
    expect(anchor.pos).toBe(pos);
    const again = rectOfAnchor(anchor, size, screen);
    expect(again.x).toBeCloseTo(point.x);
    expect(again.y).toBeCloseTo(point.y);
  });
});
