import type { Widget } from "../overlay/widgets";

export interface ConfiguratorWidget extends Widget {
  hotkey: string | null;
}
