# Data notes

Generated from the "silver_palace_data v2 (updated, confirmed)" pack with `tools/import_dump.py` (which writes `.js` data files), then hand-maintained.

## Left out of the import
- 9 placeholder characters with no skill data (8 duplicate "Munin" test entries and a second "Cinderella" Hero variant)
- Hugin and Munin share identical data, so they are merged into one character, "Detective" (`characters/detective.js`).
- Duplicate motive ids with identical stats (one "The Lucidity Mystery").
- Character descriptions, lore, base stats and gear: not needed for planning.

## Confirmed in game
Covered by tests in `tests/planner.test.mjs`.
- Passive skills go Lv 0 → 1, and the step costs the same as an active skill's Lv 1 → 2 step.
- Skills max out at Lv 10.
- Every motive's last ascension (Lv 80) costs its rarity's key: Bronze for 3★, Silver for 4★, Gold for 5★. The exceptions are the 4★ motives Resurrection and Burned to Cinders, which have no key step and carry a `costs.ascension` override.

## Still to verify in game
- **Drop rates / stamina** in `sources.js` come from datamined tables. Farm estimates are approximate.

## Left out on purpose
- Constellations / Trait items are not part of the planner.
