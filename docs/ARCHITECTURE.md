# Architecture

```
data/**/*.js ─► core/data.js (SP.defineData, loadData, slot resolution)
                    │
 roster entry ──► core/needs.js ──► { item: count }
 (settings)         ▲ uses levels.js (checkpoints, exp → items)
                    │
 inventory ──────► core/fulfillment.js ──► per-item rows (need/have/short/craft)
                    ▲ uses tiers.js (3:1 crafting solver), farm.js (stamina estimate)

core/state.js  localStorage + export/import      js/ui/*  render strings → panels
               (on load/import, needs.js repairState fits saved plans to the data; bump STATE_VERSION when a data change moves saved levels)
js/main.js     boot, tabs, delegated events
```

- No ES modules and no fetch: every file is a classic `<script>` that hangs its exports on one global, `SP`. That is what makes `index.html` work from `file://`. Data files call `SP.defineData(key, value)`; `scriptReader` loads them by injecting `<script>` tags.
- `core/` never touches the DOM, so tests and the validator load the same files into Node (`tests/helpers.mjs`).
- State changes go through `state.update(fn)`; it saves and re-renders the active tab.
- Planner settings are `from → to` pairs per upgrade; `computeNeeds` sums every step between them.
- Exp items are a *pool* (any combination covers the total); tiered materials use `solveGroup`.
- Adding a tab: write `renderX(panel)` in `js/ui/`, add a line to `TABS` in `js/main.js`.
