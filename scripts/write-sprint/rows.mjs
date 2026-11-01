// Backlog rows: board statuses mapped to the site's nine, rows built from board items, and their order and totals.

import { note } from "./common.mjs";

export const STATUSES = ["done", "pendingRelease", "inReview", "inProgress", "blocked", "ready", "backlog", "needsTriage", "wontDo"];
export const UNFINISHED = new Set(["pendingRelease", "inReview", "inProgress", "blocked", "ready", "backlog", "needsTriage"]);

// Unlisted words stay unmapped on purpose: a column this list does not know goes through extras.statusMap.
const STATUS_WORDS = {
  done: ["done", "closed", "complete", "completed"],
  pendingRelease: ["pending release", "ready for release", "awaiting release"],
  inReview: ["in review", "review", "code review", "in test", "testing", "qa"],
  inProgress: ["in progress", "doing", "active", "in development", "development", "wip", "committed"],
  blocked: ["blocked", "on hold"],
  ready: ["ready", "backlog ready", "ready for development", "ready for dev", "refined", "approved"],
  backlog: ["backlog", "backlog not ready", "not ready", "todo", "to do", "new", "planned"],
  needsTriage: ["needs triage", "triage"],
  wontDo: ["wont do", "wont fix", "cancelled", "canceled", "rejected", "removed"],
};

export const words = (label) =>
  String(label ?? "")
    .normalize("NFKD")
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const guessStatus = (label) => Object.entries(STATUS_WORDS).find(([, phrases]) => phrases.includes(words(label)))?.[0] ?? null;

// Where a board status goes: extras.statusMap first, then the writer's own words. `from` is "statusMap" or "writer",
// and both are null when neither knows it. The statuses command reports this, so a write must use the same lookup.
export function placeStatus(statusMap) {
  const byWords = new Map(Object.entries(statusMap ?? {}).map(([raw, status]) => [words(raw), status]));
  return (raw) => {
    const mapped = byWords.get(words(raw));
    if (STATUSES.includes(mapped)) return { status: mapped, from: "statusMap" };
    const guessed = guessStatus(raw);
    return guessed ? { status: guessed, from: "writer" } : { status: null, from: null };
  };
}

export function makeStatusOf(statusMap) {
  const place = placeStatus(statusMap);
  // statuses --board refuses such a value. A write goes on without it, so the note names the value to fix.
  const badlyMapped = new Set();
  for (const [raw, id] of Object.entries(statusMap ?? {})) {
    if (STATUSES.includes(id)) continue;
    badlyMapped.add(words(raw));
    note(`extras.statusMap sends "${raw}" to ${JSON.stringify(id)}, which is not a site status, so the writer ignored it. The site statuses are: ${STATUSES.join(", ")}.`);
  }
  return (raw) => {
    if (!raw) return { status: "backlog", mapped: false };
    const { status } = place(raw);
    if (status) return { status, mapped: true };
    if (badlyMapped.has(words(raw))) note(`Board status "${raw}" has no site status, so its rows show as Backlog until its extras.statusMap value is fixed.`);
    else note(`Board status "${raw}" has no site status yet, so its rows show as Backlog. Add it to extras.statusMap.`);
    return { status: "backlog", mapped: false };
  };
}

// Rows typed in Tina may have no link, so a row is known by its link or else by its title. The script
// prefixes Armada items with a robot, so titles compare without it.
export const plainTitle = (title) => String(title ?? "").replace(/^\u{1F916}\s*/u, "").trim();
// GitHub writes pull_request, older caches PullRequest.
export const isPullRequest = (item) => String(item?.type ?? "").toLowerCase().replace(/[^a-z]/g, "") === "pullrequest";

export const keyOf = (row) => row?.url || `title:${plainTitle(row?.title)}`;

