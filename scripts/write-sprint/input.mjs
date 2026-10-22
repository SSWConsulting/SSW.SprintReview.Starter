// The files a caller hands the writer: the cache, the extras, the Settings patch, the board file and the call file. docs/write-sprint.md is their contract.

import { existsSync } from "node:fs";
import { fail, isObject, list, readJson } from "./common.mjs";

// NOTE: [16 Oct 2026] EK - The input formats this writer reads. A change to what a field means, or a field becoming
// required, is a new format. prepare-sprint-review adds its own format (INPUT_FORMAT in its scripts/tina-site.mjs) to the
// files it hands over, so dropping a format here stops that skill until it is updated.
export const INPUT_FORMATS = [1];

// `name` is how a message calls the input: its path, or "Standard input".
function checkInput(data, name) {
  if (!isObject(data)) fail(`${name} must hold one JSON object.`);
  const newest = Math.max(...INPUT_FORMATS);
  if (data.format === undefined) fail(`${name} has no "format" field. Add "format": ${newest}. docs/write-sprint.md lists the fields this writer reads.`);
  if (!Number.isInteger(data.format) || data.format < 1) fail(`${name} has "format": ${JSON.stringify(data.format)}, which is not a whole number of 1 or more.`);
  if (data.format > newest) {
    fail(`${name} is input format ${data.format}, and this writer reads format ${newest}. Merge the starter's latest changes into the site (git merge starter/main, then npm ci) for a writer that reads format ${data.format}, then run again.`);
  }
  if (!INPUT_FORMATS.includes(data.format)) fail(`${name} is input format ${data.format}, which this writer no longer reads. It reads ${INPUT_FORMATS.join(", ")}.`);
  return data;
}

// The array fields of docs/write-sprint.md. One that holds anything else would crash the run after the migrations have
// changed the site, so the cache and extras readers refuse it first. null reads as left out.
const CACHE_ARRAYS = ["items", "next_sprint_items", "ready_backlog_items", "team"];
const ITEM_ARRAYS = ["assignees", "labels_or_tags"];
const EXTRAS_ARRAYS = ["references", "custom_sections", "figures"];
const REVIEW_ARRAYS = ["goals", "committed", "velocity", "aiTools", "publicHolidays"];
const FORECAST_ARRAYS = ["goals", "publicHolidays", "team", "addFromReady"];
const KINDS = { object: "an object", string: "a string", number: "a number", boolean: "true or false" };

// `where` is the path to `owner` from the top of the file, such as "review." or "items[2]."
function checkArrays(owner, names, where, name) {
  if (!isObject(owner)) return;
  for (const field of names) {
    const value = owner[field];
    if (value != null && !Array.isArray(value)) fail(`${name} has "${where}${field}" as ${KINDS[typeof value]}, and it must be an array. docs/write-sprint.md lists the fields this writer reads.`);
  }
}

// The call file's own arrays, per document, and the objects that hold more. A wrong type stops the run before the
// migrations change the site, as it does for the other inputs.
const CALL_ARRAYS = ["attendees", "goals", "items", "notes", "callNotes"];
const RETRO_ARRAYS = ["wentWell", "didntGoWell", "improvements"];

function checkObjects(owner, names, where, name) {
  if (!isObject(owner)) return;
  for (const field of names) {
    const value = owner[field];
    if (value != null && !isObject(value)) {
      fail(`${name} has "${where}${field}" as ${Array.isArray(value) ? "an array" : KINDS[typeof value]}, and it must be an object. docs/write-sprint.md lists the fields this writer reads.`);
    }
  }
}

function checkCall(call, name) {
  checkObjects(call, ["review", "forecast", "statusMap"], "", name);
  for (const part of ["review", "forecast"]) checkArrays(call[part], CALL_ARRAYS, `${part}.`, name);
  checkObjects(call.review, ["retro", "snapshot"], "review.", name);
  checkArrays(call.review?.retro, RETRO_ARRAYS, "review.retro.", name);
  return call;
}

function checkCache(cache, name) {
  checkArrays(cache, CACHE_ARRAYS, "", name);
  for (const field of ["items", "next_sprint_items", "ready_backlog_items"]) {
    list(cache[field]).forEach((item, index) => checkArrays(item, ITEM_ARRAYS, `${field}[${index}].`, name));
  }
  return cache;
}

function checkExtras(extras, name) {
  checkArrays(extras, EXTRAS_ARRAYS, "", name);
  checkArrays(extras.review, REVIEW_ARRAYS, "review.", name);
  checkArrays(extras.forecast, FORECAST_ARRAYS, "forecast.", name);
  list(extras.custom_sections).forEach((section, index) => checkArrays(section, ["columns"], `custom_sections[${index}].`, name));
  return extras;
}

function readInput(path, what) {
  if (!existsSync(path)) fail(`${what} ${path} not found.`);
  let data;
  try {
    data = readJson(path);
  } catch (error) {
    fail(`${path} is not valid JSON: ${error.message}`);
  }
  return checkInput(data, path);
}

async function readStdin() {
  let text = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) text += chunk;
  return text;
}

// A file, or standard input when `source` is "-". The Settings patch and the board file come this way.
async function readGiven(source, what) {
  if (source !== "-") return readInput(source, what);
  let data;
  try {
    data = JSON.parse(await readStdin());
  } catch (error) {
    fail(`Standard input is not valid JSON: ${error.message}`);
  }
  return checkInput(data, "Standard input");
}

export const readCache = (path) => checkCache(readInput(path, "The cache"), path);
export const readExtras = (path) => checkExtras(readInput(path, "The extras file"), path);
export const readPatch = (source) => readGiven(source, "The Settings patch");
export const readBoard = (source) => readGiven(source, "The board file");
export const readCall = async (source) => checkCall(await readGiven(source, "The call file"), source === "-" ? "Standard input" : source);
