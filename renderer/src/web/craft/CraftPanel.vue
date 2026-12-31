<template>
  <div
    ref="panelEl"
    :class="[
      $style.panel,
      { [$style.message]: !isReady, [$style.byGamepad]: gamepad },
    ]"
  >
    <div :class="$style.topbar">
      <img src="/images/exile-play.png" class="h-7 w-7" />
      <span :class="$style.brand">{{ APP_NAME }} · Bancada de craft</span>
      <span class="flex-1" />
      <update-button />
      <span :class="ui.muted">Preços do câmbio, a cada 30 minutos</span>
      <button :class="ui.ghost" title="Fechar (Esc)" @click="emit('close')">
        <i class="fas fa-times" />
      </button>
    </div>

    <div v-if="!isReady || !bench || !item" :class="$style.empty">
      <i v-if="isLoading" class="fas fa-circle-notch fa-spin text-3xl" />
      {{ shownProblem ?? "Abrindo os modificadores…" }}
    </div>

    <template v-else>
      <div :class="$style.columns">
        <div class="flex min-h-0 flex-col gap-3" data-gamepad-zone>
          <bench-steps
            :state="bench.state"
            :gamepad="gamepad"
            :class="$style.steps"
            @undo="bench.undo()"
            @reset="bench.reset()"
          />
          <bench-suggestions
            :suggestions="bench.state.suggestions"
            :disabled="Boolean(bench.state.question)"
            class="flex-1"
            @pick="follow"
          />
        </div>

        <bench-stash
          :state="bench.state"
          :selected="selected"
          :gamepad="gamepad"
          data-gamepad-zone
          @select="selected = $event"
          @use="use"
          @toggle-omen="bench.toggleOmen($event)"
          @grades="hasGrades = $event"
        >
          <bench-item-card
            :item="bench.state.item"
            :name="item.info.name"
            :icon="itemIcon"
            :question="bench.state.question"
            :preview="preview"
            :selected="selected"
            :can-use="canUse"
            :omens="omens"
            @use="selected && use(selected)"
            @answer="bench.answer($event)"
            @toggle-omen="bench.toggleOmen($event)"
          >
            <bench-worth
              :value="worth.value.value"
              :before="worth.before.value"
              :wait="worth.wait.value"
              :empty="emptyNow"
              :disabled="Boolean(bench.state.question)"
              :gamepad="gamepad"
              @search="worth.search()"
            />
          </bench-item-card>
        </bench-stash>

        <bench-odds
          :key="selected"
          data-gamepad-zone
          :bench="bench"
          :material="material"
          :preview="preview"
        />
      </div>

      <footer :class="$style.footer">
        <i class="fas fa-info-circle" /> {{ bench.state.note }}
        <span v-if="gamepad" :class="$style.hints">
          <span><b>Analógico</b> andar pelos itens</span>
          <span><b>A</b> usar</span>
          <span><b>X</b> desfazer</span>
          <span><b>R3</b> valor do item</span>
          <span v-if="hasGrades"><b>Y</b> trocar o nível</span>
          <span><b>LB</b> <b>RB</b> trocar de aba</span>
          <span><b>B</b> fechar</span>
        </span>
      </footer>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, toRef, watch } from "vue";
import type { ParsedItem } from "@/parser";
import { APP_NAME } from "@/web/app";
import UpdateButton from "@/web/ui/UpdateButton.vue";
import type { BenchSuggestion } from "./bench";
import BenchItemCard from "./BenchItemCard.vue";
import BenchOdds from "./BenchOdds.vue";
import BenchStash from "./BenchStash.vue";
import BenchSteps from "./BenchSteps.vue";
import BenchSuggestions from "./BenchSuggestions.vue";
import BenchWorth from "./BenchWorth.vue";
import type { Generation } from "./engine";
import { useGamepad } from "./gamepad";
import { useBench } from "./useBench";
import { useItemValue } from "./value";
import type { CraftWidget } from "./widget";
import ui from "./bench.module.css";

const props = defineProps<{
  item: ParsedItem | null;
  errorText?: string;
  config: CraftWidget;
  gamepad?: boolean;
}>();
const emit = defineEmits<{ (e: "close"): void }>();

