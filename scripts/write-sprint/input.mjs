// The two files a caller hands the writer, the cache and the extras. docs/write-sprint.md is their contract.

import { existsSync } from "node:fs";
import { fail, isObject, readJson } from "./common.mjs";

// NOTE: [16 Oct 2026] EK - The input formats this writer reads. A change to what a field means, or a field becoming
// required, is a new format. prepare-sprint-review adds its own format (INPUT_FORMAT in its scripts/tina-site.mjs) to the
// files it hands over, so dropping a format here stops that skill until it is updated.
export const INPUT_FORMATS = [1];

function readInput(path, what) {
  if (!existsSync(path)) fail(`${what} ${path} not found.`);
  let data;
  try {
    data = readJson(path);
  } catch (error) {
    fail(`${path} is not valid JSON: ${error.message}`);
  }
  if (!isObject(data)) fail(`${path} must hold one JSON object.`);
  const newest = Math.max(...INPUT_FORMATS);
  if (data.format === undefined) fail(`${path} has no "format" field. Add "format": ${newest}. docs/write-sprint.md lists the fields this writer reads.`);
  if (!Number.isInteger(data.format) || data.format < 1) fail(`${path} has "format": ${JSON.stringify(data.format)}, which is not a whole number of 1 or more.`);
  if (data.format > newest) {
    fail(`${path} is input format ${data.format}, and this writer reads format ${newest}. Merge the starter's latest changes into the site (git merge starter/main, then npm ci) for a writer that reads format ${data.format}, then run again.`);
  }
  if (!INPUT_FORMATS.includes(data.format)) fail(`${path} is input format ${data.format}, which this writer no longer reads. It reads ${INPUT_FORMATS.join(", ")}.`);
  return data;
}

export const readCache = (path) => readInput(path, "The cache");
export const readExtras = (path) => readInput(path, "The extras file");
