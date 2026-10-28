// Applies one document's part of a call file to a Sprint file. It fills blanks and appends. The only values it replaces are a
// backlog row's status and a snapshot card, so anything people typed stays.

import { blank, isObject, list, note } from "./common.mjs";
import { hasOutcome, setDetail } from "./details.mjs";
import { CALL_FIELDS } from "./input.mjs";
import { addAttendees, appendBullets, bare, markdownFrom, squash } from "./markdown.mjs";
import { STATUSES, UNFINISHED, firstBacklog, followDelivered, inScriptOrder, points, sortRows } from "./rows.mjs";
import { CARD_IDS, FORECAST_IDS, H, REVIEW_IDS, cardKey, cardValue, isSnapshot, placementIndex, snapshotKey } from "./sections.mjs";
import { GOAL_LABELS, RETRO_COLUMNS, asText, backlogRows, callNotesBlocks, listedId, numberedGoals, rowsNamed, sectionEntries } from "./call-view.mjs";

// Any field of the call file that CALL_FIELDS in input.mjs does not list is named in a note and ignored.
export function unknownFields(object, known, path) {
  for (const key of Object.keys(object)) {
    if (!known.includes(key)) note(`The call file's "${path ? `${path}.` : ""}${key}" is not a field the writer reads, so it was ignored.`);
  }
}

const quoted = (text) => `"${String(text).replace(/\s+/g, " ").trim()}"`;
// A text field of the call file, trimmed. One that is left out reads as blank.
const textOf = (value) => (typeof value === "string" ? value.trim() : "");

// Names the goals' fields in the order the form shows them, so a field added here lands where Tina would put it.
// call.test.mjs compares it with the form in tina/tina-lock.json, so a new goal field in the schema fails there until it is listed.
export const GOAL_ORDER = ["status", "title", "text", "fromCall"];
function setGoal(goal, key, value) {
  const next = { ...goal, [key]: value };
  const keys = [...GOAL_ORDER.filter((each) => each in next), ...Object.keys(next).filter((each) => !GOAL_ORDER.includes(each))];
  for (const each of Object.keys(goal)) delete goal[each];
  for (const each of keys) goal[each] = next[each];
}

const goalKey = (text) => squash(text).replace(/[\s.,;:!?]+$/u, "");
const namesOf = (call) => [...new Set([call.title, call.text].map((each) => goalKey(typeof each === "string" ? each : "")).filter(Boolean))];
// Whether a call goal finds its goal by its words rather than its number. A forecast always does when it gives any, because its
// removals renumber the goals and a number would name another goal on a second run.
const namedByWords = (call, ctx) => namesOf(call).length > 0 && (call.number == null || ctx.kind === "forecast");
const wordsOf = (goal) => [goal.title, goal.text].filter((each) => typeof each === "string" && each.trim()).join(" - ");

// A FROM CALL note goes where there is none. The same note again changes nothing, and a different one stays, with the call's in a note.
function fromCallNote(current, text, what, ctx) {
  if (!asText(current).trim()) return true;
  if (squash(current) !== squash(text)) note(`${ctx.label}'s ${what} already has a FROM CALL note, so the call's was not written: ${quoted(text)}`);
  return false;
}

function attendees(doc, given, ctx) {
  const held = isObject(doc.details) ? doc.details.attendees : undefined;
  if (held != null && typeof held !== "string") return note(`${ctx.label}'s Attendees is not a line of markdown, so the names were left out.`);
  const { line, added } = addAttendees(held, given);
  if (added.length && setDetail(doc, "attendees", line, ctx.label)) ctx.counts.attendees += added.length;
}

// The goal a call's `number` names, if the document has one by it.
function goalNumbered(goals, given) {
  const number = Number(given);
  return Number.isInteger(number) ? goals.find((each) => each.number === number) : undefined;
}

const goalKeys = (goal) => [goal.title, goal.text].map(goalKey).filter(Boolean);

// The goals a call goal's words match. The one it names is the only goal holding every word it gives, so a goal holding only
// some of them, such as a suggestion whose words the team changed, is never taken for it.
function goalsMatching(goals, names) {
  const matches = goals.filter((each) => goalKeys(each.goal).some((key) => names.includes(key)));
  const whole = matches.filter((each) => names.every((name) => goalKeys(each.goal).includes(name)));
  return { matches, whole, found: whole.length === 1 ? whole[0] : undefined };
}

