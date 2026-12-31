import { describe, expect, it } from "vitest";
import {
  PressDetector,
  TriggerHold,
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
const LT = { ...idle, leftTrigger: 200 };
const RT = { ...idle, rightTrigger: 200 };
const both = { ...LT, ...{ rightTrigger: 200 } };

describe("holding the triggers", () => {
  it("fires once per hold", () => {
    const hold = new TriggerHold();
    expect(hold.update(LT, 0)).toBe(null);
    expect(hold.update(LT, 449)).toBe(null);
    expect(hold.update(LT, 450)).toBe("price");
    expect(hold.update(LT, 2000)).toBe(null);
    hold.update(idle, 2100);
    hold.update(RT, 2200);
    expect(hold.update(RT, 2650)).toBe("list");
  });

  it("counts a light press", () => {
    const hold = new TriggerHold();
    const light = { ...idle, leftTrigger: 60 };
    hold.update(light, 0);
    expect(hold.update(light, 450)).toBe("price");
  });

  it("opens the bench when the second trigger is late", () => {
    const hold = new TriggerHold();
    hold.update(LT, 0);
    expect(hold.update(both, 400)).toBe(null);
    expect(hold.update(both, 650)).toBe("craft");
    // released one after the other
    expect(hold.update(RT, 700)).toBe(null);
    expect(hold.update(RT, 2000)).toBe(null);
  });

  it("does not open the list when both are let go too early", () => {
    const hold = new TriggerHold();
    hold.update(both, 0);
    hold.update(RT, 100);
    expect(hold.update(RT, 1000)).toBe(null);
  });

  it("ignores a hold together with another button", () => {
    const hold = new TriggerHold();
    hold.update(LT, 0);
    hold.update({ ...LT, buttons: 0x4000 }, 100);
    expect(hold.update(LT, 1000)).toBe(null);
  });

  it("waits until the stick stops", () => {
    const hold = new TriggerHold();
    expect(hold.update({ ...RT, leftX: 30000 }, 0)).toBe(null);
    expect(hold.update({ ...RT, leftX: 30000 }, 900)).toBe(null);
    hold.update(RT, 1000);
    expect(hold.update(RT, 1450)).toBe("list");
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
