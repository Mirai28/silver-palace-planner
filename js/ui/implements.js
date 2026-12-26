/**
 * Implement tracking UI:
 *   - implementRow: the Implement field in the character editor (set dropdown, then the set's four pieces, each with its own check)
 *   - renderOverhaul: the "Implement Overhaul" section at the bottom of the Summary tab
 *   - implementActions: click handling (the dropdown itself is the shared picker from epiphanies.js)
 *
 * Piece images live in assets/img/implements/<piece-id>.png; a missing file shows a lettered placeholder.
 */
import { setImplement, setImplementPieceDone, overhaulGroups } from "../core/implements.js";
import * as store from "../core/state.js";
import { collapsible, ctx, implementImg, wishFaces } from "./components.js";
import { esc } from "./dom.js";
import { comboHtml } from "./epiphanies.js";
import { nav } from "./nav.js";

/* ---------------- editor ---------------- */

function pieceRow(entry, piece, slotName) {
  const done = !!entry.implement.done?.[piece.slot];
  const title = done ? "Complete (click to track it again)" : "Mark complete (removes it from Implement Overhaul)";
  return `<div class="imp-piece${done ? " done" : ""}">
  <span class="epi-icon">${implementImg(piece)}</span>
  <span class="imp-piece-text"><span class="imp-piece-slot">${esc(slotName)}</span><span class="imp-piece-name">${esc(piece.name)}</span></span>
  <button type="button" class="epi-done-btn imp-done-btn${done ? " on" : ""}" data-action="imp-done" data-slot="${esc(piece.slot)}" title="${title}" aria-label="${title}: ${esc(piece.name)}" aria-pressed="${done}">✓</button>
</div>`;
}

/** A set's dropdown icon is the image of its Head piece. */
const setIcon = (set) => implementImg(set.pieces.find((p) => p.slot === "head") ?? set.pieces[0]);

/** The Implement row for the Gear column of a character's editor. */
function implementRow(entry) {
  const { data } = ctx;
  const current = entry.implement ? data.implementSets.get(entry.implement.id) : null;
  const options = [...data.implementSets.values()];
  const combo = comboHtml({ current, groups: [{ options }], pickAction: "imp-pick", searchLabel: "Search implement sets…", icon: setIcon, emptyText: "No implement set matches." });
  const slotName = new Map(data.implementSlots.map((s) => [s.id, s.name]));
  const pieces = current ? `<div class="imp-pieces">${current.pieces.map((p) => pieceRow(entry, p, slotName.get(p.slot) ?? p.slot)).join("")}</div>` : "";
  return `<div class="upgrade-row implement-row">
  <div class="upgrade-row-text"><div class="upgrade-row-label">Implement</div></div>
  <div class="epi-controls">${combo}</div>
  ${pieces}
</div>`;
}

/* ---------------- summary: Implement Overhaul ---------------- */

/** One compact piece row. Avatars show only when fewer characters need this piece than need the set. */
function pieceLine({ piece, who }, slotName, setWho) {
  return `<div class="wish-row">
  <span class="epi-icon">${implementImg(piece)}</span>
  <span class="wish-row-text"><span class="wish-row-name">${esc(piece.name)}</span><span class="wish-row-slot">${esc(slotName.get(piece.slot) ?? piece.slot)}</span></span>
  ${who.length < setWho.length ? wishFaces(who) : ""}
</div>`;
}

/** One set inside a dungeon card: the set name and who wants it once, then its unfinished pieces. */
function setBlock({ set, who, cards }, slotName) {
  return `<div class="wish-set">
  <div class="wish-set-head"><span class="wish-set-name">${esc(set.name)}</span>${wishFaces(who)}</div>
  ${cards.map((c) => pieceLine(c, slotName, who)).join("")}
</div>`;
}

/** The Implement Overhaul section, or "" when nobody has an unfinished implement piece. */
function renderOverhaul() {
  const { data, state } = ctx;
  const groups = overhaulGroups(state.roster, data);
  if (!groups.length) return "";
  const slotName = new Map(data.implementSlots.map((s) => [s.id, s.name]));
  const dungeons = groups.map((g) => `<div class="wish-card"><div class="wish-card-name">${esc(g.title)}</div>${g.sets.map((x) => setBlock(x, slotName)).join("")}</div>`).join("");
  return collapsible("sum-implements", "Implement Overhaul", `<div class="wish-grid">${dungeons}</div>`);
}

/* ---------------- behaviour ---------------- */

const currentEntry = (s) => s.roster.find((x) => x.id === nav.entryId);

const implementActions = {
  "imp-pick"(el) {
    const id = el.dataset.id;
    store.update((s) => {
      const e = currentEntry(s);
      if (e && e.type === "character") setImplement(e, id, ctx.data);
    });
  },
  "imp-done"(el) {
    const slot = el.dataset.slot;
    store.update((s) => {
      const e = currentEntry(s);
      if (e?.implement) setImplementPieceDone(e, slot, !e.implement.done[slot]);
    });
  },
};

export { implementRow, renderOverhaul, implementActions };
