import test from "node:test";
import assert from "node:assert/strict";
import { loadGameData } from "./helpers.mjs";
import { checkpoints, expBetween, expToItems } from "../js/core/levels.js";
import { advanceSettings, completeSettings, computeNeeds, defaultSettings, entryWarnings, NODE_DONE, NODE_PLANNED, nodeStates, partialDefaults, partialSettings } from "../js/core/needs.js";
import { consume, fulfil } from "../js/core/fulfillment.js";
import { bestFarm, bucketsFor, candidateDungeon } from "../js/core/farm.js";
import { categoryAmount, categorySlots, clearDropDefaults, dropSource, dropsFor, followCategory, saveDropDefaults, setCategoryAmount, setDungeonAmount } from "../js/core/drops.js";
import { consumeGroup, craftUp, solveGroup } from "../js/core/tiers.js";

const data = await loadGameData();

function entry(type, ref, patch = {}) {
  const owner = (type === "character" ? data.characters : data.motives).get(ref);
  const settings = defaultSettings(type, owner, data);
  return { id: 1, type, ref, settings: { ...settings, ...patch } };
}

/* ---------- tier crafting ---------- */

test("solveGroup: spare low tiers craft up at 3:1", () => {
  // need 2 of the top tier, own 9 of the lowest -> 3 mid -> 1 top: one short
  const r = solveGroup([0, 0, 2], [9, 0, 0], 3);
  assert.deepEqual(r.short, [0, 0, 1]);
  assert.deepEqual(r.craft, [0, 3, 1]);
});

test("solveGroup: nothing to craft when stock already covers need", () => {
  const r = solveGroup([3, 2, 1], [3, 2, 1], 3);
  assert.deepEqual(r.short, [0, 0, 0]);
  assert.deepEqual(r.craft, [0, 0, 0]);
});

test("solveGroup: crafting never goes downward", () => {
  const r = solveGroup([5, 0, 0], [0, 0, 9], 3);
  assert.deepEqual(r.short, [5, 0, 0]);
});

test("solveGroup: lower-tier needs are paid before surplus is crafted", () => {
  // need 3 low + 1 mid, own 6 low: 3 pay the need, 3 craft the mid
  const r = solveGroup([3, 1, 0], [6, 0, 0], 3);
  assert.deepEqual(r.short, [0, 0, 0]);
  assert.deepEqual(r.craft, [0, 1, 0]);
});

test("consumeGroup performs the crafts then pays", () => {
  assert.deepEqual(consumeGroup([0, 0, 2], [20, 0, 0], 3), [2, 0, 0]);
  assert.deepEqual(consumeGroup([0, 1, 0], [0, 5, 0], 3), [0, 4, 0]);
});

test("craftUp crafts across multiple tiers and refuses when lower tiers are short", () => {
  assert.deepEqual(craftUp([9, 0, 0], 2, 1, 3), [0, 0, 1]);
  assert.deepEqual(craftUp([3, 2, 0], 2, 1, 3), [0, 0, 1]);
  assert.deepEqual(craftUp([0, 6, 1], 2, 2, 3), [0, 0, 3]);
  assert.equal(craftUp([8, 0, 0], 2, 1, 3), null);
  assert.equal(craftUp([0, 0, 0], 2, 1, 3), null);
  assert.equal(craftUp([3, 0, 0], 0, 1, 3), null);
  assert.equal(craftUp([3, 0, 0], 1, 0, 3), null);
});

/* ---------- levels ---------- */

test("checkpoints: characters stop at 80, motives get a final 80A", () => {
  const c = checkpoints("character", data.progression).map((x) => x.id);
  assert.deepEqual(c, ["1", "20", "20A", "30", "30A", "40", "40A", "50", "50A", "60", "60A", "70", "70A", "80"]);
  const m = checkpoints("motive", data.progression).map((x) => x.id);
  assert.equal(m.at(-1), "80A");
});

test("exp curve matches in-game values (README: 1->2 = 1000, 19->20 = 9050, 20->21 = 10000)", () => {
  const curve = data.progression.characterExp["5"];
  assert.equal(curve[0][0], 1000);
  assert.equal(curve[18][0], 9050);
  assert.equal(curve[19][0], 10000);
  assert.equal(expBetween(curve, 1, 3).exp, 1000 + 1400);
});

