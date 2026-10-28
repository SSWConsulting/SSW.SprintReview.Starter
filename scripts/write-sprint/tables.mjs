// Table sections: a captured table is its rows of cells, with the column headings and the caption it was captured with.

import { blank, list, note } from "./common.mjs";
import { captionWithSource, joinWords } from "./figures.mjs";
import { markdownFrom } from "./markdown.mjs";

export const tableId = (capture) => (typeof capture.section === "string" ? capture.section.trim() : "");
const labelOf = (capture) => (tableId(capture) ? `The ${tableId(capture)} table` : "A tables[] entry");

// A cell is written as its text. null is an empty cell, and so is anything else that is not text or a number, with a count to note.
function cellsFrom(row, unread) {
  return row.map((cell) => {
    if (typeof cell === "string") return cell;
    if (typeof cell === "number" && Number.isFinite(cell)) return String(cell);
    if (cell != null) unread.count += 1;
    return "";
  });
}

// What a capture holds, as the Table stores it: `rows` (each with its number in the capture), `columns` and `caption`.
// Returns null, after a note, when no row can be placed.
export function tableFrom(capture) {
  const given = list(capture.rows);
  const usable = given.flatMap((row, index) => (Array.isArray(row) && row.length ? [{ number: index + 1, row }] : []));
  if (usable.length < given.length) note(`${labelOf(capture)} has ${given.length - usable.length} row(s) that are empty or not a list of cells, so they were left out. tables[].rows takes one list of cells per row.`);
  if (!usable.length) {
    note(`${labelOf(capture)} has no rows to place, so it was not placed.`);
    return null;
  }
  const unread = { count: 0 };
  const rows = usable.map(({ number, row }) => ({ number, cells: cellsFrom(row, unread) }));
  const columns = cellsFrom(list(capture.columns), unread).map((heading) => heading.trim());
  if (unread.count) note(`${labelOf(capture)} has ${unread.count} cell(s) or heading(s) that are not text or a number, so they were written empty.`);
  const text = captionWithSource({
    caption: markdownFrom(capture.caption, `${labelOf(capture)}'s caption`) ?? "",
    sourceLabel: capture.sourceLabel,
    sourceUrl: capture.sourceUrl,
  });
  return { rows, columns: columns.some(Boolean) ? columns : [], caption: text ? `${text}\n` : undefined };
}

const cellsOf = (rows) => JSON.stringify(rows.map((row) => list(row?.cells).map((cell) => String(cell ?? ""))));
const hasRows = (section) => list(section.tableRows).some((row) => list(row?.cells).some((cell) => !blank(cell)));

// Fills a Table from a capture. A new document takes the capture's rows, caption and headings over the carried ones, because a carried
// caption holds last Sprint's numbers. An existing one fills only what is blank or still as carried from `carried`, the same Table in
// the earlier document, and a Table that has rows is left as it is.
export function placeTable(section, table, name, { onlyEmpty, carried }) {
  if (onlyEmpty && hasRows(section)) {
    // The rows a run wrote last time are not news, so a second run stays quiet.
    if (cellsOf(section.tableRows) !== cellsOf(table.rows)) note(`"${name}" already has rows, so the captured table was not placed. Delete its rows in Tina and run again to take the capture.`);
    return;
  }
  const asCarried = (key) => carried != null && JSON.stringify(section[key]) === JSON.stringify(carried[key]);
  if (table.caption !== undefined && (!onlyEmpty || blank(section.caption) || asCarried("caption"))) section.caption = table.caption;
  const noHeadings = !list(section.columns).some((heading) => !blank(heading));
  if (table.columns.length && (!onlyEmpty || noHeadings || asCarried("columns"))) section.columns = table.columns;
  section.tableRows = table.rows.map(({ cells }) => ({ cells }));

  const width = list(section.columns).length;
  const odd = width ? table.rows.filter(({ cells }) => cells.length !== width).map(({ number }) => number) : [];
  if (!odd.length) return;
  const which = odd.length > 5 ? `${odd.length} of its ${table.rows.length} rows` : `row${odd.length > 1 ? "s" : ""} ${joinWords(odd)}`;
  note(`"${name}" has ${width} column${width > 1 ? "s" : ""}, but ${which} ${odd.length > 1 ? "do" : "does"} not have ${width} cell${width > 1 ? "s" : ""}. ${odd.length > 1 ? "They were" : "It was"} written as sent.`);
}
