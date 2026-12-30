<template>
  <span v-if="price" class="inline-flex items-center gap-1 whitespace-nowrap">
    <template v-if="price.min < 0.95"
      >{{ shown(1 / price.min) }} por 1</template
    >
    <template v-else>{{ shown(price.min) }}</template>
    <currency-icon :currency="price.currency" class="h-5 w-5" />
  </span>
  <span v-else class="text-gray-500">sem preço</span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePoeninja } from "@/web/background/Prices";
import CurrencyIcon from "../price-check/compact/CurrencyIcon.vue";

/** in divines */
const props = defineProps<{ value?: number }>();

const shown = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 1 : 0 });

const { autoCurrency } = usePoeninja();
const price = computed(() =>
  props.value === undefined ? null : autoCurrency(props.value),
);
</script>
