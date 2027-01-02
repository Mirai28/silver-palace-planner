/**
 * "Partial" modal: record progress on a plan without finishing it.
 * Pick how far the level, each skill and each planned stat node actually got; Save spends the
 * materials for just that step and moves the current values up, keeping the original targets.
 */
import { getEntity, nodeTemplate } from "../core/data.js";
import { consume, fulfil } from "../core/fulfillment.js";
import { checkpoints } from "../core/levels.js";
import { advanceSettings, computeNeeds, NODE_DONE, NODE_PLANNED, nodeStates, partialDefaults, partialSettings } from "../core/needs.js";
import * as store from "../core/state.js";
import { ctx, select } from "./components.js";
import { esc, openModal, toast } from "./dom.js";
import { renderMaterialSections } from "./materials-view.js";
import { nodeSection } from "./node-fan.js";

/** Does the entry have any level, skill or node progress left to record? */
function hasPartialRange(entry) {
  const { data } = ctx;
  const s = entry.settings || {};
  const list = checkpoints(entry.type, data.progression).map((c) => c.id);
  if (list.indexOf(String(s.level?.from)) < list.indexOf(String(s.level?.to))) return true;
  if (Object.values(s.skills || {}).some((r) => r.from < r.to)) return true;
  const owner = getEntity(data, entry.type, entry.ref);
  const count = entry.type === "character" && owner ? nodeTemplate(owner, data).length : 0;
  return count > 0 && nodeStates(s.nodes, count).some((x) => x === NODE_PLANNED);
}

