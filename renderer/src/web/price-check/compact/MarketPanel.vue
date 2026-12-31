<template>
  <div ref="panelEl" :class="$style.panel">
    <div :class="$style.topbar">
      <img src="/images/exile-play.png" class="h-6 w-6" />
      <span :class="$style.brand">{{ APP_NAME }}</span>
      <span class="flex-1" />
      <update-button />
      <button
        v-if="canCraft"
        :class="$style.ghost"
        title="O que dá para fazer com este item, e a chance de cada coisa"
        @click="emit('craft')"
      >
        <i class="fas fa-hammer text-xs" /> Craft
      </button>
      <button
        :class="$style.live"
        :disabled="searching"
        title="Buscar os anúncios de agora"
        @click="emit('refresh', { quiet: false })"
      >
        <span
          :class="[
            $style.liveDot,
            { [$style.liveOld]: ageSeconds === null || ageSeconds > 60 },
          ]"
        />
        <template v-if="searching">atualizando…</template>
        <template v-else-if="ageSeconds === null">atualizar</template>
        <template v-else-if="ageSeconds < 3">atualizado agora</template>
        <template v-else>atualizado há {{ ageSeconds }} s</template>
        <i class="fas fa-sync-alt text-xs" :class="{ 'fa-spin': searching }" />
      </button>
      <button
        v-if="siteUrl"
        :class="$style.ghost"
        title="Abre esta busca no navegador"
        @click="openSite"
      >
        Abrir no site <i class="fas fa-external-link-alt text-xs" />
      </button>
      <button :class="$style.ghost" title="Fechar (Esc)" @click="emit('close')">
        <i class="fas fa-times" />
      </button>
    </div>

    <div :class="$style.hero">
      <div class="min-w-0 flex-1">
        <div :class="[$style.title, $style[`rarity${rarity}`]]">
          {{ title }}
        </div>
        <slot name="price" />
        <div :class="$style.detail"><slot name="detail" />&nbsp;</div>
      </div>
      <div v-if="priceDots.length" :class="$style.spread">
        <div :class="$style.spreadLine">
          <span
            v-for="dot in priceDots"
            :key="dot.id"
            :class="$style.spreadDot"
            :style="{ left: dot.left }"
          />
        </div>
        <div class="flex justify-between">
          <span>mais barato</span><span>mais caro</span>
        </div>
      </div>
    </div>

    <div v-if="possible.length" :class="$style.possible">
      <span :class="$style.label">Pode ser</span>
      <span
        v-for="unique in possible"
        :key="unique.name"
        :class="$style.possibleItem"
      >
        <span :class="$style.rarityUnique">{{ unique.name }}</span>
        <b v-if="unique.price">{{ unique.price }}</b>
      </span>
    </div>

    <div class="flex min-h-0 flex-1">
      <section class="flex min-w-0 flex-1 flex-col">
        <div v-if="!rows.length" :class="$style.empty">
          <i v-if="searching" class="fas fa-circle-notch fa-spin text-3xl" />
          {{ emptyText }}
        </div>
        <div
          v-else
          ref="listEl"
          :class="[$style.list, { [$style.listOld]: searching }]"
          @scroll="onScroll"
        >
          <template v-for="(row, idx) in rows" :key="row.id">
            <div
              v-if="row.isLooser && !rows[idx - 1]?.isLooser"
              :class="$style.divider"
            >
              Menos parecidos com o seu
            </div>
            <div
              :class="[$style.card, { [$style.cardOpen]: openedId === row.id }]"
              :data-picked="isPicked('row', idx)"
            >
              <button
                :class="$style.row"
                :disabled="!row.listing?.displayItem"
                @click="
                  toggleItem(
                    ($event.currentTarget as HTMLElement).parentElement!,
                    row.id,
                  )
                "
              >
                <span :class="$style.cost">
                  <span :class="$style.amount">{{ row.amount }}</span>
                  <currency-icon :currency="row.currency" class="h-7 w-7" />
                </span>
                <span class="min-w-0 flex-1 text-left">
                  <span class="flex items-center gap-2">
                    <span :class="$style.name">
                      <template v-if="row.stock"
                        >{{ row.stock }} em estoque</template
                      >
                      <template v-else>{{
                        row.listing?.displayItem?.title[0]
                      }}</template>
                    </span>
                    <span v-if="row.isNew" :class="$style.new">novo</span>
                    <span class="flex-1" />
                    <i
                      v-if="row.listing?.isInstantBuyout"
                      class="fas fa-bolt text-xs text-purple-300"
                      title="Compra direta, sem falar com o vendedor"
                    />
                    <span :class="$style.age">{{
                      timeAgo(row.indexed, now)
                    }}</span>
                  </span>
                  <span
                    v-if="openedId !== row.id && previewMods(row).length"
                    :class="$style.preview"
                  >
                    <span v-for="(mod, i) in previewMods(row)" :key="i">{{
                      mod.text
                    }}</span>
                  </span>
                  <span v-else-if="row.stock" :class="$style.age">{{
                    row.seller
                  }}</span>
                </span>
              </button>
              <div
                v-if="openedId === row.id && row.listing"
                class="px-2 pb-2 text-base"
              >
                <tooltip-item class="w-full" hide-icon :result="row.listing" />
                <div class="mt-1 text-center" :class="$style.age">
                  Vendedor: {{ row.listing.accountName }}
                </div>
              </div>
            </div>
          </template>
          <div v-if="hasMore" class="py-2 text-center" :class="$style.age">
            Carregando mais…
          </div>
        </div>
      </section>

      <section v-if="choices.length" :class="$style.mods">
        <div v-if="hasBuyoutFilter" :class="$style.segments">
          <button
            :class="{ [$style.segmentOn]: buyoutOnly }"
            @click="setBuyoutOnly(true)"
          >
            Compra direta
          </button>
          <button
            :class="{ [$style.segmentOn]: !buyoutOnly }"
            @click="setBuyoutOnly(false)"
          >
            Todos
          </button>
        </div>
        <div v-if="withRoll.length" :class="$style.segments">
          <button
            :class="{ [$style.segmentOn]: !isAnyValue }"
            @click="setAnyValue(false)"
          >
            Com mínimo
          </button>
          <button
            :class="{ [$style.segmentOn]: isAnyValue }"
            @click="setAnyValue(true)"
          >
            Qualquer valor
          </button>
        </div>
        <div class="flex items-baseline justify-between px-3 pb-1">
          <span :class="$style.label">Comparar por</span>
          <span :class="$style.age">mínimo</span>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-2">
          <div
            v-for="(choice, idx) in choices"
            :key="idx"
            :class="[
              $style.mod,
              {
                [$style.modOff]: !choice.enabled,
                [$style.modEmpty]: choice.empty,
              },
            ]"
            :data-picked="isPicked('mod', idx)"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer gap-2">
              <input
                type="checkbox"
                :class="$style.switch"
                :checked="choice.enabled"
                @change="toggle(choice)"
              />
              <span v-if="choice.empty">
                <b>{{ emptyLabel(choice.empty) }}</b>
                <br />{{ emptySides(choice.empty) }}
                <span class="block" :class="$style.hint">{{
                  choice.enabled
                    ? "Só compara com itens que também têm esse espaço"
                    : "Compara também com itens cheios, que valem mais"
                }}</span>
              </span>
              <span v-else>{{ modText(choice.stat) }}</span>
            </label>
            <span v-if="choice.stat.roll" class="flex shrink-0 items-center">
              <input
                v-model.number="choice.stat.roll.min"
                type="number"
                step="any"
                placeholder="qualquer"
                :class="$style.min"
                @focus="($event.target as HTMLInputElement).select()"
                @change="searchSoon"
                @keydown.enter="search"
              />
              <button
                :class="$style.clearMin"
                :title="
                  hasMin(choice) ? 'Tirar o mínimo' : 'Voltar o valor do item'
                "
                @click="toggleMin(choice)"
              >
                <i
                  class="fas text-xs"
                  :class="hasMin(choice) ? 'fa-times' : 'fa-undo'"
                />
              </button>
            </span>
          </div>
        </div>
        <div :class="$style.actions">
          <div
            v-if="canCount"
            class="mb-3 flex items-center gap-2"
            :data-picked="isPicked('needed')"
          >
            <span class="flex-1">Ter pelo menos</span>
            <button :class="$style.step" @click="changeNeeded(needed - 1)">
              −
            </button>
            <span class="w-12 text-center font-bold"
              >{{ needed }} de {{ countable }}</span
            >
            <button :class="$style.step" @click="changeNeeded(needed + 1)">
              +
            </button>
          </div>
          <div
            v-else-if="countable > maxCompared"
            class="mb-3"
            :class="$style.hint"
          >
            O site compara até {{ maxCompared }} de uma vez. Entram os
            {{ maxCompared }} que mais pesam no preço.
          </div>
          <button
            :class="$style.search"
            :data-picked="isPicked('search')"
            @click="search"
          >
            <template v-if="searching">Pesquisando…</template>
            <template v-else
              ><i class="fas fa-search text-sm" /> Pesquisar</template
            >
          </button>
        </div>
      </section>
    </div>

    <footer v-if="gamepad" :class="$style.hints">
      <span><b>A</b> marcar ou abrir</span>
      <span><b>LB</b> <b>RB</b> mudar o valor</span>
      <span><b>X</b> tirar o mínimo</span>
      <span><b>B</b> fechar</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { ItemRarity } from "@/parser";
