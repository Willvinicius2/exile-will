<template>
  <div :class="$style.worth">
    <div class="flex items-center gap-2">
      <span :class="$style.label">Valor estimado</span>
      <span class="flex-1" />
      <template v-if="price">
        <span :class="$style.price">
          ~{{ rangeText(price) }}
          <currency-icon :currency="price.currency" class="h-7 w-7" />
        </span>
        <button
          :class="$style.again"
          :disabled="!canSearch"
          :title="wait ? waitText : 'Pesquisar de novo no trade'"
          aria-label="Pesquisar o valor de novo"
          @click="emit('search')"
        >
          <i class="fas fa-sync-alt" />
        </button>
      </template>
      <span v-else-if="value.state === 'wait'" :class="ui.muted">
        <i class="fas fa-circle-notch fa-spin" /> procurando…
      </span>
      <button
        v-else
        :class="$style.search"
        :disabled="!canSearch"
        title="Procura no trade os parecidos com o item como ele está agora"
        @click="emit('search')"
      >
        <template v-if="wait">
          <i class="fas fa-hourglass-half" /> {{ waitText }}
        </template>
        <template v-else>
          <i class="fas fa-search" />
          {{ value.state === "off" ? "Pesquisar" : "Tentar de novo" }}
          <template v-if="gamepad"> (R3)</template>
        </template>
      </button>
    </div>
    <div v-if="detail" :class="$style.detail">
      <span
        v-if="trend"
        :class="trend > 0 ? $style.up : $style.down"
        class="font-bold"
        >{{ trend > 0 ? "▲" : "▼" }}</span
      >
      {{ detail }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import {
  CurrencyValue,
  displayRounding,
  usePoeninja,
} from "@/web/background/Prices";
import CurrencyIcon from "../price-check/compact/CurrencyIcon.vue";
import type { ItemValue } from "./value";
import ui from "./bench.module.css";

const props = defineProps<{
  value: ItemValue;
  /** what was found before the last materials, to see what the craft did */
  before?: ItemValue;
  /** seconds until the trade site takes another search */
  wait: number;
  disabled?: boolean;
  gamepad?: boolean;
}>();
const emit = defineEmits<{ (e: "search"): void }>();

const { autoCurrency } = usePoeninja();
const SHORT = { div: "div", exalted: "ex", chaos: "chaos" };

const canSearch = computed(() => !props.disabled && !props.wait);
const waitText = computed(() =>
  props.wait > 90
    ? `Espere ${Math.ceil(props.wait / 60)} min`
    : `Espere ${props.wait} s`,
);

const priceOf = (value?: ItemValue) =>
  value?.range && autoCurrency([value.range.min, value.range.max]);
const price = computed(() =>
  props.value.state === "ok" ? priceOf(props.value) : undefined,
);

function rangeText({ min, max }: CurrencyValue) {
  const from = displayRounding(min, true);
  const to = displayRounding(max, true);
  return from === to ? from : `${from} – ${to}`;
}

/** Above zero when the item is worth more than in the search before. */
const trend = computed(() => {
  const { value, before } = props;
  if (!value.range || !before?.range) return 0;
  const change = value.range.min / before.range.min;
  return change > 1.05 ? 1 : change < 0.95 ? -1 : 0;
});

const detail = computed(() => {
  const { value, wait } = props;
  const before = priceOf(props.before);
  const parts: string[] = [];
  if (value.state === "ok") {
    parts.push(
      `${value.count} parecidos à venda${value.isLoose ? ", com metade dos modificadores" : ""}`,
    );
  } else if (wait) {
    parts.push("Limite de buscas do trade");
  } else if (value.text) {
    parts.push(value.text);
  }
  if (before) {
    parts.push(`antes valia ~${rangeText(before)} ${SHORT[before.currency]}`);
  }
  return parts.join(" · ");
});
</script>

<style lang="postcss" module>
.worth {
  @apply mt-2 shrink-0 rounded-lg px-3 py-2;
  background: rgba(168, 85, 247, 0.12);
  border: 1px solid rgba(168, 85, 247, 0.35);
}

.label {
  @apply whitespace-nowrap;
  font-weight: 600;
  color: #e9d5ff;
}

.price {
  @apply inline-flex items-center gap-1 text-2xl text-white;
  font-weight: 600;
  text-shadow: 0 0 1rem #a855f7;
}

.detail {
  color: #b7a5d8;
}

.up {
  color: #86efac;
}

.down {
  color: #fca5a5;
}

.again {
  @apply rounded-full px-2 py-1;
  color: #d8c7f5;

  &:hover:not(:disabled) {
    background: rgba(168, 85, 247, 0.32);
    color: #fff;
  }

  &:disabled {
    opacity: 0.4;
  }
}

.search {
  @apply whitespace-nowrap rounded-full px-4 py-1 text-white;
  font-weight: 600;
  background: linear-gradient(135deg, #9333ea, #a21caf);

  &:hover:not(:disabled) {
    background: linear-gradient(135deg, #a855f7, #c026d3);
  }

  &:disabled {
    background: rgba(168, 85, 247, 0.14);
    color: #a893d1;
    cursor: default;
  }
}
</style>
