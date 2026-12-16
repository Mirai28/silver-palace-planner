/** "Claim" modal: log a dungeon run. Pre-fills the average drops per run; edit them to match what you really got. */
(function (SP) {
  const { IMG, esc, fmt, img, openModal, toast } = SP;

  /** Every item that lists `where` as a dungeon source, with its average drop per run. */
  function dungeonRewards(where, data) {
    const out = [];
    for (const [slug, list] of Object.entries(data.sources)) {
      const item = data.items[slug];
      const src = item && list.find((s) => s.type === "dungeon" && s.where === where);
      if (src) out.push({ slug, item, base: Math.round(src.chance * src.count) });
    }
    return out.sort((a, b) => a.item.rarity - b.item.rarity || a.item.name.localeCompare(b.item.name));
  }

  function openClaimModal(where) {
    const { data } = SP.ctx;
    const rewards = dungeonRewards(where, data);
    if (!rewards.length) return;

    const cards = rewards
      .map(
        (r) => `<div class="mat-card claim-card">
        <div class="mat-card-name">${esc(r.item.name)}</div>
        <div class="mat-card-icon-area"><div class="mat-card-icon-wrap rarity-${r.item.rarity}">${img(IMG.item(r.slug), r.item.name)}</div></div>
        <div class="mat-card-input-row">
          <button class="mat-qty-btn" data-claim-step="-1" title="Shift-click: -10">−</button>
          <input class="mat-card-input claim-input" type="number" min="0" data-slug="${esc(r.slug)}" data-base="${r.base}" value="${r.base}" aria-label="Received: ${esc(r.item.name)}">
          <button class="mat-qty-btn" data-claim-step="1" title="Shift-click: +10">+</button>
        </div>
      </div>`,
      )
      .join("");

    const { close, root } = openModal(`
    <div class="modal-title">Claim · ${esc(where)}</div>
    <label class="claim-mult">Claim <select class="level-select" data-mult><option value="1">×1</option><option value="2">×2</option></select></label>
    <div class="mat-card-grid claim-grid">${cards}</div>
    <div class="modal-actions">
      <button class="btn" data-close>Cancel</button>
      <button class="btn" data-yes>Claim</button>
    </div>`);

    root.querySelector(".modal").classList.add("modal-claim");
    const inputs = [...root.querySelectorAll(".claim-input")];
    root.querySelector("[data-mult]").addEventListener("change", (e) => {
      for (const input of inputs) input.value = Number(input.dataset.base) * Number(e.target.value);
    });
    root.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-claim-step]");
      if (!btn) return;
      const input = btn.parentElement.querySelector(".claim-input");
      input.value = Math.max(0, (Number(input.value) || 0) + Number(btn.dataset.claimStep) * (e.shiftKey ? 10 : 1));
    });
    root.querySelector("[data-yes]").addEventListener("click", () => {
      const added = {};
      SP.update((s) => {
        for (const input of inputs) {
          const n = Math.max(0, Math.floor(Number(input.value) || 0));
          if (!n) continue;
          s.inventory[input.dataset.slug] = (Number(s.inventory[input.dataset.slug]) || 0) + n;
          added[input.dataset.slug] = n;
        }
      });
      close();
      if (!Object.keys(added).length) return toast("Nothing to claim");
      toast("Claimed", {
        actionLabel: "Undo",
        onAction() {
          // take back exactly what this claim added; edits made since stay
          SP.update((s) => {
            for (const [slug, n] of Object.entries(added)) s.inventory[slug] = Math.max(0, (Number(s.inventory[slug]) || 0) - n);
          });
          toast("Claim undone");
        },
      });
    });
  }

  Object.assign(SP, { openClaimModal });
})((globalThis.SP = globalThis.SP || {}));
