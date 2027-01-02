/**
 * Reusable HTML builders: icons, material cards, collapsible groups, etc.
 * Each returns an HTML string. All text from data files goes through esc().
 */
  /** Shared app context, filled in by main.js once data has loaded. */
import { esc, fmt } from "./dom.js";

const ctx = { data: null, state: null };

/* ---------------- images ---------------- */

const IMG = {
  character: (id) => `assets/img/characters/${id}.png`,
  motive: (id) => `assets/img/motives/${id}.png`,
  item: (slug) => `assets/img/items/${slug}.png`,
  epiphany: (id) => `assets/img/epiphanies/${id}.png`,
  implement: (id) => `assets/img/implements/${id}.png`,
  implementSet: (id) => `assets/img/implement-sets/${id}.png`,
};

/** <img> that swaps itself for a lettered placeholder if the file is missing (see main.js). */
const imgFailed = new Set(); // srcs that 404'd: skip the request and the flash on every re-render
const imgLoaded = new Set(); // srcs already in the browser cache: decode synchronously so they don't blink
function img(src, label) {
  const initial = esc((label || "?").trim().charAt(0).toUpperCase());
  if (imgFailed.has(src)) return `<div class="img-fb">${initial}</div>`;
  if (imgLoaded.has(src)) return `<img src="${esc(src)}" alt="" decoding="sync" data-fb="${initial}">`;
  return `<img src="${esc(src)}" alt="" loading="lazy" data-fb="${initial}">`;
}

function entityImg(type, owner) {
  return img(type === "character" ? IMG.character(owner.id) : IMG.motive(owner.id), owner.name);
}

/** Small character / motive avatar for the "who needs this" strips. Clicking it opens that roster entry in the editor (open-entry, see main.js). */
function faceChip(type, owner, entryId) {
  return `<span class="domain-card-face" data-action="open-entry" data-id="${esc(entryId)}" title="${esc(owner.name)}">${entityImg(type, owner)}</span>`;
}

/** The row of avatars above a card or tile ("" when there are none). */
function whoStrip(chips) {
  return chips ? `<div class="domain-card-who">${chips}</div>` : "";
}

/** The small avatar row at the right of a Hilbert's Hotel / Implement Overhaul row or set header ("" when nobody). */
function wishFaces(who) {
  return who.length ? `<span class="wish-faces">${who.map((w) => faceChip("character", w.owner, w.entry.id)).join("")}</span>` : "";
}

function epiphanyImg(epi) {
  return img(IMG.epiphany(epi.id), epi.name);
}

function implementImg(piece) {
  return img(IMG.implement(piece.id), piece.name);
}

/** A whole implement set's own icon (not one of its pieces). */
function implementSetImg(set) {
  return img(IMG.implementSet(set.id), set.name);
}

const STAMINA_ICON = `<img class="stamina-icon" src="assets/img/stamina.png" alt="stamina">`;

/* ---------------- tags ---------------- */

function roleTag(role) {
  return `<span class="tag role-${esc(role)}">${esc(role)}</span>`;
}
function elementTag(element) {
  return element ? `<span class="tag">${esc(element)}</span>` : "";
}
function stars(n) {
  return `<span class="stars-${n}">${"★".repeat(n)}</span>`;
}

/* ---------------- collapsible group ---------------- */

function collapsible(id, title, body) {
  const collapsed = ctx.state.collapsed.includes(id);
  return `<div class="collapsible-group ${collapsed ? "collapsed" : ""}" data-collapse-id="${esc(id)}">
  <div class="collapsible-header" data-action="toggle-collapse" data-id="${esc(id)}">
    <span>${esc(title)}</span><span class="collapsible-arrow">▼</span>
  </div>
  <div class="collapsible-body">${body}</div>
</div>`;
}

/* ---------------- big cards (Summary) ---------------- */

