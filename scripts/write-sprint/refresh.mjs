// Refreshes the backlog of a Sprint file that already exists, from the board.

import { isObject, note } from "./common.mjs";
import { dateFields, setDetail } from "./details.mjs";
import { firstBacklog, keyOf, plainTitle, sortRows } from "./rows.mjs";

// Updates an existing document's backlog from the board. A review keeps rows the board dropped; a
// forecast after Planning removes them. Row order is kept when people arranged it by hand.
export function refreshRows(doc, boardRows, kind, { start, lastDay, number: sprint, knownTitles = new Set(), knownLinks = new Set() }) {
  const changes = [];
  const backlog = firstBacklog(doc);
  if (!backlog) return [`no Backlog section to refresh`];
  const rows = backlog.items ?? [];
  const inScriptOrder = JSON.stringify(sortRows(rows).map(keyOf)) === JSON.stringify(rows.map(keyOf));
  const byKey = new Map(rows.map((row) => [keyOf(row), row]));
  for (const boardRow of boardRows) {
    let row = byKey.get(keyOf(boardRow));
    if (!row && boardRow.url) {
      row = rows.find((candidate) => !candidate.url && plainTitle(candidate.title) === plainTitle(boardRow.title));
      if (row) {
        row.url = boardRow.url;
        changes.push(`${row.title}: link added`);
      }
    }
    if (!row) {
      const added = { ...boardRow };
      if (kind === "forecast") delete added.bonus;
      rows.push(added);
      changes.push(`added ${boardRow.title}`);
      continue;
    }
    for (const key of ["status", "estimate", "assignees"]) {
      if (key === "status" && !boardRow.statusMapped) continue;
      if (boardRow[key] != null && boardRow[key] !== "" && row[key] !== boardRow[key]) {
        changes.push(`${row.title}: ${key} ${row[key] ?? "(blank)"} -> ${boardRow[key]}`);
        row[key] = boardRow[key];
      }
    }
    // Where an item came from or went to is the board's plan; a value people set stays.
    for (const key of ["origin", "movedTo"]) {
      if (boardRow[key] != null && row[key] == null) {
        row[key] = boardRow[key];
        changes.push(`${row.title}: ${key} ${boardRow[key]}`);
      }
    }
  }
  const onBoard = new Set(boardRows.map(keyOf));
  let kept = rows;
  if (kind === "forecast") {
    // Board rows Planning dropped go, including board drafts with no link. A row the cache does not know, link or not,
    // was typed by hand and stays.
    const fromBoard = (row) => knownLinks.has(row.url) || knownTitles.has(plainTitle(row.title));
    const dropped = rows.filter((row) => fromBoard(row) && !onBoard.has(keyOf(row)));
    kept = rows.filter((row) => !dropped.includes(row));
    for (const row of dropped) changes.push(`removed ${row.title}`);
    for (const row of rows.filter((row) => !fromBoard(row) && !onBoard.has(keyOf(row)))) {
      note(`Forecast ${sprint} keeps "${row.title}", a row that is not on the board. Remove it in Tina if it should go.`);
    }
  } else {
    for (const row of rows.filter((row) => !onBoard.has(keyOf(row)))) note(`Review ${sprint} keeps "${row.title}", which is not in the Sprint on the board any more. Remove it in Tina if it should go.`);
  }
  backlog.items = inScriptOrder ? sortRows(kept) : kept;
  // A forecast's dates are the script's estimate or a person's correction, so only a review follows the board.
  if (kind !== "review") return changes;
  const dates = dateFields(start, lastDay);
  for (const key of ["startDate", "endDate"]) {
    const current = isObject(doc.details) ? doc.details[key] : undefined;
    if (current !== dates[key] && setDetail(doc, key, dates[key], `Review ${sprint}`)) changes.push(`${key} ${current ?? "(blank)"} -> ${dates[key]}`);
  }
  return changes;
}