// A skipped forecast entry may name one of the suggestions, so that run removes none, and the note says so.
const skipped = (ctx) => `so it was skipped${ctx.kind === "forecast" ? " and this run removed no suggested goals" : ""}`;

// What a person can do about a call goal whose words name no single goal. Words that several goals hold whole mean one of them,
// and words a goal holds only some of may be a new goal's.
function goalAdvice(ctx, names, whole, which) {
  if (whole.length > 1) {
    if (ctx.kind !== "forecast") return "Name the goal meant by its number.";
    // Two goals that hold both the title and the text a call gives hold nothing else, so no call can tell them apart.
    return names.length > 1 ? "Those goals read the same, so change the words of one at /admin first." : "Give the title and text of the one goal meant.";
  }
  const choose = ctx.kind !== "forecast" ? "Name the goal meant by its number" : `To choose ${which}, give its words as the list shows them`;
  return `${choose}, and to add a new goal, give words no goal has.`;
}

// The goal a call goal names: by number, else by title or text. `others` holds the goals the file's other entries name by their
// words, including the goals the file adds. Returns { goal, number }, or nothing to skip.
function goalNamed(call, goals, at, ctx, others) {
  const names = namesOf(call);
  if (!namedByWords(call, ctx)) {
    if (call.number == null) {
      note(`${at} names no goal and has no title or text, ${skipped(ctx)}.`);
      return null;
    }
    // A forecast's removals renumber its goals, so the same file run again would give this entry's outcome to another goal.
    if (ctx.kind === "forecast") {
      note(`${at} names goal ${JSON.stringify(call.number)} by its number only, but a forecast finds goals by their words, ${skipped(ctx)}. To name a goal, use its title or text.`);
      return null;
    }
    const found = goalNumbered(goals, call.number);
    if (!found) note(`${at} names goal ${JSON.stringify(call.number)}, which ${ctx.label} does not have, so it was skipped. ${goals.length > 1 ? `Its goals are numbered 1 to ${goals.length}.` : goals.length ? "Its only goal is number 1." : "It has no goals."}`);
    // A goal another entry names by its words, or adds, is left to that entry, so a second run of the file gives the same result.
    if (found && others.has(found.goal)) {
      note(`${at} names goal ${found.number} by its number, but another entry of the file names that goal by its words, so it was skipped. Name the goal in one entry.`);
      return null;
    }
    return found ? { goal: found.goal, number: found.number } : null;
  }
  const { matches, whole, found } = goalsMatching(goals, names);
  if (found) return { goal: found.goal, number: found.number };
  if (matches.length === 1) {
    const [{ goal, number }] = matches;
    const [part, other] = goalKeys(goal).includes(goalKey(textOf(call.title))) ? ["title", "text"] : ["text", "title"];
    note(`${at}'s ${part} matches goal ${number} of ${ctx.label} but its ${other} does not, ${skipped(ctx)}. ${goalAdvice(ctx, names, whole, `goal ${number}`)}`);
    return null;
  }
  const numbers = matches.map((each) => each.number);
  note(`${at} matches goals ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)} of ${ctx.label} by its words, ${skipped(ctx)}. ${goalAdvice(ctx, names, whole, "one of them")}`);
  return null;
}

// A goal's outcome is set while it is still blank or suggested. One that already has an outcome keeps it.
function outcome(goal, given, at, number, ctx) {
  const wanted = given.trim().toLowerCase();
  if (!Object.hasOwn(GOAL_LABELS, wanted)) {
    note(`${at}.status is ${JSON.stringify(given)}, which is not one of ${Object.keys(GOAL_LABELS).join(", ")}, so it was ignored.`);
    return false;
  }
  if ((goal.status || "suggested") === wanted) return false;
  if (hasOutcome(goal)) {
    note(`${ctx.label} goal ${number} is already ${goal.status}, so the call's ${wanted} was not written.`);
    return false;
  }
  setGoal(goal, "status", wanted);
  return true;
}

