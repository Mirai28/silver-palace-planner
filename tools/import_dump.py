#!/usr/bin/env python3
"""
Regenerate the planner's data/ folder from the raw game data pack.

    python3 tools/import_dump.py <raw_pack_dir> [out_dir]

You do NOT need this for normal contributions - characters, motives and
materials are plain JSON files you can edit by hand (see docs/DATA.md).
This script exists so the first import is reproducible and so a future,
larger dump can be re-imported and diffed against what is committed.

The raw pack is the "planner_data" folder (characters.json, weapons_motives.json,
items.json, crafting_recipes.json, progression.json, item_sources.json,
dungeons.json).

What it does
  1. Turns numeric game ids into readable slugs ("Rectified Ferrugo Concentrate"
     -> rectified-ferrugo-concentrate).
  2. Builds material *groups*: ordered tiers that craft upward at 3:1
     (Instinct -> Insight -> Gauntlet -> Legacy, Basic -> Filtered -> Rectified ...).
  3. Notices that every character's costs are the same table with the role /
     element / farm materials swapped, and stores ONE template per rarity
     instead of 21 copies. Anything that does not fit the template is reported
     and written to that character's "costs" override.
  4. Writes one small file per character and per motive.
"""
import collections
import json
import os
import re
import sys

ROLES = ["hero", "guardian", "outlaw", "victim", "saviour", "witness"]
ROLE_ITEM_BASE = {r: 11400000 + (i + 1) * 1000 for i, r in enumerate(ROLES)}  # 11401000 ...
ELEMENT_FROM_CONCENTRATE = {
    "High-Temp": "ignis", "Condensate": "glacies", "Conductive": "fulmen",
    "Darkmatter": "gravitas", "Decay": "radiatio", "Essence": "alba", "Ferrugo": "ferrugo",
}
KEY_ITEMS = {11500003, 11500004, 11500005}
SPECIAL_ITEMS = {11300000}
WEEKLY_ITEMS = {11300001, 11300002}


def slugify(name):
    s = name.lower().replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


OUT_DIR = "data"


