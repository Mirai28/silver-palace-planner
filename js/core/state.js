/**
 * Player state: the roster, the inventory, and a few UI preferences.
 * Stored in localStorage; can be exported / imported as JSON from the Data tab.
 *
 * state = {
 *   version: 2,
 *   roster:    [{ id, type: "character"|"motive", ref, settings, disabled? }],
 *   inventory: { [itemSlug]: number },
 *   nextId:    number,
 *   collapsed: string[]   // ids of collapsed sections
 * }
 *
 * Change the shape? Bump STATE_VERSION and add a step to `migrate`.
 */
(function (SP) {
  const STORAGE_KEY = "silver_palace_planner_v1";
  const STATE_VERSION = 2; // 2: passive skills run Lv 0-1 (were 1-2)

  const listeners = new Set();

  function fresh() {
    return { version: STATE_VERSION, roster: [], inventory: {}, nextId: 1, collapsed: [] };
  }

  let state = fresh();

  /**
   * Optional hook that fits saved plans to the game data (SP.repairState). It needs the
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
    const s = { ...fresh(), ...raw };
    if (!Array.isArray(s.roster)) s.roster = [];
    if (!s.inventory || typeof s.inventory !== "object") s.inventory = {};
    if (!Array.isArray(s.collapsed)) s.collapsed = [];
    s.nextId = Math.max(Number(s.nextId) || 1, ...s.roster.map((e) => (Number(e.id) || 0) + 1));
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

  function getEntryById(id) {
    return state.roster.find((e) => e.id === id);
  }

  Object.assign(SP, {
    STORAGE_KEY,
    STATE_VERSION,
    migrate,
    setRepair,
    getState,
    subscribe,
    save,
    load,
    update,
    exportJson,
    importJson,
    reset,
    findEntry,
    getEntryById,
    copyNumber,
  });
})((globalThis.SP = globalThis.SP || {}));
