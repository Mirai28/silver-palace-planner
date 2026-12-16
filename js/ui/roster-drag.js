/**
 * Roster reordering. Pointer-based (not HTML5 drag & drop) so the card follows the cursor
 * and the other cards slide out of the way live. The real card stays in the grid as a
 * dimmed placeholder; a floating clone is what you hold. On release the order is saved.
 */
(function (SP) {
  const SLIDE = { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" };
  const cardsOf = (grid) => [...grid.querySelectorAll(".roster-card[data-id]")];
  const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

  /** commit(ids): save the new order. cancel(): redraw the roster from saved state. */
  function wireRosterDrag(commit, cancel) {
    let st = null; // the drag in progress
    let suppressClick = false;

    document.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 || st) return;
      const card = ev.target.closest?.(".roster-card[data-id]");
      if (!card || ev.target.closest("button")) return;
      const r = card.getBoundingClientRect();
      st = {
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
      st.startIds = cardsOf(st.grid).map((c) => c.dataset.id);
      const ghost = st.card.cloneNode(true);
      ghost.removeAttribute("data-id"); // keep it out of the card queries
      ghost.classList.add("roster-ghost");
      ghost.style.width = `${st.w}px`;
      ghost.style.height = `${st.h}px`;
      ghost.style.transformOrigin = `${st.offX}px ${st.offY}px`;
      document.body.appendChild(ghost);
      st.ghost = ghost;
      st.card.classList.add("drag-placeholder");
      document.body.classList.add("roster-dragging");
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
      document.body.classList.remove("roster-dragging");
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
      const settle = s.ghost.animate([{ transform: s.transform }, { transform: `translate(${t.left}px, ${t.top}px) scale(1) rotate(0deg)` }], {
        duration: 170,
        easing: "ease-out",
        fill: "forwards",
      });
      settle.onfinish = () => {
        const ids = cardsOf(s.grid).map((c) => c.dataset.id);
        const changed = ids.join() !== s.startIds.join();
        cleanup(s);
        if (changed) commit(ids.map(Number));
      };
    });

    const abort = () => {
      if (!st) return;
      const s = st;
      st = null;
      if (!s.active) return;
      cleanup(s);
      cancel();
    };
    window.addEventListener("pointercancel", abort);
    window.addEventListener("keydown", (ev) => ev.key === "Escape" && abort());

    // a drag ends with a click on the card: swallow it so it doesn't open the editor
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

  Object.assign(SP, { wireRosterDrag });
})((globalThis.SP = globalThis.SP || {}));
