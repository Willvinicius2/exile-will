<template>
  <div :class="$style.panel">
    <div :class="$style.topbar">
      <img src="/images/exile-play.png" class="h-6 w-6" />
      <span :class="$style.brand">{{ APP_NAME }} · Craft</span>
      <span class="flex-1" />
      <update-button />
      <span v-if="data" :class="$style.muted" class="text-sm">
        Preços do câmbio, atualizados a cada 30 minutos
      </span>
      <button :class="$style.ghost" title="Fechar (Esc)" @click="emit('close')">
        <i class="fas fa-times" />
      </button>
    </div>

    <div v-if="problem" :class="$style.empty">
      <i v-if="isLoading" class="fas fa-circle-notch fa-spin text-3xl" />
      {{ problem }}
    </div>

    <template v-else-if="craftItem && item">
      <div :class="$style.hero">
        <img
          v-if="item.info.icon && item.info.icon !== '%NOT_FOUND%'"
          :src="item.info.icon"
          :class="$style.itemIcon"
        />
        <div class="min-w-0 flex-1">
          <div :class="[$style.title, $style[`rarity${craftItem.rarity}`]]">
            {{ item.info.name }}
          </div>
          <div :class="$style.muted">
            Nível do item {{ item.itemLevel ?? "?" }}
            <template v-if="slots.max">
              · {{ slots.prefix }} de {{ slots.max }} prefixos ·
              {{ slots.suffix }} de {{ slots.max }} sufixos
            </template>
            <template v-else> · sem modificadores ainda</template>
          </div>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 gap-3 px-4 pb-3">
        <section :class="$style.options">
          <div :class="$style.heading">O que dá para usar agora</div>
          <div class="min-h-0 flex-1 overflow-y-auto">
            <button
              v-for="(advice, idx) in advices"
              :key="advice.currency.ref"
              :class="[
                $style.option,
                { [$style.optionOn]: advice.currency === currency },
              ]"
              @click="select(advice.currency)"
            >
              <img :src="iconOf(advice.currency.ref)" class="h-9 w-9" />
              <span class="min-w-0 flex-1 text-left">
                <span class="block font-bold leading-tight">{{
                  nameOf(advice.currency.ref)
                }}</span>
                <span class="flex items-center gap-1 text-sm">
                  <price-tag :value="advice.price" />
                </span>
                <span v-if="idx === 0" :class="$style.badge">maior chance</span>
                <span
                  v-if="advice === cheapest"
                  :class="[$style.badge, $style.badgeGreen]"
                  >melhor custo</span
                >
              </span>
              <span :class="$style.big">{{ percent(advice.wanted) }}</span>
            </button>
            <div v-if="!advices.length" :class="$style.full">
              Não cabe mais nenhum modificador neste item.
            </div>

            <template v-if="essences.length">
              <div :class="$style.heading" class="mt-3">
                Garantidos: essências e ligas
              </div>
              <div :class="$style.muted" class="px-1 pb-1 text-sm">
                {{
                  essences[0].removes
                    ? "Removem um modificador aleatório e colocam este:"
                    : "Deixam o item raro e colocam este:"
                }}
              </div>
              <div
                v-for="essence in shownEssences"
                :key="essence.ref"
                :class="$style.other"
              >
                <img :src="iconOf(essence.ref)" class="h-8 w-8" />
                <span class="min-w-0 flex-1">
                  <span class="flex items-start gap-2 font-bold">
                    <span class="flex-1 leading-tight">{{
                      nameOf(essence.ref)
                    }}</span>
                    <price-tag :value="essence.price" />
                  </span>
                  <span
                    v-for="text in essenceTexts(essence)"
                    :key="text"
                    class="block whitespace-pre-line text-sm"
                    ><i
                      v-if="essence.isWanted"
                      class="fas fa-star text-xs text-yellow-400"
                    />
                    {{ text }}</span
                  >
                </span>
              </div>
              <button
                v-if="essences.length > FEW_ESSENCES"
                class="px-1 pt-1 text-sm underline"
                @click="showAllEssences = !showAllEssences"
              >
                {{
                  showAllEssences
                    ? "Mostrar menos"
                    : `Ver todas as ${essences.length}`
                }}
              </button>
            </template>

            <template v-if="others.length">
              <div :class="$style.heading" class="mt-3">Também funcionam</div>
              <div
                v-for="other in others"
                :key="other.ref"
                :class="$style.other"
              >
                <img :src="iconOf(other.ref)" class="h-8 w-8" />
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-2 font-bold">
                    <span class="flex-1 truncate">{{ nameOf(other.ref) }}</span>
                    <price-tag :value="priceOf(other.ref)" />
                  </span>
                  <span :class="$style.muted" class="block text-sm">{{
                    other.does
                  }}</span>
                </span>
              </div>
            </template>
          </div>
        </section>

        <section v-if="chosen" :class="$style.results">
          <div :class="$style.summary">
            <div class="flex items-end gap-6">
              <div>
                <div :class="$style.huge">{{ percent(chosen.wanted) }}</div>
                <div :class="$style.muted">de vir um que você quer</div>
              </div>
              <div v-if="chosen.perHit !== undefined">
                <div class="flex items-center gap-1 text-xl font-bold">
                  <price-tag :value="chosen.perHit" />
                </div>
                <div :class="$style.muted">custo médio até acertar</div>
              </div>
            </div>
            <div class="mt-2 text-sm">{{ explanation }}</div>
            <div v-if="omens.length" class="mt-2 flex flex-wrap gap-2">
              <button
                v-for="{ omen, isOn, wanted } in omens"
                :key="omen.ref"
                :class="[$style.omen, { [$style.omenOn]: isOn }]"
                @click="toggleOmen(omen)"
              >
                <img :src="iconOf(omen.ref)" class="h-6 w-6" />
                <span>{{ nameOf(omen.ref) }}</span>
                <price-tag :value="priceOf(omen.ref)" />
                <b>{{ percent(wanted) }}</b>
              </button>
            </div>
          </div>

          <div class="flex items-center gap-2 px-1 pb-1 pt-3">
            <span :class="$style.heading" class="flex-1"
              >O que pode cair ({{ families.length }})</span
            >
            <label class="flex cursor-pointer items-center gap-2 text-sm">
              <input
                v-model="onlyGoodTiers"
                type="checkbox"
                :class="$style.switch"
              />
              contar só T1 a T{{ GOOD_TIERS }}
            </label>
          </div>
          <div :class="$style.muted" class="px-1 pb-2 text-sm">
            <template v-if="isCustom"
              >Contando os que você marcou com a estrela.
              <button class="underline" @click="resetWanted">
                Voltar ao padrão
              </button></template
            >
            <template v-else
              >A estrela marca o que você quer. Comecei pelos mais
              procurados.</template
            >
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto">
            <div
              v-for="family in families"
              :key="family.key"
              :class="$style.family"
            >
              <div class="flex items-start gap-2">
                <button
                  :class="[
                    $style.star,
                    { [$style.starOn]: isStarred(family.best) },
                  ]"
                  :title="
                    isStarred(family.best) ? 'Não quero mais' : 'Quero este'
                  "
                  @click="toggleWanted(family)"
                >
                  <i class="fas fa-star" />
                </button>
                <button
                  class="flex min-w-0 flex-1 items-start gap-2 text-left"
                  @click="toggleOpen(family.key)"
                >
                  <span class="min-w-0 flex-1 whitespace-pre-line">{{
                    textOf(family.best)
                  }}</span>
                  <span
                    :class="[
                      $style.side,
                      { [$style.sideSuffix]: family.gen === 'suffix' },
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
                <div
                  :style="{
                    width: `${(family.chance / families[0].chance) * 100}%`,
                  }"
                />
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
          </div>
        </section>
      </div>

      <footer :class="$style.footer">
        <i class="fas fa-info-circle" />
        {{ sourceNote }}
        <template v-if="craftItem.unknown">
          Não reconheci {{ craftItem.unknown }}
          {{ craftItem.unknown > 1 ? "modificadores" : "modificador" }} do item:
          a conta considera só o espaço que ocupa.
        </template>
      </footer>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { ITEM_BY_REF } from "@/assets/data";
