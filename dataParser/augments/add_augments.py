"""Adds to items.ndjson the runes, idols and essences that are new in the game.

What they are called and what they do comes from a clone of
https://github.com/repoe-fork/poe2 (MIT). Also gives the crest shields and the
targes the runes that go on every armour, and corrects known icons.

    python3 -I add_augments.py <repoe>/data <renderer>/public/data
    node renderer/src/assets/make-index-files.mjs
"""

import json
import re
import sys
from pathlib import Path

LANGUAGES = {
    "en": "",
    "ru": "Russian",
    "cmn-Hant": "Traditional Chinese",
    "ko": "Korean",
    "ja": "Japanese",
    "de": "German",
    "es": "Spanish",
    "pt": "Portuguese",
    "fr": "French",
    "th": "Thai",
}
# new name -> the row it goes after
ESSENCES = {
    "Bloodbound Essence": "Essence of the Breach",
    "Essence of the Sanguar": "Bloodbound Essence",
}
AUGMENTS = {
    "Lesser Tempered Rune": "Lesser Iron Rune",
    "Tempered Rune": "Lesser Tempered Rune",
    "Greater Tempered Rune": "Tempered Rune",
    "Lesser Charging Rune": "Charging Rune",
    "Bat Idol": "Bear Idol",
}
MARTIAL = [
    "Bow", "Claw", "Crossbow", "Dagger", "Flail", "One Hand Axe", "One Hand Mace",
    "One Hand Sword", "Spear", "Talisman", "Two Hand Axe", "Two Hand Mace",
    "Two Hand Sword", "Warstaff",
]
# "Shield" is the tower shield
SHIELDS = ["Shield", "Buckler", "Targe", "CrestShield"]
CATEGORIES = {
    "Armour": ["Helmet", "Body Armour", "Boots", "Gloves", "Focus", *SHIELDS],
    "Martial Weapon": MARTIAL,
    "Boots": ["Boots"],
    "Sceptre": ["Sceptre"],
}
NUMBER = re.compile(r"[+]?\d+(?:\.\d+)?")
# the new "Legacy of …" have the art of the others
LEGACY_ICON = "Legacy of Lifesprig"
NO_ICON = "%NOT_FOUND%"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def plain(text):
    """[Tag|Shown] -> Shown, [Shown] -> Shown"""
    return re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", text)


def effects(english, translated, trade_ids):
    found = []
    for category, effect in english["categories"].items():
        for i, line in enumerate(effect["stat_text"]):
            ref = NUMBER.sub("#", plain(line))
            # the trade site doesn't have the ones of the last patch
            if ref not in trade_ids:
                print("not on the trade site:", ref)
                continue
            found.append({
                "categories": CATEGORIES[category],
                "string": NUMBER.sub("#", plain(translated["categories"][category]["stat_text"][i])),
                "values": [float(n) if "." in n else int(n) for n in NUMBER.findall(plain(line))],
                "tradeId": trade_ids[ref],
                "socketBound": False,
            })
    return found


def main():
    repoe, public = Path(sys.argv[1]), Path(sys.argv[2])
    bases, augments = read(repoe / "base_items.json"), read(repoe / "augments.json")
    keys = {base["name"]: key for key, base in bases.items() if base["release_state"] == "released"}
    trade_ids = {
        stat["ref"]: stat["trade"]["ids"]["rune"]
        for stat in read_lines(public / "en/stats.ndjson")
        if "rune" in ((stat.get("trade") or {}).get("ids") or {})
    }
    icons = read(Path(__file__).parent / "icons.json")

    for language, folder in LANGUAGES.items():
        names = read(repoe / folder / "base_items.json")
        texts = read(repoe / folder / "augments.json")
        path = public / language / "items.ndjson"
        rows = read_lines(path)
        before = len(rows)
        at = {row.get("refName"): row for row in rows if row["namespace"] == "ITEM"}

        for ref, after in {**ESSENCES, **AUGMENTS}.items():
            if ref in at:
                continue
            key = keys[ref]
            row = {**at[after], "name": names[key]["name"], "refName": ref, "icon": NO_ICON}
            row.pop("tradeTag", None)
            row.pop("augment", None)
            if ref in AUGMENTS:
                row["augment"] = effects(augments[key], texts[key], trade_ids)
                if not row["augment"]:
                    del row["augment"]
                if "Rune" in ref:
                    grade = ref.split()[0].lower()
                    row["tags"] = ["rune", f"rune_{grade if grade in ('lesser', 'greater') else 'normal'}"]
            rows.insert(rows.index(at[after]) + 1, row)
            at[ref] = row

        for row in rows:
            for line in row.get("augment", ()):
                shown = ["Shield" if name == "TowerShield" else name for name in line["categories"]]
                if {"Helmet", "Focus", "Shield"} <= set(shown):
                    shown += [name for name in SHIELDS if name not in shown]
                line["categories"] = list(dict.fromkeys(shown))
            if row["namespace"] == "ITEM" and row["icon"] == NO_ICON:
                ref = row["refName"]
                if ref in icons:
                    row["icon"], tag = icons[ref]
                    row["tradeTag"] = tag
                elif ref.startswith("Legacy of "):
                    row["icon"] = at[LEGACY_ICON]["icon"]

        path.write_text(
            "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8"
        )
        print(language, before, "->", len(rows))


main()
