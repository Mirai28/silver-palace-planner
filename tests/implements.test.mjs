import test from "node:test";
import assert from "node:assert/strict";
import { loadGameData } from "./helpers.mjs";
import { overhaulGroups, setImplement, setImplementPieceDone } from "../js/core/implements.js";
import { repairState } from "../js/core/needs.js";

const data = await loadGameData();

const char = (id, ref, implement, extra = {}) => ({ id, type: "character", ref, settings: {}, ...(implement ? { implement } : {}), ...extra });
const allDone = (v) => Object.fromEntries(data.implementSlots.map((s) => [s.id, v]));
const view = (groups) => groups.map((g) => [g.id, g.cards.map((c) => c.piece.id)]);

/* ---------- data ---------- */

test("implements.json: 16 sets of 4 pieces, 8 dungeons with 2 sets each, every set dropped once", () => {
  assert.equal(data.implementSets.size, 16);
  assert.deepEqual(data.implementSlots.map((s) => s.id), ["head", "neck", "secondary-weapon", "accessory"]);
  assert.equal(data.implementDungeons.length, 8);
  for (const d of data.implementDungeons) assert.equal(d.sets.length, 2, d.title);
  const dropped = data.implementDungeons.flatMap((d) => d.sets);
  assert.deepEqual([...dropped].sort(), [...data.implementSets.keys()].sort());
  const pieces = [...data.implementSets.values()].flatMap((s) => s.pieces.map((p) => p.id));
  assert.equal(new Set(pieces).size, 64);
});

test("implements.json: dungeons and the set list (the dropdown order) follow the in-game order", () => {
  assert.deepEqual(
    data.implementDungeons.map((d) => d.title),
    ["Wolf King's Hunt", "Superintendence", "Rebels' Turmoil", "Stonefall Artillery", "Foreign Challenge", "Knightly Joust", "Fleeting Lamplight", "The Fugitive's Ploy"],
  );
  assert.deepEqual(
    [...data.implementSets.values()].map((s) => s.name),
    ["Embers and Flame", "Cogs of the City", "Hey, Jack", "The Hunter and the Hunted", "To Serve and Protect", "Elitism", "Queen's Divine Right", "Illusion of Life", "City Grime Alliance", "Retainer's Code", "The Pre-Argent Light", "Hippocratic Oath", "Centuries of Wisdom", "Séance Whispers", "Flora and Fate", "Born With a Silver Spoon"],
  );
});

test("implements.json: sets know their dungeon and keep the in-game wording", () => {
  assert.equal(data.implementSets.get("embers-and-flame").dungeon, "wolf-kings-hunt");
  assert.equal(data.implementSets.get("born-with-a-silver-spoon").dungeon, "the-fugitives-ploy");
  assert.equal(data.implementSets.get("seance-whispers").name, "Séance Whispers");
  assert.equal(data.implementSets.get("queens-divine-right").pieces[1].name, "Fox's Cunning, Lion's Might");
  assert.equal(data.implementDungeons[0].title, "Wolf King's Hunt");
});

/* ---------- wishlist helpers ---------- */

test("setImplement sets, keeps progress for the same set, resets for another, and clears", () => {
  const e = char(1, "cinderella");
  setImplement(e, "elitism", data);
  assert.deepEqual(e.implement, { id: "elitism", done: allDone(false) });
  setImplementPieceDone(e, "neck", true);
  setImplement(e, "elitism", data);
  assert.equal(e.implement.done.neck, true);
  setImplement(e, "hey-jack", data);
  assert.deepEqual(e.implement, { id: "hey-jack", done: allDone(false) });
  setImplement(e, "", data);
  assert.equal("implement" in e, false);
});

test("setImplementPieceDone toggles one piece; unknown slots and empty entries do nothing", () => {
  const e = char(1, "rex");
  setImplementPieceDone(e, "head", true);
  assert.equal("implement" in e, false);
  setImplement(e, "elitism", data);
  setImplementPieceDone(e, "head", true);
  setImplementPieceDone(e, "nope", true);
  assert.deepEqual(e.implement.done, { ...allDone(false), head: true });
  setImplementPieceDone(e, "head", false);
  assert.deepEqual(e.implement.done, allDone(false));
});

/* ---------- Implement Overhaul groups ---------- */

