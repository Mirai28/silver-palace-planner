#!/usr/bin/env node
/**
 * Check that everything in /data hangs together. Run before opening a PR:
 *
 *     npm run validate
 *
 * It catches the mistakes that would otherwise only show up as a blank card
 * or a console error in the browser: a typo'd material slug, a character file
 * that is not listed in index.json, a role with no material group, etc.
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { DATA_DIR, nodeReader } from "../tests/helpers.mjs";
import { ascensionTemplate, loadData, nodeTemplate, resolveCost, skillSteps } from "../js/core/data.js";
import { GIFT_MODES, giftInfo, trustCharacters } from "../js/core/trust.js";

const errors = [];
const err = (msg) => errors.push(msg);

const read = nodeReader();

async function filesIn(dir) {
  return (await readdir(path.join(DATA_DIR, dir))).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
}

async function checkIndex(dir) {
  const index = await read(`${dir}/index`);
  const onDisk = await filesIn(dir);
  for (const id of index) if (!onDisk.includes(id)) err(`${dir}/index.json lists "${id}" but ${dir}/${id}.json does not exist`);
  for (const id of onDisk) if (!index.includes(id)) err(`${dir}/${id}.json exists but is not listed in ${dir}/index.json`);
  const dupes = index.filter((id, i) => index.indexOf(id) !== i);
  for (const d of dupes) err(`${dir}/index.json lists "${d}" twice`);
}

await checkIndex("characters");
await checkIndex("motives");

let data;
try {
  data = await loadData(read);
} catch (e) {
  console.error("Could not load data:", e.message);
  process.exit(1);
}

/* ---- index.html loads the app as a module ---- */
{
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  if (!/<script[^>]*type="module"[^>]*src="js\/main\.js"/.test(html)) err('index.html must load js/main.js with <script type="module" src="js/main.js">');
}

/* ---- materials ---- */
for (const [gid, g] of Object.entries(data.groups)) {
  for (const t of g.tiers) if (!data.items[t]) err(`group "${gid}": tier item "${t}" is not in materials.json items`);
  if (!(g.craftRatio >= 1)) err(`group "${gid}": craftRatio must be a number >= 1`);
}
for (const [slug, it] of Object.entries(data.items)) {
  if (!it.name) err(`item "${slug}" has no name`);
  if (!it.kind) err(`item "${slug}" has no kind`);
  if (it.group && !data.groups[it.group]) err(`item "${slug}" points at unknown group "${it.group}"`);
}
const sectionKinds = new Set(data.sections.flatMap((s) => s.kinds));
for (const [slug, it] of Object.entries(data.items)) {
  if (!sectionKinds.has(it.kind)) err(`item "${slug}" has kind "${it.kind}" which no section in sections.json shows`);
}
for (const [id, name] of Object.entries(data.categories)) {
  if (typeof name !== "string" || !name) err(`rules/categories.json category "${id}" has no name`);
}
for (const [name, d] of Object.entries(data.dungeons)) {
  if (!(d.stamina >= 0)) err(`dungeons.json "${name}": bad stamina`);
  if (d.category && !data.categories[d.category]) err(`dungeons.json "${name}": unknown category "${d.category}"`);
  if (!Array.isArray(d.items) || !d.items.length) err(`dungeons.json "${name}": needs a non-empty "items" list`);
  for (const slug of d.items || []) if (!data.items[slug]) err(`dungeons.json "${name}" mentions unknown item "${slug}"`);
}
if (!data.items[data.progression.currency]) err("progression.json currency is not a known item");
for (const e of [...data.progression.characterExpItems, ...data.progression.motiveExpItems]) {
  if (!data.items[e.item]) err(`progression.json exp item "${e.item}" is not in materials.json`);
}

/* ---- characters & motives: resolve every cost ---- */
const ELEMENTS = new Set(
  Object.keys(data.groups)
    .filter((g) => g.startsWith("element-"))
    .map((g) => g.slice(8)),
);
const ROLES = new Set(
  Object.keys(data.groups)
    .filter((g) => g.startsWith("role-"))
    .map((g) => g.slice(5)),
);

function tryResolve(label, lines, owner) {
  try {
    for (const r of resolveCost(lines, owner, data)) {
      if (!data.items[r.item]) err(`${label}: unknown item "${r.item}"`);
      if (!(r.count > 0)) err(`${label}: bad count for "${r.item}"`);
    }
  } catch (e) {
    err(`${label}: ${e.message}`);
  }
}

