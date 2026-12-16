# Contributing

Run `npm run check` before every PR. It validates `data/` (typo'd slugs, unlisted files, unresolved costs) and runs the unit tests. CI runs the same thing.

## Add a character
1. Copy an existing file in `data/characters/` of the same rarity, e.g. `morgane.js` → `new-name.js`. Keep the first line's key in sync: `SP.defineData("characters/new-name", {`.
2. Edit `id` (must equal the filename, and the key on the first line), `name`, `title`, `role`, `element`, `rarity`, `materials` (enemy drop group, regional item, special item), `skills`, `nodes`.
3. Add `"new-name"` to the list in `data/characters/_index.js`.
4. If the character needs materials that don't exist yet, add them to `data/materials.js` (see DATA.md).
5. Optional portrait: `assets/img/characters/new-name.png`.
6. `npm run check`.

Costs are **not** per-character: they come from the templates in `data/rules/`. Only put a `costs` block in a character file if this one character genuinely deviates.

## Add a motive
Copy a file in `data/motives/`, edit `id`, `name`, `rarity`, `role`, add it to `data/motives/_index.js`. If a motive skips the final key ascension, give it a `costs.ascension` list (see the two 4★ "Resurrection"/"Burned to Cinders" motives, or DATA.md).

## The game changes a cost
Edit the template in `data/rules/` (e.g. ascension costs for 5★ characters). One edit fixes everyone.

## Add a material
Add it to `items` in `data/materials.js` with a `kind`. If it is one tier of a 3:1 chain, add it to a `group` too. Optional icon: `assets/img/items/<slug>.png`.

## Code changes
- Logic goes in `js/core/` and gets a test in `tests/`. Keep it free of DOM code.
- Scripts are plain files wrapped in `(function (SP) { … })(globalThis.SP = globalThis.SP || {})`: pull what you need from `SP` at the top, publish with `Object.assign(SP, {...})` at the bottom, and add a `<script>` tag to `index.html` (before `main.js`, after its dependencies). `npm run validate` checks the tags.
- UI goes in `js/ui/`. Escape every string from data with `esc()`.
- Changing the saved-state shape? Bump `STATE_VERSION` in `js/core/state.js` and extend `migrate()`.

## Data accuracy
If you confirmed or corrected something in game, say so in the PR. Unverified values are listed in `data/README.md`.
