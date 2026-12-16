# Contributing

## Run it locally
The page loads its data with `fetch()`, so opening `index.html` straight from disk won't work. Serve the folder instead:

```bash
npm start
```

Then open http://localhost:8000. Only Node 18+ is needed. No `npm install`, no build step.

## Before a PR
Run `npm run check` before every PR. It validates `data/` (typo'd slugs, unlisted files, unresolved costs) and runs the unit tests. CI runs the same thing.

## Add a character
1. Copy an existing file in `data/characters/` of the same rarity, e.g. `morgane.json` → `new-name.json`.
2. Edit `id` (must equal the filename), `name`, `title`, `role`, `element`, `rarity`, `materials` (enemy drop group, regional item, special item), `skills`, `nodes`.
3. Add `"new-name"` to the list in `data/characters/index.json`.
4. If the character needs materials that don't exist yet, add them to `data/materials.json` (see DATA.md).
5. Optional portrait: `assets/img/characters/new-name.png`.
6. `npm run check`.

Costs are **not** per-character: they come from the templates in `data/rules/`. Only put a `costs` block in a character file if this one character genuinely deviates.

## Add a motive
Copy a file in `data/motives/`, edit `id`, `name`, `rarity`, `role`, add it to `data/motives/index.json`. If a motive skips the final key ascension, give it a `costs.ascension` list (see the two 4★ "Resurrection"/"Burned to Cinders" motives, or DATA.md).

## The game changes a cost
Edit the template in `data/rules/` (e.g. ascension costs for 5★ characters). One edit fixes everyone.

## Add a material
Add it to `items` in `data/materials.json` with a `kind`. If it is one tier of a 3:1 chain, add it to a `group` too. Optional icon: `assets/img/items/<slug>.png`.

## Code changes
- Logic goes in `js/core/` and gets a test in `tests/`. Keep it free of DOM code.
- Every file in `js/` is an ES module. Import what you need with a relative path (`import { computeNeeds } from "./needs.js";`) and `export` what other files use. Nothing to register in `index.html`.
- UI goes in `js/ui/`. Escape every string from data with `esc()`.
- Changing the saved-state shape? Bump `STATE_VERSION` in `js/core/state.js` and extend `migrate()`.

## Data accuracy
If you confirmed or corrected something in game, say so in the PR. Unverified values are listed under "What is verified" in [DATA.md](DATA.md).