import type { ParsedItem } from "@/parser";
import { usePoeninja } from "@/web/background/Prices";
import {
  addOmen,
  adviceFor,
  AdviceInput,
  EssenceAdvice,
  essencesFor,
  evaluate,
  Family,
  GOOD_TIERS,
  isUsuallyWanted,
  tierNumbers,
  toFamilies,
  usefulOmens,
  withOmens,
} from "./advice";
import { CraftCurrency, Omen, OTHERS } from "./currencies";
import { CraftData, essencesOf, loadCraftData, weightsFor } from "./data";
import { CraftMod, familyKey, slotsPerSide } from "./engine";
import { toCraftItem, whyNot } from "./item";
import PriceTag from "./PriceTag.vue";
import UpdateButton from "@/web/ui/UpdateButton.vue";
import { APP_NAME } from "@/web/app";
import type { CraftWidget } from "./widget";

const props = defineProps<{
  item: ParsedItem | null;
  errorText?: string;
  config: CraftWidget;
}>();
const emit = defineEmits<{ (e: "close"): void }>();

const { findPriceByQuery, xchgRate } = usePoeninja();

const data = shallowRef<CraftData | null>(null);
const isLoading = shallowRef(false);
const loadFailed = shallowRef(false);

async function load() {
  if (data.value || isLoading.value) return;
  isLoading.value = true;
  loadFailed.value = false;
  try {
    data.value = await loadCraftData();
  } catch (e) {
    console.warn(e);
    loadFailed.value = true;
  } finally {
    isLoading.value = false;
  }
}

