<template>
  <section class="flex min-h-0 flex-col">
    <div v-if="!material || !preview" :class="$style.nothing">
      <i class="fas fa-hand-pointer text-3xl" />
      Clique em um item em volta para ver aqui o que pode vir, o que não pode e
      a chance de cada um.
    </div>
    <template v-else>
      <div :class="ui.card" class="shrink-0">
        <div class="flex items-center gap-3">
          <material-icon
            :name="material.ref"
            class="h-12 w-12 object-contain"
          />
          <div class="min-w-0 flex-1">
            <div :class="$style.name">{{ nameOf(material.ref) }}</div>
            <price-tag :value="material.price" />
          </div>
        </div>
        <div class="mt-2">{{ preview.does }}</div>
        <div v-if="material.blocked" :class="$style.blocked">
          <i class="fas fa-lock" /> {{ material.blocked }}
        </div>
        <div v-if="preview.warning" :class="$style.warning">
          <i class="fas fa-exclamation-triangle" /> {{ preview.warning }}
        </div>
        <div
          v-if="preview.wanted !== undefined && preview.can.length"
          class="mt-3 flex gap-6"
        >
          <div>
            <div :class="$style.huge">{{ percent(preview.wanted) }}</div>
            <div :class="ui.muted">de vir um que você quer</div>
          </div>
          <div v-if="preview.perHit !== undefined">
            <div :class="$style.cost">
              <price-tag :value="preview.perHit" />
            </div>
            <div :class="ui.muted">custo médio até acertar</div>
          </div>
        </div>
      </div>

      <div v-if="preview.others.length" :class="ui.card" class="mt-2 shrink-0">
        <div :class="ui.heading">
          {{ preview.isCertain ? "O que faz" : "O que pode acontecer" }}
        </div>
        <div
          v-for="other in preview.others"
          :key="other.text"
          class="flex gap-3 pt-1"
        >
          <span class="flex-1">{{ other.text }}</span>
          <b v-if="other.chance !== undefined">{{ percent(other.chance) }}</b>
        </div>
      </div>

      <template v-if="preview.can.length || preview.cannot.length">
        <div :class="$style.switcher" role="tablist">
          <button
            role="tab"
            :aria-selected="view === 'can'"
            :class="{ [$style.viewOn]: view === 'can' }"
            @click="picked = 'can'"
          >
            Pode vir ({{ preview.can.length }})
          </button>
          <button
            role="tab"
            :aria-selected="view === 'cannot'"
            :class="{ [$style.viewOn]: view === 'cannot' }"
            @click="picked = 'cannot'"
          >
            Não pode ({{ preview.cannot.length }})
          </button>
        </div>

        <template v-if="view === 'can'">
          <div class="flex items-center gap-2 px-1 pb-2">
            <span class="flex-1" :class="ui.muted">
              <i class="fas fa-star text-yellow-400" /> é o que você quer
              <button
                v-if="bench.isCustom"
                class="underline"
                @click="bench.resetWanted()"
              >
                voltar ao padrão
              </button>
            </span>
            <label class="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                :checked="bench.onlyGoodTiers"
                :class="$style.switch"
                @change="
                  bench.setOnlyGoodTiers(
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              só T1 a T{{ GOOD_TIERS }}
            </label>
          </div>
          <div :class="ui.scroll" data-gamepad-scroll>
            <div
              v-for="family in preview.can"
              :key="family.key"
              :class="$style.family"
            >
              <div class="flex items-start gap-2">
                <button
                  :class="[
                    $style.star,
                    { [$style.starOn]: bench.isStarred(family.key) },
                  ]"
                  :title="
                    bench.isStarred(family.key)
                      ? 'Não quero mais'
                      : 'Quero este'
                  "
                  @click="bench.toggleWanted(family.key)"
                >
                  <i class="fas fa-star" />
                </button>
                <button
                  class="flex min-w-0 flex-1 items-start gap-2 text-left"
                  data-gamepad-skip
                  :aria-expanded="opened === family.key"
                  @click="opened = opened === family.key ? null : family.key"
                >
                  <span class="min-w-0 flex-1 whitespace-pre-line">{{
                    textOf(family.best)
                  }}</span>
                  <span
                    :class="[
                      ui.side,
                      { [ui.sideSuffix]: family.gen === 'suffix' },
                    ]"
                    >{{ family.gen === "prefix" ? "prefixo" : "sufixo" }}</span
                  >
                  <span :class="$style.chance">{{
                    percent(family.chance)
                  }}</span>
                  <i
                    class="fas mt-1 w-3 text-xs"
                    :class="
                      opened === family.key
                        ? 'fa-chevron-up'
                        : 'fa-chevron-down'
                    "
                  />
                </button>
              </div>
              <div :class="$style.bar">
                <div :style="{ width: `${(family.chance / most) * 100}%` }" />
              </div>
              <div v-if="opened === family.key" :class="$style.tiers">
                <template v-for="tier in family.tiers" :key="tier.mod.id">
                  <b>T{{ tier.tier }}</b>
                  <span class="whitespace-pre-line">{{
                    textOf(tier.mod)
                  }}</span>
                  <span>{{ percent(tier.chance) }}</span>
                </template>
              </div>
            </div>
            <div v-if="!preview.can.length" :class="ui.muted" class="p-2">
              Nada pode vir com este item agora.
            </div>
          </div>
        </template>

        <div v-else :class="ui.scroll" data-gamepad-scroll>
          <div
            v-for="mod in preview.cannot"
            :key="mod.key"
            :class="$style.family"
          >
            <div class="flex items-start gap-2">
              <span class="min-w-0 flex-1 whitespace-pre-line">{{
                mod.text
              }}</span>
              <span
                :class="[ui.side, { [ui.sideSuffix]: mod.gen === 'suffix' }]"
                >{{ mod.gen === "prefix" ? "prefixo" : "sufixo" }}</span
              >
            </div>
            <div :class="$style.reason">
              <i class="fas fa-ban text-sm" /> {{ mod.why }}
            </div>
          </div>
          <div v-if="!preview.cannot.length" :class="ui.muted" class="p-2">
            Todos os modificadores desta base podem vir.
          </div>
        </div>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { GOOD_TIERS } from "./advice";
