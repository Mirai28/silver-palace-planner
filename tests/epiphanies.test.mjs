import test from "node:test";
import assert from "node:assert/strict";
import { loadGameData } from "./helpers.mjs";
import { hotelGroups, setEpiphany, setEpiphanyDone } from "../js/core/epiphanies.js";
import { repairState } from "../js/core/needs.js";

const data = await loadGameData();

// state.js saves to localStorage; give Node a stand-in
globalThis.localStorage = { setItem() {}, getItem: () => null };
const { exportJson, getState, importJson, setRepair } = await import("../js/core/state.js");

const char = (id, ref, epiphany, extra = {}) => ({ id, type: "character", ref, settings: {}, ...(epiphany ? { epiphany } : {}), ...extra });
const ids = (groups) => groups.map((g) => [g.id, g.cards.map((c) => c.epiphany.id)]);

/* ---------- data ---------- */

test("epiphanies.json: 29 epiphanies in 4 branches (7 / 7 / 7 / 8), unique ids", () => {
  assert.equal(data.epiphanies.size, 29);
  const count = (b) => [...data.epiphanies.values()].filter((e) => e.branch === b).length;
  assert.deepEqual(
    data.epiphanyBranches.map((b) => [b.id, b.title, count(b.id)]),
    [
      ["glory", "Tiers of Glory", 7],
      ["hardship", "Tiers of Hardship", 7],
      ["modernity", "Tiers of Modernity", 7],
      ["universal", "Universal Drops", 8],
    ],
  );
  assert.equal(data.epiphanies.get("the-barber-of-meadow").branch, "hardship");
  assert.equal(data.epiphanies.get("cinderella").branch, "glory");
  assert.equal(data.epiphanies.get("white-beast-of-the-deep").branch, "universal");
});

/* ---------- wishlist helpers ---------- */

test("setEpiphany sets, clears, and keeps 'done' only for the same epiphany", () => {
  const e = char(1, "cinderella");
  setEpiphany(e, "the-last-leaf");
  assert.deepEqual(e.epiphany, { id: "the-last-leaf", done: false });
  setEpiphanyDone(e, true);
  setEpiphany(e, "the-last-leaf");
  assert.equal(e.epiphany.done, true);
  setEpiphany(e, "the-red-shoes");
  assert.deepEqual(e.epiphany, { id: "the-red-shoes", done: false });
  setEpiphany(e, "");
  assert.equal("epiphany" in e, false);
  setEpiphanyDone(e, true); // no epiphany: nothing happens
  assert.equal("epiphany" in e, false);
});

/* ---------- Hilbert's Hotel groups ---------- */

test("hotelGroups: groups by branch in data order, only branches with something wanted", () => {
  const roster = [char(1, "cinderella", { id: "white-beast-of-the-deep" }), char(2, "rex", { id: "the-last-leaf" }), char(3, "gratia", { id: "cinderella" })];
  assert.deepEqual(ids(hotelGroups(roster, data)), [
    ["glory", ["cinderella", "the-last-leaf"]],
    ["universal", ["white-beast-of-the-deep"]],
  ]);
});

test("hotelGroups: two characters wanting the same epiphany share one card", () => {
  const roster = [char(1, "rex", { id: "the-last-leaf" }), char(2, "gratia", { id: "the-last-leaf" })];
  const [glory] = hotelGroups(roster, data);
  assert.equal(glory.cards.length, 1);
  assert.deepEqual(glory.cards[0].who.map((w) => w.owner.id), ["rex", "gratia"]);
});

test("hotelGroups: skips completed, disabled, motive and unknown entries", () => {
  const roster = [
    char(1, "rex", { id: "the-last-leaf", done: true }),
    char(2, "gratia", { id: "the-red-shoes" }, { disabled: true }),
    { id: 3, type: "motive", ref: "the-resurrection-mystery", settings: {}, epiphany: { id: "cinderella" } },
    char(4, "morgane", { id: "not-an-epiphany" }),
    char(5, "tinsley"),
  ];
  assert.deepEqual(hotelGroups(roster, data), []);
});

/* ---------- saved data ---------- */

test("repairState: unknown epiphany ids and epiphanies on motives are removed; valid ones stay", () => {
  const state = {
    roster: [
      char(1, "rex", { id: "nope", done: false }),
      char(2, "gratia", { id: "the-red-shoes", done: true }),
      { id: 3, type: "motive", ref: "the-resurrection-mystery", settings: {}, epiphany: { id: "cinderella", done: false } },
    ],
  };
  assert.equal(repairState(state, data), true);
  assert.equal("epiphany" in state.roster[0], false);
  assert.deepEqual(state.roster[1].epiphany, { id: "the-red-shoes", done: true });
  assert.equal("epiphany" in state.roster[2], false);
  assert.equal(repairState(state, data), false);
});

test("state: the epiphany wish survives export and import, and old saves without one load fine", () => {
  setRepair((s, opts) => repairState(s, data, opts));
  const saved = { version: 5, roster: [char(1, "rex", { id: "the-last-leaf", done: true }), char(2, "gratia")], inventory: {}, collapsed: [] };
  importJson(JSON.stringify(saved));
  assert.deepEqual(getState().roster[0].epiphany, { id: "the-last-leaf", done: true });
  assert.equal("epiphany" in getState().roster[1], false);
  importJson(exportJson());
  assert.deepEqual(getState().roster[0].epiphany, { id: "the-last-leaf", done: true });
});
