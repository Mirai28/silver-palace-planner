# Data format

Everything the planner knows about the game is in `data/`, as plain JSON files. The page loads them with `fetch()`, so it has to be served over HTTP (see [CONTRIBUTING.md](CONTRIBUTING.md)).

Slugs (`rectified-ferrugo-concentrate`) are the ids used everywhere; `gameId` fields keep the original numeric ids for cross-reference only.

| File | What |
|---|---|
| `materials.json` | `items` (slug → name, kind, rarity, gameId, group) and `groups` (ordered tiers that craft up at `craftRatio`:1) |
| `sections.json` | Order/titles of the material sections in the UI; which `kind`s go in each |
| `dungeons.json` | One entry per dungeon: `stamina` and `drops` (item slug → average per run). Used for farm estimates and Claim |
| `rules/progression.json` | Level cap, ascension levels, exp curves per rarity, exp items |
| `rules/character-costs.json` | Cost templates by rarity: ascension, active/passive skill steps, stat nodes (one cost list per node) |
| `rules/motive-costs.json` | Ascension template by rarity (last step = key item) |
| `characters/<id>.json` + `index.json` | One file per character |
| `motives/<id>.json` + `index.json` | One file per motive |

## Cost lines
```jsonc
{ "item": "ounce", "count": 6000 }       // a fixed item
{ "slot": "role", "tier": 2, "count": 5 }  // whatever fills the slot for this character
```
Slots (see `SLOT_RESOLVERS` in `js/core/data.js`): `role`, `element`, `enemy` (tiered, need `tier`), `regional`, `special`. Add a slot by adding a resolver there.

## Character file
```jsonc
{
  "id": "morgane", "gameId": 1507, "name": "Morgane", "title": "Gravekeeper",
  "role": "victim", "element": "ferrugo", "rarity": 5,
  "materials": { "enemy": "enemy-…", "regional": "can-conch", "special": "embryo-in-a-bottle" },
  "skills": [{ "id": "skill", "name": "…", "type": "Skill" }, …],
  "nodes": [{ "stat": "HP %", "value": 1.6 }, … 12]
}
```
Optional `costs: { ascension, skills: {<skillId>: steps}, nodes }` replaces the template for that one character (same format as the rules files).

## Stat nodes
`nodes` in a character file lists the stat each node gives, in order. `rules/character-costs.json` has one cost list per node, in the same order (node #1 is the cheapest). Costs differ per node, so the planner lets you plan each one separately rather than as a range.

## Skill steps
`{ "to": 4, "needsAscension": 2, "cost": [...] }`. `needsAscension` drives the planner's warning when a skill target is higher than the plan's ascension.

## Material groups
```jsonc
"role-victim": { "name": "Victim Materials", "craftRatio": 3, "tiers": ["victims-instinct", "victims-insight", …] }
```
Tiers are listed lowest → highest. Crafting only goes up.

## What is verified

Confirmed in game (covered by tests in `tests/planner.test.mjs`):
- Passive skills go Lv 0 → 1, and the step costs the same as an active skill's Lv 1 → 2 step.
- Skills max out at Lv 10.
- Every motive's last ascension (Lv 80) costs its rarity's key: Bronze for 3★, Silver for 4★, Gold for 5★. The exceptions are the 4★ motives Resurrection and Burned to Cinders, which have no key step and carry a `costs.ascension` override.

Still to verify in game:
- Drop amounts and stamina in `dungeons.json` come from datamined tables, so farm estimates are approximate.

Left out on purpose: constellations and trait items are not part of the planner.