function goals(doc, given, ctx) {
  if (!given.length) return;
  if (doc.goals != null && !Array.isArray(doc.goals)) return note(`${ctx.label} has "goals" that is not a list, so the call's goals were left out.`);
  const existing = numberedGoals(doc);
  // The goals the file adds go in before any entry is applied, so each entry is matched against the goals a second run finds.
  const adds = new Map();
  given.forEach((call, index) => {
    if (!isObject(call) || !namedByWords(call, ctx) || goalsMatching(existing, namesOf(call)).matches.length) return;
    const title = textOf(call.title);
    const text = textOf(call.text);
    const fromCall = textOf(call.fromCall);
    const wanted = typeof call.status === "string" ? call.status.trim().toLowerCase() : null;
    const valid = Object.hasOwn(GOAL_LABELS, wanted);
    // A goal it adds holds a status only for an outcome, as a goal typed in Tina holds none, so a forecast's removal never takes it.
    const goal = { ...(valid && wanted !== "suggested" ? { status: wanted } : {}), ...(title ? { title } : {}), ...(text ? { text } : {}), ...(fromCall ? { fromCall } : {}) };
    adds.set(index, { goal, valid, numbered: goalNumbered(existing, call.number) });
    doc.goals = [...list(doc.goals), goal];
    // Later entries find it, so a goal the file names twice is added once.
    existing.push({ goal, number: existing.length + 1 });
  });
  // The goal each entry names by its words, so a number another entry's words also name is left to that entry.
  const byWords = given.map((call) => (isObject(call) && namedByWords(call, ctx) ? goalsMatching(existing, namesOf(call)).found?.goal : undefined));
  const named = new Set();
  let skippedOne = false;
  given.forEach((call, index) => {
    const at = `${ctx.part}.goals[${index}]`;
    if (!isObject(call)) {
      skippedOne = true;
      return note(`${at} is not an object, ${skipped(ctx)}.`);
    }
    unknownFields(call, CALL_FIELDS.goals, at);
    const added = adds.get(index);
    if (added) {
      named.add(added.goal);
      if (call.status != null && !added.valid) note(`${at}.status is ${JSON.stringify(call.status)}, which is not one of ${Object.keys(GOAL_LABELS).join(", ")}, so the goal was added with no outcome.`);
      if (added.numbered) note(`${at} names goal ${added.numbered.number}, but a forecast finds goals by their words and none matches, so it was added as a new goal. To name goal ${added.numbered.number}, use the title or text it has.`);
      ctx.counts.goalsAdded++;
      return;
    }
    const others = new Set(byWords.filter((goal, position) => goal && position !== index));
    const target = goalNamed(call, existing, at, ctx, others);
    if (!target) {
      skippedOne = true;
      return;
    }
    named.add(target.goal);
    if (call.status != null && outcome(target.goal, call.status, at, target.number, ctx)) ctx.counts.outcomes++;
    // Planning chose a goal the forecast part names, so it loses the status the removal reads, and a later run keeps it once reworded.
    if (ctx.kind === "forecast" && target.goal.status === "suggested") {
      delete target.goal.status;
      ctx.counts.goalsChosen++;
    }
    const fromCall = textOf(call.fromCall);
    if (fromCall && fromCallNote(target.goal.fromCall, fromCall, `goal ${target.number}`, ctx)) {
      setGoal(target.goal, "fromCall", fromCall);
      ctx.counts.notes++;
    }
  });
  // A skipped entry may name one of the suggestions, so a file with one removes none.
  if (ctx.kind !== "forecast" || !named.size || skippedOne) return;
  // Planning decides the forecast's goals, so a suggestion it did not name goes. Only the status `write` gives its suggestions counts: a
  // goal typed in Tina or chosen by a call has none, and a goal with an outcome or a FROM CALL note is someone's.
  const dropped = numberedGoals(doc).map((each) => each.goal).filter((goal) => goal.status === "suggested" && !named.has(goal) && !asText(goal.fromCall).trim());
  if (!dropped.length) return;
  doc.goals = doc.goals.filter((goal) => !dropped.includes(goal));
  for (const goal of dropped) note(`${ctx.label}: removed the suggested goal ${quoted(wordsOf(goal))}, which the call did not name.`);
  ctx.counts.goalsRemoved += dropped.length;
}

// The file's statusMap places a word first, as it does in write, then a site status id in any case, then the writer's own words.
function siteStatus(raw, place) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const placed = place(raw);
  if (placed.from === "statusMap") return placed.status;
  return STATUSES.find((id) => id.toLowerCase() === raw.trim().toLowerCase()) ?? placed.status;
}

