/**
 * Gifts tab: track each companion's Trust level, give gifts (respecting the daily limits),
 * and see how many gifts, days and Antique Coins it takes to reach a target level.
 * Logic lives in core/trust.js; this file only draws it and wires the buttons.
 */
import * as store from "../core/state.js";
import {
  dateBlock,
  giftBlock,
  giftInfo,
  giveDate,
  giveGift,
  levelProgress,
  formatResetTime,
  hasResetTime,
  normalizeTrust,
  preferredGifts,
  resetMinutes,
  projectCharacter,
  quickGift,
  setTrust,
  stepPerDay,
  togglePriority,
  totalToLevel,
  trustCharacters,
  undoGift,
} from "../core/trust.js";
import { ctx, entityImg } from "./components.js";
import { esc, fmt, openModal, toast } from "./dom.js";
import { wireGridDrag } from "./drag-grid.js";
import { goTo } from "./nav.js";

const COINS = "Antique Coins";

/** The two gift buttons on every card: the character's preferred purple and gold gifts. */
const GIFT_BUTTONS = [
  { mode: "preferred-purple", key: "purple", label: "Purple Gift" },
  { mode: "preferred-gold", key: "gold", label: "Gold Gift" },
];

const BLOCK_TEXT = {
  reached: "Target level reached",
  "char-limit": "This companion has reached today's gift limit",
  "total-limit": "Today's gift limit across all companions is used up",
  "date-limit": "Today's dates are used up",
};

/** Keep the saved tracker in step with the data and the game day. Called before every draw. */
function sync() {
  const { data, state } = ctx;
  // The target level is no longer adjustable: everyone is always working toward max Trust.
  let changed = false;
  for (const c of Object.values(state.trust.chars || {})) {
    if (c.target !== data.trust.maxLevel) {
      c.target = data.trust.maxLevel;
      changed = true;
    }
  }
  if (normalizeTrust(state.trust, data.trust, trustCharacters(data)) || changed) store.update(() => {}, { silent: true });
  return { rules: data.trust, trust: state.trust, ids: trustCharacters(data) };
}

/* ---------------- drawing ---------------- */

