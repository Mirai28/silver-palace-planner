/** Character / Motive tab, edit mode: set from -> to targets for one roster entry. */
(function (SP) {
  const {
    copyNumber,
    NODE_DONE,
    NODE_PLANNED,
    checkpoints,
    computeNeeds,
    ctx,
    elementTag,
    entityImg,
    entryWarnings,
    esc,
    fmt,
    fulfil,
    getEntity,
    getEntryById,
    nav,
    nodeStates,
    nodeTemplate,
    rangeRow,
    resolveCost,
    renderMaterialSections,
    roleTag,
    skillRange,
    skillSteps,
    stars,
  } = SP;
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => ({ value: a + i, label: String(a + i) }));

  const NODE_LABEL = ["", "Planned", "Unlocked"];

  /** Little line glyphs (24x24 grid) picked from the stat name. */
  const GLYPHS = {
    hp: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
    def: "M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z",
    atk: "M6 18L18 6M14 6h4v4M7 14l3 3M5 19l2-2",
    dmg: "M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-3 0-6 1-9z",
    other: "M12 3l7 9-7 9-7-9z",
  };
  const glyphFor = (stat = "") => {
    const t = stat.toLowerCase();
    return /hp|health/.test(t) ? GLYPHS.hp : /def/.test(t) ? GLYPHS.def : /atk|attack/.test(t) ? GLYPHS.atk : /dmg|bonus/.test(t) ? GLYPHS.dmg : GLYPHS.other;
  };
  const svgIcon = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  /** Split n nodes over b branches, giving the extras to the branches nearest the middle-left/right (5 branches, 12 nodes -> 2,3,2,3,2). */
  function branchCounts(n, b) {
    const counts = Array(b).fill(Math.floor(n / b));
    const rem = n - counts[0] * b;
    for (let j = 0; j < rem; j++) counts[Math.min(b - 1, Math.floor(((j + 0.5) * b) / rem))]++;
    return counts;
  }

  /**
   * Stat nodes drawn as a fan of branches, one per skill, like the in-game Character Methods screen.
   * The game doesn't tie nodes to skills, so nodes are numbered by cost (#1 cheapest) and laid out
   * tier by tier: the cheap ones sit at the base of each branch, the dearest at the tips.
   */
  function nodeSection(owner, settings) {
    const { data } = ctx;
    const template = nodeTemplate(owner, data);
    const states = nodeStates(settings.nodes, template.length);
    const skills = owner.skills || [];
    const B = Math.max(1, skills.length);
    const counts = branchCounts(template.length, B);
    const W = 1000,
      Y0 = 70,
      H = 400; // crop the viewBox to just the node area
    const ty = (y) => ((y - Y0) / H) * 100;
    const orbs = Array.from({ length: B }, (_, b) => {
      const f = B === 1 ? 0.5 : b / (B - 1);
      const c = f - 0.5;
      return { x: 120 + f * 760, y: 515 + (1 - 4 * c * c) * 100, ex: 120 + f * 760, ey: 50 };
    });
    // tier-major assignment of node indexes to branches
    const slots = Array.from({ length: B }, () => []);
    for (let tier = 0, next = 0; next < template.length; tier++)
      for (let b = 0; b < B && next < template.length; b++) if (counts[b] > tier) slots[b].push(next++);

    const tiers = Math.max(...counts);
    const rowGap = tiers > 1 ? 270 / (tiers - 1) : 0;
    let lines = "",
      nodes = "";
    slots.forEach((idxs, b) => {
      const o = orbs[b];
      const pt = (k) => ({ x: o.x, y: 410 - k * rowGap }); // same tier = same height in every column
      const pts = idxs.map((_, k) => pt(k));
      pts.forEach((q, k) => {
        if (!k) return;
        const lit = states[idxs[k]] && states[idxs[k - 1]] ? " lit" : "";
        lines += `<line class="fan-line${lit}" x1="${pts[k - 1].x}" y1="${pts[k - 1].y}" x2="${q.x}" y2="${q.y}"/>`;
      });
      idxs.forEach((ix, k) => {
        const node = owner.nodes[ix];
        const cost = resolveCost(template[ix], owner, data)
          .map((c) => (c.item === data.progression.currency ? `${fmt(c.count)} Ounce` : `${fmt(c.count)}× ${esc(data.items[c.item].name)}`))
          .join("<br>");
        const p = pts[k];
        nodes += `<button class="fan-node state-${states[ix]}" style="left:${p.x / 10}%;top:${ty(p.y)}%" data-action="cycle-node" data-index="${ix}" aria-label="Node ${ix + 1}: ${esc(node?.stat || "Stat")}, ${NODE_LABEL[states[ix]] || "locked"}">
        ${svgIcon(glyphFor(node?.stat))}
        <span class="fan-num">#${ix + 1}</span>
        <span class="fan-tip ${p.y < 190 ? "down" : ""}"><b>${esc(node?.stat || "Stat")} +${esc(node?.value ?? "?")}%</b>${cost}<em>${NODE_LABEL[states[ix]] || "Not unlocked"}</em></span>
      </button>`;
      });
    });
    return `<div class="fan-scroll"><div class="fan-board">
      <svg class="fan-rings" viewBox="0 ${Y0} ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${nodes}
    </div></div>`;
  }

  function renderEditor(panel) {
    const { data, state } = ctx;
    const entry = getEntryById(nav.entryId);
    if (!entry) {
      nav.entryId = null;
      return;
    }
    const owner = getEntity(data, entry.type, entry.ref);
    const s = entry.settings;
    const isChar = entry.type === "character";

    const cps = checkpoints(entry.type, data.progression).map((c) => ({ value: c.id, label: c.id }));
    const cell = (label, sub, controls) =>
      `<div class="upgrade-row"><div class="upgrade-row-text"><div class="upgrade-row-label">${esc(label)}</div><div class="upgrade-row-sub">${esc(sub)}</div></div>${controls}</div>`;

    let cells = cell("Level / Ascension", "A = ascended (cap +10)", rangeRow("level", "level", cps, s.level.from, s.level.to));
    if (isChar) {
      for (const sk of owner.skills) {
        const { min, max } = skillRange(owner, sk, data);
        const r = s.skills[sk.id] ?? { from: min, to: min };
        cells += cell(sk.type, sk.name, rangeRow("skill", sk.id, range(min, max), r.from, r.to));
      }
    }

    const warnings = entryWarnings(entry, data);
    const needs = computeNeeds(entry, data);
    const rows = fulfil(needs, state.inventory, data);
    const hasNeeds = Object.keys(needs).length > 0;

    panel.innerHTML = `
    <div class="entity-header">
      <div class="entity-header-left">
        <div class="entity-avatar">${entityImg(entry.type, owner)}</div>
        <div>
          <div class="entity-title">${esc(owner.name)}${copyNumber(entry) ? ` #${copyNumber(entry)}` : ""}</div>
          <div class="entity-sub">${esc(owner.title || "Motive")} · ${stars(owner.rarity)}</div>
          <div>${roleTag(owner.role)} ${isChar ? elementTag(owner.element) : ""}</div>
        </div>
      </div>
      <div class="entity-actions">
        <button class="btn" data-action="back-to-browser">← All</button>
        ${isChar ? "" : `<button class="btn" data-action="duplicate-entry" title="Add another copy of this motive, levelled independently">＋ Add copy</button>`}
        <button class="btn btn-done" data-action="mark-done" title="Spend the materials and set current = target">✓ Mark done</button>
        <button class="btn btn-danger" data-action="remove-entry">✕ Remove</button>
      </div>
    </div>
    ${
      isChar
        ? `<div class="section-title">Upgrades</div>
    <div class="methods">
      <div class="methods-col"><div class="methods-head">Targets</div><div class="upgrade-grid">${cells}</div></div>
      <div class="methods-col methods-nodes"><div class="methods-head">Stat nodes</div>${nodeSection(owner, s)}</div>
    </div>`
        : `<div class="section-title">Targets</div><div class="upgrade-grid">${cells}</div>`
    }
    ${warnings.length ? `<div class="warning-list">${warnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join("")}</div>` : ""}
    <div class="section-title">Required materials</div>
    ${hasNeeds ? renderMaterialSections(needs, rows, { idPrefix: "ed" }) : `<div class="empty-note">No upgrades selected.</div>`}`;
  }

  /** Apply a changed from/to select to the entry's settings (called by main.js). */
  function applyRangeChange(entry, kind, key, end, rawValue) {
    const { data } = ctx;
    const s = entry.settings;
    const isLevel = kind === "level";
    const cps = isLevel ? checkpoints(entry.type, data.progression).map((c) => c.id) : null;
    const val = isLevel ? rawValue : Number(rawValue);
    const target = kind === "skill" ? s.skills[key] : s[kind];
    target[end] = val;
    const before = (a, b) => (isLevel ? cps.indexOf(a) < cps.indexOf(b) : a < b);
    if (end === "from" && before(target.to, target.from)) target.to = target.from;
    if (end === "to" && before(target.to, target.from)) target.from = target.to;
  }

  Object.assign(SP, { renderEditor, applyRangeChange });
})((globalThis.SP = globalThis.SP || {}));
