// Sprint Details moves into one `details` group, so the document form stays short and a click on a Details row
// opens the group. `detailsFromCall` becomes `details.fromCall`, and the attendees list becomes one line of
// markdown, because Tina reads the field as rich text. A field that `details` already holds is not overwritten.

export const collections = ["sprint-review", "sprint-forecast"];

// Old top-level name, then the name inside `details`, in the order the group's form shows them.
const MOVES = [
  ["startDate", "startDate"],
  ["endDate", "endDate"],
  ["workingDays", "workingDays"],
  ["publicHolidays", "publicHolidays"],
  ["durationLabel", "durationLabel"],
  ["capacity", "capacity"],
  ["productOwner", "productOwner"],
  ["reviewDate", "reviewDate"],
  ["attendees", "attendees"],
  ["recordingUrl", "recordingUrl"],
  ["recordingMinutes", "recordingMinutes"],
  ["detailsFromCall", "fromCall"],
];

const WEB_ADDRESS = /((?:https?:\/\/|www\.)[^\s<>]+)/i;
const MARKUP = /[\\`*_~&<[]/g;

// Everything but a web address, whose underscores and ampersands are part of the link.
const escapeMarkup = (text) => text.split(WEB_ADDRESS).map((part, index) => (index % 2 ? part : part.replace(MARKUP, "\\$&"))).join("");

// A line that starts like a heading, quote, bullet, rule or number would turn into one, so its first character is escaped.
function escapeLead(line) {
  if (/^(#{1,6}(\s|$)|>|[-+*](\s|$)|[-=*]+\s*$)/.test(line)) return `\\${line}`;
  return line.replace(/^(\d+)([.)](\s|$))/, "$1\\$2");
}

// Names joined by ", ", each escaped so it reads back as typed. Blank entries are dropped.
function attendeesLine(names) {
  const line = names
    .filter((name) => typeof name === "string" && name.trim())
    .map((name) => escapeMarkup(name.trim().replace(/\s+/g, " ")))
    .join(", ");
  return escapeLead(line);
}

const blank = (value) =>
  value == null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && value.every(blank));

const isGroup = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export function migrate(document) {
  const changes = [];
  const left = [];
  const present = MOVES.filter(([from]) => from in document);
  if (!present.length) return { changes, left };
  if (document.details != null && !isGroup(document.details)) {
    return { changes, left: ["details is not a group, so the Sprint Details fields are left as they are"] };
  }

  const details = { ...document.details };
  const moved = [];
  const dropped = [];
  let names = 0;
  present.forEach(([from, to]) => {
    const old = document[from];
    const converted = from === "attendees" && Array.isArray(old);
    const value = converted ? attendeesLine(old) : old;
    const holds = !blank(details[to]);
    if (holds && !blank(value) && JSON.stringify(details[to]) !== JSON.stringify(value)) {
      left.push(`${from}: not moved. details.${to} holds another value, which the page shows. Delete ${from} from the file by hand.`);
      return;
    }
    if (holds) dropped.push(from);
    else {
      details[to] = value;
      moved.push(from === to ? from : `${from} (now ${to})`);
      if (converted) names = old.filter((name) => typeof name === "string" && name.trim()).length;
    }
    delete document[from];
  });
  if (!moved.length && !dropped.length) return { changes, left };

  // `details` goes straight after the Sprint number, its fields in the order the group's form shows them.
  const known = MOVES.map(([, to]) => to);
  const ordered = [...known.filter((key) => key in details), ...Object.keys(details).filter((key) => !known.includes(key))];
  const others = Object.entries(document).filter(([key]) => key !== "number" && key !== "details");
  const number = document.number;
  Object.keys(document).forEach((key) => delete document[key]);
  if (number !== undefined) document.number = number;
  document.details = Object.fromEntries(ordered.map((key) => [key, details[key]]));
  others.forEach(([key, value]) => (document[key] = value));

  if (moved.length) changes.push(`moved ${moved.join(", ")} into details`);
  if (names) changes.push(`details.attendees: ${names} name${names === 1 ? "" : "s"} to one line`);
  if (dropped.length) changes.push(`removed ${dropped.join(", ")}, which details already held`);
  return { changes, left };
}
