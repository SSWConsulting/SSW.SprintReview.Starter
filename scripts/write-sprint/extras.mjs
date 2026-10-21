// Reads the extras file's data rows into the shapes a Sprint file holds: goals, AI tool rows, velocity, the team, holidays, references.

import { MONTH_NAMES, WEEKDAY_NAMES, clean, dayOf, isObject, list, note, safeLink, toNumber, weekdayOf } from "./common.mjs";

// NOTE: [16 Oct 2026] EK - Copies of RULE_REVIEW and RULE_FORECAST in lib/ssw.ts, the links the References block already holds,
// so a References entry for one is a duplicate. Change both together. See lib/ssw.ts.
const SSW_RULES = ["https://www.ssw.com.au/rules/sprint-review-retro-email", "https://www.ssw.com.au/rules/sprint-forecast"];

// "Name - tools" is how the older shape wrote an AI Tool Usage line.
export function memberFromLine(line) {
  const [member, ...rest] = String(line).split(/\s+[-\u2013\u2014]\s+/);
  return { member: member.trim(), tools: rest.join(" - ").trim() };
}

export function goalFrom(goal) {
  const given = typeof goal === "string" ? { text: goal } : isObject(goal) ? goal : {};
  return clean({ status: "suggested", title: given.title, text: given.text ?? "" });
}

// The percent of a person's AI plan used this Sprint. Left blank unless Claude has the figure, and never carried from
// last Sprint's review.
function planUsedFrom(value, member) {
  if (value == null || value === "") return undefined;
  const percent = typeof value === "number" || typeof value === "string" ? toNumber(String(value).replace(/\s*%$/, "")) : undefined;
  if (percent === undefined || percent < 0 || percent > 100) {
    note(`AI Tool Usage: planUsed "${value}" for ${member || "a team member"} is not a percent from 0 to 100 (send 62 for 62%), so it was left blank.`);
    return undefined;
  }
  return percent;
}

export function aiRowsFrom(rows) {
  const given = list(rows)
    .map((row) => (typeof row === "string" ? memberFromLine(row) : isObject(row) ? row : null))
    .filter((row) => row?.member);
  if (given.some((row) => row.limits != null && row.limits !== "")) note("AI Tool Usage: the Hitting Limits answer is no longer written. Send planUsed, a percent from 0 to 100, to fill the Plan used column.");
  return given.map((row) => {
    const planUsed = planUsedFrom(row.planUsed, row.member);
    return { member: row.member, tools: row.tools ?? "", ...(planUsed !== undefined ? { planUsed } : {}) };
  });
}

export function velocityRowsFrom(rows) {
  const given = list(rows);
  const objects = given.filter(isObject);
  if (objects.length < given.length) note("review.velocity takes one object per Sprint (sprint, committed, delivered, workingDays, workingNote). Text rows were left out.");
  return objects.map((row) =>
    clean({
      sprint: toNumber(row.sprint),
      committed: toNumber(row.committed),
      delivered: toNumber(row.delivered),
      workingDays: toNumber(row.workingDays),
      workingNote: row.workingNote,
      isCurrent: row.isCurrent ? true : undefined,
    })
  );
}

// "Name (@handle) - unavailable" is how the older shape wrote a team line.
function memberFromText(line) {
  const match = /^(.*?)\s*\(@([^)]+)\)\s*(?:[-\u2013\u2014]\s*(unavailable.*))?$/i.exec(line.trim());
  return match ? { name: match[1], handle: match[2], ...(match[3] ? { unavailable: true } : {}) } : { name: line.trim() };
}

export function teamFrom(members) {
  return list(members)
    .map((member) => (typeof member === "string" ? memberFromText(member) : isObject(member) ? member : null))
    .filter((member) => member?.name || member?.handle)
    .map((member) =>
      clean({
        name: member.name,
        handle: String(member.handle ?? "").replace(/^@/, ""),
        avatar: member.avatar,
        availability: member.availability,
        unavailable: member.unavailable ? true : undefined,
        reason: member.reason,
      })
    );
}

// Public holidays arrive as { date, name } so the working days can be counted; plain text is shown as written.
export function holidaysFrom(raw) {
  return list(raw)
    .map((holiday) => {
      if (typeof holiday === "string") return holiday.trim() ? { label: holiday.trim() } : null;
      const date = dayOf(holiday?.date);
      if (!date) return null;
      const [, month, dayOfMonth] = date.split("-").map(Number);
      return { date, label: `${WEEKDAY_NAMES[weekdayOf(date)]} ${dayOfMonth} ${MONTH_NAMES[month - 1]}${holiday.name ? ` (${holiday.name})` : ""}` };
    })
    .filter(Boolean);
}

const sameLink = (a, b) => String(a).replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase() === String(b).replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();

// Links beyond the ones the References block holds already, from the previous document and this run's extras.
export function referencesFrom(previous, extras, portalUrl) {
  const known = [...SSW_RULES, portalUrl].filter(Boolean);
  const seen = [];
  const kept = [];
  for (const ref of [...list(previous), ...list(extras.references)]) {
    if (!isObject(ref) || !ref.url || known.some((url) => sameLink(url, ref.url)) || seen.some((url) => sameLink(url, ref.url))) continue;
    if (!safeLink(ref.url)) {
      note(`The reference "${ref.label || ref.url}" links to ${ref.url}, which is not a web, mail or phone address, so it was left out.`);
      continue;
    }
    seen.push(ref.url);
    kept.push(clean({ label: ref.label || ref.url, url: ref.url }));
  }
  return kept;
}

export function warnAboutOldExtras(extras) {
  if (extras.review?.velocityNote) note("review.velocityNote is not used any more: the Recent Velocity table works out its own average.");
  if (extras.forecast?.details) note("forecast.details is not used any more. Send forecast.capacity, forecast.publicHolidays and forecast.reviewDate; the page draws Sprint Details itself.");
  const unplaced = list(extras.figures).filter((figure) => figure?.image && !(typeof figure.section === "string" && figure.section.trim()));
  if (unplaced.some((figure) => figure.heading != null)) note("figures[].heading is no longer read, so a figure with only a heading was not placed. Name its section by id in figures[].section (docs/write-sprint.md).");
  if (unplaced.some((figure) => figure.heading == null)) note("A figure has no figures[].section, so it was not placed. Name its section by id (docs/write-sprint.md).");
  if (list(extras.references).some((ref) => typeof ref === "string")) note("references takes { label, url } objects. Text entries were left out.");
}
