import type { GamepadButton } from "../../../ipc/types";
import type { GamepadState } from "./XInput";

/** Out of 255. A light press already counts, half of the way was too much. */
const TRIGGER_PRESSED = 50;
const STICK_MOVED = 12000;
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 90;
/** One trigger waits longer, the other one may still be on its way. */
const HOLD_MS = { price: 450, list: 450, craft: 250 };

const BUTTONS: Array<[mask: number, button: GamepadButton]> = [
  [0x0001, "up"],
  [0x0002, "down"],
  [0x0004, "left"],
  [0x0008, "right"],
  [0x0100, "LB"],
  [0x0200, "RB"],
  [0x1000, "A"],
  [0x2000, "B"],
  [0x4000, "X"],
];
const REPEATS: GamepadButton[] = [
  "up",
  "down",
  "LB",
  "RB",
  "scroll-up",
  "scroll-down",
];

/** What each hold does with the item picked in the game. */
export type GamepadAction = "price" | "list" | "craft";

/**
 * LT shows the price, RT opens the market list and both open the bench.
 *
 * The triggers are skills in the game. Someone who picks an item holds nothing
 * else, so anything more means that it's being played.
 */
export class TriggerHold {
  private since: number | null = null;
  private action: GamepadAction | null = null;
  private isSpent = false;

  /** @returns the action once per hold */
  update(state: GamepadState, now: number): GamepadAction | null {
    const action = heldAction(state);
    if (!action) {
      this.since = null;
      this.action = null;
      this.isSpent = false;
      return null;
    }
    if (this.isSpent) return null;
    // letting go of one of the two isn't a new hold of the other
    if (state.buttons || (this.action === "craft" && action !== "craft")) {
      this.isSpent = true;
      return null;
    }
    if (action !== this.action) {
      this.action = action;
      this.since = null;
    }
    if (isStickMoved(state)) {
      this.since = null;
      return null;
    }
    this.since ??= now;
    if (now - this.since < HOLD_MS[action]) return null;
    this.isSpent = true;
    return action;
  }

  /** Requires the triggers to be released before the next hold. */
  reset() {
    this.since = null;
    this.isSpent = true;
  }
}

function heldAction(state: GamepadState): GamepadAction | null {
  const isLeft = state.leftTrigger >= TRIGGER_PRESSED;
  const isRight = state.rightTrigger >= TRIGGER_PRESSED;
  if (isLeft && isRight) return "craft";
  if (isLeft) return "price";
  return isRight ? "list" : null;
}

/** Nothing on the controller is touched. */
export function isIdle(state: GamepadState) {
  return state.buttons === 0 && !heldAction(state) && !isStickMoved(state);
}

function isStickMoved(state: GamepadState) {
  return [state.leftX, state.leftY, state.rightX, state.rightY].some(
    (axis) => Math.abs(axis) > STICK_MOVED,
  );
}

/** Turns the state of the controller into single presses. */
export class PressDetector {
  /** when the button repeats next */
  private held = new Map<GamepadButton, number>();

  update(state: GamepadState, now: number): GamepadButton[] {
    const down = pressedButtons(state);
    for (const button of this.held.keys()) {
      if (!down.has(button)) this.held.delete(button);
    }
    const presses: GamepadButton[] = [];
    for (const button of down) {
      const repeatAt = this.held.get(button);
      if (repeatAt === undefined) {
        this.held.set(button, now + REPEAT_DELAY_MS);
        presses.push(button);
      } else if (REPEATS.includes(button) && now >= repeatAt) {
        this.held.set(button, now + REPEAT_MS);
        presses.push(button);
      }
    }
    return presses;
  }

  /** What is already down doesn't count as a new press. */
  reset(state: GamepadState) {
    this.held.clear();
    for (const button of pressedButtons(state)) {
      this.held.set(button, Infinity);
    }
  }
}

export function pressedButtons(state: GamepadState): Set<GamepadButton> {
  const down = new Set<GamepadButton>();
  for (const [mask, button] of BUTTONS) {
    if (state.buttons & mask) down.add(button);
  }
  if (Math.abs(state.leftY) >= Math.abs(state.leftX)) {
    if (state.leftY > STICK_MOVED) down.add("up");
    if (state.leftY < -STICK_MOVED) down.add("down");
  } else {
    if (state.leftX > STICK_MOVED) down.add("right");
    if (state.leftX < -STICK_MOVED) down.add("left");
  }
  if (state.rightY > STICK_MOVED) down.add("scroll-up");
  if (state.rightY < -STICK_MOVED) down.add("scroll-down");
  return down;
}
