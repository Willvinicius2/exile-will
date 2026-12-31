import { canSpawn } from "./engine";
import type { CraftItem, Generation, Pool, Rarity, Step } from "./engine";
import type { CraftAugment, EssenceMod } from "./data";
import { CURRENCIES, OMENS } from "./currencies";

/**
 * Everything that can be used on an item, as in the tabs of the stash.
 * What each one does is in its description in the game files. The rules that
 * the game doesn't tell are in `simulate.ts`, with where they come from.
 */

export type TabId =
  | "currency"
  | "runes"
  | "uniqueRunes"
  | "cores"
  | "idols"
  | "essence"
  | "ritual"
  | "abyss"
  | "breach"
  | "conquerors"
  | "expedition"
  | "delirium"
  | "vaal";

export const TABS: Array<{ id: TabId; label: string }> = [
  { id: "currency", label: "Moedas" },
  { id: "runes", label: "Runas" },
  { id: "uniqueRunes", label: "Especiais" },
  { id: "cores", label: "Núcleos" },
  { id: "idols", label: "Ídolos" },
  { id: "essence", label: "Essências" },
  { id: "ritual", label: "Ritual" },
  { id: "abyss", label: "Abismo" },
  { id: "breach", label: "Brecha" },
  { id: "conquerors", label: "Conquista" },
  { id: "expedition", label: "Expedição" },
  { id: "delirium", label: "Delírio" },
  { id: "vaal", label: "Vaal" },
];

/** What goes in a socket, with what it does on this kind of item. */
export interface Augment
  extends
    Pick<CraftAugment, "limit" | "bound">,
    Pick<CraftAugment["effects"][number], "en" | "pt" | "tag"> {
  ref: string;
}

export type Action =
  | { do: "step"; step: Step }
  | { do: "annul" }
  | { do: "fracture" }
  | { do: "divine" }
  /** one of them comes, always */
  | { do: "essence"; mods: EssenceMod[] }
  /** changes the element of a resistance */
  | { do: "flux"; from: string[]; to: string }
  | { do: "bone"; minLevel?: number; isAltered?: boolean }
  | { do: "forgemark"; minLevel?: number }
  | { do: "upgrade" }
  | { do: "bloodmark"; tag: string }
  | { do: "catalyst"; tag: string; label: string }
  | { do: "vaal" }
  | { do: "architect" }
  | { do: "sacrifice" }
  /** becomes a Unique or is destroyed */
  | { do: "chance" }
  | { do: "addSocket" }
  | { do: "socket"; augment: Augment }
  /** the next grade of each rune that has one */
  | { do: "masterwork"; next: Record<string, Augment> };

export interface Material {
  ref: string;
  tab: TabId;
  group: string;
  does: string;
  from: Rarity[];
  maxItemLevel?: number;
  action: Action;
}

export interface BenchOmen {
  ref: string;
  tab: TabId;
  group: string;
  does: string;
  /** the material that uses it up */
  works: (material: Material) => boolean;
  /** what it is used with, to tell the player */
  with: string;
  change?: Partial<Step>;
  /** two omens that share one of these can't be used together */
  about: string[];
}

type Fits = (item: Pick<CraftItem, "pool">) => boolean;
const has =
  (...tags: string[]): Fits =>
  ({ pool }) =>
    tags.some((tag) => pool.tags.includes(tag));

const isJewel = has("jewel");
const isWeapon = has("weapon", "wand", "staff", "sceptre");
const isWeaponOrQuiver: Fits = (item) => isWeapon(item) || has("quiver")(item);
const isArmour = has("armour");
const isArmourOrBelt = has("armour", "belt");
const isRingOrAmulet = has("ring", "amulet");
const isJewellery = has("ring", "amulet", "belt");
export const isMartialOrArmour = has("weapon", "armour");
export const isWandOrStaff = has("wand", "staff");
export { isJewel };

const RARE: Rarity[] = ["Rare"];
const ANY: Rarity[] = ["Normal", "Magic", "Rare"];

