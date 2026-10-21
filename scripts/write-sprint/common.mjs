// Helpers every part of the writer shares: failing, notes, JSON files, dates and the small value checks.

import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export class WriterError extends Error {}

export function fail(message) {
  throw new WriterError(message);
}

// Notes print once at the end of a run, in the order they were raised. Each run keeps its own, so two runs in one
// process never share any.
const runNotes = new AsyncLocalStorage();
export function note(message) {
  const notes = runNotes.getStore();
  if (!notes) throw new Error("note() was called outside collectNotes(), so the note would be lost.");
  notes.add(message);
}
// Runs `run` and returns its value with every note it raised, however deep.
export async function collectNotes(run) {
  const notes = new Set();
  const value = await runNotes.run(notes, run);
  return { value, notes: [...notes] };
}

// A whole number of 1 or more, from a flag or a field that may arrive as a numeric string.
export function wholeNumberFrom(value, what) {
  const number = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < 1) fail(`${what} must be a whole number of 1 or more, not "${value}".`);
  return number;
}

export const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
export const readIfExists = (path) => (existsSync(path) ? readJson(path) : null);

export function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

const pad = (n) => String(n).padStart(2, "0");

// The machine's own calendar day, so a team in Sydney is not a day behind at 9am.
export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(day, days) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const isWeekend = (day) => [0, 6].includes(weekdayOf(day));

export function nextWeekday(day) {
  let next = addDays(day, 1);
  while (isWeekend(next)) next = addDays(next, 1);
  return next;
}

export function weekdaysIn(first, last) {
  let count = 0;
  for (let day = first; day <= last; day = addDays(day, 1)) if (!isWeekend(day)) count++;
  return count;
}

// The starter stores dates as UTC midnight and reads UTC parts back (lib/dates.ts).
export const isoDay = (day) => `${day}T00:00:00.000Z`;
export const dayOf = (iso) => (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export const list = (value) => (Array.isArray(value) ? value : []);
export const toNumber = (value) => (value === "" || value == null || Number.isNaN(Number(value)) ? undefined : Number(value));
export const clean = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== null && value !== ""));
export const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
export const oneDecimal = (value) => Math.round(value * 10) / 10;
const isRoot = (value) => isObject(value) && value.type === "root";
const hasWords = (node) => (typeof node?.text === "string" ? node.text.trim() !== "" : list(node?.children).some(hasWords));
// Blank also covers markdown of only whitespace and a rich-text root with no words, which is how Tina reads an emptied field.
export const blank = (value) => value == null || (typeof value === "string" ? value.trim() === "" : Array.isArray(value) ? !value.length : isRoot(value) && !hasWords(value));

// NOTE: [16 Oct 2026] EK - Copies of SAFE_URL and SAFE_IMAGE_URL in lib/rich-text.ts, which the page applies again when it
// draws. Change both together, or the writer places links and images the page then drops. See lib/rich-text.ts.
const SAFE_LINK = /^(https?:|mailto:|tel:|\/|#)/i;
const SAFE_IMAGE = /^(https?:\/\/|\/(?!\/))/i;
// Browsers ignore control characters and spaces inside a scheme, so a check reads without them.
export const compactUrl = (url) => String(url).replace(/[\u0000-\u001f\u007f\s]+/g, "");
export const safeLink = (url) => SAFE_LINK.test(compactUrl(url));
export const safeImage = (url) => SAFE_IMAGE.test(compactUrl(url));

export const emptyValue = (value) => value == null || (typeof value === "string" ? !value.trim() : typeof value === "object" && !Object.keys(value).length);

export const keep = (source, keys) =>
  Object.fromEntries(keys.filter((key) => source?.[key] !== undefined && source[key] !== null).map((key) => [key, source[key]]));
