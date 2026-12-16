/**
 * Load the planner's browser scripts into Node.
 *
 * The browser loads js/core/*.js with <script> tags and they all hang off the
 * global `SP`. Here we do the same with eval, so tests and the validator run
 * exactly the code the page runs - no separate module build.
 */
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = path.join(ROOT, "data");

/** Core scripts in dependency order (must match index.html; validate-data.mjs checks). */
export const CORE_SCRIPTS = ["tiers", "levels", "data", "needs", "farm", "fulfillment"];

export function loadEngine() {
  globalThis.SP = {};
  for (const name of CORE_SCRIPTS) {
    const file = path.join(ROOT, "js/core", `${name}.js`);
    (0, eval)(readFileSync(file, "utf8") + `\n//# sourceURL=${file}`);
  }
  return globalThis.SP;
}

/** Node equivalent of SP.scriptReader: run data/<key>.js, return what it registered. */
export function nodeReader(SP) {
  return async (key) => {
    if (!(key in SP.dataStore)) (0, eval)(await readFile(path.join(DATA_DIR, `${key}.js`), "utf8"));
    if (!(key in SP.dataStore)) throw new Error(`data/${key}.js did not call SP.defineData("${key}", ...)`);
    return SP.dataStore[key];
  };
}

export async function loadEngineAndData() {
  const SP = loadEngine();
  const data = await SP.loadData(nodeReader(SP));
  return { SP, data };
}
