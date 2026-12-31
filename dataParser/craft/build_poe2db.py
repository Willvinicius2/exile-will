"""Builds renderer/public/data/craft-poe2db.json: estimated weights and essences.

Usage: python -I build_poe2db.py <clone of https://github.com/repoe-fork/poe2> <folder>

The folder has the pages of https://poe2db.tw/us/Modifiers, one per kind of
item, such as Rings.html. Run build_craft.py first.

The game files don't say how likely each modifier is. PoE2DB publishes an
estimate, under CC BY-NC-SA 3.0, so the file made here has the same license and
stays apart from the rest of the data.
"""

import html
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

DATA = Path(__file__).parents[2] / "renderer/public/data"
SIDES = {"1": "prefix", "2": "suffix"}

# the first one that has all the tags of the base is its page
PAGES = [
    *((page, {tag}) for page, tag in (
        ("Amulets", "amulet"), ("Rings", "ring"), ("Belts", "belt"), ("Quivers", "quiver"),
        ("Foci", "focus"), ("Bows", "bow"), ("Crossbows", "crossbow"), ("Wands", "wand"),
        ("Quarterstaves", "warstaff"), ("Staves", "staff"), ("Sceptres", "sceptre"),
        ("Spears", "spear"), ("Flails", "flail"), ("Talismans", "talisman"),
        ("Daggers", "dagger"), ("Claws", "claw"),
    )),
    *((f"{hands}_Hand_{page}", {tag, f"{hands.lower()}_hand_weapon"})
      for hands in ("One", "Two")
      for page, tag in (("Axes", "axe"), ("Maces", "mace"), ("Swords", "sword"))),
    ("Tower_Shields", {"shield", "str_armour"}),
    ("Crest_Shields", {"shield", "str_int_armour"}),
    ("Targes", {"shield", "str_dex_armour"}),
    ("Bucklers", {"shield", "dex_armour"}),
    *((f"{page}_{kind}", {tag, f"{kind}_armour"})
      for page, tag in (("Body_Armours", "body_armour"), ("Boots", "boots"),
                        ("Gloves", "gloves"), ("Helmets", "helmet"))
      for kind in ("str", "dex", "int", "str_dex", "str_int", "dex_int", "str_dex_int")),
    ("Ruby", {"strjewel"}), ("Emerald", {"dexjewel"}), ("Sapphire", {"intjewel"}),
    ("Diamond", {"jewel"}),
]


def text_of(markup: str) -> str:
    text = re.sub(r"<br\s*/?>", "\n", markup)
    text = html.unescape(re.sub(r"<[^>]+>", "", text)).replace("—", "-")
    return "\n".join(re.sub(r"\s+", " ", line).strip() for line in text.split("\n")).strip()


def shape(text: str) -> tuple[str, ...]:
    """The same modifier is not always written in the same order or spacing."""
    text = re.sub(r"\ban additional (\w+)", r"1 additional \1", text.lower())
    text = re.sub(r"\b1 (additional|cooldown) (\w+?)s?\b", r"1 \1 \2", text)
    return tuple(sorted(re.sub(r"[()+ ]", "", line) for line in text.split("\n")))


def read_page(path: Path) -> dict:
    found = re.search(r"new ModsView\((\{.*?\})\);", path.read_text(encoding="utf-8"), re.S)
    return json.loads(found.group(1))


def main(source: Path, folder: Path) -> None:
    craft = json.loads((DATA / "craft.json").read_text(encoding="utf-8"))
    plain = lambda text: re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", text or "")
    game_en = json.loads((source / "data/mods.json").read_text(encoding="utf-8"))
    game_pt = json.loads((source / "data/Portuguese/mods.json").read_text(encoding="utf-8"))
    portuguese = {
        shape(plain(mod["text"])): plain(game_pt[mod_id]["text"])
        for mod_id, mod in game_en.items()
        if mod["text"] and game_pt[mod_id]["text"]
    }
    known = {
        json.loads(line)["refName"]
        for line in (DATA / "en/items.ndjson").read_text(encoding="utf-8").splitlines()
    }

    by_look = defaultdict(list)
    for mod_id, mod in craft["mods"].items():
        by_look[mod["domain"], mod["gen"], mod["level"], shape(mod["en"])].append(mod_id)

    pools, domain_of = [], {}
    for pool in craft["pools"]:
        page = next((page for page, tags in PAGES if tags <= set(pool["tags"])), None)
        if "radius_jewel" in pool["tags"]:
            page = None
        if page and not (folder / f"{page}.html").exists():
            print("no page:", page)
            page = None
        pools.append(page)
        if page:
            domain_of[page] = pool["domain"]

    weights, essences, lost, untranslated = defaultdict(dict), {}, Counter(), set()
    for page, domain in sorted(domain_of.items()):
        view = read_page(folder / f"{page}.html")
        for row in view["normal"]:
            look = (domain, SIDES[row["ModGenerationTypeID"]], int(row["Level"]), shape(text_of(row["str"])))
            ids = by_look.get(look)
            if not ids:
                lost[page, text_of(row["str"])] += 1
            for mod_id in ids or ():
                weights[mod_id][page] = int(row["DropChance"])

        found = defaultdict(list)
        for row in [*view["essence"], *view["perfect_essence"], *(view.get("liquid") or [])]:
            ref, text = text_of(row["Name"]), text_of(row["str"])
            if ref not in known:
                lost["essence", ref] += 1
                continue
            in_portuguese = portuguese.get(shape(text))
            if not in_portuguese:
                untranslated.add(text)
            option = {
                "gen": SIDES[row["ModGenerationTypeID"]],
                "groups": row["ModFamilyList"],
                "level": int(row["Level"]),
                "tags": row["fossil_no"],
                "en": text,
                "pt": in_portuguese or text,
            }
            # the liquid emotions always take a modifier away
            if row.get("Removes", True):
                option["removes"] = True
            if option not in found[ref]:
                found[ref].append(option)
        essences[page] = found

    # most modifiers have one weight everywhere
    compact = {
        mod_id: next(iter(pages.values())) if len(set(pages.values())) == 1 else pages
        for mod_id, pages in sorted(weights.items())
    }
    (DATA / "craft-poe2db.json").write_text(
        json.dumps(
            {
                "source": "https://poe2db.tw",
                "license": "CC BY-NC-SA 3.0, https://creativecommons.org/licenses/by-nc-sa/3.0/",
                "changes": "weights matched to the modifiers of the game files; essences translated",
                "pools": pools,
                "weights": compact,
                "essences": essences,
            },
            ensure_ascii=False, separators=(",", ":"),
        ) + "\n",
        encoding="utf-8",
    )
    print(len(domain_of), "pages,", len(compact), "of", len(craft["mods"]), "mods with weight")
    print("without page:", [craft["pools"][i]["tags"] for i, page in enumerate(pools) if not page][:12])
    print("not matched:", sum(lost.values()), list(lost)[:15])
    print("not translated:", len(untranslated), sorted(untranslated)[:15])
    print("mods without weight:", [craft["mods"][m]["en"] for m in craft["mods"] if m not in compact][:15])


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
