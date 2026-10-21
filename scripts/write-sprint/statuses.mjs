// Statuses: the site's nine backlog statuses and what each one does, and where a board's own statuses land.

import { fail, isObject } from "./common.mjs";
import { requireSite } from "./files.mjs";
import { readBoard } from "./input.mjs";
import { STATUSES, placeStatus } from "./rows.mjs";

const UNFINISHED_ROW =
  "Unfinished: not counted as done or Delivered, marked as moved when the board holds it in the next Sprint, and taken into a new forecast when the board has nothing in the next Sprint yet.";

// NOTE: [16 Oct 2026] EK - The labels are those of STATUSES in tina/collections/shared.ts, and each meaning rests on what the
// writer does with the status (the Done points in write.mjs, UNFINISHED in rows.mjs). A new status, or a change to either, updates
// this list and docs/write-sprint.md in the same PR as the schema. statuses.test.mjs checks the labels against tina/tina-lock.json.
const DETAILS = {
  done: { label: "Done", meaning: "Finished. Its points count toward points done and the Delivered figure. It does not go into a new forecast built from unfinished items." },
  pendingRelease: { label: "Pending Release", meaning: `Waiting for release. A note says how many of its points Delivered leaves out. ${UNFINISHED_ROW}` },
  inReview: { label: "In Review", meaning: `In review or in test. ${UNFINISHED_ROW}` },
  inProgress: { label: "In Progress", meaning: `Being worked on. ${UNFINISHED_ROW}` },
  blocked: { label: "Blocked", meaning: `Blocked or on hold. ${UNFINISHED_ROW}` },
  ready: { label: "Ready", meaning: `Ready to start. ${UNFINISHED_ROW}` },
  backlog: {
    label: "Backlog",
    meaning: `Waiting in the backlog. A row also shows it when the board gives the item no status, or one with no site status yet (a note says to add it to extras.statusMap). ${UNFINISHED_ROW}`,
  },
  needsTriage: { label: "Needs Triage", meaning: `Waiting to be triaged. ${UNFINISHED_ROW}` },
  wontDo: { label: "Won't Do", meaning: "Will not be done. Its points do not count toward points done or Delivered. It is not marked as moved, and it does not go into a new forecast built from unfinished items." },
};

// The writer sorts rows in this order, so it is also the order of the list.
export const SITE_STATUSES = STATUSES.map((id) => ({ id, ...DETAILS[id] }));

const labelOf = (id) => SITE_STATUSES.find((status) => status.id === id).label;

// The board file's names and statusMap, checked. `name` is how a message calls the file.
function boardFrom(data, name) {
  if (!Array.isArray(data.board)) fail(`${name} needs "board", a list of the board's status names.`);
  for (const status of data.board) {
    if (typeof status !== "string" || !status.trim()) fail(`${name}: "board" must list status names as text, not ${JSON.stringify(status)}.`);
  }
  const statusMap = data.statusMap ?? {};
  if (!isObject(statusMap)) fail(`${name}: "statusMap" must be an object of board status to site status.`);
  for (const [raw, id] of Object.entries(statusMap)) {
    if (!STATUSES.includes(id)) fail(`${name}: statusMap sends "${raw}" to ${JSON.stringify(id)}, which is not a site status. The site statuses are: ${STATUSES.join(", ")}.`);
  }
  return { names: data.board, statusMap };
}

const boardLine = ({ name, status, from }) =>
  status
    ? `"${name}" is ${status} (${labelOf(status)}), from ${from === "statusMap" ? "the statusMap" : "the writer's own words"}.`
    : `"${name}" has no site status. It needs an answer in extras.statusMap.`;

// `board` is the path of a board file, or "-" for standard input. Without it the result is the site's statuses alone.
export async function listStatuses(root, { board } = {}) {
  requireSite(root);
  const lines = ["The site's statuses, in the order the writer sorts rows:", ...SITE_STATUSES.map((status) => `${status.id} (${status.label}): ${status.meaning}`)];
  if (board === undefined) return { statuses: SITE_STATUSES, lines };
  const { names, statusMap } = boardFrom(await readBoard(board), board === "-" ? "Standard input" : board);
  const place = placeStatus(statusMap);
  const placed = names.map((name) => ({ name, ...place(name) }));
  lines.push(placed.length ? "The board's statuses:" : "The board file lists no statuses.", ...placed.map(boardLine));
  return { statuses: SITE_STATUSES, board: placed, lines };
}
