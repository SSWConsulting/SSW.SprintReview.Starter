// The sections of a Sprint file: the layout carried from last Sprint, the default layouts, and the profile's custom sections.

import { isObject, keep, list, note, oneDecimal } from "./common.mjs";
import { bodyFrom, squash } from "./markdown.mjs";
import { figureTitles, figuresPlaceholder } from "./figures.mjs";
import { memberFromLine } from "./extras.mjs";
import { words } from "./rows.mjs";

// Section headings this script writes and later finds again. A heading renamed in Tina is still
// carried forward, but extras aimed at it are reported as not placed.
export const H = {
  internalHours: "Internal Hours",
  backlog: "Sprint Backlog",
  velocity: "Recent Velocity",
  rnd: "R&D",
  aiTools: "AI Tool Usage",
  aiStats: "AI Stats",
  snapshot: "Overall Project Snapshot",
  team: "The Team",
};
// The starter draws these itself, so a section with one of these headings is the older shape and is dropped.
const FIXED_HEADINGS = ["Sprint Details", "References"];

// Profile section ids (.profile.md) and the heading each one writes.
export const REVIEW_IDS = {
  internal_hours: H.internalHours,
  sprint_backlog: H.backlog,
  recent_velocity: H.velocity,
  rnd: H.rnd,
  ai_tool_usage: H.aiTools,
  ai_stats: H.aiStats,
  project_snapshot: H.snapshot,
};
export const FORECAST_IDS = {
  forecast_the_team: H.team,
  forecast_sprint_backlog: H.backlog,
  forecast_ai_stats: H.aiStats,
};
// Parts of the page the starter always draws, so a profile switch cannot hide them.
export const FIXED_IDS = ["sprint_details", "sprint_retrospective", "references", "forecast_sprint_details", "forecast_references"];

// Whether two headings are the same section's, ignoring case and spacing. The call list names a section by its profile id on this
// rule, so a placement that names that id must find the section by it too.
export const sameHeading = (a, b) => squash(a) === squash(b);
export const idOfHeading = (ids, heading) => Object.entries(ids).find(([, name]) => sameHeading(name, heading))?.[0] ?? null;

// The profile id a figure's `section` names in a document. A forecast also reads `ai_stats` as `forecast_ai_stats`.
export const profileId = (id, ids) => [id, `forecast_${id}`].find((each) => Object.hasOwn(ids, each));
export const knownSectionIds = (customs) => [...Object.keys(REVIEW_IDS), ...Object.keys(FORECAST_IDS), ...list(customs).map((custom) => custom?.id).filter(Boolean)];

// What a section keeps from last Sprint besides its content: its look, and a Table's column headings and a Call notes block's label and position.
// A FROM CALL note is never in the list, because each Sprint's call has its own.
const SECTION_KEYS = ["_template", "heading", "subsection", "small", "placeholder", "labelHeading", "sourceLabel", "sourceUrl", "columns", "label", "top"];

// Words that name the same snapshot card in every spelling the skill and the starter have used.
export const CARD_ALIASES = { "average velocity": "avg velocity", "committed next sprint": "committed" };
export const cardKey = (label) => {
  const key = words(String(label ?? "").replace(/\([^)]*\)/g, ""));
  return CARD_ALIASES[key] ?? key;
};
export const CARD_LABELS = {
  "open items": () => "Open Items",
  committed: (sprint) => `Committed (S${sprint + 1})`,
  "avg velocity": () => "Avg Velocity",
  "backlog ready": () => "Backlog Ready",
};
export const cardLabels = (sprint) => Object.fromEntries(Object.entries(CARD_LABELS).map(([key, label]) => [key, label(sprint)]));
// NOTE: [16 Oct 2026] EK - These ids are the extras file's contract for review.snapshot (docs/write-sprint.md). A card label
// change edits CARD_LABELS and adds the new label to CARD_ALIASES, so the caller never changes.
export const CARD_IDS = { open_items: "open items", committed: "committed", avg_velocity: "avg velocity", backlog_ready: "backlog ready" };
// The card key for a key of review.snapshot: a card id, else a label spelling the writer has seen.
export const snapshotKey = (given) => (Object.hasOwn(CARD_IDS, given) ? CARD_IDS[given] : cardKey(given));
export const cardValue = (value) => (typeof value === "number" ? String(oneDecimal(value)) : String(value));
// The Cards section that write fills with the snapshot values, and call too. A snapshot renamed in Tina is neither.
export const isSnapshot = (section) => section?.heading === H.snapshot && section._template === "cards";
export const snapshotSection = (sections) => sections.find(isSnapshot);

