/**
 * Per-run drop amounts. Nothing here is datamined: the player enters them through the Claim window
 * and they are saved in state.dropDefaults = { categories: { [category]: { [slot]: n } }, dungeons: { [dungeon]: { [slug]: n } } }.
 * A slot is the item's tier inside its group ("t0" = lowest tier), so one category entry covers every dungeon of
 * the category (Hero's Instinct and Guardian's Instinct are both "t0"). Exp items and weekly drops share a slot by rarity (a rarity 2 book and a rarity 2 bookmark drop the same amount). Other items outside a tier group (Ounce) use their slug.
 * A dungeon entry beats its category entry.
 */

/** Slot an item could share with other items of the same rarity: exp items (books and bookmarks) and weekly drops. */
const sharedSlot = (item) => (item?.kind.startsWith("exp-") ? `exp-r${item.rarity}` : item?.kind === "weekly" ? `weekly-r${item.rarity}` : null);

const slotKey = (slug, data, dungeon) => {
  const g = data.itemGroup[slug];
  if (g) return `t${g.tier}`;
  const shared = sharedSlot(data.items[slug]);
  // if this dungeon drops two items for the same shared slot (Vol. III and the Gold Bookmark in Case Review), each keeps its own
  const clash = shared && dungeon?.items.some((o) => o !== slug && sharedSlot(data.items[o]) === shared);
  return shared && !clash ? shared : slug;
};

/** Saved per-run drops of `dungeon` (slug -> average per run); items with no amount entered are left out. */
function dropsFor(dungeon, state, data) {
  const cat = state.dropDefaults?.categories?.[dungeon.category] || {};
  const own = state.dropDefaults?.dungeons?.[dungeon.name] || {};
  const out = {};
  for (const slug of dungeon.items) {
    const n = Number(own[slug] ?? cat[slotKey(slug, data, dungeon)] ?? cat[slug]); // cat[slug]: amounts saved before exp slots existed
    if (n > 0) out[slug] = n;
  }
  return out;
}

/** Save per-run amounts (slug -> n) as the default for one dungeon, or for its whole category (scope "category"). Call inside update(). */
function saveDropDefaults(state, dungeon, scope, amounts, data) {
  const dd = (state.dropDefaults ||= { categories: {}, dungeons: {} });
  const own = (dd.dungeons[dungeon.name] ||= {});
  const cat = dungeon.category ? (dd.categories[dungeon.category] ||= {}) : null;
  for (const [slug, n] of Object.entries(amounts)) {
    if (scope === "category" && cat) {
      const slot = slotKey(slug, data, dungeon);
      cat[slot] = n;
      if (slot !== slug) delete cat[slug]; // drop an amount saved before exp slots existed
      delete own[slug]; // this dungeon follows the category again
    } else own[slug] = n;
  }
}

export { dropsFor, saveDropDefaults };
