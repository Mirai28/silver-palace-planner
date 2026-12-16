/** Inventory tab: set how many of every material you own. */
import { compareItems } from "../core/data.js";
import { sumNeeds } from "../core/fulfillment.js";
import { computeNeeds } from "../core/needs.js";
import { collapsible, ctx, IMG, img, inventoryInput } from "./components.js";
import { esc } from "./dom.js";
import { nav } from "./nav.js";

function invCard(slug, needed) {
  const item = ctx.data.items[slug];
  const have = Number(ctx.state.inventory[slug]) || 0;
  return `<div class="mat-card ${needed && have >= needed ? "fulfilled" : ""}">
  <div class="mat-card-name" data-action="item-details" data-item="${esc(slug)}">${esc(item.name)}</div>
  <div class="mat-card-icon-wrap rarity-${item.rarity}">${img(IMG.item(slug), item.name)}</div>
  <div class="mat-card-footer"><div class="mat-card-needed">${needed ? needed : "&nbsp;"}</div>${inventoryInput(slug, have)}</div>
</div>`;
}

function renderInventory(panel) {
  const { data, state } = ctx;
  const needs = sumNeeds(state.roster.filter((e) => !e.disabled).map((e) => computeNeeds(e, data)));
  const q = nav.invQuery.trim().toLowerCase();

  let html = `<div class="inv-toolbar">
  <input class="text-input" id="inv-search" placeholder="Search materials…" value="${esc(nav.invQuery)}" style="width:220px">
  <label><input type="checkbox" id="inv-only-needed" ${nav.invOnlyNeeded ? "checked" : ""}> Only what my roster needs</label>
</div>`;

  for (const section of data.sections) {
    const slugs = Object.keys(data.items).filter((s) => {
      const it = data.items[s];
      return section.kinds.includes(it.kind) && (!q || it.name.toLowerCase().includes(q)) && (!nav.invOnlyNeeded || needs[s]);
    });
    if (!slugs.length) continue;
    slugs.sort(compareItems(section, data));
    html += collapsible(`inv-${section.id}`, section.title, `<div class="mat-card-grid">${slugs.map((s) => invCard(s, needs[s])).join("")}</div>`);
  }
  panel.innerHTML = html;

  const search = panel.querySelector("#inv-search");
  search.addEventListener("input", () => {
    nav.invQuery = search.value;
    const pos = search.selectionStart;
    renderInventory(panel);
    const again = panel.querySelector("#inv-search");
    again.focus();
    again.setSelectionRange(pos, pos);
  });
  panel.querySelector("#inv-only-needed").addEventListener("change", (e) => {
    nav.invOnlyNeeded = e.target.checked;
    renderInventory(panel);
  });
}

export { renderInventory };
