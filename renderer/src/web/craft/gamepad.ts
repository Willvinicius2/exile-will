import { nextTick, onUnmounted, Ref } from "vue";
import type { GamepadButton } from "@ipc/types";
import { Host } from "@/web/background/IPC";

export type Direction = "up" | "down" | "left" | "right";
export type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** @returns the index of the closest box on that side, -1 when it's the last */
export function closest(from: Box, boxes: Box[], direction: Direction) {
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((box, idx) => {
    const ahead = {
      up: from.top - box.bottom,
      down: box.top - from.bottom,
      left: from.left - box.right,
      right: box.left - from.right,
    }[direction];
    // the borders can touch, and the zoom leaves fractions
    if (ahead < -2) return;
    const isVertical = direction === "up" || direction === "down";
    const [start, end] = isVertical
      ? (["left", "right"] as const)
      : (["top", "bottom"] as const);
    const aside = Math.max(0, box[start] - from[end], from[start] - box[end]);
    const middle = Math.abs(
      (box[start] + box[end]) / 2 - (from[start] + from[end]) / 2,
    );
    const score = Math.max(0, ahead) + aside * 3 + middle * 0.1;
    if (score < bestScore) {
      best = idx;
      bestScore = score;
    }
  });
  return best;
}

const SCROLL_STEP = 120;

/** Walks through the buttons of the bench, B is handled before it gets here. */
export function useGamepad(
  panel: Ref<HTMLElement | undefined>,
  isOn: () => boolean,
  use: () => void,
) {
  /** where the controller was, the button itself can be gone after a use */
  let last: Box | null = null;

  const all = (selector: string) =>
    Array.from(panel.value?.querySelectorAll<HTMLElement>(selector) ?? []);

  function focus(el: HTMLElement | undefined) {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest" });
    last = el.getBoundingClientRect();
  }
  function current() {
    const el = document.activeElement;
    return el instanceof HTMLElement && panel.value?.contains(el) ? el : null;
  }

  /** The answers when there is a question, otherwise the first material. */
  function focusFirst() {
    if (!isOn()) return;
    const answer = all("[data-gamepad-answer]")[0];
    if (answer) focus(answer);
    else if (!current()) restore();
  }
  function restore() {
    const buttons = all("button:not(:disabled), input");
    const boxes = buttons.map((el) => el.getBoundingClientRect());
    if (last) {
      const { left, top } = last;
      const away = boxes.map((box) =>
        Math.hypot(box.left - left, box.top - top),
      );
      focus(buttons[away.indexOf(Math.min(...away))]);
    } else {
      focus(all("[data-gamepad-slot]")[0]);
    }
  }

  function move(direction: Direction) {
    const el = current();
    if (!el) return restore();
    const others = all("button:not(:disabled), input").filter(
      (other) => other !== el && !other.contains(el) && !el.contains(other),
    );
    const at = closest(
      el.getBoundingClientRect(),
      others.map((other) => other.getBoundingClientRect()),
      direction,
    );
    focus(others[at]);
  }

  function switchTab(step: 1 | -1) {
    const tabs = all("[data-gamepad-tabs] > button");
    const at = tabs.findIndex((tab) => tab.ariaSelected === "true");
    const next = tabs[(at + step + tabs.length) % tabs.length];
    next?.click();
    nextTick(() => focus(all("[data-gamepad-slot]")[0]));
  }

  function onButton(button: GamepadButton) {
    switch (button) {
      case "up":
      case "down":
      case "left":
      case "right":
        return move(button);
      case "scroll-up":
      case "scroll-down":
        return all("[data-gamepad-scroll]")[0]?.scrollBy({
          top: button === "scroll-up" ? -SCROLL_STEP : SCROLL_STEP,
        });
      case "A":
        return current()?.click();
      case "X":
        return use();
      case "LB":
        return switchTab(-1);
      case "RB":
        return switchTab(1);
    }
  }

  const events = Host.onEvent("MAIN->OVERLAY::gamepad", (e) => {
    if (isOn() && e.panel === "craft") onButton(e.button);
  });
  onUnmounted(() => {
    events.abort();
  });
  return { focusFirst };
}
