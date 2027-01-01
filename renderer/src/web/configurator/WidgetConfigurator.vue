<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden">
    <div :class="$style.panel" :style="panelStyle">
      <div :class="$style.topbar">
        <img src="/images/exile-play.png" class="h-7 w-7" alt="" />
        <span class="text-xl font-semibold">{{ APP_NAME }} · Configurador</span>
        <span class="flex-1" />
        <button :class="ui.ghost" title="Fechar (Esc)" @click="close">
          <i class="fas fa-times" />
        </button>
      </div>

      <div v-if="isOpen" :class="$style.columns">
        <div>
          <p :class="[ui.muted, 'mb-2']">
            Esta é a sua tela. Arraste cada janela para onde você quer que ela
            abra.
          </p>
          <div ref="mapEl" :class="$style.map" :style="mapStyle">
            <div :class="$style.game" :style="{ left: 0, width: gamePanel }">
              Baú
            </div>
            <div :class="$style.game" :style="{ right: 0, width: gamePanel }">
              Inventário
            </div>
            <i
              v-if="!priceCheck.listPlace"
              class="fas fa-mouse-pointer"
              :class="$style.mouse"
              :style="{
                left: percent(MOUSE.x),
                top: percent(MOUSE.y),
              }"
            />
            <div
              v-for="box in boxes"
              :key="box.id"
              :class="[
                $style.box,
                $style[box.id],
                {
                  [$style.selected]: selected === box.id,
                  [$style.off]: box.id === 'coins' && !coinsShown,
                },
              ]"
              :style="box.style"
              :data-window="box.id"
              tabindex="0"
              @pointerdown="startDrag(box.id, $event)"
              @keydown="moveWithKeys(box.id, $event)"
            >
              <div
                v-if="box.id === 'coins'"
                ref="coinsEl"
                :class="$style.coinsPreview"
                :style="{ zoom: mapScale }"
              >
                <coins-hud :config="coins" />
              </div>
              <span v-else :class="$style.boxName">
                <i class="fas" :class="box.icon" /> {{ box.name }}
              </span>
            </div>
          </div>
        </div>

        <div class="flex min-h-0 flex-col gap-3 overflow-y-auto">
          <section
            v-for="card in cards"
            :key="card.id"
            :class="[
              $style.card,
              { [$style.selectedCard]: selected === card.id },
            ]"
            :data-card="card.id"
          >
            <button :class="$style.cardTitle" @click="selected = card.id">
              <i class="fas w-6" :class="card.icon" />
              <span class="flex-1 text-left">{{ card.name }}</span>
              <span v-if="card.hotkey" :class="$style.key">{{
                card.hotkey
              }}</span>
            </button>

            <div
              v-if="selected === card.id && card.id === 'coins'"
              :class="$style.fields"
            >
              <ui-toggle v-model="coinsShown"
                >Mostrar por cima do jogo</ui-toggle
              >
              <label
                >Tamanho da letra
                <input
                  v-model.number="coins.size"
                  type="range"
                  min="13"
                  max="26"
              /></label>
              <label
                >Fundo
                <input
                  v-model.number="coins.opacity"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
              /></label>
              <label
                >Linhas
                <input v-model.number="coins.rows" type="range" min="1" max="8"
              /></label>
              <hr :class="$style.line" />
              <button
                :class="ui.primary"
                :disabled="refreshing"
                @click="refresh"
              >
                <i class="fas fa-sync-alt" :class="{ 'fa-spin': refreshing }" />
                Atualizar os preços
              </button>
              <p :class="ui.muted">
                {{ message || priceText }}
                <template v-if="!message">
                  O jogo só publica preços novos de hora em hora.
                </template>
              </p>
              <ui-toggle v-model="coins.autoRefresh"
                >Atualizar sozinho a cada hora</ui-toggle
              >
              <ui-toggle v-model="coinAlerts"
                >Avisar na tela o que comprar e vender</ui-toggle
              >
            </div>

            <div
              v-else-if="selected === card.id && card.id === 'list'"
              :class="$style.fields"
            >
              <div :class="$style.choice">
                <button
                  :class="{ [$style.chosen]: !priceCheck.listPlace }"
                  @click="priceCheck.listPlace = null"
                >
                  Ao lado do mouse
                </button>
                <button
                  :class="{ [$style.chosen]: priceCheck.listPlace }"
                  @click="fixList"
                >
                  Lugar fixo
                </button>
              </div>
              <p :class="ui.muted">
                {{
                  priceCheck.listPlace
                    ? "Abre sempre aqui. Fecha no X ou no Esc."
                    : "Abre do lado do item. Arraste na tela para escolher um lugar fixo."
                }}
              </p>
              <label
                >Tamanho
                <input
                  v-model.number="priceCheck.listSize"
                  type="range"
                  min="70"
                  max="130"
                  step="5"
                />
                <output>{{ priceCheck.listSize }}%</output></label
              >
            </div>

            <div v-else-if="selected === card.id" :class="$style.fields">
              <label
                >Tamanho
                <input
                  v-model.number="craft.size"
                  type="range"
                  min="60"
                  max="100"
                  step="5"
                />
                <output>{{ craft.size }}%</output></label
              >
              <p v-if="craft.size > 90" :class="ui.muted">
                Neste tamanho ela ocupa quase a tela toda. Diminua para poder
                mudar de lugar.
              </p>
            </div>
          </section>
          <p v-if="!coins.found" :class="ui.muted">
            O painel de moedas aparece aqui quando o Exile Play Moedas está
            aberto neste computador.
          </p>
        </div>
      </div>

      <footer :class="$style.footer">
        <button :class="ui.ghost" @click="reset">Voltar ao padrão</button>
        <button :class="ui.ghost" @click="openSettings">
          Teclas e outros ajustes
        </button>
        <span class="flex-1" />
        <button :class="ui.primary" @click="close">Concluir</button>
      </footer>
    </div>
  </div>
