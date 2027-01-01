import type { Place } from "../overlay/placement";
import type { Widget } from "../overlay/widgets";

export interface CraftWidget extends Widget {
  hotkey: string | null;
  /** families of modifiers that the player marked, for each kind of item */
  wanted: Record<string, string[]>;
  place: Place;
  /** percent of the biggest size that fits on the screen */
  size: number;
}
