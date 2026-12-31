<template>
  <div class="flex min-h-0 flex-col">
    <div :class="$style.tabs" role="tablist" data-gamepad-tabs>
      <button
        v-for="each in state.tabs"
        :key="each.id"
        role="tab"
        :aria-selected="each === tab"
        :class="[$style.tab, { [$style.tabOn]: each === tab }]"
        @click="tabId = each.id"
      >
        {{ each.label }}
        <span v-if="armedIn(each)" :class="$style.tabCount">{{
          armedIn(each)
        }}</span>
      </button>
    </div>

    <div :class="$style.stage" @mouseleave="hovered = null">
      <div
        v-for="cell in layout.empty"
        :key="`${cell.column}-${cell.row}`"
        :class="[$style.slot, $style.slotEmpty]"
        :style="placeOf(cell)"
      />

      <div
        v-for="slot in layout.slots"
        :key="slot.materials[0].ref"
        :class="$style.holder"
        :style="placeOf(slot)"
        data-gamepad-holder
        @mouseenter="hovered = slot"
        @mouseleave="hovered = null"
        @focusin="focusIn(slot)"
        @focusout="hovered = null"
      >
        <button
          :data-gamepad-slot="shownOf(slot).kind"
          :data-selected="shownOf(slot).ref === selected || undefined"
          :class="[
            $style.slot,
            {
              [$style.slotBlocked]: isLocked(shownOf(slot)),
              [$style.slotOn]: shownOf(slot).ref === selected,
              [$style.slotArmed]: shownOf(slot).isOn,
            },
          ]"
          :aria-label="nameOf(shownOf(slot).ref)"
          :aria-pressed="shownOf(slot).isOn ?? shownOf(slot).ref === selected"
          @click="click(shownOf(slot))"
          @dblclick="doubleClick(shownOf(slot))"
          @focus="gamepad && show(shownOf(slot))"
        >
          <img
            :src="iconOf(shownOf(slot).ref)"
            :class="$style.icon"
            draggable="false"
          />
          <span v-if="slot.materials.length === 1" :class="$style.price"
            ><price-tag short :value="shownOf(slot).price"
          /></span>
          <span
            v-if="slot.materials.length === 1 && gradeOf(shownOf(slot).ref)"
            :class="$style.grade"
            >{{ gradeOf(shownOf(slot).ref) }}</span
          >
          <i
            v-if="shownOf(slot).isOn"
            class="fas fa-check"
            :class="$style.check"
          />
        </button>
        <div v-if="slot.materials.length > 1" :class="$style.grades">
          <button
            v-for="material in slot.materials"
            :key="material.ref"
            :aria-label="nameOf(material.ref)"
            :aria-pressed="material === shownOf(slot)"
            data-gamepad-grade
            :class="[
              $style.gradePick,
              {
                [$style.gradePickOn]: material === shownOf(slot),
                [$style.gradePickBlocked]: isLocked(material),
              },
            ]"
            @click="pickGrade(slot, material)"
          >
            {{ gradeOf(material.ref) ?? plainGrade(slot) }}
          </button>
        </div>
      </div>

      <div :class="$style.middle"><slot /></div>

      <div v-if="hovered" :class="$style.tip" :style="tipPlace(hovered)">
        <div class="flex items-start gap-3">
          <b class="flex-1 text-lg leading-tight text-white">{{
            nameOf(shownOf(hovered).ref)
          }}</b>
          <price-tag :value="shownOf(hovered).price" />
        </div>
        <div class="mt-1">{{ shownOf(hovered).does }}</div>
        <div v-if="shownOf(hovered).blocked" :class="$style.why">
          <i class="fas fa-lock text-sm" /> {{ shownOf(hovered).blocked }}
        </div>
        <div v-else-if="shownOf(hovered).kind === 'omen'" :class="$style.how">
          {{
            shownOf(hovered).isOn
              ? `Ligado. ${gamepad ? "A desliga" : "Clique para desligar"}.`
              : `${gamepad ? "A liga" : "Clique para ligar"}. Gasta junto com o próximo item que combinar.`
          }}
        </div>
        <div v-else-if="gamepad" :class="$style.how">
          <b>A</b> usa no item.
          <template v-if="hovered.materials.length > 1"
            ><b>Y</b> troca o nível.</template
          >
        </div>
        <div v-else :class="$style.how">
          Clique para ver as chances. Dois cliques usam.
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from "vue";
import type { BenchMaterial, BenchState, BenchTab } from "./bench";
import { arrange, Cell, COLUMNS, ROWS, Slot } from "./layout";
import { gradeOf, iconOf, nameOf } from "./show";
import PriceTag from "./PriceTag.vue";

