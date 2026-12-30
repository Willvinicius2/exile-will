"""Adds the uniques that are on the trade site but not in items.ndjson.

on_trade.json has [unique, base type] pairs, in English. The names in the other
languages come from a clone of https://github.com/repoe-fork/poe2 (MIT).
Also corrects base types that were renamed in the game.

    python3 -I add_uniques.py <repoe>/data <renderer>/public/data
    node renderer/src/assets/make-index-files.mjs
"""

import json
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
HERE = Path(__file__).parent


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def names(repoe, folder, file):
    """English name -> translated name, only where there is no doubt."""
    found = {}
    english = read(repoe / file)
    translated = read(repoe / folder / file)
    for key, item in english.items():
        if item.get("release_state", "released") == "released" and key in translated:
            found.setdefault(item["name"], set()).add(translated[key]["name"])
    return {ref: n.pop() for ref, n in found.items() if ref and len(n) == 1}


def update(rows, pairs, uniques, bases):
    items = {}
    for row in rows:
        if row["namespace"] == "ITEM" and row.get("refName"):
            row["name"] = bases.get(row["refName"], row["name"])
            items.setdefault(row["refName"], row)

    known = {
        (r["refName"], r["unique"]["base"]): r
        for r in rows
        if r["namespace"] == "UNIQUE" and r.get("refName")
    }
    # entries without a name can't be found by anything
    rows = [r for r in rows if r.get("refName") and r.get("name")]
    for ref, base in pairs:
        if base not in items:
            plain = items[base.split(" ", 1)[1]]
            items[base] = {
                "name": bases[base],
                "refName": base,
                "namespace": "ITEM",
                "icon": "%NOT_FOUND%",
                "tags": ["runeforged"],
                "craftable": plain["craftable"],
                "w": plain["w"],
                "h": plain["h"],
            }
            at = max(i for i, r in enumerate(rows) if r["namespace"] == "ITEM")
            rows.insert(at + 1, items[base])
        if (ref, base) in known:
            continue
        same = [i for i, r in enumerate(rows) if r["refName"] == ref and r["namespace"] == "UNIQUE"]
        rows.insert(
            same[-1] + 1 if same else len(rows),
            {
                "name": uniques[ref],
                "refName": ref,
                "namespace": "UNIQUE",
                "unique": {"base": base},
                "icon": rows[same[0]]["icon"] if same else "%NOT_FOUND%",
                "tags": [],
                "w": items[base]["w"],
                "h": items[base]["h"],
            },
        )
        known[ref, base] = rows[-1]
    return rows


def main():
    repoe, public = Path(sys.argv[1]), Path(sys.argv[2])
    pairs = read(HERE / "on_trade.json")
    for language, folder in LANGUAGES.items():
        path = public / language / "items.ndjson"
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
        before = len(rows)
        rows = update(
            rows,
            pairs,
            names(repoe, folder, "uniques.json"),
            names(repoe, folder, "base_items.json"),
        )
        path.write_text(
            "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows),
            encoding="utf-8",
        )
        print(language, before, "->", len(rows))


main()