def dump(path, obj):
    """Write obj as pretty-printed JSON, with LF line endings and a trailing newline."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, indent=2, ensure_ascii=False)
        f.write("\n")


ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}

# Which Crisis Level rule each stamina dungeon follows (see data/rules/crisis.json).
# Dungeons not listed here (Mental Breakthrough, Stairway to Truth, Practice Drill) are not gated.
def dungeon_category(name):
    if name in ("Combat Training", "Motive Analysis", "Funds Gathering"):
        return "daily-routine"
    if name.startswith("Experimentum "):
        return "potential-exploration"
    if name in ("Guardian's Resilience", "Hero's Path", "Outlaw's Determination",
                "Saviour's Aid", "Victim's Decree", "Witness's Verdict"):
        return "method-mastery"
    if name in ("Farewells and Cinders", "The Eternal and the Ephemeral"):
        return "case-review"
    return None


def build_dungeons(sources_raw, by_name_id):
    """
    { name: { "category"?, "stamina", "levels": [ {slug: average drops per run} ... ] } }

    One drop table per difficulty, because lower difficulties drop different (lower-tier)
    items and the planner assumes you run the highest one your Crisis Level unlocks.
    Average = drop chance x count. levels[0] is difficulty I.
    """
    raw = {}
    for iid_s, rec in sources_raw.items():
        iid = int(iid_s)
        if iid not in by_name_id:
            continue
        for s in rec["sources"]:
            if s["source"] != "dungeon" or not s.get("chance"):
                continue
            m = re.match(r"^(.*?)(?::?\s+([IVX]+))?$", s["where"])
            name, level = m[1], ROMAN[m[2]] if m[2] else 1  # "Practice Drill" has no numeral
            stamina = s.get("stamina", 0)
            d = raw.setdefault(name, {"stamina": stamina, "levels": {}})
            if d["stamina"] != stamina:
                raise ValueError(f"{name}: stamina differs between difficulties ({d['stamina']} vs {stamina})")
            drops = d["levels"].setdefault(level, {})
            slug = by_name_id[iid]
            drops[slug] = round(drops.get(slug, 0) + s["chance"] * s["count"], 4)

    out = {}
    for name, d in raw.items():
        top = max(d["levels"])
        missing = [lv for lv in range(1, top + 1) if lv not in d["levels"]]
        if missing:
            raise ValueError(f"{name}: no drops found for difficulty {missing}")
        entry = {}
        category = dungeon_category(name)
        if category:
            entry["category"] = category
        entry["stamina"] = d["stamina"]
        entry["levels"] = [
            {k: (int(v) if v == int(v) else v) for k, v in d["levels"][lv].items()} for lv in range(1, top + 1)
        ]
        out[name] = entry
    return out


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else "data"
    global OUT_DIR
    OUT_DIR = out

    items = {i["id"]: i for i in load(f"{src}/items.json")}
    chars_raw = [c for c in load(f"{src}/characters.json") if c["skills"]]
    skipped = [c["id"] for c in load(f"{src}/characters.json") if not c["skills"]]
    # Hugin (1002) and Munin (1001) have identical kits, so the planner has one
    # entry for them: "Detective". Search still finds either name via the title.
    chars_raw = [c for c in chars_raw if c["id"] != 1002]
    for c in chars_raw:
        if c["id"] == 1001:
            c["name"], c["title"] = "Detective", "Hugin / Munin"
    weps_all = load(f"{src}/weapons_motives.json")
    # The dump lists a few motives twice under different ids with identical stats
    # (e.g. "The Lucidity Mystery"). The planner only needs one of them.
    weps_raw, seen_motives, dup_motives = [], set(), []
    for w in weps_all:
        key = (w["name"], w["rarity_stars"], w["role"])
        if key in seen_motives:
            dup_motives.append((w["id"], w["name"]))
            continue
        seen_motives.add(key)
        weps_raw.append(w)
    recipes = load(f"{src}/crafting_recipes.json")
    prog = load(f"{src}/progression.json")
    sources_raw = load(f"{src}/item_sources.json")

    # ---------------------------------------------------------------- slugs
    slug_of = {}
    used_slugs = {}

    def slug(item_id):
        if item_id in slug_of:
            return slug_of[item_id]
        name = items[item_id]["name"]
        s = slugify(name)
        if s in used_slugs and used_slugs[s] != item_id:
            s = f"{s}-{item_id}"
        used_slugs[s] = item_id
        slug_of[item_id] = s
        return s

    def item_name(item_id):
        return items[item_id]["name"]

    # -------------------------------------------------------------- collect used items
    used = set()
    for c in chars_raw:
        for a in c["ascension_costs"]:
            used.update(x["item_id"] for x in a["cost"])
        for s in c["skills"]:
            for u in s["upgrade_steps"]:
                used.update(x["item_id"] for x in u["cost"])
        for n in c["attribute_nodes"]:
            used.update(x["item_id"] for x in n["cost"])
    for w in weps_raw:
        for a in w["ascension_costs"]:
            used.update(x["item_id"] for x in a["cost"])
    for e in prog["character_exp_items"] + prog["motive_exp_items"]:
        used.add(e["item_id"])

    # --------------------------------------------------------- tier groups (3:1 chains)
    down = {}  # result id -> lower tier id, for ratio-3 single-ingredient recipes
    for r in recipes:
        if len(r["ingredients"]) == 1 and r["ingredients"][0]["count"] == 3 and r["money_cost"] == 0:
            down[r["result_id"]] = r["ingredients"][0]["item_id"]
    up = {v: k for k, v in down.items()}

    def chain_from(item_id):
        """lowest -> highest tiers reachable through 3:1 recipes containing item_id."""
        lo = item_id
        while lo in down:
            lo = down[lo]
        chain = [lo]
        while chain[-1] in up:
            chain.append(up[chain[-1]])
        return chain

    groups = {}
    item_group = {}  # item id -> (group slug, tier index)

    def add_group(gslug, name, chain_ids):
        groups[gslug] = {"name": name, "craftRatio": 3, "tiers": [slug(i) for i in chain_ids]}
        for t, i in enumerate(chain_ids):
            item_group[i] = (gslug, t)

    for role in ROLES:
        base = ROLE_ITEM_BASE[role]
        chain = [base + t for t in range(1, 5)]
        assert all(i in items for i in chain) and chain_from(chain[0]) == chain, role
        add_group(f"role-{role}", f"{role.title()} Materials", chain)

    element_groups = {}
    for i in sorted(used):
        n = items[i]["name"]
        if 11740001 <= i <= 11740007:
            full = chain_from(i)
            keep = full[: full.index(i) + 1]  # trim tiers above the highest one any cost uses
            key = n.replace("Rectified ", "").replace(" Concentrate", "")
            element = ELEMENT_FROM_CONCENTRATE[key]
            element_groups[element] = f"element-{element}"
            add_group(f"element-{element}", f"{key} Concentrate", keep)

    enemy_groups = {}
    for fam in range(1, 6):
        chain = [14000000 + r * 10000 + fam for r in (2, 3, 4, 5)]
        assert all(i in items for i in chain), fam
        assert chain_from(chain[0]) == chain, (fam, chain_from(chain[0]))
        # name the family after its first tier: "Crude Metal-Blooded Claw" -> "Metal-Blooded Claw"
        fam_name = items[chain[-1]]["name"].split(" ", 1)[1]
        gslug = "enemy-" + slugify(fam_name)
        enemy_groups[fam] = gslug
        add_group(gslug, fam_name, chain)

    # ---------------------------------------------------------- item catalogue
    def kind_of(i):
        if i == 1:
            return "currency"
        if i in item_group:
            g = item_group[i][0]
            return g.split("-")[0]
        if i in KEY_ITEMS:
            return "key"
        if i in SPECIAL_ITEMS:
            return "special"
        if i in WEEKLY_ITEMS:
            return "weekly"
        if 41030001 <= i <= 41030004:
            return "regional"
        if i in {e["item_id"] for e in prog["character_exp_items"]}:
            return "exp-character"
        if i in {e["item_id"] for e in prog["motive_exp_items"]}:
            return "exp-motive"
        return "other"

    catalogue = {}
    for i in sorted(used | set(item_group)):
        entry = {"name": item_name(i), "gameId": i, "rarity": items[i]["rarity"], "kind": kind_of(i)}
        if i in item_group:
            entry["group"] = item_group[i][0]
        catalogue[slug(i)] = entry

    # --------------------------------------------------------------- cost abstraction
    # Convert a raw cost line into either {"item": slug} or {"slot": ..}.
    def abstract(line, owner):
        i, n = line["item_id"], line["count"]
        if i in item_group:
            g, t = item_group[i]
            if g == f"role-{owner['role']}":
                return {"slot": "role", "tier": t + 1, "count": n}
            if g == owner.get("element_group"):
                return {"slot": "element", "tier": t + 1, "count": n}
            if g == owner.get("enemy_group"):
                return {"slot": "enemy", "tier": t + 1, "count": n}
            return {"item": slug(i), "count": n, "_unexpected": True}
        if i == owner.get("regional"):
            return {"slot": "regional", "count": n}
        if i == owner.get("special"):
            return {"slot": "special", "count": n}
        return {"item": slug(i), "count": n}

    def abstract_cost(cost, owner):
        return [abstract(x, owner) for x in cost]

    # per-character owner info (what makes this character different)
    def owner_info(c):
        o = {"role": c["role"].lower()}
        elems = set()
        enemy = set()
        regional = set()
        special = set()
        for a in c["ascension_costs"]:
            for x in a["cost"]:
                i = x["item_id"]
                if 11740001 <= i <= 11740007:
                    elems.add(i)
                elif 14020001 <= i <= 14050005:
                    enemy.add(i % 10)
                elif 41030001 <= i <= 41030004:
                    regional.add(i)
        for s in c["skills"]:
            for u in s["upgrade_steps"]:
                for x in u["cost"]:
                    if x["item_id"] in (11300001, 11300002):
                        special.add(x["item_id"])
        assert len(elems) == 1 and len(enemy) == 1 and len(regional) == 1 and len(special) == 1, (c["name"], elems, enemy, regional, special)
        (e,), (f,), (r,), (sp,) = elems, enemy, regional, special
        o["element_group"] = item_group[e][0]
        o["enemy_group"] = enemy_groups[f]
        o["regional"] = r
        o["special"] = sp
        return o

    owners = {c["id"]: owner_info(c) for c in chars_raw}

    # ---------------------------------------------------- character templates by rarity
    def char_template(c):
        o = owners[c["id"]]
        t = {
            "ascension": [abstract_cost(a["cost"], o) for a in c["ascension_costs"] if a["cost"]],
            "skills": {},
            "nodes": [abstract_cost(n["cost"], o) for n in c["attribute_nodes"]],
        }
        for s in c["skills"]:
            t["skills"][s["type"]] = [
                {"to": u["to_skill_level"], "needsAscension": u["requires_potential_break_level"],
                 "cost": abstract_cost(u["cost"], o)}
                for u in s["upgrade_steps"]
            ]
        return t

    templates = {}
    deviants = []
    for c in chars_raw:
        r = str(c["rarity_stars"])
        t = char_template(c)
        if r not in templates:
            templates[r] = t
        elif templates[r] != t:
            deviants.append(c["name"])
    # skills of the four active types are identical -> collapse to "active"
    char_rules = {"ascension": {}, "skills": {}, "nodes": {}}
    for r, t in templates.items():
        char_rules["ascension"][r] = t["ascension"]
        char_rules["nodes"][r] = t["nodes"]
        actives = [v for k, v in t["skills"].items() if k != "Passive Skill"]
        assert all(a == actives[0] for a in actives), "active skills differ"
        char_rules["skills"][r] = {"active": actives[0], "passive": t["skills"]["Passive Skill"]}

    # ---------------------------------------------------- motive templates by rarity
    def motive_template(w):
        o = {"role": w["role"].lower()}
        steps = []
        for a in w["ascension_costs"]:
            steps.append(abstract_cost(a["cost"], o))
        while steps and steps[-1] == []:
            steps.pop()
        return steps

    motive_rules = {}
    motive_dev = []
    for w in weps_raw:
        r = str(w["rarity_stars"])
        t = motive_template(w)
        if r not in motive_rules:
            motive_rules[r] = t
        elif motive_rules[r] != t:
            motive_dev.append((w["name"], len(t)))

    # ----------------------------------------------------------- write characters
    char_index = []
    for c in sorted(chars_raw, key=lambda x: (-x["rarity_stars"], x["name"], x["id"])):
        o = owners[c["id"]]
        cid = slugify(c["name"]) if sum(1 for x in chars_raw if x["name"] == c["name"]) == 1 else f"{slugify(c['name'])}-{slugify(c['title'])}"
        rec = {
            "id": cid,
            "gameId": c["id"],
            "name": c["name"],
            "title": c["title"],
            "role": o["role"],
            "element": c["element"].lower(),
            "rarity": c["rarity_stars"],
            "materials": {
                "enemy": o["enemy_group"],
                "regional": slug(o["regional"]),
                "special": slug(o["special"]),
            },
            "skills": [{"id": slugify(s["type"]), "name": s["name"], "type": s["type"]} for s in c["skills"]],
            "nodes": [{"stat": n["attribute_name"], "value": n["value"] / 100} for n in c["attribute_nodes"]],
        }
        if c["name"] in deviants:
            rec["costs"] = char_template(c)  # explicit override, see docs/DATA.md
        dump(f"{out}/characters/{cid}.json", rec)
        char_index.append(cid)
    dump(f"{out}/characters/index.json", char_index)

    # ------------------------------------------------------------ write motives
    mot_index = []
    for w in sorted(weps_raw, key=lambda x: (-x["rarity_stars"], x["role"], x["name"])):
        mid = slugify(w["name"])
        rec = {
            "id": mid,
            "gameId": w["id"],
            "name": w["name"],
            "rarity": w["rarity_stars"],
            "role": w["role"].lower(),
        }
        t = motive_template(w)
        if t != motive_rules[str(w["rarity_stars"])]:
            # abstract() produced {"slot": ..} only for role groups; keep the explicit override
            rec["costs"] = {"ascension": t}
        dump(f"{out}/motives/{mid}.json", rec)
        mot_index.append(mid)
    dump(f"{out}/motives/index.json", mot_index)

    # ----------------------------------------------------------- rules / materials
    # key items are referenced by the motive template as concrete items already.
    exp_char = [{"item": slug(e["item_id"]), "exp": int(e["desc_params"][0])} for e in prog["character_exp_items"]]
    exp_motive = [{"item": slug(e["item_id"]), "exp": int(e["desc_params"][0])} for e in prog["motive_exp_items"]]

    def curve(rows):
        # index 0 = level 1. [exp to reach next level, ounce]
        return [[r["exp_to_next"], r["money"]] for r in rows if r["level"] < 80]

    progression = {
        "currency": slug(1),
        "maxLevel": 80,
        "ascensionLevels": [20, 30, 40, 50, 60, 70],
        "motiveExtraAscension": {"level": 80, "note": "Final motive ascension (6->7) at level 80 uses a Key item"},
        "characterExpItems": exp_char,
        "motiveExpItems": exp_motive,
        "characterExp": {r: curve(rows) for r, rows in prog["character_level_cost_by_rarity"].items()},
        "motiveExp": {r: curve(rows) for r, rows in prog["motive_level_cost_by_rarity"].items()},
    }
    dump(f"{out}/rules/progression.json", progression)
    dump(f"{out}/rules/character-costs.json", char_rules)
    dump(f"{out}/rules/motive-costs.json", motive_rules)

    dump(f"{out}/materials.json", {"items": catalogue, "groups": groups})

    # ------------------------------------------------------------------ sources
    by_name_id = {v["gameId"]: k for k, v in catalogue.items()}
    dungeons = {
        n: {**({"category": d["category"]} if "category" in d else {}), "stamina": d["stamina"], "items": list(dict.fromkeys(k for lv in d["levels"] for k in lv))}
        for n, d in build_dungeons(sources_raw, by_name_id).items()
    }  # amounts are entered by the player (js/core/drops.js), so only the item lists are kept
    dump(f"{out}/dungeons.json", dungeons)

    # ------------------------------------------------------------------ report
    print(f"characters written : {len(char_index)} (skipped placeholder ids: {skipped})")
    print(f"motives written    : {len(mot_index)} (skipped duplicate ids: {dup_motives})")
    print(f"items / groups     : {len(catalogue)} / {len(groups)}")
    print(f"character templates: rarities {sorted(templates)}; deviants -> costs override: {deviants}")
    print(f"motive templates   : rarities {sorted(motive_rules)}; deviants -> costs override: {motive_dev}")
    unexpected = json.dumps([char_rules, motive_rules]).count("_unexpected")
    print(f"unexpected cross-group lines: {unexpected}")


if __name__ == "__main__":
    main()