</template>

<script lang="ts">
import type { WidgetSpec } from "../overlay/interfaces";
import type { ConfiguratorWidget } from "./widget";

export default {
  widget: {
    type: "configurator",
    instances: "single",
    initInstance: (): ConfiguratorWidget => ({
      wmId: 0,
      wmType: "configurator",
      wmTitle: "{icon=fa-sliders-h} Configurador",
      wmWants: "hide",
      wmZorder: "exclusive",
      wmFlags: ["hide-on-blur"],
      hotkey: "Ctrl + K",
    }),
  } satisfies WidgetSpec,
};
</script>

<script setup lang="ts">
import { computed, inject, onUnmounted, shallowRef, watchEffect } from "vue";
import { APP_NAME } from "@/web/app";
import { Host, MainProcess } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import UiToggle from "@/web/ui/UiToggle.vue";
import ui from "../craft/bench.module.css";
import CoinsHud from "../coins/CoinsHud.vue";
import { hoursText } from "../coins/monitor";
import { useCoins } from "../coins/store";
import type { CoinsWidget } from "../coins/widget";
import { CENTER, EDGE_GAP as BENCH_GAP, benchRect } from "../craft/layout";
import type { CraftWidget } from "../craft/widget";
import type { PriceCheckWidget, WidgetManager } from "../overlay/interfaces";
import {
  anchorOfRect,
  placeOfRect,
  rectOfAnchor,
  type Rect,
  type Size,
} from "../overlay/placement";
import { EDGE_GAP as LIST_GAP, panelRect } from "../price-check/compact/panel";

type WindowId = "coins" | "list" | "craft";

const WIDTH_REM = 82;
const HEIGHT_REM = 42;
const MAP_WIDTH_REM = 56;
const MAP_HEIGHT_REM = 33;
const SCREEN_GAP = 12;
/** Somewhere over the inventory, to show what "next to the mouse" means. */
const MOUSE = { x: 0.76, y: 0.62 };
const STEP = 0.01;

const props = defineProps<{ config: ConfiguratorWidget }>();
const wm = inject<WidgetManager>("wm")!;

props.config.wmWants = "hide";
const isOpen = computed(() => props.config.wmWants === "show");

const coins = computed(() => AppConfig<CoinsWidget>("coins")!);
const priceCheck = computed(() => AppConfig<PriceCheckWidget>("price-check")!);
const craft = computed(() => AppConfig<CraftWidget>("craft")!);

const { hud, alerts, message, refreshing, refresh, changeAlerts } = useCoins();
const priceText = computed(() => (hud.value ? `${hoursText(hud.value)}.` : ""));
const coinsShown = computed({
  get: () => coins.value.wmWants === "show",
  // wm.show closes whatever is exclusive, which is this window
  set: (on) => {
    coins.value.wmWants = on ? "show" : "hide";
  },
});
const coinAlerts = computed({
  get: () => alerts.value,
  set: (on) => {
    changeAlerts(on);
  },
});

const hotkey = MainProcess.onEvent("MAIN->CLIENT::widget-action", (e) => {
  if (e.target !== `configurator:${props.config.wmId}`) return;
  wm.show(props.config.wmId);
});
onUnmounted(() => {
  hotkey.abort();
});

const bounds = computed<Size>(() => ({ ...wm.size.value }));
const rem = computed(() => AppConfig().fontSize);

