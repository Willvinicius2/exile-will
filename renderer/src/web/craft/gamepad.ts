import { nextTick, onUnmounted, Ref } from "vue";
import type { GamepadButton } from "@ipc/types";
import { Host } from "@/web/background/IPC";

export type Direction = "up" | "down" | "left" | "right";
export type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/**
 * A box straight ahead wins over a closer one that is off to the side, so the
 * stick crosses the item in the middle of the bench instead of going around it.
 * @returns the index of the closest box on that side, -1 when it's the last
 */
export function closest(from: Box, boxes: Box[], direction: Direction) {
  let best = -1;
  let bestScore = Infinity;
  let bestIsAhead = false;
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
    const isAhead = aside === 0;
    if (bestIsAhead && !isAhead) return;
    const score = Math.max(0, ahead) + aside * 3 + middle * 0.1;
    if (score < bestScore || (isAhead && !bestIsAhead)) {
      best = idx;
      bestScore = score;
      bestIsAhead = isAhead;
    }
  });
  return best;
}

/**
 * The bench has three columns. The controller walks inside one of them, and
 * only left and right go from one to the next.
 * @param zones the boxes of each column, without the one that is left
 * @returns where to go, null when there is nothing on that side
 */
export function walk(
  from: Box,
  zones: Box[][],
  at: number,
  direction: Direction,
): { zone: number; idx: number } | null {
  const inside = closest(from, zones[at], direction);
  if (inside !== -1) return { zone: at, idx: inside };
  if (direction === "up" || direction === "down") return null;
  const step = direction === "right" ? 1 : -1;
  for (let zone = at + step; zones[zone]; zone += step) {
    const idx = closest(from, zones[zone], direction);
    if (idx !== -1) return { zone, idx };
  }
  return null;
}

const SCROLL_STEP = 120;
const STOPS =
  "button:not(:disabled):not([data-gamepad-skip]), input:not(:disabled)";

/**
 * Walks through the bench, B is handled before it gets here.
 * The stick goes from one material to the next and each one shows its
 * chances right away, so A is all it takes to use it.
 */
export function useGamepad(
  panel: Ref<HTMLElement | undefined>,
  isOn: () => boolean,
  actions: { use: () => void; undo: () => void; worth: () => void },
) {
  /** the last material, the button itself can be gone after a use */
  let last: Box | null = null;

  const all = (selector: string, root: ParentNode | undefined = panel.value) =>
    Array.from(root?.querySelectorAll<HTMLElement>(selector) ?? []);
  const slots = () => all("[data-gamepad-slot]");

  /** A question of the bench comes before everything else. */
  function zones(): HTMLElement[][] {
    const answers = all("[data-gamepad-answer]");
    if (answers.length) return [answers];
    return all("[data-gamepad-zone]").map((zone) => {
      // in the stash only the materials, the rest has a button of its own
      const materials = all("[data-gamepad-slot]", zone);
      return materials.length ? materials : all(STOPS, zone);
    });
  }

  function focus(el: HTMLElement | undefined) {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest" });
    if ("gamepadSlot" in el.dataset) last = el.getBoundingClientRect();
  }
  function current() {
    const el = document.activeElement;
    return el instanceof HTMLElement && panel.value?.contains(el) ? el : null;
  }

  /** The answers when there is a question, otherwise the last material. */
  function focusFirst() {
    if (!isOn()) return;
    const answer = all("[data-gamepad-answer]")[0];
    if (answer) focus(answer);
    else if (!current()) restore();
  }
  function restore() {
    const materials = slots();
    if (!last) return focus(materials[0]);
    const { left, top } = last;
    const away = materials.map((el) => {
      const box = el.getBoundingClientRect();
      return Math.hypot(box.left - left, box.top - top);
    });
    focus(materials[away.indexOf(Math.min(...away))]);
  }

  function move(direction: Direction) {
    const el = current();
    const stops = zones();
    const at = stops.findIndex((zone) => el && zone.includes(el));
    if (!el || at === -1)
      return stops.length === 1 ? focus(stops[0][0]) : restore();
    const others = stops.map((zone) => zone.filter((other) => other !== el));
    const next = walk(
      el.getBoundingClientRect(),
      others.map((zone) => zone.map((other) => other.getBoundingClientRect())),
      at,
      direction,
    );
    if (next) focus(others[next.zone][next.idx]);
  }

  function switchTab(step: 1 | -1) {
    const tabs = all("[data-gamepad-tabs] > button");
    const at = tabs.findIndex((tab) => tab.ariaSelected === "true");
    const next = tabs[(at + step + tabs.length) % tabs.length];
    next?.click();
    nextTick(() => focus(slots()[0]));
  }

  /** The three Chaos Orbs share a slot, this goes to the next one. */
  function switchGrade() {
    const grades = all(
      "[data-gamepad-grade]",
      current()?.closest("[data-gamepad-holder]") ?? undefined,
    );
    const at = grades.findIndex((grade) => grade.ariaPressed === "true");
    grades[(at + 1) % grades.length]?.click();
  }

  async function press() {
    const el = current();
    if (!el) return restore();
    if (el.dataset.gamepadSlot === "use") return actions.use();
    el.click();
    if (!("gamepadGoes" in el.dataset)) return;
    // a suggestion points to a material, and the next A uses it
    await nextTick();
    await nextTick();
    focus(all("[data-gamepad-slot][data-selected]")[0]);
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
        return press();
      case "X":
        return actions.undo();
      case "Y":
        return switchGrade();
      case "R3":
        return actions.worth();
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
