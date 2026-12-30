import { beforeEach, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init, TRADE_TAG_TO_REF } from "@/assets/data";
import { currencyInfo } from "@/web/price-check/compact/currency";
import { CONVERT_CURRENCY } from "@/web/price-check/trade/pathofexile-trade";

beforeEach(async () => {
  setupTests();
  await init("en");
});

it("has an icon for every currency used in prices", () => {
  const ids = ["div", "divine", "exalted", "chaos", "regal", "annul", "alch"];
  ids.push("transmute", "aug", "vaal", "mirror");
  ids.push(...Object.values(CONVERT_CURRENCY));
  expect(ids.filter((id) => !currencyInfo(id).icon)).toEqual([]);
  expect(currencyInfo("G. chaos").name).toBe("Greater Chaos Orb");
  const missing = [...TRADE_TAG_TO_REF.keys()].filter(
    (tag) => !currencyInfo(tag).icon,
  );
  expect(missing).toEqual([]);
});
