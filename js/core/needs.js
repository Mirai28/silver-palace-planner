/**
 * What does a roster entry need?
 *
 * An entry is { id, type: "character" | "motive", ref: "<entity id>", settings }.
 * `computeNeeds` turns the from -> to ranges in `settings` into one flat
 * { itemSlug: count } map by walking the cost templates in data/rules.
 */
import { ascensionTemplate, getEntity, nodeTemplate, resolveCost, skillSteps } from "./data.js";
import { checkpointIndex, checkpoints, expBetween, expToItems } from "./levels.js";

/* ---------------- stat nodes ---------------- */

// Every stat node is tracked on its own: not unlocked, planned (spend materials
// on it), or already unlocked. Nodes have different costs, so they are not a range.
const NODE_NONE = 0;
const NODE_PLANNED = 1;
const NODE_DONE = 2;

/** Node states as an array of `count` values. Understands the old { from, to } save format. */
function nodeStates(raw, count) {
  if (Array.isArray(raw)) return Array.from({ length: count }, (_, i) => (raw[i] === NODE_PLANNED || raw[i] === NODE_DONE ? raw[i] : NODE_NONE));
  const from = raw?.from ?? 0;
  const to = raw?.to ?? 0;
  return Array.from({ length: count }, (_, i) => (i < from ? NODE_DONE : i < to ? NODE_PLANNED : NODE_NONE));
}

/* ---------------- default settings ---------------- */

function skillRange(owner, skill, data) {
  const steps = skillSteps(owner, skill, data);
  return { min: steps[0].to - 1, max: steps[steps.length - 1].to };
}

function defaultSettings(type, owner, data) {
  if (type === "motive") return { level: { from: "1", to: "1" } };
  const skills = {};
  for (const sk of owner.skills) {
    const { min } = skillRange(owner, sk, data);
    skills[sk.id] = { from: min, to: min };
  }
  return {
    level: { from: "1", to: "1" },
    skills,
    nodes: nodeTemplate(owner, data).map(() => NODE_NONE),
  };
}

/* ---------------- needs ---------------- */

function addAll(needs, lines) {
  for (const { item, count } of lines) {
    if (count > 0) needs[item] = (needs[item] || 0) + count;
  }
}

function levelNeeds(needs, type, owner, settings, data) {
  const list = checkpoints(type, data.progression);
  const a = checkpointIndex(list, settings.level?.from);
  const b = checkpointIndex(list, settings.level?.to);
  if (b <= a) return;
  const from = list[a];
  const to = list[b];

  // Ascension steps crossed
  const asc = ascensionTemplate(type, owner, data);
  for (let step = from.asc; step < to.asc; step++) {
    if (asc[step]) addAll(needs, resolveCost(asc[step], owner, data));
  }

  // Exp + Ounce for plain levelling
  const curveSet = type === "character" ? data.progression.characterExp : data.progression.motiveExp;
  const expItems = type === "character" ? data.progression.characterExpItems : data.progression.motiveExpItems;
  const curve = curveSet[owner.rarity];
  if (curve) {
    const { exp, money } = expBetween(curve, from.level, to.level);
    if (money > 0) needs[data.progression.currency] = (needs[data.progression.currency] || 0) + money;
    addAll(
      needs,
      Object.entries(expToItems(exp, expItems)).map(([item, count]) => ({ item, count })),
    );
  }
}

/** { itemSlug: count } for the whole entry. */
function computeNeeds(entry, data) {
  const owner = getEntity(data, entry.type, entry.ref);
  const needs = {};
  if (!owner) return needs;
  const s = entry.settings || {};

  levelNeeds(needs, entry.type, owner, s, data);
  if (entry.type !== "character") return needs;

  for (const sk of owner.skills) {
    const r = s.skills?.[sk.id];
    if (!r) continue;
    for (const step of skillSteps(owner, sk, data)) {
      if (step.to - 1 >= r.from && step.to <= r.to) addAll(needs, resolveCost(step.cost, owner, data));
    }
  }

  // Each stat node has its own cost and is planned on its own.
  const nodes = nodeTemplate(owner, data);
  nodeStates(s.nodes, nodes.length).forEach((state, i) => {
    if (state === NODE_PLANNED) addAll(needs, resolveCost(nodes[i], owner, data));
  });
  return needs;
}

/* ---------------- repairing saved plans ---------------- */

/**
 * Make saved roster settings fit the current game data, so a data fix never leaves a plan
 * pointing at levels that no longer exist (they would silently cost nothing).
 *   - level checkpoints that do not exist are reset
 *   - skill ranges are clamped into the skill's valid levels
 *   - epiphany wishes that point at an epiphany that no longer exists are removed
 *   - implement wishes that point at a set that no longer exists are removed, and their done flags are made well-formed
 *   - legacyPassive: saves from before state version 2 stored passive skills as Lv 1-2,
 *     the game uses Lv 0-1, so those ranges move down by one first
 * Returns true when anything changed.
 */
