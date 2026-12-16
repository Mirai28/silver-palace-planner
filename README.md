# Silver Palace Planner

A material planner for **Silver Palace**: pick characters and motives, set current → target levels and skills, pick which stat nodes to unlock, and see exactly which materials you still need, what your inventory already covers (including 3:1 crafting up the tiers), and roughly how long farming each material will take.

Static site. No build step, no dependencies, no backend. **Just open `index.html`** - it works straight from disk, no server needed. Your roster and inventory are stored in your browser (with JSON export/import).

## Run it

Open `index.html` in a browser. That's it.

Everything is a plain `<script>` file, data included, because browsers block `fetch()` of local JSON and ES modules on `file://`. Node is only needed for the optional tests and validator.

Deploy by enabling **GitHub Pages** on the repo (source: the branch root). `.github/workflows/check.yml` validates the data and runs the tests on every push and PR.

## Farm estimates

Each dungeon card shows runs, stamina and time, for example `x25 | 750 stamina | 4 days`.

- Stamina regenerates 1 every 6 minutes (240 a day). Days are rounded up.
- Weekly materials assume 3 claims a week and show weeks instead.
- Each card is counted on its own, so the cards do not add up to a total schedule.

## Repo map

```
index.html            page shell
css/                  tokens.css (colours/sizes) · base.css · components.css
js/core/              the planner logic - no DOM access, unit-tested
js/ui/                one file per tab + shared components
js/main.js            boot + event wiring; add a tab by adding one line to TABS
data/                 ALL game data as .js files  ← most contributions happen here
tests/                node:test unit tests          (npm test)
tools/validate-data.mjs   checks every data reference  (npm run validate)
tools/import_dump.py      how data/ was first generated from the raw dump
assets/img/           images: characters/, motives/, items/, frames/ (rarity frames behind item icons)
docs/                 CONTRIBUTING.md · DATA.md · ARCHITECTURE.md
```

## Contributing

Most changes are a data-file edit. Start with [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md); the data format is in [docs/DATA.md](docs/DATA.md).

```bash
npm run check    # validate data + run tests (Node 18+) - do this before opening a PR
```

## AI disclaimer

This project was built completely with AI. Code, documentation and data handling may contain mistakes, so check important numbers in game. Bug reports and fixes are welcome.

## Fan project notice

This is an unofficial fan-made tool. It is not affiliated with or endorsed by the developers or publisher of Silver Palace. The game's names, artwork and icons belong to their respective owners.
