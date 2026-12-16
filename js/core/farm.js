/**
 * Rough "where do I get this and how long will it take" estimates.
 *
 * Uses data/sources.json (per-item list of dungeon drops and shop offers).
 * Expected drops per run = chance x count. This is only as good as the
 * source data - drop odds are not verified in game - so the UI labels these
 * numbers as approximate.
 */
(function (SP) {
  const { compareItems } = SP;
  /** How much one unit of `slug` is worth, in the group's lowest-tier items (or exp points). */
  function unitValue(slug, data) {
    const g = data.itemGroup[slug];
    if (g) return Math.pow(data.groups[g.group].craftRatio, g.tier);
    const exp = [...data.progression.characterExpItems, ...data.progression.motiveExpItems].find((e) => e.item === slug);
    return exp ? exp.exp : 1;
  }

  /**
   * Best dungeon for a set of items, and how many runs `deficit` (in unitValue
   * units) would take. Returns null if nothing in the set drops from a dungeon
   * that costs stamina.
   */
  function bestFarm(slugs, deficit, data) {
    const byDungeon = new Map(); // where -> { stamina, yield }
    for (const slug of slugs) {
      for (const src of data.sources[slug] || []) {
        if (src.type !== "dungeon" || !(src.stamina > 0)) continue;
        const entry = byDungeon.get(src.where) || { where: src.where, stamina: src.stamina, perRun: 0 };
        entry.perRun += src.chance * src.count * unitValue(slug, data);
        byDungeon.set(src.where, entry);
      }
    }
    let best = null;
    for (const d of byDungeon.values()) {
      const efficiency = d.perRun / d.stamina;
      if (!best || efficiency > best.efficiency) best = { ...d, efficiency };
    }
    if (!best) return null;
    const runs = deficit > 0 ? Math.ceil(deficit / best.perRun) : 0;
    return { where: best.where, stamina: best.stamina, runs, totalStamina: runs * best.stamina };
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
    const rank = (s) => (s.type === "dungeon" && s.stamina > 0 ? (s.chance * s.count) / s.stamina : -1);
    return list.sort((a, b) => rank(b) - rank(a));
  }

  Object.assign(SP, { unitValue, bestFarm, bucketsFor, bucketDeficit, daysToFinish, sourcesFor });
})((globalThis.SP = globalThis.SP || {}));
