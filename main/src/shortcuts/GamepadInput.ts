import type { GamepadButton } from "../../../ipc/types";
import type { GamepadState } from "./XInput";

const TRIGGER_PRESSED = 128;
const STICK_MOVED = 12000;
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 90;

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

const Y = 0x8000;
const STICK_CLICKS = 0x0040 | 0x0080;

/**
 * The same buttons are skills in the game. Someone who picks an item holds
 * nothing else, so anything more means that it's being played.
 */
export class HoldDetector {
  private since: number | null = null;
  private isSpent = false;

  constructor(
    private buttons: number,
    private holdMs: number,
    /** clicking the sticks also moves them a little */
    private ignoreSticks: boolean,
  ) {}

  /** Y opens the market list. */
  static forList() {
    return new HoldDetector(Y, 500, false);
  }

  /** L3 and R3 together show only the price. */
  static forPrice() {
    return new HoldDetector(STICK_CLICKS, 300, true);
  }

  /** @returns true once per hold */
  update(state: GamepadState, now: number): boolean {
    if ((state.buttons & this.buttons) !== this.buttons) {
      this.since = null;
      this.isSpent = false;
      return false;
    }
    if (this.isSpent) return false;
    if (state.buttons !== this.buttons || isTriggerPressed(state)) {
      this.isSpent = true;
      return false;
    }
    if (!this.ignoreSticks && isStickMoved(state)) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    if (now - this.since < this.holdMs) return false;
    this.isSpent = true;
    return true;
  }

  /** Requires the buttons to be released before the next hold. */
  reset() {
    this.since = null;
    this.isSpent = true;
  }
}

/** Nothing on the controller is touched. */
export function isIdle(state: GamepadState) {
  return (
    state.buttons === 0 && !isTriggerPressed(state) && !isStickMoved(state)
  );
}

function isTriggerPressed(state: GamepadState) {
  return (
    state.leftTrigger >= TRIGGER_PRESSED ||
    state.rightTrigger >= TRIGGER_PRESSED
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
