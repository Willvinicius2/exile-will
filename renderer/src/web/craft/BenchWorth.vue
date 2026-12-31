<template>
  <div :class="$style.worth">
    <div class="flex items-center gap-2">
      <span :class="$style.label">Valor estimado</span>
      <span class="flex-1" />
      <span v-if="price" :class="$style.price">
        ~{{ rangeText(price) }}
        <currency-icon :currency="price.currency" class="h-7 w-7" />
      </span>
      <span v-else-if="value.state === 'wait'" :class="ui.muted">
        <i class="fas fa-circle-notch fa-spin" /> procurando…
      </span>
      <span v-else :class="ui.muted">{{ value.text ?? "sem busca" }}</span>
      <button
        :class="$style.again"
        :disabled="value.state === 'wait'"
        title="Buscar de novo no trade"
        aria-label="Buscar o valor de novo"
        @click="emit('refresh')"
      >
        <i class="fas fa-sync-alt" />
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
  /** the item before any material, to see what the craft did */
  first: ItemValue;
  /** false while the item is still as it is in the game */
  isChanged: boolean;
}>();
const emit = defineEmits<{ (e: "refresh"): void }>();

const { autoCurrency } = usePoeninja();
const SHORT = { div: "div", exalted: "ex", chaos: "chaos" };

const priceOf = ({ range }: ItemValue) =>
  range && autoCurrency([range.min, range.max]);
const price = computed(() =>
  props.value.state === "ok" ? priceOf(props.value) : undefined,
);

function rangeText({ min, max }: CurrencyValue) {
  const from = displayRounding(min, true);
  const to = displayRounding(max, true);
  return from === to ? from : `${from} – ${to}`;
}

/** Above zero when the item is worth more than before the first material. */
const trend = computed(() => {
  const { value, first, isChanged } = props;
  if (!isChanged || value.state !== "ok" || first.state !== "ok") return 0;
  const change = value.range!.min / first.range!.min;
  return change > 1.05 ? 1 : change < 0.95 ? -1 : 0;
});

const detail = computed(() => {
  const { value, first, isChanged } = props;
  const before = priceOf(first);
  const parts: string[] = [];
  if (value.state === "ok") {
    parts.push(
      `${value.count} parecidos à venda${value.isLoose ? ", com metade dos modificadores" : ""}`,
    );
  }
  if (isChanged && first.state === "ok" && before) {
    parts.push(
      `no começo valia ~${rangeText(before)} ${SHORT[before.currency]}`,
    );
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
</style>
