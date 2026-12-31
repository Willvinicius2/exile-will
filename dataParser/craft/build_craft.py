"""Builds renderer/public/data/craft.json, the modifiers each base can roll.

Usage: python build_craft.py <clone of https://github.com/repoe-fork/poe2>

The game files say which modifiers are possible, and from which item level,
but not how likely they are: every weight in them is 0 or 1.
"""

import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).parents[2] / "renderer/public/data"
OUT = DATA / "craft.json"
ITEMS = DATA / "en/items.ndjson"

ITEM_CLASSES = {
    "Ring", "Amulet", "Belt", "Body Armour", "Helmet", "Gloves", "Boots",
    "Quiver", "Focus", "Shield", "Buckler", "Targe", "Crest Shield", "Tower Shield",
    "Jewel", "Bow", "Crossbow", "Wand", "Staff", "Sceptre", "Warstaff", "Spear",
    "Flail", "Talisman", "Dagger", "Claw", "One Hand Sword", "Two Hand Sword",
    "One Hand Axe", "Two Hand Axe", "One Hand Mace", "Two Hand Mace",
}

MARTIAL = {
    "Bow", "Claw", "Crossbow", "Dagger", "Flail", "One Hand Axe", "One Hand Mace",
    "One Hand Sword", "Spear", "Talisman", "Two Hand Axe", "Two Hand Mace",
    "Two Hand Sword", "Warstaff",
}
CASTER = {"Wand", "Staff", "Sceptre"}
SHIELDS = {"Tower Shield", "Crest Shield", "Targe", "Buckler"}
ARMOUR = {"Body Armour", "Helmet", "Gloves", "Boots", "Focus", *SHIELDS}
# where the runes, soul cores and idols go, the others are the name of the class
AUGMENT_TARGETS = {
    "All": MARTIAL | CASTER | ARMOUR,
    "Armour": ARMOUR,
    "Shield": SHIELDS,
    "Buckler or Targe": {"Buckler", "Targe"},
    "Non-parrying Shields": {"Tower Shield", "Crest Shield"},
    "Martial Weapon": MARTIAL,
    "Martial Or Caster Weapon": MARTIAL | CASTER,
    "Martial Weapon Wand or Staff": MARTIAL | {"Wand", "Staff"},
    "Caster Weapon": CASTER,
    "Wand or Staff": {"Wand", "Staff"},
    "Quarterstaff": {"Warstaff"},
    "One Hand Mace or Quarterstaff": {"One Hand Mace", "Warstaff"},
    "Quarterstaff or Spear": {"Warstaff", "Spear"},
    "Crossbow Bow or Spear": {"Crossbow", "Bow", "Spear"},
    "Maces or Talisman": {"One Hand Mace", "Two Hand Mace", "Talisman"},
    "Sword": {"One Hand Sword", "Two Hand Sword"},
    "Trap": set(),
}
# "Can roll … modifiers"
ROLL_TAGS = {
    "warping_rune_add_item_tag_1": "chronomancy",
    "warping_rune_add_item_tag_2": "soul",
    "warping_rune_add_item_tag_3": "berserking",
    "warping_rune_add_item_tag_4": "marksman",
    "warping_rune_add_item_tag_5": "decay",
    "warping_rune_add_item_tag_6": "destruction",
}
# still in the game files, but nobody can get them since 1.0.0
GONE_AUGMENTS = {
    "Lesser Vision Rune", "Vision Rune", "Greater Vision Rune", "Perfect Vision Rune",
    "Legacy of Kingsguard",
}

# the game itself has these only in English
IN_PORTUGUESE = {
    "Drop Blood Ground while moving, dealing 25% of your maximum Life per second as Physical Damage":
        "Deixa chão de sangue ao se mover, que causa 25% da sua vida máxima por segundo como dano físico",
    "Minions Leech 8% of Physical Attack Damage as Life":
        "Lacaios drenam 8% do dano de ataque físico como vida",
}

# only come from the bones of Abyss and from the Bloodvials, on any kind of item
SPECIAL_DOMAINS = {"desecrated", "conquerors"}


def plain(text: str) -> str:
    """[Tag|Shown] -> Shown, [Shown] -> Shown"""
    return re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", text)


def stat_lines(texts: list) -> str:
    """One line for each stat, the game breaks the long ones in two."""
    return plain("\n".join(re.sub(r"(?<!%)\n", " ", text) for text in texts))