test("expToItems covers the exp with minimal waste", () => {
  const items = data.progression.characterExpItems; // 2000 / 5000 / 10000 / 20000
  const sum = (counts, pool = items) => Object.entries(counts).reduce((s, [k, n]) => s + n * pool.find((i) => i.item === k).exp, 0);
  assert.equal(sum(expToItems(7000, items)), 7000);
  assert.equal(sum(expToItems(6000, items)), 6000);
  assert.equal(sum(expToItems(8000, items)), 8000);
  assert.equal(sum(expToItems(326000, items)), 326000);
  const motiveItems = data.progression.motiveExpItems; // 1600 / 4000 / 8000 / 16000
  assert.equal(sum(expToItems(4800, motiveItems), motiveItems), 4800);
  const t2 = sum(expToItems(7001, items));
  assert.ok(t2 >= 7001 && t2 - 7001 < 2000);
});

/* ---------- needs, checked against values confirmed in game (data README) ---------- */

test("Morgane first ascension: 1 + 3 + 3 materials + 6,000 Ounce", () => {
  const e = entry("character", "morgane", { level: { from: "20", to: "20A" } });
  const n = computeNeeds(e, data);
  assert.equal(n["rectified-ferrugo-concentrate"], 1);
  assert.equal(n["can-conch"], 3);
  assert.equal(n["intern-maid-name-tag"], 3);
  assert.equal(n["ounce"], 6000); // ascension only: 20 -> 20A gains no levels
});

test("Skill upgrade cost: Lv1->2 = 3 materials + 3,750, Lv2->3 = 5 + 7,500", () => {
  const e = entry("character", "morgane");
  e.settings.skills["skill"] = { from: 1, to: 3 };
  const n = computeNeeds(e, data);
  assert.equal(n["victims-instinct"], 3 + 5);
  assert.equal(n["ounce"], 3750 + 7500);
});

test("skill uses the character's own special material", () => {
  const e = entry("character", "morgane");
  e.settings.skills["skill"] = { from: 5, to: 6 };
  const n = computeNeeds(e, data);
  assert.equal(n["embryo-in-a-bottle"], 1);
  assert.equal(n["everburning-chainsword"], undefined);
});

test("stat nodes are planned one by one, each with its own cost (confirmed values for Morgane)", () => {
  const states = Array(12).fill(0);
  states[0] = 1; // node #1: 2 Instinct + 4,500
  states[4] = 1; // node #5: 2 Gauntlet + 1 Embryo + 16,000
  states[11] = 2; // node #12 already unlocked: costs nothing
  const n = computeNeeds(entry("character", "morgane", { nodes: states }), data);
  assert.equal(n["victims-instinct"], 2);
  assert.equal(n["victims-gauntlet"], 2);
  assert.equal(n["embryo-in-a-bottle"], 1);
  assert.equal(n["victims-legacy"], undefined);
  assert.equal(n["ounce"], 4500 + 16000);
});

test("nodes: old { from, to } saves still load", () => {
  assert.deepEqual(nodeStates({ from: 1, to: 3 }, 4), [2, 1, 1, 0]);
});

test("nodes: no constellation data or rules remain", () => {
  assert.equal(data.rules.character.constellation, undefined);
  assert.equal(data.characters.get("morgane").constellations, undefined);
});

test("motive ascension uses its role's materials; 5-star final step needs a Gold key", () => {
  const e = entry("motive", "the-doppelganger-mystery", { level: { from: "1", to: "80A" } });
  const n = computeNeeds(e, data);
  assert.equal(n["gold-key-of-enlightenment"], 1);
  assert.equal(n["heros-instinct"], 8); // first break: 8 materials (README)
  assert.ok(n["ounce"] >= 4000);
});

test("planning nothing needs nothing", () => {
  assert.deepEqual(computeNeeds(entry("character", "morgane"), data), {});
});