// Advice a person can follow for rows a call item matched more than once. A row is named by its link or ID, so rows that share
// both can be told apart only by an ID set at /admin.
function howToNameOne(rows) {
  const ids = rows.map(listedId);
  if (new Set(ids).size === ids.length) return `Name the row by its ID: ${ids.join(", ")}`;
  const links = rows.map((row) => row.url);
  if (links.every(Boolean) && new Set(links.map(squash)).size === links.length) return `Name the row by its link: ${links.join(", ")}`;
  return "These rows show the same ID, so set a different ID on the one you mean at /admin and name it by that";
}

function items(doc, given, ctx) {
  const rows = backlogRows(doc);
  const scripted = inScriptOrder(rows);
  const counted = ctx.counts.statuses;
  const doneBefore = points(rows, "done");
  // A row takes the last status the file gives it, set once, so a row named done and then reopened keeps the Sprint it moved to.
  const wanted = new Map();
  given.forEach((call, index) => {
    const at = `${ctx.part}.items[${index}]`;
    if (!isObject(call)) return note(`${at} is not an object, so it was skipped.`);
    unknownFields(call, CALL_FIELDS.items, at);
    const ref = typeof call.item === "string" || typeof call.item === "number" ? String(call.item).trim() : "";
    if (!ref) return note(`${at} has no "item", so it was skipped.`);
    const matches = rowsNamed(rows, ref);
    if (matches.length !== 1) {
      return note(`${ctx.label}: item "${ref}" matched ${matches.length} backlog rows, so its status was not changed${matches.length ? `. ${howToNameOne(matches)}.` : "."}`);
    }
    const status = siteStatus(call.status, ctx.place);
    if (!status) {
      const why = call.status == null ? "has no status" : `has status ${JSON.stringify(call.status)}, which no site status takes`;
      return note(`${ctx.label}: item "${ref}" ${why}, so it was skipped. Add the board status to "statusMap", or use one of: ${STATUSES.join(", ")}.`);
    }
    if (wanted.has(matches[0]) && wanted.get(matches[0]) !== status) note(`${ctx.label}: item "${ref}" names the same row as an earlier item, so the row takes the last status given (${status}).`);
    wanted.set(matches[0], status);
  });
  for (const [row, status] of wanted) {
    if (row.status === status) continue;
    row.status = status;
    // A finished row has not moved to the next Sprint, and the page would count it as both.
    if (!UNFINISHED.has(status)) delete row.movedTo;
    ctx.counts.statuses++;
  }
  if (ctx.counts.statuses === counted) return;
  // A new status can move a row to another band, so rows in script order are sorted again, as a refresh sorts them.
  if (scripted) firstBacklog(doc).items = sortRows(rows);
  if (ctx.kind === "review") ctx.delivered = followDelivered(doc, ctx.number, doneBefore, points(rows, "done"));
}

// The sections a call note names: by its id from the list, which a forecast also takes without its forecast_ prefix, else by
// its heading.
function sectionsNamed(entries, given, kind) {
  const want = squash(given);
  const byId = (id) => entries.filter((entry) => entry.id && squash(entry.id) === id);
  const ways = [byId(want), kind === "forecast" ? byId(`forecast_${want}`) : [], entries.filter((entry) => squash(entry.heading) === want)];
  return ways.find((found) => found.length) ?? [];
}

function writeFromCall(doc, entry, text, ctx) {
  if (!fromCallNote(entry.fromCall, text, entry.id ?? quoted(entry.heading), ctx)) return false;
  if (entry.where === "details") return setDetail(doc, "fromCall", text, ctx.label);
  if (entry.where === "retro") {
    if (doc.retro != null && !isObject(doc.retro)) {
      note(`${ctx.label} has a "retro" that is not a group, so its note was left out.`);
      return false;
    }
    doc.retro = { ...doc.retro, fromCall: text };
    return true;
  }
  entry.section.fromCall = text;
  return true;
}

