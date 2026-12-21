/**
 * Per-run drop amounts. Nothing here is datamined: the player enters them through the Claim window
 * and they are saved in state.dropDefaults = { categories: { [category]: { [slot]: n } }, dungeons: { [dungeon]: { [slug]: n } } }.
 * A slot is the item's tier inside its group ("t0" = lowest tier), so one category entry covers every dungeon of
 * the category (Hero's Instinct and Guardian's Instinct are both "t0"). Exp items and weekly drops share a slot by rarity (a rarity 2 book and a rarity 2 bookmark drop the same amount). Other items outside a tier group (Ounce) use their slug.
 * A dungeon entry beats its category entry.
 */
import { compareItems } from "./data.js";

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

/** Slugs in the same order as the Inventory tab: sections in sections.json order, then compareItems inside each. */
function sortBySection(slugs, data) {
  const sectionOf = (slug) => data.sections.findIndex((sec) => sec.kinds.includes(data.items[slug]?.kind));
  const cmp = data.sections.map((sec) => compareItems(sec, data));
  return [...slugs].sort((a, b) => {
    const sa = sectionOf(a);
    return sa - sectionOf(b) || cmp[sa](a, b);
  });
}

/** Every amount a group of dungeons can hold: [{ slot, slugs }], items sharing a slot are one entry, in Inventory-tab order. */
function slotsFor(dungeons, data) {
  const slots = new Map();
  for (const d of dungeons) {
    for (const slug of d.items) {
      const slot = slotKey(slug, data, d);
      const list = slots.get(slot) || slots.set(slot, []).get(slot);
      if (!list.includes(slug)) list.push(slug);
    }
  }
  const first = new Map(sortBySection([...slots.values()].map((l) => l[0]), data).map((slug, i) => [slug, i]));
  return [...slots].map(([slot, slugs]) => ({ slot, slugs })).sort((a, b) => first.get(a.slugs[0]) - first.get(b.slugs[0]));
}

/** Every amount a category can hold. */
function categorySlots(category, data) {
  return slotsFor(Object.values(data.dungeons).filter((d) => d.category === category), data);
}

/** The amount a category holds for a slot (or an amount saved under an item name before slots existed); undefined when none. */
function categoryAmount(state, category, slot, slugs) {
  const cat = state.dropDefaults?.categories?.[category] || {};
  return cat[slot] ?? slugs.map((s) => cat[s]).find((v) => v != null);
}

/** Where a dungeon's amount for `slug` comes from: its own entry, its category, or nothing. */
function dropSource(dungeon, state, data, slug) {
  const own = state.dropDefaults?.dungeons?.[dungeon.name]?.[slug];
  if (own != null) return { value: Number(own), source: "own" };
  const value = dropsFor(dungeon, state, data)[slug];
  return value > 0 ? { value, source: "category" } : { value: 0, source: "none" };
}

/** Set (or, with null, clear) a category's amount for a slot. Dungeons with their own amount keep it. Call inside update(). */
function setCategoryAmount(state, category, slot, slugs, n) {
  const dd = (state.dropDefaults ||= { categories: {}, dungeons: {} });
  const cat = (dd.categories[category] ||= {});
  for (const slug of slugs) if (slug !== slot) delete cat[slug];
  if (n == null) delete cat[slot];
  else cat[slot] = n;
}

/** Set (or, with null, clear so it follows its category) one dungeon's own amount for an item. Call inside update(). */
function setDungeonAmount(state, dungeon, slug, n) {
  const dd = (state.dropDefaults ||= { categories: {}, dungeons: {} });
  const own = (dd.dungeons[dungeon.name] ||= {});
  if (n == null) delete own[slug];
  else own[slug] = n;
  if (!Object.keys(own).length) delete dd.dungeons[dungeon.name];
}

/** Drop all of a dungeon's own amounts so it follows its category again. Call inside update(). */
function followCategory(state, dungeon) {
  if (state.dropDefaults?.dungeons) delete state.dropDefaults.dungeons[dungeon.name];
}

/** Forget every saved drop amount. Call inside update(). */
function clearDropDefaults(state) {
  state.dropDefaults = { categories: {}, dungeons: {} };
}

export { dropsFor, saveDropDefaults, slotKey, slotsFor, sortBySection, categorySlots, categoryAmount, dropSource, setCategoryAmount, setDungeonAmount, followCategory, clearDropDefaults };
