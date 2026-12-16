/**
 * Reusable HTML builders: icons, material cards, collapsible groups, etc.
 * Each returns an HTML string. All text from data files goes through esc().
 */
(function (SP) {
  const { esc, fmt } = SP;
  /** Shared app context, filled in by main.js once data has loaded. */
  const ctx = { data: null, state: null };

  /* ---------------- images ---------------- */

  const IMG = {
    character: (id) => `assets/img/characters/${id}.png`,
    motive: (id) => `assets/img/motives/${id}.png`,
    item: (slug) => `assets/img/items/${slug}.png`,
  };

  /** <img> that swaps itself for a lettered placeholder if the file is missing (see main.js). */
  const imgFailed = new Set(); // srcs that 404'd: skip the request and the flash on every re-render
  const imgLoaded = new Set(); // srcs already in the browser cache: decode synchronously so they don't blink
  function img(src, label) {
    const initial = esc((label || "?").trim().charAt(0).toUpperCase());
    if (imgFailed.has(src)) return `<div class="img-fb">${initial}</div>`;
    if (imgLoaded.has(src)) return `<img src="${esc(src)}" alt="" decoding="sync" data-fb="${initial}">`;
    return `<img src="${esc(src)}" alt="" loading="lazy" data-fb="${initial}">`;
  }

  function entityImg(type, owner) {
    return img(type === "character" ? IMG.character(owner.id) : IMG.motive(owner.id), owner.name);
  }

  const STAMINA_ICON = `<img class="stamina-icon" src="assets/img/stamina.png" alt="stamina">`;

  /* ---------------- tags ---------------- */

  function roleTag(role) {
    return `<span class="tag role-${esc(role)}">${esc(role)}</span>`;
  }
  function elementTag(element) {
    return element ? `<span class="tag">${esc(element)}</span>` : "";
  }
  function stars(n) {
    return `<span class="stars-${n}">${"★".repeat(n)}</span>`;
  }

  /* ---------------- collapsible group ---------------- */

  function collapsible(id, title, body) {
    const collapsed = ctx.state.collapsed.includes(id);
    return `<div class="collapsible-group ${collapsed ? "collapsed" : ""}" data-collapse-id="${esc(id)}">
    <div class="collapsible-header" data-action="toggle-collapse" data-id="${esc(id)}">
      <span>${esc(title)}</span><span class="collapsible-arrow">▼</span>
    </div>
    <div class="collapsible-body">${body}</div>
  </div>`;
  }

  /* ---------------- material card ---------------- */

  /**
   * @param {string} slug     item slug
   * @param {object} row      fulfilment row { need, have, short, craft, status }
   *                          (omit `need` / pass a row with need 0 for reference-only cards)
   */
  function matCard(slug, row) {
    const item = ctx.data.items[slug];
    if (!item) return "";
    const have = Number(ctx.state.inventory[slug]) || 0;
    const need = row?.need ?? 0;
    const status = row?.status;

    let badge = "";
    if (status === "nodim") badge = "";
    else if (need === 0) badge = `<div class="mat-card-badge mat-card-badge-status badge-ref">— 0</div>`;
    else if (status === "full") badge = `<div class="mat-card-badge mat-card-badge-status badge-ok">✓ 0</div>`;
    else badge = `<div class="mat-card-badge mat-card-badge-status badge-deficit">✕ ${fmt(row?.short ?? need)}</div>`;

    const craft =
      row?.craft > 0
        ? `<div class="mat-card-badge mat-card-badge-craft" data-action="craft" data-item="${esc(slug)}" data-n="${row.craft}"
           title="Craft ${row.craft} from the tier below (double-click)">⚒ ${fmt(row.craft)}</div>`
        : "";

    const done = (need === 0 || status === "full") && status !== "nodim";
    return `<div class="mat-card ${done ? "fulfilled" : ""}">
    <div class="mat-card-name" data-action="item-details" data-item="${esc(slug)}" title="Click for details">${esc(item.name)}</div>
    <div class="mat-card-icon-area">
      <div class="mat-card-icon-wrap rarity-${item.rarity}">
        ${img(IMG.item(slug), item.name)}${craft}${badge}
      </div>
    </div>
    <div class="mat-card-footer">
      <div class="mat-card-needed" title="needed">${need ? fmt(need) : "&nbsp;"}</div>
      ${inventoryInput(slug, have)}
    </div>
  </div>`;
  }

  function inventoryInput(slug, have) {
    return `<div class="mat-card-input-row">
    <button class="mat-qty-btn" data-action="inv-step" data-item="${esc(slug)}" data-delta="-1" title="Shift-click: -10">−</button>
    <input class="mat-card-input" type="number" min="0" data-item="${esc(slug)}" value="${have}" aria-label="Owned">
    <button class="mat-qty-btn" data-action="inv-step" data-item="${esc(slug)}" data-delta="1" title="Shift-click: +10">+</button>
  </div>`;
  }

  /* ---------------- level / range pickers ---------------- */

  function select(attrs, options, selected) {
    const opts = options
      .map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(selected) ? "selected" : ""}>${esc(o.label)}</option>`)
      .join("");
    return `<select class="level-select" ${attrs}>${opts}</select>`;
  }

  function rangeRow(kind, key, options, from, to) {
    return `<div class="level-range">
    ${select(`data-range="${esc(kind)}" data-key="${esc(key)}" data-end="from"`, options, from)}
    <span class="level-arrow">→</span>
    ${select(`data-range="${esc(kind)}" data-key="${esc(key)}" data-end="to"`, options, to)}
  </div>`;
  }

  Object.assign(SP, {
    imgFailed,
    imgLoaded,
    ctx,
    IMG,
    STAMINA_ICON,
    img,
    entityImg,
    roleTag,
    elementTag,
    stars,
    collapsible,
    matCard,
    inventoryInput,
    select,
    rangeRow,
  });
})((globalThis.SP = globalThis.SP || {}));
