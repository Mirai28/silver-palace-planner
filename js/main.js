/**
 * Entry point: load data + saved state, build the tabs, wire up events.
 *
 * To add a tab: write a `renderX(panel)` function in js/ui/ and add one line
 * to TABS below.
 */
import * as store from "./core/state.js";
import { fetchReader, getEntity, loadData, nodeTemplate } from "./core/data.js";
import { consume, fulfil, hasShortfall } from "./core/fulfillment.js";
import { completeSettings, computeNeeds, defaultSettings, nodeStates, repairState, restoreEntry, savedEntry } from "./core/needs.js";
import { craftUp } from "./core/tiers.js";
import { renderBrowser } from "./ui/browser.js";
import { openClaimModal } from "./ui/claim.js";
import { ctx, imgFailed, imgLoaded } from "./ui/components.js";
import { dataActions, renderDataPanel } from "./ui/data-panel.js";
import { openPartialModal } from "./ui/partial.js";
import { $, $$, confirmDialog, delegate, esc, toast } from "./ui/dom.js";
import { applyRangeChange, renderEditor } from "./ui/editor.js";
import { epiphanyActions, wireEpiphany } from "./ui/epiphanies.js";
import { implementActions } from "./ui/implements.js";
import { renderInventory } from "./ui/inventory.js";
import { goTo, nav, onSwitch } from "./ui/nav.js";
import { wireGridDrag } from "./ui/drag-grid.js";
import { renderSummary } from "./ui/summary.js";
import { renderTrust, trustActions, wireTrust } from "./ui/trust.js";

const TABS = [
  { id: "summary", label: "Summary", render: renderSummary },
  { id: "inventory", label: "Inventory", render: renderInventory },
  { id: "entity", label: "Character / Motive", render: (p) => (nav.entryId ? renderEditor(p) : renderBrowser(p)) },
  { id: "trust", label: "Gifts", render: renderTrust },
  { id: "data", label: "Data", render: renderDataPanel },
];

function buildShell() {
  $("#tabs").innerHTML =
    TABS.map((t) => `<button class="tab" data-tab="${t.id}">${t.label}</button>`).join("") +
    `<span class="tab-spacer"></span>` +
    `<a class="repo-link" href="https://github.com/Mirai28/silver-palace-planner" target="_blank" rel="noopener" title="View on GitHub" aria-label="View on GitHub">
      <svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
    </a>`;
  $("#content").innerHTML = TABS.map((t) => `<div class="panel" id="panel-${t.id}"></div>`).join("");
}

function renderActive() {
  const tab = TABS.find((t) => t.id === nav.tab);
  const panel = $(`#panel-${tab.id}`);
  const top = panel.scrollTop;
  tab.render(panel);
  panel.scrollTop = top;
}

