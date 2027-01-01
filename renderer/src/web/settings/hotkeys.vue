<template>
  <div class="max-w-md p-2">
    <div class="mb-2 rounded bg-gray-700 px-2 py-1 leading-none">
      <i class="fas fa-info-circle"></i> {{ t("settings.clear_hotkey") }}
    </div>
    <div class="mb-8 flex flex-col gap-4">
      <HotkeysGeneric :hotkeys="hotkeys" />
    </div>
    <div class="mb-8">
      <div class="mb-1 font-bold">Controle de Xbox</div>
      <div class="mb-2 text-gray-400">
        Um clique no R3 mostra o preço, no L3 abre a lista e nos dois juntos
        abre a bancada. Segurar não faz nada.
      </div>
      <ui-toggle v-model="gamepadChat" class="text-left"
        >Com loja ou baú aberto, tentar pelo chat</ui-toggle
      >
      <div class="mt-1 text-gray-400">
        O jogo manda as teclas para a caixa de busca da loja e não copia o item.
        Ligado, o segundo clique abre e fecha o chat para copiar. Não use com
        uma caixa de texto aberta no jogo: o Enter confirma o que estiver
        escrito.
      </div>
    </div>
    <div class="mb-8 flex">
      <label class="flex-1">{{ t("settings.stash_scroll") }}</label>
      <div class="flex gap-x-4">
        <ui-radio v-model="stashScroll" :value="true" class="font-poe"
          >Ctrl + MouseWheel</ui-radio
        >
        <ui-radio v-model="stashScroll" :value="false">{{
          t("Disabled")
        }}</ui-radio>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "settings.hotkeys",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  configProp,
  configModelValue,
  _configModelValue,
  findWidget,
} from "./utils";
import { PriceCheckWidget, DelveGridWidget } from "@/web/overlay/interfaces";
import type { CraftWidget } from "../craft/widget";
import type { CoinsWidget } from "../coins/widget";
import type { ConfiguratorWidget } from "../configurator/widget";
import { ItemCheckWidget } from "../item-check/widget.js";

import UiRadio from "@/web/ui/UiRadio.vue";
import UiToggle from "@/web/ui/UiToggle.vue";
import HotkeysGeneric, { HotkeySchema } from "../settings/HotkeysGeneric.vue";

const props = defineProps(configProp());

const hotkeys = computed<HotkeySchema[]>(() => {
  const priceCheckWidget = findWidget<PriceCheckWidget>(
    "price-check",
    props.config,
  )!;
  const itemCheckWidget = findWidget<ItemCheckWidget>(
    "item-check",
    props.config,
  )!;
  const craftWidget = findWidget<CraftWidget>("craft", props.config)!;
  const coinsWidget = findWidget<CoinsWidget>("coins", props.config)!;
  const configurator = findWidget<ConfiguratorWidget>(
    "configurator",
    props.config,
  )!;
  const delveGridWidget = findWidget<DelveGridWidget>(
    "delve-grid",
    props.config,
  )!;
  return [
    {
      translationKey: "price_check.name",
      items: [
        {
          translationKey: "price_check.hotkey",
          config: {
            modKey: _configModelValue(priceCheckWidget, "hotkeyHold"),
            nonModKey: _configModelValue(priceCheckWidget, "hotkey"),
          },
        },
        {
          translationKey: "price_check.hotkey_list",
          config: {
            modKey: _configModelValue(priceCheckWidget, "hotkeyHold"),
            nonModKey: _configModelValue(priceCheckWidget, "hotkeyList"),
          },
        },
        {
          translationKey: "price_check.hotkey_locked",
          config: _configModelValue(priceCheckWidget, "hotkeyLocked"),
        },
      ],
    },
    {
      translationKey: "craft.hotkey",
      config: _configModelValue(craftWidget, "hotkey"),
    },
    ...(coinsWidget.found
      ? [
          {
            translationKey: "coins.hotkey",
            config: _configModelValue(coinsWidget, "hotkey"),
          },
          {
            translationKey: "coins.hotkey_refresh",
            config: _configModelValue(coinsWidget, "hotkeyRefresh"),
          },
        ]
      : []),
    {
      translationKey: "configurator.hotkey",
      config: _configModelValue(configurator, "hotkey"),
    },
    {
      translationKey: "settings.overlay",
      config: _configModelValue(props.config, "overlayKey"),
      required: true,
    },
    {
      translationKey: "map_check.name",
      config: _configModelValue(itemCheckWidget, "hotkey"),
    },
    {
      translationKey: "item.info",
      config: _configModelValue(itemCheckWidget, "hotkey"),
    },
    {
      translationKey: "settings.delve_grid",
      config: _configModelValue(delveGridWidget, "toggleKey"),
    },
  ];
});

const stashScroll = configModelValue(() => props.config, "stashScroll");
const gamepadChat = computed<boolean>({
  get: () => props.config.gamepadChat ?? false,
  set: (value) => {
    props.config.gamepadChat = value;
  },
});

const { t } = useI18n();
</script>
