import { describe, expect, it } from "vitest";
import {
  HoldDetector,
  PressDetector,
} from "../../../../../main/src/shortcuts/GamepadInput";
import { movePick, stepMin } from "@/web/price-check/compact/gamepad";

const idle = {
  buttons: 0,
  leftTrigger: 0,
  rightTrigger: 0,
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
};
const Y = { ...idle, buttons: 0x8000 };
const L3 = { ...idle, buttons: 0x0040 };
const L3R3 = { ...idle, buttons: 0x00c0, rightX: 30000 };

describe("holding a button", () => {
  it("fires once, only after half a second", () => {
    const hold = HoldDetector.forList();
    expect(hold.update(Y, 0)).toBe(false);
    expect(hold.update(Y, 499)).toBe(false);
    expect(hold.update(Y, 500)).toBe(true);
    expect(hold.update(Y, 2000)).toBe(false);
    hold.update(idle, 2100);
    hold.update(Y, 2200);
    expect(hold.update(Y, 2700)).toBe(true);
  });

  it("ignores a hold together with another button", () => {
    const hold = HoldDetector.forList();
    hold.update(Y, 0);
    hold.update({ ...Y, buttons: 0xc000 }, 100);
    expect(hold.update(Y, 1000)).toBe(false);
  });

  it("waits until the stick stops", () => {
    const hold = HoldDetector.forList();
    hold.update({ ...Y, leftX: 30000 }, 0);
    expect(hold.update({ ...Y, leftX: 30000 }, 900)).toBe(false);
    hold.update(Y, 1000);
    expect(hold.update(Y, 1500)).toBe(true);
  });

  it("needs both sticks for the price", () => {
    const hold = HoldDetector.forPrice();
    hold.update(L3, 0);
    expect(hold.update(L3, 900)).toBe(false);
    hold.update(L3R3, 1000);
    expect(hold.update(L3R3, 1300)).toBe(true);
  });
});

describe("presses", () => {
  it("repeats directions, but not A", () => {
    const presses = new PressDetector();
    const state = { ...idle, buttons: 0x1002 };
    expect(presses.update(state, 0)).toEqual(["down", "A"]);
    expect(presses.update(state, 100)).toEqual([]);
    expect(presses.update(state, 400)).toEqual(["down"]);
  });

  it("ignores what was down before the list opened", () => {
    const presses = new PressDetector();
    const state = { ...idle, buttons: 0x2000 };
    presses.reset(state);
    expect(presses.update(state, 5000)).toEqual([]);
    presses.update(idle, 5100);
    expect(presses.update(state, 5200)).toEqual(["B"]);
  });
});

describe("moving in the list", () => {
  const layout = { mods: 2, hasNeeded: true, rows: 3 };

  it("goes through both columns", () => {
    let pick = movePick({ kind: "row", idx: 1 }, "right", layout);
    expect(pick).toEqual({ kind: "mod", idx: 0 });
    for (let i = 0; i < 9; i += 1) pick = movePick(pick, "down", layout);
    expect(pick).toEqual({ kind: "search", idx: 0 });
    expect(movePick(pick, "up", layout).kind).toBe("needed");
    expect(movePick(pick, "left", layout)).toEqual({ kind: "row", idx: 0 });
  });

  it("recovers when lines are gone", () => {
    const row = { kind: "row", idx: 9 } as const;
    expect(movePick(row, null, layout).idx).toBe(2);
    expect(movePick(row, null, { ...layout, rows: 0 }).kind).toBe("mod");
    expect(movePick(row, "down", { mods: 0, hasNeeded: false, rows: 0 })).toBe(
      row,
    );
  });
});

it("changes the minimum in steps that fit the value", () => {
  const roll = { value: 110, min: 93, dp: false } as never;
  expect(stepMin(roll, 1)).toBe(99);
  const small = { value: 1.5, min: 1.2, dp: true } as never;
  expect(stepMin(small, -1)).toBeLessThan(1.2);
});
