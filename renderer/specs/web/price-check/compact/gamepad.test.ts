import { describe, expect, it } from "vitest";
import {
  ItemClick,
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
// pressing a stick also moves it
const R3 = { ...idle, buttons: 0x0080, rightX: 30000 };
const L3 = { ...idle, buttons: 0x0040, leftX: 30000 };
const both = { ...R3, buttons: 0x00c0, leftX: 30000 };

/** Feeds the same state every 16 ms, as the app does. */
function run(
  click: ItemClick,
  steps: Array<[state: typeof idle, until: number]>,
) {
  const events: string[] = [];
  let now = 0;
  for (const [state, until] of steps) {
    for (; now < until; now += 16) {
      const event = click.update(state, now);
      if (event) events.push(event);
    }
  }
  return events;
}

describe("clicking over an item", () => {
  it("copies when the stick goes down and acts when it comes up", () => {
    expect(
      run(new ItemClick(), [
        [R3, 100],
        [idle, 400],
      ]),
    ).toEqual(["start", "price"]);
    expect(
      run(new ItemClick(), [
        [L3, 100],
        [idle, 400],
      ]),
    ).toEqual(["start", "list"]);
  });

  it("does nothing when the stick is held", () => {
    expect(
      run(new ItemClick(), [
        [R3, 600],
        [idle, 1200],
      ]),
    ).toEqual(["start", "cancel"]);
  });

  it("opens the bench when both are clicked together", () => {
    for (const first of [L3, R3]) {
      expect(
        run(new ItemClick(), [
          [first, 48],
          [both, 150],
          [first, 180],
          [idle, 600],
        ]),
      ).toEqual(["start", "craft"]);
    }
  });

  it("opens the bench when one is clicked right after the other", () => {
    expect(
      run(new ItemClick(), [
        [L3, 80],
        [idle, 130],
        [R3, 220],
        [idle, 700],
      ]),
    ).toEqual(["start", "craft"]);
  });

  it("clicks one after the other when there is time in between", () => {
    expect(
      run(new ItemClick(), [
        [L3, 80],
        [idle, 500],
        [R3, 580],
        [idle, 900],
      ]),
    ).toEqual(["start", "list", "start", "price"]);
  });

  it("does not open the bench when the second one is held", () => {
    expect(
      run(new ItemClick(), [
        [L3, 80],
        [idle, 130],
        [R3, 800],
        [idle, 1200],
      ]),
    ).toEqual(["start", "cancel"]);
  });

  it("counts the same stick twice as that stick", () => {
    expect(
      run(new ItemClick(), [
        [R3, 60],
        [idle, 100],
        [R3, 160],
        [idle, 600],
      ]),
    ).toEqual(["start", "price"]);
  });

  it("ignores a click together with another button", () => {
    expect(
      run(new ItemClick(), [
        [{ ...L3, rightTrigger: 200 }, 100],
        [idle, 400],
      ]),
    ).toEqual([]);
    expect(
      run(new ItemClick(), [
        [L3, 48],
        [{ ...L3, buttons: L3.buttons | 0x1000 }, 100],
        [idle, 400],
      ]),
    ).toEqual(["start", "cancel"]);
  });

  it("ignores a click while the other stick is moving", () => {
    expect(
      run(new ItemClick(), [
        [{ ...R3, leftX: 30000 }, 100],
        [idle, 400],
      ]),
    ).toEqual([]);
  });

  it("forgets a click when another button comes right after it", () => {
    expect(
      run(new ItemClick(), [
        [R3, 80],
        [{ ...idle, buttons: 0x2000 }, 400],
      ]),
    ).toEqual(["start", "cancel"]);
  });

  it("waits for the release after a panel is closed", () => {
    const click = new ItemClick();
    click.reset();
    expect(
      run(click, [
        [R3, 100],
        [idle, 400],
        [R3, 480],
        [idle, 800],
      ]),
    ).toEqual(["start", "price"]);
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
