import type { Anchor, Widget } from "../overlay/widgets";

export interface CoinsWidget extends Widget {
  anchor: Anchor;
  hotkey: string | null;
  hotkeyRefresh: string | null;
  /** off: the prices only change when the player asks */
  autoRefresh: boolean;
  /** the monitor answered at least once on this computer */
  found: boolean;
  /** 0 (no background) to 100 */
  opacity: number;
  rows: number;
  /** font size in px */
  size: number;
}