const craftItem = computed(() =>
  props.item && data.value ? toCraftItem(props.item, data.value) : null,
);

const problem = computed(() => {
  if (!props.item) return props.errorText ?? "Item não reconhecido";
  const reason = whyNot(props.item);
  if (reason) return reason;
  if (isLoading.value) return "Abrindo os modificadores…";
  if (loadFailed.value) return "Não consegui abrir os modificadores";
  if (!craftItem.value) return "Ainda não conheço esta base";
  return null;
});

const slots = computed(() => {
  const item = craftItem.value!;
  const count = (gen: string) =>
    item.mods.filter((mod) => mod.gen === gen).length;
  return {
    prefix: count("prefix"),
    suffix: count("suffix"),
    max: slotsPerSide(item, item.rarity),
  };
});

/** Everything the base can ever have, to number the tiers. */
const tiers = computed(() => {
  const { pool } = craftItem.value!;
  const tags = new Set(pool.tags);
  return tierNumbers(
    data.value!.mods.filter(
      (mod) =>
        mod.domain === pool.domain &&
        (mod.spawn.find(([tag]) => tags.has(tag))?.[1] ?? 0) > 0,
    ),
  );
});

const onlyGoodTiers = ref(true);
const itemKind = computed(() => props.item?.category ?? "");
const marked = computed(() => props.config.wanted[itemKind.value]);
const isCustom = computed(() => marked.value !== undefined);

function isStarred(mod: CraftMod) {
  return marked.value
    ? marked.value.includes(familyKey(mod))
    : isUsuallyWanted(mod);
}

function isWanted(mod: CraftMod) {
  if (!isStarred(mod)) return false;
  return !onlyGoodTiers.value || (tiers.value.get(mod) ?? 1) <= GOOD_TIERS;
}

function toggleWanted(family: Family) {
  const now = marked.value ?? [
    ...new Set([...tiers.value.keys()].filter(isUsuallyWanted).map(familyKey)),
  ];
  props.config.wanted[itemKind.value] = now.includes(family.key)
    ? now.filter((key) => key !== family.key)
    : [...now, family.key];
}
function resetWanted() {
  Reflect.deleteProperty(props.config.wanted, itemKind.value);
}

/** In divines. */
function priceOf(ref: string) {
  // the exchange is read again when the rate changes
  if (!xchgRate.value) return undefined;
  if (ref === "Divine Orb") return 1;
  return findPriceByQuery({ ns: "ITEM", name: ref, variant: undefined })
    ?.primaryValue;
}

const estimated = computed(() =>
  weightsFor(data.value!, craftItem.value!.pool),
);
const input = computed<AdviceInput>(() => ({
  all: data.value!.mods,
  item: craftItem.value!,
  weightOf: estimated.value ?? (() => 1),
  isWanted,
  priceOf,
}));

