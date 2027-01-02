import test from "node:test";
import assert from "node:assert/strict";
import { loadGameData } from "./helpers.mjs";
import {
  freshTrust,
  gameDay,
  giftInfo,
  giveDate,
  giveGift,
  levelOf,
  levelProgress,
  movePriority,
  normalizeTrust,
  preferredGifts,
  projectAll,
  projectCharacter,
  hasResetTime,
  parseResetTime,
  quickGift,
  resetMinutes,
  savingBetween,
  setResetTime,
  setTrust,
  stepPerDay,
  togglePriority,
  totalToLevel,
  trustCharacters,
  undoGift,
} from "../js/core/trust.js";

const data = await loadGameData();
const rules = data.trust;
const ids = trustCharacters(data);
const NOON = new Date(2026, 11, 17, 12, 0).getTime();

function setup() {
  const t = freshTrust();
  normalizeTrust(t, rules, ids, NOON);
  return t;
}

/* ---------- levels ---------- */

test("trust: level totals match the in-game table", () => {
  const expected = { 2: 300, 3: 800, 4: 1600, 5: 2800, 6: 4300, 7: 6100, 8: 8100, 9: 10600, 10: 13600 };
  for (const [lv, total] of Object.entries(expected)) assert.equal(totalToLevel(rules, Number(lv)), total, `Lv ${lv}`);
});

test("trust: level and progress from total EXP", () => {
  assert.equal(levelOf(rules, 0), 1);
  assert.equal(levelOf(rules, 299), 1);
  assert.equal(levelOf(rules, 300), 2);
  assert.equal(levelOf(rules, 13600), 10);
  assert.equal(levelOf(rules, 99999), 10);
  assert.deepEqual(levelProgress(rules, 1000), { level: 3, current: 200, needed: 800, fraction: 0.25 });
  assert.equal(levelProgress(rules, 13600).fraction, 1);
});

/* ---------- gifts ---------- */

test("trust: gift EXP is flat, preferred only, and non-preferred modes are rejected", () => {
  assert.equal(giftInfo(rules, "preferred-purple").exp, 200);
  assert.equal(giftInfo(rules, "preferred-gold").exp, 400);
  assert.throws(() => giftInfo(rules, "purple"));
  assert.throws(() => giftInfo(rules, "gold"));
  assert.throws(() => giftInfo(rules, "rainbow"));
});

test("trust: gifts to reach Lv 10 and their Antique Coins match the guide", () => {
  const t = setup();
  const expected = { "preferred-purple": [68, 136000], "preferred-gold": [34, 340000] };
  for (const [mode, [gifts, cost]] of Object.entries(expected)) {
    t.chars[ids[0]].mode = mode;
    const p = projectCharacter(t, rules, ids[0]);
    assert.equal(p.gifts, gifts, `${mode} gifts`);
    assert.equal(p.cost, cost, `${mode} cost`);
  }
});

test("trust: days to Lv 10 at 3 gifts a day (12 preferred gold, 23 preferred purple)", () => {
  const t = setup();
  t.chars[ids[0]].mode = "preferred-gold";
  assert.equal(projectCharacter(t, rules, ids[0]).days, 12);
  t.chars[ids[0]].mode = "preferred-purple";
  assert.equal(projectCharacter(t, rules, ids[0]).days, 23);
});

test("trust: preferred purple saves 204,000 Antique Coins over preferred gold", () => {
  assert.equal(savingBetween(rules, "preferred-purple", "preferred-gold"), 204000);
});

test("trust: priority gifts-per-day changes the days estimate", () => {
  const t = setup();
  togglePriority(t, rules, ids[0]);
  stepPerDay(t, rules, ids[0], -1);
  assert.equal(projectCharacter(t, rules, ids[0]).perDay, 2);
  assert.equal(projectCharacter(t, rules, ids[0]).days, 34); // 68 gifts / 2
  stepPerDay(t, rules, ids[0], -5);
  assert.equal(t.priority[0].perDay, 1);
  stepPerDay(t, rules, ids[0], 9);
  assert.equal(t.priority[0].perDay, rules.limits.perCharacter);
});

/* ---------- daily limits ---------- */

