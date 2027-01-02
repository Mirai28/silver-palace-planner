/**
 * Level checkpoints.
 *
 * Characters and motives level up in stages separated by ascensions:
 *   1 ... 20 -> (ascend) 20A ... 30 -> 30A ... 80
 * A checkpoint is one of these resting points. "20" means level 20 with the
 * cap still at 20; "20A" means level 20 after ascending (cap 30).
 *
 * Planner settings store checkpoint ids ("1", "20", "20A", ...).
 */
  /** Ordered checkpoints for a character or motive. */
function checkpoints(type, progression) {
  const ascLevels = progression.ascensionLevels; // [20,30,...,70]
  const list = [{ id: "1", level: 1, asc: 0 }];
  ascLevels.forEach((lvl, i) => {
    list.push({ id: String(lvl), level: lvl, asc: i });
    list.push({ id: `${lvl}A`, level: lvl, asc: i + 1, ascended: true });
  });
  list.push({ id: String(progression.maxLevel), level: progression.maxLevel, asc: ascLevels.length });
  if (type === "motive") {
    // Motives have one more ascension at the level cap (uses a Key item).
    list.push({ id: `${progression.maxLevel}A`, level: progression.maxLevel, asc: ascLevels.length + 1, ascended: true });
  }
  return list;
}

function checkpointIndex(list, id) {
  const i = list.findIndex((c) => c.id === String(id));
  return i < 0 ? 0 : i;
}

/** Exp and Ounce needed to level from level `a` to level `b` using a per-level curve. */
function expBetween(curve, a, b) {
  let exp = 0;
  let money = 0;
  for (let lvl = a; lvl < b; lvl++) {
    const row = curve[lvl - 1];
    if (!row) continue;
    exp += row[0];
    money += row[1];
  }
  return { exp, money };
}

/**
 * Cover `totalExp` with exp items, wasting as little as possible.
 * @param {{item:string, exp:number}[]} expItems  any order
 * @returns {Record<string, number>} item slug -> count
 */
function expToItems(totalExp, expItems) {
  if (totalExp <= 0) return {};
  const sorted = [...expItems].sort((x, y) => y.exp - x.exp); // largest first

  // best(rem, idx) -> { waste, count, picks[] } using items idx..end
  const memo = new Map();
  function best(rem, idx) {
    if (rem <= 0) return { waste: -rem, count: 0, picks: [] };
    if (idx === sorted.length - 1) {
      const n = Math.ceil(rem / sorted[idx].exp);
      return { waste: n * sorted[idx].exp - rem, count: n, picks: [[idx, n]] };
    }
    const key = `${rem}|${idx}`;
    if (memo.has(key)) return memo.get(key);
    const e = sorted[idx].exp;
    const k = Math.floor(rem / e);
    const a = best(rem - k * e, idx + 1); // use k of this item, finish with smaller ones
    let res = { waste: a.waste, count: a.count + k, picks: k ? [[idx, k], ...a.picks] : a.picks };
    const optB = { waste: (k + 1) * e - rem, count: k + 1, picks: [[idx, k + 1]] }; // overshoot with one more
    if (optB.waste < res.waste || (optB.waste === res.waste && optB.count < res.count)) res = optB;
    if (k > 0) {
      const c = best(rem - (k - 1) * e, idx + 1); // try one fewer so smaller items can hit exact totals (e.g. 6000 = 3x2000)
      const optC = { waste: c.waste, count: c.count + k - 1, picks: k - 1 ? [[idx, k - 1], ...c.picks] : c.picks };
      if (optC.waste < res.waste || (optC.waste === res.waste && optC.count < res.count)) res = optC;
    }
    memo.set(key, res);
    return res;
  }

  const result = {};
  for (const [idx, n] of best(totalExp, 0).picks) result[sorted[idx].item] = n;
  return result;
}

export { checkpoints, checkpointIndex, expBetween, expToItems };