import { useIntervalFn } from "@vueuse/core";
import { Host } from "@/web/background/IPC";
import type { GamepadButton } from "@ipc/types";
import {
  INTERNAL_TRADE_IDS,
  InternalTradeId,
  StatFilter,
} from "../filters/interfaces";
import TooltipItem from "../trade/TooltipItem.vue";
import { movePick, PickedLine, stepMin } from "./gamepad";
import { timeAgo } from "./age";
import { emptyLabel, emptySides } from "./empty";
import CurrencyIcon from "./CurrencyIcon.vue";
import UpdateButton from "@/web/ui/UpdateButton.vue";
import { APP_NAME } from "@/web/app";
import { ModChoice, Row } from "./types";

const props = defineProps<{
  title: string;
  rarity?: ItemRarity;
  /** mutated here, the parent reads it on the next search */
  choices: ModChoice[];
  /** what an unidentified unique can turn out to be */
  possible: Array<{ name: string; price?: string }>;
  needed: number;
  rows: Row[];
  emptyText: string;
  searching: boolean;
  /** when the trade site answered */
  updatedAt?: number;
  hasMore: boolean;
  canCraft: boolean;
  siteUrl?: string;
  /** false for currency, it is not sold by instant buyout */
  hasBuyoutFilter: boolean;
  buyoutOnly: boolean;
  /** opened with the controller, there may be no mouse at all */
  gamepad?: boolean;
  /** changes with every price check */
  checkCount: number;
  /** how many modifiers the trade site takes in one search */
  maxCompared: number;
  /** the same for "at least X of them", which costs a little more */
  maxCounted: number;
}>();

