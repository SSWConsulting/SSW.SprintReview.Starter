// A Figures section's list of figures (title, image, caption, source, placeholder) becomes the section's one body: a
// heading, the picture, and the caption with the source link added. It moves only when every figure has its image, so
// the email reads the same. A figure still waiting for its picture would start showing as bare text, so that section
// is left as it is and the output says which figure to finish.

export const collections = ["sprint-review", "sprint-forecast"];

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const text = (value) => (typeof value === "string" ? value.trim() : "");
const isBlank = (value) => value == null || (typeof value === "string" ? value.trim() === "" : typeof value === "object" && !Object.keys(value).length);

// NOTE: [12 Oct 2026] EK - The same tests as safeImageUrl and safeUrl in lib/rich-text.ts. An image or link they
// would drop is not moved into the body, where it would vanish from the email.
const compact = (url) => url.replace(/[\u0000-\u001f\u007f\s]+/g, "");
const isImageUrl = (url) => /^(https?:\/\/|\/(?!\/))/i.test(compact(url));
const isLinkUrl = (url) => /^(https?:|mailto:|tel:|\/|#)/i.test(compact(url));

// Plain text as markdown that reads back as typed. Unlike the retro, `*` is escaped: a title or a source
// label was a plain string, so an asterisk in one was never formatting.
const escapePlain = (value) => value.replace(/[\\`*_~&<[]/g, "\\$&");

// A destination with a space, a bracket or an angle bracket is wrapped in <>, and an ampersand is escaped, as Tina writes it.
const destination = (url) => {
  const safe = url.replace(/&/g, "\\&");
  return /[\s()<>]/.test(url) ? `<${safe.replace(/</g, "%3C").replace(/>/g, "%3E")}>` : safe;
};

// A caption block that is a plain paragraph, so a source link can follow its last word.
const isParagraph = (block) =>
  !block.split("\n").some((line) => /^( {0,3}(#{1,6}(\s|$)|>|[-+*](\s|$)|\d+[.)](\s|$)|```|~~~|\||<|[-=*_]{3,}\s*$)| {4})/.test(line));

const defaultPrompt = (item, heading) => (text(item.title) ? `Paste ${text(item.title)} screenshot in the editor` : `Paste screenshot of ${heading} in the editor`);

// A figure as markdown blocks: its title as a heading, the picture, and the caption under it with the source added.
function figureBlocks(item) {
  const label = text(item.sourceLabel);
  const url = text(item.sourceUrl);
  const source = label ? (url && isLinkUrl(url) ? `[${escapePlain(label).replace(/]/g, "\\]")}](${destination(url)})` : escapePlain(label)) : "";
  const rest = text(item.caption) ? text(item.caption).replace(/\r\n?/g, "\n").split(/\n{2,}/) : [];
  const first = rest.length && isParagraph(rest[0]) ? rest.shift().trim() : "";
  const title = escapePlain(text(item.title).replace(/\s+/g, " ")).replace(/(\s)(#+)$/, "$1\\$2");
  return [title && `### ${title}`, `![](${destination(text(item.image))})`, first && source ? `${first} - ${source}` : first || source, ...rest].filter(Boolean);
}

// Why a section cannot move yet, as the sentence that tells the person what to do. Empty when it can.
function blocker(items) {
  const name = (item, index) => `Figure ${index + 1}${text(item.title) ? ` (${text(item.title)})` : ""}`;
  for (const [index, item] of items.entries()) {
    if (["title", "image", "caption", "sourceLabel", "sourceUrl", "placeholder"].some((key) => !isBlank(item[key]) && typeof item[key] !== "string")) {
      return `${name(item, index)} has a field that is not text. Open it in the editor and save it, then run this again.`;
    }
    if (text(item.image) && !isImageUrl(text(item.image))) {
      return `${name(item, index)} has an image that is not a path on this site or a web address. Add it through the media manager, then run this again.`;
    }
    const blocks = text(item.caption).replace(/\r\n?/g, "\n").split(/\n{2,}/);
    if (text(item.caption) && (!isParagraph(blocks[0]) || blocks.some((block) => /^ {0,3}#{1,6}(\s|$)/m.test(block)))) {
      return `${name(item, index)} has a caption that starts with a list or holds a heading, which the body would not read as a caption. Make its first line a paragraph and take out the heading in the editor, then run this again.`;
    }
    if (text(item.sourceUrl) && !text(item.sourceLabel)) {
      return `${name(item, index)} has a source link with no source label, so the email never showed it. Add a label or clear the link, then run this again.`;
    }
  }
  const waiting = items.findIndex((item) => !text(item.image));
  const typed = items.some((item) => !text(item.image) && (text(item.caption) || text(item.sourceLabel)));
  if (waiting === -1 || (!typed && items.every((item) => !text(item.image)))) return "";
  return `${name(items[waiting], waiting)} has no image yet. Add its image in the editor or delete it, then run this again.`;
}

export function migrate(document) {
  const changes = [];
  const left = [];
  (document.sections ?? []).forEach((section, index) => {
    if (!isObject(section) || section._template !== "figures" || !Array.isArray(section.items)) return;
    const heading = text(section.heading) || "Figures";
    const where = `sections[${index}] ${heading}`;
    const items = section.items.filter((item) => isObject(item) && !Object.values(item).every(isBlank));
    if (!isBlank(section.body) && items.length) {
      left.push(`${where}: not moved. Figures already has text, so the old list is ignored. Delete the old figures in the editor.`);
      return;
    }
    const reason = blocker(items);
    if (reason) {
      left.push(`${where}: not moved. ${reason}`);
      return;
    }
    let body = "";
    let placeholder = text(section.placeholder);
    if (items.some((item) => text(item.image))) {
      body = `${items.flatMap(figureBlocks).join("\n\n")}\n`;
      const prompts = items.map((item) => text(item.placeholder)).filter((prompt, at) => prompt && prompt !== defaultPrompt(items[at], heading));
      const kept = prompts.length === 1 && items.length === 1 && !placeholder;
      if (kept) placeholder = prompts[0];
      const lost = kept ? [] : prompts;
      const carried = [
        items.some((item) => text(item.title)) && "title",
        items.some((item) => text(item.caption)) && "caption",
        items.some((item) => text(item.sourceLabel)) && "source link",
      ].filter(Boolean);
      changes.push(
        `${where}: ${plural(items.length, "figure")} moved to the body${carried.length ? ` (kept: ${carried.join(", ")})` : ""}${lost.length ? `. Not kept, the page never showed ${plural(lost.length, "prompt")}: ${lost.join("; ")}` : ""}`
      );
    } else if (items.length) {
      const prompts = items.map((item) => text(item.placeholder) || text(item.title)).filter(Boolean).join(". ");
      const moved = !placeholder && prompts !== defaultPrompt(items[0], heading);
      if (moved) placeholder = prompts;
      changes.push(`${where}: ${plural(items.length, "prompt")} ${moved ? "moved to the section's placeholder" : "removed, because the page shows the same prompt itself"}`);
    } else {
      changes.push(`${where}: empty list removed`);
    }
    // The body takes the list's place among the section's keys, so a diff shows one swap.
    const next = {};
    for (const [key, value] of Object.entries(section)) {
      if (key === "items") {
        if (body) next.body = body;
        if (placeholder) next.placeholder = placeholder;
      } else if (key !== "body" && key !== "placeholder") next[key] = value;
    }
    document.sections[index] = next;
  });
  return { changes, left };
}