const { bench, problem, isLoading, sims } = useBench(
  toRef(props, "item"),
  props.config,
);
const worth = useItemValue(toRef(props, "item"), sims);
const emptyNow = computed(() => {
  const item = bench.value?.state.item;
  if (!item || item.closed || item.rarity === "Normal") return null;
  const free = (gen: Generation) =>
    Math.max(
      0,
      item.max[gen] - item.mods.filter((mod) => mod.gen === gen).length,
    );
  const empty = { prefix: free("prefix"), suffix: free("suffix") };
  return empty.prefix + empty.suffix ? empty : null;
});
const shownProblem = computed(() =>
  props.item ? problem.value : (props.errorText ?? "Item não reconhecido"),
);
const isReady = computed(
  () => !shownProblem.value && bench.value !== null && props.item !== null,
);
const itemIcon = computed(() => {
  const icon = props.item?.info.icon;
  return icon === "%NOT_FOUND%" ? undefined : icon;
});

const selected = shallowRef<string>();
watch(
  () => props.item,
  () => {
    selected.value = undefined;
  },
);

const materials = computed(
  () => bench.value?.state.tabs.flatMap((tab) => tab.materials) ?? [],
);
const material = computed(() =>
  materials.value.find(({ ref }) => ref === selected.value),
);
const omens = computed(() =>
  materials.value.filter(({ isOn }) => isOn).map(({ ref }) => ref),
);
const preview = computed(() =>
  selected.value ? (bench.value?.preview(selected.value) ?? null) : null,
);
const canUse = computed(
  () =>
    material.value !== undefined &&
    !material.value.blocked &&
    !bench.value?.state.question,
);

function use(ref: string) {
  selected.value = ref;
  if (canUse.value) bench.value!.use(ref);
}

const panelEl = shallowRef<HTMLElement>();
/** only the tabs with too many materials put the grades in one slot */
const hasGrades = shallowRef(false);

const { focusFirst } = useGamepad(panelEl, () => props.gamepad === true, {
  use: () => selected.value && use(selected.value),
  undo: () => bench.value?.undo(),
  worth: () => worth.search(),
});
watch(
  () => [isReady.value && props.item, bench.value?.state.question],
  () => focusFirst(),
  { flush: "post" },
);

/** Only selects, so the player sees the chances before using it. */
function follow(suggestion: BenchSuggestion) {
  const changed = new Set([
    ...omens.value.filter((ref) => !suggestion.omens.includes(ref)),
    ...suggestion.omens.filter((ref) => !omens.value.includes(ref)),
  ]);
  for (const ref of changed) bench.value!.toggleOmen(ref);
  selected.value = suggestion.ref;
}
</script>

<style lang="postcss" module>
.panel {
  @apply flex h-full w-full flex-col overflow-hidden text-gray-200;
  font-family: Exo2, sans-serif;
  font-size: 1.0625rem;
  line-height: 1.4375rem;
  border: 1px solid rgba(168, 85, 247, 0.55);
  border-radius: 1.25rem;
  background:
    radial-gradient(
      60rem 26rem at 12% -4rem,
      rgba(147, 51, 234, 0.42),
      transparent 70%
    ),
    rgba(9, 5, 15, 0.98);
  box-shadow:
    0 0 2.5rem rgba(126, 34, 206, 0.35),
    0 1rem 3rem rgba(0, 0, 0, 0.7);
}

/** Only a sentence to read, so it does not cover the game. */
.message {
  @apply mx-auto;
  position: relative;
  top: 30%;
  height: 16rem;
  width: 44rem;
}

.topbar {
  @apply flex shrink-0 items-center gap-3 px-4 py-3;
}

.brand {
  @apply text-lg;
  font-weight: 600;
  color: #d8b4fe;
}

.empty {
  @apply flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center text-xl;
  color: #b7a5d8;
}

.columns {
  @apply grid min-h-0 flex-1 gap-3 px-4;
  grid-template-columns: 26rem minmax(0, 1fr) 30rem;
  grid-template-rows: minmax(0, 1fr);
}

.steps {
  max-height: 45%;
}

.footer {
  @apply shrink-0 px-5 py-2;
  color: #b7a5d8;
}

.byGamepad :focus {
  /* the app takes it out of everything */
  outline: 3px solid #f0abfc !important;
  outline-offset: -3px;
}

.hints {
  @apply float-right flex gap-5;

  b {
    color: #fff;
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