const emit = defineEmits<{
  (e: "search" | "close" | "more" | "craft"): void;
  (e: "refresh", opts: { quiet: boolean }): void;
  (e: "update:buyoutOnly", value: boolean): void;
  (e: "update:needed", value: number): void;
}>();

const { t } = useI18n();

const openedId = shallowRef<string | null>(null);
watch(
  () => props.rows,
  (rows) => {
    if (!rows.some((row) => row.id === openedId.value)) openedId.value = null;
  },
);

/** Opens the item at the top of the list, so all of it is on screen. */
function toggleItem(card: HTMLElement, id: string) {
  openedId.value = openedId.value === id ? null : id;
  if (openedId.value) {
    nextTick(() => card.scrollIntoView({ block: "start" }));
  }
}

/** Properties like energy shield are always required, so they don't count. */
const countable = computed(
  () => props.choices.filter((c) => c.enabled && !c.isProperty).length,
);

/** The trade site refuses "at least" for more of them. */
const canCount = computed(
  () => countable.value > 1 && countable.value <= props.maxCounted,
);

function toggle(choice: ModChoice) {
  const wantedAll = props.needed >= countable.value;
  choice.enabled = !choice.enabled;
  if (!choice.isProperty) {
    // an explicit choice means "these ones", until the player loosens it
    setNeeded(
      wantedAll || !choice.enabled ? countable.value : props.needed + 1,
    );
  }
  searchSoon();
}

