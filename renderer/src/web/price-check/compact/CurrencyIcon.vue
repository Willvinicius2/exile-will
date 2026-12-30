<template>
  <img
    v-if="info.icon && failedIcon !== info.icon"
    :src="info.icon"
    :alt="info.name"
    :title="info.name"
    class="shrink-0 object-contain"
    @error="failedIcon = info.icon"
  />
  <!-- without the icon, the name still says which currency it is -->
  <span v-else :style="{ width: 'auto', height: 'auto', fontSize: '0.875rem' }">
    {{ info.name }}
  </span>
</template>

<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { currencyInfo } from "./currency";

const props = defineProps<{ currency: string }>();

const info = computed(() => currencyInfo(props.currency));
const failedIcon = shallowRef<string | undefined>();
</script>
