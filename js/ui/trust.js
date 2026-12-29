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
import { $, esc, fmt, openModal, toast } from "./dom.js";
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

  panel.innerHTML = `
  ${resetNote}
  <div class="trust-daily">
    <span>Daily gifts: <strong>${trust.totalGiven} / ${total}</strong></span>
    <div class="trust-bar trust-daily-bar"><div class="trust-bar-fill" style="width:${Math.round((trust.totalGiven / total) * 100)}%"></div></div>
    <span>Daily dates: <strong>${trust.totalDates} / ${rules.dates.total}</strong></span>
    <span class="muted trust-reset" title="Your local reset time (change it on the Data tab)">Resets ${formatResetTime(resetMinutes(trust, rules))}</span>
    <button class="btn btn-primary" data-action="trust-quick" ${!trust.priority.length || trust.totalGiven >= total ? "disabled" : ""}>Quick Gift</button>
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
  const level = $("[data-edit-level]", root);
  const exp = $("[data-edit-exp]", root);
  const max = $("[data-edit-max]", root);
  const row = $("[data-edit-row]", root);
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
  $("[data-save]", root).addEventListener("click", () => {
    store.update((s) => setTrust(s.trust, rules, id, Number(level.value), Number(exp.value)));
    close();
  });
}

/* ---------------- drag to reorder priority ----------------
 * Same pointer-based drag as the roster on the Summary tab (ui/roster-drag.js): the card follows
 * the cursor as a floating copy, the real card stays in the grid as a dimmed placeholder, the other
 * cards slide out of the way live, and the order is saved on release. */

const SLIDE = { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" };
const DRAG_CARD = ".trust-card[data-priority-drag]";
const cardsOf = (grid) => [...grid.querySelectorAll(DRAG_CARD)];
const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

function wirePriorityDrag() {
  let st = null; // the drag in progress
  let suppressClick = false;

  document.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || st) return;
    const card = ev.target.closest?.(DRAG_CARD);
    if (!card || ev.target.closest("button, select, input")) return;
    const r = card.getBoundingClientRect();
    st = { card, grid: card.parentElement, x0: ev.clientX, y0: ev.clientY, offX: ev.clientX - r.left, offY: ev.clientY - r.top, w: r.width, h: r.height, active: false, lastSwap: 0, transform: "" };
  });

  function begin() {
    st.active = true;
    suppressClick = true;
    st.startIds = cardsOf(st.grid).map((c) => c.dataset.priorityDrag);
    const ghost = st.card.cloneNode(true);
    ghost.removeAttribute("data-priority-drag"); // keep it out of the card queries
    ghost.classList.add("trust-ghost");
    ghost.style.width = `${st.w}px`;
    ghost.style.height = `${st.h}px`;
    ghost.style.transformOrigin = `${st.offX}px ${st.offY}px`;
    document.body.appendChild(ghost);
    st.ghost = ghost;
    st.card.classList.add("drag-placeholder");
    document.body.classList.add("trust-dragging");
  }

  function swapIfOver(x, y) {
    const now = performance.now();
    if (now - st.lastSwap < 120) return; // let the slide settle before the next swap
    const cards = cardsOf(st.grid);
    if (inside(st.card.getBoundingClientRect(), x, y)) return;
    const over = cards.find((c) => c !== st.card && inside(c.getBoundingClientRect(), x, y));
    if (!over) return;
    // FLIP: remember where everything is, move the placeholder, then slide cards from old to new spot
    const first = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
    cards.forEach((c) => c.getAnimations().forEach((a) => a.cancel()));
    const movingForward = cards.indexOf(over) > cards.indexOf(st.card);
    st.grid.insertBefore(st.card, movingForward ? over.nextSibling : over);
    for (const c of cards) {
      const a = first.get(c);
      const b = c.getBoundingClientRect();
      if (a.left !== b.left || a.top !== b.top) c.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], SLIDE);
    }
    st.lastSwap = now;
  }

  window.addEventListener("pointermove", (ev) => {
    if (!st) return;
    if (!st.active) {
      if (Math.hypot(ev.clientX - st.x0, ev.clientY - st.y0) < 6) return;
      begin();
    }
    ev.preventDefault();
    st.transform = `translate(${ev.clientX - st.offX}px, ${ev.clientY - st.offY}px) scale(1.05) rotate(1.5deg)`;
    st.ghost.style.transform = st.transform;
    swapIfOver(ev.clientX, ev.clientY);
  });

  const cleanup = (s) => {
    s.ghost?.remove();
    s.card.classList.remove("drag-placeholder");
    document.body.classList.remove("trust-dragging");
    setTimeout(() => (suppressClick = false), 50);
  };

  window.addEventListener("pointerup", () => {
    if (!st) return;
    const s = st;
    st = null;
    if (!s.active) return; // it was a plain click
    s.card.getAnimations().forEach((a) => a.cancel());
    const t = s.card.getBoundingClientRect();
    // settle the floating card into its slot, then save
    const settle = s.ghost.animate([{ transform: s.transform }, { transform: `translate(${t.left}px, ${t.top}px) scale(1) rotate(0deg)` }], { duration: 170, easing: "ease-out", fill: "forwards" });
    settle.onfinish = () => {
      const order = cardsOf(s.grid).map((c) => c.dataset.priorityDrag);
      const changed = order.join() !== s.startIds.join();
      cleanup(s);
      if (changed) store.update((x) => x.trust.priority.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)));
    };
  });

  const abort = () => {
    if (!st) return;
    const s = st;
    st = null;
    if (!s.active) return;
    cleanup(s);
    store.update(() => {}); // redraw from saved state
  };
  window.addEventListener("pointercancel", abort);
  window.addEventListener("keydown", (ev) => ev.key === "Escape" && abort());

  // a drag ends with a click on the card: swallow it so it doesn't trigger a button underneath
  document.addEventListener(
    "click",
    (ev) => {
      if (!suppressClick) return;
      ev.stopPropagation();
      ev.preventDefault();
    },
    true,
  );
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
    if (!ok) toast("Priority is full: all 12 daily slots are in use, remove someone first");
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
    store.update((s) => undoGift(s.trust));
  },
  "trust-open-data": () => goTo("data"),
};

/** One-time wiring (called from main.js): the priority drag-to-reorder. */
function wireTrust() {
  wirePriorityDrag();
}

export { renderTrust, trustActions, wireTrust };
