import { beforeAll, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { ItemRarity, parseClipboard, ParsedItem } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import {
  possibleUniques,
  resolveUnidentified,
  unidentifiedSteps,
} from "@/web/price-check/compact/unidentified";
import { createTestCreateOptions } from "@specs/helper";

const text = (rarity: string, names: string[], ...sections: string[]) =>
  [
    ["Classe do Item: Amuletos", `Raridade: ${rarity}`, ...names].join("\n"),
    "Nível do Item: 80",
    ...sections,
  ].join("\n--------\n");
const UNIDENTIFIED = "Sem Identificação";

function parse(clipboard: string): ParsedItem {
  return resolveUnidentified(parseClipboard(clipboard)._unsafeUnwrap());
}

/** The searches that are sent, from strict to loose. */
function queries(item: ParsedItem) {
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    useEn: false,
  });
  const { filters } = presets.find((p) => p.id === active)!;
  return unidentifiedSteps(item, filters).map((step) => {
    const { query } = createTradeRequest(step, [], item);
    return {
      name: query.name,
      type: query.type,
      rarity: query.filters.type_filters?.filters?.rarity?.option,
      identified: query.filters.misc_filters?.filters?.identified?.option,
      ilvl: query.filters.type_filters?.filters?.ilvl?.min,
    };
  });
}

describe("items the way a Brazilian client copies them", () => {
  beforeAll(async () => {
    setupTests({ language: "pt" });
    await init("pt");
  });

  it("finds a unique that grants a skill", () => {
    const item = parse(
      text(
        "Único",
        ["Pétalas do Lusco-fusco", "Corrente Verídica"],
        "Concede Habilidade: Nível 11 Uma Habilidade Nova",
      ),
    );
    expect(item.info.refName).toBe("Eventide Petals");
    expect(queries(item)).toMatchObject([
      { name: "Pétalas do Lusco-fusco", type: "Corrente Verídica" },
    ]);
  });

  it.each([
    ["Dogma Fundido", "Cinto de Placas", "Molten Tenet"],
    ["Senda de Eshtera", "Anel", "Eshtera's Path"],
    ["Quebra-portões", "Besta Firme", "Gatecrasher"],
    ["Abyssus", "Elmo Grande do Gigante Runimor", "Abyssus"],
    ["Presa Verde", "Espada do Santuário", "Greentusk"],
  ])("finds %s (%s)", (name, type, refName) => {
    const item = parse(text("Único", [name, type]));
    expect(item.info.refName).toBe(refName);
    expect(queries(item)).toMatchObject([{ name, type }]);
  });

  it("searches for a unique that is newer than the item list", () => {
    const item = parse(
      text(
        "Único",
        ["Nome Que Ainda Não Existe", "Amuleto Estelar"],
        "Concede Habilidade: Nível 11 Uma Habilidade Nova",
      ),
    );
    expect(queries(item)).toMatchObject([
      { name: "Nome Que Ainda Não Existe", type: "Amuleto Estelar" },
    ]);
  });

  it("accepts a base type that is newer than the item list", () => {
    const names = ["Nome Que Ainda Não Existe", "Amuleto Inédito"];
    expect(queries(parse(text("Único", names)))).toMatchObject([
      { name: names[0], type: names[1] },
    ]);
    // the unique is known, but not this version of it
    expect(
      queries(parse(text("Único", ["Astramentis", "Amuleto Inédito"]))),
    ).toMatchObject([{ name: "Astramentis", type: "Amuleto Inédito" }]);
  });

  it("compares an unidentified unique to unidentified uniques", () => {
    const item = parse(text("Único", ["Amuleto Estelar"], UNIDENTIFIED));
    const names = possibleUniques(item).map((unique) => unique.name);
    expect(names).toContain("Astramentis");
    expect(names).toContain("Visão de Hinekora");
    expect(queries(item)).toEqual([
      {
        name: undefined,
        type: "Amuleto Estelar",
        rarity: "unique",
        identified: "false",
        ilvl: undefined,
      },
    ]);
  });

  it("knows the unique when the base type has only one", () => {
    const item = parse(text("Único", ["Pingente Escarlate"], UNIDENTIFIED));
    expect(item.info.refName).toBe("Reins of the Lord");
    expect(possibleUniques(item)).toEqual([]);
    expect(queries(item)).toMatchObject([
      { name: "Rédeas do Lorde", identified: "false" },
      { name: "Rédeas do Lorde", identified: undefined },
    ]);
  });

  it("compares unidentified rares only to each other", () => {
    const item = parse(
      text("Raro", ["Amuleto Estelar"], `${UNIDENTIFIED} (Nível 5)`),
    );
    expect(item.rarity).toBe(ItemRarity.Rare);
    expect(queries(item)).toMatchObject([
      { rarity: "rare", identified: "false", ilvl: 80 },
      { rarity: "rare", identified: "false", ilvl: undefined },
    ]);
  });

  it("does not make up an item without a base type", () => {
    const result = parseClipboard(text("Único", ["Coisa Qualquer"]));
    expect(result.isErr()).toBe(true);
  });
});
