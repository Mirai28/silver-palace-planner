# Silver Palace Planner

https://mirai28.github.io/silver-palace-planner/

Plan your Silver Palace upgrades. Add the characters and motives you're leveling, set where they are now and where you want them, and the planner totals every material you need. It subtracts what's already in your inventory, counts 3:1 crafting between tiers, and estimates how long each material takes to farm.

Static site. No build step, no dependencies, no backend. Your roster and inventory are stored in your browser (with JSON export/import).

## AI disclaimer

This project was built entirely using Claude. Code, documentation and data handling may contain mistakes, so check important numbers in game. Bug reports and fixes are welcome.

## Farm estimates

Each dungeon card shows runs, stamina and time, for example `x25 | 750 stamina | 4 days`.

- The game's drop amounts aren't known, so farm estimates start empty. Click **Claim** on a dungeon card and enter what you got per run; after a claim with edited amounts the planner asks whether to save them for nothing, only that dungeon, or the whole category. Estimates use those saved amounts.
- Stamina regenerates 1 every 6 minutes (240 a day). Days are rounded up.
- Weekly materials assume 3 claims a week and show weeks instead.
- Each card is counted on its own, so the cards do not add up to a total schedule.

## Gifts tab

Tracks each companion's Trust: set where they are and a target level, pick the gift type, and log gifts as you give them. It enforces the daily limits (3 per companion, 12 in total, so only four companions can get all three, reset at 05:00 local time), shows gifts, days and Antique Coins to the target, and has a priority list with Quick Gift and Undo.

## Contributing

Most changes are a data-file edit. Start with [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). The data format is in [docs/DATA.md](docs/DATA.md) and the code layout is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```bash
npm run check    # validate data + run tests (Node 18+) - do this before opening a PR
```

## Fan project notice

This is an unofficial fan-made tool. It is not affiliated with or endorsed by the developers or publisher of Silver Palace. The game's names, artwork and icons belong to their respective owners.

## License

[MIT](LICENSE)
