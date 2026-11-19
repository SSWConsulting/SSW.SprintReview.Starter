// Settings: lists the fields of content/settings/settings.json and sets them, so a caller holds no field names.

import { join } from "node:path";
import { fail, isObject, readJson, writeJson } from "./common.mjs";
import { requireSite } from "./files.mjs";
import { INPUT_FORMATS, readPatch } from "./input.mjs";

export const SETTINGS_FILE = "content/settings/settings.json";

// NOTE: [16 Oct 2026] EK - These are the fields of tina/collections/settings.ts, in its order. A caller learns them from
// the settings command and holds none of its own, so a new field updates this list and docs/write-sprint.md in the same PR
// as the schema. settings.test.mjs checks the list against tina/tina-lock.json.
export const SETTINGS_FIELDS = [
  { name: "teamName", type: "text", required: true, meaning: "The team's name. It heads the home page, each Sprint's title and email subject, the Project row of Sprint Details and the footer." },
  { name: "logo", type: "image", required: false, meaning: "The logo at the right of the dark masthead, so use the white SSW logo. It is a path on the site, such as /uploads/brand/logo.png. An SVG needs a pixel width and height. The logo command copies a file in and sets this." },
  { name: "logoWidth", type: "number", required: false, meaning: "The logo's width in pixels. 80 when not set." },
  { name: "accentColour", type: "text", required: false, meaning: "The team's accent colour as a hex such as #0065ad: the card border, the heading rules, links and the page buttons. SSW red (#cc4141) when not set." },
  { name: "bandColour", type: "text", required: false, meaning: "The colour of the masthead band as a hex such as #183b66. It sits behind a white logo, so keep it dark. Dark grey (#333333) when not set." },
  { name: "boardHeading", type: "text", required: false, meaning: "The heading of the board link in Sprint Details. Project Portal when not set." },
  { name: "boardLabel", type: "text", required: false, meaning: "The words of the board link, such as SSWConsulting / ExampleApp Product Backlog. The link's address shows when not set." },
  { name: "boardUrl", type: "text", required: false, meaning: "The board's web address. Sprint Details and References link to it." },
  { name: "recordingHeading", type: "text", required: false, meaning: "The heading of the recording link in Sprint Details. Summary Recording when not set." },
  { name: "githubOwner", type: "text", required: false, meaning: "The GitHub owner. A reference such as web#42 in a goal or list links to github.com/<owner>/web/issues/42." },
  { name: "signature", type: "text", required: false, meaning: "The email signature, added below the copied email only. Plain text with one line per line, or HTML pasted from a mail client." },
];

const TYPE_WORDS = { text: "text", number: "number", image: "image path" };
const TAKES = { text: "text", number: "a number", image: "an image path" };
const FITS = { text: (value) => typeof value === "string", number: (value) => typeof value === "number" && Number.isFinite(value), image: (value) => typeof value === "string" };

const fieldList = () => SETTINGS_FIELDS.map((field) => `${field.name} (${TYPE_WORDS[field.type]})`).join(", ");
const shown = (value) => (value == null ? "not set" : JSON.stringify(value));

export function readSettings(root) {
  let data;
  try {
    data = readJson(join(root, SETTINGS_FILE));
  } catch (error) {
    fail(`${SETTINGS_FILE} is not valid JSON: ${error.message}`);
  }
  if (!isObject(data)) fail(`${SETTINGS_FILE} must hold one JSON object.`);
  return data;
}

// Every field with what it holds now. A field the file does not have reads as null.
export function listSettings(root) {
  requireSite(root);
  const current = readSettings(root);
  const fields = SETTINGS_FIELDS.map((field) => ({ ...field, value: current[field.name] ?? null }));
  const lines = [
    `Settings in ${SETTINGS_FILE}. Set them with settings --set <file>, a JSON object with "format": ${Math.max(...INPUT_FORMATS)}.`,
    ...fields.map((field) => `${field.name} (${TYPE_WORDS[field.type]}${field.required ? ", required" : ""}): ${field.meaning} Now: ${shown(field.value)}.`),
  ];
  return { fields, lines };
}

// Checks the whole patch before anything is written. null removes a field.
function checkChanges(changes) {
  for (const [name, value] of Object.entries(changes)) {
    const field = SETTINGS_FIELDS.find((each) => each.name === name);
    if (!field) fail(`"${name}" is not a Settings field. The fields are: ${fieldList()}.`);
    if (value === null) {
      if (field.required) fail(`"${name}" is required, so it cannot be removed. The fields are: ${fieldList()}.`);
    } else if (!FITS[field.type](value)) {
      fail(`"${name}" takes ${TAKES[field.type]}, not ${JSON.stringify(value)}. The fields are: ${fieldList()}.`);
    } else if (field.required && typeof value === "string" && !value.trim()) {
      fail(`"${name}" is required, so it cannot be blank. The fields are: ${fieldList()}.`);
    }
  }
}

// Merges a patch into the Settings file. `format` is the input's, not a field, so it is skipped. The logo command uses this too.
export function patchSettings(root, patch, { dry = false } = {}) {
  requireSite(root);
  const changes = Object.fromEntries(Object.entries(patch).filter(([name]) => name !== "format"));
  checkChanges(changes);
  const next = readSettings(root);
  const set = {};
  const removed = [];
  const lines = dry ? ["Dry run: nothing is written."] : [];
  for (const [name, value] of Object.entries(changes)) {
    if (value !== null) {
      next[name] = value;
      set[name] = value;
      lines.push(`${dry ? "Would set" : "Set"} ${name} to ${JSON.stringify(value)}.`);
    } else if (Object.hasOwn(next, name)) {
      delete next[name];
      removed.push(name);
      lines.push(`${dry ? "Would remove" : "Removed"} ${name}.`);
    } else {
      lines.push(`${name} is not set, so there is nothing to remove.`);
    }
  }
  if (!Object.keys(changes).length) lines.push("The patch holds no fields, so nothing is set.");
  if (!dry && (Object.keys(set).length || removed.length)) writeJson(join(root, SETTINGS_FILE), next);
  return { dry, file: SETTINGS_FILE, set, removed, lines };
}

// `set` is the path of a JSON file, or "-" for standard input.
export async function setSettings(root, { set, dry = false }) {
  requireSite(root);
  return patchSettings(root, await readPatch(set), { dry });
}
