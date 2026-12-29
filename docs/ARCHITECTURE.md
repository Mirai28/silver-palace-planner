# Architecture

```
data/**/*.json ─► core/data.js (fetchReader, loadData, slot resolution)
                    │
 roster entry ──► core/needs.js ──► { item: count }
 (settings)         ▲ uses levels.js (checkpoints, exp → items)
                    │
 inventory ──────► core/fulfillment.js ──► per-item rows (need/have/short/craft)
                    ▲ uses tiers.js (3:1 crafting solver), farm.js (stamina estimate from the
                      per-run amounts the player saved, see drops.js)

core/epiphanies.js, core/implements.js  gear wishlists stored on the roster entry (entry.epiphany / entry.implement) and their Hilbert's Hotel / Implement Overhaul groupings
core/trust.js  Gifts tab logic (levels, daily limits, projections); state lives in state.trust
core/state.js  localStorage + export/import      js/ui/*  render strings → panels
               (on load/import, needs.js repairState fits saved plans to the data; bump STATE_VERSION when a data change moves saved levels)
js/main.js     boot, tabs, delegated events
```

- Plain ES modules and no build step: each file in `js/` imports what it uses and exports what others need, and `index.html` loads only `js/main.js`. Data is plain JSON that `fetchReader` loads with `fetch()`, so the page needs to be served over HTTP.
- `core/` never touches the DOM, so the tests and the validator import the same files in Node (`tests/helpers.mjs` only adds a data reader).
- State changes go through `state.update(fn)`; it saves and re-renders the active tab.
- Planner settings are `from → to` pairs per upgrade; `computeNeeds` sums every step between them.
- Partial progress: `partialDefaults` / `partialSettings` / `advanceSettings` (needs.js) cost one step of a plan and then move the "from" values up while keeping the targets; `ui/partial.js` is the modal.
- Removing a character saves their current levels and epiphany / implement picks in `state.saved` (`savedEntry` / `restoreEntry` in needs.js); adding them again restores those. Motives are not saved. "Mark done" is blocked when `hasShortfall` (fulfillment.js) reports missing materials, and offers to remove the entry afterwards.
- Exp items are a *pool* (any combination covers the total); tiered materials use `solveGroup`.
- Adding a tab: write `renderX(panel)` in `js/ui/`, add a line to `TABS` in `js/main.js`.
