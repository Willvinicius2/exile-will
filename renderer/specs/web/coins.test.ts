import { describe, expect, it } from "vitest";
import {
  formatNumber,
  formatProfit,
  hoursText,
  hudRows,
  isStale,
  refreshText,
  type Hud,
} from "@/web/coins/monitor";
import { shouldShow } from "@/web/coins/store";

const coin = (id: string) => ({ id, nome: id, img: "" });
const trade = (id: string) => ({
  x: coin(id),
  a: coin("ex"),
  b: coin("div"),
  n: 19,
  paga: 1566,
  recebe: 6,
  lucro_div: 1.23,
});

const hud = (over: Partial<Hud> = {}): Hud => ({
  hora: 1000,
  agora: 1000 + 3600,
  exemplo: false,
  proxima: 1000 + 2 * 3600,
  erro: null,
  posicoes: [],
  olho: [],
  sugestoes: [trade("a"), trade("b"), trade("c")],
  ...over,
});

const position = {
  id: 7,
  item: coin("p"),
  moeda_a: coin("ex"),
  moeda_b: coin("div"),
  onde: coin("caos"),
  n: 2,
  paga: 100,
  recebe: 5,
  pedir: 80,
  acao: "baixar" as const,
  resultado_div: -0.4,
};

const watched = {
  ...coin("w"),
  compra: { preco: 0.33, moeda: coin("div") },
  venda: null,
  ganho: 0.176,
};

describe("coins panel rows", () => {
  it("fills up to the limit with ideas", () => {
    expect(hudRows(hud(), 2).map((r) => r.item.id)).toEqual(["a", "b"]);
  });

  it("never hides what was bought or is being watched", () => {
    const rows = hudRows(hud({ posicoes: [position], olho: [watched] }), 1);
    expect(rows.map((r) => r.kind)).toEqual(["sell", "watch"]);
  });

  it("asks for the new price and coin when it has to come down", () => {
    const [row] = hudRows(hud({ posicoes: [position] }), 1);
    expect(row.sell).toEqual({ value: 80, coin: coin("caos") });
    expect(formatProfit(row)).toBe("−0,4");
  });

  it("shows a watched item as a percentage, even without a sale", () => {
    const [row] = hudRows(hud({ olho: [watched] }), 1);
    expect(row.sell).toBeNull();
    expect(formatProfit(row)).toBe("+18%");
  });

  it("warns only when the last hour is old", () => {
    expect(isStale(hud())).toBe(false);
    expect(isStale(hud({ agora: 1000 + 4 * 3600 }))).toBe(true);
    expect(isStale(hud({ hora: null }))).toBe(false);
  });

  it("formats numbers as in Brazil", () => {
    expect(formatNumber(1566.4)).toBe("1.566");
    expect(formatNumber(0.3333)).toBe("0,33");
  });
});

describe("prices only when the player asks", () => {
  const older = hud();
  const newer = hud({ hora: 1000 + 3600, agora: 1000 + 7200 });

  it("keeps the old hour until then", () => {
    expect(shouldShow(newer, older, false)).toBe(false);
    expect(shouldShow(newer, older, true)).toBe(true);
  });

  it("shows the first answer, and what changed inside of the same hour", () => {
    expect(shouldShow(newer, null, false)).toBe(true);
    expect(shouldShow(newer, hud({ hora: null }), false)).toBe(true);
    expect(shouldShow(hud({ posicoes: [position] }), older, false)).toBe(true);
  });

  it("says what the button did", () => {
    expect(refreshText(1000, newer)).toBe("Preços atualizados");
    expect(refreshText(1000, older)).toMatch(/Já é o mais novo.*\d\d:\d\d/);
    expect(refreshText(1000, hud({ erro: "Sem resposta" }))).toBe(
      "Sem resposta",
    );
  });

  it("names the hour of the prices", () => {
    expect(hoursText(older)).toMatch(/^Preços das \d+h às \d+h$/);
    expect(hoursText(hud({ hora: null }))).toBe("Sem preços ainda");
  });
});
