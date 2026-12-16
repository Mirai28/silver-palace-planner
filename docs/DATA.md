# Data format

Everything the planner knows about the game is in `data/`, as `.js` files so the page works from `file://`. Each file is one call:

```js
SP.defineData("characters/morgane", { …plain JSON-style object… });
```

The key must match the path (without `.js`). Treat the body like JSON: double quotes, no trailing commas, no code. (Comments are allowed, which JSON never allowed.)

 Slugs (`rectified-ferrugo-concentrate`) are the ids used everywhere; `gameId` fields keep the original numeric ids for cross-reference only.

| File | What |
|---|---|
| `materials.js` | `items` (slug → name, kind, rarity, gameId, group) and `groups` (ordered tiers that craft up at `craftRatio`:1) |
| `sections.js` | Order/titles of the material sections in the UI; which `kind`s go in each |
| `sources.js` | Where items drop (dungeon chance × count, stamina) or are sold. Used for farm estimates only |
| `rules/progression.js` | Level cap, ascension levels, exp curves per rarity, exp items |
| `rules/character-costs.js` | Cost templates by rarity: ascension, active/passive skill steps, stat nodes (one cost list per node) |
| `rules/motive-costs.js` | Ascension template by rarity (last step = key item) |
| `characters/<id>.js` + `_index.js` | One file per character |
| `motives/<id>.js` + `_index.js` | One file per motive |

## Cost lines
```js
{ "item": "ounce", "count": 6000 }                 // a fixed item
{ "slot": "role", "tier": 2, "count": 5 }          // whatever fills the slot for this character
```
Slots (see `SLOT_RESOLVERS` in `js/core/data.js`): `role`, `element`, `enemy` (tiered, need `tier`), `regional`, `special`. Add a slot by adding a resolver there.

## Character file
```js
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
`nodes` in a character file lists the stat each node gives, in order. `rules/character-costs.js` has one cost list per node, in the same order (node #1 is the cheapest). Costs differ per node, so the planner lets you plan each one separately rather than as a range.

## Skill steps
`{ "to": 4, "needsAscension": 2, "cost": [...] }`. `needsAscension` drives the planner's warning when a skill target is higher than the plan's ascension.

## Material groups
```js
"role-victim": { "name": "Victim Materials", "craftRatio": 3, "tiers": ["victims-instinct", "victims-insight", …] }
```
Tiers are listed lowest → highest. Crafting only goes up.