// Last Sprint's section from the older starter, made into the template the SSW starter uses.
function modernise(section) {
  const shape = { ...keep(section, ["heading", "subsection"]) };
  if (section._template === "text" && FIXED_HEADINGS.includes(section.heading)) return null;
  if (section._template === "list") {
    if (section.heading === H.velocity) return { ...shape, _template: "velocity" };
    if (section.heading === H.aiTools) return { ...shape, _template: "aiTools" };
    if (section.heading === H.team) return { ...shape, _template: "team" };
  }
  // The older starter named an AI Stats figure through its source label, and the SSW starter titles it.
  if (section._template === "figures" && section.heading === H.aiStats) {
    const items = (section.items ?? []).map((item) => {
      const tool = !item.title && /^(claude|copilot)$/i.test(item.sourceLabel ?? "") ? item.sourceLabel : null;
      return tool ? { ...item, title: `${tool} Stats`, sourceLabel: "", placeholder: `Paste ${tool} Stats screenshot in the editor` } : item;
    });
    return { ...section, items };
  }
  if (section._template === "metrics" && section.heading === H.snapshot) {
    return { ...shape, _template: "cards", items: (section.items ?? []).map((metric) => ({ label: metric.label })) };
  }
  return section;
}

// Last Sprint's figures become this Sprint's baselines; its screenshots, captions and entries do not carry.
export function carrySections(previousSections, backlogRows, { sprint }) {
  let backlogPlaced = false;
  const sections = (previousSections ?? [])
    .filter(Boolean)
    .map(modernise)
    .filter(Boolean)
    .map((section) => {
      const base = keep(section, SECTION_KEYS);
      switch (section._template) {
        case "backlog": {
          const items = backlogPlaced ? [] : backlogRows;
          backlogPlaced = true;
          return { ...base, items, netChange: "", note: "" };
        }
        case "figures":
          return { ...base, body: "", placeholder: base.placeholder || figuresPlaceholder(section.heading, figureTitles(section)) };
        case "deployments":
          return { ...base, items: (section.items ?? []).map((row) => keep(row, ["product"])) };
        case "metrics":
          return {
            ...base,
            items: (section.items ?? []).map((metric) => {
              const previous = metric.current ?? metric.previous;
              return { ...keep(metric, ["label", "url", "lowerIsBetter"]), ...(previous != null ? { previous } : {}) };
            }),
            note: "",
          };
        case "progress":
          note(`"${section.heading}" still shows last Sprint's closed and total counts. Update them in Tina.`);
          return {
            ...base,
            items: (section.items ?? []).map((row) => ({
              ...keep(row, ["name", "url", "group", "done", "total"]),
              ...(row.total ? { previousPercent: Math.floor((row.done / row.total) * 100 + 0.5) } : {}),
            })),
          };
        case "hours":
          return {
            ...base,
            items: (section.items ?? []).map((row) => {
              const previousHours = row.hours ?? row.previousHours;
              return { ...keep(row, ["team"]), ...(previousHours != null ? { previousHours } : {}) };
            }),
          };
        case "velocity":
        case "team":
        case "teamAiTools":
        case "adrs":
          return { ...base, items: [] };
        case "aiTools":
          return { ...base, items: [], caption: "" };
        case "cards":
          return {
            ...base,
            items: (section.items ?? []).map((card) => ({
              label: cardKey(card.label) === "committed" ? cardLabels(sprint).committed : card.label,
              value: "",
            })),
          };
        case "list":
          return { ...base, entries: [] };
        case "text":
          // Standing small print (footnotes) carries; anything else was this Sprint's prose.
          return { ...base, body: section.small ? bodyFrom(section.body, section.heading) : "" };
        case "table":
          return { ...base, tableRows: [], caption: bodyFrom(section.caption, section.heading) };
        case "callNotes":
          return { ...base, body: "" };
        // NOTE: [16 Oct 2026] EK - Only a team's own templates belong here. A starter template needs its case above, and
        // sections.test.mjs checks every template in tina/tina-lock.json for one. See sectionsField in tina/collections/shared.ts.
        default:
          note(`The script copied custom section "${section.heading || section._template}" without its content. Fill it in Tina.`);
          return base;
      }
    });
  if (!backlogPlaced) sections.unshift({ _template: "backlog", heading: H.backlog, items: backlogRows, netChange: "", note: "" });
  return sections;
}

