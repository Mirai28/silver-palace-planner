/**
 * Rough "where do I get this and how long will it take" estimates.
 *
 * Uses the per-run amounts the player saved through Claim (core/drops.js); a dungeon with no
 * amounts entered is never suggested. Crafting only goes up, so a high-tier drop never
 * covers a missing lower tier. The UI labels these numbers as approximate.
 */
import { dropsFor } from "./drops.js";
import { compareItems } from "./data.js";
import { solveGroup } from "./tiers.js";

/** Drop averages are fractions (0.3 x 4 = 1.2), so sums like 3 x 0.7 can land a hair off. Snap to 9 decimals before comparing. */
const EPS = 1e-9;
const clean = (x) => Math.round(x * 1e9) / 1e9;
/** Math.ceil that ignores float noise: 10.000000000000002 is 10, not 11. */
const ceil = (x) => Math.ceil(clean(x));

/** How much one unit of `slug` is worth, in the group's lowest-tier items (or exp points). */
function unitValue(slug, data) {
  const g = data.itemGroup[slug];
  if (g) return Math.pow(data.groups[g.group].craftRatio, g.tier);
  const exp = [...data.progression.characterExpItems, ...data.progression.motiveExpItems].find((e) => e.item === slug);
  return exp ? exp.exp : 1;
}

/** Most runs we will search for; anything beyond this is treated as "not farmable". */
const MAX_RUNS = 100000;

