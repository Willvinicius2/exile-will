<template>
  <span v-if="price" class="inline-flex items-center gap-1 whitespace-nowrap">
    <template v-if="price.min >= 0.95">{{ shown(price.min) }}</template>
    <template v-else-if="short">&lt;1</template>
    <template v-else>{{ shown(1 / price.min) }} por 1</template>
    <currency-icon
      :currency="price.currency"
      :class="short ? 'h-4 w-4' : 'h-5 w-5'"
    />
  </span>
  <span v-else class="text-gray-500">{{ short ? "–" : "sem preço" }}</span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePoeninja } from "@/web/background/Prices";
import CurrencyIcon from "../price-check/compact/CurrencyIcon.vue";

const props = defineProps<{
  /** in divines */
  value?: number;
  /** when there is little room */
  short?: boolean;
}>();

const shown = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 1 : 0 });

const { autoCurrency } = usePoeninja();
const price = computed(() => (props.value ? autoCurrency(props.value) : null));
</script>