const panelStyle = computed(() => {
  const { width, height } = bounds.value;
  const panel = {
    width: WIDTH_REM * rem.value,
    height: HEIGHT_REM * rem.value,
  };
  const zoom = Math.min(
    Math.max(1, height / 1080),
    (width - SCREEN_GAP * 2) / panel.width,
    (height - SCREEN_GAP * 2) / panel.height,
  );
  return {
    zoom,
    left: `${(width / zoom - panel.width) / 2}px`,
    top: `${(height / zoom - panel.height) / 2}px`,
    width: `${panel.width}px`,
    height: `${panel.height}px`,
  };
});

/** From the real screen to the small one. */
const mapScale = computed(() =>
  Math.min(
    (MAP_WIDTH_REM * rem.value) / bounds.value.width,
    (MAP_HEIGHT_REM * rem.value) / bounds.value.height,
  ),
);
const mapStyle = computed(() => ({
  width: `${bounds.value.width * mapScale.value}px`,
  height: `${bounds.value.height * mapScale.value}px`,
}));
const gamePanel = computed(() =>
  // the same proportion of the real panels of the game
  percent((bounds.value.height * 986) / 1600 / bounds.value.width),
);

const mapEl = shallowRef<HTMLElement | null>(null);
const coinsEl = shallowRef<HTMLElement[]>([]);
const coinsSize = shallowRef<Size>({ width: 480, height: 190 });
const screenPerPixel = () =>
  bounds.value.width / mapEl.value!.getBoundingClientRect().width;
watchEffect((onCleanup) => {
  const el = coinsEl.value[0];
  if (!el) return;
  const observer = new ResizeObserver(() => {
    const { width, height } = el.getBoundingClientRect();
    if (!width || !mapEl.value) return;
    const scale = screenPerPixel();
    coinsSize.value = { width: width * scale, height: height * scale };
  });
  observer.observe(el);
  onCleanup(() => {
    observer.disconnect();
  });
});

const rects = computed<Record<WindowId, Rect>>(() => {
  const { width, height } = bounds.value;
  const bench = benchRect(rem.value, craft.value.place, craft.value.size);
  return {
    craft: {
      x: bench.x,
      y: bench.y,
      width: bench.width * bench.scale,
      height: bench.height * bench.scale,
    },
    list: panelRect(
      {
        x: window.screenX + MOUSE.x * width,
        y: window.screenY + MOUSE.y * height,
      },
      priceCheck.value,
    ),
    coins: rectOfAnchor(coins.value.anchor, coinsSize.value, bounds.value),
  };
});

const selected = shallowRef<WindowId>(coins.value.found ? "coins" : "list");

const cards = computed(() => {
  const { hotkeyHold, hotkeyList } = priceCheck.value;
  const all = [
    {
      id: "coins" as const,
      name: "Painel de moedas",
      icon: "fa-coins",
      hotkey: coins.value.hotkey,
    },
    {
      id: "list" as const,
      name: "Pesquisa de preço",
      icon: "fa-search-dollar",
      hotkey: hotkeyList && `${hotkeyHold} + ${hotkeyList}`,
    },
    {
      id: "craft" as const,
      name: "Bancada de craft",
      icon: "fa-hammer",
      hotkey: craft.value.hotkey,
    },
  ];
  return all.filter((card) => card.id !== "coins" || coins.value.found);
});

// the biggest one stays behind the others
const boxes = computed(() =>
  [...cards.value].reverse().map((card) => {
    const rect = rects.value[card.id];
    const { width, height } = bounds.value;
    return {
      ...card,
      style: {
        left: percent(rect.x / width),
        top: percent(rect.y / height),
        // the panel of coins is as big as what is written on it
        ...(card.id !== "coins" && {
          width: percent(rect.width / width),
          height: percent(rect.height / height),
        }),
      },
    };
  }),
);

function percent(part: number) {
  return `${part * 100}%`;
}

function moveTo(id: WindowId, x: number, y: number) {
  const screen = bounds.value;
  const rect = { ...rects.value[id], x, y };
  if (id === "coins") {
    coins.value.anchor = anchorOfRect(rect, screen);
  } else if (id === "list") {
    priceCheck.value.listPlace = placeOfRect(rect, screen, LIST_GAP);
  } else {
    craft.value.place = placeOfRect(rect, screen, BENCH_GAP);
  }
}

