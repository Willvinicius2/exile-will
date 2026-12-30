import { ITEM_BY_REF, TRADE_TAG_TO_REF } from "@/assets/data";
import { CONVERT_CURRENCY } from "../trade/pathofexile-trade";

/** These are in the app, so they never have to be downloaded. */
const LOCAL_ICONS: Record<string, string> = {
  div: "/images/divine.png",
  divine: "/images/divine.png",
  exalted: "/images/exa.png",
  chaos: "/images/chaos.png",
};

const SHORT_TO_TAG = new Map(
  Object.entries(CONVERT_CURRENCY).map(([tag, short]) => [short, tag]),
);

/** Listings have shortened ids, "G. chaos" is "greater-chaos-orb". */
export function currencyTag(id: string): string {
  return SHORT_TO_TAG.get(id) ?? id;
}

export function currencyInfo(id: string): { name: string; icon?: string } {
  const tag = currencyTag(id);
  const ref = TRADE_TAG_TO_REF.get(tag === "div" ? "divine" : tag);
  const item = ref ? ITEM_BY_REF("ITEM", ref)?.[0] : undefined;
  return {
    name: item?.name ?? id,
    icon: LOCAL_ICONS[tag] ?? item?.icon,
  };
}
