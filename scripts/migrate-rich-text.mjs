#!/usr/bin/env node
// Moves saved reviews to the rich-text retro fields. Tina stores a rich-text field as a markdown
// string, so each retro list (wentWell, didntGoWell, improvements) becomes one bulleted markdown
// list. Captions were strings already and are read as markdown now, so **bold** in one shows bold.
// Tina rejects a list where it expects rich text, so run this once after pulling the update.
// Running it again changes nothing.
//
// Entries read back as typed, with one exception: `*` and `**` are left alone, so an entry that was
// typed with *italic* or **bold** shows that way (and `2*3*4` shows 3 in italics). Backslashes,
// backticks, underscores, tildes, ampersands, angle brackets and square brackets are escaped, and
// so is a line that starts like a heading, quote, list, rule or code fence. A web address is left
// as typed, so it stays a working link.
//
//   node scripts/migrate-rich-text.mjs            convert every file in place
//   node scripts/migrate-rich-text.mjs --dry-run  only say what would change

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FOLDERS = ["content/sprint-review", "content/sprint-forecast"];
const RETRO_FIELDS = ["wentWell", "didntGoWell", "improvements"];
const dryRun = process.argv.includes("--dry-run");

const WEB_ADDRESS = /((?:https?:\/\/|www\.)[^\s<>]+)/i;
const MARKUP = /[\\`_~&<[]/g;

// Everything but a web address, whose underscores and ampersands are part of the link.
const escapeMarkup = (text) => text.split(WEB_ADDRESS).map((part, index) => (index % 2 ? part : part.replace(MARKUP, "\\$&"))).join("");

// A line that starts like a heading, quote, bullet, rule or number would turn into one, so its first character is escaped.
function escapeLead(line) {
  if (/^(#{1,6}(\s|$)|>|[-+*](\s|$)|[-=*]+\s*$)/.test(line)) return `\\${line}`;
  return line.replace(/^(\d+)([.)](\s|$))/, "$1\\$2");
}

function bullet(entry) {
  // A line break inside an item is a hard break, indented to stay inside the item.
  const lines = entry.trim().split(/\s*\n\s*/).map((line) => escapeLead(escapeMarkup(line)));
  return `* ${lines.join("\\\n  ")}`;
}

// A list of strings becomes one bulleted markdown list, written as Tina writes it (`*` bullets and a
// closing newline). Tina may tidy an escape on the first save, but the words stay the same. Blank entries are dropped.
function fromList(entries) {
  const bullets = entries.filter((entry) => typeof entry === "string" && entry.trim()).map(bullet);
  return bullets.length ? `${bullets.join("\n")}\n` : "";
}

function migrate(document) {
  const changes = [];
  const retro = document.retro;
  if (!retro || typeof retro !== "object") return changes;
  RETRO_FIELDS.forEach((field) => {
    const value = retro[field];
    if (!Array.isArray(value)) return;
    const markdown = fromList(value);
    const count = value.filter((entry) => typeof entry === "string" && entry.trim()).length;
    if (markdown) retro[field] = markdown;
    else delete retro[field];
    const bold = markdown.includes("**") ? ", bold kept" : "";
    changes.push(`retro.${field}: ${count ? `${count} item${count === 1 ? "" : "s"} to a bulleted list${bold}` : "empty list removed"}`);
  });
  return changes;
}

let changedFiles = 0;
let checkedFiles = 0;
for (const folder of FOLDERS) {
  let names = [];
  try {
    names = readdirSync(join(root, folder)).filter((name) => name.endsWith(".json")).sort();
  } catch {
    continue;
  }
  for (const name of names) {
    const path = join(root, folder, name);
    checkedFiles += 1;
    const document = JSON.parse(readFileSync(path, "utf8"));
    const changes = migrate(document);
    if (!changes.length) continue;
    changedFiles += 1;
    console.log(relative(root, path));
    changes.forEach((change) => console.log(`  ${change}`));
    if (!dryRun) writeFileSync(path, `${JSON.stringify(document, null, 2)}\n`);
  }
}

console.log(
  changedFiles
    ? `${dryRun ? "Would change" : "Changed"} ${changedFiles} of ${checkedFiles} files.`
    : `Nothing to change in ${checkedFiles} files.`
);
