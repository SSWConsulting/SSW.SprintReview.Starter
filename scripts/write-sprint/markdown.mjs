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
