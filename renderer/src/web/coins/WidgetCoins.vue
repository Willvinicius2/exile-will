<template>
  <widget
    :config="config"
    :removable="false"
    move-handles="corners"
    v-slot="{ isEditing }"
  >
    <div :class="$style.hud" :style="hudStyle">
      <div v-if="!hud" :class="$style.note">
        {{ failed ? "Monitor de moedas fechado" : "Buscando preços..." }}
      </div>
      <template v-else>
        <div v-if="stale" :class="[$style.note, $style.bad]">
          Preços velhos, não compre agora
        </div>
        <table v-if="rows.length" :class="$style.table">
          <thead>
            <tr>
              <th></th>
              <th>Compro</th>
              <th>Vendo</th>
              <th>Lucro</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.key" :class="$style[row.kind]">
              <td>
                <button
                  :class="$style.name"
                  title="Copiar o nome"
                  @click="copyName(row.item.nome)"
                >
                  <img v-if="row.item.img" :src="row.item.img" alt="" />
                  <span v-if="row.amount">{{ formatNumber(row.amount) }}</span>
                  <span :class="$style.text">{{ row.item.nome }}</span>
                </button>
              </td>
              <td v-for="side in ['buy', 'sell'] as const" :key="side">
                <span v-if="row[side]" :class="$style.price">
                  {{ formatNumber(row[side]!.value) }}
                  <img :src="row[side]!.coin.img" :alt="row[side]!.coin.nome" />
                </span>
                <span v-else>-</span>
              </td>
              <td
                :class="[
                  $style.profit,
                  { [$style.bad]: row.profit != null && row.profit < 0 },
                ]"
              >
                {{ formatProfit(row)
                }}<template v-if="row.amount && row.profit != null">
                  div</template
                >
              </td>
              <td v-if="isEditing && row.kind === 'watch'">
                <button title="Parar de acompanhar" @click="unwatch(row)">
                  <i class="fas fa-times" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-else :class="$style.note">
          Nenhuma troca com lucro nesta hora
        </div>
        <div v-if="hud.exemplo && wm.active.value" :class="$style.note">
          Quantidades de exemplo.
          <a :href="MONITOR_URL" target="_blank" class="underline"
            >Diga quanto você tem</a
          >
        </div>
      </template>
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
    </div>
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
      found: false,
      opacity: 45,
      rows: 4,
      size: 16,
    }),
  } satisfies WidgetSpec,
};
</script>

<script setup lang="ts">
import { computed, inject, onUnmounted, shallowRef } from "vue";
import { MainProcess } from "@/web/background/IPC";
import { pushHostConfig, saveConfig } from "@/web/Config";
import Widget from "../overlay/Widget.vue";
import type { WidgetManager } from "../overlay/interfaces";
import {
  MONITOR_URL,
  fetchHud,
  fetchItems,
  formatNumber,
  formatProfit,
  hudRows,
  isStale,
  setWatched,
  type CoinItem,
  type Hud,
  type HudRow,
} from "./monitor";

const POLL_MS = 20_000;

const props = defineProps<{ config: CoinsWidget }>();
const wm = inject<WidgetManager>("wm")!;

const hud = shallowRef<Hud | null>(null);
const failed = shallowRef(false);
const items = shallowRef<CoinItem[]>([]);
const typed = shallowRef("");

const rows = computed(() =>
  hud.value ? hudRows(hud.value, props.config.rows) : [],
);
const stale = computed(() => hud.value != null && isStale(hud.value));
const hudStyle = computed(() => ({
  background: `rgba(11, 7, 19, ${props.config.opacity / 100})`,
  fontSize: `${props.config.size}px`,
}));

async function refresh() {
  try {
    hud.value = await fetchHud();
    failed.value = false;
    if (!props.config.found) {
      props.config.found = true;
      wm.setFlag(props.config.wmId, "menu::skip", false);
      wm.show(props.config.wmId);
      saveConfig();
      pushHostConfig();
    }
  } catch {
    hud.value = null;
    failed.value = true;
  }
}
refresh();
const timer = setInterval(refresh, POLL_MS);

const hotkey = MainProcess.onEvent("MAIN->CLIENT::widget-action", (e) => {
  if (e.target !== `coins-toggle:${props.config.wmId}`) return;
  if (props.config.wmWants === "show") {
    wm.hide(props.config.wmId);
  } else {
    wm.show(props.config.wmId);
    refresh();
  }
});

onUnmounted(() => {
  clearInterval(timer);
  hotkey.abort();
});

function copyName(name: string) {
  navigator.clipboard.writeText(name);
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
  await refresh();
}

async function unwatch(row: HudRow) {
  await setWatched(row.item.id, false).catch(() => {});
  await refresh();
}
</script>

<style lang="postcss" module>
.hud {
  @apply rounded px-2 py-1 text-white;
  line-height: 1.35;
  text-shadow:
    0 0 3px #000,
    0 1px 2px #000;
}

.table {
  th {
    @apply px-2 text-right font-normal text-gray-400;
    font-size: 0.85em;
  }
  td {
    @apply whitespace-nowrap px-2 text-right;
  }
  td:first-child {
    @apply pl-0 text-left;
  }
}

.name,
.price {
  @apply inline-flex items-center gap-1;

  img {
    width: 1.4em;
    height: 1.4em;
    object-fit: contain;
  }
}

.text {
  @apply truncate;
  max-width: 13em;
}

.profit {
  @apply font-bold;
  color: #5fe0a0;
}

.sell .name {
  color: #5fe0a0;
}
.watch .name {
  color: #ffd58a;
}
.buy .name {
  @apply text-white;
}

.bad {
  color: #ff8f9d;
}

.note {
  @apply whitespace-nowrap;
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
