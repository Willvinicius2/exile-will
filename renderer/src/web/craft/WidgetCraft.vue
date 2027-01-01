<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden">
    <div class="pointer-events-auto absolute" :style="panelStyle">
      <craft-panel
        :item="item"
        :error-text="errorText"
        :config="config"
        :gamepad="fromGamepad"
        @close="close"
      />
    </div>
  </div>
</template>

<script lang="ts">
import type { WidgetSpec } from "../overlay/interfaces";
import type { CraftWidget } from "./widget";

export default {
  widget: {
    type: "craft",
    instances: "single",
    initInstance: (): CraftWidget => ({
      wmId: 0,
      wmType: "craft",
      wmTitle: "",
      wmWants: "hide",
      wmZorder: "exclusive",
      wmFlags: ["hide-on-blur", "menu::skip"],
      hotkey: "Ctrl + G",
      wanted: {},
      place: { x: 0.5, y: 0.5 },
      size: 100,
    }),
  } satisfies WidgetSpec,
};
</script>

<script setup lang="ts">
import { computed, inject, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { Host, MainProcess } from "@/web/background/IPC";
import { parseClipboard, ParsedItem } from "@/parser";
import { usePoeninja } from "@/web/background/Prices";
import type { WidgetManager } from "../overlay/interfaces";
import { AppConfig } from "@/web/Config";
import { benchRect } from "./layout";
import CraftPanel from "./CraftPanel.vue";

const props = defineProps<{ config: CraftWidget }>();
const wm = inject<WidgetManager>("wm")!;
const { t } = useI18n();
const { queuePricesFetch } = usePoeninja();

const item = shallowRef<ParsedItem | null>(null);
const fromGamepad = shallowRef(false);
const errorText = shallowRef<string | undefined>();

props.config.wmWants = "hide";

MainProcess.onEvent("MAIN->CLIENT::item-text", (e) => {
  if (e.target !== "craft") return;
  const parsed = parseClipboard(e.clipboard);
  item.value = parsed.unwrapOr(null);
  errorText.value = parsed.isErr() ? t(parsed.error.split("|")[0]) : undefined;
  fromGamepad.value = Boolean(e.fromGamepad);
  queuePricesFetch();
  wm.show(props.config.wmId);
});

const panelStyle = computed(() => {
  // the size of the window is not reactive, the manager knows when it changes
  if (!wm.size.value.width) return {};
  const { x, y, width, height, scale } = benchRect(
    AppConfig().fontSize,
    props.config.place,
    props.config.size,
  );
  return {
    // zoom also scales the position and the size
    zoom: scale,
    left: `${x / scale}px`,
    top: `${y / scale}px`,
    width: `${width}px`,
    height: `${height}px`,
  };
});

function close() {
  wm.hide(props.config.wmId);
  if (Host.isElectron) {
    Host.sendEvent({ name: "OVERLAY->MAIN::focus-game", payload: undefined });
  }
}
</script>