const props = defineProps<{
  state: BenchState;
  selected?: string;
  /** the controller shows the chances of a material by stopping on it */
  gamepad?: boolean;
}>();
const emit = defineEmits<{
  (e: "select" | "use" | "toggle-omen", ref: string): void;
  (e: "grades", isShared: boolean): void;
}>();

const tabId = shallowRef<string>();
const tab = computed<BenchTab | undefined>(
  () =>
    props.state.tabs.find(({ id }) => id === tabId.value) ??
    props.state.tabs[0],
);
const layout = computed(() => arrange(tab.value?.materials ?? []));

watch(
  layout,
  ({ slots }) => {
    emit(
      "grades",
      slots.some(({ materials }) => materials.length > 1),
    );
  },
  { immediate: true },
);

function armedIn({ materials }: BenchTab) {
  return materials.filter(({ isOn }) => isOn).length;
}

// a suggestion can be in another tab
watch(
  () => props.selected,
  (ref) => {
    if (tab.value?.materials.some((material) => material.ref === ref)) return;
    const owner = props.state.tabs.find(({ materials }) =>
      materials.some((material) => material.ref === ref),
    );
    if (owner) tabId.value = owner.id;
  },
);

/** Which grade is on top, for the slots that have more than one. */
const picked = reactive(new Map<string, string>());
const slotKey = (slot: Slot) =>
  slot.materials[0].group ?? slot.materials[0].ref;

function shownOf({ materials, ...slot }: Slot): BenchMaterial {
  const find = (ref?: string) =>
    materials.find((material) => material.ref === ref);
  return (
    find(props.selected) ??
    find(picked.get(slotKey({ materials, ...slot }))) ??
    [...materials].reverse().find((material) => !material.blocked) ??
    materials[0]
  );
}
function pickGrade(slot: Slot, material: BenchMaterial) {
  picked.set(slotKey(slot), material.ref);
  click(material);
}
/** Without a word in the name it is the one between the others. */
function plainGrade({ materials }: Slot) {
  return materials.some(({ ref }) => ref.startsWith("Lesser ")) ? "II" : "I";
}

function isLocked(material: BenchMaterial) {
  return Boolean(material.blocked ?? props.state.question);
}
/** An omen has nothing to show, it is turned on with a click. */
function show(material: BenchMaterial) {
  if (material.kind === "use" && material.ref !== props.selected) {
    emit("select", material.ref);
  }
}
function click(material: BenchMaterial) {
  if (material.kind === "use") emit("select", material.ref);
  else if (!isLocked(material) || material.isOn) {
    emit("toggle-omen", material.ref);
  }
}
function doubleClick(material: BenchMaterial) {
  if (material.kind === "use" && !isLocked(material)) emit("use", material.ref);
}

const hovered = shallowRef<Slot | null>(null);
/**
 * With the controller the panel on the right already describes the material,
 * and the tip would stay over the item. An omen has no panel, so it keeps it.
 */
function focusIn(slot: Slot) {
  const isShownAside = props.gamepad && shownOf(slot).kind === "use";
  hovered.value = isShownAside ? null : slot;
}
watch(layout, ({ slots }) => {
  // the materials are new after each use, the mouse is still on the slot
  const before = hovered.value;
  if (!before) return;
  hovered.value =
    slots.find(
      ({ column, row }) => column === before.column && row === before.row,
    ) ?? null;
});

function placeOf({ column, row }: Cell) {
  return { gridColumn: column, gridRow: row };
}
/** Over the item, away from the slot. */
function tipPlace({ column, row }: Cell) {
  const middle = ((column - 0.5) / COLUMNS) * 100;
  const isTop = row <= ROWS / 2;
  return {
    left: `clamp(0rem, calc(${middle}% - 10rem), calc(100% - 20rem))`,
    ...(isTop
      ? { top: `calc(${(row / ROWS) * 100}% + 0.25rem)` }
      : { bottom: `calc(${((ROWS - row + 1) / ROWS) * 100}% + 0.25rem)` }),
  };
}
</script>

