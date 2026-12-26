/**
 * Epiphany tracking UI:
 *   - epiphanyRow: the Epiphany field in the character editor (searchable picker + "Mark complete")
 *   - renderHotel: the "Hilbert's Hotel" section at the bottom of the Summary tab (same card style as Implement Overhaul)
 *   - epiphanyActions / wireEpiphany: click, search and keyboard handling for the picker
 *
 * Epiphany images live in assets/img/epiphanies/<id>.png; a missing file shows a lettered placeholder.
 */
import { hotelGroups, setEpiphany, setEpiphanyDone } from "../core/epiphanies.js";
import * as store from "../core/state.js";
import { collapsible, ctx, epiphanyImg, wishFaces } from "./components.js";
import { esc } from "./dom.js";
import { nav } from "./nav.js";

/* ---------------- editor: picker ---------------- */

/**
 * The searchable dropdown shared by the Epiphany and Implement pickers (behaviour is in "picker behaviour" below).
 * @param {object} o
 * @param {{ id: string, name: string } | null} o.current  the selected option, or null for "None"
 * @param {{ title?: string, options: { id: string, name: string }[] }[]} o.groups
 * @param {string} o.pickAction   data-action fired when an option is clicked (its data-id is the option id)
 * @param {string} o.searchLabel  placeholder / aria-label of the search box
 * @param {(opt: object) => string} [o.icon]  optional icon HTML for an option
 */
function comboHtml({ current, groups, pickAction, searchLabel, icon = null, emptyText = "No match." }) {
  const iconHtml = (o) => (icon ? `<span class="epi-icon">${icon(o)}</span>` : "");
  const option = (o) =>
    `<button type="button" class="epi-opt${current?.id === o.id ? " selected" : ""}" data-action="${pickAction}" data-id="${esc(o.id)}" data-name="${esc(o.name.toLowerCase())}">
      ${iconHtml(o)}<span class="epi-opt-name">${esc(o.name)}</span>
    </button>`;
  const groupsHtml = groups
    .filter((g) => g.options.length)
    .map((g) => `<div class="epi-group">${g.title ? `<div class="epi-group-title">${esc(g.title)}</div>` : ""}${g.options.map(option).join("")}</div>`)
    .join("");
  const label = current
    ? `${iconHtml(current)}<span class="epi-btn-name">${esc(current.name)}</span>`
    : `<span class="epi-btn-name epi-btn-none">None</span>`;
  return `<div class="epi-combo" data-epi-combo>
  <button type="button" class="epi-btn" data-action="epi-toggle" aria-haspopup="listbox">${label}<span class="epi-caret">▼</span></button>
  <div class="epi-pop" hidden>
    <input class="text-input epi-search" type="search" placeholder="${esc(searchLabel)}" autocomplete="off" aria-label="${esc(searchLabel)}">
    <div class="epi-list">
      <button type="button" class="epi-opt epi-opt-none" data-action="${pickAction}" data-id="">None</button>
      ${groupsHtml}
      <div class="epi-empty" hidden>${esc(emptyText)}</div>
    </div>
  </div>
</div>`;
}

function pickerHtml(entry) {
  const { data } = ctx;
  const current = entry.epiphany ? data.epiphanies.get(entry.epiphany.id) : null;
  const groups = data.epiphanyBranches.map((b) => ({ title: b.title, options: [...data.epiphanies.values()].filter((e) => e.branch === b.id) }));
  return comboHtml({ current, groups, pickAction: "epi-pick", searchLabel: "Search epiphanies…", icon: epiphanyImg, emptyText: "No epiphany matches." });
}

/** The Epiphany row for the Targets column of a character's editor. */
function epiphanyRow(entry) {
  const { data } = ctx;
  const current = entry.epiphany ? data.epiphanies.get(entry.epiphany.id) : null;
  const done = !!(current && entry.epiphany.done);
  const title = done ? "Complete (click to track it again)" : "Mark complete (removes it from Hilbert's Hotel)";
  const doneBtn = current ? `<button type="button" class="epi-done-btn${done ? " on" : ""}" data-action="epi-done" title="${title}" aria-label="${title}" aria-pressed="${done}">✓</button>` : "";
  return `<div class="upgrade-row epiphany-row">
  <div class="upgrade-row-text"><div class="upgrade-row-label">Epiphany</div></div>
  <div class="epi-controls">${pickerHtml(entry)}${doneBtn}</div>
</div>`;
}

