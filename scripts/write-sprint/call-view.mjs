// What a Sprint file holds that a call can write to, named the way the call command names it. The list prints it, and the write
// finds its targets through the same functions, so a name the list shows is a name the write understands.

import { isObject, list } from "./common.mjs";
import { attendeeNames, markdownUnits, squash } from "./markdown.mjs";
import { firstBacklog } from "./rows.mjs";
import { CARD_IDS, FORECAST_IDS, REVIEW_IDS, H, cardKey } from "./sections.mjs";
import { SITE_STATUSES } from "./statuses.mjs";

// NOTE: [22 Oct 2026] EK - The outcomes of GOAL_STATUSES in tina/collections/shared.ts. call.test.mjs checks them against
// tina/tina-lock.json, so a new or relabelled outcome updates this list, the call command's docs and that test together.
export const GOAL_LABELS = { suggested: "Suggested", done: "Done", partial: "Partial", missed: "Missed" };

// The three columns of the Sprint Retrospective, in the order the form shows them.
export const RETRO_COLUMNS = { wentWell: "What went well", didntGoWell: "What didn't go so well", improvements: "Improvements for next Sprint" };

export const asText = (value) => (typeof value === "string" ? value : "");
const sections = (doc) => list(doc?.sections).filter(isObject);

// The page numbers a goal by its place among the goals that say something, so a call names a goal the same way.
export const numberedGoals = (doc) =>
  list(doc?.goals)
    .filter((goal) => isObject(goal) && (asText(goal.title).trim() || asText(goal.text).trim()))
    .map((goal, index) => ({ goal, number: index + 1 }));

export const goalStatus = (goal) => goal.status || "suggested";

export const backlogRows = (doc) => list(firstBacklog(doc)?.items).filter(isObject);

