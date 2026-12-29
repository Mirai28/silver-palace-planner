# Silver Palace Planner

https://mirai28.github.io/silver-palace-planner/

Plan your Silver Palace upgrades. Add the characters and motives you're leveling, set where they are now and where you want them, and the planner totals every material you need. It subtracts what's already in your inventory, counts 3:1 crafting between tiers, and estimates how long each material takes to farm.

Runs entirely in your browser. Your roster and inventory are saved locally, with JSON export/import for backups.

## Features

- **Roster and targets:** set current and target levels, skills and stat nodes per character or motive. **Mark done** spends the materials and sets current to target (it needs enough in your inventory), then offers to remove the entry from the roster. **Partial** records progress on part of a plan.
- **Totals:** the Summary tab adds up what the whole roster needs, with 3:1 crafting counted. Entries can be excluded from the totals without removing them by right clicking their roster card.
- **Farm estimates:** each dungeon card shows runs, stamina and time, for example `x25 | 750 stamina | 4 days`.
- **Gear tracking:** tracks the epiphanies and implement sets you want piece by piece. Both show who still needs what.
- **Gifts:** tracks each companion's Trust with a target level, gift type and a log of gifts given. It enforces the daily limits and shows the gifts, days and Antique Coins left to the target.

### Notes on farm estimates

- The game's drop amounts aren't known, so estimates start empty. Click **Claim** on a dungeon card and enter what you got per run; if you edited the amounts, the planner asks whether to save them for nothing, only that dungeon, or the whole category.
- Stamina regenerates 1 every 6 minutes (240 a day), and days are rounded up.
- Weekly materials assume 3 claims a week and show weeks instead.
- Each card is counted on its own, so the cards do not add up to a total schedule.

### Notes on gifts

The daily limits are 3 gifts per companion and 12 in total, so only four companions can get all three. They reset at your server reset time, which you set in your local time on the Data tab. The tab also has a priority list with Quick Gift and Undo.

## Contributing

Most changes are a data-file edit. Start with [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). The data format is in [docs/DATA.md](docs/DATA.md) and the code layout is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```bash
npm run check    # validate data + run tests (Node 18+) - do this before opening a PR
```

## AI disclaimer

This project was built entirely using Claude. Code, documentation and data handling may contain mistakes, so check important numbers in game. Bug reports and fixes are welcome.

## Fan project notice

This is an unofficial fan-made tool. It is not affiliated with or endorsed by the developers or publisher of Silver Palace. The game's names, artwork and icons belong to their respective owners.

## License

[MIT](LICENSE)
