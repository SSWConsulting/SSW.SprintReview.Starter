// Call: lists what a Review, Retro or Planning call can write into review N and forecast N+1, and writes what the call decided.
// The write command never writes a FROM CALL note, a retro or a recording link. This one writes the notes and the retro after the meeting.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { applyCall, unknownFields } from "./call-apply.mjs";
import { viewLines, viewOf } from "./call-view.mjs";
import { collectNotes, fail, isObject, note, readIfExists, wholeNumberFrom, writeJson } from "./common.mjs";
import { docFile, docPaths, requireSite } from "./files.mjs";
import { readCall } from "./input.mjs";
import { migrateSite } from "./migrate-site.mjs";
import { STATUSES, placeStatus } from "./rows.mjs";

const noteLines = (notes) => notes.map((message) => `NOTE: ${message}`);

// A Sprint file, or null when the site has none. One that is not a JSON object stops the run.
function readDoc(path, file) {
  let doc;
  try {
    doc = readIfExists(path);
  } catch (error) {
    fail(`${file} is not valid JSON: ${error.message}`);
  }
  if (doc !== null && !isObject(doc)) fail(`${file} must hold one JSON object.`);
  return doc;
}

// The two documents a call covers: review N, and the forecast for the Sprint after it.
const documentsFor = (sprint) => [
  { kind: "review", number: sprint },
  { kind: "forecast", number: sprint + 1 },
];

// Lists what review `sprint` and forecast `sprint + 1` hold that a call can write to, as the migrations would leave them.
// Nothing is written. Returns `sprint`, `review`, `forecast` (each a view of the document) and `lines`.
export async function listCall(root, { sprint }) {
  requireSite(root);
  const number = sprint ?? fail("--sprint is required.");
  const { value, notes } = await collectNotes(async () => {
    const { site, cleanup, lines } = await migrateSite(root, true);
    try {
      const views = Object.fromEntries(documentsFor(number).map(({ kind, number: n }) => [kind, viewOf(readDoc(join(site, docFile(kind, n)), docFile(kind, n)), kind, docFile(kind, n))]));
      return { ...views, migrated: lines };
    } finally {
      cleanup();
    }
  });
  const { review, forecast, migrated } = value;
  return { sprint: number, review, forecast, lines: [...viewLines(review, "review", number), ...viewLines(forecast, "forecast", number + 1), ...migrated, ...noteLines(notes)] };
}

const documentLine = ({ action, number, changes }, kind, dry) => {
  if (action === "skip") return `Left ${kind} ${number} alone: the call file has no "${kind}".`;
  if (action === "keep") return `Kept ${kind} ${number} as it is: the call file changes nothing in it.`;
  return `${dry ? "Would update" : "Updated"} ${kind} ${number}: ${changes.join(", ")}.`;
};

// Writes each document the call changed. A save that fails after an earlier one succeeded says what was saved and what was not,
// because the first document is already on disk and the same file run again finishes the rest.
function saveAll(site, worked) {
  const updates = worked.filter(({ action }) => action === "update");
  const name = (update) => `${update.kind} ${update.number}`;
  updates.forEach((update, index) => {
    const { path, doc } = update;
    try {
      writeJson(join(site, path), doc);
    } catch (error) {
      const saved = updates.slice(0, index).map(name);
      const unsaved = updates.slice(index).map(name);
      fail(`${name(update)} could not be saved (${path}): ${error.message}. ${saved.length ? `Saved: ${saved.join(", ")}. ` : ""}Not saved: ${unsaved.join(", ")}. Fix the cause and run the same call file again.`);
    }
  });
}

// Adds each line to `done` as its step finishes, so a run that fails part way still has the lines it reached.
async function run(root, { sprint: requested, file, dry }, done) {
  requireSite(root);
  const call = await readCall(file);
  const held = call.sprint == null ? undefined : wholeNumberFrom(call.sprint, `"sprint" in the call file`);
  const sprint = requested ?? held ?? fail(`--sprint is required, or "sprint" in the call file.`);
  if (held !== undefined && held !== sprint) {
    fail(`The call file holds Sprint ${held}, not Sprint ${sprint}. Pass a call file for Sprint ${sprint}, or leave out --sprint to use Sprint ${held}.`);
  }
  unknownFields(call, ["format", "sprint", "statusMap", "review", "forecast"], "");
  // Both documents must be on the site before either is changed, so a half-applied call never needs undoing.
  const missing = documentsFor(sprint).filter(({ kind, number }) => call[kind] != null && !existsSync(join(root, docFile(kind, number))));
  if (missing.length) {
    const named = missing.map(({ kind, number }) => `The call file has "${kind}", but ${kind} ${number} is not on the site (${docFile(kind, number)}).`).join(" ");
    fail(`${named} Write the Sprint first with write-sprint --cache, then run call again. Nothing was changed.`);
  }
  const statusMap = call.statusMap ?? {};
  for (const [raw, id] of Object.entries(statusMap)) {
    if (!STATUSES.includes(id)) note(`The call file's statusMap sends "${raw}" to ${JSON.stringify(id)}, which is not a site status, so it was ignored. The site statuses are: ${STATUSES.join(", ")}.`);
  }
  const place = placeStatus(statusMap);

  if (dry) done.push("Dry run: nothing is written.");
  const { site, cleanup, report: migrations, lines: migrated } = await migrateSite(root, dry);
  done.push(...migrated);
  try {
    // Both documents are worked out in memory first, then written.
    const worked = documentsFor(sprint).map(({ kind, number }) => {
      if (call[kind] == null) return { kind, number, action: "skip", changes: [] };
      const path = docFile(kind, number);
      const doc = readDoc(join(site, path), path) ?? fail(`${path} is not on the site.`);
      const applied = applyCall(doc, call[kind], { kind, number, place });
      const changes = applied.changes.length || !applied.changed ? applied.changes : ["other changes"];
      return { kind, number, action: applied.changed ? "update" : "keep", changes, path, doc: applied.doc };
    });
    if (!dry) saveAll(site, worked);
    const [review, forecast] = worked.map(({ action, number, changes }) => ({ action, number, changes }));
    const lines = [...(dry ? ["Dry run: nothing is written."] : []), documentLine(review, "review", dry), documentLine(forecast, "forecast", dry), ...migrated];
    return { report: { dry, sprint, migrations, review, forecast }, lines };
  } finally {
    cleanup();
  }
}

// Writes what a call decided into review `sprint` and forecast `sprint + 1`. `file` is the call file's path, or "-" for standard
// input, and `sprint` defaults to the file's own. Returns `dry`, `sprint`, `migrations` (the migration report), `review` and
// `forecast` (`action`, `number` and `changes`), `notes` and `lines`, which is what the CLI prints. A failed run rejects with an
// error whose `lines` are those of the steps done before it.
export async function writeCall(root, { sprint, file, dry = false }) {
  const done = [];
  try {
    const { value, notes } = await collectNotes(() => run(root, { sprint, file, dry }, done));
    return { ...value.report, notes, lines: [...value.lines, ...noteLines(notes)] };
  } catch (error) {
    if (error && typeof error === "object") error.lines = done;
    throw error;
  }
}