// NOTE: [22 Oct 2026] EK - Copy of itemId() in lib/refs.tsx, which draws the backlog's ID column. Change both together, or a
// row is listed under one id on the page and the call command looks for another. See lib/refs.tsx.
const TRACKER_KEY = /\b[A-Z][A-Z0-9]+-\d+\b/;
export function listedId(row) {
  if (String(row.id ?? "").trim()) return String(row.id).trim();
  const url = String(row.url ?? "").trim();
  if (!url) return null;
  const github = url.match(/github\.com\/[^/]+\/([^/]+)\/(?:issues|pull)\/(\d+)/);
  if (github) return `${github[1].replace(/^SSW\./, "")}#${github[2]}`;
  const segments = url
    .split(/[?#]/)[0]
    .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "")
    .split("/")
    .filter(Boolean);
  const numeric = [...segments].reverse().find((segment, index, reversed) => /^\d+$/.test(segment) && !/^(projects|views)$/i.test(reversed[index + 1] ?? ""));
  if (numeric) return `#${numeric}`;
  return segments.join("/").match(TRACKER_KEY)?.[0] ?? "Link";
}

const numbersOf = (row) => [row.id, listedId(row), row.url].map((value) => /(?:^|[#/])(\d+)(?:[?#].*)?$/.exec(String(value ?? ""))?.[1]).filter(Boolean);

// The rows a call's `item` names: one with that link or id, as stored or as the page lists it. A bare number such as 42 or #42
// names the rows whose id or link ends in it, so the caller decides whether that is exactly one.
export function rowsNamed(rows, given) {
  const ref = String(given ?? "").trim();
  if (!ref) return [];
  const exact = rows.filter((row) => [row.url, row.id, listedId(row)].some((own) => own != null && squash(own) === squash(ref)));
  if (exact.length || !/^#?\d+$/.test(ref)) return exact;
  return rows.filter((row) => numbersOf(row).includes(ref.replace(/^#/, "")));
}

// The parts of a document a FROM CALL note can go under, in page order: Sprint Details, each section but a Call notes block,
// then the Retrospective of a review. `id` is the profile id when the heading is one the profile names. A custom section
// has none, because the file stores none, so it is named by its heading.
export function sectionEntries(doc, kind) {
  const ids = kind === "review" ? REVIEW_IDS : FORECAST_IDS;
  const idOf = (heading) => Object.entries(ids).find(([, name]) => squash(name) === squash(heading))?.[0] ?? null;
  const entries = [{ id: kind === "review" ? "sprint_details" : "forecast_sprint_details", heading: "Sprint Details", where: "details", fromCall: isObject(doc.details) ? asText(doc.details.fromCall) : "" }];
  for (const section of sections(doc).filter((each) => each._template !== "callNotes")) {
    entries.push({ id: idOf(section.heading), heading: asText(section.heading), where: "section", section, fromCall: asText(section.fromCall) });
  }
  if (kind === "review") entries.push({ id: "sprint_retrospective", heading: "Sprint Retrospective", where: "retro", fromCall: isObject(doc.retro) ? asText(doc.retro.fromCall) : "" });
  return entries;
}

export const callNotesBlocks = (doc) => sections(doc).filter((section) => section._template === "callNotes");

// The Overall Project Snapshot, else the first Cards section.
export const snapshotSection = (doc) => {
  const cards = sections(doc).filter((section) => section._template === "cards");
  return cards.find((section) => squash(section.heading) === squash(H.snapshot)) ?? cards[0];
};

// The snapshot's values by card id, for the cards that are one of the starter's.
function snapshotOf(doc) {
  const values = {};
  for (const card of list(snapshotSection(doc)?.items).filter(isObject)) {
    const id = Object.entries(CARD_IDS).find(([, key]) => key === cardKey(card.label))?.[0];
    if (id) values[id] = asText(card.value);
  }
  return values;
}

// A document as the list reports it. `file` is its path from the site root, and a document that is not there has no more.
export function viewOf(doc, kind, file) {
  if (!doc) return { file, exists: false };
  const view = {
    file,
    exists: true,
    attendees: attendeeNames(asText(doc.details?.attendees)),
    goals: numberedGoals(doc).map(({ goal, number }) => ({ number, title: asText(goal.title), text: asText(goal.text), status: goalStatus(goal), fromCall: asText(goal.fromCall) })),
    items: backlogRows(doc).map((row) => ({ id: row.id ?? null, title: asText(row.title), url: row.url ?? null, status: row.status ?? null })),
    sections: sectionEntries(doc, kind).map(({ id, heading, fromCall }) => ({ id, heading, fromCall })),
    callNotes: callNotesBlocks(doc).map((block) => ({ heading: asText(block.heading), label: asText(block.label), top: block.top === true, body: asText(block.body) })),
  };
  if (kind === "review") {
    view.retro = Object.fromEntries(Object.keys(RETRO_COLUMNS).map((column) => [column, asText(doc.retro?.[column])]));
    view.snapshot = snapshotOf(doc);
  }
  return view;
}

const statusLabel = (status) => SITE_STATUSES.find((each) => each.id === status)?.label ?? status ?? "no status";
const noted = (text) => (text ? " (FROM CALL note)" : "");

// The lines the list prints for a document.
export function viewLines(view, kind, number) {
  const name = kind === "review" ? "Review" : "Forecast";
  if (!view.exists) return [`${name} ${number} is not on the site.`];
  const lines = [`${name} ${number} (${view.file}):`];
  if (view.attendees.length) lines.push(`  Attendees: ${view.attendees.join(", ")}`);
  for (const goal of view.goals) lines.push(`  Goal ${goal.number}, ${GOAL_LABELS[goal.status] ?? goal.status}: ${[goal.title, goal.text].filter(Boolean).join(" - ")}${noted(goal.fromCall)}`);
  for (const item of view.items) lines.push(`  Item ${item.id || listedId(item) || "(no id)"}, ${statusLabel(item.status)}: ${item.title}`);
  for (const section of view.sections) lines.push(`  Section${section.id ? ` ${section.id}` : ""}: ${section.heading || "(no heading)"}${noted(section.fromCall)}`);
  for (const block of view.callNotes) lines.push(`  Call notes: ${block.heading || "(no heading)"}${block.top ? " (above Sprint Goals)" : ""}`);
  for (const [column, label] of Object.entries(RETRO_COLUMNS)) {
    const entries = markdownUnits(view.retro?.[column]).length;
    if (entries) lines.push(`  Retro, ${label}: ${entries} ${entries === 1 ? "entry" : "entries"}`);
  }
  for (const [id, value] of Object.entries(view.snapshot ?? {})) lines.push(`  Snapshot ${id}: ${value || "(blank)"}`);
  return lines;
}