function notes(doc, given, ctx) {
  const entries = sectionEntries(doc, ctx.kind);
  given.forEach((call, index) => {
    const at = `${ctx.part}.notes[${index}]`;
    if (!isObject(call)) return note(`${at} is not an object, so it was skipped.`);
    unknownFields(call, CALL_FIELDS.notes, at);
    const section = textOf(call.section);
    const text = textOf(call.text);
    if (!section || !text) return note(`${at} needs a "section" and some "text", so it was skipped.`);
    const found = sectionsNamed(entries, section, ctx.kind);
    if (!found.length) return note(`${ctx.label} has no section "${section}", so its note was skipped. Its sections are: ${entries.map((each) => each.id ?? quoted(each.heading)).join(", ")}.`);
    // Nothing in the call file tells two sections under one name apart, so neither gets the note.
    if (found.length > 1) return note(`${ctx.label} has ${found.length} sections that "${section}" names, so its note was skipped. Give one of them another heading at /admin first.`);
    const [entry] = found;
    if (writeFromCall(doc, entry, text, ctx)) {
      entry.fromCall = text;
      ctx.counts.notes++;
    }
  });
}

function callNotes(doc, given, ctx) {
  if (!given.length) return;
  if (doc.sections != null && !Array.isArray(doc.sections)) return note(`${ctx.label} has "sections" that is not a list, so the Call notes were left out.`);
  const inserted = new Set();
  given.forEach((call, index) => {
    const at = `${ctx.part}.callNotes[${index}]`;
    if (!isObject(call)) return note(`${at} is not an object, so it was skipped.`);
    unknownFields(call, CALL_FIELDS.callNotes, at);
    const heading = textOf(call.heading);
    const body = markdownFrom(call.body, `${at}.body`);
    if (!body) return note(`${at} has no body, so it was skipped.`);
    const blocks = callNotesBlocks(doc);
    const named = heading ? blocks.filter((block) => squash(block.heading) === squash(heading)) : [];
    const name = heading ? `"${heading}"` : "with no heading";
    // Nothing in the call file tells two blocks under one heading apart, so neither gets the call's notes.
    if (named.length > 1) return note(`${ctx.label} has ${named.length} Call notes blocks headed ${name}, so the call's block was skipped. Give one of them another heading at /admin first.`);
    const found = heading ? named[0] : blocks.find((block) => !blank(block.body) && bare(block.body) === bare(body));
    if (found) {
      if (!heading) return;
      if (blank(found.body)) {
        found.body = body;
        ctx.counts.blocks++;
      } else if (bare(found.body) !== bare(body)) {
        note(`${ctx.label}'s Call notes block ${name} already has notes, so the call's were not written: ${quoted(body)}`);
      }
      return;
    }
    const label = textOf(call.label);
    if (call.placement != null && !/^after:.+$/.test(String(call.placement))) note(`${at}.placement must look like "after:sprint_backlog", so the block went at the end.`);
    const block = { _template: "callNotes", ...(heading ? { heading } : {}), ...(label ? { label } : {}), body, ...(call.top === true ? { top: true } : {}) };
    doc.sections ??= [];
    const ids = ctx.kind === "review" ? REVIEW_IDS : FORECAST_IDS;
    let place = placementIndex(doc.sections, call.placement, { what: `Call notes block ${name}`, kind: ctx.kind, ids, byHeading: true });
    // Blocks this run put in the same place go before this one, so they keep the file's order.
    while (inserted.has(doc.sections[place])) place += 1;
    doc.sections.splice(place, 0, block);
    inserted.add(block);
    ctx.counts.blocks++;
  });
}

// Entries are appended to the column's list, so a retro a person has started grows and nothing in it is rewritten.
function retro(doc, given, ctx) {
  unknownFields(given, CALL_FIELDS.retro, `${ctx.part}.retro`);
  if (!Object.keys(RETRO_COLUMNS).some((column) => list(given[column]).length)) return;
  if (doc.retro != null && !isObject(doc.retro)) return note(`${ctx.label} has a "retro" that is not a group, so the retro entries were left out.`);
  const stored = isObject(doc.retro) ? doc.retro : {};
  const next = { ...stored };
  let added = 0;
  for (const column of Object.keys(RETRO_COLUMNS)) {
    const entries = list(given[column])
      .map((entry, index) => markdownFrom(entry, `${ctx.part}.retro.${column}[${index}]`))
      .filter(Boolean);
    if (!entries.length) continue;
    const held = stored[column];
    if (held != null && typeof held !== "string" && !blank(held)) {
      note(`${ctx.label}'s "${RETRO_COLUMNS[column]}" is not a markdown string, so the call's entries for it were left out.`);
      continue;
    }
    const result = appendBullets(typeof held === "string" ? held : "", entries);
    if (!result.added) continue;
    next[column] = result.markdown;
    added += result.added;
  }
  if (!added) return;
  const columns = Object.keys(RETRO_COLUMNS);
  doc.retro = Object.fromEntries([...columns.filter((key) => key in next), ...Object.keys(next).filter((key) => !columns.includes(key))].map((key) => [key, next[key]]));
  ctx.counts.retro += added;
}

