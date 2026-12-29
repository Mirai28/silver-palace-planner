# Data format

Everything the planner knows about the game is in `data/`, as plain JSON files. The page loads them with `fetch()`, so it has to be served over HTTP (see [CONTRIBUTING.md](CONTRIBUTING.md)).

Slugs (`rectified-ferrugo-concentrate`) are the ids used everywhere; `gameId` fields keep the original numeric ids for cross-reference only.

| File | What |
|---|---|
| `materials.json` | `items` (slug → name, kind, rarity, gameId, group) and `groups` (ordered tiers that craft up at `craftRatio`:1) |
| `sections.json` | Order/titles of the material sections in the UI; which `kind`s go in each. `perItem` gives every item its own card; `showWho` adds the avatars of who needs it |
| `dungeons.json` | One entry per dungeon: optional `category`, `stamina`, and `items` (the item slugs it can drop). No amounts: the player enters per-run amounts through Claim (see `js/core/drops.js`) |
| `rules/categories.json` | Dungeon category id → display name; a dungeon's `category` must be a key here |
| `rules/progression.json` | Level cap, ascension levels, exp curves per rarity, exp items |
| `rules/character-costs.json` | Cost templates by rarity: ascension, active/passive skill steps, stat nodes (one cost list per node) |
| `rules/motive-costs.json` | Ascension template by rarity (last step = key item) |
| `gifts.json` | Gift items (name, `purple`/`gold`) and each companion's preferred gifts (shown on the Gifts tab) |
| `rules/trust.json` | Gifts tab: Trust level EXP table, gift EXP and Antique Coin prices, daily limits, reset hour, characters without Trust |
| `characters.json` | All characters in one list (one entry per character) |
| `motives.json` | All motives in one list (one entry per motive) |

## Dungeons
```jsonc
"Guardian's Resilience": {
  "category": "method-mastery",   // key of rules/categories.json; leave out for dungeons without a category
  "stamina": 30,
  "items": ["ounce", "guardians-instinct", "guardians-insight", …]   // everything it can drop, any difficulty
}
```
The game's drop amounts are not known (the datamined values did not match the live game), so no amounts are stored in the data. The player enters per-run amounts in the Claim window and chooses whether they apply to nothing, only that dungeon, or the whole category. They are saved as `dropDefaults` in the player state. Category entries are keyed by item tier (`t0` = lowest tier of the item's group) so one entry covers every dungeon of the category.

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

## Trust / gifts (`rules/trust.json`)
```jsonc
{ "levels": [{ "from": 1, "to": 2, "exp": 300 }, …],       // EXP per level step, Lv 1 → maxLevel
  "gifts": { "purple": { "name": "Purple", "rarity": 4, "exp": 100, "cost": 2000 }, "gold": { … } },
  "preferredMultiplier": 2,                                 // a preferred gift gives this many times the EXP
  "defaultMode": "preferred-purple",
  "limits": { "perCharacter": 3, "total": 12 },             // gifts per companion / across everyone, per day
  "dates": { "exp": 30, "total": 2 },                       // Trust EXP per date / dates per day across everyone
  "resetHour": 5,                                           // default local hour the daily counters roll over, used until the player sets their own (state.trust.resetTime, Data tab)
  "excluded": ["detective"] }                               // characters that have no Trust
```
Gift modes are fixed in code: `preferred-purple`, `preferred-gold`, `purple`, `gold`. `gifts.json` lists each companion's preferred gifts for display; the tracker does not infer the gift type from them, so the player picks the mode per character. Standard gifts are purple and premium gifts are gold. Dates are logged with the Date button on priority cards: a flat `dates.exp` Trust EXP each, `dates.total` a day shared by everyone (any companion, repeats allowed), no Antique Coins, and they are not part of the projections. Silvernia Ramble outings use a separate Action Point allowance and are not tracked.

The coin prices are derived from the guide's own figures (5 preferred purple = 10,000 coins; gold costs 5x purple). `resetHour` is an assumption copied from the other planner: confirm it in game.

## Implements (`implements.json`)

Gear that is farmed in the eight Implement Overhaul dungeons.

- `slots`: the four piece slots in display order (`head`, `neck`, `secondary-weapon`, `accessory`).
- `sets`: each set has an `id`, a `name`, and one piece per slot, in slot order. Piece ids must be unique across all sets, because they are the image file names: `assets/img/implements/<piece-id>.png`. Each set also has its own icon, shown in the Implement dropdown: `assets/img/implement-sets/<set-id>.png`.
- `dungeons`: each dungeon lists the set ids it drops, in display order. Every set must belong to exactly one dungeon.

`npm run validate` checks all of this.

## What is verified

Confirmed in game (covered by tests in `tests/planner.test.mjs`):
- Passive skills go Lv 0 → 1, and the step costs the same as an active skill's Lv 1 → 2 step.
- Skills max out at Lv 10.
- Every motive's last ascension (Lv 80) costs its rarity's key: Bronze for 3★, Silver for 4★, Gold for 5★. The exceptions are the 4★ motives Resurrection and Burned to Cinders, which have no key step and carry a `costs.ascension` override.

Still to verify in game:
- Stamina in `dungeons.json` is from the game; drop amounts are entered by the player, so farm estimates are only as good as what they entered.
- The Crisis Level -> difficulty unlock rule (one difficulty per level, Case Review one behind) is as reported by a player; only difficulties I-V exist in the data, so the game's difficulty VI is not modelled.

Left out on purpose: constellations and trait items are not part of the planner.
