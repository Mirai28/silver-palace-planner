import test from "node:test";
import assert from "node:assert/strict";
import { loadGameData } from "./helpers.mjs";
import { checkpoints, expBetween, expToItems } from "../js/core/levels.js";
import { completeSettings, computeNeeds, defaultSettings, entryWarnings, nodeStates } from "../js/core/needs.js";
import { consume, fulfil } from "../js/core/fulfillment.js";
import { consumeGroup, solveGroup } from "../js/core/tiers.js";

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
  const counts = expToItems(7000, items);
  const total = Object.entries(counts).reduce((s, [k, n]) => s + n * items.find((i) => i.item === k).exp, 0);
  assert.equal(total, 7000);
  const odd = expToItems(7001, items);
  const t2 = Object.entries(odd).reduce((s, [k, n]) => s + n * items.find((i) => i.item === k).exp, 0);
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
