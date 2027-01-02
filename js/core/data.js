/**
 * Game data loading and lookup.
 *
 * Everything the planner knows about the game lives in /data as JSON. This
 * module loads it and builds the lookups the rest of the code uses. It never
 * touches the DOM, so the same code runs in the browser and in Node (tests,
 * tools/validate-data.mjs) - just pass a different `readJson`.
 */
  /** Browser reader: fetch data/<key>.json. */
function fetchReader(base = "data") {
  return async (key) => {
    const url = `${base}/${key}.json`;
    let res;
    try {
      res = await fetch(url);
    } catch {
      throw new Error(`Could not load ${url}`);
    }
    if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
    try {
      return await res.json();
    } catch {
      throw new Error(`${url} is not valid JSON`);
    }
  };
}

/**
 * Load every data file and return the lookup object ("data") that all other
 * modules take as an argument.
 */
async function loadData(readJson) {
  const [materials, dungeons, categories, sections, progression, charRules, motiveRules, trust, gifts, characterList, motiveList, epiphanyData, implementData] = await Promise.all([
    readJson("materials"),
    readJson("dungeons"),
    readJson("rules/categories"),
    readJson("sections"),
    readJson("rules/progression"),
    readJson("rules/character-costs"),
    readJson("rules/motive-costs"),
    readJson("rules/trust"),
    readJson("gifts"),
    readJson("characters"),
    readJson("motives"),
    readJson("epiphanies"),
    readJson("implements"),
  ]);

  return buildData({ materials, dungeons, categories, sections, progression, charRules, motiveRules, trust, gifts, characterList, motiveList, epiphanyData, implementData });
}

/** Pure: assemble lookups from already-parsed JSON. Exported for tests. */
function buildData({ materials, dungeons, categories, sections, progression, charRules, motiveRules, trust, gifts, characterList, motiveList, epiphanyData = { branches: [], epiphanies: [] }, implementData = { slots: [], dungeons: [], sets: [] } }) {
  const items = materials.items;
  const groups = materials.groups;

  /** item slug -> { group, tier } for every item that belongs to a tier group */
  const itemGroup = {};
  for (const [gid, g] of Object.entries(groups)) {
    g.tiers.forEach((slug, tier) => {
      itemGroup[slug] = { group: gid, tier };
    });
  }

  /** dungeon name -> { name, category?, stamina, items: [slugs it can drop] }; amounts are entered by the player, see core/drops.js */
  const dungeonList = Object.fromEntries(Object.entries(dungeons).map(([name, d]) => [name, { name, ...d }]));

  /** item slug -> every dungeon that can drop it */
  const sources = {};
  for (const d of Object.values(dungeonList)) {
    const slugs = new Set(d.items);
    for (const slug of slugs) (sources[slug] ||= []).push(d);
  }

  return {
    items,
    groups,
    itemGroup,
    dungeons: dungeonList,
    sources,
    categories,
    sections,
    progression,
    rules: { character: charRules, motive: motiveRules },
    trust,
    gifts,
    characters: new Map(characterList.map((c) => [c.id, c])),
    motives: new Map(motiveList.map((m) => [m.id, m])),
    /** Hilbert's Hotel branches in display order: [{ id, title }] */
    epiphanyBranches: epiphanyData.branches,
    /** epiphany id -> { id, name, branch }, in epiphanies.json order */
    epiphanies: new Map(epiphanyData.epiphanies.map((e) => [e.id, e])),
    /** Implement piece slots in display order: [{ id, name }] */
    implementSlots: implementData.slots,
    /** Implement Overhaul dungeons in display order: [{ id, title, sets: [set ids] }] */
    implementDungeons: implementData.dungeons,
    /** implement set id -> { id, name, dungeon (id), pieces: [{ slot, id, name }] }, in implements.json order */
    implementSets: new Map(implementData.sets.map((set) => [set.id, { ...set, dungeon: implementData.dungeons.find((d) => d.sets.includes(set.id))?.id }])),
  };
}