test("overhaulGroups: one group per dungeon in data order, pieces in set order then slot order", () => {
  const roster = [char(1, "cinderella", { id: "cogs-of-the-city", done: allDone(false) }), char(2, "rex", { id: "embers-and-flame", done: allDone(false) })];
  const [first, none] = overhaulGroups(roster, data);
  assert.equal(none, undefined);
  assert.equal(first.id, "wolf-kings-hunt");
  // Embers and Flame is listed before Cogs of the City for this dungeon
  assert.equal(first.cards.length, 8);
  assert.equal(first.cards[0].piece.id, "death-is-now-the-phoenix-nest");
  assert.equal(first.cards[4].piece.id, "non-dustproof-dust-cap");
});

test("overhaulGroups: finished pieces drop out, and groups follow the dungeon order", () => {
  const roster = [
    char(1, "rex", { id: "flora-and-fate", done: { ...allDone(true), accessory: false } }),
    char(2, "gratia", { id: "hey-jack", done: { ...allDone(true), head: false, neck: false } }),
  ];
  assert.deepEqual(view(overhaulGroups(roster, data)), [
    ["superintendence", ["the-blind-man", "the-wisher"]],
    ["the-fugitives-ploy", ["toscas-kiss"]],
  ]);
});

test("overhaulGroups: two characters wanting the same piece share one card", () => {
  const roster = [char(1, "rex", { id: "elitism", done: allDone(false) }), char(2, "gratia", { id: "elitism", done: { ...allDone(false), head: true } })];
  const [g] = overhaulGroups(roster, data);
  assert.equal(g.cards.length, 4);
  assert.deepEqual(g.cards[0].who.map((w) => w.owner.id), ["rex"]); // head: gratia has it
  assert.deepEqual(g.cards[1].who.map((w) => w.owner.id), ["rex", "gratia"]);
});

test("overhaulGroups: each group lists its sets with everyone who still wants any piece of them", () => {
  const roster = [
    char(1, "rex", { id: "elitism", done: allDone(false) }),
    char(2, "gratia", { id: "elitism", done: { ...allDone(true), accessory: false } }),
    char(3, "morgane", { id: "rebels-turmoil-none", done: allDone(false) }),
  ];
  const [g] = overhaulGroups(roster, data);
  assert.equal(g.sets.length, 1);
  assert.equal(g.sets[0].set.id, "elitism");
  assert.deepEqual(g.sets[0].who.map((w) => w.owner.id), ["rex", "gratia"]);
  assert.equal(g.sets[0].cards.length, 4);
  assert.deepEqual(g.sets[0].cards[3].who.map((w) => w.owner.id), ["rex", "gratia"]);
  assert.deepEqual(g.sets[0].cards[0].who.map((w) => w.owner.id), ["rex"]);
});

test("overhaulGroups: skips disabled, motive, unknown-set and fully finished entries", () => {
  const w = { id: "elitism", done: allDone(false) };
  const roster = [
    char(1, "rex", w, { disabled: true }),
    { id: 2, type: "motive", ref: "the-resurrection-mystery", settings: {}, implement: w },
    char(3, "morgane", { id: "not-a-set", done: allDone(false) }),
    char(4, "tinsley", { id: "elitism", done: allDone(true) }),
    char(5, "gratia"),
  ];
  assert.deepEqual(overhaulGroups(roster, data), []);
});

/* ---------- saved data ---------- */

test("repairState: drops unknown sets and motives' implements, and tidies done flags", () => {
  const state = {
    roster: [
      char(1, "rex", { id: "gone", done: {} }),
      { id: 2, type: "motive", ref: "the-resurrection-mystery", settings: {}, implement: { id: "elitism", done: allDone(false) } },
      char(3, "gratia", { id: "elitism", done: { head: 1, neck: true, extra: true } }),
      char(4, "morgane", { id: "elitism" }),
    ],
  };
  assert.equal(repairState(state, data), true);
  assert.equal("implement" in state.roster[0], false);
  assert.equal("implement" in state.roster[1], false);
  assert.deepEqual(state.roster[2].implement.done, { ...allDone(false), neck: true });
  assert.deepEqual(state.roster[3].implement.done, allDone(false));
  assert.equal(repairState(state, data), false);
});
