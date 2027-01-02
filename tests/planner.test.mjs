import test from "node:test";
import assert from "node:assert/strict";
import { loadGameData } from "./helpers.mjs";
import { ascensionTemplate, compareItems, getEntity, resolveCost, skillSteps } from "../js/core/data.js";
import { bucketsFor, daysToFinish } from "../js/core/farm.js";
import { computeNeeds, defaultSettings, repairState, skillRange } from "../js/core/needs.js";

const data = await loadGameData();

// state.js saves to localStorage; give Node a stand-in before the save-migration tests use it
globalThis.localStorage = { setItem() {}, getItem: () => null };
const { STATE_VERSION, exportJson, getState, importJson, setRepair } = await import("../js/core/state.js");

const section = (id) => data.sections.find((s) => s.id === id);
const sortedIn = (id, slugs) => [...slugs].sort(compareItems(section(id), data));

/* ---------- material sections ---------- */

test("sections: Case Review comes right after Shop Materials", () => {
  const ids = data.sections.map((s) => s.id);
  assert.equal(ids.indexOf("weekly"), ids.indexOf("special") + 1);
  assert.equal(section("weekly").title, "Case Review");
});

test("sections: Twin Argent Strands and the motive keys are Special, the other two are Weekly", () => {
  const special = section("special").kinds;
  const weekly = section("weekly").kinds;
  assert.ok(special.includes(data.items["twin-argent-strands"].kind));
  for (const k of ["bronze-key-of-acquaintance", "silver-key-of-perception", "gold-key-of-enlightenment"]) {
    assert.ok(special.includes(data.items[k].kind), `${k} should be in Shop Materials`);
  }
  for (const w of ["everburning-chainsword", "embryo-in-a-bottle"]) {
    assert.ok(weekly.includes(data.items[w].kind), `${w} should be in Case Review`);
  }
  assert.equal(
    data.sections.some((s) => s.id === "key"),
    false,
    "the separate Motive Keys section is gone",
  );
});

test("sections: every item is shown in exactly one section", () => {
  for (const [slug, item] of Object.entries(data.items)) {
    const shown = data.sections.filter((s) => s.kinds.includes(item.kind));
    assert.equal(shown.length, 1, `${slug} (${item.kind}) is in ${shown.length} sections`);
  }
});

/* ---------- ordering ---------- */

test("order: Shop Materials lists Twin Argent Strands, then keys by rarity (Gold, Silver, Bronze)", () => {
  const slugs = ["gold-key-of-enlightenment", "twin-argent-strands", "silver-key-of-perception", "bronze-key-of-acquaintance"];
  assert.deepEqual(sortedIn("special", slugs), ["twin-argent-strands", "gold-key-of-enlightenment", "silver-key-of-perception", "bronze-key-of-acquaintance"]);
});

test("order: Ounce first, then character exp, then motive exp (each biggest first)", () => {
  const p = data.progression;
  const expected = ["ounce", ...p.characterExpItems.map((e) => e.item).reverse(), ...p.motiveExpItems.map((e) => e.item).reverse()];
  const shuffled = [...expected].reverse();
  assert.deepEqual(sortedIn("currency", shuffled), expected);
});

test("order: tier groups run highest tier first", () => {
  const g = data.groups["role-guardian"];
  assert.deepEqual(sortedIn("role", [...g.tiers]), [...g.tiers].reverse());
});

test("bucketsFor: keys and Twin Argent Strands share a section; weekly items get their own", () => {
  const needs = { "gold-key-of-enlightenment": 1, "twin-argent-strands": 2, "bronze-key-of-acquaintance": 1, "everburning-chainsword": 1 };
  const special = bucketsFor(section("special"), needs, data).map((b) => b.slug);
  assert.deepEqual(special, ["twin-argent-strands", "gold-key-of-enlightenment", "bronze-key-of-acquaintance"]);
  assert.deepEqual(
    bucketsFor(section("weekly"), needs, data).map((b) => b.slug),
    ["everburning-chainsword"],
  );
});

/* ---------- skills (confirmed in game) ---------- */

test("passive skills go Lv 0 -> 1 and cost the same as an active skill's Lv 1 -> 2", () => {
  for (const c of data.characters.values()) {
    const passive = c.skills.find((s) => s.type === "Passive Skill");
    const active = c.skills.find((s) => s.type === "Skill");
    if (!passive || !active) continue;
    assert.deepEqual(skillRange(c, passive, data), { min: 0, max: 1 }, `${c.id} passive range`);
    const p = resolveCost(skillSteps(c, passive, data)[0].cost, c, data);
    const a = resolveCost(skillSteps(c, active, data)[0].cost, c, data);
    assert.deepEqual(p, a, `${c.id} passive step cost`);
  }
});