function card(id, { priority }, { rules, trust }) {
  const { data } = ctx;
  const owner = data.characters.get(id);
  const c = trust.chars[id];
  const prog = levelProgress(rules, c.exp);
  const targetTotal = totalToLevel(rules, c.target);
  const remaining = Math.max(0, targetTotal - c.exp);
  const maxed = prog.level >= rules.maxLevel;
  const isPriority = trust.priority.some((p) => p.id === id);
  const gift = giftInfo(rules, c.mode);
  const block = giftBlock(trust, rules, id);
  const dateBlocked = dateBlock(trust, rules, id);
  const limit = rules.limits.perCharacter;

  const pips = Array.from({ length: limit }, (_, i) => `<span class="trust-pip ${i < c.given ? "used" : ""}"></span>`).join("");

  const projection = priority
    ? (() => {
        const p = projectCharacter(trust, rules, id);
        return `<div class="trust-proj">
      <div>Days to Lv ${c.target}: <span>${p.remaining ? fmt(p.days) : "—"}</span></div>
      <div>Total ${COINS}: <span>${fmt(p.cost)} (${fmt(p.gifts)} gifts)</span></div>
    </div>`;
      })()
    : "";

  const stepper = priority
    ? (() => {
        const p = trust.priority.find((x) => x.id === id);
        return `<div class="trust-stepper-row"><span>Gifts / day</span>
          <div class="trust-stepper">
            <button class="trust-step-btn" data-action="trust-step" data-id="${esc(id)}" data-delta="-1" aria-label="Fewer gifts per day" ${p.perDay <= 1 ? "disabled" : ""}>−</button>
            <span class="trust-step-count">${p.perDay}</span>
            <button class="trust-step-btn" data-action="trust-step" data-id="${esc(id)}" data-delta="1" aria-label="More gifts per day" ${p.perDay >= limit || trust.priority.reduce((n, x) => n + x.perDay, 0) >= rules.limits.total ? "disabled" : ""}>+</button>
          </div></div>`;
      })()
    : "";

  const pref = preferredGifts(data.gifts, id);
  const giftButtons = GIFT_BUTTONS.map((b) => {
    const g = giftInfo(rules, b.mode);
    const names = pref[b.key].map(esc).join(", ");
    return `<button class="trust-gift-btn ${c.mode === b.mode ? "selected" : ""}" data-action="trust-mode" data-id="${esc(id)}" data-mode="${b.mode}" aria-pressed="${c.mode === b.mode}" title="+${fmt(g.exp)} Trust EXP, ${fmt(g.cost)} ${COINS}">
        <span class="trust-gift-name">${b.label}</span>${names ? `<small>${names}</small>` : ""}
      </button>`;
  }).join("");
  const giftLabel = `Gift (+${fmt(gift.exp)})<small>${esc(gift.name)} gift</small>`;

  return `<div class="trust-card ${maxed ? "maxed" : ""} ${isPriority ? "prioritized" : ""}" data-trust-id="${esc(id)}" ${priority ? `data-priority-drag="${esc(id)}"` : ""}>
    <div class="trust-card-head">
      <div class="trust-avatar">${entityImg("character", owner)}</div>
      <div class="trust-name">${esc(owner.name)}</div>
      <div class="trust-level">Lv ${prog.level}</div>
      <button class="trust-icon-btn" data-action="trust-edit" data-id="${esc(id)}" title="Edit Trust" aria-label="Edit Trust">✎</button>
    </div>
    <div class="trust-gift-btns">${giftButtons}</div>
    <div class="trust-bar-block">
      <div class="trust-bar-label"><span>Lv ${prog.level} → Lv ${Math.min(prog.level + 1, rules.maxLevel)}</span><span>${maxed ? "MAX" : `${fmt(prog.current)} / ${fmt(prog.needed)}`}</span></div>
      <div class="trust-bar"><div class="trust-bar-fill" style="width:${Math.round(prog.fraction * 100)}%"></div></div>
    </div>
    <div class="trust-bar-block">
      <div class="trust-bar-label"><span>Trust EXP to Lv ${c.target}</span><span>${remaining <= 0 ? "Reached!" : `${fmt(remaining)} left`}</span></div>
      <div class="trust-bar"><div class="trust-bar-fill" style="width:${Math.round(Math.min(1, c.exp / targetTotal) * 100)}%"></div></div>
    </div>
    ${projection}
    ${stepper}
    <div class="trust-actions">
      <button class="trust-give-btn" data-action="trust-gift" data-id="${esc(id)}" ${block ? `disabled title="${esc(BLOCK_TEXT[block])}"` : ""}>${giftLabel}</button>
      ${priority ? `<button class="trust-icon-btn trust-date-btn" data-action="trust-date" data-id="${esc(id)}" ${dateBlocked ? `disabled title="${esc(BLOCK_TEXT[dateBlocked])}"` : `title="+${fmt(rules.dates.exp)} Trust EXP (${rules.dates.total} dates a day across all companions)"`}>Date</button>` : ""}
      <span class="trust-pips" title="Gifts given today">${pips}</span>
      <button class="trust-icon-btn trust-star ${isPriority ? "active" : ""}" data-action="trust-star" data-id="${esc(id)}" title="${isPriority ? "Remove from priority" : "Add to priority"}" aria-label="Toggle priority">★</button>
    </div>
  </div>`;
}

function renderTrust(panel) {
  const view = sync();
  const { rules, trust, ids } = view;
  const { total } = rules.limits;

  const slots = trust.priority.reduce((a, p) => a + p.perDay, 0);
  let dailyCost = 0;
  for (const p of trust.priority) dailyCost += projectCharacter(trust, rules, p.id).dailyCost;

  const everyone = [...ids].sort((a, b) => trust.chars[b].exp - trust.chars[a].exp || ctx.data.characters.get(a).name.localeCompare(ctx.data.characters.get(b).name));

  const priorityBody = trust.priority.length
    ? `<div class="trust-summary-bar">
        <div>Slots: <span class="${slots > total ? "over" : ""}">${slots} / ${total}${slots > total ? " ⚠" : ""}</span></div>
        <div>Daily: <span>${fmt(dailyCost)}</span></div>
        <div>Weekly: <span>${fmt(dailyCost * 7)}</span></div>
      </div>
      <div class="trust-grid" id="trust-priority-list">${trust.priority.map((p) => card(p.id, { priority: true }, view)).join("")}</div>`
    : `<div class="empty-note">No priority characters. Use the ★ button on any companion.</div>`;

  const resetNote = hasResetTime(trust)
    ? ""
    : `<div class="trust-note">Before anything else, set your server reset time (in your local time) on the Data tab. The daily limits count from it, and until then they reset at ${formatResetTime(resetMinutes(trust, rules))}. <button type="button" class="btn" data-action="trust-open-data">Set it</button></div>`;

  const canQuick =
    trust.totalGiven < total &&
    trust.priority.some((p) => trust.chars[p.id].given < p.perDay && !giftBlock(trust, rules, p.id));

  panel.innerHTML = `
  ${resetNote}
  <div class="trust-daily">
    <span>Daily gifts: <strong>${trust.totalGiven} / ${total}</strong></span>
    <div class="trust-bar trust-daily-bar"><div class="trust-bar-fill" style="width:${Math.round((trust.totalGiven / total) * 100)}%"></div></div>
    <span>Daily dates: <strong>${trust.totalDates} / ${rules.dates.total}</strong></span>
    <span class="muted trust-reset" title="Your local reset time (change it on the Data tab)">Resets ${formatResetTime(resetMinutes(trust, rules))}</span>
    <button class="btn btn-primary" data-action="trust-quick" ${canQuick ? "" : "disabled"}>Quick Gift</button>
    <button class="btn" data-action="trust-undo" ${trust.log.length ? "" : "disabled"}>↩ Undo</button>
  </div>
  <div class="section-title">Priority</div>
  ${priorityBody}
  <div class="section-title">All companions</div>
  <div class="trust-grid">${everyone.map((id) => card(id, { priority: false }, view)).join("")}</div>`;

}

