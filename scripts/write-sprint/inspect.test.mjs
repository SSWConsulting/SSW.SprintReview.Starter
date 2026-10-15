// Tests of `write-sprint.mjs inspect`, and of the pieces the writer shares with the starter's migrations.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { cleanUp, makeSite, oldShapeSprints, previousSprints, readSite, repoRoot, run, scratch, snapshot } from "./helpers.mjs";
import { attendeesLine } from "./markdown.mjs";
import { SAMPLE_REVIEW, SAMPLE_TEAM_NAME } from "./inspect.mjs";
import { migrate } from "../migrations/003-sprint-details-group.mjs";

after(cleanUp);

const inspect = (site) => {
  const result = run(site, ["inspect", "--json"]);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};

describe("inspect --json", () => {
  it("reports the Sprints on disk, the older shapes and the newest review's meeting signs", () => {
    const site = makeSite(oldShapeSprints);
    const before = snapshot(site);
    const report = inspect(site);
    assert.deepEqual(Object.keys(report), ["root", "inputFormats", "teamName", "reviews", "forecasts", "samples", "migrations", "newestReview", "problems"]);
    assert.equal(report.root, realpathSync(site));
    assert.deepEqual(report.inputFormats, [1]);
    assert.equal(report.teamName, "Example Team");
    assert.deepEqual(report.reviews, [8]);
    assert.deepEqual(report.forecasts, [9]);
    assert.deepEqual(report.samples, { settings: false, files: false });
    assert.deepEqual(report.migrations.names, ["001-retro-rich-text", "002-figures-body", "003-sprint-details-group"]);
    assert.deepEqual(report.migrations.changed, ["content/sprint-review/sprint-8.json", "content/sprint-forecast/sprint-9.json"]);
    assert.deepEqual(report.migrations.left, []);
    assert.deepEqual(report.migrations.files.map((file) => file.path), report.migrations.changed);
    assert.equal(report.migrations.files[0].changes.at(-1).migration, "003-sprint-details-group");
    assert.deepEqual(report.newestReview, { number: 8, meetingLooksDone: true, signs: ["a recording link", "retro entries", "goal outcomes"] });
    assert.deepEqual(report.problems, []);
    assert.deepEqual(snapshot(site), before);
  });

  it("reads the newest review in the shape it is in, and says when its meeting has not happened", () => {
    const site = makeSite(previousSprints);
    assert.equal(inspect(site).newestReview.meetingLooksDone, true);
    const review = readSite(site, "content/sprint-review/sprint-8.json");
    review.details.recordingUrl = "";
    review.retro = {};
    review.goals = [{ status: "suggested", text: "A goal" }];
    writeFileSync(join(site, "content/sprint-review/sprint-8.json"), JSON.stringify(review));
    assert.deepEqual(inspect(site).newestReview, { number: 8, meetingLooksDone: false, signs: [] });
  });

  it("reports a site with no Sprints", () => {
    const report = inspect(makeSite());
    assert.deepEqual([report.reviews, report.forecasts, report.newestReview], [[], [], null]);
    assert.deepEqual(report.migrations.changed, []);
  });

  it("reports the starter's sample settings and files while they are in place", () => {
    const site = makeSite();
    const settings = readSite(site, "content/settings/settings.json");
    writeFileSync(join(site, "content/settings/settings.json"), JSON.stringify({ ...settings, teamName: SAMPLE_TEAM_NAME }));
    assert.deepEqual(inspect(site).samples, { settings: true, files: false });
    const path = join(site, `content/sprint-review/sprint-${SAMPLE_REVIEW.number}.json`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ number: SAMPLE_REVIEW.number, details: { recordingUrl: SAMPLE_REVIEW.recordingUrl } }));
    assert.deepEqual(inspect(site).samples, { settings: true, files: true });
  });

  it("keeps working when one file is unreadable, and lists it as a problem", () => {
    const site = makeSite(previousSprints);
    writeFileSync(join(site, "content/sprint-review/sprint-9.json"), "{ not json");
    const report = inspect(site);
    assert.deepEqual(report.reviews, [8, 9]);
    assert.equal(report.newestReview, null);
    assert.equal(report.problems.length, 2);
    assert.match(report.problems.join("\n"), /sprint-9\.json/);
  });

  it("prints readable lines without --json", () => {
    const result = run(makeSite(oldShapeSprints), ["inspect"]);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.lines.includes("Reviews on disk: 8. Forecasts on disk: 9."));
    assert.ok(result.lines.some((line) => line.startsWith("2 saved file(s) are in an older shape")));
    assert.ok(result.lines.includes("Review 8 holds a recording link and retro entries and goal outcomes, so its meeting looks done."));
  });

  it("refuses a folder that is not a site", () => {
    const result = run(scratch(), ["inspect", "--json"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not a sprint review site/);
  });

  it("recognises the starter's own samples while this repo still holds them", (t) => {
    const sample = join(repoRoot, "content/sprint-review/sprint-12.json");
    if (!existsSync(sample) || !String(readSite(repoRoot, "content/sprint-review/sprint-12.json").details?.recordingUrl).startsWith("https://example.com/")) {
      return t.skip("this site has replaced the starter's samples");
    }
    assert.deepEqual(inspect(repoRoot).samples, { settings: true, files: true });
  });
});

describe("the pieces shared with the migrations", () => {
  it("writes attendees the way migration 003 does", () => {
    const names = [["Sam Lee", "Priya   Nair"], ["Sam *Lee*", "a_b <T>", "https://example.com/a_b"], ["1. Zed"], ["# Heading"], ["", "  ", "Only one"], []];
    for (const list of names) {
      const document = { attendees: list };
      migrate(document);
      assert.equal(attendeesLine(list), document.details?.attendees ?? "", JSON.stringify(list));
    }
  });

  it("keeps the migrate command's JSON report", () => {
    const result = spawnSync(process.execPath, [join(repoRoot, "scripts/migrate.mjs"), "--json", "--dry-run"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(Object.keys(report), ["migrations", "dryRun", "checked", "changed", "files"]);
    assert.equal(report.dryRun, true);
    assert.ok(report.migrations.includes("003-sprint-details-group"));
  });
});