const advices = computed(() => (craftItem.value ? adviceFor(input.value) : []));
const cheapest = computed(
  () =>
    advices.value
      .filter((advice) => advice.perHit !== undefined)
      .sort((a, b) => a.perHit! - b.perHit!)[0],
);
const FEW_ESSENCES = 4;
const showAllEssences = shallowRef(false);
const essences = computed(() =>
  essencesFor(essencesOf(data.value!, craftItem.value!.pool), input.value),
);
const shownEssences = computed(() =>
  showAllEssences.value
    ? essences.value
    : essences.value.slice(0, FEW_ESSENCES),
);
function essenceTexts({ mods }: EssenceAdvice) {
  return new Set(mods.map(textOf));
}

const others = computed(() =>
  OTHERS.filter(({ ref, from }) => {
    const { rarity, mods } = craftItem.value!;
    if (ref === "Fracturing Orb" && mods.length < 4) return false;
    return from.includes(rarity);
  }),
);

const picked = shallowRef<CraftCurrency | null>(null);
const currency = computed(
  () =>
    advices.value.find((advice) => advice.currency === picked.value)
      ?.currency ?? advices.value[0]?.currency,
);
const chosenOmens = shallowRef<Omen[]>([]);
const chosen = computed(() =>
  currency.value
    ? evaluate(currency.value, chosenOmens.value, input.value)
    : null,
);
const omens = computed(() =>
  currency.value
    ? usefulOmens(currency.value, chosenOmens.value, input.value)
    : [],
);
const families = computed(() =>
  toFamilies(chosen.value?.result.outcomes ?? [], tiers.value),
);
const opened = shallowRef<string | null>(null);

function select(value: CraftCurrency) {
  picked.value = value;
  chosenOmens.value = [];
  opened.value = null;
}
function toggleOmen(omen: Omen) {
  chosenOmens.value = chosenOmens.value.includes(omen)
    ? chosenOmens.value.filter((other) => other !== omen)
    : addOmen(chosenOmens.value, omen);
}
function toggleOpen(key: string) {
  opened.value = opened.value === key ? null : key;
}

watch(
  () => props.item,
  (item) => {
    picked.value = null;
    chosenOmens.value = [];
    opened.value = null;
    showAllEssences.value = false;
    if (item) load();
  },
  { immediate: true },
);

const explanation = computed(() => {
  const step = withOmens(currency.value!.step, chosenOmens.value);
  const side = { prefix: "prefixo", suffix: "sufixo" };
  const parts: string[] = [];
  if (step.clears && craftItem.value!.mods.length) {
    parts.push("Apaga os modificadores atuais.");
  }
  if (step.removes === "lowest") {
    parts.push("Remove o modificador de nível mais baixo.");
  } else if (step.removes === "any") {
    parts.push("Cuidado: remove um modificador aleatório do item.");
  } else if (step.removes) {
    parts.push(`Cuidado: remove um ${side[step.removes]} aleatório.`);
  }
  const what = step.only ? side[step.only] : "modificador";
  parts.push(
    step.adds > 1
      ? `Coloca ${step.adds} ${what}${what === "modificador" ? "es" : "s"}.`
      : `Coloca 1 ${what}.`,
  );
  if (step.minLevel) {
    parts.push(`Só vêm modificadores de nível ${step.minLevel} para cima.`);
  }
  return parts.join(" ");
});

const sourceNote = computed(() =>
  estimated.value
    ? "Chance estimada, com os pesos do poe2db.tw. O jogo não divulga as chances reais."
    : "Chance simples: não há estimativa para este item, então todo modificador tem o mesmo peso.",
);

const isPortuguese = computed(() => AppConfig().language === "pt");
function textOf(mod: Pick<CraftMod, "en" | "pt">) {
  return isPortuguese.value ? mod.pt : mod.en;
}
function itemOf(ref: string) {
  return ITEM_BY_REF("ITEM", ref)?.[0];
}
function nameOf(ref: string) {
  return itemOf(ref)?.name ?? ref;
}
function iconOf(ref: string) {
  return itemOf(ref)?.icon;
}