function repairState(state, data, { legacyPassive = false } = {}) {
  let changed = false;
  const isMap = (o) => o && typeof o === "object" && !Array.isArray(o);
  const put = (obj, key, value) => {
    if (obj[key] !== value) {
      obj[key] = value;
      changed = true;
    }
  };
  if (Array.isArray(state.roster)) {
    const kept = state.roster.filter((entry) => entry && getEntity(data, entry.type, entry.ref));
    if (kept.length !== state.roster.length) {
      state.roster = kept;
      changed = true;
    }
  }
  for (const entry of state.roster || []) {
    // epiphany wish: drop an id the game data no longer has, and anything saved on a motive
    if (entry.epiphany && data.epiphanies) {
      if (entry.type !== "character" || !data.epiphanies.has(entry.epiphany.id)) {
        delete entry.epiphany;
        changed = true;
      } else put(entry.epiphany, "done", !!entry.epiphany.done);
    }
    // implement wish: same rules, plus one clean true/false per piece slot
    if (entry.implement && data.implementSets) {
      if (entry.type !== "character" || !data.implementSets.has(entry.implement.id)) {
        delete entry.implement;
        changed = true;
      } else {
        const done = Object.fromEntries(data.implementSlots.map((sl) => [sl.id, entry.implement.done?.[sl.id] === true]));
        if (JSON.stringify(done) !== JSON.stringify(entry.implement.done)) {
          entry.implement.done = done;
          changed = true;
        }
      }
    }
    const owner = getEntity(data, entry.type, entry.ref);
    if (!owner) continue;
    if (!isMap(entry.settings)) {
      entry.settings = defaultSettings(entry.type, owner, data);
      changed = true;
    }
    const s = entry.settings;

    if (!isMap(s.level)) {
      s.level = { from: "1", to: "1" };
      changed = true;
    }
    const list = checkpoints(entry.type, data.progression);
    const ids = list.map((c) => c.id);
    if (!ids.includes(String(s.level.from))) put(s.level, "from", "1");
    if (!ids.includes(String(s.level.to))) put(s.level, "to", String(s.level.from));
    if (ids.indexOf(String(s.level.to)) < ids.indexOf(String(s.level.from))) put(s.level, "to", String(s.level.from));

    if (entry.type !== "character") continue;
    if (!isMap(s.skills)) {
      s.skills = {};
      changed = true;
    }
    for (const sk of owner.skills) {
      const { min, max } = skillRange(owner, sk, data);
      if (!isMap(s.skills[sk.id])) {
        s.skills[sk.id] = { from: min, to: min };
        changed = true;
        continue;
      }
      const r = s.skills[sk.id];
      const shift = legacyPassive && sk.type === "Passive Skill" ? 1 : 0;
      const clamp = (n) => Math.min(max, Math.max(min, Math.floor(Number(n) || 0)));
      const from = clamp((Number(r.from) || 0) - shift);
      const to = Math.max(from, clamp((Number(r.to) || 0) - shift));
      put(r, "from", from);
      put(r, "to", to);
    }
    const nodeCount = nodeTemplate(owner, data).length;
    const normalizedNodes = nodeStates(s.nodes, nodeCount);
    if (!Array.isArray(s.nodes) || s.nodes.length !== nodeCount || s.nodes.some((v, i) => v !== normalizedNodes[i])) {
      s.nodes = normalizedNodes;
      changed = true;
    }
  }
  return changed;
}

/* ---------------- sanity warnings ---------------- */

/**
 * Skill upgrades are gated by ascension ("requires potential break level" in
 * the game data). Return human-readable warnings when the target level of a
 * skill is higher than the ascension this entry reaches.
 */
function entryWarnings(entry, data) {
  const warnings = [];
  if (entry.type !== "character") return warnings;
  const owner = getEntity(data, "character", entry.ref);
  if (!owner) return warnings;
  const s = entry.settings || {};
  const list = checkpoints("character", data.progression);
  const targetAsc = list[checkpointIndex(list, s.level?.to)].asc;
  for (const sk of owner.skills) {
    const r = s.skills?.[sk.id];
    if (!r || r.to <= r.from) continue;
    let need = 0;
    for (const step of skillSteps(owner, sk, data)) {
      if (step.to - 1 >= r.from && step.to <= r.to && step.needsAscension) need = Math.max(need, step.needsAscension);
    }
    if (need > targetAsc) {
      warnings.push(`${sk.type} Lv ${r.to} needs Ascension ${need}; this plan only reaches ${targetAsc}.`);
    }
  }
  return warnings;
}

/** Move every "from" up to its "to" (after the player has done the work). */
function completeSettings(settings) {
  const out = JSON.parse(JSON.stringify(settings));
  if (out.level) out.level.from = out.level.to;
  for (const r of Object.values(out.skills || {})) r.from = r.to;
  if (out.nodes) out.nodes = nodeStates(out.nodes, Array.isArray(out.nodes) ? out.nodes.length : 12).map((x) => (x === NODE_PLANNED ? NODE_DONE : x));
  return out;
}

/**
 * What is kept when a character is removed from the roster: only where they stand now.
 * Every target drops back to its current level, planned stat nodes are forgotten, unlocked ones stay.
 * Gear picks (epiphany / implement) are not part of it.
 */
