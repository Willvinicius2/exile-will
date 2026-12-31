<template>
  <section :class="ui.card">
    <div :class="ui.heading" class="pb-2">Sugestões para agora</div>
    <div :class="ui.scroll">
      <button
        v-for="suggestion in suggestions"
        :key="[suggestion.ref, ...suggestion.omens].join()"
        :class="$style.suggestion"
        :disabled="disabled"
        data-gamepad-goes
        @click="emit('pick', suggestion)"
      >
        <span class="flex shrink-0 flex-col items-center">
          <material-icon
            :name="suggestion.ref"
            class="h-10 w-10 object-contain"
          />
          <span class="flex">
            <img
              v-for="omen in suggestion.omens"
              :key="omen"
              :src="iconOf(omen)"
              class="h-6 w-6 object-contain"
            />
          </span>
        </span>
        <span class="min-w-0 flex-1 text-left">
          <span class="block font-bold leading-tight text-white">
            {{ nameOf(suggestion.ref) }}
          </span>
          <span
            v-for="omen in suggestion.omens"
            :key="omen"
            class="block leading-tight"
            :class="$style.with"
            >+ {{ nameOf(omen) }}</span
          >
          <span class="block" :class="ui.muted">{{ suggestion.why }}</span>
          <span
            v-if="suggestion.badge"
            :class="[$style.badge, $style[`badge_${suggestion.badge}`]]"
            >{{ BADGE[suggestion.badge] }}</span
          >
        </span>
        <span class="shrink-0 text-right">
          <span
            v-if="suggestion.wanted !== undefined"
            class="block text-xl text-white"
            ><b>{{ percent(suggestion.wanted) }}</b></span
          >
          <span
            v-if="suggestion.perHit !== undefined"
            class="block"
            title="Custo médio até acertar"
            ><price-tag :value="suggestion.perHit"
          /></span>
        </span>
      </button>
      <div v-if="!suggestions.length" :class="ui.muted">
        Nada a sugerir para o item do jeito que está.
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { BenchSuggestion } from "./bench";
import { iconOf, nameOf, percent } from "./show";
import MaterialIcon from "./MaterialIcon.vue";
import PriceTag from "./PriceTag.vue";
import ui from "./bench.module.css";

const BADGE = {
  chance: "maior chance",
  cost: "melhor custo",
  safe: "sem risco",
};

defineProps<{
  suggestions: BenchSuggestion[];
  /** the simulation waits for an answer */
  disabled: boolean;
}>();
const emit = defineEmits<{ (e: "pick", value: BenchSuggestion): void }>();
</script>

<style lang="postcss" module>
.suggestion {
  @apply mb-2 flex w-full items-start gap-3 rounded-xl px-3 py-2;
  background: rgba(168, 85, 247, 0.1);

  &:hover:not(:disabled) {
    background: rgba(168, 85, 247, 0.28);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.with {
  color: #86efac;
}

.badge {
  @apply mt-1 inline-block rounded-full px-2 text-sm;
  background: #e9d5ff;
  color: #3b0764;
  font-weight: 600;
}

.badge_cost {
  background: #4ade80;
  color: #052e16;
}

.badge_safe {
  background: #93c5fd;
  color: #172554;
}
</style>