function percent(value: number) {
  const number = value * 100;
  if (number === 0) return "0%";
  if (number < 0.1) return "<0,1%";
  return `${number.toFixed(number < 10 ? 1 : 0).replace(".", ",")}%`;
}
</script>

<style lang="postcss" module>
.panel {
  @apply flex h-full w-full flex-col overflow-hidden text-gray-200;
  font-family: Exo2, sans-serif;
  font-size: 1rem;
  line-height: 1.375rem;
  border: 1px solid rgba(168, 85, 247, 0.55);
  border-radius: 1.25rem;
  background:
    radial-gradient(
      45rem 22rem at 12% -4rem,
      rgba(147, 51, 234, 0.42),
      transparent 70%
    ),
    rgba(9, 5, 15, 0.98);
  box-shadow:
    0 0 2.5rem rgba(126, 34, 206, 0.35),
    0 1rem 3rem rgba(0, 0, 0, 0.7);
}

.topbar {
  @apply flex items-center gap-2 px-4 pt-3;
}

.brand {
  font-weight: 600;
  color: #d8b4fe;
}

.ghost {
  @apply rounded-full px-3 py-1 text-sm;
  color: #d8c7f5;
  background: rgba(168, 85, 247, 0.14);

  &:hover {
    background: rgba(168, 85, 247, 0.32);
    color: #fff;
  }
}

.muted {
  color: #b7a5d8;
}

.empty {
  @apply flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center text-lg;
  color: #b7a5d8;
}

.hero {
  @apply flex items-center gap-4 px-5 pb-3 pt-1;
}

.itemIcon {
  @apply h-14 w-14 object-contain;
}

.title {
  @apply truncate text-xl;
  font-weight: 600;
}

.rarityMagic {
  color: #9d9dff;
}
.rarityRare {
  color: #ffee80;
}

.heading {
  @apply pb-1;
  font-weight: 600;
  color: #e9d5ff;
}

.options {
  @apply flex shrink-0 flex-col;
  width: 21rem;
}

.option {
  @apply mb-2 flex w-full items-center gap-3 rounded-xl px-3 py-2;
  background: rgba(168, 85, 247, 0.09);

  &:hover {
    background: rgba(168, 85, 247, 0.18);
  }
}

.optionOn,
.optionOn:hover {
  background: linear-gradient(135deg, #7e22ce, #4c1d95);
}

.other {
  @apply mb-1 flex items-start gap-3 rounded-xl px-3 py-2;
}

.full {
  @apply rounded-xl p-3;
  background: rgba(168, 85, 247, 0.09);
}

.badge {
  @apply mr-1 mt-1 inline-block rounded-full px-2 text-xs;
  background: #e9d5ff;
  color: #3b0764;
  font-weight: 600;
}

.badgeGreen {
  background: #4ade80;
  color: #052e16;
}

.big {
  @apply text-xl text-white;
  font-weight: 600;
}

.huge {
  @apply text-4xl text-white;
  font-weight: 700;
}

.results {
  @apply flex min-w-0 flex-1 flex-col;
}

.summary {
  @apply rounded-xl p-3;
  background: rgba(168, 85, 247, 0.12);
}

.omen {
  @apply flex items-center gap-2 rounded-full px-3 py-1 text-sm;
  background: rgba(168, 85, 247, 0.16);

  &:hover {
    background: rgba(168, 85, 247, 0.32);
  }
}

.omenOn,
.omenOn:hover {
  background: #7e22ce;
  box-shadow: 0 0 0 2px #d8b4fe;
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
  color: #4b3570;

  &:hover {
    color: #c084fc;
  }
}

.starOn,
.starOn:hover {
  color: #facc15;
}

.side {
  @apply shrink-0 rounded-full px-2 text-xs;
  line-height: 1.25rem;
  background: rgba(96, 165, 250, 0.2);
  color: #bfdbfe;
}

.sideSuffix {
  background: rgba(244, 114, 182, 0.2);
  color: #fbcfe8;
}

.chance {
  @apply w-14 shrink-0 text-right text-white;
  font-weight: 600;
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
  @apply ml-8 mt-2 grid gap-x-3 gap-y-1 text-sm;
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

.footer {
  @apply px-5 pb-3 text-sm;
  color: #b7a5d8;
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
