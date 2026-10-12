// Each retro list (wentWell, didntGoWell, improvements) becomes one bulleted markdown list, because Tina rejects a
// list where it expects rich text. Entries read back as typed, except that `*` and `**` stay markup, so *italic* and
// **bold** show. Other markup characters are escaped, and a web address is left as typed.

export const collections = ["sprint-review", "sprint-forecast"];

const RETRO_FIELDS = ["wentWell", "didntGoWell", "improvements"];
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

export function migrate(document) {
  const changes = [];
  const retro = document.retro;
  if (!retro || typeof retro !== "object") return { changes, left: [] };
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
  return { changes, left: [] };
}