test("warning when a skill target needs more ascension than the plan reaches", () => {
  const e = entry("character", "morgane", { level: { from: "1", to: "20" } });
  e.settings.skills["skill"] = { from: 1, to: 4 };
  assert.ok(entryWarnings(e, data).length > 0);
  e.settings.level.to = "80";
  assert.equal(entryWarnings(e, data).length, 0);
});

test("completeSettings moves every from up to its to", () => {
  const e = entry("character", "morgane", { level: { from: "1", to: "50" } });
  e.settings.skills["skill"] = { from: 1, to: 4 };
  const done = completeSettings(e.settings);
  assert.equal(done.level.from, "50");
  assert.equal(done.skills.skill.from, 4);
});

/* ---------- partial fulfilment ---------- */

function plannedMorgane() {
  const e = entry("character", "morgane", { level: { from: "1", to: "80" } });
  e.settings.skills["skill"] = { from: 1, to: 4 };
  e.settings.nodes = nodeStates(e.settings.nodes, e.settings.nodes.length).map((_, i) => (i < 3 ? NODE_PLANNED : 0));
  return e;
}
const sumMaps = (...maps) => maps.reduce((t, m) => { for (const [k, v] of Object.entries(m)) t[k] = (t[k] || 0) + v; return t; }, {});
const withSettings = (e, settings) => ({ ...e, settings });

test("partial: choosing nothing costs nothing and changes nothing", () => {
  const e = plannedMorgane();
  const p = partialDefaults(e.settings);
  assert.deepEqual(computeNeeds(withSettings(e, partialSettings(e.settings, p)), data), {});
  assert.deepEqual(advanceSettings(e.settings, p), e.settings);
});

test("partial: skill + node steps plus what is left add up to the whole plan", () => {
  const e = plannedMorgane();
  e.settings.level = { from: "1", to: "1" }; // level exp is rounded per range, so compare skills and nodes
  const p = partialDefaults(e.settings);
  p.skills["skill"] = 3;
  p.nodes = [0, 2];
  const step = computeNeeds(withSettings(e, partialSettings(e.settings, p)), data);
  const left = computeNeeds(withSettings(e, advanceSettings(e.settings, p)), data);
  assert.deepEqual(sumMaps(step, left), computeNeeds(e, data));
  assert.ok(Object.keys(step).length > 0);
});

test("partial: advancing keeps targets, moves current values, unlocks only the picked nodes", () => {
  const e = plannedMorgane();
  const p = partialDefaults(e.settings);
  p.level = "30A";
  p.skills["skill"] = 2;
  p.nodes = [1];
  const next = advanceSettings(e.settings, p);
  assert.deepEqual(next.level, { from: "30A", to: "80" });
  assert.deepEqual(next.skills["skill"], { from: 2, to: 4 });
  assert.deepEqual(nodeStates(next.nodes, next.nodes.length).slice(0, 3), [NODE_PLANNED, NODE_DONE, NODE_PLANNED]);
  assert.deepEqual(e.settings.level, { from: "1", to: "80" }, "the original settings are not mutated");
});

test("partial: a level step crossing an ascension costs that ascension", () => {
  const e = plannedMorgane();
  const p = partialDefaults(e.settings);
  p.level = "20A";
  const step = computeNeeds(withSettings(e, partialSettings(e.settings, p)), data);
  assert.ok(step["ounce"] > 0);
  const full = computeNeeds(e, data);
  assert.ok(step["ounce"] <= full["ounce"]); // exp books are rounded per range, so only Ounce is comparable
});

/* ---------- fulfilment ---------- */

test("fulfil: crafting a higher tier from spare lower tiers shows as covered", () => {
  const needs = { "rectified-ferrugo-concentrate": 2 };
  const rows = fulfil(needs, { "basic-ferrugo-concentrate": 18 }, data);
  assert.equal(rows["rectified-ferrugo-concentrate"].status, "full");
  assert.equal(rows["rectified-ferrugo-concentrate"].craft, 2);
  assert.equal(rows["filtered-ferrugo-concentrate"].craft, 6);
});

test("fulfil: exp items are pooled", () => {
  const ex = data.progression.characterExpItems;
  const needs = { [ex[0].item]: 5 }; // 10,000 exp as small books
  const rows = fulfil(needs, { [ex[3].item]: 1 }, data); // owns one 20,000-exp book
  assert.equal(rows[ex[0].item].status, "full");
});

