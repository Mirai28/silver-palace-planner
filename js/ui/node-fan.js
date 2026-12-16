/** The stat-node fan (one branch per skill) used by the editor and the Partial modal. */
import { nodeTemplate, resolveCost } from "../core/data.js";
import { nodeStates } from "../core/needs.js";
import { ctx } from "./components.js";
import { esc, fmt } from "./dom.js";

const NODE_LABEL = ["", "Planned", "Unlocked"];

/** Stat icons, taken from the game data (p_talentattributecontenttable -> c_outsideattributedisplaytable). Keyed by the stat name used in data/characters; unknown stats get a generic icon. */
const STAT_ICONS = {
  "ATK %": "atk",
  "HP %": "hp",
  "DEF %": "def",
  "Ultimate Charge Efficiency": "charge",
  "Break Exploit": "break-exploit",
  "Break DMG": "break-dmg",
  "Ignis DMG Bonus": "ignis",
  "Fulmen DMG Bonus": "fulmen",
  "Glacies DMG Bonus": "glacies",
  "Gravitas DMG Bonus": "gravitas",
  "Radiatio DMG Bonus": "radiatio",
  "Alba DMG Bonus": "alba",
  "CRIT Rate": "crit",
  "Resonance CRIT": "resonance-crit",
  "Healing Bonus": "heal",
};
/** Drawn as a CSS mask so the icon takes the node's text colour (locked / planned / unlocked). The url is set inline, not via a CSS variable, so it resolves against the page rather than css/. */
const statIcon = (stat = "") =>
  `<span class="stat-ico" aria-hidden="true" style="-webkit-mask-image:url(assets/img/stats/${STAT_ICONS[stat] || "other"}.png);mask-image:url(assets/img/stats/${STAT_ICONS[stat] || "other"}.png)"></span>`;

/** Split n nodes over b branches, giving the extras to the branches nearest the middle-left/right (5 branches, 12 nodes -> 2,3,2,3,2). */
function branchCounts(n, b) {
  const counts = Array(b).fill(Math.floor(n / b));
  const rem = n - counts[0] * b;
  for (let j = 0; j < rem; j++) counts[Math.min(b - 1, Math.floor(((j + 0.5) * b) / rem))]++;
  return counts;
}

/**
 * Stat nodes drawn as a fan of branches, one per skill, like the in-game Character Methods screen.
 * The game doesn't tie nodes to skills, so nodes are numbered by cost (#1 cheapest) and laid out
 * tier by tier: the cheap ones sit at the base of each branch, the dearest at the tips.
 */
function nodeSection(owner, settings, { states: given, attrs } = {}) {
  const { data } = ctx;
  const template = nodeTemplate(owner, data);
  const states = given || nodeStates(settings.nodes, template.length);
  const skills = owner.skills || [];
  const B = Math.max(1, skills.length);
  const counts = branchCounts(template.length, B);
  const W = 1000,
    Y0 = 70,
    H = 400; // crop the viewBox to just the node area
  const ty = (y) => ((y - Y0) / H) * 100;
  const orbs = Array.from({ length: B }, (_, b) => {
    const f = B === 1 ? 0.5 : b / (B - 1);
    const c = f - 0.5;
    return { x: 120 + f * 760, y: 515 + (1 - 4 * c * c) * 100, ex: 120 + f * 760, ey: 50 };
  });
  // tier-major assignment of node indexes to branches
  const slots = Array.from({ length: B }, () => []);
  for (let tier = 0, next = 0; next < template.length; tier++)
    for (let b = 0; b < B && next < template.length; b++) if (counts[b] > tier) slots[b].push(next++);

  const tiers = Math.max(...counts);
  const rowGap = tiers > 1 ? 270 / (tiers - 1) : 0;
  let lines = "",
    nodes = "";
  slots.forEach((idxs, b) => {
    const o = orbs[b];
    const pt = (k) => ({ x: o.x, y: 410 - k * rowGap }); // same tier = same height in every column
    const pts = idxs.map((_, k) => pt(k));
    pts.forEach((q, k) => {
      if (!k) return;
      const lit = states[idxs[k]] && states[idxs[k - 1]] ? " lit" : "";
      lines += `<line class="fan-line${lit}" x1="${pts[k - 1].x}" y1="${pts[k - 1].y}" x2="${q.x}" y2="${q.y}"/>`;
    });
    idxs.forEach((ix, k) => {
      const node = owner.nodes[ix];
      const cost = resolveCost(template[ix], owner, data)
        .map((c) => (c.item === data.progression.currency ? `${fmt(c.count)} Ounce` : `${fmt(c.count)}× ${esc(data.items[c.item].name)}`))
        .join("<br>");
      const p = pts[k];
      nodes += `<button class="fan-node state-${states[ix]}" style="left:${p.x / 10}%;top:${ty(p.y)}%" ${attrs ? attrs(ix, states[ix]) : `data-action="cycle-node" data-index="${ix}"`} aria-label="Node ${ix + 1}: ${esc(node?.stat || "Stat")}, ${NODE_LABEL[states[ix]] || "locked"}">
      ${statIcon(node?.stat)}
      <span class="fan-tip ${p.y < 190 ? "down" : ""}"><b>${esc(node?.stat || "Stat")} +${esc(node?.value ?? "?")}%</b>${cost}<em>${NODE_LABEL[states[ix]] || "Not unlocked"}</em></span>
    </button>`;
    });
  });
  return `<div class="fan-scroll"><div class="fan-board">
    <svg class="fan-rings" viewBox="0 ${Y0} ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${nodes}
  </div></div>`;
}

export { nodeSection };