/** Smallest n in [0, MAX_RUNS] with ok(n) true (ok must be monotonic), or null. */
function minRuns(ok) {
  if (ok(0)) return 0;
  let lo = 0; // ok(lo) is false
  let hi = 1;
  while (!ok(hi)) {
    if (hi >= MAX_RUNS) return null;
    lo = hi;
    hi = Math.min(hi * 2, MAX_RUNS);
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Runs of one dungeon needed to cover everything `bucket` still lacks, or null if it can't.
 * Crafting only goes UP (3 low -> 1 high); there is no deconstruct, so a high-tier drop never
 * pays for a lower tier. Tier groups are solved with solveGroup on stock + n runs of drops.
 */
function runsNeeded(bucket, rows, drops, data) {
  const first = data.itemGroup[bucket.slugs[0]];
  if (bucket.group && first) {
    const group = data.groups[bucket.group];
    const need = group.tiers.map((s) => rows[s]?.need || 0);
    const have = group.tiers.map((s) => rows[s]?.have || 0);
    if (!group.tiers.some((s) => drops[s] > 0)) return null;
    return minRuns((n) => {
      const stock = have.map((h, t) => clean(h + n * (drops[group.tiers[t]] || 0)));
      return solveGroup(need, stock, group.craftRatio).short.every((v) => v <= EPS);
    });
  }
  // exp items are a pool (bigger books count for their exp), so compare in exp points
  if (isExpBucket(bucket, data)) {
    const deficit = bucketDeficit(bucket, rows, data);
    const perRun = bucket.slugs.reduce((sum, s) => sum + (drops[s] || 0) * unitValue(s, data), 0);
    if (deficit <= 0) return 0;
    return perRun > 0 ? ceil(deficit / perRun) : null;
  }
  // plain items: every missing item has to come from this dungeon
  let runs = 0;
  for (const s of bucket.slugs) {
    const short = rows[s]?.short || 0;
    if (short <= 0) continue;
    if (!(drops[s] > 0)) return null;
    runs = Math.max(runs, ceil(short / drops[s]));
  }
  return runs;
}

/**
 * Dungeons a bucket may be farmed in. The Ounce card only uses dungeons that drop nothing but Ounce
 * (Funds Gathering), so it never shares a dungeon, name or Claim window with the exp cards.
 */
function canFarm(d, bucket, data) {
  if (!bucket.slugs.length || !bucket.slugs.every((s) => data.items[s]?.kind === "currency")) return true;
  return d.items.every((s) => data.items[s]?.kind === "currency");
}

/**
 * Cheapest stamina dungeon for a bucket, and how many runs it would take to cover what is still
 * missing, using the amounts saved in `state`. Returns null if no dungeon with saved amounts can supply it.
 * @returns {{ where: string, stamina: number, runs: number, totalStamina: number } | null}
 */
function bestFarm(bucket, rows, data, state) {
  let best = null;
  for (const d of Object.values(data.dungeons)) {
    if (!(d.stamina > 0) || !canFarm(d, bucket, data)) continue;
    const all = dropsFor(d, state, data);
    const drops = {};
    for (const slug of bucket.slugs) if (all[slug] > 0) drops[slug] = all[slug];
    if (!Object.keys(drops).length) continue;
    const runs = runsNeeded(bucket, rows, drops, data);
    if (runs === null) continue;
    const totalStamina = runs * d.stamina;
    // ties (e.g. nothing missing) go to the dungeon with the most drops per stamina
    const efficiency = Object.entries(drops).reduce((sum, [s, c]) => sum + c * unitValue(s, data), 0) / d.stamina;
    if (!best || totalStamina < best.totalStamina || (totalStamina === best.totalStamina && efficiency > best.efficiency)) {
      best = { where: d.name, stamina: d.stamina, runs, totalStamina, efficiency };
    }
  }
  if (!best) return null;
  return { where: best.where, stamina: best.stamina, runs: best.runs, totalStamina: best.totalStamina };
}

/**
 * Split one section's needed items into display buckets: one per tier group, one per exp
 * kind, and (in single-item sections) one per item. Sorted with compareItems.
 * @returns {{key:string, title:string, slugs:string[], group?:string, slug:string}[]}
 */
function bucketsFor(section, needs, data) {
  const out = new Map();
  const wanted = Object.keys(needs).filter((slug) => needs[slug] > 0 && section.kinds.includes(data.items[slug]?.kind));
  for (const slug of wanted) {
    const item = data.items[slug];
    const isExp = item.kind.startsWith("exp-");
    const key = item.group || (section.perItem ? slug : item.kind);
    if (!out.has(key)) {
      let slugs;
      let title;
      if (item.group) {
        slugs = data.groups[item.group].tiers; // show every tier, even ones not needed
        title = data.groups[item.group].name;
      } else if (isExp) {
        const list = item.kind === "exp-character" ? data.progression.characterExpItems : data.progression.motiveExpItems;
        slugs = list.map((e) => e.item);
        title = section.labels?.[item.kind] || section.title;
      } else {
        slugs = [];
        title = section.perItem ? item.name : section.labels?.[item.kind] || (section.kinds.length === 1 ? "" : section.title);
      }
      out.set(key, { key, title, slugs, group: item.group, slug });
    }
    if (!item.group && !isExp) out.get(key).slugs.push(slug);
  }
  const cmp = compareItems(section, data);
  return [...out.values()].sort((a, b) => cmp(a.slug, b.slug));
}

/** Exp items are a pool: any mix of books covers the total, so compare in exp points. */
function isExpBucket(bucket, data) {
  return bucket.slugs.some((s) => data.items[s]?.kind.startsWith("exp-"));
}

/**
 * What a bucket still lacks, in unitValue units (rows come from fulfil()).
 * For exp pools this is exact (needed exp - owned exp); the per-item `short` rounds up to whole smallest books.
 */
function bucketDeficit(bucket, rows, data) {
  if (isExpBucket(bucket, data)) {
    const net = bucket.slugs.reduce((sum, s) => sum + ((rows[s]?.need || 0) - (rows[s]?.have || 0)) * unitValue(s, data), 0);
    return Math.max(0, net);
  }
  return bucket.slugs.reduce((sum, s) => sum + (rows[s]?.short || 0) * unitValue(s, data), 0);
}

/** Whole days needed to spend `stamina` at `perDay` stamina a day, or null when no daily figure is set. */
function daysToFinish(stamina, perDay) {
  const per = Number(perDay);
  if (!(per > 0)) return null;
  return Math.ceil(Math.max(0, stamina) / per);
}

/**
 * Every dungeon that can drop `slug`, with the saved per-run amount (`count` is 0 until one is entered).
 * Dungeons by expected yield per stamina first.
 * @returns {{ where: string, stamina: number, count: number }[]}
 */
function sourcesFor(slug, data, state) {
  const list = (data.sources[slug] || []).map((d) => ({ where: d.name, stamina: d.stamina, count: dropsFor(d, state, data)[slug] || 0 }));
  const rank = (s) => (s.count > 0 && s.stamina > 0 ? s.count / s.stamina : -1);
  return list.sort((a, b) => rank(b) - rank(a));
}

/** Cheapest stamina dungeon that can drop anything in `bucket`, even with no amounts saved yet (so its card can offer Claim). */
function candidateDungeon(bucket, data) {
  let best = null;
  for (const s of bucket.slugs) for (const d of data.sources[s] || []) if (d.stamina > 0 && canFarm(d, bucket, data) && (!best || d.stamina < best.stamina)) best = d;
  return best?.name || null;
}

export { unitValue, bestFarm, bucketsFor, bucketDeficit, daysToFinish, sourcesFor, candidateDungeon };
