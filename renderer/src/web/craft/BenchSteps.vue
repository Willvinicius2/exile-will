<template>
  <section :class="ui.card">
    <div class="flex items-center gap-2 pb-2">
      <span :class="ui.heading" class="flex-1">O que você já usou</span>
      <button
        :class="ui.ghost"
        :disabled="!state.history.length"
        @click="emit('undo')"
      >
        <i class="fas fa-undo" /> Desfazer
      </button>
      <button
        :class="ui.ghost"
        :disabled="!state.history.length"
        title="Volta ao item como ele está no jogo"
        @click="emit('reset')"
      >
        Zerar
      </button>
    </div>

    <div v-if="!state.history.length" :class="ui.muted">
      <p>Isto é uma simulação. Nada é gasto no jogo.</p>
      <ol v-if="gamepad" class="mt-2 list-inside list-decimal">
        <li>Ande com o analógico pelos itens em volta do seu.</li>
        <li>Veja à direita o que pode vir.</li>
        <li>Aperte A para usar e veja o resultado.</li>
      </ol>
      <ol v-else class="mt-2 list-inside list-decimal">
        <li>Clique em um item em volta do seu.</li>
        <li>Veja à direita o que pode vir.</li>
        <li>Clique em Usar e veja o resultado.</li>
      </ol>
    </div>
    <template v-else>
      <div ref="list" :class="ui.scroll">
        <div v-for="(step, i) in state.history" :key="i" :class="$style.step">
          <material-icon
            :name="step.ref"
            class="h-8 w-8 shrink-0 object-contain"
          />
          <div class="min-w-0 flex-1">
            <div class="flex items-start gap-2">
              <span class="flex-1 font-bold leading-tight">{{
                nameOf(step.ref)
              }}</span>
              <img
                v-for="omen in step.omens"
                :key="omen"
                :src="iconOf(omen)"
                :title="nameOf(omen)"
                class="h-6 w-6"
              />
              <price-tag :value="step.price" />
            </div>
            <div
              v-for="text in step.removed"
              :key="`-${text}`"
              :class="$style.removed"
            >
              − {{ text }}
            </div>
            <div
              v-for="text in step.added"
              :key="`+${text}`"
              :class="$style.added"
            >
              ✓ {{ text }}
            </div>
          </div>
        </div>
      </div>
      <div :class="$style.total">
        <span class="flex-1"
          >Gasto até aqui
          <span v-if="state.unpriced" :class="ui.muted" class="block">
            sem contar {{ state.unpriced }} sem preço
          </span></span
        >
        <b class="text-xl text-white"><price-tag :value="state.spent" /></b>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { nextTick, shallowRef, watch } from "vue";
import type { BenchState } from "./bench";
import { iconOf, nameOf } from "./show";
import MaterialIcon from "./MaterialIcon.vue";
import PriceTag from "./PriceTag.vue";
import ui from "./bench.module.css";

const props = defineProps<{ state: BenchState; gamepad?: boolean }>();
const emit = defineEmits<{ (e: "undo" | "reset"): void }>();

const list = shallowRef<HTMLElement>();
watch(
  () => props.state.history.length,
  async () => {
    await nextTick();
    list.value?.scrollTo({ top: list.value.scrollHeight });
  },
);
</script>

<style lang="postcss" module>
.step {
  @apply mb-1 flex gap-2 rounded-lg p-2;
  background: rgba(168, 85, 247, 0.08);
}

.added {
  color: #86efac;
}

.removed {
  color: #fca5a5;
}

.total {
  @apply mt-2 flex shrink-0 items-center pt-2;
  border-top: 1px solid rgba(168, 85, 247, 0.35);
}
</style>