// The AI tools last Sprint's review lists for each person, by lower-case name.
export function previousTools(sections) {
  const tools = new Map();
  for (const section of sections ?? []) {
    if (section?._template === "aiTools") for (const row of section.items ?? []) if (row?.member) tools.set(row.member.toLowerCase(), row.tools ?? "");
    if (section?._template === "list" && section.heading === H.aiTools) {
      for (const line of section.entries ?? []) {
        const row = memberFromLine(line);
        if (row.member) tools.set(row.member.toLowerCase(), row.tools);
      }
    }
  }
  return tools;
}

// A Figures section is one rich-text body. Empty, it shows its placeholder on the page and the copied email leaves it out.
const figuresSection = (heading, placeholder) => ({ _template: "figures", heading, body: "", placeholder });
const aiStatsSection = () => figuresSection(H.aiStats, figuresPlaceholder(H.aiStats, ["Claude Stats", "Copilot Stats"]));

// The headings a profile gives an editable_table, as labels. A heading that is not text keeps its place as a blank one,
// so the cells stay under the right column.
function columnHeadings(custom) {
  const labels = list(custom.columns).map((column) => {
    const label = typeof column === "string" ? column : isObject(column) ? column.label ?? column.title ?? column.name : undefined;
    return typeof label === "string" ? label.trim() : "";
  });
  if (list(custom.columns).length && !labels.some(Boolean)) note(`The column headings of custom section "${custom.title || custom.id}" are not text, so its table has no header row.`);
  return labels.some(Boolean) ? labels : [];
}

const CUSTOM_TYPES = ["image_zone", "editable_table", "table_and_image"];
export const TABLE_TYPES = ["editable_table", "table_and_image"];

// A profile section as the blocks it becomes. A table has no placeholder, so a table_and_image keeps its hint on the picture half,
// which is a subsection with no heading of its own.
function customSections(custom) {
  const heading = custom.title || custom.id;
  if (custom.type != null && custom.type !== "" && !CUSTOM_TYPES.includes(custom.type)) {
    note(`Custom section "${heading}" has type "${custom.type}", which the writer does not know (${CUSTOM_TYPES.join(", ")}), so it is a Text section.`);
  }
  if (custom.type === "image_zone") return [figuresSection(heading, custom.content_hint || `Add the ${heading} figure`)];
  const columns = custom.type === "editable_table" || custom.type === "table_and_image" ? columnHeadings(custom) : [];
  const table = { _template: "table", heading, ...(columns.length ? { columns } : {}), tableRows: [], caption: "" };
  if (custom.type === "editable_table") return [table];
  if (custom.type === "table_and_image") return [table, { _template: "figures", subsection: true, body: "", placeholder: custom.content_hint || `Add the ${heading} figure` }];
  return [{ _template: "text", heading, body: "", placeholder: custom.content_hint || `Add the ${heading} section` }];
}

// The Table of an editable_table custom section, or the Table half of a table_and_image.
export const customTable = (sections, custom) => sections.find((section) => section.heading === (custom.title || custom.id) && section._template === "table");

// The Figures section a custom section keeps its picture in: its own for an image_zone, the one under the table for a table_and_image.
export function customFigures(sections, custom) {
  const heading = custom.title || custom.id;
  if (custom.type === "image_zone") return sections.find((section) => section.heading === heading && section._template === "figures");
  const at = sections.findIndex((section) => section.heading === heading && section._template === "table");
  const below = at === -1 ? undefined : sections[at + 1];
  return custom.type === "table_and_image" && below?._template === "figures" ? below : undefined;
}

