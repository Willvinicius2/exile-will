<template>
  <div :class="$style.hud" :style="hudStyle">
    <div :class="$style.status">
      <span v-if="failed" :class="$style.bad">Monitor de moedas fechado</span>
      <span v-else-if="!hud">Buscando preços...</span>
      <template v-else>
        <span v-if="refreshing">Atualizando...</span>
        <span v-else-if="message">{{ message }}</span>
        <span v-else-if="stale" :class="$style.bad"
          >Preços velhos, atualize antes de comprar</span
        >
        <span v-else>{{ hoursText(hud) }}</span>
        <span v-if="hasNewer && !refreshing && !message" :class="$style.newer"
          >Tem preço novo<template v-if="config.hotkeyRefresh"
            >: {{ config.hotkeyRefresh }}</template
          ></span
        >
      </template>
      <slot name="actions" />
    </div>
    <template v-if="hud">
      <table v-if="rows.length" :class="$style.table">
        <thead>
          <tr>
            <th></th>
            <th>Compro</th>
            <th>Vendo</th>
            <th>Lucro</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key" :class="$style[row.kind]">
            <td>
              <button
                :class="$style.name"
                title="Copiar o nome"
                @click="copyName(row.item.nome)"
              >
                <img v-if="row.item.img" :src="row.item.img" alt="" />
                <span v-if="row.amount">{{ formatNumber(row.amount) }}</span>
                <span :class="$style.text">{{ row.item.nome }}</span>
              </button>
            </td>
            <td v-for="side in ['buy', 'sell'] as const" :key="side">
              <span v-if="row[side]" :class="$style.price">
                {{ formatNumber(row[side]!.value) }}
                <img :src="row[side]!.coin.img" :alt="row[side]!.coin.nome" />
              </span>
              <span v-else>-</span>
            </td>
            <td
              :class="[
                $style.profit,
                { [$style.bad]: row.profit != null && row.profit < 0 },
              ]"
            >
              {{ formatProfit(row)
              }}<template v-if="row.amount && row.profit != null">
                div</template
              >
            </td>
            <td v-if="isEditing && row.kind === 'watch'">
              <button title="Parar de acompanhar" @click="emit('unwatch', row)">
                <i class="fas fa-times" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else :class="$style.note">Nenhuma troca com lucro nesta hora</div>
    </template>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import {
  formatNumber,
  formatProfit,
  hoursText,
  hudRows,
  type HudRow,
} from "./monitor";
import { useCoins } from "./store";
import type { CoinsWidget } from "./widget";

const props = defineProps<{ config: CoinsWidget; isEditing?: boolean }>();
const emit = defineEmits<{ (e: "unwatch", row: HudRow): void }>();

const { hud, failed, refreshing, message, hasNewer, stale } = useCoins();

const rows = computed(() =>
  hud.value ? hudRows(hud.value, props.config.rows) : [],
);
const hudStyle = computed(() => ({
  background: `rgba(11, 7, 19, ${props.config.opacity / 100})`,
  fontSize: `${props.config.size}px`,
}));

function copyName(name: string) {
  navigator.clipboard.writeText(name);
}
</script>

<style lang="postcss" module>
.hud {
  @apply rounded px-2 py-1 text-white;
  line-height: 1.35;
  text-shadow:
    0 0 3px #000,
    0 1px 2px #000;
}

.status {
  @apply flex items-center gap-2 whitespace-nowrap;
  font-size: 0.85em;
  color: #c9b8e8;
}

.newer {
  color: #ffd58a;
}

.table {
  th {
    @apply px-2 text-right font-normal text-gray-400;
    font-size: 0.85em;
  }
  td {
    @apply whitespace-nowrap px-2 text-right;
  }
  td:first-child {
    @apply pl-0 text-left;
  }
}

.name,
.price {
  @apply inline-flex items-center gap-1;

  img {
    width: 1.4em;
    height: 1.4em;
    object-fit: contain;
  }
}

.text {
  @apply truncate;
  max-width: 13em;
}

.profit {
  @apply font-bold;
  color: #5fe0a0;
}

.sell .name {
  color: #5fe0a0;
}
.watch .name {
  color: #ffd58a;
}
.buy .name {
  @apply text-white;
}

.bad {
  color: #ff8f9d;
}

.note {
  @apply whitespace-nowrap;
}
</style>