function currentSettings(settings) {
  const out = JSON.parse(JSON.stringify(settings));
  if (out.level) out.level.to = out.level.from;
  for (const r of Object.values(out.skills || {})) r.to = r.from;
  if (out.nodes) out.nodes = nodeStates(out.nodes, Array.isArray(out.nodes) ? out.nodes.length : 12).map((x) => (x === NODE_DONE ? NODE_DONE : NODE_NONE));
  return out;
}

/**
 * What is kept when a character leaves the roster: their current levels (see currentSettings)
 * plus their epiphany and implement picks exactly as they were, done ticks included.
 */
function savedEntry(entry) {
  const out = { settings: currentSettings(entry.settings) };
  if (entry.epiphany) out.epiphany = JSON.parse(JSON.stringify(entry.epiphany));
  if (entry.implement) out.implement = JSON.parse(JSON.stringify(entry.implement));
  return out;
}

/**
 * Turn a savedEntry back into the fields of a fresh roster entry: { settings, epiphany?, implement? }.
 * Also reads the older shape, where only the settings were saved. Anything the game data no longer has is dropped.
 */
function restoreEntry(owner, data, saved) {
  const src = saved && saved.settings ? saved : { settings: saved };
  const out = { settings: restoreSettings(owner, data, src.settings) };
  if (src.epiphany && data.epiphanies?.has(src.epiphany.id)) out.epiphany = { id: src.epiphany.id, done: !!src.epiphany.done };
  if (src.implement && data.implementSets?.has(src.implement.id)) {
    out.implement = { id: src.implement.id, done: Object.fromEntries(data.implementSlots.map((sl) => [sl.id, src.implement.done?.[sl.id] === true])) };
  }
  return out;
}

/**
 * Put saved current levels (see currentSettings) back on top of fresh default settings, for a
 * character added to the roster again. Anything the game data no longer has is skipped.
 */
function restoreSettings(owner, data, saved) {
  const out = defaultSettings("character", owner, data);
  if (!saved) return out;
  const ids = checkpoints("character", data.progression).map((c) => c.id);
  const lvl = String(saved.level?.from);
  if (ids.includes(lvl)) out.level = { from: lvl, to: lvl };
  for (const sk of owner.skills) {
    const v = Number(saved.skills?.[sk.id]?.from);
    const { min, max } = skillRange(owner, sk, data);
    if (Number.isInteger(v) && v >= min && v <= max) out.skills[sk.id] = { from: v, to: v };
  }
  if (saved.nodes) {
    const kept = nodeStates(saved.nodes, out.nodes.length);
    out.nodes = out.nodes.map((_, i) => (kept[i] === NODE_DONE ? NODE_DONE : NODE_NONE));
  }
  return out;
}

/* ---------------- partial fulfilment ---------------- */

/**
 * A "partial" is how far the player got on a plan without finishing it:
 *   { level: checkpointId, skills: { [skillId]: level }, nodes: [nodeIndex, ...] }
 * Level and skills sit between their current ("from") and target ("to") values; `nodes` lists
 * the planned stat nodes that were unlocked. Nothing done yet = `partialDefaults`.
 */
function partialDefaults(settings) {
  const skills = {};
  for (const [id, r] of Object.entries(settings.skills || {})) skills[id] = r.from;
  return { level: String(settings.level?.from ?? "1"), skills, nodes: [] };
}

/** Settings as if the plan ended at `partial`: what the partial step costs when passed to computeNeeds. */
function partialSettings(settings, partial) {
  const out = JSON.parse(JSON.stringify(settings));
  if (out.level) out.level.to = partial.level;
  for (const [id, r] of Object.entries(out.skills || {})) r.to = partial.skills?.[id] ?? r.from;
  if (out.nodes) {
    const picked = new Set(partial.nodes || []);
    out.nodes = nodeStates(out.nodes, Array.isArray(out.nodes) ? out.nodes.length : 12).map((x, i) => (x === NODE_PLANNED && !picked.has(i) ? NODE_NONE : x));
  }
  return out;
}

/** Settings after the player did the partial step: "from" moves up to the partial value, the targets stay. */
function advanceSettings(settings, partial) {
  const out = JSON.parse(JSON.stringify(settings));
  if (out.level) out.level.from = partial.level;
  for (const [id, r] of Object.entries(out.skills || {})) {
    if (partial.skills?.[id] !== undefined) r.from = partial.skills[id];
  }
  if (out.nodes) {
    const picked = new Set(partial.nodes || []);
    out.nodes = nodeStates(out.nodes, Array.isArray(out.nodes) ? out.nodes.length : 12).map((x, i) => (x === NODE_PLANNED && picked.has(i) ? NODE_DONE : x));
  }
  return out;
}

export { NODE_NONE, NODE_PLANNED, NODE_DONE, nodeStates, skillRange, defaultSettings, computeNeeds, entryWarnings, completeSettings, currentSettings, restoreSettings, savedEntry, restoreEntry, repairState, partialDefaults, partialSettings, advanceSettings };
