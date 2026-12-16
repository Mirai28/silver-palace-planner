#!/usr/bin/env node
/**
 * Check that everything in /data hangs together. Run before opening a PR:
 *
 *     npm run validate
 *
 * It catches the mistakes that would otherwise only show up as a blank card
 * or a console error in the browser: a typo'd material slug, a character file
 * that is not listed in _index.js, a role with no material group, etc.
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { CORE_SCRIPTS, DATA_DIR, loadEngine, nodeReader } from "../tests/helpers.mjs";

const SP = loadEngine();
const { ascensionTemplate, loadData, nodeTemplate, resolveCost, skillSteps } = SP;

const errors = [];
const err = (msg) => errors.push(msg);

const read = nodeReader(SP);

async function filesIn(dir) {
  return (await readdir(path.join(DATA_DIR, dir))).filter((f) => f.endsWith(".js") && !f.startsWith("_")).map((f) => f.slice(0, -3));
}

async function checkIndex(dir) {
  const index = await read(`${dir}/_index`);
  const onDisk = await filesIn(dir);
  for (const id of index) if (!onDisk.includes(id)) err(`${dir}/_index.js lists "${id}" but ${dir}/${id}.js does not exist`);
  for (const id of onDisk) if (!index.includes(id)) err(`${dir}/${id}.js exists but is not listed in ${dir}/_index.js`);
  const dupes = index.filter((id, i) => index.indexOf(id) !== i);
  for (const d of dupes) err(`${dir}/_index.js lists "${d}" twice`);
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

/* ---- every script is loaded by index.html, in an order that works ---- */
{
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const tags = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const jsFiles = (
    await Promise.all(
      ["js/core", "js/ui", "js"].map(async (d) =>
        (await readdir(new URL(`../${d}`, import.meta.url), { withFileTypes: true }))
          .filter((e) => e.isFile() && e.name.endsWith(".js"))
          .map((e) => `${d}/${e.name}`),
      ),
    )
  ).flat();
  for (const f of jsFiles) if (!tags.includes(f)) err(`index.html has no <script src="${f}"> tag`);
  for (const t of tags) if (!jsFiles.includes(t)) err(`index.html loads ${t} which does not exist`);
  const core = tags.filter((t) => t.startsWith("js/core/")).map((t) => t.slice(8, -3));
  for (const n of CORE_SCRIPTS) if (core.indexOf(n) < 0) err(`CORE_SCRIPTS lists "${n}" but index.html does not load it`);
  const order = [...tags];
  if (order.at(-1) !== "js/main.js") err("js/main.js must be the last script in index.html");
}

/* ---- materials ---- */
for (const [gid, g] of Object.entries(data.groups)) {
  for (const t of g.tiers) if (!data.items[t]) err(`group "${gid}": tier item "${t}" is not in materials.js items`);
  if (!(g.craftRatio >= 1)) err(`group "${gid}": craftRatio must be a number >= 1`);
}
for (const [slug, it] of Object.entries(data.items)) {
  if (!it.name) err(`item "${slug}" has no name`);
  if (!it.kind) err(`item "${slug}" has no kind`);
  if (it.group && !data.groups[it.group]) err(`item "${slug}" points at unknown group "${it.group}"`);
}
const sectionKinds = new Set(data.sections.flatMap((s) => s.kinds));
for (const [slug, it] of Object.entries(data.items)) {
  if (!sectionKinds.has(it.kind)) err(`item "${slug}" has kind "${it.kind}" which no section in sections.js shows`);
}
for (const slug of Object.keys(data.sources)) if (!data.items[slug]) err(`sources.js mentions unknown item "${slug}"`);
if (!data.items[data.progression.currency]) err("progression.js currency is not a known item");
for (const e of [...data.progression.characterExpItems, ...data.progression.motiveExpItems]) {
  if (!data.items[e.item]) err(`progression.js exp item "${e.item}" is not in materials.js`);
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
  const L = `characters/${c.id}.js`;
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
  const L = `motives/${m.id}.js`;
  for (const f of ["id", "name", "role", "rarity"]) if (m[f] == null) err(`${L}: missing "${f}"`);
  if (!ROLES.has(m.role)) err(`${L}: role "${m.role}" is not one of ${[...ROLES].join(", ")}`);
  if (!data.rules.motive[m.rarity]) err(`${L}: no cost template for rarity ${m.rarity}`);
  else ascensionTemplate("motive", m, data).forEach((step, i) => tryResolve(`${L} ascension step ${i + 1}`, step, m));
  if (!data.progression.motiveExp[m.rarity]) err(`${L}: no exp curve for rarity ${m.rarity}`);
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