function setNeeded(value: number) {
  const least = canCount.value ? 1 : countable.value;
  emit("update:needed", Math.max(least, Math.min(value, countable.value)));
}
function changeNeeded(value: number) {
  setNeeded(value);
  searchSoon();
}

const withRoll = computed(() => props.choices.filter((c) => c.stat.roll));
const hasMin = ({ stat }: ModChoice) => typeof stat.roll?.min === "number";
const isAnyValue = computed(() => !withRoll.value.some(hasMin));

function setMin(choice: ModChoice, isWanted: boolean) {
  const { roll } = choice.stat;
  if (!roll) return;
  if (!isWanted) roll.min = undefined;
  else if (!hasMin(choice)) roll.min = choice.firstMin ?? roll.value;
}
function toggleMin(choice: ModChoice) {
  setMin(choice, !hasMin(choice));
  searchSoon();
}
function setAnyValue(value: boolean) {
  if (isAnyValue.value === value) return;
  for (const choice of withRoll.value) setMin(choice, !value);
  searchSoon();
}

/** Gives time to change more than one, each search counts for the limit. */
const SEARCH_AFTER_MS = 1400;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let wantedKey = "";
function searchSoon() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (compareKey() !== wantedKey) search();
  }, SEARCH_AFTER_MS);
}

function search() {
  clearTimeout(searchTimer);
  wantedKey = compareKey();
  listEl.value?.scrollTo({ top: 0 });
  emit("search");
}

function setBuyoutOnly(value: boolean) {
  if (props.buyoutOnly === value) return;
  emit("update:buyoutOnly", value);
  nextTick(search);
}

// The market keeps moving while the list is open.
const REFRESH_EVERY_S = 45;
const MAX_REFRESHES = 10;
const now = shallowRef(Date.now());
let refreshes = 0;
let lastAttempt = 0;

const compareKey = () =>
  JSON.stringify([
    props.needed,
    props.choices.map((c) => [c.enabled, c.stat.roll?.min]),
  ]);
let searchedKey = "";
watch(
  () => props.updatedAt,
  () => {
    now.value = Date.now();
    lastAttempt = now.value;
    searchedKey = compareKey();
  },
);

const ageSeconds = computed(() =>
  props.updatedAt
    ? Math.max(0, Math.round((now.value - props.updatedAt) / 1000))
    : null,
);

useIntervalFn(() => {
  now.value = Date.now();
  if (
    ageSeconds.value !== null &&
    now.value - lastAttempt >= REFRESH_EVERY_S * 1000 &&
    refreshes < MAX_REFRESHES &&
    isUntouched()
  ) {
    refreshes += 1;
    lastAttempt = now.value;
    emit("refresh", { quiet: true });
  }
}, 1000);

/** Nothing may move under the hands of the player, or run while hidden. */
function isUntouched() {
  return (
    panelEl.value?.offsetParent != null &&
    !props.searching &&
    !openedId.value &&
    props.rows.length <= 20 &&
    (listEl.value?.scrollTop ?? 0) === 0 &&
    searchedKey === compareKey()
  );
}