function startDrag(id: WindowId, e: PointerEvent) {
  selected.value = id;
  const start = rects.value[id];
  const scale = screenPerPixel();
  const from = { x: e.clientX, y: e.clientY };
  const control = new AbortController();
  const move = (e: PointerEvent) => {
    moveTo(
      id,
      start.x + (e.clientX - from.x) * scale,
      start.y + (e.clientY - from.y) * scale,
    );
  };
  const stop = () => {
    control.abort();
  };
  window.addEventListener("pointermove", move, { signal: control.signal });
  window.addEventListener("pointerup", stop, { signal: control.signal });
  window.addEventListener("pointercancel", stop, { signal: control.signal });
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
function moveWithKeys(id: WindowId, e: KeyboardEvent) {
  const arrow = ARROWS[e.key];
  if (!arrow) return;
  e.preventDefault();
  selected.value = id;
  const { x, y } = rects.value[id];
  const { width, height } = bounds.value;
  moveTo(id, x + arrow[0] * STEP * width, y + arrow[1] * STEP * height);
}

function fixList() {
  if (priceCheck.value.listPlace) return;
  const { x, y } = rects.value.list;
  moveTo("list", x, y);
}

function reset() {
  priceCheck.value.listPlace = null;
  priceCheck.value.listSize = 100;
  craft.value.place = { ...CENTER };
  craft.value.size = 100;
  Object.assign(coins.value, {
    anchor: { pos: "tl", x: 1, y: 24 },
    size: 16,
    opacity: 45,
    rows: 4,
  });
}

function openSettings() {
  const settings = wm.widgets.value.find((w) => w.wmType === "settings")!;
  wm.show(settings.wmId);
}

function close() {
  wm.hide(props.config.wmId);
  if (Host.isElectron) {
    Host.sendEvent({ name: "OVERLAY->MAIN::focus-game", payload: undefined });
  }
}
</script>

<style lang="postcss" module>
.panel {
  @apply pointer-events-auto absolute flex flex-col gap-4 rounded-2xl p-5 text-gray-100;
  font-family: Exo2, sans-serif;
  background: linear-gradient(160deg, #1b0f2e, #0b0713);
  box-shadow:
    0 0 0 1px rgba(168, 85, 247, 0.45),
    0 20px 60px rgba(0, 0, 0, 0.75);
}

.topbar,
.footer {
  @apply flex items-center gap-3;
}

.columns {
  @apply grid min-h-0 flex-1 gap-5;
  grid-template-columns: auto minmax(0, 1fr);
}

.map {
  @apply relative overflow-hidden rounded-lg;
  background: radial-gradient(circle at 50% 45%, #2b2140, #120b1e);
  box-shadow: 0 0 0 2px rgba(168, 85, 247, 0.5);
}

.game {
  @apply absolute inset-y-0 flex items-end justify-center pb-3;
  color: #7d67a8;
  background: rgba(255, 255, 255, 0.03);
}

.mouse {
  @apply absolute text-xl text-white;
}

.box {
  @apply absolute flex cursor-move select-none items-center justify-center rounded;
  touch-action: none;
  opacity: 0.7;

  &,
  &:focus {
    outline: 2px solid var(--edge) !important;
  }

  &:hover,
  &:focus-visible {
    opacity: 1;
  }
}

.boxName {
  @apply pointer-events-none text-lg font-semibold;
}

.list {
  background: rgba(37, 99, 235, 0.35);
  --edge: #60a5fa;
}

.craft {
  background: rgba(147, 51, 234, 0.22);
  --edge: #a855f7;
  align-items: flex-end;
  padding-bottom: 0.5rem;
}

.coins {
  --edge: #5fe0a0;
}

.selected {
  opacity: 1;
  box-shadow: 0 0 1rem rgba(168, 85, 247, 0.8);
}

.off {
  opacity: 0.35;
}

.coinsPreview {
  font-family: FontinSmallCaps, sans-serif;
  @apply pointer-events-none;
}

.card {
  @apply shrink-0 rounded-xl;
  background: rgba(168, 85, 247, 0.08);
}

.selectedCard {
  box-shadow: 0 0 0 1px rgba(168, 85, 247, 0.6);
}

.cardTitle {
  @apply flex w-full items-center gap-2 rounded-xl p-3 text-lg font-semibold;

  &:hover {
    background: rgba(168, 85, 247, 0.16);
  }
}

.key {
  @apply whitespace-nowrap rounded px-2 text-base font-normal;
  background: rgba(0, 0, 0, 0.4);
  color: #e9d5ff;
}

.fields {
  @apply flex flex-col gap-3 px-4 pb-4 text-base;

  label {
    @apply flex items-center gap-3;
  }
  input {
    @apply ml-auto;
    width: 9rem;
    accent-color: #a855f7;
  }
  output {
    @apply text-right;
    width: 3rem;
  }
}

.line {
  border-color: rgba(168, 85, 247, 0.25);
}

.choice {
  @apply grid grid-cols-2 gap-1 rounded-xl p-1;
  background: rgba(0, 0, 0, 0.35);

  button {
    @apply rounded-lg px-2 py-1;
    color: #c9b8e8;
  }
  .chosen {
    @apply text-white;
    background: #7e22ce;
  }
}
</style>
