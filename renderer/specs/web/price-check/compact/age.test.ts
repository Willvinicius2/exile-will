import { expect, it } from "vitest";
import { timeAgo } from "@/web/price-check/compact/age";

it("says how old a listing is", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  expect(timeAgo("2026-12-30T11:59:30Z", now)).toBe("agora");
  expect(timeAgo("2026-12-30T11:55:00Z", now)).toBe("há 5 min");
  expect(timeAgo("2026-12-30T09:00:00Z", now)).toBe("há 3 h");
  expect(timeAgo("2026-12-29T09:00:00Z", now)).toBe("há 1 dia");
  expect(timeAgo("2026-12-20T09:00:00Z", now)).toBe("há 10 dias");
  expect(timeAgo("", now)).toBe("");
});
