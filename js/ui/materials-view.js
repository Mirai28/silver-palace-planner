/**
 * Turn a { item: need } map + fulfilment rows into the sectioned card layout
 * used by the Summary tab and by each entry's "Required materials" list.
 *
 * Sections and their order come from data/sections.json. Within a section,
 * items are bucketed by material group (all tiers together) or by kind.
 * Tiered groups and exp items are shown highest tier first.
 */

import { bestFarm, bucketDeficit, bucketsFor, candidateDungeon, daysToFinish } from "../core/farm.js";
import { ctx, domainCard, domainSection, faceChip, matCard, STAMINA_ICON } from "./components.js";
import { esc, fmt } from "./dom.js";

const STAMINA_PER_DAY = (24 * 60) / 6; // regenerates 1 every 6 minutes
const NEEDS_AMOUNTS = "Enter drop amounts with Claim for an estimate";

/**
 * Farm hint for one bucket: { dungeon?, where, sub or html, cls, tip, note? }, or null when nothing is needed.
 * The estimate uses the per-run amounts the player saved through Claim; with none saved the card only offers Claim.
 * `note` marks a message that must keep the card visible even in single-item sections.
 */
function farmLine(bucket, rows) {
  const { data, state } = ctx;
  const deficit = bucketDeficit(bucket, rows, data);
  const needed = bucket.slugs.some((s) => rows[s]?.need > 0);
  if (!needed) return null;
  const farm = bestFarm(bucket, rows, data, state);
  // Done: keep the dungeon card (title, Claim) so it doesn't change shape, and swap the estimate for "Complete".
  if (deficit === 0) {
    const where = farm?.where || candidateDungeon(bucket, data);
    return where ? { dungeon: where, where, sub: "Complete", cls: " complete" } : { sub: "Complete", cls: " complete" };
  }
  if (!farm) {
    // no amounts saved for any dungeon that drops this: offer Claim on the cheapest candidate
    const name = candidateDungeon(bucket, data);
    return name ? { dungeon: name, where: name, sub: NEEDS_AMOUNTS, cls: " unset", note: true } : null;
  }
  const weekly = data.items[bucket.slugs[0]]?.kind === "weekly";
  const time = weekly ? Math.ceil(farm.runs / 3) : daysToFinish(farm.totalStamina, STAMINA_PER_DAY); // weekly: 3 claims a week
  const unit = weekly ? "week" : "day";
  return {
    dungeon: farm.where,
    where: farm.where,
    html: `x${fmt(farm.runs)} | ${STAMINA_ICON} ${fmt(farm.totalStamina)} | ${fmt(time)} ${unit}${time === 1 ? "" : "s"}`,
    cls: "",
    tip: `Approximate: ${farm.where}, average drops per run from the amounts you saved`,
  };
}

/** Avatars of the roster entries that still need something from this bucket (one per character / motive, even with several copies). */
function whoNeeds(who, bucket) {
  // Ounce and exp are needed by everyone (exp by every character / motive), so avatars there say nothing.
  const everyone = new Set(["currency", "exp-character", "exp-motive"]);
  if (bucket.slugs.length && bucket.slugs.every((s) => everyone.has(ctx.data.items[s]?.kind))) return "";
  const seen = new Set();
  return who
    .filter((w) => bucket.slugs.some((s) => w.needs[s] > 0))
    .filter((w) => {
      const key = `${w.type}:${w.owner.id}`;
      return !seen.has(key) && seen.add(key);
    })
    .map((w) => faceChip(w.type, w.owner, w.id))
    .join("");
}

/** Slugs of a bucket in display order: tier groups and exp items run high to low, everything else keeps its order. */
function displaySlugs(bucket) {
  const tiered = bucket.group || bucket.slugs.some((s) => ctx.data.items[s]?.kind.startsWith("exp-"));
  return tiered ? [...bucket.slugs].reverse() : bucket.slugs;
}

/**
 * @param {Record<string,number>} needs
 * @param {Record<string,object>} rows   from fulfil()
 * @param {{ farm?: boolean, idPrefix?: string, who?: {id:number, type:string, owner:object, needs:Record<string,number>}[] }} opts
 */
function renderMaterialSections(needs, rows, { farm = false, idPrefix = "sec", who = null } = {}) {
  let html = "";
  for (const section of ctx.data.sections) {
    const cards = bucketsFor(section, needs, ctx.data)
      .map((b) => {
        const grid = displaySlugs(b).map((s) => matCard(s, rows[s] || { need: 0 })).join("");
        const f = farm ? farmLine(b, rows) : null;
        const faces = who ? whoNeeds(who, b) : "";
        // one item per bucket with no farm hint: the card already shows the item name, so skip the outer card (unless it has avatars to show)
        if (section.perItem && !f?.dungeon && !f?.note && !(section.showWho && faces)) return grid;
        const dungeonName = f?.where || candidateDungeon(b, ctx.data);
        const head = dungeonName ? esc(dungeonName) : section.perItem ? "" : esc(b.title); // dungeon name; group title only when there is none, and never the item name again
        // one Claim per dungeon: opens the run-rewards modal
        const claim = f?.dungeon
          ? `<button class="mat-claim" data-action="claim" data-where="${esc(f.dungeon)}" title="Log a run of ${esc(f.dungeon)}">Claim</button>`
          : "";
        const estimate = f ? `<div class="domain-card-estimate${f.cls}"${f.tip ? ` title="${esc(f.tip)}"` : ""}>${f.html || esc(f.sub)}</div>` : "";
        return domainCard({ who: faces, name: head, estimate, body: grid, footer: claim });
      })
      .join("");
    if (cards) html += domainSection(`${idPrefix}-${section.id}`, section.title, cards);
  }
  return html;
}

export { renderMaterialSections };