const STEP_DOES: Array<[ref: string, does: string]> = [
  ["Orb of Transmutation", "Deixa o item mágico, com 1 modificador"],
  ["Orb of Augmentation", "Coloca mais 1 modificador no item mágico"],
  ["Regal Orb", "Deixa o item raro e coloca mais 1 modificador"],
  ["Orb of Alchemy", "Apaga os modificadores e deixa o item raro, com 4 novos"],
  ["Exalted Orb", "Coloca mais 1 modificador no item raro"],
  ["Chaos Orb", "Tira 1 modificador aleatório e coloca outro no lugar"],
];

const currency: Material[] = [
  ...CURRENCIES.map<Material>(({ ref, from, step }) => {
    const [family, does] = STEP_DOES.find(([end]) => ref.endsWith(end))!;
    return {
      ref,
      from,
      tab: "currency",
      group: family,
      does: step.minLevel
        ? `${does}. Só vêm modificadores de nível ${step.minLevel} para cima`
        : does,
      action: { do: "step", step },
    };
  }),
  {
    ref: "Orb of Annulment",
    from: ["Magic", "Rare"],
    tab: "currency",
    group: "others",
    does: "Tira 1 modificador aleatório e não coloca nada",
    action: { do: "annul" },
  },
  {
    ref: "Fracturing Orb",
    from: RARE,
    tab: "currency",
    group: "others",
    does: "Trava para sempre 1 modificador aleatório. Pede 4 que possam ser travados",
    action: { do: "fracture" },
  },
  {
    ref: "Divine Orb",
    from: ["Magic", "Rare"],
    tab: "currency",
    group: "others",
    does: "Sorteia de novo os números dos modificadores, sem trocar nenhum",
    action: { do: "divine" },
  },
  {
    ref: "Orb of Chance",
    from: ["Normal"],
    tab: "currency",
    group: "others",
    does: "Transforma o item normal em único ou destrói ele",
    action: { do: "chance" },
  },
];

function bones(
  bone: string,
  what: string,
  fits: Fits,
): Array<[Fits, Material]> {
  const grades: Array<[string, Partial<Material>, Action, string]> = [
    ["Gnawed", { maxItemLevel: 64 }, { do: "bone" }, ""],
    ["Preserved", {}, { do: "bone" }, ""],
    [
      "Ancient",
      {},
      { do: "bone", minLevel: 40 },
      ". Só vêm modificadores de nível 40 para cima",
    ],
  ];
  return grades.map(([grade, more, action, extra]) => [
    fits,
    {
      ref: `${grade} ${bone}`,
      from: RARE,
      tab: "abyss",
      group: "bones",
      does: `Dessacra ${what}: aparecem 3 modificadores e você escolhe 1${extra}`,
      action,
      ...more,
    },
  ]);
}

function forgemarks(
  refs: [string, string, string],
  where: string,
  fits: Fits,
): Array<[Fits, Material]> {
  const levels = [undefined, 35, 50];
  return refs.map((ref, i) => [
    fits,
    {
      ref,
      from: RARE,
      tab: "conquerors",
      group: "forgemarks",
      maxItemLevel: i === 0 ? 64 : undefined,
      does:
        `Troca 1 modificador que você escolhe, ${where}, por outro aleatório que fica travado` +
        (levels[i] ? `. Nível ${levels[i]} para cima` : ""),
      action: { do: "forgemark", minLevel: levels[i] },
    },
  ]);
}

function upgradeMark(ref: string, fits: Fits): [Fits, Material] {
  return [
    fits,
    {
      ref,
      from: RARE,
      tab: "conquerors",
      group: "upgrades",
      maxItemLevel: 35,
      does: "Sobe 1 faixa do modificador que você escolher e deixa ele travado",
      action: { do: "upgrade" },
    },
  ];
}

function bloodvial(ref: string, tag: string): [Fits, Material] {
  return [
    () => true,
    {
      ref,
      from: RARE,
      tab: "conquerors",
      group: "bloodvials",
      does: "Troca 1 sufixo que você escolhe por um sufixo de sangue, que só vem assim e fica travado",
      action: { do: "bloodmark", tag },
    },
  ];
}