watch(
  () => props.checkCount,
  () => {
    refreshes = 0;
    wantedKey = "";
    clearTimeout(searchTimer);
  },
);

// few listings may not even fill the panel, and then there is no scrolling
watch(
  () => props.rows,
  () => {
    nextTick(onScroll);
  },
);

function onScroll() {
  const el = listEl.value;
  if (!el?.offsetParent || !props.hasMore) return;
  if (el.scrollTop + el.clientHeight > el.scrollHeight - 160) emit("more");
}

/** Where each listing is between the cheapest and the most expensive one. */
const priceDots = computed(() => {
  const priced = props.rows.filter((row) => row.value && row.value > 0);
  if (priced.length < 3) return [];
  const logs = priced.map((row) => Math.log(row.value!));
  const min = Math.min(...logs);
  const span = Math.max(...logs) - min;
  if (!(span > 0)) return [];
  return priced.map((row, i) => ({
    id: row.id,
    left: `${((logs[i] - min) / span) * 100}%`,
  }));
});

/** The modifiers are what makes the price, so they are visible right away. */
function previewMods(row: Row) {
  const item = row.listing?.displayItem;
  if (!item) return [];
  return [
    ...(item.fracturedMods ?? []),
    ...(item.explicitMods ?? []),
    ...(item.desecratedMods ?? []),
  ].slice(0, 6);
}

function modText(stat: StatFilter) {
  if (INTERNAL_TRADE_IDS.includes(stat.tradeId[0] as InternalTradeId)) {
    const value = stat.roll?.value ?? "#";
    return t(stat.tradeId[0], [value, value]);
  }
  const text = stat.roll
    ? stat.text.replace("#", String(stat.roll.value))
    : stat.text;
  // the search leaves out the items that have it, like the cannons
  return stat.not ? `Sem: ${text}` : text;
}

function openSite() {
  window.open(props.siteUrl);
}

const SCROLL_STEP = 90;
const panelEl = shallowRef<HTMLElement | null>(null);
const listEl = shallowRef<HTMLElement | null>(null);
const pick = shallowRef<PickedLine>({ kind: "row", idx: 0 });

const layout = computed(() => ({
  mods: props.choices.length,
  hasNeeded: canCount.value,
  rows: props.rows.length,
}));

/** `undefined` removes the attribute */
function isPicked(kind: PickedLine["kind"], idx = 0) {
  const { value } = pick;
  return (
    (props.gamepad && value.kind === kind && value.idx === idx) || undefined
  );
}

function pickedEl() {
  return panelEl.value?.querySelector<HTMLElement>("[data-picked]");
}

function onGamepad(button: GamepadButton) {
  // the picked line can be gone after a new search
  pick.value = movePick(pick.value, null, layout.value);
  const { kind, idx } = pick.value;

  switch (button) {
    case "up":
    case "down":
    case "left":
    case "right":
      pick.value = movePick(pick.value, button, layout.value);
      nextTick(() => pickedEl()?.scrollIntoView({ block: "nearest" }));
      if (button === "down" && idx >= props.rows.length - 2) emit("more");
      break;
    case "scroll-up":
    case "scroll-down":
      listEl.value?.scrollBy({
        top: button === "scroll-up" ? -SCROLL_STEP : SCROLL_STEP,
      });
      break;
    case "X":
      if (kind === "mod" && props.choices[idx].stat.roll) {
        toggleMin(props.choices[idx]);
      } else {
        search();
      }
      break;
    case "A":
      if (kind === "row") {
        const row = props.rows[idx];
        const card = pickedEl();
        if (card && row?.listing?.displayItem) toggleItem(card, row.id);
      } else if (kind === "search") {
        search();
      } else if (kind === "mod") {
        toggle(props.choices[idx]);
      }
      break;
    case "LB":
    case "RB": {
      const direction = button === "RB" ? 1 : -1;
      const roll = kind === "mod" ? props.choices[idx].stat.roll : undefined;
      if (kind === "needed") changeNeeded(props.needed + direction);
      else if (roll) {
        roll.min = stepMin(roll, direction);
        searchSoon();
      }
      break;
    }
  }
}

