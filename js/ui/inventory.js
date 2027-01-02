/** Inventory tab: set how many of every material you own. */
import { compareItems } from "../core/data.js";
import { sumNeeds } from "../core/fulfillment.js";
import { computeNeeds } from "../core/needs.js";
import { collapsible, ctx, IMG, img, inventoryInput } from "./components.js";
import { esc, fmt } from "./dom.js";
import { nav } from "./nav.js";

function invCard(slug, needed) {
  const item = ctx.data.items[slug];
  const have = Number(ctx.state.inventory[slug]) || 0;
  return `<div class="mat-card ${needed && have >= needed ? "fulfilled" : ""}">
  <div class="mat-card-name">${esc(item.name)}</div>
  <div class="mat-card-icon-wrap rarity-${item.rarity}">${img(IMG.item(slug), item.name)}</div>
  <div class="mat-card-footer"><div class="mat-card-needed">${needed ? fmt(needed) : "&nbsp;"}</div>${inventoryInput(slug, have)}</div>
</div>`;
}

function renderInventoryResults(resultsEl) {
  const { data, state } = ctx;
  const needs = sumNeeds(state.roster.filter((e) => !e.disabled).map((e) => computeNeeds(e, data)));
  const q = nav.invQuery.trim().toLowerCase();

  let html = "";
  for (const section of data.sections) {
    const slugs = Object.keys(data.items).filter((s) => {
      const it = data.items[s];
      return section.kinds.includes(it.kind) && (!q || it.name.toLowerCase().includes(q)) && (!nav.invOnlyNeeded || needs[s]);
    });
    if (!slugs.length) continue;
    slugs.sort(compareItems(section, data));
    html += collapsible(`inv-${section.id}`, section.title, `<div class="mat-card-grid">${slugs.map((s) => invCard(s, needs[s])).join("")}</div>`);
  }
  resultsEl.innerHTML = html;
}

function renderInventory(panel) {
  let resultsEl = panel.querySelector("#inv-results");
  let search = panel.querySelector("#inv-search");
  let onlyNeeded = panel.querySelector("#inv-only-needed");
  if (!resultsEl || !search || !onlyNeeded) {
    panel.innerHTML = `<div class="inv-toolbar">
  <input class="text-input" id="inv-search" placeholder="Search materials…" value="${esc(nav.invQuery)}" style="width:220px">
  <label><input type="checkbox" id="inv-only-needed" ${nav.invOnlyNeeded ? "checked" : ""}> Only what my roster needs</label>
</div>
<div id="inv-results"></div>`;
    search = panel.querySelector("#inv-search");
    onlyNeeded = panel.querySelector("#inv-only-needed");
    resultsEl = panel.querySelector("#inv-results");
    search.addEventListener("input", () => {
      nav.invQuery = search.value;
      renderInventoryResults(resultsEl);
    });
    onlyNeeded.addEventListener("change", (e) => {
      nav.invOnlyNeeded = e.target.checked;
      renderInventoryResults(resultsEl);
    });
  } else {
    if (document.activeElement !== search && search.value !== nav.invQuery) search.value = nav.invQuery;
    onlyNeeded.checked = nav.invOnlyNeeded;
  }
  renderInventoryResults(resultsEl);
}

export { renderInventory };