const CATALYSTS: Array<[name: string, tag: string, label: string]> = [
  ["Flesh", "life", "Vida"],
  ["Neural", "mana", "Mana"],
  ["Carapace", "defences", "Defesas"],
  ["Uul-Netol's", "physical", "Físico"],
  ["Xoph's", "fire", "Fogo"],
  ["Tul's", "cold", "Gelo"],
  ["Esh's", "lightning", "Raio"],
  ["Chayula's", "chaos", "Caos"],
  ["Reaver", "attack", "Ataque"],
  ["Sibilant", "caster", "Conjurador"],
  ["Skittering", "speed", "Velocidade"],
  ["Adaptive", "attribute", "Atributos"],
  ["Necrotic", "minion", "Lacaios"],
];
export const QUALITY_TYPES = CATALYSTS.map(([, tag, label]) => ({
  tag,
  label,
}));

const catalysts = (prefix: string, fits: Fits) =>
  CATALYSTS.map<[Fits, Material]>(([name, tag, label]) => [
    fits,
    {
      ref: `${prefix}${name} Catalyst`,
      from: ANY,
      tab: "breach",
      group: "catalysts",
      does: `Qualidade que aumenta os modificadores de ${label.toLowerCase()}. Aqui vai de uma vez até 20%`,
      action: { do: "catalyst", tag, label },
    },
  ]);

const ELEMENTS: Array<[flux: string, to: string, name: string]> = [
  ["Blazing", "Fire", "fogo"],
  ["Chilling", "Cold", "gelo"],
  ["Crackling", "Lightning", "raio"],
  ["Void", "Chaos", "caos"],
];

const sacrifice = (name: string, fits: Fits): [Fits, Material] => [
  fits,
  {
    ref: `${name}'s Orb of Sacrifice`,
    from: RARE,
    tab: "vaal",
    group: "sacrifice",
    does: "Melhora o encantamento de corrupção e tira 1 modificador aleatório",
    action: { do: "sacrifice" },
  },
];

const specific: Array<[Fits, Material]> = [
  ...bones("Jawbone", "arma ou aljava", isWeaponOrQuiver),
  ...bones("Rib", "armadura", isArmour),
  ...bones("Collarbone", "amuleto, anel ou cinto", isJewellery),
  ...bones("Cranium", "joia", isJewel).filter(
    ([, { ref }]) => ref === "Preserved Cranium",
  ),
  [
    isJewellery,
    {
      ref: "Altered Collarbone",
      from: RARE,
      tab: "breach",
      group: "bones",
      does: "Dessacra amuleto, anel ou cinto: aparecem 3 modificadores, com chance de vir algum do outro mundo",
      action: { do: "bone", isAltered: true },
    },
  ],
  ...catalysts("", isRingOrAmulet),
  ...catalysts("Refined ", isJewel),
  ...forgemarks(
    ["Crimson Iron", "Sanguine Iron", "Sovereign Iron"],
    "em arma ou aljava",
    isWeaponOrQuiver,
  ),
  ...forgemarks(
    ["Scarlet Hide", "Incurable Hide", "Undying Hide"],
    "em armadura ou cinto",
    isArmourOrBelt,
  ),
  ...forgemarks(
    ["Vermilion Gold", "Auric Gold", "Eternal Gold"],
    "em amuleto ou anel",
    isRingOrAmulet,
  ),
  [
    isJewel,
    {
      ref: "Raw Bloodstone",
      from: RARE,
      tab: "conquerors",
      group: "forgemarks",
      does: "Troca 1 modificador que você escolhe por outro aleatório que fica travado",
      action: { do: "forgemark" },
    },
  ],
  upgradeMark("Sanguar Resin", isWeaponOrQuiver),
  upgradeMark("Sanguar Thread", isArmourOrBelt),
  upgradeMark("Sanguar Oil", isRingOrAmulet),
  bloodvial("Bloodvial of Komaki", "conquerors_karui_mod"),
  bloodvial("Bloodvial of Eldra", "conquerors_ezomyte_mod"),
  bloodvial("Bloodvial of Rithva", "conquerors_maraketh_mod"),
  bloodvial("Bloodvial of Sevira", "conquerors_vampire_mod"),
  ...ELEMENTS.map<[Fits, Material]>(([flux, to, name]) => [
    (item) => !isJewel(item),
    {
      ref: `${flux} Flux`,
      from: ["Magic", "Rare"],
      tab: "expedition",
      group: "flux",
      does: `Transforma 1 resistência elemental aleatória em resistência a ${name}`,
      action: {
        do: "flux",
        from: ["Fire", "Cold", "Lightning"]
          .filter((other) => other !== to)
          .map((other) => `${other}Resistance`),
        to: `${to}Resistance`,
      },
    },
  ]),
  [
    () => true,
    {
      ref: "Vaal Orb",
      from: ANY,
      tab: "vaal",
      group: "vaal",
      does: "Corrompe o item: muda alguma coisa, ou nada, e depois ele não aceita mais craft",
      action: { do: "vaal" },
    },
  ],
  [
    () => true,
    {
      ref: "Architect's Orb",
      from: ANY,
      tab: "vaal",
      group: "vaal",
      does: "Só em item corrompido: coloca mais um encantamento ou destrói o item",
      action: { do: "architect" },
    },
  ],
  sacrifice("Yaomac", isWeaponOrQuiver),
  sacrifice("Kopec", isArmour),
  sacrifice("Kamasa", isJewellery),
  sacrifice("Yugul", isJewel),
];

