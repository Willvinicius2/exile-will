<template>
  <div :class="[$style.card, $style[`edge${item.rarity}`]]">
    <button
      :class="$style.head"
      :disabled="!canUse"
      :title="canUse ? 'Usar no item' : undefined"
      @click="emit('use')"
    >
      <img v-if="icon" :src="icon" :class="$style.icon" draggable="false" />
      <span class="min-w-0" :class="icon ? 'text-left' : 'text-center'">
        <span
          class="block"
          :class="[$style.name, $style[`name${item.rarity}`]]"
          >{{ name }}</span
        >
        <span class="block" :class="ui.muted">
          {{ RARITY[item.rarity] }} · nível {{ item.itemLevel }}
          <template v-for="note in item.notes" :key="note">
            · {{ note }}</template
          >
        </span>
      </span>
    </button>

    <slot />

    <div v-if="item.closed" :class="$style.closed">
      <i class="fas fa-lock" /> {{ item.closed }}
    </div>

    <template v-if="question?.kind === 'reveal'">
      <div :class="$style.ask">{{ question.title }}</div>
      <div class="min-h-0 flex-1 overflow-y-auto">
        <button
          v-for="option in question.options"
          :key="option.id"
          :class="[$style.mod, $style.modPick]"
          data-gamepad-answer
          @click="emit('answer', option.id)"
        >
          <span class="min-w-0 flex-1 whitespace-pre-line text-left">
            <i
              v-if="option.isWanted"
              class="fas fa-star text-sm text-yellow-400"
            />
            {{ option.text }}
          </span>
          <span
            :class="[ui.side, { [ui.sideSuffix]: option.gen === 'suffix' }]"
            >{{ option.gen === "prefix" ? "prefixo" : "sufixo" }}</span
          >
          <b v-if="option.tier">T{{ option.tier }}</b>
        </button>
      </div>
      <button
        v-if="question.canReroll"
        :class="ui.ghost"
        class="mt-2"
        data-gamepad-answer
        @click="emit('answer', 'reroll')"
      >
        <i class="fas fa-dice" /> Sortear outras 3 opções
      </button>
    </template>

    <template v-else>
      <div v-if="question" :class="$style.ask">{{ question.title }}</div>
      <div ref="list" class="min-h-0 flex-1 overflow-y-auto">
        <div
          v-for="text in item.implicits"
          :key="text"
          :class="$style.implicit"
        >
          {{ text }}
        </div>
        <component
          :is="canPick(socket.id) ? 'button' : 'div'"
          v-for="socket in runes"
          :key="socket.id"
          :data-gamepad-answer="canPick(socket.id) || undefined"
          :data-new="socket.isNew || undefined"
          :class="[
            $style.socket,
            {
              [$style.modNew]: socket.isNew,
              [$style.modPick]: canPick(socket.id),
            },
          ]"
          :title="nameOf(socket.ref!)"
          @click="canPick(socket.id) && emit('answer', socket.id)"
        >
          <material-icon :name="socket.ref!" class="h-7 w-7 shrink-0" />
          <span class="min-w-0 flex-1 whitespace-pre-line text-left">{{
            socket.text
          }}</span>
          <i
            v-if="socket.isBound"
            class="fas fa-lock text-sm"
            title="Fica presa no item"
          />
        </component>
        <div v-if="freeSockets" :class="$style.socketFree">
          {{
            freeSockets === 1
              ? "1 engaste livre"
              : `${freeSockets} engastes livres`
          }}
        </div>
        <template v-for="side in sides" :key="side.gen">
          <div :class="$style.sideTitle">
            <span>{{ side.gen === "prefix" ? "Prefixos" : "Sufixos" }}</span>
            <span>{{ side.mods.length }} de {{ side.max }}</span>
          </div>
          <component
            :is="canPick(mod.id) ? 'button' : 'div'"
            v-for="mod in side.mods"
            :key="mod.id"
            :data-gamepad-answer="canPick(mod.id) || undefined"
            :data-new="mod.isNew || undefined"
            :class="[
              $style.mod,
              side.gen === 'prefix' ? $style.modPrefix : $style.modSuffix,
              {
                [$style.modNew]: mod.isNew,
                [$style.modPick]: canPick(mod.id),
                [$style.modRisk]: riskOf(mod.id),
              },
            ]"
            @click="canPick(mod.id) && emit('answer', mod.id)"
          >
            <span class="min-w-0 flex-1 whitespace-pre-line text-left">
              <i
                v-if="mod.isWanted"
                class="fas fa-star text-sm text-yellow-400"
                title="Você quer este"
              />
              {{ mod.text }}
              <span v-if="mod.kind" :class="$style.kind">{{
                KIND[mod.kind]
              }}</span>
            </span>
            <span
              v-if="riskOf(mod.id)"
              :class="$style.risk"
              title="Chance de este sair do item"
              ><i class="fas fa-arrow-down text-xs" />
              {{ percent(riskOf(mod.id)!) }}</span
            >
            <b v-if="mod.tier" :class="ui.muted">T{{ mod.tier }}</b>
          </component>
          <div
            v-for="n in side.max - side.mods.length"
            :key="n"
            :class="$style.free"
          >
            vazio
          </div>
        </template>
        <div
          v-if="!sides.length && !item.implicits.length"
          :class="$style.free"
        >
          sem modificadores ainda
        </div>
      </div>
    </template>

    <div v-if="omens.length" :class="$style.omens">
      <span>Junto:</span>
      <button
        v-for="omen in omens"
        :key="omen"
        :class="$style.omen"
        :title="`${nameOf(omen)}: clique para desligar`"
        @click="emit('toggle-omen', omen)"
      >
        <img :src="iconOf(omen)" class="h-7 w-7" /><i class="fas fa-times" />
      </button>
    </div>
    <button
      v-if="!item.closed && !question"
      :class="ui.primary"
      class="mt-2 shrink-0 leading-tight"
      :disabled="!canUse"
      @click="emit('use')"
    >
      {{ selected ? `Usar ${nameOf(selected)}` : "Escolha um item em volta" }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { BenchItem, BenchMod, BenchPreview, BenchQuestion } from "./bench";
import { iconOf, nameOf, percent } from "./show";
import MaterialIcon from "./MaterialIcon.vue";
import ui from "./bench.module.css";

const RARITY = { Normal: "Normal", Magic: "Mágico", Rare: "Raro" };
const KIND: Record<NonNullable<BenchMod["kind"]>, string> = {
  fractured: "fraturado",
  desecrated: "dessecrado",
  crafted: "criado",
  bloodmark: "marca de sangue",
};

const props = defineProps<{
  item: BenchItem;
  name: string;
  icon?: string;
  question?: BenchQuestion;
  preview: BenchPreview | null;
  /** material that the button uses */
  selected?: string;
  canUse: boolean;
  omens: string[];
}>();
const emit = defineEmits<{
  (e: "use"): void;
  (e: "answer" | "toggle-omen", value: string): void;
}>();

const sides = computed(() =>
  (["prefix", "suffix"] as const)
    .map((gen) => {
      const mods = props.item.mods.filter((mod) => mod.gen === gen);
      return { gen, mods, max: Math.max(props.item.max[gen], mods.length) };
    })
    .filter(({ max }) => max > 0),
);

/** A full item does not fit the card: the modifier that just came must show. */
const list = ref<HTMLElement | null>(null);
watch(
  () =>
    [...props.item.mods, ...props.item.sockets]
      .filter((each) => each.isNew)
      .map((each) => each.id)
      .join(),
  async (ids) => {
    if (!ids) return;
    await nextTick();
    const arrived = list.value?.querySelector("[data-new]");
    arrived?.scrollIntoView?.({ block: "nearest" });
  },
);

const runes = computed(() => props.item.sockets.filter(({ ref }) => ref));
const freeSockets = computed(
  () => props.item.sockets.length - runes.value.length,
);

function canPick(id: string) {
  return props.question?.kind === "pick" && props.question.ids.includes(id);
}
function riskOf(id: string) {
  if (props.question || !props.canUse) return undefined;
  return props.preview?.loses.find((loss) => loss.id === id)?.chance;
}
</script>

<style lang="postcss" module>
.card {
  @apply flex h-full flex-col rounded-xl p-3;
  border: 2px solid #7d67a8;
  background: rgba(9, 5, 15, 0.94);
}

.edgeMagic {
  border-color: #7373e6;
  box-shadow: 0 0 1.5rem rgba(115, 115, 230, 0.4);
}

.edgeRare {
  border-color: #d6bf45;
  box-shadow: 0 0 1.5rem rgba(214, 191, 69, 0.3);
}

.head {
  @apply flex shrink-0 items-center justify-center gap-3 rounded-lg pb-2;

  &:hover:not(:disabled) {
    background: rgba(168, 85, 247, 0.2);
  }

  &:disabled {
    cursor: default;
  }
}

.icon {
  @apply shrink-0 object-contain;
  height: 4.5rem;
  width: 4.5rem;
}

.name {
  @apply text-xl;
  font-weight: 600;
  line-height: 1.5rem;
}

.nameMagic {
  color: #9d9dff;
}

.nameRare {
  color: #ffee80;
}

.implicit {
  @apply mb-1 pb-1 text-center;
  color: #a5b4fc;
  border-bottom: 1px solid rgba(168, 85, 247, 0.3);
}

.socket {
  @apply mb-1 flex w-full items-center gap-2 rounded-md px-2 leading-tight;
  color: #a5f3fc;
  background: rgba(34, 211, 238, 0.1);
}

.socketFree {
  @apply mb-1 rounded-md px-2 text-center;
  color: #7aa7b5;
  border: 1px dashed rgba(34, 211, 238, 0.35);
}

.sideTitle {
  @apply flex justify-between px-1 pt-1;
  color: #b7a5d8;
}

.mod {
  @apply mb-1 flex w-full items-start gap-2 rounded-md px-2 py-1;
  border-left: 3px solid transparent;
  background: rgba(168, 85, 247, 0.12);
}

.modPrefix {
  border-left-color: #60a5fa;
}

.modSuffix {
  border-left-color: #f472b6;
}

.modRisk {
  background: rgba(248, 113, 113, 0.13);
}

.modNew {
  background: rgba(74, 222, 128, 0.2);
  animation: arrive 0.6s ease-out;
}

.modPick {
  box-shadow: inset 0 0 0 1px #d8b4fe;

  &:hover {
    background: rgba(168, 85, 247, 0.5);
  }
}

.kind {
  @apply rounded px-1 text-sm;
  background: rgba(216, 180, 254, 0.2);
  color: #e9d5ff;
}

.risk {
  @apply shrink-0 whitespace-nowrap;
  font-weight: 600;
  color: #fca5a5;
}

.free {
  @apply mb-1 rounded-md px-2 text-center;
  padding-block: 0.125rem;
  color: #8f7ab8;
  border: 1px dashed rgba(168, 85, 247, 0.35);
}

.closed {
  @apply mb-2 rounded-lg p-2 text-center;
  color: #fecaca;
  background: rgba(185, 28, 28, 0.35);
}

.ask {
  @apply mb-2 rounded-lg p-2 text-center;
  font-weight: 600;
  color: #3b0764;
  background: #e9d5ff;
}

.omens {
  @apply flex shrink-0 flex-wrap items-center gap-2 pt-2;
}

.omen {
  @apply flex items-center gap-1 rounded-full px-2 text-sm;
  border: 1px solid #4ade80;
  background: rgba(20, 83, 45, 0.6);

  &:hover {
    background: rgba(20, 83, 45, 1);
  }
}

@keyframes arrive {
  from {
    transform: scale(1.06);
    background: rgba(74, 222, 128, 0.8);
  }
}

@media (prefers-reduced-motion: reduce) {
  .modNew {
    animation: none;
  }
}
</style>