/** One big card: optional avatar strip, title, estimate line, a wrapping grid of small cards, optional footer. All arguments are ready-made HTML. */
function domainCard({ who = "", name = "", estimate = "", body = "", footer = "" }) {
  return `<div class="domain-card">
  ${whoStrip(who)}
  ${name ? `<div class="domain-card-name">${name}</div>` : ""}
  ${estimate}
  <div class="mat-card-grid">${body}</div>
  ${footer}
</div>`;
}

/** A collapsible Summary section made of big cards. */
function domainSection(id, title, cards) {
  return collapsible(id, title, `<div class="domain-list">${cards}</div>`);
}

/** The framed icon area of a small card. `overlay` is extra HTML drawn on top (badges). */
function cardIcon(imageHtml, { rarity = null, overlay = "" } = {}) {
  return `<div class="mat-card-icon-area"><div class="mat-card-icon-wrap${rarity ? ` rarity-${rarity}` : ""}">${imageHtml}${overlay}</div></div>`;
}

/* ---------------- material card ---------------- */

/**
 * @param {string} slug     item slug
 * @param {object} row      fulfilment row { need, have, short, craft, status }
 *                          (omit `need` / pass a row with need 0 for reference-only cards)
 */
function matCard(slug, row) {
  const item = ctx.data.items[slug];
  if (!item) return "";
  const have = Number(ctx.state.inventory[slug]) || 0;
  const need = row?.need ?? 0;
  const status = row?.status;

  let badge = "";
  if (status === "nodim") badge = "";
  else if (need === 0) badge = `<div class="mat-card-badge mat-card-badge-status badge-ref">— 0</div>`;
  else if (status === "full") badge = `<div class="mat-card-badge mat-card-badge-status badge-ok">✓ 0</div>`;
  else badge = `<div class="mat-card-badge mat-card-badge-status badge-deficit">✕ ${fmt(row?.short ?? need)}</div>`;

  const craft =
    row?.craft > 0
      ? `<div class="mat-card-badge mat-card-badge-craft" data-action="craft" data-item="${esc(slug)}" data-n="${row.craft}"
         title="Craft ${row.craft} from the tier below (double-click)">⚒ ${fmt(row.craft)}</div>`
      : "";

  const done = (need === 0 || status === "full") && status !== "nodim";
  return `<div class="mat-card ${done ? "fulfilled" : ""}">
  <div class="mat-card-name">${esc(item.name)}</div>
  ${cardIcon(img(IMG.item(slug), item.name), { rarity: item.rarity, overlay: craft + badge })}
  <div class="mat-card-footer">
    <div class="mat-card-needed" title="needed">${need ? fmt(need) : "&nbsp;"}</div>
    ${inventoryInput(slug, have)}
  </div>
</div>`;
}

function inventoryInput(slug, have) {
  return `<div class="mat-card-input-row">
  <button class="mat-qty-btn" data-action="inv-step" data-item="${esc(slug)}" data-delta="-1" title="Shift-click: -10">−</button>
  <input class="mat-card-input" type="number" min="0" data-item="${esc(slug)}" value="${have}" aria-label="Owned">
  <button class="mat-qty-btn" data-action="inv-step" data-item="${esc(slug)}" data-delta="1" title="Shift-click: +10">+</button>
</div>`;
}

/* ---------------- level / range pickers ---------------- */

function select(attrs, options, selected) {
  const opts = options
    .map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(selected) ? "selected" : ""}>${esc(o.label)}</option>`)
    .join("");
  return `<select class="level-select" ${attrs}>${opts}</select>`;
}

function rangeRow(kind, key, options, from, to) {
  return `<div class="level-range">
  ${select(`data-range="${esc(kind)}" data-key="${esc(key)}" data-end="from"`, options, from)}
  <span class="level-arrow">→</span>
  ${select(`data-range="${esc(kind)}" data-key="${esc(key)}" data-end="to"`, options, to)}
</div>`;
}

export { imgFailed, imgLoaded, ctx, IMG, STAMINA_ICON, img, entityImg, faceChip, wishFaces, whoStrip, domainCard, domainSection, cardIcon, epiphanyImg, implementImg, implementSetImg, roleTag, elementTag, stars, collapsible, matCard, inventoryInput, select, rangeRow };
