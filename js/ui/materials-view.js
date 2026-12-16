/**
 * Turn a { item: need } map + fulfilment rows into the sectioned card layout
 * used by the Summary tab and by each entry's "Required materials" list.
 *
 * Sections and their order come from data/sections.json. Within a section,
 * items are bucketed by material group (all tiers together) or by kind.
 */
(function (SP) {
  const { bestFarm, bucketDeficit, bucketsFor, collapsible, ctx, daysToFinish, esc, fmt, matCard, STAMINA_ICON } = SP;

  const STAMINA_PER_DAY = (24 * 60) / 6; // regenerates 1 every 6 minutes
  /** Farm hint for one bucket: { where, sub or html, cls, tip }, or null when nothing is needed. `where` is the dungeon name without its level. */
  function farmLine(bucket, rows) {
    const { data } = ctx;
    const deficit = bucketDeficit(bucket, rows, data);
    const needed = bucket.slugs.some((s) => rows[s]?.need > 0);
    if (!needed) return null;
    if (deficit === 0) return { sub: "Complete!", cls: " complete" };
    const farm = bestFarm(bucket.slugs, deficit, data);
    if (!farm) return null; // not farmable in a stamina dungeon: show no estimate
    const weekly = data.items[bucket.slugs[0]]?.kind === "weekly";
    const time = weekly ? Math.ceil(farm.runs / 3) : daysToFinish(farm.totalStamina, STAMINA_PER_DAY); // weekly: 3 claims a week
    const unit = weekly ? "week" : "day";
    return {
      dungeon: farm.where,
      where: farm.where.replace(/\s+(?:[IVXL]+|\d+)$/, ""),
      html: `x${fmt(farm.runs)} | ${STAMINA_ICON} ${fmt(farm.totalStamina)} | ${fmt(time)} ${unit}${time === 1 ? "" : "s"}`,
      cls: "",
      tip: "Approximate: best-yield level, average drops",
    };
  }

  /**
   * @param {Record<string,number>} needs
   * @param {Record<string,object>} rows   from fulfil()
   * @param {{ farm?: boolean, idPrefix?: string }} opts
   */
  function renderMaterialSections(needs, rows, { farm = false, idPrefix = "sec" } = {}) {
    let html = "";
    for (const section of ctx.data.sections) {
      const cards = bucketsFor(section, needs, ctx.data)
        .map((b) => {
          const grid = b.slugs.map((s) => matCard(s, rows[s] || { need: 0 })).join("");
          const f = farm ? farmLine(b, rows) : null;
          // one item per bucket with no farm hint: the card already shows the item name, so skip the outer card
          if (section.perItem && !f?.dungeon) return grid;
          const head = esc(f?.where || b.title); // dungeon name; group title only when there is none
          // one Claim per dungeon: opens the run-rewards modal
          const claim = f?.dungeon
            ? `<button class="mat-claim" data-action="claim" data-where="${esc(f.dungeon)}" title="Log a run of ${esc(f.dungeon)}">Claim</button>`
            : "";
          return `<div class="domain-card">
          ${head ? `<div class="domain-card-name">${head}</div>` : ""}
          ${f ? `<div class="domain-card-estimate${f.cls}"${f.tip ? ` title="${esc(f.tip)}"` : ""}>${f.html || esc(f.sub)}</div>` : ""}
          <div class="mat-card-grid">${grid}</div>
          ${claim}
        </div>`;
        })
        .join("");
      if (cards) html += collapsible(`${idPrefix}-${section.id}`, section.title, `<div class="domain-list">${cards}</div>`);
    }
    return html;
  }

  Object.assign(SP, { renderMaterialSections });
})((globalThis.SP = globalThis.SP || {}));
