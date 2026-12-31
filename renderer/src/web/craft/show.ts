import { ITEM_BY_REF } from "@/assets/data";
import { AppConfig } from "@/web/Config";
import type { CraftMod } from "./engine";

function itemOf(ref: string) {
  return ITEM_BY_REF("ITEM", ref)?.[0];
}
export function nameOf(ref: string) {
  return itemOf(ref)?.name ?? ref;
}
export function iconOf(ref: string) {
  const icon = itemOf(ref)?.icon;
  return icon === "%NOT_FOUND%" ? undefined : icon;
}

export function textOf(mod: Pick<CraftMod, "en" | "pt">) {
  return AppConfig().language === "pt" ? mod.pt : mod.en;
}

export function percent(value: number) {
  const number = value * 100;
  if (number === 0) return "0%";
  if (number < 0.1) return "<0,1%";
  return `${number.toFixed(number < 10 ? 1 : 0).replace(".", ",")}%`;
}

/** The icon is the same in every grade, so the slot shows a number. */
export function gradeOf(ref: string): string | undefined {
  const isEssence = ref.includes("Essence of");
  if (ref.startsWith("Lesser ")) return "I";
  if (ref.startsWith("Greater ")) return isEssence ? "III" : "II";
  if (ref.startsWith("Perfect ")) return isEssence ? "IV" : "III";
  return isEssence && itemOf(`Lesser ${ref}`) ? "II" : undefined;
}
