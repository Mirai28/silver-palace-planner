/**
 * Tiered material groups: several items that craft upward at a fixed ratio
 * (e.g. 3 Instinct -> 1 Insight -> 1 Gauntlet -> 1 Legacy, each step 3:1).
 * Crafting only goes UP in Silver Palace, so spare low tiers can cover missing
 * high tiers, never the other way round.
 *
 * All functions are pure and work on plain arrays indexed by tier
 * (index 0 = lowest tier).
 */
const zeros = (n) => Array.from({ length: n }, () => 0);

/**
 * Work out how a player's stock covers a list of needs.
 *
 * @param {number[]} need   needed count per tier
 * @param {number[]} have   owned count per tier
 * @param {number}   ratio  lower-tier items per crafted higher-tier item
 * @returns {{
 *   covered: number[],  needed amount that stock + crafting can supply, per tier
 *   short:   number[],  amount still missing per tier
 *   craft:   number[],  crafts to perform INTO each tier (craft[0] is always 0)
 *   carry:   number[]
 * }}
 */
function solveGroup(need, have, ratio = 3) {
  const T = need.length;
  const carry = zeros(T); // items of tier t that spare lower tiers could be crafted into
  const effective = zeros(T);
  for (let t = 0; t < T; t++) {
    effective[t] = have[t] + carry[t];
    if (t + 1 < T) {
      const surplus = Math.max(0, effective[t] - need[t]);
      carry[t + 1] = Math.floor(surplus / ratio);
    }
  }

  // Walk down from the top to find the crafts that are really needed.
  const craft = zeros(T);
  for (let t = T - 1; t >= 1; t--) {
    const demand = need[t] + (t + 1 < T ? craft[t + 1] * ratio : 0);
    craft[t] = Math.min(carry[t], Math.max(0, demand - have[t]));
  }

  const covered = need.map((n, t) => Math.min(n, effective[t]));
  const short = need.map((n, t) => Math.max(0, n - effective[t]));
  return { covered, short, craft, carry };
}

/**
 * Pay `need` out of `have`, performing whatever crafts are required, and
 * return the new stock. Used by "Mark done". Never goes below zero.
 */
function consumeGroup(need, have, ratio = 3) {
  const { craft } = solveGroup(need, have, ratio);
  const out = have.slice();
  for (let t = 1; t < out.length; t++) {
    out[t - 1] -= craft[t] * ratio;
    out[t] += craft[t];
  }
  return out.map((v, t) => Math.max(0, v - need[t]));
}

/**
 * Craft `count` items of `targetTier` from lower tiers (cascading upward at `ratio`:1).
 * Returns the updated stock array, or null when lower tiers cannot cover the craft.
 */
function craftUp(have, targetTier, count, ratio = 3) {
  if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(targetTier) || targetTier < 1 || targetTier >= have.length) return null;
  const out = have.map((v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  });
  let need = count * ratio;
  for (let t = targetTier - 1; t >= 0; t--) {
    const use = Math.min(out[t], need);
    out[t] -= use;
    const short = need - use;
    if (short === 0) break;
    if (t === 0) return null;
    need = short * ratio;
  }
  out[targetTier] += count;
  return out;
}

export { solveGroup, consumeGroup, craftUp };