test("consume pays needs and keeps the rest", () => {
  const inv = consume({ ounce: 100 }, { ounce: 250, "can-conch": 4 }, data);
  assert.equal(inv.ounce, 150);
  assert.equal(inv["can-conch"], 4);
});

test("consume: exp auto-place uses lowest tier first and refunds overshoot only in lowest tier", () => {
  const [v1, v2, , v4] = data.progression.characterExpItems.map((e) => e.item); // 2k, 5k, 10k, 20k
  // need 20k, own 9x2k (18k) + 1x20k (20k): spends all 9x2k + 1x20k (38k), refunds floor(18k / 2k) = 9x2k
  const r1 = consume({ [v4]: 1 }, { [v1]: 9, [v4]: 1 }, data);
  assert.equal(r1[v1], 9);
  assert.equal(r1[v4], 0);
  // need 2500 (e.g. 1x5k need minus... test via direct items), own 1x5k: overshoots by 2500 -> refunds 1x2k (500 left over doesn't fit)
  const r2 = consume({ [v1]: 1, [v2]: 1 }, { [v1]: 0, [v2]: 2 }, data); // need 7k, spends 2x5k=10k, overshoot 3k -> refunds 1x2k
  assert.equal(r2[v1], 1);
  assert.equal(r2[v2], 0);
});

/* ---------- farm estimates: amounts come from the player ---------- */

const stateWith = (categories = {}, dungeons = {}) => ({ dropDefaults: { categories, dungeons } });
const guardian = data.dungeons["Guardian's Resilience"];
const hero = data.dungeons["Hero's Path"];
const gTiers = data.groups["role-guardian"].tiers;
const hTiers = data.groups["role-hero"].tiers;

test("dropsFor: nothing is assumed until the player enters amounts", () => {
  assert.deepEqual(dropsFor(guardian, stateWith(), data), {});
});

test("saveDropDefaults: category scope reaches every dungeon of the category through item slots", () => {
  const s = stateWith();
  saveDropDefaults(s, guardian, "category", { [gTiers[0]]: 4 }, data);
  assert.equal(dropsFor(hero, s, data)[hTiers[0]], 4);
  assert.equal(dropsFor(guardian, s, data)[gTiers[0]], 4);
});

test("saveDropDefaults: dungeon scope overrides the category for that dungeon only", () => {
  const s = stateWith();
  saveDropDefaults(s, guardian, "category", { [gTiers[0]]: 4 }, data);
  saveDropDefaults(s, hero, "dungeon", { [hTiers[0]]: 2 }, data);
  assert.equal(dropsFor(hero, s, data)[hTiers[0]], 2);
  assert.equal(dropsFor(guardian, s, data)[gTiers[0]], 4);
  saveDropDefaults(s, hero, "category", { [hTiers[0]]: 5 }, data); // category again: Hero follows it
  assert.equal(dropsFor(hero, s, data)[hTiers[0]], 5);
});

test("bestFarm: higher-tier drops never cover a missing lower tier", () => {
  const [i1, i2, i3] = gTiers;
  const rows = fulfil({ [i1]: 82, [i2]: 12, [i3]: 4 }, { [i1]: 16, [i2]: 12, [i3]: 8 }, data);
  const s = stateWith({}, { [guardian.name]: { [i1]: 2.5, [i3]: 3 } });
  const farm = bestFarm({ slugs: gTiers, group: "role-guardian", slug: i1 }, rows, data, s);
  // 66 Instinct short; only Instinct drops (2.5/run) can pay for it: ceil(66 / 2.5) = 27 runs
  assert.equal(farm.runs, 27);
  assert.equal(farm.totalStamina, farm.runs * farm.stamina);
});

test("bestFarm: nothing missing means zero runs", () => {
  const rows = fulfil({ [gTiers[0]]: 5 }, { [gTiers[0]]: 9 }, data);
  const s = stateWith({}, { [guardian.name]: { [gTiers[0]]: 2.5 } });
  assert.equal(bestFarm({ slugs: gTiers, group: "role-guardian", slug: gTiers[0] }, rows, data, s).runs, 0);
});