test("trust: at most 3 gifts per companion per day", () => {
  const t = setup();
  for (let i = 0; i < 3; i++) assert.ok(giveGift(t, rules, ids[0], NOON));
  assert.equal(giveGift(t, rules, ids[0], NOON), null);
  assert.equal(t.chars[ids[0]].exp, 600); // 3 x preferred purple
  assert.equal(t.totalGiven, 3);
});

test("trust: at most 12 gifts a day across all companions, so only 4 companions get their 3", () => {
  const t = setup();
  let given = 0;
  for (const id of ids) for (let i = 0; i < 3; i++) if (giveGift(t, rules, id, NOON)) given++;
  assert.equal(given, 12);
  assert.equal(t.totalGiven, 12);
  assert.equal(ids.filter((id) => t.chars[id].given === 3).length, 4);
});

test("trust: counters reset at the reset hour", () => {
  const t = setup();
  giveGift(t, rules, ids[0], NOON);
  const before = new Date(2026, 11, 18, rules.resetHour - 1, 59).getTime(); // still the 17th
  normalizeTrust(t, rules, ids, before);
  assert.equal(t.totalGiven, 1);
  const after = new Date(2026, 11, 18, rules.resetHour, 0).getTime();
  normalizeTrust(t, rules, ids, after);
  assert.equal(t.totalGiven, 0);
  assert.equal(t.chars[ids[0]].given, 0);
  assert.equal(t.log.length, 0);
  assert.equal(t.chars[ids[0]].exp, 200); // EXP is kept
  assert.equal(gameDay(new Date(2026, 0, 1, 2, 0).getTime(), 5), "2025-12-31");
});

test("trust: the player can set their own reset time", () => {
  const t = setup();
  assert.equal(hasResetTime(t), false);
  assert.equal(resetMinutes(t, rules), rules.resetHour * 60);
  assert.equal(setResetTime(t, rules, "03:30", NOON), true);
  assert.equal(hasResetTime(t), true);
  assert.equal(t.resetTime, "03:30");
  giveGift(t, rules, ids[0], NOON);
  normalizeTrust(t, rules, ids, new Date(2026, 11, 18, 3, 29).getTime()); // still the 17th
  assert.equal(t.totalGiven, 1);
  normalizeTrust(t, rules, ids, new Date(2026, 11, 18, 3, 30).getTime());
  assert.equal(t.totalGiven, 0);
  assert.equal(gameDay(new Date(2026, 0, 1, 5, 20).getTime(), 5 + 20 / 60), "2026-01-01");
  assert.equal(gameDay(new Date(2026, 0, 1, 5, 19).getTime(), 5 + 20 / 60), "2025-12-31");
});

test("trust: setting the default time still counts as set; clearing unsets it", () => {
  const t = setup();
  assert.equal(setResetTime(t, rules, "05:00", NOON), true);
  assert.equal(hasResetTime(t), true);
  assert.equal(setResetTime(t, rules, "", NOON), true);
  assert.equal(hasResetTime(t), false);
  assert.equal("resetTime" in t, false);
});

test("trust: changing the reset time keeps today's counters", () => {
  const t = setup();
  const at4 = new Date(2026, 11, 18, 4, 0).getTime(); // still the 17th under 05:00
  giveGift(t, rules, ids[0], at4);
  assert.equal(setResetTime(t, rules, "03:00", at4), true); // now the 18th, but the gift still counts
  assert.equal(t.totalGiven, 1);
  assert.equal(t.chars[ids[0]].given, 1);
  normalizeTrust(t, rules, ids, new Date(2026, 11, 18, 12, 0).getTime());
  assert.equal(t.totalGiven, 1);
});

test("trust: an invalid reset time is refused and a bad saved one is dropped", () => {
  const t = setup();
  assert.equal(parseResetTime("25:00"), null);
  assert.equal(parseResetTime("5:00"), null);
  assert.equal(parseResetTime("05:30"), 330);
  assert.equal(setResetTime(t, rules, "nope", NOON), false);
  assert.equal("resetTime" in t, false);
  t.resetTime = "garbage";
  normalizeTrust(t, rules, ids, NOON);
  assert.equal("resetTime" in t, false);
  assert.equal(resetMinutes(t, rules), rules.resetHour * 60);
});

test("trust: no more gifts once the target level is reached", () => {
  const t = setup();
  t.chars[ids[0]].target = 2;
  t.chars[ids[0]].mode = "preferred-gold";
  assert.ok(giveGift(t, rules, ids[0], NOON)); // 400 >= 300
  assert.equal(giveGift(t, rules, ids[0], NOON), null);
  assert.equal(t.chars[ids[0]].exp, 400); // overflow is kept, not capped
});