def read_augments(augments: dict, translated: dict, names: dict) -> dict:
    found = {}
    # the files don't say which ones are Socket-bound
    bound = {
        item["refName"]
        for item in map(json.loads, ITEMS.read_text(encoding="utf-8").splitlines())
        if any(line["socketBound"] for line in item.get("augment", ()))
    }
    for key, augment in augments.items():
        ref = names[key]["name"]
        if ref in GONE_AUGMENTS:
            continue
        effects = []
        for target, effect in augment["categories"].items():
            if not effect.get("stat_text"):
                continue
            text = translated[key]["categories"][target]["stat_text"]
            english = stat_lines(effect["stat_text"])
            tag = next((ROLL_TAGS[s["id"]] for s in effect["stats"] if s["id"] in ROLL_TAGS), None)
            effects.append({
                "classes": sorted(AUGMENT_TARGETS.get(target, {target})),
                "en": english,
                "pt": IN_PORTUGUESE.get(english) or stat_lines(text),
                **({"tag": tag} if tag else {}),
            })
        if not effects:
            print("augment without an effect:", ref)
            continue
        limit = augment.get("limit", "")
        found[ref] = {
            "kind": augment["type_id"],
            **({"limit": next((k for k in ("Ancient", "AldursLegacy") if k in limit), "one")} if limit else {}),
            **({"bound": True} if ref in bound else {}),
            "effects": effects,
        }
    return dict(sorted(found.items()))


def main(source: Path) -> None:
    def load(name: str) -> dict:
        return json.loads((source / "data" / name).read_text(encoding="utf-8"))

    mods, mods_pt = load("mods.json"), load("Portuguese/mods.json")
    found_classes = set()
    game_bases = load("base_items.json")
    bases: dict[str, tuple[bool, str, tuple[str, ...], str]] = {}
    for base in game_bases.values():
        item_class = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", base["item_class"])
        if item_class not in ITEM_CLASSES or base["domain"] not in ("item", "misc"):
            continue
        found_classes.add(item_class)
        # a few names are used twice, by the item in the game and by an unreleased one
        released = base["release_state"] == "released" and "not_for_sale" not in base["tags"]
        entry = (released, base["domain"], tuple(base["tags"]), item_class)
        if base["name"] not in bases or released and not bases[base["name"]][0]:
            bases[base["name"]] = entry
    print("item classes not in the game files:", ITEM_CLASSES - found_classes)

    augments = read_augments(load("augments.json"), load("Portuguese/augments.json"), game_bases)
    # a rune can let the item roll more
    more_tags = {
        item_class: {e["tag"] for a in augments.values() for e in a["effects"]
                     if "tag" in e and item_class in e["classes"]}
        for item_class in ITEM_CLASSES
    }

    pools = sorted({entry[1:] for entry in bases.values()})
    out_mods, enchants = {}, {}
    for mod_id, mod in mods.items():
        gen = mod["generation_type"]
        # the ones that the Orbs of Sacrifice give
        if mod_id.startswith("CorruptionUpgrade"):
            gen = "corrupted"
        if gen not in ("prefix", "suffix", "corrupted") or not mod["text"]:
            continue
        spawn = [[s["tag"], s["weight"]] for s in mod["spawn_weights"]]
        reachable = any(
            (mod["domain"] == domain or mod["domain"] in SPECIAL_DOMAINS)
            and next((w for tag, w in spawn
                      if tag in tags or tag == "breach_desecration" or tag in more_tags[item_class]), 0) > 0
            for domain, tags, item_class in pools
        )
        if not reachable:
            continue
        out = enchants if gen == "corrupted" else out_mods
        out[mod_id] = {
            "domain": mod["domain"],
            **({} if gen == "corrupted" else {"gen": gen}),
            "type": mod["type"],
            "groups": mod["groups"],
            "level": mod["required_level"],
            "tags": mod["implicit_tags"],
            "spawn": spawn,
            **({"adds": mod["adds_tags"]} if mod["adds_tags"] else {}),
            "en": plain(mod["text"]),
            "pt": plain(mods_pt[mod_id]["text"] or mod["text"]),
        }

    data = {
        "game": (source / "version.txt").read_text().strip(),
        "pools": [
            {"domain": domain, "tags": tags, "class": item_class}
            for domain, tags, item_class in pools
        ],
        "bases": {name: pools.index(entry[1:]) for name, entry in sorted(bases.items())},
        "mods": out_mods,
        "enchants": enchants,
        "augments": augments,
    }
    OUT.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(len(bases), "bases,", len(out_mods), "mods,", len(enchants), "enchants,", len(augments), "augments,", OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
