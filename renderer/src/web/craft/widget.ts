import type { Widget } from "../overlay/widgets";

export interface CraftWidget extends Widget {
  hotkey: string | null;
  /** families of modifiers that the player marked, for each kind of item */
  wanted: Record<string, string[]>;
}
