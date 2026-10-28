// Writes review N and forecast N+1 from the cache and the extras, carrying the previous documents forward.

import { join } from "node:path";
import {
  WEEKDAY_NAMES,
  addDays,
  clean,
  collectNotes,
  dayOf,
  fail,
  isWeekend,
  isoDay,
  list,
  nextWeekday,
  note,
  readIfExists,
  toNumber,
  today,
  weekdayOf,
  weekdaysIn,
  wholeNumberFrom,
  writeJson,
} from "./common.mjs";
import { fill } from "./fill.mjs";
import { holidaysFrom, goalFrom, referencesFrom, warnAboutOldExtras } from "./extras.mjs";
import { docPaths, latestBefore, requireSite } from "./files.mjs";
import { migrateSite } from "./migrate-site.mjs";
import { refreshRows } from "./refresh.mjs";
import { forecastLine, reviewLine } from "./report.mjs";
import { readCache, readExtras } from "./input.mjs";
import {
  CARD_IDS,
  FIXED_IDS,
  FORECAST_IDS,
  REVIEW_IDS,
  applyToggles,
  carrySections,
  cardLabels,
  defaultForecastSections,
  defaultReviewSections,
  insertCustom,
  previousTools,
  snapshotKey,
} from "./sections.mjs";
import { UNFINISHED, committedMatcher, firstBacklog, isPullRequest, keyOf, makeStatusOf, plainTitle, points, rowFrom, rowNotes, sortRows } from "./rows.mjs";
import {
  dateFields,
  emailHeader,
  fillDetails,
  meetingDetails,
  meetingFrom,
  meetingSigns,
  orderedDetails,
  sprintDates,
} from "./details.mjs";

// Reads and checks the inputs. Nothing is migrated or written until they are sound.
function readInputs({ root, cache: cachePath, extras: extrasPath, sprint: requested, dry = false, today: todayIs = today() }) {
  requireSite(root);
  const cache = readCache(cachePath);
  const extras = extrasPath ? readExtras(extrasPath) : {};
  const held = cache.iteration?.number == null ? undefined : wholeNumberFrom(cache.iteration.number, "iteration.number in the cache");
  const sprint = requested ?? held ?? fail("--sprint is required.");
  if (held !== undefined && held !== sprint) {
    fail(`The cache holds ${cache.iteration.title || `Sprint ${held}`}, not Sprint ${sprint}. Fetch Sprint ${sprint} into the cache first.`);
  }
  const start = dayOf(cache.iteration?.start_date) ?? fail("The cache has no iteration.start_date.");
  const { lastDay, nextStart, cadence } = sprintDates(cache, start);
  const nextLast = addDays(lastDay, cadence);
  const provider = cache.provider === "azure_devops" ? "azure_devops" : "github";
  return { root, dry, today: todayIs, cache, extras, sprint, start, lastDay, nextStart, nextLast, provider };
}

// The newest earlier review, which the new documents take their layout and meeting details from.
function previousReviewFor(site, sprint, extras) {
  const dir = join(site, "content/sprint-review");
  let previous = latestBefore(dir, sprint);
  const newest = previous?.number;
  // A --simple review holds only the backlog; a full run carries from the last full one.
  const trimmed = (doc) => (doc?.sections ?? []).every((section) => section?._template === "backlog");
  while (!extras.simple && previous && trimmed(previous.doc)) {
    const earlier = latestBefore(dir, previous.number);
    if (!earlier) break;
    const { productOwner, attendees } = previous.doc.details ?? {};
    previous = { ...earlier, doc: { ...earlier.doc, details: { ...earlier.doc.details, productOwner, attendees }, email: previous.doc.email } };
  }
  if (previous && newest !== previous.number) note(`Review ${newest} holds only the backlog (a --simple run), so the layout carried forward from review ${previous.number}.`);
  else if (previous && previous.number !== sprint - 1) note(`There is no review ${sprint - 1}, so the script carried forward from review ${previous.number}.`);
  return previous;
}

// How many of a Sprint's weekdays a dated holiday falls on. A holiday on a weekend, or one given as text, takes none off.
const weekdayHolidaysIn = (holidays, first, last) => holidays.filter((holiday) => holiday.date && holiday.date >= first && holiday.date <= last && !isWeekend(holiday.date)).length;