function switchTab(id) {
  nav.tab = id;
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === id));
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${id}`));
  renderActive();
}

/* ------------------------------------------------------------------ */

function addEntry(type, ref) {
  const owner = getEntity(ctx.data, type, ref);
  let entry = store.findEntry(type, ref);
  if (!entry) {
    store.update((s) => {
      // a character removed earlier comes back with their levels and gear picks (motives always start fresh)
      const back = type === "character" ? restoreEntry(owner, ctx.data, store.takeSaved(s, ref)) : { settings: defaultSettings(type, owner, ctx.data) };
      entry = { id: s.nextId++, type, ref, ...back };
      s.roster.push(entry);
    });
  }
  return entry;
}

/** Take an entry off the roster and go to the Summary tab. A character's current levels are saved first (motives are simply dropped). */
function removeFromRoster(id) {
  store.update((s) => {
    const e = s.roster.find((x) => x.id === id);
    if (e?.type === "character" && e.settings) store.saveRemoved(s, e.ref, savedEntry(e));
    s.roster = s.roster.filter((x) => x.id !== id);
  });
  goTo("summary"); // the editor it was open in is gone, so land on the roster
}

/** What the remove dialogs say: characters keep their levels and gear picks, motives are dropped. `fromButton` is the Remove button, as opposed to the prompt after Mark done. */
function removeNote(type, fromButton) {
  if (type === "character") {
    const saved = "Their current levels and their epiphany and implement picks are saved and come back if you add them again.";
    return fromButton ? `Your inventory is not changed. ${saved}` : saved;
  }
  return fromButton ? "Your inventory is not changed." : "Take it off the roster now that it is done.";
}

const actions = {
  "toggle-collapse"(el) {
    const id = el.dataset.id;
    store.update((s) => {
      s.collapsed = s.collapsed.includes(id) ? s.collapsed.filter((x) => x !== id) : [...s.collapsed, id];
    });
  },
  "open-entry"(el, ev) {
    if (ev.target.closest('[data-action="toggle-entry"]')) return;
    goTo("entity", Number(el.dataset.id));
  },
  "toggle-entry"(el, ev) {
    ev.stopPropagation();
    store.update((s) => {
      const e = s.roster.find((x) => x.id === Number(el.dataset.id));
      if (e) e.disabled = !e.disabled;
    });
  },
  "add-entry": () => goTo("entity", null),
  "duplicate-entry"() {
    // another independent copy of the same motive, starting from default targets
    const cur = store.getEntryById(nav.entryId);
    if (!cur || cur.type !== "motive") return;
    const owner = getEntity(ctx.data, cur.type, cur.ref);
    let copy;
    store.update((s) => {
      copy = { id: s.nextId++, type: cur.type, ref: cur.ref, settings: defaultSettings(cur.type, owner, ctx.data) };
      s.roster.push(copy);
    });
    goTo("entity", copy.id);
    toast("Added another copy");
  },
  "pick-entity"(el) {
    const entry = addEntry(el.dataset.type, el.dataset.ref);
    goTo("entity", entry.id);
  },
  "back-to-browser": () => goTo("entity", null),
  filter(el) {
    const { group, value } = el.dataset;
    nav.filters[group] = value === "" ? null : group === "rarity" ? Number(value) : value;
    if (group === "type" && value === "") nav.filters.type = "all";
    renderActive();
  },
  claim: (el) => openClaimModal(el.dataset.where),
  "inv-step"(el, ev) {
    const slug = el.dataset.item;
    const delta = Number(el.dataset.delta) * (ev.shiftKey ? 10 : 1);
    store.update((s) => {
      s.inventory[slug] = Math.max(0, (Number(s.inventory[slug]) || 0) + delta);
    });
  },
  craft(el, ev) {
    // double-click to craft: avoids accidental inventory changes
    if (ev.detail < 2) return toast("Double-click to craft");
    const slug = el.dataset.item;
    const n = Number(el.dataset.n);
    const g = ctx.data.itemGroup[slug];
    if (!g || g.tier < 1 || !Number.isInteger(n) || n <= 0) return;
    const group = ctx.data.groups[g.group];
    const have = group.tiers.map((s) => Math.max(0, Math.floor(Number(ctx.state.inventory[s]) || 0)));
    if (!craftUp(have, g.tier, n, group.craftRatio)) return toast("Not enough lower-tier materials to craft");
    store.update((s) => {
      const next = craftUp(
        group.tiers.map((t) => Math.max(0, Math.floor(Number(s.inventory[t]) || 0))),
        g.tier,
        n,
        group.craftRatio,
      );
      if (!next) return;
      group.tiers.forEach((t, idx) => {
        s.inventory[t] = next[idx];
      });
    });
  },
  "cycle-node"(el) {
    const i = Number(el.dataset.index);
    store.update((s) => {
      const e = s.roster.find((x) => x.id === nav.entryId);
      const states = nodeStates(e.settings.nodes, nodeTemplate(getEntity(ctx.data, "character", e.ref), ctx.data).length);
      states[i] = (states[i] + 1) % 3; // none -> planned -> unlocked -> none
      e.settings.nodes = states;
    });
  },
  partial: () => openPartialModal(nav.entryId),
  async "mark-done"() {
    const entry = store.getEntryById(nav.entryId);
    if (!entry) return;
    const initialNeeds = computeNeeds(entry, ctx.data);
    if (!Object.keys(initialNeeds).length) return toast("No upgrades selected");
    if (hasShortfall(fulfil(initialNeeds, ctx.state.inventory, ctx.data))) return toast("Not enough materials to mark this done");
    const ok = await confirmDialog(
      "Mark as done?",
      "This spends the required materials from your inventory (crafting where needed) and sets each current level to its target.",
      { confirmLabel: "Mark done" },
    );
    if (!ok) return;
    const latest = store.getEntryById(entry.id);
    if (!latest) return;
    const needs = computeNeeds(latest, ctx.data);
    if (!Object.keys(needs).length) return toast("No upgrades selected");
    if (hasShortfall(fulfil(needs, ctx.state.inventory, ctx.data))) return toast("Not enough materials to mark this done");
    store.update((s) => {
      const e = s.roster.find((x) => x.id === entry.id);
      if (!e) return;
      s.inventory = consume(needs, s.inventory, ctx.data);
      e.settings = completeSettings(e.settings);
    });
    toast("Marked done");
    // a finished entry can leave the roster right away
    const remove = await confirmDialog("Remove from roster?", removeNote(latest.type, false), { confirmLabel: "Remove", cancelLabel: "Keep", danger: true });
    if (remove) removeFromRoster(entry.id);
  },
  async "remove-entry"() {
    const cur = store.getEntryById(nav.entryId);
    if (!cur) return;
    if (!(await confirmDialog("Remove from roster?", removeNote(cur.type, true), { confirmLabel: "Remove", danger: true }))) return;
    removeFromRoster(nav.entryId);
  },
  ...epiphanyActions,
  ...implementActions,
  ...trustActions,
  ...dataActions,
};

function wireEvents() {
  document.addEventListener("click", (ev) => {
    const tab = ev.target.closest(".tab");
    if (tab) {
      nav.entryId = null;
      switchTab(tab.dataset.tab);
    }
  });
  delegate(document, "click", actions);
  wireTrust();
  wireEpiphany();

  // right-click a roster card = its include/exclude button
  document.addEventListener("contextmenu", (ev) => {
    const card = ev.target.closest(".roster-card[data-id]");
    if (!card) return;
    ev.preventDefault();
    if (ev.pointerType === "touch" || document.body.classList.contains("roster-dragging")) return;
    actions["toggle-entry"](card, ev);
  });

  // inventory typing + range selects
  document.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.matches(".mat-card-input[data-item]")) {
      const raw = Number(t.value);
      const v = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
      store.update((s) => {
        s.inventory[t.dataset.item] = v;
      });
    } else if (t.matches("select[data-range]")) {
      const entry = store.getEntryById(nav.entryId);
      if (!entry) return;
      store.update((s) => {
        const e = s.roster.find((x) => x.id === entry.id);
        applyRangeChange(e, t.dataset.range, t.dataset.key, t.dataset.end, t.value);
      });
    }
  });

  // missing images -> lettered placeholder
  document.addEventListener(
    "error",
    (ev) => {
      const el = ev.target;
      if (el.tagName === "IMG" && el.dataset.fb !== undefined) {
        const fb = document.createElement("div");
        fb.className = "img-fb";
        fb.textContent = el.dataset.fb;
        el.replaceWith(fb);
        imgFailed.add(el.getAttribute("src")); // remembered so re-renders draw the placeholder straight away
      }
    },
    true,
  );
  document.addEventListener("load", (ev) => ev.target.tagName === "IMG" && imgLoaded.add(ev.target.getAttribute("src")), true);

  // drag to reorder roster (see ui/drag-grid.js)
  wireGridDrag({
    cardSelector: ".roster-card[data-id]",
    ignoreSelector: "button",
    idAttr: "data-id",
    ghostClass: "roster-ghost",
    draggingClass: "roster-dragging",
    commit: (ids) => {
      const nums = ids.map(Number);
      store.update((s) => {
        const byId = new Map(s.roster.map((e) => [e.id, e]));
        s.roster = [...nums.map((id) => byId.get(id)).filter(Boolean), ...s.roster.filter((e) => !nums.includes(e.id))];
      });
    },
    cancel: renderActive,
  });
}

async function boot() {
  buildShell();
  try {
    ctx.data = await loadData(fetchReader("data"));
  } catch (e) {
    $("#content").innerHTML = `<div class="panel active"><div class="empty-note">Could not load game data: ${esc(e.message)}.<br></div></div>`;
    return;
  }
  store.setRepair((s, opts) => repairState(s, ctx.data, opts));
  ctx.state = store.load();
  store.subscribe((s) => {
    ctx.state = s;
    renderActive();
  });
  onSwitch(switchTab);
  wireEvents();
  switchTab("summary");
}

boot();
