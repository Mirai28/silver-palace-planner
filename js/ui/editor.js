/** Character / Motive tab, edit mode: set from -> to targets for one roster entry. */
import { getEntity } from "../core/data.js";
import { fulfil, hasShortfall } from "../core/fulfillment.js";
import { checkpoints } from "../core/levels.js";
import { computeNeeds, entryWarnings, skillRange } from "../core/needs.js";
import { copyNumber, getEntryById } from "../core/state.js";
import { renderBrowser } from "./browser.js";
import { ctx, elementTag, entityImg, rangeRow, roleTag, stars } from "./components.js";
import { esc } from "./dom.js";
import { renderMaterialSections } from "./materials-view.js";
import { epiphanyRow } from "./epiphanies.js";
import { implementRow } from "./implements.js";
import { nodeSection } from "./node-fan.js";
import { hasPartialRange } from "./partial.js";
import { nav } from "./nav.js";

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => ({ value: a + i, label: String(a + i) }));

function renderEditor(panel) {
  const { data, state } = ctx;
  const entry = getEntryById(nav.entryId);
  const owner = entry ? getEntity(data, entry.type, entry.ref) : null;
  if (!entry || !owner) {
    nav.entryId = null;
    renderBrowser(panel);
    return;
  }
  const s = entry.settings;
  const isChar = entry.type === "character";

  const cps = checkpoints(entry.type, data.progression).map((c) => ({ value: c.id, label: c.id }));
  const cell = (label, sub, controls) =>
    `<div class="upgrade-row"><div class="upgrade-row-text"><div class="upgrade-row-label">${esc(label)}</div><div class="upgrade-row-sub">${esc(sub)}</div></div>${controls}</div>`;

  let cells = cell("Level / Ascension", "A = ascended (cap +10)", rangeRow("level", "level", cps, s.level.from, s.level.to));
  if (isChar) {
    for (const sk of owner.skills) {
      const { min, max } = skillRange(owner, sk, data);
      const r = s.skills[sk.id] ?? { from: min, to: min };
      cells += cell(sk.type, sk.name, rangeRow("skill", sk.id, range(min, max), r.from, r.to));
    }
  }

  const warnings = entryWarnings(entry, data);
  const needs = computeNeeds(entry, data);
  const rows = fulfil(needs, state.inventory, data);
  const hasNeeds = Object.keys(needs).length > 0;
  const short = hasShortfall(rows);

  panel.innerHTML = `
  <div class="entity-header">
    <div class="entity-header-left">
      <div class="entity-avatar">${entityImg(entry.type, owner)}</div>
      <div>
        <div class="entity-title">${esc(owner.name)}${copyNumber(entry) ? ` #${copyNumber(entry)}` : ""}</div>
        <div class="entity-sub">${esc(owner.title || "Motive")} · ${stars(owner.rarity)}</div>
        <div>${roleTag(owner.role)} ${isChar ? elementTag(owner.element) : ""}</div>
      </div>
    </div>
    <div class="entity-actions">
      <button class="btn" data-action="back-to-browser">← All</button>
      ${isChar ? "" : `<button class="btn" data-action="duplicate-entry" title="Add another copy of this motive, levelled independently">＋ Add copy</button>`}
      ${hasPartialRange(entry) ? `<button class="btn btn-partial" data-action="partial" title="Record progress on part of the plan: spends only those materials and keeps your targets">Partial</button>` : ""}
      <button class="btn btn-done" data-action="mark-done" ${!hasNeeds || short ? "disabled" : ""} title="${!hasNeeds ? "No upgrades selected" : short ? "Not enough materials yet: add to your inventory first" : "Spend the materials and set current = target"}">✓ Mark done</button>
      <button class="btn btn-danger" data-action="remove-entry">✕ Remove</button>
    </div>
  </div>
  ${
    isChar
      ? `<div class="section-title">Upgrades</div>
  <div class="methods">
    <div class="methods-col"><div class="methods-head">Targets</div><div class="upgrade-grid">${cells}</div></div>
    <div class="methods-col methods-nodes"><div class="methods-head">Stat nodes</div>${nodeSection(owner, s)}</div>
    <div class="methods-col methods-gear"><div class="methods-head">Gear</div><div class="upgrade-grid">${epiphanyRow(entry)}${implementRow(entry)}</div></div>
  </div>`
      : `<div class="section-title">Targets</div><div class="upgrade-grid">${cells}</div>`
  }
  ${warnings.length ? `<div class="warning-list">${warnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join("")}</div>` : ""}
  <div class="section-title">Required materials</div>
  ${hasNeeds ? renderMaterialSections(needs, rows, { idPrefix: "ed" }) : `<div class="empty-note">No upgrades selected.</div>`}`;
}

/** Apply a changed from/to select to the entry's settings (called by main.js). */
function applyRangeChange(entry, kind, key, end, rawValue) {
  const { data } = ctx;
  const s = entry.settings;
  const isLevel = kind === "level";
  const cps = isLevel ? checkpoints(entry.type, data.progression).map((c) => c.id) : null;
  const val = isLevel ? rawValue : Number(rawValue);
  const target = kind === "skill" ? (s.skills[key] ||= { from: val, to: val }) : (s[kind] ||= { from: val, to: val });
  target[end] = val;
  const before = (a, b) => (isLevel ? cps.indexOf(a) < cps.indexOf(b) : a < b);
  if (end === "from" && before(target.to, target.from)) target.to = target.from;
  if (end === "to" && before(target.to, target.from)) target.from = target.to;
}

export { renderEditor, applyRangeChange };
