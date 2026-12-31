import type { GamepadButton } from "../../../ipc/types";
import type { GamepadState } from "./XInput";

/** Out of 255. */
const TRIGGER_PRESSED = 50;
const STICK_MOVED = 12000;
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 90;
/** A stick that stays down for longer is a hold, and a hold does nothing. */
const CLICK_MS = 350;
/** After one stick is clicked, the other one has this long to be clicked too. */
const SECOND_CLICK_MS = 140;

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
  [0x8000, "Y"],
  [0x0080, "R3"],
];
const REPEATS: GamepadButton[] = [
  "up",
  "down",
  "LB",
  "RB",
  "scroll-up",
  "scroll-down",
];

/** What each click does with the item picked in the game. */
export type GamepadAction = "price" | "list" | "craft";

/**
 * `start`: a stick went down, so the item has to be copied right now, while
 * the game is still listening to the controller.
 * `cancel`: it was not a click after all.
 */
export type ClickEvent = "start" | "cancel" | GamepadAction;

const L3 = 0x0040;
const R3 = 0x0080;
const STICKS = L3 | R3;

/**
 * A click of R3 shows the price, a click of L3 opens the market list, and a
 * click of both opens the bench. Holding does nothing.
 *
 * The same buttons are used in the game. Someone who picks an item touches
 * nothing else, so anything more means that it's being played.
 */
export class ItemClick {
  /** when the stick that is down now went down */
  private downAt: number | null = null;
  /** the sticks that were down at some point of this click */
  private sticks = 0;
  /** held for too long, or something else was touched meanwhile */
  private isSpoiled = false;
  /** a click of one stick, waiting to know if the other one follows */
  private first: { stick: number; upAt: number } | null = null;
  private waitsForRelease = false;

  update(state: GamepadState, now: number): ClickEvent | null {
    const down = state.buttons & STICKS;
    const isOtherUsed =
      (state.buttons & ~STICKS) !== 0 || isTriggerPressed(state);

    if (this.waitsForRelease) {
      if (down) return null;
      this.waitsForRelease = false;
    }

    if (down) {
      const isStart = this.downAt === null;
      if (isStart) {
        this.downAt = now;
        this.sticks = 0;
        this.isSpoiled = false;
      }
      this.sticks |= down;
      if (this.isSpoiled) return null;
      // right after the first click a stick can still be on its way back
      const isMoved = !this.first && isOtherMoved(state, this.sticks);
      if (isOtherUsed || isMoved || now - this.downAt! > CLICK_MS) {
        this.isSpoiled = true;
        const wasStarted = !isStart || this.first !== null;
        this.first = null;
        return wasStarted ? "cancel" : null;
      }
      return isStart && !this.first ? "start" : null;
    }

    if (this.downAt !== null) {
      // let go just now
      this.downAt = null;
      const { sticks, first } = this;
      if (this.isSpoiled) return null;
      this.first = null;
      if (isOtherUsed) return "cancel";
      if (sticks === STICKS || (first && first.stick !== sticks)) {
        return "craft";
      }
      // the same stick twice is still that stick alone
      if (first) return actionOf(sticks);
      this.first = { stick: sticks, upAt: now };
      return null;
    }

    if (this.first) {
      if (isOtherUsed) {
        this.first = null;
        return "cancel";
      }
      if (now - this.first.upAt >= SECOND_CLICK_MS) {
        const action = actionOf(this.first.stick);
        this.first = null;
        return action;
      }
    }
    return null;
  }

  /** Whatever is down now is not a click. */
  reset() {
    this.downAt = null;
    this.first = null;
    this.waitsForRelease = true;
  }
}

function actionOf(stick: number): GamepadAction {
  return stick === L3 ? "list" : "price";
}

function isTriggerPressed(state: GamepadState) {
  return (
    state.leftTrigger >= TRIGGER_PRESSED ||
    state.rightTrigger >= TRIGGER_PRESSED
  );
}

/** Pressing a stick also moves it, so only the other one counts. */
function isOtherMoved(state: GamepadState, sticks: number) {
  if (sticks === L3) return isStickMoved({ ...state, leftX: 0, leftY: 0 });
  if (sticks === R3) return isStickMoved({ ...state, rightX: 0, rightY: 0 });
  return false;
}

/** Nothing on the controller is touched. */
export function isIdle(state: GamepadState) {
  return (
    state.buttons === 0 && !isTriggerPressed(state) && !isStickMoved(state)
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