test("active skills stop at Lv 10", () => {
  for (const c of data.characters.values()) {
    for (const sk of c.skills.filter((s) => s.type !== "Passive Skill")) {
      assert.equal(skillRange(c, sk, data).max, 10, `${c.id} ${sk.id}`);
    }
  }
});

/* ---------- motive keys (confirmed in game) ---------- */

test("every motive ends with its rarity's key, except Resurrection and Burned to Cinders", () => {
  const key = { 3: "bronze-key-of-acquaintance", 4: "silver-key-of-perception", 5: "gold-key-of-enlightenment" };
  const noKey = [];
  for (const m of data.motives.values()) {
    const last = ascensionTemplate("motive", m, data).at(-1);
    const items = resolveCost(last, m, data).map((l) => l.item);
    if (!items.includes(key[m.rarity])) noKey.push(m.id);
  }
  assert.deepEqual(noKey.sort(), ["the-burned-to-cinders-mystery", "the-resurrection-mystery"]);
});

/* ---------- farming time ---------- */

test("daysToFinish rounds up and needs a daily figure", () => {
  assert.equal(daysToFinish(1000, 240), 5);
  assert.equal(daysToFinish(241, 240), 2);
  assert.equal(daysToFinish(0, 240), 0);
  assert.equal(daysToFinish(500, 0), null);
  assert.equal(daysToFinish(500, ""), null);
});

/* ---------- repairing saved plans ---------- */

function savedEntry(skills, level = { from: "1", to: "1" }) {
  const owner = data.characters.get("morgane");
  const defaults = defaultSettings("character", owner, data);
  const settings = { ...defaults, level, skills: { ...defaults.skills, ...skills } };
  return { id: 1, type: "character", ref: "morgane", settings };
}

test("repairState: old passive plans (Lv 1-2) move to Lv 0-1", () => {
  const state = { roster: [savedEntry({ "passive-skill": { from: 1, to: 2 } })] };
  assert.equal(repairState(state, data, { legacyPassive: true }), true);
  assert.deepEqual(state.roster[0].settings.skills["passive-skill"], { from: 0, to: 1 });
  assert.equal(computeNeeds(state.roster[0], data)["ounce"] > 0, true, "the passive upgrade is planned again");
});

test("repairState: skill levels are clamped, and 'to' never sits below 'from'", () => {
  const state = { roster: [savedEntry({ skill: { from: 1, to: 99 }, ultimate: { from: 7, to: 3 } })] };
  repairState(state, data);
  assert.deepEqual(state.roster[0].settings.skills.skill, { from: 1, to: 10 });
  assert.deepEqual(state.roster[0].settings.skills.ultimate, { from: 7, to: 7 });
});

test("repairState: unknown level checkpoints are reset; a clean plan is left alone", () => {
  const bad = { roster: [savedEntry({}, { from: "999", to: "20" })] };
  repairState(bad, data);
  assert.deepEqual(bad.roster[0].settings.level, { from: "1", to: "20" });
  const good = { roster: [savedEntry({ skill: { from: 1, to: 4 } }, { from: "20", to: "40A" })] };
  assert.equal(repairState(good, data), false);
});

test("state: a version 1 save is migrated, repaired and stamped with the current version", () => {
  setRepair((s, opts) => repairState(s, data, opts));
  const old = { version: 1, roster: [savedEntry({ "passive-skill": { from: 1, to: 2 } })], inventory: {}, collapsed: [] };
  importJson(JSON.stringify(old));
  const s = getState();
  assert.equal(s.version, STATE_VERSION);
  assert.deepEqual(s.roster[0].settings.skills["passive-skill"], { from: 0, to: 1 });
  // importing the same plan again as version 2 must not shift it a second time
  importJson(exportJson());
  assert.deepEqual(getState().roster[0].settings.skills["passive-skill"], { from: 0, to: 1 });
});

/* ---------- removed characters keep their progress ---------- */

