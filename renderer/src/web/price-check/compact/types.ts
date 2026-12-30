import type { StatFilter } from "../filters/interfaces";
import type { PricingResult } from "../trade/pathofexile-trade";

export interface Row {
  id: string;
  amount: string;
  currency: string;
  /** price of one, only for currency and other stackable items */
  each?: number;
  /** ISO date of when the price was set */
  indexed: string;
  /** in divines, when the exchange rate is known */
  value?: number;
  /** was not there in the previous search */
  isNew?: boolean;
  seller?: string;
  /** only for currency and other stackable items */
  stock?: number;
  listing?: PricingResult;
}

export interface ModChoice {
  stat: StatFilter;
  enabled: boolean;
  /** energy shield, dps... always required when enabled */
  isProperty: boolean;
}

export const CURRENCY_IMG: Record<string, string> = {
  div: "/images/divine.png",
  divine: "/images/divine.png",
  exalted: "/images/exa.png",
  chaos: "/images/chaos.png",
};
