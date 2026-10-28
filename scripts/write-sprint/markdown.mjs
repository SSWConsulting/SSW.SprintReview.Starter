// Turns plain text into the markdown strings a Sprint file holds for its rich-text fields.

import { isObject, list, note } from "./common.mjs";

// A line of plain text as markdown that reads back as the same characters, and a typed <T> is not read as HTML. Tina may
// still rewrite the line on its first save, for example by turning a web address into a link, but the words stay the same.
const LEAD_ESCAPES = [
  [/^(#{1,6}(\s|$)|>|[-+](\s|$))/, "\\$1"],
  [/^(\d+)([.)](\s|$))/, "$1\\$2"],
  [/^([-=]+)\s*$/, "\\$1"],
];

// A web address stays as typed: Tina links it, and a backslash inside would show in the text and break the target.
const WEB_ADDRESS = /((?:https?:\/\/|www\.)[^\s<>]+)/i;

function escapeLine(line) {
  const escaped = line
    .split(WEB_ADDRESS)
    .map((part, index) => (index % 2 ? part : part.replace(/[\\`*_~&<[]/g, "\\$&").replace(/\]\(/g, "]\\(")))
    .join("");
  return LEAD_ESCAPES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), escaped);
}

// NOTE: [12 Oct 2026] EK - Tina keeps a rich-text field in a Sprint's JSON file as a markdown string, never a tree,
// because the starter sets parser: markdown on it. A tree or a list there is unreadable to Tina.
// See richText() in tina/collections/fields.ts.
// Plain text is escaped so it reads back as typed, { markdown } is kept as written, and the closing newline
// is the one Tina adds on its first save. Undefined means nothing was given.
export function markdownFrom(value, what) {
  if (value == null) return undefined;
  const isMarkdown = isObject(value) && typeof value.markdown === "string";
  const source = isMarkdown ? value.markdown : value;
  if (typeof source !== "string") {
    note(`${what} takes text or { "markdown": "..." }, so it was left out.`);
    return undefined;
  }
  const text = source.replace(/\r\n?/g, "\n").trim();
  if (!text) return "";
  if (isMarkdown) return `${text}\n`;
  const paragraphs = text.split(/\n{2,}/).map((paragraph) => paragraph.split("\n").map((line) => escapeLine(line.trim())).join("\\\n"));
  return `${paragraphs.join("\n\n")}\n`;
}

// A text section's body is a rich-text field, so the file holds a markdown string like the captions do. Last
// Sprint's string carries as it is; a tree or a list there would stop Tina reading the page, so it is left empty.
export function bodyFrom(value, heading) {
  if (typeof value === "string") return value;
  if (value != null) note(`The standing text under "${heading || "a text section"}" was not saved as a markdown string, so it was left empty. Add it again in Tina.`);
  return "";
}

export const escapePlain = (value) => value.replace(/[\\`*_~&<[]/g, "\\$&");

// A destination with a space, a bracket or an angle bracket is wrapped in <>, and an ampersand is escaped, as Tina writes it.
export function destination(url) {
  const safe = url.replace(/&/g, "\\&");
  return /[\s()<>]/.test(url) ? `<${safe.replace(/</g, "%3C").replace(/>/g, "%3E")}>` : safe;
}

// A caption block that is a plain paragraph, so a source link can follow its last word.
export const isParagraph = (block) =>
  !block.split("\n").some((line) => /^( {0,3}(#{1,6}(\s|$)|>|[-+*](\s|$)|\d+[.)](\s|$)|```|~~~|\||<|[-=*_]{3,}\s*$)| {4})/.test(line));

const escapeMarkup = (text) => text.split(WEB_ADDRESS).map((part, index) => (index % 2 ? part : escapePlain(part))).join("");

// A line that starts like a heading, quote, bullet, rule or number would turn into one, so its first character is escaped.
function escapeLead(line) {
  if (/^(#{1,6}(\s|$)|>|[-+*](\s|$)|[-=*]+\s*$)/.test(line)) return `\\${line}`;
  return line.replace(/^(\d+)([.)](\s|$))/, "$1\\$2");
}

// Names as the one markdown line the Attendees field holds, each escaped so it reads back as typed. This is
// attendeesLine() of the starter's migration 003, so a name is written the same way by both.
export function attendeesLine(names) {
  const line = list(names)
    .filter((name) => typeof name === "string" && name.trim())
    .map((name) => escapeMarkup(name.trim().replace(/\s+/g, " ")))
    .join(", ");
  return escapeLead(line);
}

// Last Sprint's attendees line as it is. A list there is the older shape and is made into a line.
export const attendeesFrom = (value) => (typeof value === "string" ? value : Array.isArray(value) ? attendeesLine(value) : "");

// Whitespace and case folded away, so two spellings of one name or note compare equal.
export const squash = (text) => String(text ?? "").replace(/\s+/g, " ").trim().toLowerCase();

// What can trail a web address: punctuation, and the marks that close an emphasis around it.
const ADDRESS_TAIL = /[?!.,:;*_~`'")]+$/;

// Markdown as the words it shows: escapes, link wrappers, the list, quote and heading marks a line starts with (nested ones
// too) and emphasis marks gone. A field Tina has saved again then still compares equal to the text it was written from. An
// escaped character is kept, as it is literal.
export function plainText(markdown) {
  const escaped = [];
  const restore = (text) => text.replace(/\u0000(\d+)\u0000/g, (_, index) => escaped[index]);
  const text = String(markdown ?? "")
    .replace(/\\\r?\n/g, " ")
    .replace(/\\([!-/:-@[-`{-~])/g, (_, char) => `\u0000${escaped.push(char) - 1}\u0000`)
    .replace(/!?\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/g, "$1")
    .replace(/<((?:https?:\/\/|mailto:)[^>\s]*)>/gi, "$1")
    .replace(/^[ \t]*(?:(?:#{1,6}|>|[-+*]|\d+[.)])[ \t]+)+/gm, "")
    // Tina escapes the marks inside a web address it links, so the address keeps its marks. Its trailing run loses them and keeps its punctuation.
    .split(WEB_ADDRESS)
    .map((part, index) => (index % 2 ? restore(part).replace(ADDRESS_TAIL, (tail) => tail.replace(/[*_~`]+/g, "")) : part.replace(/[*_~`]+/g, "")))
    .join("");
  return restore(text).replace(/\s+/g, " ").trim();
}

export const bare = (markdown) => plainText(markdown).toLowerCase();

// The names on an Attendees line, as people read them. A name on a line of its own is a name too, as people type them in Tina.
export const attendeeNames = (line) =>
  String(line ?? "")
    .split(/\\?\r?\n/)
    .flatMap((part) => plainText(part).split(/\s*(?:[,;&]|\band\b)\s*/i))
    .filter(Boolean);

// Adds the names the line does not hold to its end, as attendeesLine() writes them. The line it holds is kept as it is, so a
// name a person wrote or Tina saved is never rewritten. A name is held when each name it reads back as is, so one with an
// ampersand or a comma in it is found again on the next run.
export function addAttendees(line, names) {
  const held = new Set(attendeeNames(line).map(squash));
  const added = [];
  for (const name of names) {
    const given = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
    const parts = attendeeNames(attendeesLine([given])).map(squash);
    if (!parts.length || parts.every((part) => held.has(part))) continue;
    for (const part of parts) held.add(part);
    added.push(given);
  }
  if (!added.length) return { line, added };
  const text = typeof line === "string" ? line : "";
  const kept = text.trimEnd();
  return { line: `${kept ? `${kept}, ` : ""}${attendeesLine(added)}${text.endsWith("\n") ? "\n" : ""}`, added };
}

const MARKER = /^( {0,3})([-+*]|\d+[.)])(?: |$)/;

// The column an item's text starts at, as CommonMark has it. A line indented that far is inside the item.
function textColumn(line) {
  const [, lead, mark] = MARKER.exec(line);
  const spaces = /^ */.exec(line.slice(lead.length + mark.length))[0].length;
  return lead.length + mark.length + (spaces > 0 && spaces < 5 ? spaces : 1);
}

// The blocks a rich-text column holds: each top-level list item with what continues it, a nested list included, and each paragraph.
export function markdownUnits(markdown) {
  const units = [];
  let current = null;
  let gap = false;
  for (const line of String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) {
      gap = true;
      continue;
    }
    const indent = /^ */.exec(line)[0].length;
    if (MARKER.test(line) && !(current?.list && indent >= current.column)) current = { list: true, column: textColumn(line), lines: [line] };
    else if (current && (current.list ? indent >= 2 || !gap : !gap)) {
      current.lines.push(line);
      gap = false;
      continue;
    } else current = { list: false, lines: [line] };
    units.push(current);
    gap = false;
  }
  return units.map((unit) => unit.lines.join("\n"));
}

// Entries as bullets after what a column holds. A column that ends in a list takes them straight under its last item, in
// that list's own mark, and one that ends in anything else starts a list after a blank line. Nothing already there is
// rewritten, and an entry the column holds is not added again. `added` is how many were new.
export function appendBullets(column, entries) {
  const held = typeof column === "string" ? column.replace(/\r\n?/g, "\n") : "";
  const known = new Set(markdownUnits(held).map(bare));
  const fresh = [];
  for (const entry of entries) {
    // An entry becomes an item of the column's list, so a list mark it starts with is dropped rather than nested in the bullet.
    const text = String(entry).trim().replace(/^(?:[-+*]|\d+[.)])[ \t]+/, "");
    if (!text || known.has(bare(text))) continue;
    known.add(bare(text));
    fresh.push(text);
  }
  if (!fresh.length) return { markdown: column, added: 0 };
  const body = held.trimEnd();
  // The column's last block read whole, so a last item that runs to a second paragraph still gives the list's mark.
  const top = MARKER.exec(markdownUnits(body).at(-1) ?? "");
  const ordered = top ? /^(\d+)([.)])$/.exec(top[2]) : null;
  const mark = (index) => (ordered ? `${Number(ordered[1]) + index + 1}${ordered[2]}` : top ? top[2] : "*");
  const bullets = fresh.map((text, index) => {
    const lead = mark(index);
    return text.split("\n").map((line, at) => (at === 0 ? `${lead} ${line}` : line.trim() ? `${" ".repeat(lead.length + 1)}${line}` : line)).join("\n");
  });
  const gap = !body ? "" : top ? "\n" : "\n\n";
  return { markdown: `${body}${gap}${bullets.join("\n")}\n`, added: fresh.length };
}
