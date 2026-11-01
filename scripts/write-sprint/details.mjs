// Sprint Details: the `details` group, the meeting's people, and the signs that a meeting has happened.

import { addDays, blank, dayOf, daysBetween, isObject, isoDay, nextWeekday, note } from "./common.mjs";
import { attendeesFrom, attendeesLine } from "./markdown.mjs";

// NOTE: [15 Oct 2026] EK - Sprint Details are the fields of one `details` group, and attendees is one markdown line.
// Change this with detailsField() in tina/collections/shared.ts and migration 003.
const DETAILS_ORDER = [
  "startDate",
  "endDate",
  "workingDays",
  "publicHolidays",
  "durationLabel",
  "capacity",
  "productOwner",
  "reviewDate",
  "attendees",
  "recordingUrl",
  "recordingMinutes",
  "fromCall",
];

// The group's fields in the order its form shows them, which is how Tina and the migration save them.
export const orderedDetails = (details) =>
  Object.fromEntries([...DETAILS_ORDER.filter((key) => key in details), ...Object.keys(details).filter((key) => !DETAILS_ORDER.includes(key))].map((key) => [key, details[key]]));

export const dateFields = (start, lastDay) => ({ startDate: isoDay(start), endDate: isoDay(lastDay) });

export const meetingFrom = (previousReview, extras) => {
  const carried = attendeesFrom(previousReview?.details?.attendees);
  return {
    productOwner: previousReview?.details?.productOwner || extras.meeting?.productOwner || "",
    attendees: blank(carried) ? attendeesLine([extras.meeting?.attendees ?? []].flat()) : carried,
    to: previousReview?.email?.to || extras.meeting?.to || "",
    cc: previousReview?.email?.cc || extras.meeting?.cc || "",
  };
};

export const meetingDetails = (meeting) => ({ productOwner: meeting.productOwner, attendees: meeting.attendees, recordingUrl: "" });
export const emailHeader = (meeting) => ({ subject: "", to: meeting.to, cc: meeting.cc });

// An outcome is done, partial or missed. Suggested is how a goal starts.
export const hasOutcome = (goal) => Boolean(goal?.status) && goal.status !== "suggested";

// The recording link lives in `details`. `inspect` also reads the top level, where a site not yet migrated still keeps it.
export const recordingUrlOf = (review) => review?.details?.recordingUrl || review?.recordingUrl;

export function meetingSigns(review) {
  if (!review) return [];
  return [
    recordingUrlOf(review) ? "a recording link" : null,
    Object.values(review.retro ?? {}).some((column) => !blank(column)) ? "retro entries" : null,
    (review.goals ?? []).some(hasOutcome) ? "goal outcomes" : null,
  ].filter(Boolean);
}

// The dates of a Sprint and the one after it. The starter's end date is the Sprint's last day.
// GitHub's duration ends on the next Sprint's start. Azure DevOps reports an inclusive finish day,
// often a Friday, and the next Sprint starts on the next weekday.
export function sprintDates(cache, start) {
  const duration = Number(cache.iteration?.duration_days) || 14;
  if (cache.provider !== "azure_devops") {
    const nextStart = addDays(start, duration);
    return { lastDay: addDays(nextStart, -1), nextStart, cadence: duration };
  }
  const lastDay = dayOf(cache.iteration?.end_date) ?? addDays(start, duration - 1);
  const nextStart = nextWeekday(lastDay);
  return { lastDay, nextStart, cadence: daysBetween(start, nextStart) };
}

const brokenDetails = new WeakSet();

// Sets one Sprint Details field, making the group when the file has none. A `details` that is not a group is left alone.
export function setDetail(doc, key, value, label) {
  if (doc.details == null) doc.details = {};
  if (!isObject(doc.details)) {
    if (!brokenDetails.has(doc)) note(`${label} has a "details" field that is not a group, so its Sprint Details were left as they are.`);
    brokenDetails.add(doc);
    return false;
  }
  doc.details = orderedDetails({ ...doc.details, [key]: value });
  return true;
}

// Fills the Sprint Details fields and the References the document leaves blank. Existing values are people's.
export function fillDetails(doc, details, references, label) {
  for (const [key, value] of Object.entries(details)) {
    if (!blank(value) && blank(doc.details?.[key])) setDetail(doc, key, value, label);
  }
  if (!blank(references) && blank(doc.references)) doc.references = references;
}