// A card's value is replaced, because the call's figure is the later one.
function snapshot(doc, given, ctx) {
  const values = Object.entries(given).filter(([, value]) => value != null && value !== "");
  const snapshots = list(doc.sections).filter(isObject).filter(isSnapshot);
  // Nothing in the call file tells two snapshots apart, so neither gets the call's values.
  if (values.length && snapshots.length > 1) return note(`${ctx.label} has ${snapshots.length} "${H.snapshot}" sections, so the snapshot values were skipped. Remove or rename the extra one at /admin first.`);
  const cards = list(snapshots[0]?.items).filter(isObject);
  for (const [name, value] of values) {
    const card = cards.find((each) => cardKey(each.label) === snapshotKey(name));
    if (!card) {
      note(`${ctx.label} has no snapshot card "${name}", so its value was skipped. ${cards.length ? `Its cards are: ${cards.map((each) => each.label).join(", ")}.` : "It has no snapshot cards."} The starter's cards are ${Object.keys(CARD_IDS).join(", ")}.`);
      continue;
    }
    const fits = (typeof value === "number" && Number.isFinite(value)) || (typeof value === "string" && value.trim());
    if (!fits) {
      note(`${ctx.part}.snapshot["${name}"] must be a number or text, so it was skipped.`);
      continue;
    }
    const shown = cardValue(typeof value === "string" ? value.trim() : value);
    if (String(card.value ?? "") === shown) continue;
    card.value = shown;
    ctx.counts.snapshot++;
  }
}

// The short phrases a report lists for what a call changed in one document, in the order the parts run.
export function changesOf(counts) {
  const phrase = (count, one, many) => (count ? [`${count} ${count === 1 ? one : many}`] : []);
  return [
    ...phrase(counts.attendees, "attendee", "attendees"),
    ...phrase(counts.outcomes, "goal outcome", "goal outcomes"),
    ...phrase(counts.goalsChosen, "goal chosen", "goals chosen"),
    ...phrase(counts.goalsAdded, "goal added", "goals added"),
    ...phrase(counts.goalsRemoved, "goal removed", "goals removed"),
    ...phrase(counts.statuses, "item status", "item statuses"),
    ...phrase(counts.retro, "retro entry", "retro entries"),
    ...phrase(counts.snapshot, "snapshot card", "snapshot cards"),
    ...phrase(counts.notes, "FROM CALL note", "FROM CALL notes"),
    ...phrase(counts.blocks, "Call notes block", "Call notes blocks"),
  ];
}

// Applies `given`, one document's part of the call file, to a copy of `doc`. `place` is placeStatus(statusMap). Returns the copy,
// what changed in it, and whether anything did. Nothing is written.
export function applyCall(doc, given, { kind, number, place }) {
  const next = structuredClone(doc);
  const counts = { attendees: 0, outcomes: 0, goalsChosen: 0, goalsAdded: 0, goalsRemoved: 0, statuses: 0, retro: 0, snapshot: 0, notes: 0, blocks: 0 };
  const ctx = { kind, part: kind, number, place, counts, label: `${kind === "review" ? "Review" : "Forecast"} ${number}` };
  unknownFields(given, CALL_FIELDS[kind], kind);
  attendees(next, list(given.attendees), ctx);
  goals(next, list(given.goals), ctx);
  items(next, list(given.items), ctx);
  notes(next, list(given.notes), ctx);
  callNotes(next, list(given.callNotes), ctx);
  if (kind === "review") {
    retro(next, given.retro ?? {}, ctx);
    snapshot(next, given.snapshot ?? {}, ctx);
  }
  const changes = [...changesOf(counts), ...(ctx.delivered ? [ctx.delivered] : [])];
  return { doc: next, changes, changed: JSON.stringify(next) !== JSON.stringify(doc) };
}
