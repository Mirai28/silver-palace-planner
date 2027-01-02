/** "Claim" modal: log a dungeon run. Pre-fills the per-run amounts you saved before; if you change them, it asks whether to update the defaults. */
import { compareItems } from "../core/data.js";
import { dropsFor, saveDropDefaults } from "../core/drops.js";
import { update } from "../core/state.js";
import { ctx, IMG, img } from "./components.js";
import { esc, openModal, toast } from "./dom.js";

/** Every item `dungeon` can drop, with its saved average per run (0 = nothing entered yet). */
function dungeonRewards(dungeon, state, data) {
  const saved = dropsFor(dungeon, state, data);
  const out = [];
  for (const slug of dungeon.items) {
    const item = data.items[slug];
    if (item) out.push({ slug, item, avg: saved[slug] || 0 });
  }
  // Same order as the Inventory tab: sections in sections.json order, then compareItems inside each section.
  const sectionOf = (r) => data.sections.findIndex((sec) => sec.kinds.includes(r.item.kind));
  const cmp = data.sections.map((sec) => compareItems(sec, data));
  return out.sort((a, b) => {
    const sa = sectionOf(a);
    return sa - sectionOf(b) || cmp[sa](a.slug, b.slug);
  });
}

/** After a claim with edited amounts: save them as the default for nothing, this dungeon, or its whole category. */
function askUpdateDefaults(dungeon, amounts, data, { onSaved } = {}) {
  const cat = data.categories[dungeon.category];
  const { close, root } = openModal(`
  <div class="modal-title">Update default drop amounts?</div>
  <div class="modal-sub">You changed the amounts for ${esc(dungeon.name)}.</div>
  <div class="modal-actions">
    <button class="btn" data-close>No</button>
    <button class="btn" data-scope="dungeon">${cat ? "Only this dungeon" : "Yes"}</button>
    ${cat ? `<button class="btn" data-scope="category">The entire category (${esc(cat)})</button>` : ""}
  </div>`);
  root.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-scope]");
    if (!btn) return;
    update((s) => saveDropDefaults(s, dungeon, btn.dataset.scope, amounts, data));
    close();
    if (onSaved) onSaved();
    else toast("Default drop amounts updated");
  });
}

function openClaimModal(where) {
  const { data, state } = ctx;
  const dungeon = data.dungeons[where];
  if (!dungeon) return;
  const rewards = dungeonRewards(dungeon, state, data);
  if (!rewards.length) return;

  const cards = rewards
    .map(
      (r) => `<div class="mat-card claim-card">
      <div class="mat-card-name">${esc(r.item.name)}</div>
      <div class="mat-card-icon-area"><div class="mat-card-icon-wrap rarity-${r.item.rarity}">${img(IMG.item(r.slug), r.item.name)}</div></div>
      <div class="mat-card-input-row">
        <button class="mat-qty-btn" data-claim-step="-1" title="Shift-click: -10">−</button>
        <input class="mat-card-input claim-input" type="number" min="0" placeholder="0" data-slug="${esc(r.slug)}" data-avg="${r.avg}" value="${r.avg ? Math.round(r.avg) : ""}" aria-label="Received: ${esc(r.item.name)}">
        <button class="mat-qty-btn" data-claim-step="1" title="Shift-click: +10">+</button>
      </div>
    </div>`,
    )
    .join("");

  const { close, root } = openModal(`
  <div class="modal-title">${esc(where)}</div>
  <label class="claim-mult">Claim <select class="level-select" data-mult><option value="1">×1</option><option value="2">×2</option></select></label>
  <div class="mat-card-grid claim-grid">${cards}</div>
  <div class="modal-actions">
    <button class="btn" data-close>Cancel</button>
    <button class="btn" data-yes>Claim</button>
  </div>`);

  root.querySelector(".modal").classList.add("modal-claim");
  const inputs = [...root.querySelectorAll(".claim-input")];
  const mult = () => Number(root.querySelector("[data-mult]").value);
  root.querySelector("[data-mult]").addEventListener("change", () => {
    for (const input of inputs) input.value = Number(input.dataset.avg) ? Math.round(Number(input.dataset.avg) * mult()) : "";
  });
  root.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-claim-step]");
    if (!btn) return;
    const input = btn.parentElement.querySelector(".claim-input");
    input.value = Math.max(0, (Number(input.value) || 0) + Number(btn.dataset.claimStep) * (e.shiftKey ? 10 : 1));
  });
  root.querySelector("[data-yes]").addEventListener("click", () => {
    const added = {};
    const changed = {}; // per-run amounts the player edited away from the saved ones
    const m = mult();
    update((s) => {
      for (const input of inputs) {
        const raw = Number(input.value);
        const n = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
        if (n !== Math.round(Number(input.dataset.avg) * m)) changed[input.dataset.slug] = n / m;
        if (!n) continue;
        s.inventory[input.dataset.slug] = (Number(s.inventory[input.dataset.slug]) || 0) + n;
        added[input.dataset.slug] = n;
      }
    });
    close();
    const hasAdded = Object.keys(added).length > 0;
    const hasChanged = Object.keys(changed).length > 0;
    if (!hasAdded && !hasChanged) return toast("Nothing to claim");
    let undone = false;
    const undoOpts = hasAdded
      ? {
          actionLabel: "Undo",
          onAction() {
            if (undone) return;
            undone = true;
            // take back exactly what this claim added; edits made since stay
            update((s) => {
              for (const [slug, n] of Object.entries(added)) s.inventory[slug] = Math.max(0, (Number(s.inventory[slug]) || 0) - n);
            });
            toast("Claim undone");
          },
        }
      : undefined;
    const undoToast = (msg) => (undoOpts && !undone ? toast(msg, undoOpts) : toast(msg));
    if (hasAdded) undoToast("Claimed");
    if (hasChanged) askUpdateDefaults(dungeon, changed, data, { onSaved: () => (hasAdded ? undoToast("Claimed · default drop amounts updated") : toast("Default drop amounts updated")) });
  });
}

export { openClaimModal };
