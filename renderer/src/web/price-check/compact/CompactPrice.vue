<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden">
    <div
      v-if="showList"
      class="pointer-events-auto absolute"
      :style="panelStyle"
    >
      <market-panel
        v-model:needed="needed"
        v-model:buyout-only="buyoutOnly"
        :title="title"
        :rarity="item?.rarity"
        :choices="choices"
        :possible="possible"
        :rows="view.rows ?? []"
        :empty-text="searching ? 'Procurando no mercado…' : emptyText"
        :searching="searching"
        :updated-at="view.updatedAt"
        :has-more="hasMore"
        :can-craft="canCraft"
        :site-url="view.siteUrl"
        :has-buyout-filter="!isExchange"
        :check-count="checkCount"
        :max-compared="room.all"
        :max-counted="room.counted"
        :gamepad="fromGamepad"
        @search="searchAgain()"
        @refresh="searchAgain($event)"
        @more="loadMore"
        @close="emit('close')"
        @craft="openCraft"
      >
        <template #price>
          <span v-if="view.price" :class="$style.panelPrice">
            <span v-if="view.approx">~</span>{{ priceText }}
            <currency-icon
              :currency="view.price.currency"
              class="ml-2 h-9 w-9"
            />
          </span>
          <span v-else :class="$style.panelText">{{ view.text }}</span>
        </template>
        <template #detail>{{ view.detail }}</template>
      </market-panel>
    </div>
    <div
      v-else
      ref="labelEl"
      class="absolute whitespace-nowrap"
      :style="labelStyle"
    >
      <div :class="$style.price">
        <template v-if="view.price">
          <span v-if="view.approx">~</span>
          <span>{{ priceText }}</span>
          <currency-icon
            :currency="view.price.currency"
            :class="$style.currency"
          />
        </template>
        <span v-else>{{ view.text }}</span>
      </div>
      <div v-if="view.detail" :class="$style.detail">{{ view.detail }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onUnmounted,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from "vue";
import type { ParsedItem } from "@/parser";
import { ItemRarity } from "@/parser";
import { AppConfig } from "@/web/Config";
import {
  CurrencyValue,
  displayRounding,
  usePoeninja,
} from "@/web/background/Prices";
import { useLeagues } from "@/web/background/Leagues";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import type { ItemFilters } from "../filters/interfaces";
import { getDetailsId, isValuableBasetype } from "../trends/getDetailsId";
import {
  PricingResult,
  requestResults,
  requestTradeResultList,
  SearchResult,
} from "../trade/pathofexile-trade";
import { getTradeEndpoint, tradeTag } from "../trade/common";
import { execBulkSearch } from "../trade/pathofexile-bulk";
import {
  createSimilarRequest,
  ENOUGH_LISTINGS,
  firstMatching,
  modChoices,
  priceRange,
  roomForMods,
  SearchStep,
  searchSteps,
  sellerPrices,
  shouldCompareMods,
} from "./estimate";
import {
  possibleUniques,
  resolveUnidentified,
  unidentifiedSteps,
} from "./unidentified";
import { Host } from "@/web/background/IPC";
import { whyNot } from "@/web/craft/item";
import { emptyLabel } from "./empty";
import MarketPanel from "./MarketPanel.vue";
import { panelRect, placeNextToMouse } from "./panel";
import { isForSale, itemPreset, toDivine, waitForPrices } from "./market";
import CurrencyIcon from "./CurrencyIcon.vue";
import { ModChoice, Row } from "./types";

interface View {
  price?: { min: number; max: number; currency: string };
  /** the exchange rates were not known yet */
  isUnconverted?: boolean;
  approx?: boolean;
  text?: string;
  detail?: string;
  rows?: Row[];
  /** shown in place of the listings when there are none to show */
  note?: string;
  siteUrl?: string;
  /** when the trade site answered */
  updatedAt?: number;
}

const props = defineProps<{
  item: ParsedItem | null;
  errorText?: string;
  errorDetail?: string;
  /** false when the window is mounted without anyone looking at it */
  isShown: boolean;
  position: { x: number; y: number };
  showList?: boolean;
  fromGamepad?: boolean;
}>();

const emit = defineEmits<{ (e: "close"): void }>();

/** The trade site sends the details of 10 listings at a time. */
const PAGE = 10;
const LIST_ROWS = 20;
/** Short waits are done here, longer ones are left to the player. */
const MAX_WAIT_S = 8;
/** The list has a countdown, so it can wait for the whole minute. */
const MAX_LIST_WAIT_S = 65;

const leagues = useLeagues();
const poeninja = usePoeninja();
const widget = computed(() => AppConfig<PriceCheckWidget>("price-check")!);

const view = shallowRef<View>({});
const searching = shallowRef(false);
const choices = ref<ModChoice[]>([]);
const needed = shallowRef(0);
const buyoutOnly = shallowRef(true);
const isExchange = shallowRef(false);
const NO_LIMIT = { all: Infinity, counted: Infinity };
/** How many modifiers the trade site takes in one search of this item. */
const room = shallowRef(NO_LIMIT);
interface Found {
  id: string;
  ids: string[];
  listings: PricingResult[];
  total: number;
  inexact?: boolean;
  step: Step;
}
interface Step extends SearchStep {
  filters: ItemFilters;
}
/** What the player asked for, only a part of it is on screen. */
const exact = shallowRef<Found | null>(null);
/** Shown after the exact ones when there are only a few of those. */
const looser = shallowRef<Found | null>(null);
/** The one that goes on when the player gets to the end of the list. */
const lastSearch = computed(() => looser.value ?? exact.value);
/** An unidentified item is searched for in more than one way. */
let variants: ItemFilters[] | null = null;
let checkId = 0;
/** For the panel: a new item was checked, even if it is the same one. */
const checkCount = shallowRef(0);
let isRefreshing = false;
let seenIds = new Set<string>();

/** The item that is searched for, which can be more than the game tells. */
const checked = shallowRef<ParsedItem | null>(null);
const possible = shallowRef<Array<{ name: string; price?: string }>>([]);

watch(
  () => [props.item, props.errorText, props.showList] as const,
  ([found, errorText]) => {
    const item = found && resolveUnidentified(found);
    checked.value = item;
    possible.value = [];
    checkId += 1;
    checkCount.value += 1;
    choices.value = [];
    room.value = NO_LIMIT;
    searching.value = false;
    isRefreshing = false;
    exact.value = null;
    looser.value = null;
    variants = null;
    buyoutOnly.value = widget.value.listingType === "securable";
    isExchange.value = Boolean(item && props.showList && tradeTag(item));
    if (!props.isShown) {
      view.value = {};
    } else if (item) {
      check(item, checkId);
    } else {
      view.value = {
        text: errorText || "Item não reconhecido",
        detail: props.errorDetail,
      };
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  checkId += 1;
});

async function check(item: ParsedItem, id: number) {
  const isCurrent = () => id === checkId;
  const show = (value: View) => {
    if (isCurrent()) view.value = value;
  };
  show({ text: "…" });
  let known: View | null = null;
  searching.value = true;

  try {
    if (!leagues.selectedId.value) await leagues.load();
    if (!leagues.selectedId.value) {
      show({ text: "Sem conexão com o trade", detail: "Tente de novo" });
      return;
    }
    // listings have their own price, so they never wait for the averages
    const needsAverages =
      isExchange.value || (!props.showList && !shouldCompareMods(item));
    const averages = waitForPrices();
    if (needsAverages) await averages;
    if (!isCurrent()) return;

    listPossible(item);
    known = knownPrice(item);
    if (known) show(known);
    if (known && !(props.showList && known.price)) return;

    if (isExchange.value) {
      if (await listExchange(item, isCurrent, show, {})) return;
      if (!isCurrent()) return;
      // no exchange and no average: the item search is what is left
      isExchange.value = false;
    }
    const { filters, stats } = itemPreset(item);
    choices.value = modChoices(stats, item);
    needed.value = firstMatching(
      enabledMods().length,
      props.showList ? "list" : "price",
    );
    variants = unidentifiedSteps(item, filters);
    await searchTrade(item, known, isCurrent, show);
  } catch (e) {
    show(withKnown(known, errorView((e as Error).message)));
  } finally {
    if (isCurrent()) searching.value = false;
  }
}

/**
 * The player changed what to compare by, or wants the newest listings.
 * A change doesn't wait for the search that it makes useless.
 * @param refresh keeps what is on screen until there is an answer
 */
async function searchAgain(refresh?: { quiet: boolean }) {
  const item = checked.value;
  if (!item || (refresh && searching.value)) return;
  const quiet = refresh?.quiet ?? false;
  if (quiet && isRefreshing) return;
  checkId += 1;
  if (!variants && !isExchange.value) {
    // the first check did not get as far as the search
    if (!quiet) check(item, checkId);
    return;
  }
  const id = checkId;
  const before = view.value;
  const isCurrent = () => id === checkId;
  const show = (value: View) => {
    if (isCurrent()) view.value = value;
  };
  isRefreshing = quiet;
  if (!quiet) searching.value = true;
  try {
    if (isExchange.value) {
      await listExchange(item, isCurrent, show, { quiet });
      return;
    }
    variants![0].trade.listingType = listingType();
    await searchTrade(item, null, isCurrent, show, { quiet });
  } catch (e) {
    if (quiet) return;
    const problem = errorView((e as Error).message);
    // the old listings would look like the answer to the new search
    show(refresh ? { ...before, ...withKnown(before, problem) } : problem);
  } finally {
    if (isCurrent()) {
      searching.value = false;
      isRefreshing = false;
    }
  }
}

function listingType() {
  if (buyoutOnly.value) return "securable";
  const { listingType } = widget.value;
  return listingType === "securable" ? "available" : listingType;
}

const hasMore = computed(() => {
  const search = lastSearch.value;
  return Boolean(search && search.listings.length < search.ids.length);
});

let loadingMore: unknown = null;
async function loadMore() {
  const search = lastSearch.value;
  if (!search || !hasMore.value || searching.value) return;
  if (loadingMore === search) return;
  loadingMore = search;
  try {
    const from = search.listings.length;
    const listings = await requestResults(
      search.id,
      search.ids.slice(from, from + PAGE),
      { accountName: AppConfig().accountName },
    );
    if (lastSearch.value !== search) return;
    // sold listings are not in the answer, but they have to be skipped too
    search.ids.splice(from, PAGE, ...listings.map((l) => l.id));
    search.listings.push(...listings);
    triggerRef(search === looser.value ? looser : exact);
    view.value = { ...view.value, rows: foundRows() };
  } catch (e) {
    console.warn(e);
  } finally {
    if (loadingMore === search) loadingMore = null;
  }
}

/** A failed search must not hide the price that is already on screen. */
function withKnown(known: View | null, problem: View): View {
  return known?.price ? { ...known, detail: problem.text } : problem;
}

/** Currency, uniques, gems etc. have one price for every copy of the item. */
function knownPrice(item: ParsedItem): View | null {
  if (isValuableBasetype(item) || !poeninja.xchgRate.value) return null;
  if (possible.value.length) return null;

  const query = getDetailsId(item);
  const entry = query && poeninja.findPriceByQuery(query);
  if (!entry) return null;

  const count = item.stackSize?.value ?? 1;
  const isDivine = item.info.refName === "Divine Orb";
  const each = poeninja.autoCurrency(entry.primaryValue, isDivine);
  if (count > 1) {
    return {
      price: poeninja.autoCurrency(entry.primaryValue * count),
      detail: `${count} × ${displayRounding(each.min, true)} ${shortName(each)}`,
    };
  }
  return {
    price: each,
    approx: item.rarity === ItemRarity.Unique,
    detail:
      item.rarity !== ItemRarity.Unique
        ? undefined
        : item.isUnidentified
          ? `média de ${item.info.name}`
          : "média do único",
  };
}

/** Which uniques it can be, the most expensive one first. */
function listPossible(item: ParsedItem) {
  possible.value = possibleUniques(item)
    .map((unique) => {
      const entry = poeninja.findPriceByQuery({
        ns: unique.namespace,
        name: unique.refName,
        variant: unique.unique!.base,
      });
      const price = entry && poeninja.autoCurrency(entry.primaryValue);
      return {
        name: unique.name,
        value: entry?.primaryValue ?? -1,
        price: price
          ? `~${displayRounding(price.min, true)} ${shortName(price)}`
          : undefined,
      };
    })
    .sort((a, b) => b.value - a.value);
}

/**
 * Since the game got to 1.0 the exchange of the trade site answers only to
 * who is logged in. Asking again would be an error on every currency.
 */
let exchangeNeedsLogin = false;

/** The average of the market is all there is to show without the exchange. */
function averageView(item: ParsedItem): View {
  const known = knownPrice(item);
  const query = getDetailsId(item);
  const entry = query && poeninja.findPriceByQuery(query);
  const change = Math.round((entry && entry.sparkline?.totalChange) || 0);
  const trend = !change
    ? "média do mercado"
    : `média do mercado · ${change > 0 ? "subiu" : "caiu"} ${Math.abs(change)}% em 7 dias`;
  return {
    ...(known ?? { text: "Sem média de preço" }),
    detail: [known?.detail, known ? trend : undefined]
      .filter(Boolean)
      .join(" · "),
    rows: [],
    note: "O site oficial só lista a troca de moedas para quem entra na conta. O valor acima é a média do que está sendo trocado no jogo.",
  };
}

/**
 * Stackable items are sold on the exchange, not in the item search.
 * @returns false when there is nothing of the exchange to show for this item
 */
async function listExchange(
  item: ParsedItem,
  isCurrent: () => boolean,
  show: (value: View) => void,
  opts: { quiet?: boolean },
): Promise<boolean> {
  const showAverage = () => {
    if (!knownPrice(item)?.price) return false;
    show(averageView(item));
    return true;
  };
  if (exchangeNeedsLogin) return showAverage();
  const { filters } = itemPreset(item);
  filters.trade.listingType = "online";
  if (filters.stackSize) filters.stackSize.disabled = true;

  const have = ["divine", "exalted", "chaos"].filter(
    (tag) => tag !== tradeTag(item),
  );
  let found: Awaited<ReturnType<typeof execBulkSearch>> | null;
  try {
    found = await waitForTurn(
      async () =>
        await execBulkSearch(item, filters, have, {
          accountName: AppConfig().accountName,
          fresh: true,
        }),
      isCurrent,
      show,
      opts,
    );
  } catch (e) {
    if (!/unauthori[sz]ed|forbidden/i.test((e as Error).message)) throw e;
    exchangeNeedsLogin = true;
    return showAverage();
  }
  if (!found || !isCurrent()) return true;
  const rows = found
    .flatMap((group) =>
      (group?.listed ?? []).map((offer) => {
        const each = offer.exchangeAmount / offer.itemAmount;
        return { offer, currency: group!.haveTag, each };
      }),
    )
    .map((row) => ({ ...row, value: toDivine(row.currency, row.each) }))
    .sort((a, b) => (a.value ?? 1e9) - (b.value ?? 1e9))
    .slice(0, LIST_ROWS)
    .map<Row>(({ offer, currency, each, value }) => ({
      id: `${offer.id}${currency}`,
      amount: displayRounding(each, true),
      currency,
      each,
      indexed: offer.indexed,
      value,
      seller: offer.accountName,
      stock: offer.stock,
    }));
  show({
    ...(knownPrice(item) ?? {
      text: rows.length ? "No mercado" : "Ninguém vendendo",
    }),
    rows: markNew(rows, opts.quiet),
    updatedAt: Date.now(),
  });
  return true;
}

async function searchTrade(
  item: ParsedItem,
  known: View | null,
  isCurrent: () => boolean,
  show: (value: View) => void,
  opts: { quiet?: boolean } = {},
) {
  const enabled = choices.value.filter((c) => c.enabled);
  const properties = enabled.filter((c) => c.isProperty).map((c) => c.stat);
  const mods = enabledMods().map((c) => c.stat);
  room.value = roomForMods(variants![0], properties, item);
  const steps: Step[] =
    variants!.length > 1
      ? variants!.map((filters) => ({
          filters,
          stats: [...properties, ...mods],
          matching: needed.value,
        }))
      : searchSteps(properties, mods, needed.value, room.value).map((step) => ({
          ...step,
          filters: variants![0],
        }));

  let first: Found | null;
  try {
    first = await searchOnce(item, steps[0], isCurrent, show, {
      known,
      ...opts,
    });
  } catch (e) {
    // the trade site may count in another way after a patch of the game
    const fewer = Math.ceil(mods.length / 2);
    if (!isTooComplex((e as Error).message) || mods.length < 2) throw e;
    room.value = { all: fewer, counted: fewer - 1 };
    const [step] = searchSteps(properties, mods, mods.length, room.value);
    steps.splice(0, steps.length, { ...step, filters: steps[0].filters });
    first = await searchOnce(item, steps[0], isCurrent, show, {
      known,
      ...opts,
    });
  }
  if (!isCurrent()) return;
  if (opts.quiet) {
    // another search every time would use up the limit of the trade site
    if (first) exact.value = first;
    if (exact.value) show(foundView(opts));
    return;
  }

  exact.value = first;
  looser.value = null;
  if (first) show(foundView());
  const enough = props.showList ? ENOUGH_LISTINGS : 1;
  if (steps.length > 1 && (first?.listings.length ?? 0) < enough) {
    let more: Found | null;
    try {
      more = await searchOnce(item, steps[1], isCurrent, show, {
        known: first ? null : known,
      });
    } catch (e) {
      // a looser search is only a bonus once there is a price
      if (first) {
        if (isCurrent()) show(foundView());
        return;
      }
      throw e;
    }
    if (!isCurrent()) return;
    looser.value = more;
    if (more) show(foundView());
  }
  if (first || looser.value) return;

  if (known) {
    show({ ...known, detail: "nenhum à venda agora" });
    return;
  }
  const names = possible.value.map((unique) => unique.name);
  const hints = [
    emptyPart() && props.showList
      ? "Desligue os modificadores vazios para ver também os itens cheios"
      : emptyPart().replace(/ · $/, ""),
    widget.value.hotkeyLocked && !props.showList
      ? `${widget.value.hotkeyLocked} abre a busca completa`
      : "",
  ];
  show({
    text: names.length ? "Nenhum sem identificar" : "Nenhum parecido à venda",
    updatedAt: Date.now(),
    detail: names.length
      ? `Pode ser ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}`
      : hints.filter(Boolean).join(" · ") || undefined,
  });
}

function enabledMods() {
  return choices.value.filter((c) => c.enabled && !c.isProperty);
}

/**
 * The trade site limits the number of searches, so count down and try again.
 * @returns null when the player has moved on
 */
async function waitForTurn<T>(
  search: () => Promise<T>,
  isCurrent: () => boolean,
  show: (value: View) => void,
  opts: { known?: View | null; quiet?: boolean },
): Promise<T | null> {
  try {
    return await search();
  } catch (e) {
    const seconds = secondsToWait(e as Error);
    const longest = props.showList ? MAX_LIST_WAIT_S : MAX_WAIT_S;
    if (!seconds || seconds > longest || opts.quiet) throw e;
    const shown = opts.known ?? view.value;
    for (let left = seconds; left > 0; left -= 1) {
      show({ ...shown, ...withKnown(shown, waitView(left)) });
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (!isCurrent()) return null;
    }
    return await search();
  }
}

/** @returns null when there is nothing to show for this search */
async function searchOnce(
  item: ParsedItem,
  step: Step,
  isCurrent: () => boolean,
  show: (value: View) => void,
  opts: { known?: View | null; quiet?: boolean },
): Promise<Found | null> {
  const league = leagues.selectedId.value!;
  const request = createSimilarRequest(step.filters, step.stats, item, step);
  // the list is asked for to see what is for sale at this moment
  const fresh = Boolean(props.showList);

  const found: SearchResult | null = await waitForTurn(
    async () => await requestTradeResultList(request, league, { fresh }),
    isCurrent,
    show,
    opts,
  );
  if (!found || !isCurrent() || !found.result.length) return null;

  const listings = await requestResults(found.id, found.result.slice(0, PAGE), {
    accountName: AppConfig().accountName,
    fresh,
  });
  if (!props.showList) await waitForPrices();
  if (!isCurrent() || !listings.some(isForSale)) return null;

  return {
    id: found.id,
    ids: [...listings.map((l) => l.id), ...found.result.slice(PAGE)],
    listings,
    total: found.total,
    inexact: found.inexact,
    step,
  };
}

/** The exact ones first, whatever they cost. */
function foundRows(): Row[] {
  const first = exact.value?.listings.filter(isForSale) ?? [];
  const known = new Set(first.map((listing) => listing.id));
  const rest = looser.value?.listings.filter(isForSale) ?? [];
  return [
    ...first.map(toRow),
    ...rest
      .filter((listing) => !known.has(listing.id))
      .map((listing) => ({ ...toRow(listing), isLooser: first.length > 0 })),
  ];
}

function foundView(opts: { quiet?: boolean } = {}): View {
  const main = (exact.value ?? looser.value)!;
  const forSale = main.listings.filter(isForSale);
  const range = priceRange(sellerPrices(forSale, toDivine));
  const league = leagues.selectedId.value!;
  const rest = exact.value && looser.value;
  return {
    ...(range ? rangePrice(range) : cheapest(forSale[0])),
    rows: props.showList ? markNew(foundRows(), opts.quiet) : undefined,
    detail:
      describe(main) + (rest ? ` · ${countOf(rest)} menos parecidos` : ""),
    siteUrl: `https://${getTradeEndpoint()}/trade2/search/poe2/${encodeURIComponent(league)}/${main.id}`,
    updatedAt: Date.now(),
  };
}

const countOf = ({ total, inexact }: Found) => `${total}${inexact ? "+" : ""}`;

function describe(found: Found) {
  const { matching, filters, stats } = found.step;
  const wanted = enabledMods();
  const mods = wanted.filter((c) => stats.includes(c.stat)).length;
  const limit = mods < wanted.length ? " (o site não compara mais)" : "";
  const compared =
    checked.value && shouldCompareMods(checked.value) && mods
      ? `${matching} de ${mods} mods${limit} · `
      : filters.unidentified && !filters.unidentified.disabled
        ? "sem identificar · "
        : "";
  return `${compared}${emptyPart()}${countOf(found)} à venda`;
}

/** What the listings have in common with the item besides the modifiers. */
function emptyPart() {
  const empty = choices.value.find((c) => c.enabled && c.empty)?.empty;
  return empty ? `${emptyLabel(empty)} · ` : "";
}

/** Without exchange rates the listings can't be compared to each other. */
function cheapest(listing: PricingResult): View {
  const { priceAmount: amount, priceCurrency: currency } = listing;
  return {
    price: { min: amount, max: amount, currency },
    approx: true,
    isUnconverted: true,
  };
}

function rangePrice(range: { min: number; max: number }) {
  return {
    price: poeninja.autoCurrency([range.min, range.max]),
    approx: true,
  };
}

// The listings can be on screen before the exchange rates are known.
watch(
  () => poeninja.xchgRate.value,
  () => {
    const { rows, price, isUnconverted } = view.value;
    if (!props.showList || !checked.value || !rows?.length) return;
    listPossible(checked.value);
    if (price && !isUnconverted) return;
    const found = exact.value ?? looser.value;
    const range = found && priceRange(sellerPrices(found.listings, toDivine));
    view.value = {
      ...view.value,
      ...(range ? rangePrice(range) : knownPrice(checked.value)),
      isUnconverted: !range && isUnconverted,
      detail: view.value.detail,
      rows: found
        ? foundRows()
        : rows
            .map((row) => ({
              ...row,
              value: toDivine(row.currency, row.each ?? NaN),
            }))
            .sort((a, b) => (a.value ?? 1e9) - (b.value ?? 1e9)),
    };
  },
);

/** Only when the same search is repeated, otherwise everything is new. */
function markNew(rows: Row[], isRepeated?: boolean): Row[] {
  if (!isRepeated) seenIds = new Set();
  const marked = rows.map((row) => ({
    ...row,
    isNew: Boolean(isRepeated) && !seenIds.has(row.id),
  }));
  for (const { id } of rows) seenIds.add(id);
  return marked;
}

function toRow(listing: PricingResult): Row {
  return {
    id: listing.id,
    amount: displayRounding(listing.priceAmount, true),
    currency: listing.priceCurrency,
    indexed: listing.indexed,
    value: toDivine(listing.priceCurrency, listing.priceAmount),
    seller: listing.accountName,
    listing,
  };
}

function secondsToWait(error: Error): number {
  return Number(/Retry after (\d+)/.exec(error.message)?.[1] ?? 0);
}

function errorView(message: string): View {
  const seconds = secondsToWait(new Error(message));
  if (seconds) return waitView(seconds);
  if (/unknown item/i.test(message)) {
    return {
      text: "Fora do trade",
      detail: "O trade oficial ainda não conhece este item",
    };
  }
  if (isTooComplex(message)) {
    return {
      text: "Atributos demais",
      detail: "O site não aceita tantos de uma vez. Desmarque um.",
    };
  }
  return { text: "Erro no trade", detail: message.slice(0, 60) };
}

/** The same word in most of the languages of the site. */
function isTooComplex(message: string) {
  return /comple[xj]/i.test(message);
}

function waitView(seconds: number): View {
  return { text: `Espere ${seconds}s`, detail: "limite do trade oficial" };
}

function shortName(value: CurrencyValue) {
  return { div: "div", exalted: "ex", chaos: "chaos" }[value.currency];
}

const priceText = computed(() => {
  const { min, max } = view.value.price!;
  const from = displayRounding(min, true);
  const to = displayRounding(max, true);
  return from === to ? from : `${from} – ${to}`;
});

// Kept next to the mouse, but never outside the screen.
const labelEl = shallowRef<HTMLElement | null>(null);
const size = shallowRef({ width: 0, height: 0 });
watch(
  view,
  () => {
    nextTick(() => {
      if (!labelEl.value) return;
      size.value = {
        width: labelEl.value.offsetWidth,
        height: labelEl.value.offsetHeight,
      };
    });
  },
  { immediate: true },
);

const labelStyle = computed(() => {
  if (props.fromGamepad) {
    // there is no mouse to follow
    return {
      left: "50%",
      top: "12%",
      zoom: 1.6,
      transform: "translateX(-50%)",
    };
  }
  const { x, y } = placeNextToMouse(
    {
      x: props.position.x - window.screenX,
      y: props.position.y - window.screenY,
    },
    size.value,
    { width: window.innerWidth, height: window.innerHeight },
  );
  return { left: `${x}px`, top: `${y}px` };
});

const panelStyle = computed(() => {
  const { x, y, width, height, scale } = panelRect(
    props.fromGamepad ? null : props.position,
    widget.value,
  );
  return {
    // zoom also scales the position and the size
    zoom: scale,
    left: `${x / scale}px`,
    top: `${y / scale}px`,
    width: `${width / scale}px`,
    height: `${height / scale}px`,
  };
});

const emptyText = computed(() => {
  const { text, detail, note } = view.value;
  return note ?? [text ?? "Nenhum anúncio", detail].filter(Boolean).join(". ");
});

const canCraft = computed(
  () => props.item !== null && whyNot(props.item) === null,
);
function openCraft() {
  Host.selfDispatch({
    name: "MAIN->CLIENT::item-text",
    payload: {
      target: "craft",
      clipboard: props.item!.rawText,
      position: props.position,
      focusOverlay: true,
    },
  });
}

const title = computed(() => checked.value?.info.name ?? "");
</script>

<style lang="postcss" module>
.price,
.detail,
.panelPrice,
.panelText {
  font-family: Exo2, sans-serif;
}

.price,
.detail {
  text-shadow:
    0 0 3px #09050f,
    0 0 3px #09050f,
    0 0 6px #09050f,
    0 0 8px #09050f,
    0 0 18px #7c3aed;
}

.price {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 1.875rem;
  line-height: 2.25rem;
  font-weight: 600;
  color: #e9d5ff;
}

.detail {
  font-size: 0.875rem;
  line-height: 1.125rem;
  color: #fff;
}

.panelPrice {
  display: inline-flex;
  align-items: center;
  font-size: 2.25rem;
  line-height: 2.5rem;
  font-weight: 600;
  color: #fff;
  text-shadow: 0 0 1.5rem #a855f7;
}

.panelText {
  font-size: 1.5rem;
  line-height: 2.5rem;
  font-weight: 600;
}

.currency {
  height: 2rem;
  width: 2rem;
  filter: drop-shadow(0 0 3px #09050f);
}
</style>
