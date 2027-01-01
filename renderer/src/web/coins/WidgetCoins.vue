<template>
  <widget
    :config="config"
    :removable="false"
    move-handles="corners"
    v-slot="{ isEditing }"
  >
    <coins-hud :config="config" :is-editing="isEditing" @unwatch="unwatch">
      <template #actions>
        <span v-if="wm.active.value" :class="$style.actions">
          <button title="Atualizar os preços" @click="refresh">
            <i class="fas fa-sync-alt" :class="{ 'fa-spin': refreshing }" />
          </button>
          <button title="Configurador" @click="openConfigurator">
            <i class="fas fa-sliders-h" />
          </button>
          <button title="Fechar" @click="wm.hide(config.wmId)">
            <i class="fas fa-times" />
          </button>
        </span>
      </template>
      <div v-if="hud?.exemplo && wm.active.value" class="whitespace-nowrap">
        Quantidades de exemplo.
        <a :href="MONITOR_URL" target="_blank" class="underline"
          >Diga quanto você tem</a
        >
      </div>
      <div v-if="isEditing" :class="$style.edit">
        <form @submit.prevent="watchTyped">
          <input
            v-model="typed"
            list="coins-items"
            placeholder="Acompanhar um item"
            @focus="loadItems"
          />
          <datalist id="coins-items">
            <option v-for="i in items" :key="i.id" :value="i.nome" />
          </datalist>
          <button class="btn">Acompanhar</button>
        </form>
        <label
          >Fundo
          <input
            v-model.number="config.opacity"
            type="range"
            min="0"
            max="100"
            step="5"
        /></label>
        <label
          >Tamanho
          <input
            v-model.number="config.size"
            type="range"
            min="13"
            max="26"
            step="1"
        /></label>
        <label
          >Linhas
          <input
            v-model.number="config.rows"
            type="range"
            min="1"
            max="8"
            step="1"
        /></label>
        <a :href="MONITOR_URL" target="_blank" class="underline"
          >Abrir a tela completa</a
        >
      </div>
    </coins-hud>
  </widget>
</template>

<script lang="ts">
import type { WidgetSpec } from "../overlay/interfaces";
import type { CoinsWidget } from "./widget";

export default {
  widget: {
    type: "coins",
    instances: "single",
    initInstance: (): CoinsWidget => ({
      wmId: 0,
      wmType: "coins",
      wmTitle: "{icon=fa-coins} Moedas",
      wmWants: "hide",
      wmZorder: null,
      // out of the menu until the monitor is found on this computer
      wmFlags: ["menu::skip"],
      anchor: { pos: "tl", x: 1, y: 24 },
      hotkey: "Ctrl + M",
      hotkeyRefresh: "Ctrl + Shift + M",
      autoRefresh: false,
      found: false,
      opacity: 45,
      rows: 4,
      size: 16,
    }),
  } satisfies WidgetSpec,
};
</script>

<script setup lang="ts">
import { inject, onUnmounted, shallowRef, watch } from "vue";
import { MainProcess } from "@/web/background/IPC";
import { pushHostConfig, saveConfig } from "@/web/Config";
import Widget from "../overlay/Widget.vue";
import type { WidgetManager } from "../overlay/interfaces";
import CoinsHud from "./CoinsHud.vue";
import {
  MONITOR_URL,
  fetchItems,
  setWatched,
  type CoinItem,
  type HudRow,
} from "./monitor";
import { useCoins } from "./store";

const POLL_MS = 20_000;

const props = defineProps<{ config: CoinsWidget }>();
const wm = inject<WidgetManager>("wm")!;

const { hud, refreshing, poll, refresh } = useCoins();
const items = shallowRef<CoinItem[]>([]);
const typed = shallowRef("");

const update = async () => await poll(props.config.autoRefresh);
update();
const timer = setInterval(update, POLL_MS);

watch(hud, (answer) => {
  if (!answer || props.config.found) return;
  props.config.found = true;
  wm.setFlag(props.config.wmId, "menu::skip", false);
  wm.show(props.config.wmId);
  saveConfig();
  pushHostConfig();
});

const hotkey = MainProcess.onEvent("MAIN->CLIENT::widget-action", (e) => {
  const { wmId, wmWants } = props.config;
  if (e.target === `coins-refresh:${wmId}`) {
    wm.show(wmId);
    refresh();
  } else if (e.target === `coins-toggle:${wmId}`) {
    if (wmWants === "show") wm.hide(wmId);
    else wm.show(wmId);
  }
});

onUnmounted(() => {
  clearInterval(timer);
  hotkey.abort();
});

function openConfigurator() {
  const target = wm.widgets.value.find((w) => w.wmType === "configurator");
  if (target) wm.show(target.wmId);
}

async function loadItems() {
  if (!items.value.length) items.value = await fetchItems().catch(() => []);
}

async function watchTyped() {
  await loadItems();
  const name = typed.value.trim().toLowerCase();
  const item = items.value.find((i) => i.nome.toLowerCase() === name);
  if (!item) return;
  typed.value = "";
  await setWatched(item.id, true).catch(() => {});
  await poll(true);
}

async function unwatch(row: HudRow) {
  await setWatched(row.item.id, false).catch(() => {});
  await poll(true);
}
</script>

<style lang="postcss" module>
.actions {
  @apply ml-auto flex;

  button {
    @apply rounded px-1.5;
    font-size: 1.1em;

    &:hover {
      background: rgba(168, 85, 247, 0.5);
      color: #fff;
    }
  }
}

.edit {
  @apply mt-1 flex flex-col gap-1 rounded bg-gray-900 p-2;

  form {
    @apply flex gap-1;
  }
  form input {
    @apply flex-1 rounded bg-gray-700 px-1;
  }
  label {
    @apply flex items-center justify-between gap-2;
  }
}
</style>
