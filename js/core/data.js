/**
 * Game data loading and lookup.
 *
 * Everything the planner knows about the game lives in /data as JSON. This
 * module loads it and builds the lookups the rest of the code uses. It never
 * touches the DOM, so the same code runs in the browser and in Node (tests,
 * tools/validate-data.mjs) - just pass a different `readJson`.
 */
(function (SP) {
  /**
   * Data files are plain scripts (every .js file under data/) that call
   * SP.defineData("<path>", {...}). That is what lets the planner work when
   * index.html is opened straight from disk: <script> tags are allowed on
   * file://, fetch() of JSON is not.
   */
  const store = {};
  function defineData(key, value) {
    store[key] = value;
  }

  /** Browser reader: load data/<key>.js by injecting a <script> tag. */
  function scriptReader(base = "data") {
    return (key) =>
      new Promise((resolve, reject) => {
        if (key in store) return resolve(store[key]);
        const el = document.createElement("script");
        el.src = `${base}/${key}.js`;
        el.onload = () => (key in store ? resolve(store[key]) : reject(new Error(`${base}/${key}.js did not call SP.defineData("${key}", ...)`)));
        el.onerror = () => reject(new Error(`Could not load ${base}/${key}.js`));
        document.head.appendChild(el);
      });
  }

  /**
   * Load every data file and return the lookup object ("data") that all other
   * modules take as an argument.
   */
  async function loadData(readJson) {
    const [materials, sources, sections, progression, charRules, motiveRules, charIndex, motiveIndex] = await Promise.all([
      readJson("materials"),
      readJson("sources"),
      readJson("sections"),
      readJson("rules/progression"),
      readJson("rules/character-costs"),
      readJson("rules/motive-costs"),
      readJson("characters/_index"),
      readJson("motives/_index"),
    ]);

    const [characterList, motiveList] = await Promise.all([
      Promise.all(charIndex.map((id) => readJson(`characters/${id}`))),
      Promise.all(motiveIndex.map((id) => readJson(`motives/${id}`))),
    ]);

    return buildData({ materials, sources, sections, progression, charRules, motiveRules, characterList, motiveList });
  }

  /** Pure: assemble lookups from already-parsed JSON. Exported for tests. */
  function buildData({ materials, sources, sections, progression, charRules, motiveRules, characterList, motiveList }) {
    const items = materials.items;
    const groups = materials.groups;

    /** item slug -> { group, tier } for every item that belongs to a tier group */
    const itemGroup = {};
    for (const [gid, g] of Object.entries(groups)) {
      g.tiers.forEach((slug, tier) => {
        itemGroup[slug] = { group: gid, tier };
      });
    }

    return {
      items,
      groups,
      itemGroup,
      sources,
      sections,
      progression,
      rules: { character: charRules, motive: motiveRules },
      characters: new Map(characterList.map((c) => [c.id, c])),
      motives: new Map(motiveList.map((m) => [m.id, m])),
    };
  }

  /**
   * Comparator for item slugs inside one UI section (Summary and Inventory share it).
   * Order: tier groups in materials.js order (low tier first), then by the section's kind
   * order (Ounce, character exp, motive exp; special before keys), then exp items in
   * progression order or single-item sections low to high rarity, then by name.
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
      const byTier = exp ? expIndex(a, A.kind) - expIndex(b, B.kind) : section.perItem ? A.rarity - B.rarity : 0;
      return ga - gb || ta - tb || byKind || byTier || A.name.localeCompare(B.name);
    };
  }

  function getEntity(data, type, ref) {
    return (type === "character" ? data.characters : data.motives).get(ref);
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

  Object.assign(SP, {
    compareItems,
    defineData,
    scriptReader,
    dataStore: store,
    loadData,
    buildData,
    getEntity,
    SLOT_RESOLVERS,
    resolveLine,
    resolveCost,
    ascensionTemplate,
    skillSteps,
    nodeTemplate,
  });
})((globalThis.SP = globalThis.SP || {}));
