/**
 * Shared helpers for the tests and tools/validate-data.mjs.
 *
 * The planner's logic lives in js/core/*.js as ES modules, so tests import it
 * directly. The only thing Node needs help with is loading the data files.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadData } from "../js/core/data.js";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = path.join(ROOT, "data");

/** Node equivalent of fetchReader in js/core/data.js: read and parse data/<key>.json. */
export function nodeReader() {
  return async (key) => JSON.parse(await readFile(path.join(DATA_DIR, `${key}.json`), "utf8"));
}

/** Load and index all game data, the same way the browser does. */
export function loadGameData() {
  return loadData(nodeReader());
}