const gamepadEvents = Host.onEvent("MAIN->OVERLAY::gamepad", (e) => {
  if (props.gamepad && e.panel === "list") onGamepad(e.button);
});
onUnmounted(() => {
  gamepadEvents.abort();
  clearTimeout(searchTimer);
});
</script>

<style lang="postcss" module>
.panel {
  @apply flex h-full w-full flex-col overflow-hidden text-gray-200;
  font-family: Exo2, sans-serif;
  font-size: 1rem;
  line-height: 1.375rem;
  border: 1px solid rgba(168, 85, 247, 0.55);
  border-radius: 1.25rem;
  background:
    radial-gradient(
      45rem 22rem at 12% -4rem,
      rgba(147, 51, 234, 0.5),
      transparent 70%
    ),
    rgba(9, 5, 15, 0.98);
  box-shadow:
    0 0 2.5rem rgba(126, 34, 206, 0.35),
    0 1rem 3rem rgba(0, 0, 0, 0.7);
}

.topbar {
  @apply flex items-center gap-2 px-4 pt-3;
}

.brand {
  font-weight: 600;
  color: #d8b4fe;
}

.ghost,
.live {
  @apply rounded-full px-3 py-1 text-sm;
  color: #d8c7f5;
  background: rgba(168, 85, 247, 0.14);

  &:hover {
    background: rgba(168, 85, 247, 0.32);
    color: #fff;
  }
}

.live {
  @apply flex items-center gap-2;
}

.liveDot {
  @apply h-2 w-2 rounded-full;
  background: #4ade80;
  box-shadow: 0 0 0.5rem #4ade80;
}

.liveOld {
  background: #fbbf24;
  box-shadow: 0 0 0.5rem #fbbf24;
}

.hero {
  @apply flex items-end gap-6 px-5 pb-4 pt-2;
}

.title {
  @apply truncate text-lg;
  font-weight: 600;
}

.rarityMagic {
  color: #9d9dff;
}
.rarityRare {
  color: #ffee80;
}
.rarityUnique {
  color: #e08a4a;
}

.detail {
  color: #c4b1e6;
}

.spread {
  @apply w-72 shrink-0 text-xs;
  color: #a996cc;
}

