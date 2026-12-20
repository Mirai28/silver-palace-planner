/** "Item details" modal: who needs it, and where to get it. */
import { getEntity } from "../core/data.js";
import { sourcesFor } from "../core/farm.js";
import { computeNeeds } from "../core/needs.js";
import { ctx, STAMINA_ICON } from "./components.js";
import { esc, fmt, openModal } from "./dom.js";

function openItemDetails(slug) {
  const { data, state } = ctx;
  const item = data.items[slug];
  if (!item) return;

  const users = [];
  for (const entry of state.roster.filter((e) => !e.disabled)) {
    const n = computeNeeds(entry, data)[slug];
    if (n) users.push({ name: getEntity(data, entry.type, entry.ref)?.name || entry.ref, n });
  }

  const sources = sourcesFor(slug, data, state);
  const sourceRows = sources
    .slice(0, 12)
    .map((s) =>
      s.count > 0
        ? `<tr><td>${esc(s.where)} <span class="muted">· ${STAMINA_ICON} ${fmt(s.stamina)}</span></td><td>~${fmt(s.count)}</td></tr>`
        : `<tr><td>${esc(s.where)} <span class="muted">· ${STAMINA_ICON} ${fmt(s.stamina)}</span></td><td class="muted">not set</td></tr>`,
    )
    .join("");
  const sourceNote = "Per-run amounts are the ones you saved through Claim.";

  const total = users.reduce((s, u) => s + u.n, 0);
  openModal(`
  <div class="modal-title">${esc(item.name)}</div>
  <div class="modal-sub">${esc(item.kind)} · rarity ${item.rarity}${item.group ? ` · ${esc(data.groups[item.group].name)}` : ""}</div>
  <div class="detail-heading">Needed by (${fmt(total)} total)</div>
  ${
    users.length
      ? `<table class="detail-table">${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${fmt(u.n)}</td></tr>`).join("")}</table>`
      : `<div class="muted">Nobody in your roster needs this yet.</div>`
  }
  <div class="detail-heading">Sources</div>
  <div class="muted">${esc(sourceNote)}</div>
  ${sourceRows ? `<table class="detail-table">${sourceRows}</table>` : `<div class="muted">No source data for this item.</div>`}
  <div class="modal-actions"><button class="btn" data-close>Close</button></div>
`);
}

export { openItemDetails };
