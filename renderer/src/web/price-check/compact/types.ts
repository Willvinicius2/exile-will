import type { StatFilter, StatFilterRoll } from "../filters/interfaces";
import type { EmptyMods } from "./empty";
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
  /** has less in common with the item than the ones before it */
  isLooser?: boolean;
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
  /** the minimum before the player changed it */
  firstMin?: StatFilterRoll["min"];
  /** energy shield, dps... always required when enabled */
  isProperty: boolean;
  /** the line about the modifiers that the item could still have */
  empty?: EmptyMods;
}
