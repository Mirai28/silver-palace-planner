/**
 * Compare needs against the player's inventory.
 *
 * `fulfil(needs, inventory, data)` returns one row per needed item:
 *   { need, have, short, craft, status }
 * where status is
 *   "full"   everything needed is covered (possibly after crafting)
 *   "none"   something is still missing
 *   "nodim"  exp items only: the pool is short, the shortfall is shown on one card
 *
 * `consume(needs, inventory, data)` returns the inventory after paying `needs`,
 * performing any crafts that are needed first. Used by "Mark done".
 */
import { consumeGroup, solveGroup } from "./tiers.js";

function expKinds(data) {
  return {
    "exp-character": data.progression.characterExpItems,
    "exp-motive": data.progression.motiveExpItems,
  };
}

function fulfil(needs, inventory, data) {
  const rows = {};
  const num = (slug) => {
    const n = Number(inventory[slug]);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  // 1. tiered groups
  for (const [gid, group] of Object.entries(data.groups)) {
    const need = group.tiers.map((s) => needs[s] || 0);
    if (!need.some(Boolean)) continue;
    const have = group.tiers.map(num);
    const { short, craft } = solveGroup(need, have, group.craftRatio);
    group.tiers.forEach((slug, t) => {
      rows[slug] = { need: need[t], have: have[t], short: short[t], craft: craft[t], status: short[t] > 0 ? "none" : "full", group: gid };
    });
  }

  // 2. exp items are a pool: any combination of items may cover the total exp
  const handled = new Set(Object.keys(rows));
  for (const items of Object.values(expKinds(data))) {
    const slugs = items.map((e) => e.item);
    if (!slugs.some((s) => needs[s])) continue;
    const neededExp = items.reduce((sum, e) => sum + (needs[e.item] || 0) * e.exp, 0);
    const ownedExp = items.reduce((sum, e) => sum + num(e.item) * e.exp, 0);
    const smallest = [...items].sort((a, b) => a.exp - b.exp)[0];
    const deficit = Math.max(0, neededExp - ownedExp);
    for (const e of items) {
      handled.add(e.item);
      let short = 0;
      let status = "full";
      if (deficit > 0) {
        status = e === smallest ? "none" : "nodim";
        if (e === smallest) short = Math.ceil(deficit / e.exp);
      }
      rows[e.item] = { need: needs[e.item] || 0, have: num(e.item), short, craft: 0, status, pool: true };
    }
  }

  // 3. everything else is a plain comparison
  for (const [slug, need] of Object.entries(needs)) {
    if (handled.has(slug) || need <= 0) continue;
    const have = num(slug);
    rows[slug] = { need, have, short: Math.max(0, need - have), craft: 0, status: have >= need ? "full" : "none" };
  }
  return rows;
}

/** True when the rows from `fulfil` show anything the inventory cannot cover (even after crafting). */
function hasShortfall(rows) {
  return Object.values(rows).some((r) => r.short > 0);
}

/** Inventory after paying `needs` (never negative). */
function consume(needs, inventory, data) {
  const inv = { ...inventory };
  const num = (slug) => {
    const n = Number(inv[slug]);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const done = new Set();
  for (const group of Object.values(data.groups)) {
    const need = group.tiers.map((s) => needs[s] || 0);
    if (!need.some(Boolean)) continue;
    const next = consumeGroup(need, group.tiers.map(num), group.craftRatio);
    group.tiers.forEach((s, t) => {
      inv[s] = next[t];
      done.add(s);
    });
  }

  for (const items of Object.values(expKinds(data))) {
    let remaining = items.reduce((sum, e) => sum + (needs[e.item] || 0) * e.exp, 0);
    if (remaining <= 0) continue;
    const sorted = [...items].sort((a, b) => a.exp - b.exp);
    for (const e of sorted) {
      done.add(e.item);
      if (remaining <= 0) continue;
      const take = Math.min(num(e.item), Math.ceil(remaining / e.exp));
      inv[e.item] = num(e.item) - take;
      remaining -= take * e.exp;
    }
    // Emulate the game's auto-place: refund unused overshoot in the lowest-tier item only.
    if (remaining < 0) {
      const smallest = sorted[0];
      const refund = Math.floor(-remaining / smallest.exp);
      if (refund > 0) inv[smallest.item] = num(smallest.item) + refund;
    }
  }

  for (const [slug, need] of Object.entries(needs)) {
    if (done.has(slug)) continue;
    inv[slug] = Math.max(0, num(slug) - need);
  }
  return inv;
}

/** Add two { slug: count } maps. */
function sumNeeds(list) {
  const total = {};
  for (const needs of list) for (const [k, v] of Object.entries(needs)) total[k] = (total[k] || 0) + v;
  return total;
}

export { fulfil, consume, hasShortfall, sumNeeds };
