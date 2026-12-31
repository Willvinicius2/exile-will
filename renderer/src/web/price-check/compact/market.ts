import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { usePoeninja } from "@/web/background/Prices";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { createPresets } from "../filters/create-presets";
import { getCurrencyDetailsId } from "../trends/getDetailsId";
import type { PricingResult } from "../trade/pathofexile-trade";
import { currencyTag } from "./currency";

/** Where the search for any item starts from, the league has to be known. */
export function itemPreset(item: ParsedItem) {
  const widget = AppConfig<PriceCheckWidget>("price-check")!;
  const { presets, active } = createPresets(item, {
    league: useLeagues().selectedId.value!,
    collapseListings: "api",
    activateStockFilter: false,
    searchStatRange: Math.max(15, widget.searchStatRange),
    useEn: AppConfig().preferredTradeSite === "www",
    currency: null,
    listingType: widget.listingType,
    defaultAllSelected: false,
  });
  return presets.find((p) => p.id === active)!;
}

/** @returns undefined while the exchange rates are not known */
export function toDivine(currency: string, amount: number): number | undefined {
  const value = usePoeninja().findPriceByQuery(
    getCurrencyDetailsId(currencyTag(currency)),
  );
  return value ? value.primaryValue * amount : undefined;
}

export function isForSale(listing: PricingResult) {
  return !listing.gone && listing.priceAmount > 0;
}

const PRICES_TIMEOUT_MS = 6000;

/** The exchange rates come from the internet, a little after the app opens. */
export async function waitForPrices() {
  const poeninja = usePoeninja();
  poeninja.queuePricesFetch();
  const deadline = Date.now() + PRICES_TIMEOUT_MS;
  while (!poeninja.xchgRate.value && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
