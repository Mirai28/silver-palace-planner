/** Drop amounts window (opened from the Data tab): one table per category, dungeons as rows, amounts as columns. */
import { categoryAmount, clearDropDefaults, dropSource, followCategory, setCategoryAmount, setDungeonAmount, slotKey, slotsFor } from "../core/drops.js";
import { update } from "../core/state.js";
import { ctx } from "./components.js";
import { confirmDialog, esc, openModal, toast } from "./dom.js";

const NO_CATEGORY = "none";
const round = (n) => Math.round(Number(n) * 100) / 100;

/** Column title for an amount slot (a tier, a rarity, or one item). */
function slotLabel(slot, slugs, data) {
  const item = data.items[slugs[0]];
  if (slugs.length === 1 && slot === slugs[0]) return item.name;
  if (slot.startsWith("exp-r")) return `Rarity ${item.rarity} exp`;
  if (slot.startsWith("weekly-r")) return `Rarity ${item.rarity} weekly`;
  if (/^t\d+$/.test(slot)) return `Tier ${Number(slot.slice(1)) + 1} ${item.kind}`;
  return slugs.map((s) => data.items[s]?.name).join(" / ");
}

const num = (key, attrs, { value, placeholder, own }) =>
  `<input class="drop-input${own ? " own" : ""}" type="number" min="0" step="any" data-k="${esc(key)}" ${attrs} value="${value}" placeholder="${placeholder}">`;

function tableFor(tab, data, state) {
  const dungeons = Object.values(data.dungeons).filter((d) => (d.category || NO_CATEGORY) === tab);
  const slots = slotsFor(dungeons, data);
  const head = slots
    .map(({ slot, slugs }) => {
      const tip = slugs.map((s) => data.items[s]?.name).join(", ");
      return `<th style="--stripe: var(--rarity-${data.items[slugs[0]].rarity})" title="${esc(tip)}">${esc(slotLabel(slot, slugs, data))}</th>`;
    })
    .join("");
  const categoryRow =
    tab === NO_CATEGORY
      ? ""
      : `<tr class="drop-cat-row"><th scope="row">All dungeons</th>${slots
          .map(({ slot, slugs }) => {
            const v = categoryAmount(state, tab, slot, slugs);
            return `<td>${num(`cat:${tab}:${slot}`, `data-category="${esc(tab)}" data-slot="${esc(slot)}" data-slugs="${esc(slugs.join(","))}"`, { value: v != null ? round(v) : "", placeholder: "0" })}</td>`;
          })
          .join("")}<td></td></tr>`;
  const rows = dungeons
    .map((d) => {
      let hasOwn = false;
      const cells = slots
        .map(({ slot }) => {
          const slug = d.items.find((s) => slotKey(s, data, d) === slot);
          if (!slug) return `<td class="drop-na">·</td>`;
          const info = dropSource(d, state, data, slug);
          hasOwn ||= info.source === "own";
          return `<td title="${esc(data.items[slug].name)}">${num(`dun:${d.name}:${slug}`, `data-dungeon="${esc(d.name)}" data-slug="${esc(slug)}"`, {
            own: info.source === "own",
            value: info.source === "own" ? round(info.value) : "",
            placeholder: info.source === "category" ? round(info.value) : "0",
          })}</td>`;
        })
        .join("");
      const follow = d.category && hasOwn ? `<button class="drop-follow" data-follow="${esc(d.name)}" title="Use the category amounts again" aria-label="Follow category">↺</button>` : "";
      return `<tr><th scope="row">${esc(d.name)}</th>${cells}<td class="drop-end">${follow}</td></tr>`;
    })
    .join("");
  return `<table class="drops-table"><thead><tr><th></th>${head}<th></th></tr></thead><tbody>${categoryRow}${rows}</tbody></table>`;
}

function openDropsModal({ onClose } = {}) {
  const { data } = ctx;
  const tabs = Object.entries(data.categories).filter(([id]) => Object.values(data.dungeons).some((d) => d.category === id));
  if (Object.values(data.dungeons).some((d) => !d.category)) tabs.push([NO_CATEGORY, "No category"]);
  let tab = tabs[0][0];

  const { close, root } = openModal(
    `<div class="modal-title">Drop amounts</div>
    <div class="modal-sub">Average drops per run, used for the farm estimates. Fill in <b>All dungeons</b> once and every dungeon in the category follows it. Type in a dungeon's own row only where it differs.</div>
    <div class="drops-tabs"></div>
    <div class="drops-scroll"></div>
    <div class="drops-legend"><span class="drops-key own"></span> its own amount <span class="drops-key"></span> from the category (shown faded) · empty clears</div>
    <div class="modal-actions">
      <button class="btn btn-danger" data-clear style="margin-right:auto">Clear all</button>
      <button class="btn btn-primary" data-close>Done</button>
    </div>`,
    { onClose },
  );
  root.querySelector(".modal").classList.add("modal-drops");
  const tabsEl = root.querySelector(".drops-tabs");
  const scrollEl = root.querySelector(".drops-scroll");

  function draw() {
    if (!root.isConnected) return;
    const key = document.activeElement?.dataset?.k;
    const left = scrollEl.scrollLeft;
    tabsEl.innerHTML = tabs.map(([id, name]) => `<button class="chip ${id === tab ? "active" : ""}" data-tab="${esc(id)}">${esc(name)}</button>`).join("");
    scrollEl.innerHTML = tableFor(tab, ctx.data, ctx.state);
    scrollEl.scrollLeft = left;
    const again = key && [...scrollEl.querySelectorAll(".drop-input")].find((el) => el.dataset.k === key);
    if (again) {
      again.focus();
      again.select();
    }
  }

  root.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-tab]");
    if (t) {
      tab = t.dataset.tab;
      return draw();
    }
    const f = e.target.closest("[data-follow]");
    if (f) {
      update((s) => followCategory(s, ctx.data.dungeons[f.dataset.follow]), { silent: true });
      return draw();
    }
    if (e.target.closest("[data-clear]")) {
      if (await confirmDialog("Clear all drop amounts?", "Farm estimates will need amounts again, from Claim or from this window.", { confirmLabel: "Clear", danger: true })) {
        update((s) => clearDropDefaults(s), { silent: true });
        toast("Drop amounts cleared");
        draw();
      }
    }
  });

  root.addEventListener("change", (e) => {
    const input = e.target.closest(".drop-input");
    if (!input) return;
    const raw = input.value.trim();
    const n = raw === "" ? null : Number(raw);
    if (n !== null && (!Number.isFinite(n) || n < 0)) {
      toast("Enter 0 or more");
      return draw();
    }
    const d = input.dataset;
    update(
      (s) => {
        if (d.category) setCategoryAmount(s, d.category, d.slot, d.slugs.split(","), n);
        else setDungeonAmount(s, ctx.data.dungeons[d.dungeon], d.slug, n);
      },
      { silent: true },
    );
    setTimeout(draw, 0); // after focus has moved on, so Tab still reaches the next field
  });

  draw();
  return { close, root };
}

export { openDropsModal };