test("bestFarm: no estimate until amounts are saved, but a dungeon is still offered for Claim", () => {
  const rows = fulfil({ [gTiers[0]]: 5 }, {}, data);
  const bucket = { slugs: gTiers, group: "role-guardian", slug: gTiers[0] };
  assert.equal(bestFarm(bucket, rows, data, stateWith()), null);
  assert.equal(candidateDungeon(bucket, data), "Guardian's Resilience");
});

test("bestFarm: exp pool deficit is exact and counts bigger books at their exp", () => {
  const items = data.progression.characterExpItems;
  const [small, big] = [items[items.length - 1].item, items[0].item];
  const rows = fulfil({ [small]: 10 }, {}, data);
  const bucket = { slugs: items.map((e) => e.item), slug: small };
  const dungeon = Object.values(data.dungeons).find((d) => d.stamina > 0 && d.items.includes(big));
  const s = stateWith({}, { [dungeon.name]: { [big]: 1 } });
  const f = bestFarm(bucket, rows, data, s);
  assert.ok(f.runs >= 1);
});

test("saveDropDefaults: character and motive exp items of the same rarity share a category slot", () => {
  const s = { inventory: {}, dropDefaults: { categories: {}, dungeons: {} } };
  const ct = data.dungeons["Combat Training"];
  const ma = data.dungeons["Motive Analysis"];
  saveDropDefaults(s, ct, "category", { "the-science-of-all-things-volume-i": 7 }, data);
  assert.equal(dropsFor(ma, s, data)["paper-bookmark-of-conspiracy"], 7);
  assert.equal(dropsFor(ma, s, data)["steel-bookmark-of-deceit"], undefined);
});

test("saveDropDefaults: category save keeps Ounce, and Case Review keeps same-rarity book and bookmark apart", () => {
  const s = { inventory: {}, dropDefaults: { categories: {}, dungeons: {} } };
  const fc = data.dungeons["Farewells and Cinders"];
  const ee = data.dungeons["The Eternal and the Ephemeral"];
  saveDropDefaults(s, fc, "category", { ounce: 5000, "gold-bookmark-of-simulation": 2, "the-science-of-all-things-volume-iii": 3 }, data);
  for (const d of [fc, ee]) {
    const got = dropsFor(d, s, data);
    assert.equal(got.ounce, 5000);
    assert.equal(got["gold-bookmark-of-simulation"], 2);
    assert.equal(got["the-science-of-all-things-volume-iii"], 3);
  }
});

test("saveDropDefaults: the rarity 5 weekly drop of one Case Review dungeon carries to the other", () => {
  const s = { inventory: {}, dropDefaults: { categories: {}, dungeons: {} } };
  const fc = data.dungeons["Farewells and Cinders"];
  const ee = data.dungeons["The Eternal and the Ephemeral"];
  saveDropDefaults(s, fc, "category", { "everburning-chainsword": 1 }, data);
  assert.equal(dropsFor(fc, s, data)["everburning-chainsword"], 1);
  assert.equal(dropsFor(ee, s, data)["embryo-in-a-bottle"], 1);
});

test("drop amounts tab: categorySlots lists one entry per shared slot, with every item that uses it", () => {
  const daily = categorySlots("daily-routine", data);
  const slots = Object.fromEntries(daily.map((x) => [x.slot, x.slugs]));
  assert.deepEqual(slots["exp-r2"], ["the-science-of-all-things-volume-i", "paper-bookmark-of-conspiracy"]);
  assert.ok(slots.ounce && !("exp-r1" in slots));
  const review = categorySlots("case-review", data).map((x) => x.slot);
  assert.ok(review.includes("weekly-r5") && review.includes("gold-bookmark-of-simulation") && review.includes("the-science-of-all-things-volume-iii"));
});