.spreadLine {
  @apply relative mx-2 mb-3 rounded-full;
  height: 0.375rem;
  background: linear-gradient(90deg, #a855f7, #3b1a63);
}

.spreadDot {
  @apply absolute rounded-full;
  top: 50%;
  height: 0.875rem;
  width: 0.875rem;
  transform: translate(-50%, -50%);
  background: #f3e8ff;
  border: 0.1875rem solid #7e22ce;
}

.possible {
  @apply flex max-h-28 flex-wrap items-center gap-2 overflow-y-auto px-5 pb-4 text-base;
}

.possibleItem {
  @apply flex gap-2 rounded-full px-3 py-1;
  background: rgba(168, 85, 247, 0.14);
}

.empty {
  @apply flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center text-lg;
  color: #a996cc;
}

.list {
  @apply min-h-0 flex-1 overflow-y-auto pb-3 pl-4 pr-2;
}

/** Not the answer to the search that is running. */
.listOld {
  opacity: 0.45;
}

.divider {
  @apply mb-2 mt-3 text-base;
  font-weight: 600;
  color: #d8b4fe;
}

.card {
  @apply mb-2 overflow-hidden rounded-xl;
  background: rgba(168, 85, 247, 0.09);
}

.cardOpen {
  background: rgba(168, 85, 247, 0.2);
}

.row {
  @apply flex w-full items-stretch gap-3 pr-3;

  &:not(:disabled):hover {
    background: rgba(168, 85, 247, 0.14);
  }

  > span:last-child {
    @apply py-2;
  }
}

.cost {
  @apply flex w-28 shrink-0 items-center justify-center gap-2;
  background: linear-gradient(135deg, #7e22ce, #4c1d95);
}

.amount {
  @apply text-2xl text-white;
  font-weight: 600;
}

.name {
  @apply truncate text-base;
  font-weight: 600;
}

.new {
  @apply rounded-full px-2 text-xs;
  background: #4ade80;
  color: #052e16;
  font-weight: 600;
}

.age {
  @apply whitespace-nowrap text-sm;
  color: #a996cc;
}

.preview {
  @apply mt-1 grid grid-cols-2 gap-x-4 text-sm;
  color: #cbb9ec;

  > span {
    @apply truncate;
  }
}

.mods {
  @apply mb-3 mr-4 flex shrink-0 flex-col overflow-hidden rounded-xl;
  width: 22rem;
  background: rgba(8, 3, 17, 0.55);
}

.segments {
  @apply mx-3 mb-2 mt-3 flex rounded-full p-1 text-sm;
  background: rgba(168, 85, 247, 0.14);

  button {
    @apply flex-1 rounded-full py-1;
    color: #c4b1e6;
  }

  .segmentOn {
    @apply text-white;
    background: #7e22ce;
    font-weight: 600;
  }
}

.label {
  font-weight: 600;
}

.mod {
  @apply flex items-start gap-2 rounded-lg px-1 py-2 text-sm;
}

.modEmpty {
  @apply mb-1 px-2;
  background: rgba(168, 85, 247, 0.16);
}

.modOff {
  color: #7f6ca3;
}

.switch {
  @apply relative shrink-0 cursor-pointer rounded-full;
  appearance: none;
  margin-top: 0.125rem;
  height: 1.125rem;
  width: 2rem;
  background: #3a2759;
  transition: background 0.15s;

  &::before {
    @apply absolute rounded-full;
    content: "";
    left: 0.125rem;
    top: 0.125rem;
    height: 0.875rem;
    width: 0.875rem;
    background: #a996cc;
    transition: transform 0.15s;
  }

  &:checked {
    background: #9333ea;
  }

  &:checked::before {
    background: #fff;
    transform: translateX(0.875rem);
  }
}

.min {
  @apply w-16 shrink-0 rounded-md px-1 text-center;
  background: #2a1846;
  appearance: textfield;

  &:focus {
    box-shadow: 0 0 0 2px #a855f7;
  }

  &::-webkit-inner-spin-button {
    appearance: none;
  }
}

.clearMin {
  @apply h-7 w-7 shrink-0 rounded-full;
  color: #c4b1e6;

  &:hover {
    color: #fff;
    background: #6b21a8;
  }
}

.hint {
  color: #c4b1e6;
}

.actions {
  @apply p-3 text-sm;
}

.step {
  @apply h-7 w-7 rounded-full text-base leading-none;
  background: #3a2759;

  &:hover {
    background: #6b21a8;
  }
}

.search {
  @apply w-full rounded-full py-2 text-base text-white;
  font-weight: 600;
  background: linear-gradient(90deg, #7e22ce, #a21caf);

  &:hover {
    filter: brightness(1.15);
  }

  &:disabled {
    opacity: 0.6;
  }
}

.panel [data-picked] {
  outline: 3px solid #f0abfc;
  outline-offset: -3px;
}

.hints {
  @apply flex justify-center gap-6 pb-3 text-sm;
  color: #a996cc;

  b {
    @apply rounded-md px-2 text-white;
    background: #6b21a8;
  }
}

.panel ::-webkit-scrollbar {
  width: 0.5rem;
}

.panel ::-webkit-scrollbar-track {
  box-shadow: none;
}

.panel ::-webkit-scrollbar-thumb {
  @apply rounded-full;
  box-shadow: none;
  background: #5b2a91;
}
</style>
