/** Summary tab: roster + everything the enabled roster still needs. */
import { getEntity } from "../core/data.js";
import { fulfil, sumNeeds } from "../core/fulfillment.js";
import { computeNeeds } from "../core/needs.js";
import { copyNumber } from "../core/state.js";
import { collapsible, ctx, entityImg } from "./components.js";
import { esc, fmt } from "./dom.js";
import { renderMaterialSections } from "./materials-view.js";

function rosterCards() {
  const { data, state } = ctx;
  const cards = state.roster
    .map((e) => {
      const owner = getEntity(data, e.type, e.ref);
      if (!owner) return "";
      return `<div class="roster-card ${e.disabled ? "disabled" : ""}" data-id="${e.id}" data-action="open-entry"
        title="${esc(owner.name)} (${e.type})">
      <button class="roster-card-toggle" data-action="toggle-entry" data-id="${e.id}" title="${e.disabled ? "Include in totals" : "Exclude from totals"}">${e.disabled ? "○" : "●"}</button>
      <div class="roster-card-img">${entityImg(e.type, owner)}</div>
      <div class="roster-card-body">
        <div class="roster-card-name">${esc(owner.name)}${copyNumber(e) ? ` #${copyNumber(e)}` : ""}</div>
      </div>
    </div>`;
    })
    .join("");
  return `<div class="roster-grid" id="roster-grid">${cards}<div class="roster-card roster-card-add" data-action="add-entry" title="Add a character or motive">+</div></div>`;
}

function renderSummary(panel) {
  const { data, state } = ctx;
  const active = state.roster.filter((e) => !e.disabled);
  const needs = sumNeeds(active.map((e) => computeNeeds(e, data)));
  const rows = fulfil(needs, state.inventory, data);

  const totalItems = Object.keys(needs).length;
  const body = totalItems
    ? renderMaterialSections(needs, rows, { farm: true, idPrefix: "sum" })
    : `<div class="empty-note">${state.roster.length ? "Nothing planned yet - open an entry and set a target level." : "Your roster is empty. Add a character or motive with the + card."}</div>`;

  panel.innerHTML = collapsible("roster", "Roster", rosterCards()) + body;
}

export { rosterCards, renderSummary };
