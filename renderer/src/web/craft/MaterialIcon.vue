<template>
  <img v-if="iconOf(name)" :src="iconOf(name)" draggable="false" />
  <!-- too new, the trade site has no picture of it yet -->
  <span v-else :class="$style.none" :title="nameOf(name)">
    <i class="fas fa-gem" />
  </span>
</template>

<script setup lang="ts">
import { iconOf, nameOf } from "./show";

defineProps<{
  /** in English */
  name: string;
}>();
</script>

<style lang="postcss" module>
.none {
  @apply inline-flex shrink-0 items-center justify-center text-xl;
  color: #a78bda;
}
</style>