function essenceTab(ref: string): TabId {
  if (/ (Alloy)$/.test(ref)) return "expedition";
  return ref.includes("Liquid ") ? "delirium" : "essence";
}

/** "Greater Essence of the Body" and "Essence of the Body" stay together. */
function familyOf(ref: string) {
  return ref.replace(/^(Lesser|Greater|Perfect) /, "");
}

/** The materials for one kind of item, even the ones it can't take now. */
export function materialsFor(
  item: Pick<CraftItem, "pool">,
  essences: Record<string, EssenceMod[]>,
  mods: Array<Parameters<typeof canSpawn>[0] & { tags: string[] }>,
): Material[] {
  const tags = new Set(item.pool.tags);
  const hasBlood = (tag: string) =>
    mods.some(
      (mod) => mod.tags.includes(tag) && canSpawn(mod, "conquerors", tags),
    );
  return [
    ...currency,
    ...specific
      .filter(([fits]) => fits(item))
      .map(([, material]) => material)
      .filter(
        ({ action }) => action.do !== "bloodmark" || hasBlood(action.tag),
      ),
    ...Object.entries(essences)
      .map<Material>(([ref, options]) => {
        const { removes } = options[0];
        const tab = essenceTab(ref);
        return {
          ref,
          tab,
          group: tab === "essence" ? familyOf(ref) : tab,
          from: removes ? RARE : ["Magic"],
          does: removes
            ? "Tira 1 modificador aleatório e coloca este, sempre o mesmo"
            : "Deixa o item raro e coloca este, sempre o mesmo",
          action: { do: "essence", mods: options },
        };
      })
      .sort((a, b) => familyOf(a.ref).localeCompare(familyOf(b.ref))),
  ];
}

const GRADES = ["Lesser ", "", "Greater ", "Perfect "];

/** What fits in the sockets of this kind of item. */
export function augmentsFor(
  { class: itemClass }: Pool,
  augments: Record<string, CraftAugment>,
): Map<string, Augment & { kind: CraftAugment["kind"] }> {
  const found = new Map<string, Augment & { kind: CraftAugment["kind"] }>();
  for (const [ref, { effects, ...augment }] of Object.entries(augments)) {
    const fits = effects.filter(({ classes }) => classes.includes(itemClass!));
    if (!fits.length) continue;
    found.set(ref, {
      ...augment,
      ref,
      en: fits.map(({ en }) => en).join("\n"),
      pt: fits.map(({ pt }) => pt).join("\n"),
      tag: fits.find(({ tag }) => tag)?.tag,
    });
  }
  return found;
}

const LIMITS: Record<NonNullable<Augment["limit"]>, string> = {
  one: "Limite: 1 igual",
  Ancient: "Limite: 1 Aprimoramento Antigo",
  AldursLegacy: "Limite: 1 Legado de Aldur",
};
const MASTERWORK = "Masterwork Rune";
/** Neither Sceptres nor jewellery take the orb. */
const takesSockets: Fits = (item) =>
  isMartialOrArmour(item) || isWandOrStaff(item);

