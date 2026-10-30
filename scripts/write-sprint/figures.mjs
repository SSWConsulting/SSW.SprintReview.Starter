// Figures sections: a captured figure is a heading, a picture and its caption inside the section's markdown body.

import { blank, emptyValue, isObject, list, note, safeImage, safeLink } from "./common.mjs";
import { destination, escapePlain, isParagraph, markdownFrom } from "./markdown.mjs";

const oldFigures = (section) =>
  section?._template === "figures" && Array.isArray(section.items) ? section.items.filter((item) => isObject(item) && !Object.values(item).every(emptyValue)) : [];

// NOTE: [12 Oct 2026] EK - A Figures section's body is markdown that the starter cuts into figures in lib/figures.ts: a
// heading for the title, the picture, and the paragraph straight under it as the caption. Change this writer with that reader.
// See lib/figures.ts.

export const joinWords = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] ?? "");

// What an empty Figures section says on the page. Titles name what to paste, so a team that titles its figures keeps seeing them.
export const figuresPlaceholder = (heading, titles) =>
  titles.length ? `Paste the ${joinWords(titles)} screenshot${titles.length > 1 ? "s" : ""} in the editor` : `Paste screenshot of ${heading || "Figure"} in the editor`;

// The titles a Figures section shows: the headings of its body, or the titles of its older list of figures.
export function figureTitles(section) {
  const headings = typeof section.body === "string" ? [...section.body.matchAll(/^#{1,6}[ \t]+(.+?)[ \t]*$/gm)].map((match) => match[1].replace(/\\([\\`*_~&<>[\]#])/g, "$1")) : [];
  return [...headings, ...list(section.items).map((item) => item?.title)].filter((title) => typeof title === "string" && title.trim()).map((title) => title.trim());
}

// The small heading above a captured figure. A Claude or Copilot capture gets the title the page has always shown it.
function figureTitle(capture) {
  if (typeof capture.title === "string" && capture.title.trim()) return capture.title.trim().replace(/\s+/g, " ");
  const match = String(capture.match ?? "").trim();
  return /^(claude|copilot)$/i.test(match) ? `${match[0].toUpperCase()}${match.slice(1).toLowerCase()} Stats` : "";
}

// A caption with its source link ending the first paragraph as ` - label`, linked. With no paragraph to end, the link stands alone.
// A Table capture's caption is built the same way.
export function captionWithSource({ caption, sourceLabel, sourceUrl }) {
  const label = typeof sourceLabel === "string" ? sourceLabel.trim() : "";
  const url = typeof sourceUrl === "string" ? sourceUrl.trim() : "";
  const source = label ? (url && safeLink(url) ? `[${escapePlain(label).replace(/]/g, "\\]")}](${destination(url)})` : escapePlain(label)) : "";
  const rest = caption.trim() ? caption.trim().split(/\n{2,}/) : [];
  const first = rest.length && isParagraph(rest[0]) ? rest.shift().trim() : "";
  return [first && source ? `${first} - ${source}` : first || source, ...rest].filter(Boolean).join("\n\n");
}

// One captured figure as markdown blocks: the title, the picture, and the caption with the source link after its first paragraph.
function figureMarkdown({ title, image, caption, sourceLabel, sourceUrl }) {
  return [title && `### ${escapePlain(title).replace(/(\s)(#+)$/, "$1\\$2")}`, `![](${destination(image)})`, captionWithSource({ caption, sourceLabel, sourceUrl })].filter(Boolean).join("\n\n");
}

// Adds a capture to a Figures section's body. A body that already holds the figure, by its image or its title, is left as
// it is, and so is anything people typed: a missing figure goes after the text that is there.
const filledThisRun = new WeakSet();
export function placeFigure(section, capture, name) {
  const what = `The ${name} capture`;
  const image = typeof capture.image === "string" ? capture.image.trim() : "";
  if (!safeImage(image)) {
    note(`${what}'s image "${String(capture.image).slice(0, 40)}" is not a path on the site (/uploads/...) or a web address, so it was left out.`);
    return;
  }
  if (oldFigures(section).length) {
    note(`"${name}" still holds figures in the old list, so ${what.charAt(0).toLowerCase()}${what.slice(1)} was not placed. Add the screenshot in Tina or delete the old figure, then run again.`);
    return;
  }
  if (section.body != null && typeof section.body !== "string") {
    note(`"${name}" has a body that is not a markdown string, so ${what.charAt(0).toLowerCase()}${what.slice(1)} was not placed.`);
    return;
  }
  const body = section.body ?? "";
  const title = figureTitle(capture);
  const names = [title, String(capture.match ?? "").trim()].filter(Boolean).map((name) => name.toLowerCase());
  if (body.includes(image) || figureTitles({ body }).some((heading) => names.some((name) => heading.toLowerCase().includes(name)))) return;
  const block = figureMarkdown({ title, image, caption: markdownFrom(capture.caption, `${what}'s caption`) ?? "", sourceLabel: capture.sourceLabel, sourceUrl: capture.sourceUrl });
  section.body = blank(body) ? `${block}\n` : `${body.trimEnd()}\n\n${block}\n`;
  if (!blank(body) && !filledThisRun.has(section)) note(`"${name}" already held text, so the ${title || "captured"} figure was added after it.`);
  filledThisRun.add(section);
}