import type { Bench, BenchMaterial, BenchPreview } from "./bench";
import { nameOf, percent, textOf } from "./show";
import MaterialIcon from "./MaterialIcon.vue";
import PriceTag from "./PriceTag.vue";
import ui from "./bench.module.css";

const props = defineProps<{
  bench: Bench;
  material?: BenchMaterial;
  preview: BenchPreview | null;
}>();

const picked = shallowRef<"can" | "cannot">();
/** Until the player picks one, why nothing can come is what matters. */
const view = computed(
  () =>
    picked.value ??
    (props.preview?.can.length || !props.preview?.cannot.length
      ? "can"
      : "cannot"),
);
const opened = shallowRef<string | null>(null);
const most = computed(() =>
  Math.max(...(props.preview?.can ?? []).map(({ chance }) => chance)),
);
</script>

<style lang="postcss" module>
.nothing {
  @apply flex flex-1 flex-col items-center justify-center gap-4 rounded-xl p-8 text-center text-lg;
  color: #b7a5d8;
  background: rgba(168, 85, 247, 0.06);
}

.name {
  @apply text-xl text-white;
  font-weight: 600;
  line-height: 1.5rem;
}

.blocked,
.warning {
  @apply mt-2 rounded-lg px-3 py-2;
  color: #fecaca;
  background: rgba(185, 28, 28, 0.3);
}

.warning {
  color: #fef08a;
  background: rgba(161, 98, 7, 0.35);
}

.huge {
  @apply text-4xl text-white;
  font-weight: 700;
}

.cost {
  @apply flex items-center text-xl text-white;
  height: 2.5rem;
  font-weight: 600;
}

.switcher {
  @apply my-2 flex shrink-0 rounded-full p-1;
  background: rgba(168, 85, 247, 0.12);

  > button {
    @apply flex-1 rounded-full py-1;
    color: #c9b8e8;

    &:hover {
      color: #fff;
    }
  }

  > .viewOn {
    color: #fff;
    font-weight: 600;
    background: #7e22ce;
  }
}

.family {
  @apply mb-1 rounded-lg px-2 py-2;
  background: rgba(168, 85, 247, 0.06);

  &:hover {
    background: rgba(168, 85, 247, 0.13);
  }
}

.star {
  @apply px-1;
  color: #6b4f9c;

  &:hover {
    color: #c084fc;
  }
}

.starOn,
.starOn:hover {
  color: #facc15;
}

.chance {
  @apply w-14 shrink-0 text-right text-white;
  font-weight: 600;
}

.reason {
  @apply mt-1;
  color: #fca5a5;
}

.bar {
  @apply ml-8 mt-1 overflow-hidden rounded-full;
  height: 0.25rem;
  background: rgba(168, 85, 247, 0.12);

  > div {
    @apply h-full rounded-full;
    background: linear-gradient(90deg, #9333ea, #c084fc);
  }
}

.tiers {
  @apply ml-8 mt-2 grid gap-x-3 gap-y-1;
  grid-template-columns: auto 1fr auto;
  color: #cbb9ec;
}

.switch {
  @apply relative shrink-0 cursor-pointer rounded-full;
  appearance: none;
  height: 1.125rem;
  width: 2rem;
  background: #3a2759;
  transition: background 0.15s;

  &::before {
    @apply absolute rounded-full;
    content: "";
    left: 0.125rem;
    top: 0.125rem;
    height: 0.875rem;
    width: 0.875rem;
    background: #a996cc;
    transition: transform 0.15s;
  }

  &:checked {
    background: #9333ea;
  }

  &:checked::before {
    background: #fff;
    transform: translateX(0.875rem);
  }
}
</style>