for (const c of data.characters.values()) {
  const L = `characters/${c.id}.json`;
  for (const f of ["id", "name", "role", "element", "rarity", "materials", "skills", "nodes"]) if (c[f] == null) err(`${L}: missing "${f}"`);
  if (!ROLES.has(c.role)) err(`${L}: role "${c.role}" is not one of ${[...ROLES].join(", ")}`);
  if (!ELEMENTS.has(c.element)) err(`${L}: element "${c.element}" has no concentrate group (${[...ELEMENTS].join(", ")})`);
  if (!data.rules.character.ascension[c.rarity]) err(`${L}: no cost template for rarity ${c.rarity}`);
  if (!data.groups[c.materials?.enemy]) err(`${L}: materials.enemy "${c.materials?.enemy}" is not a group`);
  for (const k of ["regional", "special"]) if (!data.items[c.materials?.[k]]) err(`${L}: materials.${k} "${c.materials?.[k]}" is not an item`);
  if (!data.rules.character.nodes[c.rarity] || data.rules.character.nodes[c.rarity].length !== c.nodes.length)
    err(`${L}: has ${c.nodes.length} nodes, template has ${data.rules.character.nodes[c.rarity]?.length}`);

  ascensionTemplate("character", c, data).forEach((step, i) => tryResolve(`${L} ascension step ${i + 1}`, step, c));
  for (const sk of c.skills) skillSteps(c, sk, data).forEach((s, i) => tryResolve(`${L} skill "${sk.id}" step ${i + 1}`, s.cost, c));
  nodeTemplate(c, data).forEach((n, i) => tryResolve(`${L} node ${i + 1}`, n, c));
}

for (const m of data.motives.values()) {
  const L = `motives/${m.id}.json`;
  for (const f of ["id", "name", "role", "rarity"]) if (m[f] == null) err(`${L}: missing "${f}"`);
  if (!ROLES.has(m.role)) err(`${L}: role "${m.role}" is not one of ${[...ROLES].join(", ")}`);
  if (!data.rules.motive[m.rarity]) err(`${L}: no cost template for rarity ${m.rarity}`);
  else ascensionTemplate("motive", m, data).forEach((step, i) => tryResolve(`${L} ascension step ${i + 1}`, step, m));
  if (!data.progression.motiveExp[m.rarity]) err(`${L}: no exp curve for rarity ${m.rarity}`);
}

/* ---- Trust / gifts ---- */
{
  const T = data.trust;
  const ids = trustCharacters(data);
  const L = "rules/trust.json";
  T.levels.forEach((s, i) => {
    if (s.from !== i + 1 || s.to !== i + 2) err(`${L}: levels must run 1 → 2, 2 → 3, … in order (entry ${i + 1})`);
    if (!(s.exp > 0)) err(`${L}: level ${s.from} → ${s.to} needs a positive exp`);
  });
  if (T.levels.length !== T.maxLevel - 1) err(`${L}: maxLevel is ${T.maxLevel} but there are ${T.levels.length} level steps`);
  for (const mode of GIFT_MODES) {
    try {
      const g = giftInfo(T, mode);
      if (!(g.exp > 0) || !(g.cost > 0)) err(`${L}: gift "${mode}" needs a positive exp and cost`);
    } catch (e) {
      err(`${L}: ${e.message}`);
    }
  }
  if (!GIFT_MODES.includes(T.defaultMode)) err(`${L}: defaultMode "${T.defaultMode}" is not one of ${GIFT_MODES.join(", ")}`);
  if (!(T.limits?.perCharacter >= 1) || !(T.limits?.total >= T.limits?.perCharacter)) err(`${L}: limits need perCharacter >= 1 and total >= perCharacter`);
  if (!(T.dates?.exp > 0) || !(T.dates?.total >= 1)) err(`${L}: dates need a positive exp and a total of at least 1`);
  if (!(T.resetHour >= 0 && T.resetHour <= 23)) err(`${L}: resetHour must be 0-23`);
  const G = data.gifts;
  const GL = "gifts.json";
  for (const [slug, it] of Object.entries(G.items)) {
    if (!it.name) err(`${GL}: item "${slug}" has no name`);
    if (!T.gifts[it.rarity]) err(`${GL}: item "${slug}" has rarity "${it.rarity}", expected one of ${Object.keys(T.gifts).join(", ")}`);
  }
  for (const id of ids) {
    const list = G.preferences[id];
    if (!list?.length) err(`${GL}: no preferred gifts for "${id}"`);
    for (const slug of list || []) if (!G.items[slug]) err(`${GL}: "${id}" prefers unknown gift "${slug}"`);
    if (list && new Set(list).size !== list.length) err(`${GL}: "${id}" lists a gift twice`);
  }
  for (const id of Object.keys(G.preferences)) if (!data.characters.has(id)) err(`${GL}: preferences for unknown character "${id}"`);
  for (const id of T.excluded || []) if (!data.characters.has(id)) err(`${L}: excluded character "${id}" does not exist`);
}

if (errors.length) {
  console.error(`\n${errors.length} problem${errors.length === 1 ? "" : "s"} found:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  console.error("");
  process.exit(1);
}
console.log(
  `OK: ${data.characters.size} characters, ${data.motives.size} motives, ${Object.keys(data.items).length} items, ${Object.keys(data.groups).length} material groups.`,
);
