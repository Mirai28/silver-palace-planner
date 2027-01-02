/**
 * Trust / gifting tracker: Trust levels, gift values, daily limits and projections.
 *
 * Pure logic, no DOM (the tests and the validator import it in Node). Everything about the
 * game comes from `rules` = data/rules/trust.json; the tracker's own saved state is
 * `state.trust` (see freshTrust; `resetTime` is only present once the player has set it, see setResetTime). Functions mutate the trust object they are given and the
 * UI saves it through state.update.
 *
 * Differences from a plain "affection" tracker: gifts give a flat amount (no level bonus),
 * "preferred" doubles it, and outings are not tracked (they use a separate Action Point
 * allowance in the game). Dates are tracked only as a daily count shared by everyone
 * (`rules.dates`) plus a flat amount of Trust EXP; they cost no Antique Coins and are not part
 * of the projections.
 */

/** Gift choices, in the order the UI lists them. All gifts are preferred (doubled EXP). */
const GIFT_MODES = ["preferred-purple", "preferred-gold"];

function freshTrust() {
  return { chars: {}, priority: [], log: [], totalGiven: 0, totalDates: 0, totalDate: null };
}

/* ---------------- levels ---------------- */

const tableCache = new WeakMap();
/** { totals: level -> total EXP needed to reach it, steps: level -> EXP to the next level } */
function levelTable(rules) {
  let t = tableCache.get(rules);
  if (!t) {
    const totals = { 1: 0 };
    const steps = {};
    let acc = 0;
    for (const s of rules.levels) {
      acc += s.exp;
      totals[s.to] = acc;
      steps[s.from] = s.exp;
    }
    t = { totals, steps };
    tableCache.set(rules, t);
  }
  return t;
}

/** Total Trust EXP from level 1 to `level`. */
function totalToLevel(rules, level) {
  const { totals } = levelTable(rules);
  return totals[level] ?? totals[rules.maxLevel];
}

function levelOf(rules, exp) {
  const { totals } = levelTable(rules);
  let level = 1;
  for (const s of rules.levels) {
    if (exp >= totals[s.to]) level = s.to;
    else break;
  }
  return Math.min(level, rules.maxLevel);
}

/** Progress inside the current level: { level, current, needed, fraction } (needed is 0 at max). */
function levelProgress(rules, exp) {
  const level = levelOf(rules, exp);
  if (level >= rules.maxLevel) return { level, current: 0, needed: 0, fraction: 1 };
  const { totals, steps } = levelTable(rules);
  const current = exp - totals[level];
  return { level, current, needed: steps[level], fraction: current / steps[level] };
}

/* ---------------- gifts ---------------- */

/** Resolve a gift mode id to { id, preferred, rarity, exp, cost, name } for these rules. */
function giftInfo(rules, modeId) {
  if (!GIFT_MODES.includes(modeId)) throw new Error(`Unknown gift mode "${modeId}"`);
  const gift = rules.gifts[modeId.slice(10)];
  if (!gift) throw new Error(`Unknown gift mode "${modeId}"`);
  return {
    id: modeId,
    preferred: true,
    rarity: gift.rarity,
    name: gift.name,
    exp: gift.exp * rules.preferredMultiplier,
    cost: gift.cost,
  };
}

/** Antique Coins saved over a full Lv 1 → max climb by using `cheap` instead of `dear` gifts. */
function savingBetween(rules, cheapId, dearId) {
  const cheap = giftInfo(rules, cheapId);
  const dear = giftInfo(rules, dearId);
  const total = totalToLevel(rules, rules.maxLevel);
  return Math.max(0, Math.round((dear.cost / dear.exp - cheap.cost / cheap.exp) * total));
}

/**
 * Names of the gifts a character prefers, split by rarity: { purple: [...], gold: [...] }.
 * `gifts` is data/gifts.json. Unknown characters get empty lists.
 */
function preferredGifts(gifts, id) {
  const out = { purple: [], gold: [] };
  for (const slug of gifts.preferences[id] || []) {
    const item = gifts.items[slug];
    if (item) out[item.rarity].push(item.name);
  }
  return out;
}

/* ---------------- game day ---------------- */