function openPartialModal(entryId) {
  const { data } = ctx;
  const entry = store.getEntryById(entryId);
  if (!entry) return;
  const owner = getEntity(data, entry.type, entry.ref);
  const s = entry.settings;
  const isChar = entry.type === "character";
  const partial = partialDefaults(s);

  // ---- fields: only upgrades that still have a range ----
  const cps = checkpoints(entry.type, data.progression).map((c) => c.id);
  const fromIdx = cps.indexOf(String(s.level.from));
  const toIdx = cps.indexOf(String(s.level.to));
  let fields = "";
  const row = (label, sub, from, picker) =>
    `<div class="upgrade-row partial-row">
      <div class="upgrade-row-text"><div class="upgrade-row-label">${esc(label)}</div><div class="upgrade-row-sub">${esc(sub)}</div></div>
      <div class="level-range"><span class="partial-from">${esc(from)}</span><span class="level-arrow">→</span>${picker}</div>
    </div>`;

  if (fromIdx < toIdx) {
    const opts = cps.slice(fromIdx, toIdx + 1).map((id) => ({ value: id, label: id }));
    fields += row("Level / Ascension", `target ${s.level.to}`, s.level.from, select(`data-partial="level"`, opts, partial.level));
  }
  if (isChar) {
    for (const sk of owner.skills) {
      const r = s.skills?.[sk.id];
      if (!r || r.from >= r.to) continue;
      const opts = Array.from({ length: r.to - r.from + 1 }, (_, i) => ({ value: r.from + i, label: String(r.from + i) }));
      fields += row(sk.type, `${sk.name} · target ${r.to}`, r.from, select(`data-partial="skill" data-key="${esc(sk.id)}"`, opts, partial.skills[sk.id]));
    }
  }

  // stat-node fan, same as the editor's: click a planned node to count it as unlocked in this step
  const nodeCount = isChar ? nodeTemplate(owner, data).length : 0;
  const origNodes = isChar ? nodeStates(s.nodes, nodeCount) : [];
  const hasPlannedNodes = origNodes.includes(NODE_PLANNED);
  const fan = () =>
    nodeSection(owner, s, {
      states: origNodes.map((st, i) => (st === NODE_DONE || partial.nodes.includes(i) ? NODE_DONE : st)),
      attrs: (i) =>
        origNodes[i] === NODE_PLANNED ? `data-partial-node="${i}"${partial.nodes.includes(i) ? " data-picked" : ""}` : "disabled",
    });
  const nodeHtml = hasPlannedNodes ? `<div class="detail-heading">Stat nodes unlocked</div><div class="partial-fan" id="partial-fan">${fan()}</div>` : "";

  const { close, root } = openModal(
    `<div class="modal-title">Partial · ${esc(owner.name)}</div>
    <div class="modal-sub">Set how far you got. Saving spends only these materials and moves your current values up; your targets stay.</div>
    <div class="partial-fields">${fields}</div>
    ${nodeHtml}
    <div class="section-title">Required materials</div>
    <div id="partial-mats"></div>
    <div class="partial-hint" id="partial-hint"></div>
    <div class="modal-actions">
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn-primary" data-yes>Save</button>
    </div>`,
    { onClose: () => unsubscribe() },
  );
  root.querySelector(".modal").classList.add("modal-partial");
  const yes = root.querySelector("[data-yes]");

  const stepNeeds = () => computeNeeds({ ...entry, settings: partialSettings(s, partial) }, data);

  // Rebuilt on every change, and on inventory edits / crafts made while the modal is open.
  function paint() {
    const needs = stepNeeds();
    const rows = fulfil(needs, ctx.state.inventory, data);
    const any = Object.keys(needs).length > 0;
    const short = Object.values(rows).some((r) => r.short > 0);
    root.querySelector("#partial-mats").innerHTML = any ? renderMaterialSections(needs, rows, { idPrefix: "pt" }) : `<div class="empty-note">Nothing selected yet.</div>`;
    root.querySelector("#partial-hint").textContent = !any ? "" : short ? "Not enough materials for this step. Add to your inventory or pick a smaller step." : "";
    yes.disabled = !any || short;
  }
  const unsubscribe = store.subscribe(() => root.isConnected && paint());

  root.addEventListener("change", (e) => {
    const t = e.target.closest("select[data-partial]");
    if (!t) return;
    if (t.dataset.partial === "level") partial.level = t.value;
    else partial.skills[t.dataset.key] = Number(t.value);
    paint();
  });
  root.addEventListener("click", (e) => {
    const node = e.target.closest("[data-partial-node]");
    if (!node) return;
    const i = Number(node.dataset.partialNode);
    partial.nodes = partial.nodes.includes(i) ? partial.nodes.filter((n) => n !== i) : [...partial.nodes, i];
    root.querySelector("#partial-fan").innerHTML = fan();
    paint();
  });

  yes.addEventListener("click", () => {
    const needs = stepNeeds();
    if (!Object.keys(needs).length) return;
    const prevLevelFrom = s.level.from;
    const prevSkills = Object.fromEntries(Object.entries(s.skills || {}).map(([k, r]) => [k, r.from]));
    const pickedNodes = [...partial.nodes];
    let beforeInv;
    let afterInv;
    let saved = false;
    store.update((st) => {
      const e = st.roster.find((x) => x.id === entry.id);
      if (!e) return;
      beforeInv = { ...st.inventory };
      afterInv = consume(needs, st.inventory, data);
      st.inventory = afterInv;
      e.settings = advanceSettings(e.settings, partial);
      saved = true;
    });
    close();
    if (!saved) return toast("Entry no longer in roster");
    toast("Partial progress saved", {
      actionLabel: "Undo",
      onAction() {
        // give back exactly what was spent and roll back only what this step advanced; target edits made since stay
        store.update((st) => {
          for (const slug of new Set([...Object.keys(beforeInv), ...Object.keys(afterInv)])) {
            const spent = (Number(beforeInv[slug]) || 0) - (Number(afterInv[slug]) || 0);
            if (spent) st.inventory[slug] = Math.max(0, (Number(st.inventory[slug]) || 0) + spent);
          }
          const e = st.roster.find((x) => x.id === entry.id);
          if (!e?.settings) return;
          if (e.settings.level && partial.level !== prevLevelFrom) {
            e.settings.level.from = prevLevelFrom;
          }
          for (const [k, r] of Object.entries(e.settings.skills || {})) {
            if (partial.skills?.[k] !== undefined && partial.skills[k] !== prevSkills[k]) {
              r.from = prevSkills[k];
            }
          }
          if (e.settings.nodes && pickedNodes.length) {
            const count = Array.isArray(e.settings.nodes) ? e.settings.nodes.length : nodeCount;
            const states = nodeStates(e.settings.nodes, count);
            for (const idx of pickedNodes) {
              if (states[idx] === NODE_DONE) states[idx] = NODE_PLANNED;
            }
            e.settings.nodes = states;
          }
        });
        toast("Partial undone");
      },
    });
  });

  paint();
}

export { openPartialModal, hasPartialRange };