/**
 * Comparator for item slugs inside one UI section (Summary and Inventory share it).
 * Order: tier groups in materials.json order, with the highest tier first inside each group,
 * then by the section's kind order (Ounce, character exp, motive exp; special before keys),
 * then exp items biggest first or single-item sections high to low rarity, then by name.
 */
function compareItems(section, data) {
  const groupOrder = Object.keys(data.groups);
  const key = (slug) => {
    const g = data.itemGroup[slug];
    return g ? [groupOrder.indexOf(g.group), g.tier] : [999, 0];
  };
  const expIndex = (slug, kind) =>
    (kind === "exp-character" ? data.progression.characterExpItems : data.progression.motiveExpItems).findIndex((e) => e.item === slug);
  return (a, b) => {
    const [ga, ta] = key(a);
    const [gb, tb] = key(b);
    const A = data.items[a];
    const B = data.items[b];
    const byKind = section.kinds.indexOf(A.kind) - section.kinds.indexOf(B.kind);
    const exp = A.kind.startsWith("exp-") && A.kind === B.kind;
    const byTier = exp ? expIndex(b, B.kind) - expIndex(a, A.kind) : section.perItem ? B.rarity - A.rarity : 0;
    return ga - gb || tb - ta || byKind || byTier || A.name.localeCompare(B.name);
  };
}

function getEntity(data, type, ref) {
  if (type === "character") return data.characters.get(ref);
  if (type === "motive") return data.motives.get(ref);
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Cost templates -> concrete item costs                               */
/* ------------------------------------------------------------------ */

/**
 * A cost line in the rules files is either
 *   { "item": "ounce", "count": 6000 }                    a fixed item
 *   { "slot": "role", "tier": 2, "count": 5 }             "whatever fills this slot for the owner"
 * Slots are resolved against the character or motive that owns the cost.
 * To invent a new slot, add a resolver here and use it in the rules JSON.
 */
const SLOT_RESOLVERS = {
  role: (owner, tier, data) => data.groups[`role-${owner.role}`].tiers[tier - 1],
  element: (owner, tier, data) => data.groups[`element-${owner.element}`].tiers[tier - 1],
  enemy: (owner, tier, data) => data.groups[owner.materials.enemy].tiers[tier - 1],
  regional: (owner) => owner.materials.regional,
  special: (owner) => owner.materials.special,
};

function resolveLine(line, owner, data) {
  if (line.item) return { item: line.item, count: line.count };
  const resolver = SLOT_RESOLVERS[line.slot];
  if (!resolver) throw new Error(`Unknown cost slot "${line.slot}"`);
  const item = resolver(owner, line.tier, data);
  if (!item) throw new Error(`Slot "${line.slot}" tier ${line.tier} has no item for "${owner.id}"`);
  return { item, count: line.count };
}

function resolveCost(lines, owner, data) {
  return lines.map((l) => resolveLine(l, owner, data));
}

/** Ascension cost list (one array of lines per ascension step) for a character or motive. */
function ascensionTemplate(type, owner, data) {
  if (owner.costs?.ascension) return owner.costs.ascension;
  return type === "character" ? data.rules.character.ascension[owner.rarity] : data.rules.motive[owner.rarity];
}

/** Skill upgrade steps for one skill of a character. */
function skillSteps(owner, skill, data) {
  if (owner.costs?.skills?.[skill.id]) return owner.costs.skills[skill.id];
  const rules = data.rules.character.skills[owner.rarity];
  return skill.type === "Passive Skill" ? rules.passive : rules.active;
}

function nodeTemplate(owner, data) {
  return owner.costs?.nodes ?? data.rules.character.nodes[owner.rarity];
}

export { compareItems, fetchReader, loadData, buildData, getEntity, SLOT_RESOLVERS, resolveLine, resolveCost, ascensionTemplate, skillSteps, nodeTemplate };