// Everything both documents are built from, worked out once.
function planFrom(site, input) {
  const { cache, extras, sprint, start, lastDay, nextStart, nextLast, provider } = input;
  const statusOf = makeStatusOf(extras.statusMap);
  const settings = readIfExists(join(site, "content/settings/settings.json"));
  warnAboutOldExtras(extras);
  const fixedOff = FIXED_IDS.filter((id) => extras.sections?.[id] === false);
  if (fixedOff.length) note(`The site always shows Sprint Details, the Retrospective and References, so the profile switch for ${fixedOff.join(", ")} has no effect. Empty parts drop from the copied email by themselves.`);

  const here = docPaths(site, sprint);
  const next = docPaths(site, sprint + 1);
  const previousReview = previousReviewFor(site, sprint, extras);
  const forecastThisSprint = readIfExists(here.forecast);
  const existingReview = readIfExists(here.review);
  const previousForecast = forecastThisSprint ?? latestBefore(join(site, "content/sprint-forecast"), sprint + 1)?.doc ?? null;
  // review.committed lists the previous HTML forecast's items, by link or, for items without one, by title.
  const plannedRows =
    firstBacklog(forecastThisSprint)?.items ??
    (extras.review?.committed ?? []).map((ref) => (/^https?:\/\//.test(ref) ? { url: ref } : { title: ref }));
  const planned = committedMatcher(plannedRows);
  const meeting = meetingFrom(previousReview?.doc, extras);

  // Pull requests are not backlog items; the HTML email leaves them out too.
  const isItem = (item) => !isPullRequest(item);
  const items = (cache.items ?? []).filter(isItem);
  const prs = (cache.items ?? []).length - items.length;
  if (prs) note(`${prs} pull request(s) on the board's Sprint ${sprint} are left out of the backlog, as in the HTML email.`);
  const nextItems = (cache.next_sprint_items ?? []).filter(isItem);
  const readyItems = (cache.ready_backlog_items ?? []).filter(isItem);
  const nextKeys = new Set(nextItems.map(keyOf));
  const reviewRows = sortRows(
    items.map((item) => rowFrom(item, statusOf, provider, { bonus: planned ? !planned(item) : false, movedTo: nextKeys.has(keyOf(item)) ? sprint + 1 : undefined }))
  );
  // An id alone can repeat across repos on one board, so a link is the safer key.
  const topUp = (extras.forecast?.addFromReady ?? [])
    .map((ref) => {
      const matches = readyItems.filter((item) => item.url === ref || String(item.id) === String(ref));
      if (matches.length !== 1) note(`addFromReady "${ref}" matched ${matches.length} ready items, so it was ${matches.length ? "not added; use the item's link" : "not added"}.`);
      return matches.length === 1 ? matches[0] : null;
    })
    .filter(Boolean);
  const forecastItems = nextItems.length
    ? [...nextItems, ...topUp.filter((item) => !nextItems.some((n) => keyOf(n) === keyOf(item)))]
    : [...items.filter((item) => UNFINISHED.has(statusOf(item.status).status)), ...topUp];
  // After Planning the board moves a carried item out of Sprint N, so the review's own rows count too.
  const thisSprintKeys = new Set([...items.map(keyOf), ...(firstBacklog(existingReview)?.items ?? []).map(keyOf)]);
  const forecastRows = sortRows(forecastItems.map((item) => rowFrom(item, statusOf, provider, { origin: thisSprintKeys.has(keyOf(item)) ? "carryOver" : "new" })));

  const reviewHolidays = holidaysFrom(extras.review?.publicHolidays);
  const forecastHolidays = holidaysFrom(extras.forecast?.publicHolidays);
  const reviewHolidayHits = weekdayHolidaysIn(reviewHolidays, start, lastDay);
  const forecastHolidayHits = weekdayHolidaysIn(forecastHolidays, nextStart, nextLast);
  if (forecastHolidays.some((holiday) => !holiday.date) && toNumber(extras.forecast?.workingDays) == null) {
    note("A public holiday was given as text, so forecast working days are not reduced for it. Send { date, name } or set forecast.workingDays.");
  }
  const reviewWorkingDays = toNumber(extras.review?.workingDays) ?? (Number(cache.iteration?.working_days) || Math.max(0, weekdaysIn(start, lastDay) - reviewHolidayHits));
  const forecastWorkingDays = toNumber(extras.forecast?.workingDays) ?? Math.max(0, weekdaysIn(nextStart, nextLast) - forecastHolidayHits);
  const portalUrl = settings?.boardUrl || cache.context?.portal_url;
  const reviewDateInput = dayOf(extras.forecast?.reviewDate);
  // An Azure DevOps Sprint ends on its finish day and the review is held on the next weekday.
  const reviewDate = reviewDateInput ?? (provider === "azure_devops" ? nextWeekday(nextLast) : undefined);

  const unpriced = plannedRows.filter((row) => row.estimate == null && !(cache.items ?? []).some((item) => keyOf(item) === keyOf(row) && typeof item.effort === "number"));
  const plannedPoints = plannedRows.length
    ? plannedRows.reduce((sum, row) => sum + (row.estimate ?? (cache.items ?? []).find((item) => keyOf(item) === keyOf(row))?.effort ?? 0), 0)
    : null;
  const doneRows = reviewRows.filter((row) => row.status === "done");
  const velocityOn = !extras.simple && extras.sections?.recent_velocity !== false;
  const tools = previousTools(previousReview?.doc?.sections);
  const computed = {
    sprint,
    snapshot: {
      "open items": cache.total_open_item_count ?? null,
      committed: forecastRows.length ? points(forecastRows) : null,
      "backlog ready": cache.ready_backlog_items ? readyItems.length : null,
    },
    current: { committed: plannedPoints, delivered: points(doneRows), workingDays: reviewWorkingDays },
    aiTools: (cache.team ?? [])
      .map((member) => member.name || member.login)
      .filter(Boolean)
      .map((member) => ({ member, tools: tools.get(member.toLowerCase()) ?? "" })),
    team: (cache.team ?? [])
      .filter((member) => member.name || member.login)
      .map((member) =>
        clean({
          name: member.name || member.login,
          handle: provider === "github" ? member.login : "",
          avatar: member.avatar_url,
          availability: `${forecastWorkingDays} day${forecastWorkingDays === 1 ? "" : "s"}`,
        })
      ),
  };
  const given = (id) => Object.keys(extras.review?.snapshot ?? {}).some((key) => snapshotKey(key) === CARD_IDS[id]);
  const labels = cardLabels(sprint);
  if (readyItems.length >= 100 && !given("backlog_ready")) note(`${labels[CARD_IDS.backlog_ready]} shows 100, the most GitHub reads. Send review.snapshot.backlog_ready for the true count.`);
  if (computed.snapshot["open items"] == null && !given("open_items")) note(`The cache has no open item count, so the snapshot shows no ${labels[CARD_IDS.open_items]} figure.`);

  const reviewDetails = { workingDays: reviewWorkingDays, publicHolidays: reviewHolidays.map((h) => h.label) };
  const forecastDetails = {
    workingDays: forecastWorkingDays,
    publicHolidays: forecastHolidays.map((h) => h.label),
    capacity: extras.forecast?.capacity,
    reviewDate: reviewDate ? isoDay(reviewDate) : undefined,
  };
  const reviewReferences = referencesFrom(previousReview?.doc?.references, extras, portalUrl);
  const forecastReferences = referencesFrom(previousForecast?.references, extras, portalUrl);

  return {
    ...input,
    site,
    here,
    next,
    previousReview,
    previousForecast,
    forecastThisSprint,
    existingReview,
    planned,
    meeting,
    items,
    nextItems,
    cache,
    reviewRows,
    forecastRows,
    unpriced,
    doneRows,
    velocityOn,
    computed,
    reviewDetails,
    forecastDetails,
    reviewReferences,
    forecastReferences,
  };
}

// Returns what it did, as data: the action, the Sprint and the counts or changes behind it.
function writeReview(plan) {
  const { dry, extras, sprint, start, lastDay, here, previousReview, forecastThisSprint, existingReview, planned, meeting, reviewRows, unpriced, doneRows, velocityOn, computed, reviewDetails, reviewReferences } = plan;
  const save = (path, doc) => (dry ? null : writeJson(path, doc));

  if (!existingReview) {
    const base = previousReview ? carrySections(previousReview.doc.sections, reviewRows, { sprint }) : defaultReviewSections(extras, reviewRows, sprint);
    const sections = applyToggles(insertCustom(base, extras.simple ? [] : extras.custom_sections, "review", REVIEW_IDS), extras, "review");
    const carried = forecastThisSprint?.goals?.length ? forecastThisSprint.goals.map((goal) => goalFrom({ title: goal.title, text: goal.text })) : list(extras.review?.goals).map(goalFrom);
    const doc = {
      number: sprint,
      details: orderedDetails({
        ...dateFields(start, lastDay),
        workingDays: reviewDetails.workingDays,
        ...(reviewDetails.publicHolidays.length ? { publicHolidays: reviewDetails.publicHolidays } : {}),
        ...meetingDetails(meeting),
      }),
      email: emailHeader(meeting),
      ...(reviewReferences.length ? { references: reviewReferences } : {}),
      goals: extras.sections?.sprint_goals === false ? [] : carried,
      sections: fill(sections, extras, "review", computed),
      retro: {},
    };
    save(here.review, doc);
    if (!planned) note(`No forecast ${sprint} with rows was found, so no review row is marked as bonus.`);
    if (unpriced.length) note(`${unpriced.length} planned row(s) have no estimate on the board, so Originally Committed counts them as 0 points.`);
    const pending = reviewRows.filter((row) => row.status === "pendingRelease");
    if (pending.length && velocityOn) note(`Delivered counts Done rows only (${points(doneRows)} points). ${pending.length} Pending Release row(s) (${points(pending)} points) are not counted. Change Delivered in Tina if your team counts them.`);
    rowNotes(reviewRows, `Review ${sprint}`);
    return { number: sprint, action: "write", items: reviewRows.length, points: points(reviewRows), donePoints: points(reviewRows, "done") };
  }

  const signs = meetingSigns(existingReview);
  if (signs.length) return { number: sprint, action: "keep", signs };
  const before = JSON.stringify(existingReview);
  const doneBefore = points(firstBacklog(existingReview)?.items ?? [], "done");
  const changes = refreshRows(existingReview, reviewRows, "review", { start, lastDay, number: sprint });
  // Delivered follows the table while it still matches it; a figure someone typed is left alone.
  const doneNow = points(firstBacklog(existingReview)?.items ?? [], "done");
  const current = (existingReview.sections ?? []).find((section) => section?._template === "velocity")?.items?.find((row) => row?.isCurrent && row.sprint === sprint);
  if (current && current.delivered === doneBefore && doneNow !== doneBefore) {
    current.delivered = doneNow;
    changes.push(`Sprint ${sprint} Delivered ${doneBefore} -> ${doneNow}`);
  }
  fillDetails(existingReview, reviewDetails, reviewReferences, `Review ${sprint}`);
  fill(existingReview.sections ?? [], extras, "review", computed, { onlyEmpty: true, carriedFrom: previousReview?.doc?.sections });
  const changed = JSON.stringify(existingReview) !== before;
  if (changed) save(here.review, existingReview);
  return { number: sprint, action: changed ? "refresh" : "check", changes, filled: changed && !changes.length };
}

function dateNotes({ provider, sprint, start, lastDay, nextStart, today: todayIs }) {
  if (provider === "azure_devops" && nextStart !== addDays(lastDay, 1)) {
    note(`Sprint ${sprint} ends on ${lastDay}, a ${WEEKDAY_NAMES[weekdayOf(lastDay)]}, so Sprint ${sprint + 1} starts on the next weekday, ${nextStart}.`);
  }
  if (start > todayIs) note(`Sprint ${sprint} has not started yet (it starts ${start}), so review ${sprint} shows the plan.`);
  else if (todayIs <= lastDay) note(`Sprint ${sprint} runs until ${lastDay}, so its backlog statuses and points can still change. Run again before the meeting to refresh the backlog.`);
}

function writeForecast(plan) {
  const { dry, cache, extras, sprint, nextStart, nextLast, next, previousForecast, meeting, nextItems, forecastRows, computed, forecastDetails, forecastReferences } = plan;
  const save = (path, doc) => (dry ? null : writeJson(path, doc));
  const existingForecast = readIfExists(next.forecast);

  if (!existingForecast) {
    const base = previousForecast ? carrySections(previousForecast.sections, forecastRows, { sprint }) : defaultForecastSections(extras, forecastRows);
    const sections = applyToggles(insertCustom(base, extras.custom_sections, "forecast", FORECAST_IDS), extras, "forecast");
    const goals = extras.sections?.forecast_sprint_goals === false ? [] : list(extras.forecast?.goals).map(goalFrom);
    const doc = {
      number: sprint + 1,
      details: orderedDetails({
        ...dateFields(nextStart, nextLast),
        workingDays: forecastDetails.workingDays,
        ...(forecastDetails.publicHolidays.length ? { publicHolidays: forecastDetails.publicHolidays } : {}),
        ...clean({ capacity: forecastDetails.capacity, reviewDate: forecastDetails.reviewDate }),
        ...meetingDetails(meeting),
      }),
      email: emailHeader(meeting),
      ...(forecastReferences.length ? { references: forecastReferences } : {}),
      goals,
      scopeNote: previousForecast?.scopeNote ?? "",
      sections: fill(sections, extras, "forecast", computed),
    };
    save(next.forecast, doc);
    if (!nextItems.length) note(`The board has nothing in Sprint ${sprint + 1} yet, so forecast ${sprint + 1} holds Sprint ${sprint}'s unfinished items. Run again after Sprint Planning to take the board's plan.`);
    if (goals.length) note(`Forecast ${sprint + 1}'s goals are suggestions. Confirm or replace them at Sprint Planning.`);
    if (!forecastDetails.capacity) note(`Forecast ${sprint + 1} has no capacity. Set it in Tina or send forecast.capacity.`);
    rowNotes(forecastRows, `Forecast ${sprint + 1}`);
    return { number: sprint + 1, action: "write", items: forecastRows.length, points: points(forecastRows), from: nextItems.length ? "board" : "unfinished" };
  }

  const before = JSON.stringify(existingForecast);
  const changes = [];
  if (nextItems.length) {
    // After Sprint Planning the board is the plan, so the forecast backlog takes the board's rows.
    const known = [...(cache.items ?? []), ...(cache.next_sprint_items ?? []), ...(cache.ready_backlog_items ?? [])];
    const knownTitles = new Set(known.map((item) => plainTitle(item.title)));
    const knownLinks = new Set(known.map((item) => item.url).filter(Boolean));
    changes.push(...refreshRows(existingForecast, forecastRows, "forecast", { number: sprint + 1, knownTitles, knownLinks }));
  }
  fillDetails(existingForecast, forecastDetails, forecastReferences, `Forecast ${sprint + 1}`);
  fill(existingForecast.sections ?? [], extras, "forecast", computed, { onlyEmpty: true, carriedFrom: previousForecast?.sections });
  const changed = JSON.stringify(existingForecast) !== before;
  if (changed) save(next.forecast, existingForecast);
  if (!nextItems.length) return { number: sprint + 1, action: changed ? "fill" : "keep" };
  return { number: sprint + 1, action: changed ? "refresh" : "check", changes, filled: changed && !changes.length };
}

// Adds each line to `lines` as its step finishes, so a run that fails part way still has the lines it reached.
async function run(options, lines) {
  const input = readInputs(options);
  if (input.dry) lines.push("Dry run: nothing is written.");
  const { site, cleanup, report: migrations, lines: migrated } = await migrateSite(input.root, input.dry);
  lines.push(...migrated);
  try {
    const plan = planFrom(site, input);
    const review = writeReview(plan);
    lines.push(reviewLine(review, input.dry));
    dateNotes(plan);
    const forecast = writeForecast(plan);
    lines.push(forecastLine(forecast, input.dry));
    return { dry: input.dry, migrations, review, forecast };
  } finally {
    cleanup();
  }
}

// Writes the documents and returns a report of the run: `dry`, `migrations` (the migration report), `review` and
// `forecast` (what was done to each document, as data), `notes`, and `lines`, which is exactly what the CLI prints.
// Options: root, cache, extras, sprint, dry, and today (a YYYY-MM-DD day, for tests; defaults to the machine's).
// A failed run rejects with an error whose `lines` are those of the steps done before it.
export async function writeSprint(options) {
  const lines = [];
  try {
    const { value, notes } = await collectNotes(() => run(options, lines));
    return { ...value, notes, lines: [...lines, ...notes.map((message) => `NOTE: ${message}`)] };
  } catch (error) {
    // NOTE: [16 Oct 2026] EK - A real run can fail after it migrated files or wrote the review, so the lines go
    // with the error and the CLI prints them. Without them the files change with no word on stdout.
    if (error && typeof error === "object") error.lines = lines;
    throw error;
  }
}
