"""Builds renderer/public/data/craft.json, the modifiers each base can roll.

Usage: python build_craft.py <clone of https://github.com/repoe-fork/poe2>

The game files say which modifiers are possible, and from which item level,
but not how likely they are: every weight in them is 0 or 1.
"""

import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).parents[2] / "renderer/public/data/craft.json"

ITEM_CLASSES = {
    "Ring", "Amulet", "Belt", "Body Armour", "Helmet", "Gloves", "Boots",
    "Quiver", "Focus", "Shield", "Buckler", "Targe", "Crest Shield", "Tower Shield",
    "Jewel", "Bow", "Crossbow", "Wand", "Staff", "Sceptre", "Warstaff", "Spear",
    "Flail", "Talisman", "Dagger", "Claw", "One Hand Sword", "Two Hand Sword",
    "One Hand Axe", "Two Hand Axe", "One Hand Mace", "Two Hand Mace",
}

# only come from the bones of Abyss and from the Bloodvials, on any kind of item
SPECIAL_DOMAINS = {"desecrated", "conquerors"}


def plain(text: str) -> str:
    """[Tag|Shown] -> Shown, [Shown] -> Shown"""
    return re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", text)


def main(source: Path) -> None:
    def load(name: str) -> dict:
        return json.loads((source / "data" / name).read_text(encoding="utf-8"))

    mods, mods_pt = load("mods.json"), load("Portuguese/mods.json")
    found_classes = set()
    bases: dict[str, tuple[bool, str, tuple[str, ...]]] = {}
    for base in load("base_items.json").values():
        item_class = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", base["item_class"])
        if item_class not in ITEM_CLASSES or base["domain"] not in ("item", "misc"):
            continue
        found_classes.add(item_class)
        # a few names are used twice, by the item in the game and by an unreleased one
        released = base["release_state"] == "released" and "not_for_sale" not in base["tags"]
        entry = (released, base["domain"], tuple(base["tags"]))
        if base["name"] not in bases or released and not bases[base["name"]][0]:
            bases[base["name"]] = entry
    print("item classes not in the game files:", ITEM_CLASSES - found_classes)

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
            and next((w for tag, w in spawn if tag in tags or tag == "breach_desecration"), 0) > 0
            for domain, tags in pools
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
        "pools": [{"domain": domain, "tags": tags} for domain, tags in pools],
        "bases": {name: pools.index(entry[1:]) for name, entry in sorted(bases.items())},
        "mods": out_mods,
        "enchants": enchants,
    }
    OUT.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(len(bases), "bases,", len(out_mods), "mods,", len(enchants), "enchants,", OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