test("trust: undo takes back the last gift", () => {
  const t = setup();
  giveGift(t, rules, ids[0], NOON);
  giveGift(t, rules, ids[1], NOON);
  assert.equal(undoGift(t).id, ids[1]);
  assert.equal(t.chars[ids[1]].exp, 0);
  assert.equal(t.totalGiven, 1);
  assert.equal(t.chars[ids[1]].given, 0);
  undoGift(t);
  assert.equal(undoGift(t), null);
  assert.equal(t.totalGiven, 0);
});

test("trust: dates give flat EXP, two a day shared by everyone", () => {
  const t = setup();
  assert.equal(giveDate(t, rules, ids[0], NOON).exp, 30);
  assert.ok(giveDate(t, rules, ids[1], NOON)); // a different companion, same day
  assert.equal(giveDate(t, rules, ids[2], NOON), null);
  assert.equal(giveDate(t, rules, ids[0], NOON), null);
  assert.equal(t.totalDates, 2);
  assert.equal(t.chars[ids[0]].exp, 30);
  assert.equal(t.chars[ids[1]].exp, 30);
  assert.equal(t.totalGiven, 0); // dates don't use up gifts
  assert.equal(t.chars[ids[0]].given, 0);
});

test("trust: undo takes back a date and frees its slot, leaving gifts alone", () => {
  const t = setup();
  giveGift(t, rules, ids[0], NOON);
  giveDate(t, rules, ids[0], NOON);
  const undone = undoGift(t);
  assert.equal(undone.kind, "date");
  assert.equal(t.totalDates, 0);
  assert.equal(t.totalGiven, 1);
  assert.equal(t.chars[ids[0]].given, 1);
  assert.equal(t.chars[ids[0]].exp, 200); // only the gift remains
  assert.ok(giveDate(t, rules, ids[1], NOON));
});

test("trust: dates reset at the reset hour and stop at the target level", () => {
  const t = setup();
  giveDate(t, rules, ids[0], NOON);
  giveDate(t, rules, ids[0], NOON);
  normalizeTrust(t, rules, ids, new Date(2026, 11, 18, rules.resetHour, 0).getTime());
  assert.equal(t.totalDates, 0);
  assert.equal(t.chars[ids[0]].exp, 60); // EXP is kept
  t.chars[ids[1]].target = 2;
  t.chars[ids[1]].exp = 290;
  assert.ok(giveDate(t, rules, ids[1], NOON + 86400000)); // reaches 320
  assert.equal(giveDate(t, rules, ids[1], NOON + 86400000), null);
});

test("trust: quick gift serves priority characters in order, within the limits", () => {
  const t = setup();
  for (const id of ids.slice(0, 5)) togglePriority(t, rules, id); // 4th is full at 12, so the 5th starts at 1 and the 4th drops to 2: [3, 3, 3, 2, 1]
  assert.equal(quickGift(t, rules, NOON), 12);
  assert.deepEqual(ids.slice(0, 5).map((id) => t.chars[id].given), [3, 3, 3, 2, 1]);
  assert.equal(quickGift(t, rules, NOON), 0);
});

test("trust: quick gift respects gifts already given today and never exceeds perDay", () => {
  const t = setup();
  togglePriority(t, rules, ids[0]);
  stepPerDay(t, rules, ids[0], -2); // perDay = 1
  assert.equal(quickGift(t, rules, NOON), 1);
  assert.equal(quickGift(t, rules, NOON), 0);
  assert.equal(t.chars[ids[0]].given, 1);
});

test("trust: priority list can be reordered", () => {
  const t = setup();
  for (const id of ids.slice(0, 3)) togglePriority(t, rules, id);
  movePriority(t, ids[2], -1);
  assert.deepEqual(t.priority.map((p) => p.id), [ids[0], ids[2], ids[1]]);
  movePriority(t, ids[0], -1); // already first
  assert.equal(t.priority[0].id, ids[0]);
});

/* ---------- editing / overall ---------- */

