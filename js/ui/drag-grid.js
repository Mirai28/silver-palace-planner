/**
 * Shared pointer-based grid reordering. The card follows the cursor as a floating
 * clone while the real card stays in the grid as a dimmed placeholder and the
 * other cards slide out of the way live. On release the new order is committed.
 */
const SLIDE = { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" };
const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

function wireGridDrag({ cardSelector, ignoreSelector = "button", idAttr, ghostClass, draggingClass, commit, cancel }) {
  const cardsOf = (grid) => [...grid.querySelectorAll(cardSelector)];
  const readId = (el) => el.getAttribute(idAttr);
  let st = null; // drag in progress
  let settleAnim = null;
  let suppressClick = false;
  let clickTimer = null;

  document.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || st || settleAnim) return;
    const card = ev.target.closest?.(cardSelector);
    if (!card || (ignoreSelector && ev.target.closest(ignoreSelector))) return;
    const r = card.getBoundingClientRect();
    st = {
      pointerId: ev.pointerId,
      card,
      grid: card.parentElement,
      x0: ev.clientX,
      y0: ev.clientY,
      offX: ev.clientX - r.left,
      offY: ev.clientY - r.top,
      w: r.width,
      h: r.height,
      active: false,
      lastSwap: 0,
      transform: "",
    };
  });

  function begin() {
    st.active = true;
    suppressClick = true;
    clearTimeout(clickTimer);
    st.startIds = cardsOf(st.grid).map(readId);
    const ghost = st.card.cloneNode(true);
    ghost.removeAttribute(idAttr); // keep it out of the card queries
    ghost.classList.add(ghostClass);
    ghost.style.width = `${st.w}px`;
    ghost.style.height = `${st.h}px`;
    ghost.style.transformOrigin = `${st.offX}px ${st.offY}px`;
    document.body.appendChild(ghost);
    st.ghost = ghost;
    st.card.classList.add("drag-placeholder");
    document.body.classList.add(draggingClass);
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
      if (a.left !== b.left || a.top !== b.top)
        c.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], SLIDE);
    }
    st.lastSwap = now;
  }

  window.addEventListener("pointermove", (ev) => {
    if (!st || ev.pointerId !== st.pointerId) return;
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
    document.body.classList.remove(draggingClass);
    settleAnim = null;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => (suppressClick = false), 50);
  };

  window.addEventListener("pointerup", (ev) => {
    if (!st || ev.pointerId !== st.pointerId) return;
    const s = st;
    st = null;
    if (!s.active) return; // it was a plain click
    s.card.getAnimations().forEach((a) => a.cancel());
    const t = s.card.getBoundingClientRect();
    // settle the floating card into its slot, then save
    const anim = s.ghost.animate([{ transform: s.transform }, { transform: `translate(${t.left}px, ${t.top}px) scale(1) rotate(0deg)` }], {
      duration: 170,
      easing: "ease-out",
      fill: "forwards",
    });
    settleAnim = { anim, session: s };
    anim.onfinish = () => {
      if (settleAnim?.anim !== anim) return;
      const ids = cardsOf(s.grid).map(readId);
      const changed = ids.join() !== s.startIds.join();
      cleanup(s);
      if (changed) commit(ids);
    };
  });

  const abort = (ev) => {
    if (ev?.type === "pointercancel" && st && ev.pointerId !== st.pointerId) return;
    if (settleAnim) {
      const { anim, session } = settleAnim;
      settleAnim = null;
      anim.cancel();
      cleanup(session);
      cancel();
      return;
    }
    if (!st) return;
    const s = st;
    st = null;
    if (!s.active) return;
    cleanup(s);
    cancel();
  };
  window.addEventListener("pointercancel", abort);
  window.addEventListener("blur", abort);
  window.addEventListener("keydown", (ev) => ev.key === "Escape" && abort());

  // a drag ends with a click on the card: swallow it so it doesn't trigger a click underneath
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

export { wireGridDrag };