/** The runes, soul cores and idols, each with what it does on this item. */
export function runesFor(
  item: Pick<CraftItem, "pool">,
  augments: Record<string, CraftAugment>,
  textOf: (text: Pick<Augment, "en" | "pt">) => string = ({ pt }) => pt,
): Material[] {
  const all = augmentsFor(item.pool, augments);
  if (!all.size) return [];
  const isSceptre = has("sceptre")(item);
  const tabOf = ({ kind, limit }: { kind: string } & Augment): TabId => {
    if (kind === "Rune") return limit ? "uniqueRunes" : "runes";
    return kind === "Idol" && isSceptre ? "idols" : "cores";
  };

  const next: Record<string, Augment> = {};
  for (const { ref, kind } of all.values()) {
    if (kind !== "Rune") continue;
    const family = familyOf(ref);
    const grade = GRADES.findIndex((word) => word + family === ref);
    const better = all.get(GRADES[grade + 1] + family);
    if (better) next[ref] = better;
  }

  return [
    ...(takesSockets(item)
      ? [
          {
            ref: "Artificer's Orb",
            from: ANY,
            tab: "runes" as const,
            group: "sockets",
            does: "Abre mais 1 engaste no item, até o máximo do tipo dele",
            action: { do: "addSocket" as const },
          },
        ]
      : []),
    ...[...all.values()].map<Material>(({ kind, ...augment }) => {
      const { ref, limit, bound } = augment;
      const tab = tabOf({ kind, ...augment });
      if (ref === MASTERWORK) {
        return {
          ref,
          from: ANY,
          tab,
          group: "masterwork",
          does: "Sobe 1 nível de uma runa que já está no item: menor, normal, maior e perfeita",
          action: { do: "masterwork", next },
        };
      }
      return {
        ref,
        from: ANY,
        tab,
        group: tab === "runes" ? familyOf(ref) : `${kind} ${limit ?? ""}`,
        does: [
          textOf(augment).replace(/\n/g, "; "),
          ...(limit ? [LIMITS[limit]] : []),
          ...(bound ? ["Fica presa: não dá para trocar depois"] : []),
        ].join(". "),
        action: { do: "socket", augment },
      };
    }),
  ];
}

const isStep = (family: string) => (material: Material) =>
  material.action.do === "step" && material.ref.endsWith(family);
const isAction =
  (...names: Array<Action["do"]>) =>
  (material: Material) =>
    names.includes(material.action.do);

const SIDES: Array<[name: string, only: Generation, word: string]> = [
  ["Sinistral", "prefix", "prefixo"],
  ["Dextral", "suffix", "sufixo"],
];

const LORDS: Array<[ref: string, tag: string, name: string]> = [
  ["Omen of the Sovereign", "ulaman_mod", "Ulaman"],
  ["Omen of the Liege", "amanamu_mod", "Amanamu"],
  ["Omen of the Blackblooded", "kurgal_mod", "Kurgal"],
];
export const LORD_TAGS = Object.fromEntries(
  LORDS.map(([ref, tag]) => [ref, tag]),
);

const ORB_NAMES: Record<string, string> = {
  "Exalted Orb": "Orbe Exaltado",
  "Chaos Orb": "Orbe do Caos",
};
const OMEN_DOES: Array<[RegExp, (side: string) => string]> = [
  [/Exaltation$/, (side) => `só vem ${side}`],
  [/Erasure$/, (side) => `só tira ${side}`],
];