test("trust: setTrust takes a level and EXP within it", () => {
  const t = setup();
  setTrust(t, rules, ids[0], 4, 250);
  assert.equal(t.chars[ids[0]].exp, 1850);
  setTrust(t, rules, ids[0], 4, 99999); // clamped to the level's size
  assert.equal(t.chars[ids[0]].exp, 2800);
  setTrust(t, rules, ids[0], 10, 500);
  assert.equal(t.chars[ids[0]].exp, 13600);
});

test("trust: overall projection shares the daily limit across companions", () => {
  const t = setup();
  const only = ids.slice(0, 4);
  for (const id of ids) t.chars[id].target = 2; // 300 EXP = 2 preferred purple gifts each
  const p = projectAll(t, rules, only);
  assert.equal(p.cost, 4 * 2 * 2000);
  assert.equal(p.days, 1); // 8 gifts fit in one day
  const all = projectAll(t, rules, ids); // 19 companions x 2 gifts = 38 gifts, 12 a day
  assert.equal(all.days, 4);
  assert.equal(all.cost, 38 * 2000);
});

test("trust: the Detective has no Trust, everyone else does", () => {
  assert.ok(!ids.includes("detective"));
  assert.equal(ids.length, data.characters.size - 1);
});

test("trust: normalising repairs bad saved data, migrates legacy modes, and caps priority slots", () => {
  const t = {
    chars: {
      [ids[0]]: { exp: -5, target: 99, mode: "nonsense", given: 50, date: "x" },
      [ids[1]]: { exp: 0, target: 10, mode: "purple", given: 0, date: "x" },
      [ids[2]]: { exp: 0, target: 10, mode: "gold", given: 0, date: "x" },
      ghost: { exp: 1 },
    },
    priority: [{ id: "ghost" }, { id: ids[0], perDay: 9 }, { id: ids[0], perDay: 1 }, ...ids.slice(1, 6).map((id) => ({ id, perDay: 3 }))],
    log: [{ id: "ghost", exp: 1 }],
    totalGiven: 99,
  };
  normalizeTrust(t, rules, ids, NOON);
  const c = t.chars[ids[0]];
  assert.deepEqual([c.exp, c.target, c.mode, c.given], [0, 10, "preferred-purple", 0]);
  assert.equal(t.chars[ids[1]].mode, "preferred-purple");
  assert.equal(t.chars[ids[2]].mode, "preferred-gold");
  assert.equal(t.chars.ghost, undefined);
  assert.equal(t.priority.reduce((n, p) => n + p.perDay, 0), rules.limits.total);
  assert.ok(t.priority.every((p) => p.perDay >= 1 && p.perDay <= rules.limits.perCharacter));
  assert.equal(t.log.length, 0);
  assert.ok(t.totalGiven <= rules.limits.total);
});

test("trust: preferred gifts are listed by rarity for each companion", () => {
  assert.deepEqual(preferredGifts(data.gifts, "alf"), { purple: ["Bunny Milk Sweets", "Automaton Cat Doll"], gold: ["Silverium Terrarium"] });
  assert.deepEqual(preferredGifts(data.gifts, "rex"), { purple: ["Enamel Pocket Watch"], gold: ["Small Weights Set"] });
  assert.deepEqual(preferredGifts(data.gifts, "gucia").gold, ["Pocket Silverium Calliper", "Silverium Terrarium"]);
  assert.deepEqual(preferredGifts(data.gifts, "nobody"), { purple: [], gold: [] });
});

test("trust: priority slots never pass the daily total; earlier characters give up slots", () => {
  const t = setup();
  const { total, perCharacter } = rules.limits;
  const used = () => t.priority.reduce((n, p) => n + p.perDay, 0);
  for (const id of ids.slice(0, 5)) assert.ok(togglePriority(t, rules, id));
  assert.equal(used(), total);
  assert.deepEqual(t.priority.map((p) => p.perDay), [3, 3, 3, 2, 1]);
  assert.equal(t.priority.at(-1).perDay, 1, "the newcomer starts at 1 and higher priorities keep their slots");
  stepPerDay(t, rules, ids[0], 1);
  assert.equal(used(), total, "can't step past the total");
  for (const id of ids.slice(5, 12)) togglePriority(t, rules, id);
  assert.equal(used(), total);
  assert.equal(t.priority.length, 12);
  assert.ok(t.priority.every((p) => p.perDay === 1));
  assert.equal(togglePriority(t, rules, ids[12]), false, "12 prioritized at 1/day each: no room until someone is removed");
  assert.ok(perCharacter >= 1);
});
