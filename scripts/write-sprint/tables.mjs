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

// Fills a Table from a capture. The rows, caption and headings go in together, because a caption describes the rows under it and a
// caption left from other rows would state the wrong numbers. A Table that has rows is left as it is. One without takes the whole
// capture, and a note quotes any caption or headings it replaced that were not blank or still as `carried`, the same Table in the
// earlier document.
export function placeTable(section, table, name, { onlyEmpty, carried }) {
  if (onlyEmpty && hasRows(section)) {
    // The rows a run wrote last time are not news, so a second run stays quiet.
    if (cellsOf(section.tableRows) !== cellsOf(table.rows)) note(`"${name}" already has rows, so the captured table was not placed. Delete its rows in Tina and run again to take the capture.`);
    return;
  }
  const kept = (key, value) => !blank(value) && !(carried != null && JSON.stringify(section[key]) === JSON.stringify(carried[key]));
  const replaced = [];
  if (table.caption !== undefined && section.caption !== table.caption) {
    if (onlyEmpty && kept("caption", section.caption)) replaced.push(typeof section.caption === "string" ? `caption "${section.caption.trim()}"` : "caption");
    section.caption = table.caption;
  }
  const headings = list(section.columns);
  if (table.columns.length && JSON.stringify(headings) !== JSON.stringify(table.columns)) {
    if (onlyEmpty && kept("columns", headings.join(""))) replaced.push(`headings ${headings.map((heading) => `"${heading}"`).join(", ")}`);
    section.columns = table.columns;
  }
  if (replaced.length) note(`"${name}" had no rows, so the capture replaced its ${replaced.join(" and its ")}. Put them back in Tina if they were meant to stay.`);
  section.tableRows = table.rows.map(({ cells }) => ({ cells }));

  const width = list(section.columns).length;
  const odd = width ? table.rows.filter(({ cells }) => cells.length !== width).map(({ number }) => number) : [];
  if (!odd.length) return;
  const which = odd.length > 5 ? `${odd.length} of its ${table.rows.length} rows` : `row${odd.length > 1 ? "s" : ""} ${joinWords(odd)}`;
  note(`"${name}" has ${width} column${width > 1 ? "s" : ""}, but ${which} ${odd.length > 1 ? "do" : "does"} not have ${width} cell${width > 1 ? "s" : ""}. ${odd.length > 1 ? "They were" : "It was"} written as sent.`);
}
