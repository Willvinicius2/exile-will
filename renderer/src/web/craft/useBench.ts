import { computed, ComputedRef, ref, Ref, shallowRef, watch } from "vue";
import { usePoeninja } from "@/web/background/Prices";
import type { ParsedItem } from "@/parser";
import { GOOD_TIERS, isUsuallyWanted, tierNumbers, toFamilies } from "./advice";
import type {
  Bench,
  BenchItem,
  BenchMod,
  BenchPreview,
  BenchQuestion,
  BenchState,
  BenchStep,
} from "./bench";
import { ITEMS_ITERATOR } from "@/assets/data";
import {
  CraftData,
  essencesOf,
  isBorrowed,
  loadCraftData,
  weightsFor,
} from "./data";
import { canSpawn, CraftMod, familyKey, slotsOf } from "./engine";
import { whyNot } from "./item";
import {
  augmentsFor,
  BenchOmen,
  materialsFor,
  Material,
  omensForItem,
  runesFor,
  TABS,
} from "./materials";
import { nameOf, textOf } from "./show";
import { toSim } from "./sim-item";
import {
  answer,
  Change,
  enchantText,
  forecast,
  impossible,
  modsForPool,
  modText,
  Sim,
  SimMod,
  timesOf,
  use,
  whyBlocked,
  whyWaiting,
  withOmen,
  World,
} from "./simulate";
import { priceOfUse, suggest } from "./suggest";
import type { CraftWidget } from "./widget";

interface Moment {
  sim: Sim;
  history: BenchStep[];
}

const CLOSED: Record<NonNullable<Sim["closed"]>, string> = {
  corrupted: "Corrompido",
  sanctified: "Santificado",
  destroyed: "Destruído",
  unique: "Virou único",
};

/** GGG doesn't tell these rules, so the player has to know it is a guess. */
function guessesOf({ action }: Material, on: BenchOmen[]): string[] {
  if (action.do === "bone") {
    return ["Conta estimada: 2 das 3 opções são exclusivas do Abismo"];
  }
  if (action.do === "vaal") {
    return ["Conta estimada: cada resultado tem a mesma chance"];
  }
  if (action.do === "chance") {
    return [
      "O jogo não divulga a chance: aqui o único vem 1 vez em 100, e nem todo único vem deste orbe",
    ];
  }
  return on.some((omen) => omen.about.includes("boost"))
    ? ["Conta estimada: cada 1% de qualidade dá 20% a mais de chance"]
    : [];
}

