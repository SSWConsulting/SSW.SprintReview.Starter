// What a site holds, for a caller deciding what to run. Every check that reads the shape of a Sprint file lives here.

import { join } from "node:path";
import { loadMigrations, runMigrations } from "../migrate.mjs";
import { COMMANDS } from "./commands.mjs";
import { list, readIfExists } from "./common.mjs";
import { docFile, docPaths, requireSite, sprintNumbers } from "./files.mjs";
import { EXTRAS_FIELDS, INPUT_FORMATS } from "./input.mjs";
import { leftLines } from "./migrate-site.mjs";
import { meetingSigns, recordingUrlOf } from "./details.mjs";

// The starter's sample content, which a team replaces when it sets a site up. Update these with content/ in the starter.
// A sample is known by what it carries: the review by its recording link, the forecast by a member of its team.
export const SAMPLE_TEAM_NAME = "SSW.ExampleApp";
export const SAMPLE_REVIEW = { number: 12, recordingUrl: "https://example.com/recordings/sprint-12" };
export const SAMPLE_FORECAST = { number: 13, teamHandle: "example-priya" };

const hasTeamHandle = (forecast, handle) =>
  list(forecast?.sections).some((section) => section?._template === "team" && list(section.items).some((member) => member?.handle === handle));

// Runs one check and records a failure as a problem, so one unreadable file does not hide the rest.
async function attempt(problems, what, run, fallback) {
  try {
    return await run();
  } catch (error) {
    problems.push(`${what}: ${error.message}`);
    return fallback;
  }
}

export async function inspectSite(root) {
  requireSite(root);
  const problems = [];
  const settings = await attempt(problems, "content/settings/settings.json", () => readIfExists(join(root, "content/settings/settings.json")), null);
  const reviews = sprintNumbers(join(root, "content/sprint-review"));
  const forecasts = sprintNumbers(join(root, "content/sprint-forecast"));

  const sampleReview = reviews.includes(SAMPLE_REVIEW.number)
    ? await attempt(problems, docFile("review", SAMPLE_REVIEW.number), () => readIfExists(docPaths(root, SAMPLE_REVIEW.number).review), null)
    : null;
  const sampleForecast = forecasts.includes(SAMPLE_FORECAST.number)
    ? await attempt(problems, docFile("forecast", SAMPLE_FORECAST.number), () => readIfExists(docPaths(root, SAMPLE_FORECAST.number).forecast), null)
    : null;
  const samples = {
    settings: settings?.teamName === SAMPLE_TEAM_NAME,
    files: [
      recordingUrlOf(sampleReview) === SAMPLE_REVIEW.recordingUrl && docFile("review", SAMPLE_REVIEW.number),
      hasTeamHandle(sampleForecast, SAMPLE_FORECAST.teamHandle) && docFile("forecast", SAMPLE_FORECAST.number),
    ].filter(Boolean),
  };

  const report = await attempt(problems, "migrations", async () => runMigrations(root, { dryRun: true, migrations: await loadMigrations() }), null);
  const migrations = {
    names: report?.migrations ?? [],
    changed: report?.changed ?? [],
    left: report ? leftLines(report) : [],
    files: report?.files ?? [],
  };

  const latest = reviews.at(-1);
  const newestReview =
    latest == null
      ? null
      : await attempt(
          problems,
          `content/sprint-review/sprint-${latest}.json`,
          () => {
            const signs = meetingSigns(readIfExists(docPaths(root, latest).review));
            return { number: latest, meetingLooksDone: signs.length > 0, signs };
          },
          null
        );

  const result = { root, inputFormats: INPUT_FORMATS, commands: COMMANDS, extras: EXTRAS_FIELDS, teamName: settings?.teamName ?? null, reviews, forecasts, samples, migrations, newestReview, problems };
  return { ...result, lines: inspectLines(result) };
}

export function inspectLines(result) {
  const lines = [`Site: ${result.teamName ?? "(no team name)"} (${result.root})`];
  lines.push(`Reviews on disk: ${result.reviews.join(", ") || "none"}. Forecasts on disk: ${result.forecasts.join(", ") || "none"}.`);
  const { files } = result.samples;
  const sample = [result.samples.settings && "Settings still hold the starter's sample team", files.length && `the starter's sample files are still in content/ (${files.join(", ")})`].filter(Boolean);
  if (sample.length) lines.push(`SAMPLES IN PLACE: ${sample.join("; ")}.`);
  const { changed, left } = result.migrations;
  if (changed.length) lines.push(`${changed.length} saved file(s) are in an older shape (${changed.join(", ")}). write runs the starter's migrations first.`);
  left.forEach((line) => lines.push(`The starter's migrations leave ${line}`));
  const review = result.newestReview;
  if (review) lines.push(`Review ${review.number} ${review.meetingLooksDone ? `holds ${review.signs.join(" and ")}, so its meeting looks done` : "has no meeting notes yet"}.`);
  result.problems.forEach((problem) => lines.push(`PROBLEM: ${problem}`));
  return lines;
}
