/** Character / Motive tab, browse mode: pick something to plan. */
(function (SP) {
  const { ctx, elementTag, entityImg, esc, findEntry, nav, roleTag, stars } = SP;
  const ROLES = ["hero", "guardian", "outlaw", "victim", "saviour", "witness"];

  function card(type, owner) {
    const inRoster = findEntry(type, owner.id);
    const copies = ctx.state.roster.filter((e) => e.type === type && e.ref === owner.id).length;
    return `<div class="entity-card ${inRoster ? "in-roster" : ""}" data-action="pick-entity" data-type="${type}" data-ref="${esc(owner.id)}">
    ${inRoster ? `<div class="entity-card-check">${copies > 1 ? `×${copies}` : "✓"}</div>` : ""}
    <div class="entity-card-img">${entityImg(type, owner)}</div>
    <div class="entity-card-name" title="${esc(owner.name)}">${esc(owner.name)}</div>
    <div class="entity-card-sub">${stars(owner.rarity)} ${roleTag(owner.role)} ${type === "character" ? elementTag(owner.element) : ""}</div>
  </div>`;
  }

  function chip(group, value, label) {
    const on = nav.filters[group] === value;
    return `<button class="chip ${on ? "active" : ""}" data-action="filter" data-group="${group}" data-value="${value ?? ""}">${esc(label)}</button>`;
  }

  function renderBrowser(panel) {
    const { data } = ctx;
    const q = nav.query.trim().toLowerCase();
    const f = nav.filters;
    const keep = (o) =>
      (!q || o.name.toLowerCase().includes(q) || (o.title || "").toLowerCase().includes(q)) &&
      (!f.role || o.role === f.role) &&
      (!f.rarity || o.rarity === f.rarity);

    const section = (title, type, list) => {
      const cards = list.filter(keep).sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
      if (!cards.length || (f.type !== "all" && f.type !== type)) return "";
      return `<div class="section-title">${title} (${cards.length})</div><div class="entity-grid">${cards.map((o) => card(type, o)).join("")}</div>`;
    };

    panel.innerHTML = `
    <div class="browser-controls">
      <input class="text-input" id="browser-search" placeholder="Search…" value="${esc(nav.query)}" style="width:200px">
      ${chip("type", "all", "All")}${chip("type", "character", "Characters")}${chip("type", "motive", "Motives")}
      <span class="muted">|</span>
      ${chip("role", null, "Any role")}${ROLES.map((r) => chip("role", r, r)).join("")}
      <span class="muted">|</span>
      ${chip("rarity", null, "Any ★")}${[5, 4, 3].map((n) => chip("rarity", n, `${n}★`)).join("")}
    </div>
    ${section("Characters", "character", [...data.characters.values()])}
    ${section("Motives", "motive", [...data.motives.values()])}`;

    const input = panel.querySelector("#browser-search");
    input.addEventListener("input", () => {
      nav.query = input.value;
      const pos = input.selectionStart;
      renderBrowser(panel);
      const again = panel.querySelector("#browser-search");
      again.focus();
      again.setSelectionRange(pos, pos);
    });
  }

  Object.assign(SP, { renderBrowser });
})((globalThis.SP = globalThis.SP || {}));