/** Date key (YYYY-MM-DD) of the game day `now` falls in: the day rolls over at `resetHour` local time (fractions of an hour are minutes, 5.5 = 05:30). */
function gameDay(now, resetHour) {
  const d = new Date(now);
  if (d.getHours() * 60 + d.getMinutes() < Math.round(resetHour * 60)) d.setDate(d.getDate() - 1);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/* ---------------- reset time ---------------- */

const RESET_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Minutes after midnight for an "HH:MM" string, or null when it isn't one. */
function parseResetTime(text) {
  const m = RESET_TIME.exec(String(text ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** "HH:MM" for minutes after midnight. */
function formatResetTime(minutes) {
  const m = Math.round(minutes);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Has the player set their own reset time? (The data's `resetHour` is only a stand-in until they do.) */
function hasResetTime(trust) {
  return parseResetTime(trust.resetTime) !== null;
}

/** When the game day rolls over, in local minutes after midnight: the player's own time or the data's default. */
function resetMinutes(trust, rules) {
  return parseResetTime(trust.resetTime) ?? Math.round(rules.resetHour * 60);
}

/**
 * Set the player's own reset time ("HH:MM", local), or pass an empty value to clear it (back to the default, unset).
 * Today's counters are kept: they count for the game day the new time puts "now" in.
 * Returns false (and changes nothing) when `value` isn't a valid time.
 */
function setResetTime(trust, rules, value, now = Date.now()) {
  if (value && parseResetTime(value) === null) return false;
  normalizeTrust(trust, rules, Object.keys(trust.chars || {}), now); // settle the day under the old time first
  if (value) trust.resetTime = formatResetTime(parseResetTime(value));
  else delete trust.resetTime;
  const day = gameDay(now, resetMinutes(trust, rules) / 60);
  trust.totalDate = day;
  for (const c of Object.values(trust.chars)) c.date = day;
  return true;
}

/* ---------------- state upkeep ---------------- */

/** Characters that have Trust (everyone except `rules.excluded`), in data order. */
function trustCharacters(data) {
  const skip = new Set(data.trust.excluded || []);
  return [...data.characters.keys()].filter((id) => !skip.has(id));
}

const clampInt = (v, lo, hi, fallback) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/**
 * Make `trust` fit the current data and roll the daily counters over if the game day changed.
 * Safe to call on every render. Returns true when anything changed (so the caller can save).
 */
function normalizeTrust(trust, rules, ids, now = Date.now()) {
  const before = JSON.stringify(trust);
  if (trust.resetTime !== undefined && !hasResetTime(trust)) delete trust.resetTime;
  const day = gameDay(now, resetMinutes(trust, rules) / 60);
  const { perCharacter } = rules.limits;

  if (!trust.chars || typeof trust.chars !== "object") trust.chars = {};
  if (!Array.isArray(trust.priority)) trust.priority = [];
  if (!Array.isArray(trust.log)) trust.log = [];

  if (trust.totalDate !== day) {
    trust.totalGiven = 0;
    trust.totalDates = 0;
    trust.totalDate = day;
    trust.log = [];
  }
  trust.totalGiven = clampInt(trust.totalGiven, 0, rules.limits.total, 0);
  trust.totalDates = clampInt(trust.totalDates, 0, rules.dates?.total ?? 0, 0);

  const known = new Set(ids);
  for (const id of Object.keys(trust.chars)) if (!known.has(id)) delete trust.chars[id];
  for (const id of ids) {
    const c = (trust.chars[id] ||= {});
    c.exp = clampInt(c.exp, 0, Number.MAX_SAFE_INTEGER, 0);
    c.target = clampInt(c.target, 2, rules.maxLevel, rules.maxLevel);
    if (c.mode === "purple") c.mode = "preferred-purple";
    else if (c.mode === "gold") c.mode = "preferred-gold";
    if (!GIFT_MODES.includes(c.mode)) c.mode = rules.defaultMode;
    if (c.date !== day) {
      c.given = 0;
      c.date = day;
    }
    c.given = clampInt(c.given, 0, perCharacter, 0);
  }

  const seen = new Set();
  trust.priority = trust.priority.filter((p) => p && known.has(p.id) && !seen.has(p.id) && seen.add(p.id)).slice(0, rules.limits.total);
  for (const p of trust.priority) p.perDay = clampInt(p.perDay, 1, perCharacter, perCharacter);
  while (usedSlots(trust) > rules.limits.total) {
    let trimmed = false;
    for (let k = trust.priority.length - 1; k >= 0; k--) {
      if (trust.priority[k].perDay > 1) {
        trust.priority[k].perDay -= 1;
        trimmed = true;
        break;
      }
    }
    if (!trimmed) break;
  }
  trust.log = trust.log.filter((e) => e && known.has(e.id));

  return JSON.stringify(trust) !== before;
}

/* ---------------- gifting ---------------- */

/** Why `id` can't be gifted right now: "reached" | "char-limit" | "total-limit", or null if it can. */
function giftBlock(trust, rules, id) {
  const c = trust.chars[id];
  if (c.exp >= totalToLevel(rules, c.target)) return "reached";
  if (c.given >= rules.limits.perCharacter) return "char-limit";
  if (trust.totalGiven >= rules.limits.total) return "total-limit";
  return null;
}

/**
 * Give one gift of the character's chosen type. Returns the log entry, or null if blocked.
 * Trust EXP is a plain running total (overflow carries into the next level); `target` only
 * decides when to stop offering gifts.
 */
function giveGift(trust, rules, id, now = Date.now()) {
  normalizeTrust(trust, rules, Object.keys(trust.chars), now);
  const c = trust.chars[id];
  if (!c || giftBlock(trust, rules, id)) return null;
  const gift = giftInfo(rules, c.mode);
  c.exp += gift.exp;
  c.given += 1;
  trust.totalGiven += 1;
  const entry = { id, mode: c.mode, exp: gift.exp, cost: gift.cost, ts: now };
  trust.log.push(entry);
  return entry;
}

/** Why `id` can't go on a date right now: "reached" | "date-limit", or null if it can. Dates are limited per day across everyone, not per companion. */
function dateBlock(trust, rules, id) {
  const c = trust.chars[id];
  if (c.exp >= totalToLevel(rules, c.target)) return "reached";
  if (trust.totalDates >= rules.dates.total) return "date-limit";
  return null;
}

/** Take `id` on a date: flat Trust EXP, one of the day's shared dates. Returns the log entry, or null if blocked. */
function giveDate(trust, rules, id, now = Date.now()) {
  normalizeTrust(trust, rules, Object.keys(trust.chars), now);
  const c = trust.chars[id];
  if (!c || dateBlock(trust, rules, id)) return null;
  c.exp += rules.dates.exp;
  trust.totalDates += 1;
  const entry = { id, kind: "date", exp: rules.dates.exp, cost: 0, ts: now };
  trust.log.push(entry);
  return entry;
}

/** Undo today's most recent gift or date. Returns the undone entry, or null. */
function undoGift(trust) {
  const last = trust.log.pop();
  if (!last) return null;
  const c = trust.chars[last.id];
  const isDate = last.kind === "date";
  if (c) {
    c.exp = Math.max(0, c.exp - last.exp);
    if (!isDate) c.given = Math.max(0, c.given - 1);
  }
  if (isDate) trust.totalDates = Math.max(0, trust.totalDates - 1);
  else trust.totalGiven = Math.max(0, trust.totalGiven - 1);
  return last;
}

/** Give every priority character their remaining daily gifts (in priority order). Returns how many were given. */
function quickGift(trust, rules, now = Date.now()) {
  normalizeTrust(trust, rules, Object.keys(trust.chars), now);
  let n = 0;
  for (const p of [...trust.priority]) {
    const c = trust.chars[p.id];
    if (!c) continue;
    const want = Math.max(0, p.perDay - c.given);
    for (let i = 0; i < want; i++) {
      if (!giveGift(trust, rules, p.id, now)) break;
      n++;
    }
  }
  return n;
}

/** Set a character's Trust from a level and the EXP earned inside it (what the game's profile shows). */
function setTrust(trust, rules, id, level, within) {
  const lvl = clampInt(level, 1, rules.maxLevel, 1);
  const max = levelTable(rules).steps[lvl] ?? 0;
  trust.chars[id].exp = totalToLevel(rules, lvl) + (lvl >= rules.maxLevel ? 0 : clampInt(within, 0, max, 0));
}

/* ---------------- priority list ---------------- */

/** Slots (gifts per day) all priority characters use together. */
const usedSlots = (trust) => trust.priority.reduce((n, p) => n + p.perDay, 0);

/**
 * Add or remove a priority character. Total slots/day never pass `limits.total`. A new character
 * takes the free slots (up to the per-character maximum); if none are free it starts at 1 and the
 * lowest-priority earlier character gives up a slot (working upward, never below 1). Higher
 * priorities keep their slots. Returns false when there is no room at all: every slot is used and
 * everyone is already at 1/day, so someone has to be un-prioritized first.
 */
function togglePriority(trust, rules, id) {
  const i = trust.priority.findIndex((p) => p.id === id);
  if (i >= 0) {
    trust.priority.splice(i, 1);
    return true;
  }
  const { total, perCharacter } = rules.limits;
  if (trust.priority.length + 1 > total) return false; // everyone needs at least 1 slot
  if (usedSlots(trust) >= total) {
    for (let k = trust.priority.length - 1; k >= 0; k--) {
      if (trust.priority[k].perDay > 1) {
        trust.priority[k].perDay -= 1;
        break;
      }
    }
  }
  trust.priority.push({ id, perDay: Math.min(perCharacter, total - usedSlots(trust)) });
  return true;
}

function stepPerDay(trust, rules, id, delta) {
  const p = trust.priority.find((x) => x.id === id);
  if (!p) return;
  const room = rules.limits.total - (usedSlots(trust) - p.perDay);
  p.perDay = clampInt(p.perDay + delta, 1, Math.min(rules.limits.perCharacter, Math.max(1, room)), p.perDay);
}

function movePriority(trust, id, dir) {
  const i = trust.priority.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= trust.priority.length) return;
  [trust.priority[i], trust.priority[j]] = [trust.priority[j], trust.priority[i]];
}

/* ---------------- projections ---------------- */

/** What it takes to get one character from where they are to their target, using their chosen gift. */
function projectCharacter(trust, rules, id) {
  const c = trust.chars[id];
  const gift = giftInfo(rules, c.mode);
  const remaining = Math.max(0, totalToLevel(rules, c.target) - c.exp);
  const p = trust.priority.find((x) => x.id === id);
  const perDay = p ? p.perDay : rules.limits.perCharacter;
  const gifts = Math.ceil(remaining / gift.exp);
  return {
    gift,
    remaining,
    perDay,
    gifts,
    days: Math.ceil(gifts / perDay),
    cost: gifts * gift.cost,
    dailyCost: perDay * gift.cost,
  };
}

/**
 * Everyone gifted toward their target at once, sharing the daily total limit (and each
 * character's own limit). Gifts are handed out one at a time in `ids` order. Returns the
 * days until all targets are met and the Antique Coins spent.
 */
function projectAll(trust, rules, ids) {
  const work = ids
    .map((id) => {
      const c = trust.chars[id];
      const gift = giftInfo(rules, c.mode);
      return { id, gift, rem: Math.max(0, totalToLevel(rules, c.target) - c.exp) };
    })
    .filter((w) => w.rem > 0);

  const { perCharacter, total } = rules.limits;
  const MAX_DAYS = 3650; // safety net against bad data
  let days = 0;
  let cost = 0;
  let left = work;
  while (left.length && days < MAX_DAYS) {
    days++;
    let budget = total;
    const today = new Map(left.map((w) => [w.id, 0]));
    let moved = true;
    while (budget > 0 && moved) {
      moved = false;
      for (const w of left) {
        if (budget <= 0) break;
        if (w.rem <= 0 || today.get(w.id) >= perCharacter) continue;
        w.rem -= w.gift.exp;
        cost += w.gift.cost;
        today.set(w.id, today.get(w.id) + 1);
        budget--;
        moved = true;
      }
    }
    left = left.filter((w) => w.rem > 0);
  }
  return { days, cost };
}

export {
  GIFT_MODES,
  freshTrust,
  totalToLevel,
  levelOf,
  levelProgress,
  giftInfo,
  savingBetween,
  preferredGifts,
  gameDay,
  trustCharacters,
  normalizeTrust,
  setResetTime,
  hasResetTime,
  resetMinutes,
  formatResetTime,
  parseResetTime,
  giftBlock,
  giveGift,
  dateBlock,
  giveDate,
  undoGift,
  quickGift,
  setTrust,
  togglePriority,
  stepPerDay,
  movePriority,
  projectCharacter,
  projectAll,
};
