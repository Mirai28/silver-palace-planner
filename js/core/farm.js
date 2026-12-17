/**
 * Rough "where do I get this and how long will it take" estimates.
 *
 * Uses data/dungeons.json (drops listed per dungeon). Crafting only goes up, so a high-tier drop
 * never covers a missing lower tier.
 * Each drop value is the average per run. This is only as good as the
 * source data - drop odds are not verified in game - so the UI labels these
 * numbers as approximate.
 */
  /** How much one unit of `slug` is worth, in the group's lowest-tier items (or exp points). */
import { compareItems } from "./data.js";
import { solveGroup } from "./tiers.js";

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
  let hi = 1;
  while (!ok(hi)) {
    hi *= 2;
    if (hi > MAX_RUNS) return null;
  }
  let lo = hi / 2; // ok(lo) is false, ok(hi) is true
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
      const stock = have.map((h, t) => h + n * (drops[group.tiers[t]] || 0));
      return solveGroup(need, stock, group.craftRatio).short.every((v) => v <= 0);
    });
  }
  // exp items are a pool (bigger books count for their exp), so compare in exp points
  const isExp = bucket.slugs.some((s) => data.items[s]?.kind.startsWith("exp-"));
  if (isExp) {
    const deficit = bucketDeficit(bucket, rows, data);
    const perRun = bucket.slugs.reduce((sum, s) => sum + (drops[s] || 0) * unitValue(s, data), 0);
    if (deficit <= 0) return 0;
    return perRun > 0 ? Math.ceil(deficit / perRun) : null;
  }
  // plain items: every missing item has to come from this dungeon
  let runs = 0;
  for (const s of bucket.slugs) {
    const short = rows[s]?.short || 0;
    if (short <= 0) continue;
    if (!(drops[s] > 0)) return null;
    runs = Math.max(runs, Math.ceil(short / drops[s]));
  }
  return runs;
}

/**
 * Cheapest stamina dungeon for a bucket, and how many runs it would take to cover what is still
 * missing. Returns null if no stamina dungeon can supply it.
 */
function bestFarm(bucket, rows, data) {
  const dungeons = new Map(); // where -> { stamina, drops: { slug: count } }
  for (const slug of bucket.slugs) {
    for (const src of data.sources[slug] || []) {
      if (!(src.stamina > 0)) continue;
      const d = dungeons.get(src.where) || { where: src.where, stamina: src.stamina, drops: {} };
      d.drops[slug] = src.count;
      dungeons.set(src.where, d);
    }
  }
  let best = null;
  for (const d of dungeons.values()) {
    const runs = runsNeeded(bucket, rows, d.drops, data);
    if (runs === null) continue;
    const totalStamina = runs * d.stamina;
    // ties (e.g. nothing missing) go to the dungeon with the most drops per stamina
    const efficiency = Object.entries(d.drops).reduce((sum, [s, c]) => sum + c * unitValue(s, data), 0) / d.stamina;
    if (!best || totalStamina < best.totalStamina || (totalStamina === best.totalStamina && efficiency > best.efficiency)) {
      best = { where: d.where, stamina: d.stamina, runs, totalStamina, efficiency };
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

/** What a bucket still lacks, in unitValue units (rows come from fulfil()). */
function bucketDeficit(bucket, rows, data) {
  return bucket.slugs.reduce((sum, s) => sum + (rows[s]?.short || 0) * unitValue(s, data), 0);
}

/** Whole days needed to spend `stamina` at `perDay` stamina a day, or null when no daily figure is set. */
function daysToFinish(stamina, perDay) {
  const per = Number(perDay);
  if (!(per > 0)) return null;
  return Math.ceil(Math.max(0, stamina) / per);
}

/** All known sources for one item, dungeons first by expected yield per stamina. */
function sourcesFor(slug, data) {
  const list = (data.sources[slug] || []).map((s) => ({ ...s }));
  const rank = (s) => (s.stamina > 0 ? s.count / s.stamina : -1);
  return list.sort((a, b) => rank(b) - rank(a));
}

export { unitValue, bestFarm, bucketsFor, bucketDeficit, daysToFinish, sourcesFor };
