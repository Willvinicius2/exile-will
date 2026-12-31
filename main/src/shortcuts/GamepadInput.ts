import type { GamepadButton } from "../../../ipc/types";
import type { GamepadState } from "./XInput";

/** Out of 255. */
const TRIGGER_PRESSED = 50;
const STICK_MOVED = 12000;
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 90;
/** The second stick has this long to join before the first one counts. */
const HOLD_MS = { price: 500, list: 500, craft: 300 };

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
 * R3 shows the price, L3 opens the market list and both open the bench.
 *
 * The same buttons are used in the game. Someone who picks an item holds
 * nothing else, so anything more means that it's being played.
 */
export class ItemHold {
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
    if (action === "other" || (this.action === "craft" && action !== "craft")) {
      this.isSpent = true;
      return null;
    }
    if (action !== this.action) {
      this.action = action;
      this.since = null;
    }
    if (isMoving(state, action)) {
      this.since = null;
      return null;
    }
    this.since ??= now;
    if (now - this.since < HOLD_MS[action]) return null;
    this.isSpent = true;
    return action;
  }

  /** Requires the buttons to be released before the next hold. */
  reset() {
    this.since = null;
    this.isSpent = true;
  }
}

const L3 = 0x0040;
const R3 = 0x0080;

function heldAction(state: GamepadState): GamepadAction | "other" | null {
  if (isTriggerPressed(state)) return "other";
  switch (state.buttons) {
    case 0:
      return null;
    case L3:
      return "list";
    case R3:
      return "price";
    case L3 | R3:
      return "craft";
  }
  return "other";
}

function isTriggerPressed(state: GamepadState) {
  return (
    state.leftTrigger >= TRIGGER_PRESSED ||
    state.rightTrigger >= TRIGGER_PRESSED
  );
}

/** Pressing a stick also moves it, so only the other one counts. */
function isMoving(state: GamepadState, action: GamepadAction) {
  switch (action) {
    case "craft":
      return false;
    case "list":
      return isStickMoved({ ...state, leftX: 0, leftY: 0 });
    case "price":
      return isStickMoved({ ...state, rightX: 0, rightY: 0 });
  }
}

/** Nothing on the controller is touched. */
export function isIdle(state: GamepadState) {
  return (
    state.buttons === 0 && heldAction(state) === null && !isStickMoved(state)
  );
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