<style lang="postcss" module>
.tabs {
  @apply flex gap-1 px-1;
}

.tab {
  @apply flex flex-auto items-center justify-center gap-1 whitespace-nowrap px-2 py-2;
  border-radius: 0.75rem 0.75rem 0 0;
  color: #b7a5d8;
  background: rgba(168, 85, 247, 0.08);

  &:hover {
    color: #fff;
    background: rgba(168, 85, 247, 0.22);
  }
}

.tabOn,
.tabOn:hover {
  color: #fff;
  font-weight: 600;
  background: linear-gradient(180deg, #7e22ce, #4c1d95);
}

.tabCount {
  @apply rounded-full px-2 text-sm;
  font-weight: 700;
  color: #052e16;
  background: #4ade80;
}

.stage {
  @apply relative grid min-h-0 flex-1 gap-2 rounded-xl p-3;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  grid-template-rows: repeat(8, minmax(0, 1fr));
  border: 1px solid rgba(168, 85, 247, 0.4);
  background:
    radial-gradient(closest-side, rgba(126, 34, 206, 0.35), transparent),
    #0c0615;
}

.middle {
  @apply min-h-0 min-w-0;
  grid-column: 3 / span 4;
  grid-row: 2 / span 6;
}

.holder {
  @apply relative min-h-0 min-w-0;
}

.slot {
  @apply relative flex h-full w-full flex-col items-center justify-center rounded-lg;
  border: 1px solid rgba(192, 132, 252, 0.45);
  background: linear-gradient(160deg, #22103a, #12081f);
  box-shadow: inset 0 0 0.75rem rgba(0, 0, 0, 0.6);

  &:hover {
    border-color: #d8b4fe;
    background: linear-gradient(160deg, #3b1a66, #1c0d31);
  }
}

.slotEmpty,
.slotEmpty:hover {
  border-color: rgba(168, 85, 247, 0.14);
  background: rgba(0, 0, 0, 0.25);
}

.slotBlocked {
  border-color: rgba(168, 85, 247, 0.2);
  background: rgba(0, 0, 0, 0.3);

  > img {
    filter: grayscale(1) brightness(0.55);
  }

  > .price {
    opacity: 0.45;
  }
}

.slotOn,
.slotOn:hover {
  border-color: #f3e8ff;
  background: linear-gradient(160deg, #9333ea, #4c1d95);
  box-shadow: 0 0 1rem rgba(168, 85, 247, 0.75);
}

.slotArmed,
.slotArmed:hover {
  border-color: #4ade80;
  background: linear-gradient(160deg, #14532d, #0c2417);
  box-shadow: 0 0 1rem rgba(74, 222, 128, 0.4);
}

.icon {
  @apply min-h-0 object-contain;
  height: 3.25rem;
  width: 3.25rem;
}

.price {
  @apply text-sm;
  line-height: 1.125rem;
}

.grade {
  @apply absolute text-sm;
  left: 0.375rem;
  top: 0.125rem;
  font-weight: 700;
  color: #f0abfc;
}

.check {
  @apply absolute text-sm;
  right: 0.375rem;
  top: 0.375rem;
  color: #4ade80;
}

.grades {
  @apply absolute flex;
  left: 0.125rem;
  right: 0.125rem;
  bottom: 0.125rem;
}

.holder:has(.grades) .icon {
  margin-bottom: 1.375rem;
}

.gradePick {
  @apply flex-1 rounded text-sm;
  line-height: 1.375rem;
  font-weight: 700;
  color: #c9b8e8;

  &:hover {
    color: #fff;
    background: rgba(168, 85, 247, 0.5);
  }
}

.gradePickOn {
  color: #fff;
  background: rgba(168, 85, 247, 0.6);
}

.gradePickBlocked {
  opacity: 0.4;
}

.tip {
  @apply pointer-events-none absolute rounded-xl p-3;
  z-index: 10;
  width: 20rem;
  border: 1px solid #a855f7;
  background: #150a24;
  box-shadow: 0 0.5rem 2rem rgba(0, 0, 0, 0.8);
}

.why {
  @apply mt-2;
  color: #fca5a5;
}

.how {
  @apply mt-2;
  color: #b7a5d8;
}
</style>
