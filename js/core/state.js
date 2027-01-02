/**
 * Player state: the roster, the inventory, and a few UI preferences.
 * Stored in localStorage; can be exported / imported as JSON from the Data tab.
 *
 * state = {
 *   version: 6,
 *   roster:    [{ id, type: "character"|"motive", ref, settings, disabled?, epiphany?: { id, done }, implement?: { id, done: { [slotId]: boolean } } }],
 *   inventory: { [itemSlug]: number },
 *   dropDefaults: { categories, dungeons }   // per-run drop amounts the player entered, see core/drops.js
 *   saved:     { [characterId]: settings }   // what characters removed from the roster had (levels + epiphany / implement picks), see needs.js savedEntry
 *   nextId:    number,
 *   collapsed: string[]   // ids of collapsed sections
 *   trust:     { chars, priority, log, totalGiven, totalDates, totalDate }   // gift tracker, see core/trust.js
 * }
 *
 * Change the shape? Bump STATE_VERSION and add a step to `migrate`.
 */
import { freshTrust } from "./trust.js";

const STORAGE_KEY = "silver_palace_planner_v1";
const STATE_VERSION = 6; // 2: passive skills run Lv 0-1 (were 1-2); 3: gift / Trust tracker added; 4: crisisLevel; 5: dropDefaults replaces crisisLevel; 6: saved progress of removed characters

const listeners = new Set();

function fresh() {
  return { version: STATE_VERSION, roster: [], inventory: {}, saved: {}, dropDefaults: { categories: {}, dungeons: {} }, nextId: 1, collapsed: [], trust: freshTrust() };
}

let state = fresh();

/**
 * Optional hook that fits saved plans to the game data (repairState in needs.js). It needs the
 * loaded data, so main.js registers it after the data is in. Called as repair(state, { legacyPassive }).
 */
let repair = null;
function setRepair(fn) {
  repair = fn;
}
function adopt(raw) {
  const legacyPassive = (Number(raw?.version) || 1) < 2;
  state = migrate(raw);
  return repair?.(state, { legacyPassive }) || legacyPassive;
}

/** Bring older saved data up to the current shape. */
function migrate(raw) {
  const isMap = (o) => o && typeof o === "object" && !Array.isArray(o);
  const sanitizeNumMap = (obj) => {
    const out = {};
    if (!isMap(obj)) return out;
    for (const [k, v] of Object.entries(obj)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) out[k] = n;
    }
    return out;
  };
  const s = { ...fresh(), ...(isMap(raw) ? raw : {}) };
  s.roster = Array.isArray(s.roster) ? s.roster.filter(isMap) : [];
  const inv = {};
  if (isMap(s.inventory)) {
    for (const [k, v] of Object.entries(s.inventory)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) inv[k] = Math.floor(n);
    }
  }
  s.inventory = inv;
  s.collapsed = Array.isArray(s.collapsed) ? s.collapsed.filter((x) => typeof x === "string") : [];
  s.saved = isMap(s.saved) ? s.saved : {};
  delete s.crisisLevel;
  const sanitizeDropMap = (obj) => {
    const out = {};
    if (!isMap(obj)) return out;
    for (const [k, v] of Object.entries(obj)) if (isMap(v)) out[k] = sanitizeNumMap(v);
    return out;
  };
  s.dropDefaults = {
    categories: sanitizeDropMap(s.dropDefaults?.categories),
    dungeons: sanitizeDropMap(s.dropDefaults?.dungeons),
  };
  if (!isMap(s.trust)) s.trust = freshTrust();
  // Coerce roster entry ids to unique positive safe integers.
  const seenIds = new Set();
  const validNext = Number.isSafeInteger(Number(s.nextId)) && Number(s.nextId) >= 1 ? Number(s.nextId) : 1;
  let nextFree = Math.max(validNext, ...s.roster.map((e) => (Number.isSafeInteger(Number(e.id)) && Number(e.id) >= 1 ? Number(e.id) + 1 : 1)));
  s.roster = s.roster.map((e) => {
    const rawId = Number(e.id);
    const id = Number.isSafeInteger(rawId) && rawId >= 1 && !seenIds.has(rawId) ? rawId : nextFree++;
    seenIds.add(id);
    return { ...e, id };
  });
  s.nextId = Math.max(nextFree, ...s.roster.map((e) => e.id + 1));
  s.version = STATE_VERSION;
  return s;
}

function getState() {
  return state;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    console.warn("Save failed:", e);
    return false;
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && adopt(JSON.parse(raw))) save();
  } catch (e) {
    console.warn("Could not read saved data, starting fresh:", e);
    state = fresh();
  }
  return state;
}

/** Mutate state inside `fn`, then save and notify the UI. */
function update(fn, { silent = false } = {}) {
  fn(state);
  save();
  if (!silent) for (const l of listeners) l(state);
}

function exportJson() {
  return JSON.stringify(state, null, 2);
}

/** Replace the whole state with imported JSON. Throws on bad input. */
function importJson(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.roster)) {
    throw new Error("This doesn't look like a planner export (no roster list).");
  }
  adopt(parsed);
  save();
  for (const l of listeners) l(state);
}

function reset() {
  state = fresh();
  save();
  for (const l of listeners) l(state);
}

/* ---- roster helpers ---- */

function findEntry(type, ref) {
  return state.roster.find((e) => e.type === type && e.ref === ref);
}

/** 1-based copy number of a roster entry among entries of the same character/motive, or 0 when it is the only one. */
function copyNumber(entry) {
  const same = state.roster.filter((e) => e.type === entry.type && e.ref === entry.ref);
  return same.length > 1 ? same.indexOf(entry) + 1 : 0;
}

/** Remember where a removed character stood, so adding them again starts from there. Call inside `update`. */
function saveRemoved(s, ref, settings) {
  s.saved[ref] = settings;
}

/** Take back a character's saved levels (undefined when none). Call inside `update`. */
function takeSaved(s, ref) {
  const settings = s.saved[ref];
  delete s.saved[ref];
  return settings;
}

function getEntryById(id) {
  return state.roster.find((e) => e.id === id);
}

export { STORAGE_KEY, STATE_VERSION, migrate, setRepair, getState, subscribe, save, load, update, exportJson, importJson, reset, findEntry, getEntryById, copyNumber, saveRemoved, takeSaved };