// Where a section goes for a placement of `after:<id>`, as the index to insert it at: after the section whose profile id that is
// and the subsections that follow it, after the last section for the ids of the parts the page draws last, else at the end. `what`
// names the section in the note for an id the document lacks. `byHeading` also lets a section with no id be named by its heading.
export function placementIndex(sections, placement, { what, kind, ids, byHeading = false }) {
  const after = /^after:(.+)$/.exec(placement ?? "")?.[1];
  if (/^(forecast_)?sprint_(goals|details)$/.test(after ?? "")) return 0;
  if (/^(forecast_)?(sprint_retrospective|references)$/.test(after ?? "")) return sections.length;
  const anchor = after ? ids[after] ?? ids[`forecast_${after}`] : null;
  let index = anchor ? sections.findIndex((section) => sameHeading(section.heading, anchor)) : -1;
  if (index === -1 && after && byHeading) index = sections.findIndex((section) => sameHeading(section.heading, after));
  if (index === -1) {
    if (after) note(`${what} asked to go after "${after}", which this ${kind} does not have, so it went at the end.`);
    index = sections.length - 1;
  }
  // NOTE: [28 Oct 2026] EK - Copy of grouped() in components/sprint/sections.tsx, which draws a subsection with the section above it
  // except a top Call notes block. Change both together, or a section placed here takes the subsection that follows it on the page.
  const joinsAbove = (section) => section?.subsection && !(section._template === "callNotes" && section.top);
  let next = index + 1;
  while (joinsAbove(sections[next])) next += 1;
  return next;
}

// Puts each custom section after the section named by its placement, else at the end of the sections.
export function insertCustom(sections, customs, kind, ids) {
  const inserted = new Set();
  for (const custom of customs ?? []) {
    const email = custom.email ?? "review_retro";
    if (!(email === "both" || (kind === "review" ? email === "review_retro" : email === "forecast"))) continue;
    const heading = custom.title || custom.id;
    if (sections.some((section) => section.heading === heading)) continue;
    let place = placementIndex(sections, custom.placement, { what: `Custom section "${heading}"`, kind, ids });
    // Sections added for the customs above go before this one, so customs placed in the same spot keep the profile's order.
    while (inserted.has(sections[place])) place += 1;
    const added = customSections(custom);
    sections.splice(place, 0, ...added);
    for (const section of added) inserted.add(section);
  }
  return sections;
}

// The profile's switches and --simple apply on every run, not only the first, so they trim a carried layout too.
export function applyToggles(sections, extras, kind) {
  const ids = kind === "review" ? REVIEW_IDS : FORECAST_IDS;
  const off = new Set(Object.entries(ids).filter(([id]) => extras.sections?.[id] === false).map(([, heading]) => heading));
  off.delete(H.backlog);
  let kept = sections.filter((section) => !off.has(section.heading));
  if (kind === "review" && extras.simple) kept = kept.filter((section) => section._template === "backlog");
  return kept;
}

export function defaultReviewSections(extras, rows, sprint) {
  const on = (id) => extras.sections?.[id] !== false;
  const backlog = { _template: "backlog", heading: H.backlog, items: rows, netChange: "", note: "" };
  if (extras.simple) return [backlog];
  const sections = [];
  if (on("internal_hours")) sections.push(figuresSection(H.internalHours, figuresPlaceholder(H.internalHours, [])));
  sections.push(backlog);
  if (on("recent_velocity")) sections.push({ _template: "velocity", heading: H.velocity, items: [] });
  if (on("rnd")) sections.push({ _template: "list", heading: H.rnd, entries: [], placeholder: "Spikes and experiments this Sprint" });
  if (on("ai_tool_usage")) sections.push({ _template: "aiTools", heading: H.aiTools, items: [], caption: "" });
  if (on("ai_stats")) sections.push(aiStatsSection());
  if (on("project_snapshot")) sections.push({ _template: "cards", heading: H.snapshot, items: Object.values(cardLabels(sprint)).map((label) => ({ label, value: "" })) });
  return sections;
}

export function defaultForecastSections(extras, rows) {
  const on = (id) => extras.sections?.[id] !== false;
  const sections = [];
  if (on("forecast_the_team")) sections.push({ _template: "team", heading: H.team, items: [] });
  sections.push({ _template: "backlog", heading: H.backlog, items: rows, netChange: "", note: "" });
  if (on("forecast_ai_stats")) sections.push(aiStatsSection());
  return sections;
}