// What the starter's ID column derives from a link (lib/refs.tsx): a GitHub repo without its SSW. prefix,
// or the bare number for Azure DevOps. A key such as OPS-12 stays as typed.
// NOTE: [28 Oct 2026] EK - Same id format as itemId() in lib/refs.tsx and listedId() in call-view.mjs. Change all three together,
// or a row is stored under one id and the page and the call command show another.
function displayId(item, provider) {
  const id = String(item.id ?? "").trim();
  if (!id) return null;
  if (!/^\d+$/.test(id)) return id;
  if (provider !== "github") return `#${id}`;
  const repo = String(item.repository_or_area ?? "").split("/").pop().replace(/^SSW\./, "");
  return repo ? `${repo}#${id}` : `#${id}`;
}

export function rowFrom(item, statusOf, provider, { bonus, origin, movedTo } = {}) {
  const armada = (item.labels_or_tags ?? []).some((label) => /armada/i.test(label));
  const title = `${armada && !String(item.title).startsWith("🤖") ? "🤖 " : ""}${item.title ?? "(untitled)"}`;
  const { status, mapped } = statusOf(item.status);
  const row = { title };
  // A draft item has no link, and an empty one would render as a link to the page itself.
  if (item.url) row.url = item.url;
  const id = displayId(item, provider);
  if (id) row.id = id;
  // A cache from before the contract named these fields can hold bare logins or Azure DevOps identity objects.
  row.assignees = (item.assignees ?? [])
    .map((a) => (typeof a === "string" ? a : a?.name || a?.displayName || a?.login || a?.uniqueName))
    .filter((name) => name && !/\[bot\]$/.test(name))
    .join(", ");
  if (typeof item.effort === "number") row.estimate = item.effort;
  row.status = status;
  if (bonus !== undefined) row.bonus = bonus;
  if (movedTo !== undefined && UNFINISHED.has(status)) row.movedTo = movedTo;
  if (origin) row.origin = origin;
  row.bold = false;
  Object.defineProperty(row, "statusMapped", { value: mapped, enumerable: false });
  return row;
}

export function sortRows(rows) {
  const band = (row) => {
    const index = STATUSES.indexOf(row.status);
    return index === -1 ? STATUSES.length : index;
  };
  return [...rows].sort(
    (a, b) =>
      band(a) - band(b) ||
      Number(Boolean(a.bonus)) - Number(Boolean(b.bonus)) ||
      (b.estimate ?? 0) - (a.estimate ?? 0) ||
      String(a.title).localeCompare(String(b.title))
  );
}

// Rows still in the order sortRows gives them. Rows a person arranged by hand are not, and a refresh or a call leaves their order alone.
export const inScriptOrder = (rows) => JSON.stringify(sortRows(rows).map(keyOf)) === JSON.stringify(rows.map(keyOf));

export const points = (rows, status) => rows.filter((row) => !status || row.status === status).reduce((sum, row) => sum + (row.estimate ?? 0), 0);
export const firstBacklog = (doc) => (doc?.sections ?? []).find((section) => section?._template === "backlog");

// Delivered follows the table's done points while it still matches them; a figure someone typed is left alone. Returns the change.
export function followDelivered(review, sprint, doneBefore, doneNow) {
  const current = (review.sections ?? []).find((section) => section?._template === "velocity")?.items?.find((row) => row?.isCurrent && row.sprint === sprint);
  if (!current || current.delivered !== doneBefore || doneNow === doneBefore) return null;
  current.delivered = doneNow;
  return `Sprint ${sprint} Delivered ${doneBefore} -> ${doneNow}`;
}

// Null for a missing or empty plan: it says nothing about what was committed, so no row is bonus.
export function committedMatcher(rows) {
  if (!rows?.length) return null;
  const urls = new Set(rows.map((row) => row.url).filter(Boolean));
  const titles = new Set(rows.filter((row) => !row.url).map((row) => plainTitle(row.title)));
  return (item) => urls.has(item.url) || titles.has(plainTitle(item.title));
}

export function rowNotes(rows, label) {
  const unestimated = rows.filter((row) => row.estimate == null);
  if (unestimated.length) note(`${label}: ${unestimated.length} row(s) have no estimate and count 0 points: ${unestimated.map((row) => row.title).join("; ")}.`);
}