test("removing a character saves their levels and gear; adding them again restores them", async () => {
  const { restoreEntry, savedEntry } = await import("../js/core/needs.js");
  const { saveRemoved, takeSaved, migrate } = await import("../js/core/state.js");
  const [id, owner] = [...data.characters].find(([, c]) => c.skills.length);
  const sk = owner.skills[0];
  const { min, max } = skillRange(owner, sk, data);
  const settings = defaultSettings("character", owner, data);
  settings.skills[sk.id] = { from: min + 1 <= max ? min + 1 : min, to: max };
  settings.nodes[0] = 2; // unlocked: kept
  settings.nodes[1] = 1; // only planned: forgotten
  const [epiId] = [...data.epiphanies][0];
  const [setId] = [...data.implementSets][0];
  const slot = data.implementSlots[0].id;
  const entry = { type: "character", ref: id, settings, epiphany: { id: epiId, done: true }, implement: { id: setId, done: { [slot]: true } } };

  const saved = savedEntry(entry);
  assert.deepEqual(saved.settings.skills[sk.id], { from: settings.skills[sk.id].from, to: settings.skills[sk.id].from });
  assert.deepEqual(saved.settings.nodes.slice(0, 2), [2, 0]);

  const s = migrate({ roster: [] });
  saveRemoved(s, id, saved);
  const back = restoreEntry(owner, data, takeSaved(s, id));
  assert.deepEqual(back.settings, saved.settings);
  assert.deepEqual(back.epiphany, { id: epiId, done: true });
  assert.equal(back.implement.id, setId);
  assert.equal(back.implement.done[slot], true);
  assert.equal(takeSaved(s, id), undefined);

  // nothing saved: plain defaults, no gear
  const none = restoreEntry(owner, data, undefined);
  assert.deepEqual(none.settings, defaultSettings("character", owner, data));
  assert.equal("epiphany" in none || "implement" in none, false);
  // older saves kept only the settings
  assert.deepEqual(restoreEntry(owner, data, saved.settings).settings, saved.settings);
  // gear the game data no longer has is dropped
  const stale = restoreEntry(owner, data, { ...saved, epiphany: { id: "gone", done: false }, implement: { id: "gone", done: {} } });
  assert.equal("epiphany" in stale || "implement" in stale, false);
});

test("hasShortfall: true only when the inventory cannot cover the needs", async () => {
  const { fulfil, hasShortfall } = await import("../js/core/fulfillment.js");
  const [id, owner] = [...data.characters].find(([, c]) => c.skills.length);
  const settings = defaultSettings("character", owner, data);
  settings.level.to = "80";
  const needs = computeNeeds({ type: "character", ref: id, settings }, data);
  assert.ok(Object.keys(needs).length > 0);
  assert.equal(hasShortfall(fulfil(needs, {}, data)), true);
  const plenty = Object.fromEntries(Object.keys(needs).map((k) => [k, 1e9]));
  assert.equal(hasShortfall(fulfil(needs, plenty, data)), false);
  assert.equal(hasShortfall(fulfil({}, {}, data)), false);
});

test("migrate and repairState harden malformed imported saves and reject unknown entity types", async () => {
  const { migrate } = await import("../js/core/state.js");
  assert.equal(getEntity(data, "character", "morgane")?.id, "morgane");
  assert.equal(getEntity(data, "invalid", "morgane"), undefined);
  assert.equal(getEntity(data, "invalid", "the-resurrection-mystery"), undefined);

  const raw = {
    roster: [
      null,
      { id: "bad", type: "character", ref: "morgane" },
      { id: 1, type: "character", ref: "morgane", settings: { level: null, skills: null, nodes: [99, 1, 2] } },
      { id: 1, type: "motive", ref: "the-resurrection-mystery" },
      { id: 5, type: "evil", ref: "morgane" },
    ],
    inventory: [1, 2, 3],
    collapsed: ["roster", 42],
  };
  const m = migrate(raw);
  assert.deepEqual(m.inventory, {});
  assert.deepEqual(m.collapsed, ["roster"]);
  const ids = m.roster.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => Number.isSafeInteger(id) && id >= 1));

  const m2 = migrate({
    roster: [{ id: 1, type: "character", ref: "morgane", settings: { level: null, skills: null, nodes: [99, 1, 2] } }],
    inventory: { ounce: 500, bad: -5, inf: Infinity, zero: 0, txt: "nope" },
    dropDefaults: { categories: { "daily-routine": { ounce: 1000, bad: -1, inf: Infinity } }, dungeons: { bad: "x" } },
  });
  assert.deepEqual(m2.inventory, { ounce: 500 });
  assert.deepEqual(m2.dropDefaults, { categories: { "daily-routine": { ounce: 1000 } }, dungeons: {} });

  assert.equal(repairState(m, data), true);
  assert.equal(m.roster.some((e) => e.type === "evil"), false);
  const morgane = m.roster.find((e) => e.id === 1);
  assert.deepEqual(morgane.settings.level, { from: "1", to: "1" });
  assert.ok("skill" in morgane.settings.skills);
  assert.deepEqual(morgane.settings.nodes.slice(0, 3), [0, 1, 2]);
});
