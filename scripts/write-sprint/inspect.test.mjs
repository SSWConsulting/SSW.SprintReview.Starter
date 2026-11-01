// Tests of `write-sprint.mjs inspect`, and of the pieces the writer shares with the starter's migrations.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";
import { cleanUp, makeSite, mainSamples, oldShapeSprints, previousSprints, readSite, repoRoot, run, scratch, snapshot } from "./helpers.mjs";
import { attendeesLine } from "./markdown.mjs";
import { SAMPLE_TEAM_NAME } from "./inspect.mjs";
import { migrate } from "../migrations/003-sprint-details-group.mjs";

const here = dirname(fileURLToPath(import.meta.url));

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
    assert.deepEqual(Object.keys(report), ["root", "inputFormats", "commands", "extras", "teamName", "reviews", "forecasts", "samples", "migrations", "newestReview", "problems", "lines"]);
    assert.equal(report.root, realpathSync(site));
    assert.deepEqual(report.inputFormats, [1]);
    assert.deepEqual(report.extras, ["format", "statusMap", "sections", "simple", "meeting", "references", "custom_sections", "figures", "tables", "review", "forecast"]);
    assert.equal(report.teamName, "Example Team");
    assert.deepEqual(report.reviews, [8]);
    assert.deepEqual(report.forecasts, [9]);
    assert.deepEqual(report.samples, { settings: false, files: [] });
    assert.deepEqual(report.migrations.names, ["001-retro-rich-text", "002-figures-body", "003-sprint-details-group"]);
    assert.deepEqual(report.migrations.changed, ["content/sprint-review/sprint-8.json", "content/sprint-forecast/sprint-9.json"]);
    assert.deepEqual(report.migrations.left, []);
    assert.deepEqual(report.migrations.files.map((file) => file.path), report.migrations.changed);
    assert.equal(report.migrations.files[0].changes.at(-1).migration, "003-sprint-details-group");
    assert.deepEqual(report.newestReview, { number: 8, meetingLooksDone: true, signs: ["a recording link", "retro entries", "goal outcomes"] });
    assert.deepEqual(report.problems, []);
    assert.deepEqual(snapshot(site), before);
  });

  it("lists every top-level extras field the writer's code reads", () => {
    const sources = [join(repoRoot, "scripts/write-sprint.mjs"), ...readdirSync(join(here, ".")).filter((name) => name.endsWith(".mjs") && !name.endsWith(".test.mjs")).map((name) => join(here, name))];
    const read = new Set(sources.flatMap((path) => [...readFileSync(path, "utf8").matchAll(/\bextras\??\.([A-Za-z_]+)\b/g)].map((match) => match[1])));
    // "extras.json" and "extras.mjs" are file names, not fields.
    ["json", "mjs"].forEach((name) => read.delete(name));
    const listed = inspect(makeSite()).extras;
    assert.deepEqual([...read].filter((field) => !listed.includes(field)), []);
    assert.ok(listed.includes("format"));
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

  it("lists the starter's sample files that are in place, and its sample settings", () => {
    const site = makeSite(mainSamples);
    const settings = readSite(site, "content/settings/settings.json");
    assert.deepEqual(inspect(site).samples, { settings: false, files: ["content/sprint-review/sprint-12.json", "content/sprint-forecast/sprint-13.json"] });
    writeFileSync(join(site, "content/settings/settings.json"), JSON.stringify({ ...settings, teamName: SAMPLE_TEAM_NAME }));
    const report = inspect(site);
    assert.equal(report.samples.settings, true);
    assert.ok(
      report.lines.includes(
        "SAMPLES IN PLACE: Settings still hold the starter's sample team; the starter's sample files are still in content/ (content/sprint-review/sprint-12.json, content/sprint-forecast/sprint-13.json)."
      )
    );
  });

  it("lists only the sample file that is still there", () => {
    const site = makeSite({ "main-samples/sprint-forecast/sprint-13.json": "content/sprint-forecast/sprint-13.json" });
    assert.deepEqual(inspect(site).samples.files, ["content/sprint-forecast/sprint-13.json"]);
  });

  it("does not list a Sprint 12 review or a Sprint 13 forecast that is the team's own", () => {
    const site = makeSite();
    const save = (path, doc) => {
      mkdirSync(dirname(join(site, path)), { recursive: true });
      writeFileSync(join(site, path), JSON.stringify(doc));
    };
    save("content/sprint-review/sprint-12.json", { number: 12, details: { recordingUrl: "https://example.org/recordings/real" } });
    save("content/sprint-forecast/sprint-13.json", { number: 13, sections: [{ _template: "team", items: [{ handle: "priya" }] }] });
    assert.deepEqual(inspect(site).samples, { settings: false, files: [] });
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

  it("prints readable lines without --json, the same lines the JSON carries", () => {
    const site = makeSite(oldShapeSprints);
    const result = run(site, ["inspect"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.lines, inspect(site).lines);
    assert.ok(result.lines.includes("Reviews on disk: 8. Forecasts on disk: 9."));
    assert.ok(result.lines.some((line) => line.startsWith("2 saved file(s) are in an older shape")));
    assert.ok(result.lines.includes("Review 8 holds a recording link and retro entries and goal outcomes, so its meeting looks done."));
  });

  it("refuses a folder that is not a site", () => {
    const result = run(scratch(), ["inspect", "--json"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not a sprint review site/);
  });

  it("lists every file in this repo's content/ that is still the starter's sample", () => {
    const sampleFiles = (collection, isSample) =>
      readdirSync(join(repoRoot, "content", collection))
        .filter((name) => name.endsWith(".json"))
        .map((name) => `content/${collection}/${name}`)
        .filter((path) => isSample(JSON.parse(readFileSync(join(repoRoot, path), "utf8"))));
    // A sample is spotted by the example.com and example- values the starter writes in it, not by the markers inspect.mjs
    // tests, so changing a marker without updating inspect.mjs fails here. A team that replaced the samples has none.
    const sampleReview = (review) => String(review.details?.recordingUrl ?? review.recordingUrl).startsWith("https://example.com/");
    const sampleForecast = (forecast) => forecast.sections.some((section) => section._template === "team" && section.items.some((member) => String(member.handle).startsWith("example-")));
    const expected = [...sampleFiles("sprint-review", sampleReview), ...sampleFiles("sprint-forecast", sampleForecast)];
    assert.deepEqual(inspect(repoRoot).samples.files, expected);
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