const ritual: BenchOmen[] = [
  ...OMENS.map<BenchOmen>(({ ref, works, change }) => {
    const side = SIDES.find(([name]) => ref.includes(name))?.[2];
    const does =
      ref === "Omen of Greater Exaltation"
        ? "coloca 2 modificadores"
        : ref === "Omen of Whittling"
          ? "tira o modificador de nível mais baixo"
          : OMEN_DOES.find(([end]) => end.test(ref))![1](side!);
    return {
      ref,
      tab: "ritual",
      group: works,
      does: `No próximo ${ORB_NAMES[works]}, ${does}`,
      works: isStep(works),
      with: ORB_NAMES[works],
      change,
      about: Object.keys(change),
    };
  }),
  {
    ref: "Omen of Catalysing Exaltation",
    tab: "ritual",
    group: "Exalted Orb",
    does: "No próximo Orbe Exaltado, gasta a qualidade do catalisador para aumentar a chance daquele tipo",
    works: isStep("Exalted Orb"),
    with: ORB_NAMES["Exalted Orb"],
    about: ["boost"],
  },
  ...SIDES.map<BenchOmen>(([name, , word]) => ({
    ref: `Omen of ${name} Annulment`,
    tab: "ritual",
    group: "Orb of Annulment",
    does: `No próximo Orbe da Anulação, só tira ${word}`,
    works: isAction("annul"),
    with: "Orbe da Anulação",
    about: ["annulled"],
  })),
  ...SIDES.map<BenchOmen>(([name, , word]) => ({
    ref: `Omen of ${name} Crystallisation`,
    tab: "ritual",
    group: "crystallisation",
    does: `Na próxima essência perfeita, corrompida ou liga, só tira ${word}`,
    works: (material) =>
      material.action.do === "essence" &&
      Boolean(material.action.mods[0].removes) &&
      material.tab !== "delirium",
    with: "essência perfeita ou liga",
    about: ["crystal"],
  })),
  {
    ref: "Omen of Sanctification",
    tab: "ritual",
    group: "divine",
    does: "No próximo Orbe Divino, multiplica os números por 0,78 a 1,22 e tranca o item",
    works: isAction("divine"),
    with: "Orbe Divino",
    about: ["divine"],
  },
  {
    ref: "Omen of the Blessed",
    tab: "ritual",
    group: "divine",
    does: "No próximo Orbe Divino, só sorteia de novo o implícito do item",
    works: isAction("divine"),
    with: "Orbe Divino",
    about: ["divine"],
  },
  {
    ref: "Omen of Chance",
    tab: "ritual",
    group: "chance",
    does: "O próximo Orbe da Chance não destrói o item",
    works: isAction("chance"),
    with: "Orbe da Chance",
    about: ["chance"],
  },
  {
    ref: "Omen of the Ancients",
    tab: "ritual",
    group: "chance",
    does: "No próximo Orbe da Chance, vem sempre um único aleatório do mesmo tipo de item",
    works: isAction("chance"),
    with: "Orbe da Chance",
    about: ["chance"],
  },
];

const abyss: BenchOmen[] = [
  ...SIDES.map<BenchOmen>(([name, , word]) => ({
    ref: `Omen of ${name} Necromancy`,
    tab: "abyss",
    group: "omens",
    does: `Na próxima dessecração, só vem ${word}`,
    works: isAction("bone"),
    with: "osso do Abismo",
    about: ["necromancy"],
  })),
  ...LORDS.map<BenchOmen>(([ref, , name]) => ({
    ref,
    tab: "abyss",
    group: "omens",
    does: `Na próxima dessecração de arma ou bijuteria, uma das opções é de ${name}`,
    works: isAction("bone"),
    with: "osso do Abismo",
    about: ["lord"],
  })),
  {
    ref: "Omen of Abyssal Echoes",
    tab: "abyss",
    group: "omens",
    does: "Deixa sortear as 3 opções de novo, uma vez",
    works: isAction("bone"),
    with: "osso do Abismo",
    about: ["echoes"],
  },
  {
    ref: "Omen of Putrefaction",
    tab: "abyss",
    group: "omens",
    does: "A próxima dessecração troca todos os modificadores e corrompe o item",
    works: isAction("bone"),
    with: "osso do Abismo",
    about: ["necromancy", "lord"],
  },
  {
    ref: "Omen of Light",
    tab: "abyss",
    group: "omens",
    does: "O próximo Orbe da Anulação só tira o modificador dessacrado",
    works: isAction("annul"),
    with: "Orbe da Anulação",
    about: ["annulled"],
  },
];

export const BENCH_OMENS: BenchOmen[] = [...ritual, ...abyss];

/** The omens that some material of this kind of item can use. */
export function omensForItem(
  item: Pick<CraftItem, "pool">,
  materials: Material[],
): BenchOmen[] {
  return BENCH_OMENS.filter(
    (omen) =>
      materials.some(omen.works) &&
      (!LORD_TAGS[omen.ref] || !(isArmour(item) || isJewel(item))),
  );
}