test("drop amounts tab: category and dungeon edits, sources, follow category and clear", () => {
  const s = { inventory: {}, dropDefaults: { categories: {}, dungeons: {} } };
  const ct = data.dungeons["Combat Training"];
  const ma = data.dungeons["Motive Analysis"];
  setCategoryAmount(s, "daily-routine", "ounce", ["ounce"], 5000);
  assert.equal(categoryAmount(s, "daily-routine", "ounce", ["ounce"]), 5000);
  assert.deepEqual(dropSource(ct, s, data, "ounce"), { value: 5000, source: "category" });
  setDungeonAmount(s, ct, "ounce", 7000);
  assert.deepEqual(dropSource(ct, s, data, "ounce"), { value: 7000, source: "own" });
  assert.deepEqual(dropSource(ma, s, data, "ounce"), { value: 5000, source: "category" }); // other dungeon still follows
  setCategoryAmount(s, "daily-routine", "ounce", ["ounce"], 6000);
  assert.equal(dropSource(ct, s, data, "ounce").value, 7000); // own amount survives a category edit
  followCategory(s, ct);
  assert.deepEqual(dropSource(ct, s, data, "ounce"), { value: 6000, source: "category" });
  setDungeonAmount(s, ct, "ounce", 1);
  setDungeonAmount(s, ct, "ounce", null); // empty field clears it and leaves no empty entry behind
  assert.equal(s.dropDefaults.dungeons["Combat Training"], undefined);
  setCategoryAmount(s, "daily-routine", "ounce", ["ounce"], null);
  assert.equal(dropSource(ct, s, data, "ounce").source, "none");
  setCategoryAmount(s, "daily-routine", "ounce", ["ounce"], 1);
  clearDropDefaults(s);
  assert.deepEqual(s.dropDefaults, { categories: {}, dungeons: {} });
});

test("drop amounts tab: an amount saved under an item name before exp slots existed still shows, and is replaced on edit", () => {
  const s = { inventory: {}, dropDefaults: { categories: { "daily-routine": { "the-science-of-all-things-volume-i": 3 } }, dungeons: {} } };
  const slugs = ["the-science-of-all-things-volume-i", "paper-bookmark-of-conspiracy"];
  assert.equal(categoryAmount(s, "daily-routine", "exp-r2", slugs), 3);
  setCategoryAmount(s, "daily-routine", "exp-r2", slugs, 4);
  assert.deepEqual(s.dropDefaults.categories["daily-routine"], { "exp-r2": 4 });
});

test("regional materials get one card per item, so each shows only its own owners", () => {
  const section = data.sections.find((s) => s.id === "regional");
  const needs = { "golden-bough-mistletoe": 93, "can-conch": 93, "recyclable-whitesand": 93 };
  const buckets = bucketsFor(section, needs, data);
  assert.deepEqual(buckets.map((b) => b.slugs.length), [1, 1, 1]);
  assert.equal(section.showWho, true);
});

/* ---------- exp cards never use Case Review ---------- */

test("exp buckets are farmed in daily dungeons, never in Case Review (3 claims a week)", () => {
  const section = data.sections.find((s) => s.id === "currency");
  const needs = { "the-science-of-all-things-volume-i": 50, "paper-bookmark-of-conspiracy": 50 };
  const rows = fulfil(needs, {}, data);
  const fc = { "the-science-of-all-things-volume-ii": 4, "steel-bookmark-of-deceit": 4, "the-science-of-all-things-volume-iii": 2, "gold-bookmark-of-simulation": 2 };
  const daily = { "exp-r2": 3 };
  const state = { inventory: {}, dropDefaults: { categories: { "daily-routine": daily }, dungeons: { "Farewells and Cinders": fc } } };
  const where = Object.fromEntries(bucketsFor(section, needs, data).map((b) => [b.title, bestFarm(b, rows, data, state)?.where]));
  assert.deepEqual(where, { "Combat Training": "Combat Training", "Motive Analysis": "Motive Analysis" });
  assert.equal(bucketsFor(section, { ounce: 100 }, data)[0].title, "Funds Gathering");
  // with only Case Review amounts saved, the exp cards have no estimate rather than a wrong one
  const only = { inventory: {}, dropDefaults: { categories: {}, dungeons: { "Farewells and Cinders": fc } } };
  for (const b of bucketsFor(section, needs, data)) assert.equal(bestFarm(b, rows, data, only), null);
});