/* ---------------- edit modal ---------------- */

function openEdit(id) {
  const { rules, trust } = sync();
  const owner = ctx.data.characters.get(id);
  const prog = levelProgress(rules, trust.chars[id].exp);
  const levels = Array.from({ length: rules.maxLevel }, (_, i) => i + 1);
  const { close, root } = openModal(`
    <div class="modal-title">Edit Trust: ${esc(owner.name)}</div>
    <div class="modal-sub">Enter the level and Trust EXP shown on their profile.</div>
    <div class="trust-edit">
      <label>Trust level
        <select class="level-select" data-edit-level>${levels.map((l) => `<option value="${l}" ${l === prog.level ? "selected" : ""}>Level ${l}</option>`).join("")}</select>
      </label>
      <label data-edit-row>Trust EXP in this level
        <span class="trust-edit-exp"><input class="text-input" type="number" min="0" data-edit-exp> <span class="muted" data-edit-max></span></span>
      </label>
    </div>
    <div class="modal-actions">
      <button class="btn" data-close>Cancel</button>
      <button class="btn btn-primary" data-save>Save</button>
    </div>`);
  const level = root.querySelector("[data-edit-level]");
  const exp = root.querySelector("[data-edit-exp]");
  const max = root.querySelector("[data-edit-max]");
  const row = root.querySelector("[data-edit-row]");
  const refresh = () => {
    const lv = Number(level.value);
    const isMax = lv >= rules.maxLevel;
    const needed = rules.levels.find((s) => s.from === lv)?.exp ?? 0;
    max.textContent = `/ ${fmt(needed)}`;
    exp.disabled = isMax;
    row.style.opacity = isMax ? "0.4" : "1";
    exp.value = isMax ? 0 : lv === prog.level ? prog.current : 0;
  };
  level.addEventListener("change", refresh);
  refresh();
  root.querySelector("[data-save]").addEventListener("click", () => {
    store.update((s) => setTrust(s.trust, rules, id, Number(level.value), Number(exp.value)));
    close();
  });
}

/* ---------------- actions ---------------- */

const trustActions = {
  "trust-gift"(el) {
    const { rules } = sync();
    store.update((s) => giveGift(s.trust, rules, el.dataset.id));
  },
  "trust-date"(el) {
    const { rules } = sync();
    store.update((s) => giveDate(s.trust, rules, el.dataset.id));
  },
  "trust-mode"(el) {
    const { id, mode } = el.dataset;
    store.update((s) => {
      if (s.trust.chars[id]) s.trust.chars[id].mode = mode;
    });
  },
  "trust-star"(el) {
    const { rules } = sync();
    let ok = true;
    store.update((s) => (ok = togglePriority(s.trust, rules, el.dataset.id)));
    if (!ok) toast(`Priority is full: all ${rules.limits.total} daily slots are in use, remove someone first`);
  },
  "trust-step"(el) {
    const { rules } = sync();
    store.update((s) => stepPerDay(s.trust, rules, el.dataset.id, Number(el.dataset.delta)));
  },
  "trust-edit": (el) => openEdit(el.dataset.id),
  "trust-quick"() {
    const { rules } = sync();
    let given = 0;
    store.update((s) => (given = quickGift(s.trust, rules)));
    if (!given) toast("Nothing to gift: limits reached or targets met");
  },
  "trust-undo"() {
    sync();
    store.update((s) => undoGift(s.trust));
  },
  "trust-open-data": () => goTo("data"),
};

/** One-time wiring (called from main.js): the priority drag-to-reorder. */
function wireTrust() {
  wireGridDrag({
    cardSelector: ".trust-card[data-priority-drag]",
    ignoreSelector: "button, select, input",
    idAttr: "data-priority-drag",
    ghostClass: "trust-ghost",
    draggingClass: "trust-dragging",
    commit: (order) => store.update((x) => x.trust.priority.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))),
    cancel: () => store.update(() => {}),
  });
}

export { renderTrust, trustActions, wireTrust };