/** Everything that the crafting bench needs, for the item of the player. */
export function useBench(
  item: Ref<ParsedItem | null>,
  config: CraftWidget,
): {
  bench: ComputedRef<Bench | null>;
  problem: ComputedRef<string | null>;
  isLoading: Ref<boolean>;
  /** the item after each material, the last one is now */
  sims: ComputedRef<Sim[]>;
} {
  const { findPriceByQuery, xchgRate } = usePoeninja();

  const data = shallowRef<CraftData | null>(null);
  const isLoading = ref(false);
  const loadFailed = ref(false);
  async function load() {
    if (data.value || isLoading.value) return;
    isLoading.value = true;
    loadFailed.value = false;
    try {
      data.value = await loadCraftData();
    } catch (e) {
      console.warn(e);
      loadFailed.value = true;
    } finally {
      isLoading.value = false;
    }
  }

  const start = computed(() =>
    item.value && data.value && !whyNot(item.value)
      ? toSim(item.value, data.value)
      : null,
  );
  const problem = computed(() => {
    if (!item.value) return "Item não reconhecido";
    const reason = whyNot(item.value);
    if (reason) return reason;
    if (isLoading.value) return "Abrindo os modificadores…";
    if (loadFailed.value) return "Não consegui abrir os modificadores";
    if (!start.value) return "Ainda não conheço esta base";
    return null;
  });

  /** The last one is now, the others are for the undo button. */
  const moments = shallowRef<Moment[]>([]);
  const omensOn = shallowRef<BenchOmen[]>([]);
  function reset() {
    moments.value = start.value ? [{ sim: start.value.sim, history: [] }] : [];
    omensOn.value = [];
  }
  watch(item, (value) => value && load(), { immediate: true });
  watch(start, reset, { immediate: true });

  // #region what the player wants

  const onlyGoodTiers = ref(true);
  const itemKind = computed(() => item.value?.category ?? "");
  const marked = computed(() => config.wanted[itemKind.value]);

  const pool = computed(() => start.value?.pool);
  /** "Can roll … modifiers": tag of the modifiers -> name of the rune */
  const runeOf = computed(
    () =>
      new Map(
        data.value && pool.value
          ? [...augmentsFor(pool.value, data.value.augments).values()].flatMap<
              [string, string]
            >(({ tag, ref }) => (tag ? [[tag, ref]] : []))
          : [],
      ),
  );
  const allTags = computed(() => [
    ...runeOf.value.keys(),
    ...(pool.value?.tags ?? []),
  ]);
  const mods = computed(() =>
    data.value && pool.value
      ? modsForPool(data.value.mods, { ...pool.value, tags: allTags.value })
      : [],
  );
  /** Everything the base can ever have, to number the tiers. */
  const tiers = computed(() => {
    const tags = new Set(allTags.value);
    return tierNumbers(
      mods.value.filter((mod) => canSpawn(mod, pool.value!.domain, tags)),
    );
  });
  /** What an Orb of Chance can make of the item. */
  const uniques = computed(() => {
    const ofBase = new Set<string>();
    const ofClass = new Set<string>();
    if (data.value && item.value && pool.value) {
      const { bases, pools } = data.value;
      for (const { name, unique } of ITEMS_ITERATOR('": "UNIQUE"')) {
        const base = unique?.base ?? "";
        if (base === item.value.info.refName) ofBase.add(name);
        if (pools[bases[base]]?.class === pool.value.class) ofClass.add(name);
      }
    }
    return { ofBase: [...ofBase], ofClass: [...ofClass] };
  });

  function isStarred(mod: CraftMod) {
    return marked.value
      ? marked.value.includes(familyKey(mod))
      : isUsuallyWanted(mod);
  }
  const usual = computed(
    () => new Set(mods.value.filter(isUsuallyWanted).map(familyKey)),
  );
  function toggleWanted(key: string) {
    const now = marked.value ?? [...usual.value];
    config.wanted[itemKind.value] = now.includes(key)
      ? now.filter((other) => other !== key)
      : [...now, key];
  }

  // #endregion

  /** In divines. */
  function priceOf(name: string) {
    // the exchange is read again when the rate changes
    if (!xchgRate.value) return undefined;
    if (name === "Divine Orb") return 1;
    return findPriceByQuery({ ns: "ITEM", name, variant: undefined })
      ?.primaryValue;
  }

  const estimated = computed(() =>
    data.value && pool.value ? weightsFor(data.value, pool.value) : null,
  );
  const world = computed<World>(() => ({
    mods: mods.value,
    enchants: data.value!.enchants,
    weightOf: estimated.value ?? (() => 1),
    tierOf: (mod) => tiers.value.get(mod),
    textOf,
    isWanted: (mod) =>
      isStarred(mod) &&
      (!onlyGoodTiers.value || (tiers.value.get(mod) ?? 1) <= GOOD_TIERS),
    random: Math.random,
    uniques: uniques.value,
    nameOf,
    runeOf: runeOf.value,
  }));

  const materials = computed<Material[]>(() =>
    start.value
      ? [
          ...materialsFor(
            start.value.sim.item,
            essencesOf(data.value!, pool.value!),
            mods.value,
          ),
          ...(start.value.sim.sockets
            ? runesFor(start.value.sim.item, data.value!.augments, textOf)
            : []),
        ]
      : [],
  );
  const omens = computed(() =>
    start.value ? omensForItem(start.value.sim.item, materials.value) : [],
  );
  const omensFor = (material: Material) =>
    omensOn.value.filter((omen) => omen.works(material));

  // #region actions

  function go(change: Change, step: BenchStep, isAnswer: boolean) {
    const now = moments.value.at(-1)!;
    const history = [
      ...(isAnswer ? now.history.slice(0, -1) : now.history),
      {
        ...step,
        added: [...step.added, ...change.added],
        removed: [...step.removed, ...change.removed],
      },
    ];
    // undoing an answer goes back to before the material was used
    const before = isAnswer ? moments.value.slice(0, -1) : moments.value;
    moments.value = [...before, { sim: change.sim, history }];
  }

  function useMaterial(name: string) {
    const now = moments.value.at(-1);
    const material = materials.value.find((each) => each.ref === name);
    if (!now || !material) return;
    const on = omensFor(material);
    if (whyBlocked(now.sim, material, on, world.value)) return;
    const price = priceOfUse(now.sim, material, on, priceOf);
    const step = {
      ref: name,
      omens: on.map((omen) => omen.ref),
      added: [],
      removed: [],
      price,
    };
    go(use(now.sim, material, on, world.value), step, false);
    omensOn.value = omensOn.value.filter((omen) => !on.includes(omen));
  }

  function giveAnswer(id: string) {
    const now = moments.value.at(-1);
    if (!now) return;
    const change = answer(now.sim, id, materials.value, world.value);
    if (change) go(change, now.history.at(-1)!, true);
  }

  function undo() {
    if (moments.value.length > 1) moments.value = moments.value.slice(0, -1);
  }

  function toggleOmen(name: string) {
    const omen = omens.value.find((each) => each.ref === name);
    if (!omen) return;
    omensOn.value = omensOn.value.includes(omen)
      ? omensOn.value.filter((other) => other !== omen)
      : withOmen(omensOn.value, omen);
  }

  // #endregion

  // #region what the screen shows

  function showMod(sim: Sim, mod: SimMod): BenchMod {
    return {
      id: mod.uid,
      gen: mod.gen,
      text: modText(mod),
      tier: mod.tier,
      kind: mod.kind,
      isNew: sim.fresh.includes(mod.uid),
      isWanted: Boolean(mod.source && world.value.isWanted(mod.source)),
    };
  }

  function showItem(sim: Sim): BenchItem {
    const { rarity, itemLevel, mods } = sim.item;
    const { quality } = sim;
    return {
      rarity,
      itemLevel,
      max: {
        prefix: slotsOf(sim.item, rarity, mods, "prefix"),
        suffix: slotsOf(sim.item, rarity, mods, "suffix"),
      },
      sockets: (sim.sockets?.augments ?? []).map((augment, i) =>
        augment
          ? {
              id: augment.uid,
              ref: augment.ref,
              text: textOf(augment),
              isBound: augment.bound,
              isNew: sim.fresh.includes(augment.uid),
            }
          : { id: `free${i}` },
      ),
      mods: sim.item.mods.map((mod) => showMod(sim, mod)),
      implicits: [
        ...sim.implicits.map(modText),
        ...sim.enchants.map(enchantText),
      ],
      notes: [
        ...(quality
          ? [
              `Qualidade: +${quality.amount}%${quality.label ? ` (${quality.label})` : ""}`,
            ]
          : []),
        ...sim.notes,
      ],
      closed: sim.closed && CLOSED[sim.closed],
    };
  }

  function question(sim: Sim): BenchQuestion | undefined {
    const { pending } = sim;
    if (pending?.kind === "pick") {
      return {
        kind: "pick",
        title: pending.isRune
          ? "Clique na runa do item que vai ser trocada"
          : "Clique no modificador do item que vai para a forja",
        ids: pending.ids,
      };
    }
    if (pending) {
      const side = pending.gen === "prefix" ? "prefixo" : "sufixo";
      const left = pending.next.length;
      return {
        kind: "reveal",
        title:
          `Poço das Almas: escolha 1 ${side}` +
          (left ? ` (faltam mais ${left})` : ""),
        options: pending.options.map((mod) => showMod(sim, mod)),
        canReroll: pending.canReroll,
      };
    }
  }

  /** Why turning the omen on would change nothing. */
  function whyOmenBlocked(sim: Sim, omen: BenchOmen): string | null {
    if (sim.pending) return whyWaiting(sim.pending);
    if (omen.about.includes("boost") && !sim.quality?.tag) {
      return "Precisa de qualidade de catalisador no item";
    }
    const on = withOmen(
      omensOn.value.filter((other) => other !== omen),
      omen,
    );
    let reason: string | null = null;
    for (const material of materials.value.filter(omen.works)) {
      reason = whyBlocked(
        sim,
        material,
        on.filter((each) => each.works(material)),
        world.value,
      );
      if (!reason) return null;
    }
    return reason;
  }

  const state = computed<BenchState | null>(() => {
    const now = moments.value.at(-1);
    if (!now || !start.value) return null;
    const { sim, history } = now;
    const known = history.flatMap(({ price }) => price ?? []);
    const { unknown } = start.value;
    return {
      item: showItem(sim),
      question: question(sim),
      tabs: TABS.map(({ id, label }) => ({
        id,
        label,
        materials: [
          ...materials.value
            .filter(({ tab }) => tab === id)
            .map((material) => ({
              ref: material.ref,
              kind: "use" as const,
              group: material.group,
              does: material.does,
              blocked: whyBlocked(
                sim,
                material,
                omensFor(material),
                world.value,
              ),
              price: priceOf(material.ref),
            })),
          ...omens.value
            .filter(({ tab }) => tab === id)
            .map((omen) => ({
              ref: omen.ref,
              kind: "omen" as const,
              group: omen.group,
              does: omen.does,
              blocked: whyOmenBlocked(sim, omen),
              price: priceOf(omen.ref),
              isOn: omensOn.value.includes(omen),
            })),
        ],
      })).filter((tab) => tab.materials.length),
      suggestions: suggest(
        sim,
        materials.value,
        omens.value,
        world.value,
        priceOf,
      ),
      history,
      spent: known.length
        ? known.reduce((sum, price) => sum + price, 0)
        : undefined,
      unpriced: history.length - known.length,
      note:
        (estimated.value
          ? `Chance estimada, com os pesos do poe2db.tw${
              isBorrowed(data.value!, pool.value!)
                ? " para itens parecidos com este"
                : ""
            }. O jogo não divulga as chances reais.`
          : "Chance simples: não há estimativa para este item, então todo modificador tem o mesmo peso.") +
        (unknown
          ? ` Não reconheci ${unknown} ${unknown > 1 ? "modificadores" : "modificador"} do item: a conta considera só o espaço que ocupa.`
          : ""),
    };
  });

  function preview(name: string): BenchPreview | null {
    const now = moments.value.at(-1);
    if (!now) return null;
    const last = now.history.at(-1);
    // while the player chooses, what could come is still on the screen
    const isAsking = Boolean(now.sim.pending) && last?.ref === name;
    const { sim } = isAsking ? moments.value.at(-2)! : now;
    const omen = omens.value.find((each) => each.ref === name);
    if (omen) {
      return {
        ref: name,
        does: omen.does,
        can: [],
        cannot: [],
        loses: [],
        others: [],
      };
    }
    const material = materials.value.find((each) => each.ref === name);
    if (!material) return null;
    const on = isAsking
      ? omens.value.filter((each) => last!.omens.includes(each.ref))
      : omensFor(material);
    const { isWanted, textOf } = world.value;
    const blocked = whyBlocked(sim, material, on, world.value);
    const { outcomes, wanted, losses, others } = blocked
      ? { outcomes: [], wanted: undefined, losses: [], others: [] }
      : forecast(sim, material, on, world.value);
    const price = priceOfUse(sim, material, on, priceOf);
    const times = timesOf(sim, material);

    const atRisk = losses.reduce((sum, { chance }) => sum + chance, 0);
    let warning: string | undefined;
    if (material.action.do === "vaal") {
      warning = "Depois disso o item não aceita mais craft";
    } else if (material.action.do === "architect") {
      warning = "Metade das vezes o item é destruído";
    } else if (material.action.do === "chance" && !on.length) {
      warning = "Quase sempre o item é destruído";
    } else if (
      material.action.do === "socket" &&
      material.action.augment.bound
    ) {
      warning = "Fica presa no item: não dá para trocar depois";
    } else if (losses.length && atRisk >= losses.length - 1e-9) {
      warning =
        losses.length > 1
          ? "Todos os modificadores atuais saem"
          : "O modificador atual sai";
    } else if (losses.length) {
      warning = `Um destes ${losses.length} modificadores pode sair do item`;
    }

    return {
      ref: name,
      does: [
        material.does,
        ...on.map((each) => each.does),
        ...(times > 1 ? [`Gasta ${times}, contando 1% por uso`] : []),
        ...guessesOf(material, on),
      ].join(". "),
      warning,
      wanted: outcomes.length ? wanted : undefined,
      perHit: price !== undefined && wanted ? price / wanted : undefined,
      can: toFamilies(outcomes, tiers.value),
      // the ones that the player wants come first
      cannot: impossible(sim, material, on, outcomes, world.value)
        .sort((a, b) => Number(isWanted(b.mod)) - Number(isWanted(a.mod)))
        .map(({ mod, why }) => ({
          key: familyKey(mod),
          gen: mod.gen,
          text: textOf(mod),
          why: why ?? blocked ?? "Não vem neste item agora",
        })),
      loses: losses,
      others,
      isCertain: ["socket", "masterwork", "addSocket"].includes(
        material.action.do,
      ),
    };
  }

  // #endregion

  const bench = computed<Bench | null>(() => {
    if (problem.value || !state.value) return null;
    // the same slot is asked for many times while the mouse moves
    const previews = new Map<string, BenchPreview | null>();
    return {
      state: state.value,
      preview: (name) => {
        if (!previews.has(name)) previews.set(name, preview(name));
        return previews.get(name)!;
      },
      use: useMaterial,
      toggleOmen,
      answer: giveAnswer,
      undo,
      reset,
      isStarred: (key) => (marked.value ?? [...usual.value]).includes(key),
      toggleWanted,
      isCustom: marked.value !== undefined,
      resetWanted: () => {
        Reflect.deleteProperty(config.wanted, itemKind.value);
      },
      onlyGoodTiers: onlyGoodTiers.value,
      setOnlyGoodTiers: (value) => {
        onlyGoodTiers.value = value;
      },
    };
  });

  const sims = computed(() => moments.value.map(({ sim }) => sim));
  return { bench, problem, isLoading, sims };
}