/* ---------------- summary: Hilbert's Hotel ---------------- */

/** One epiphany row: big icon, name, and everyone who still wants it. */
function epiphanyLine({ epiphany, who }) {
  return `<div class="wish-row">
  <span class="epi-icon">${epiphanyImg(epiphany)}</span>
  <span class="wish-row-text"><span class="wish-row-name">${esc(epiphany.name)}</span></span>
  ${wishFaces(who)}
</div>`;
}

/** The Hilbert's Hotel section, or "" when nobody has an open epiphany wish. */
function renderHotel() {
  const groups = hotelGroups(ctx.state.roster, ctx.data);
  if (!groups.length) return "";
  const cards = groups.map((g) => `<div class="wish-card"><div class="wish-card-name">${esc(g.title)}</div><div class="wish-set">${g.cards.map(epiphanyLine).join("")}</div></div>`).join("");
  return collapsible("sum-hotel", "Hilbert's Hotel", `<div class="wish-grid">${cards}</div>`);
}

/* ---------------- picker behaviour ---------------- */

const combos = () => [...document.querySelectorAll("[data-epi-combo]")];

function closeCombos(except = null) {
  for (const c of combos()) {
    if (c === except) continue;
    c.classList.remove("open");
    c.querySelector(".epi-pop").hidden = true;
  }
}

function filterCombo(combo, query) {
  const q = query.trim().toLowerCase();
  let any = false;
  for (const g of combo.querySelectorAll(".epi-group")) {
    let shown = 0;
    for (const o of g.querySelectorAll(".epi-opt")) {
      o.hidden = !!q && !o.dataset.name.includes(q);
      if (!o.hidden) shown++;
    }
    g.hidden = shown === 0;
    any ||= shown > 0;
  }
  combo.querySelector(".epi-opt-none").hidden = !!q;
  combo.querySelector(".epi-empty").hidden = any || !q;
}

const visibleOptions = (combo) => [...combo.querySelectorAll(".epi-opt")].filter((o) => !o.hidden && !o.closest("[hidden]"));

const currentEntry = (s) => s.roster.find((x) => x.id === nav.entryId);

const epiphanyActions = {
  "epi-toggle"(el) {
    const combo = el.closest("[data-epi-combo]");
    const open = !combo.classList.contains("open");
    closeCombos(open ? combo : null);
    combo.classList.toggle("open", open);
    combo.querySelector(".epi-pop").hidden = !open;
    if (!open) return;
    const search = combo.querySelector(".epi-search");
    search.value = "";
    filterCombo(combo, "");
    search.focus();
    combo.querySelector(".epi-opt.selected")?.scrollIntoView({ block: "nearest" });
  },
  "epi-pick"(el) {
    const id = el.dataset.id;
    store.update((s) => {
      const e = currentEntry(s);
      if (e && e.type === "character") setEpiphany(e, id);
    });
  },
  "epi-done"() {
    store.update((s) => {
      const e = currentEntry(s);
      if (e?.epiphany) setEpiphanyDone(e, !e.epiphany.done);
    });
  },
};

/** Search box, keyboard and click-away handling for the picker (call once at start-up). */
function wireEpiphany() {
  document.addEventListener("input", (ev) => {
    if (!ev.target.matches?.(".epi-search")) return;
    filterCombo(ev.target.closest("[data-epi-combo]"), ev.target.value);
  });
  document.addEventListener("keydown", (ev) => {
    const combo = ev.target.closest?.("[data-epi-combo]");
    if (!combo || !combo.classList.contains("open")) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      closeCombos();
      combo.querySelector(".epi-btn").focus();
    } else if (ev.key === "Enter" && ev.target.matches(".epi-search")) {
      ev.preventDefault();
      const first = ev.target.value.trim() ? visibleOptions(combo)[0] : null;
      if (first) first.click();
    } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const list = visibleOptions(combo);
      const i = list.indexOf(document.activeElement);
      const next = ev.key === "ArrowDown" ? list[i + 1] || list[0] : i <= 0 ? combo.querySelector(".epi-search") : list[i - 1];
      next?.focus();
    }
  });
  document.addEventListener("click", (ev) => {
    if (!ev.target.closest("[data-epi-combo]")) closeCombos();
  });
}

export { epiphanyRow, renderHotel, epiphanyActions, wireEpiphany, comboHtml };
