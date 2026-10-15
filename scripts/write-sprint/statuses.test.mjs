// Tests of `write-sprint.mjs statuses`, of the statuses against what a write does with them, and against the Tina schema.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { cleanUp, input, jsonFile, makeSite, readSite, repoRoot, run, scratch, sectionOf, snapshot, variant, write } from "./helpers.mjs";
import { STATUSES } from "./rows.mjs";
import { SITE_STATUSES, listStatuses } from "./statuses.mjs";

after(cleanUp);

const board = (names, statusMap) => jsonFile({ format: 1, board: names, ...(statusMap ? { statusMap } : {}) });
const placed = async (names, statusMap) => (await listStatuses(makeSite(), { board: board(names, statusMap) })).board;
const reported = (site, args, options) => {
  const result = run(site, ["statuses", ...args], options);
  assert.equal(result.status, 0, result.stderr);
  return result;
};

describe("statuses, on their own", () => {
  it("lists the nine in the writer's order, each with its label and what it means", () => {
    const site = makeSite();
    const before = snapshot(site);
    const report = JSON.parse(reported(site, ["--json"]).stdout);
    assert.deepEqual(Object.keys(report), ["statuses", "lines"]);
    assert.deepEqual(report.statuses.map((status) => status.id), STATUSES);
    assert.deepEqual(report.statuses.map((status) => status.label), ["Done", "Pending Release", "In Review", "In Progress", "Blocked", "Ready", "Backlog", "Needs Triage", "Won't Do"]);
    for (const status of report.statuses) {
      assert.deepEqual(Object.keys(status), ["id", "label", "meaning"]);
      assert.ok(status.meaning.endsWith("."), status.id);
    }
    assert.deepEqual(snapshot(site), before);
  });

  it("says that Done counts toward points done and the Delivered figure", () => {
    const done = SITE_STATUSES.find((status) => status.id === "done");
    assert.match(done.meaning, /points done/);
    assert.match(done.meaning, /Delivered/);
  });

  it("prints one line for each status without --json, the same lines the JSON carries", () => {
    const site = makeSite();
    const result = reported(site, []);
    assert.deepEqual(result.lines, JSON.parse(reported(site, ["--json"]).stdout).lines);
    assert.equal(result.lines.length, STATUSES.length + 1);
    assert.match(result.lines[1], /^done \(Done\): Finished\. /);
  });

  it("refuses a folder that is not a site", () => {
    const result = run(scratch(), ["statuses"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not a sprint review site/);
  });
});

describe("statuses --board", () => {
  it("places a board status the writer knows, and says the writer placed it", async () => {
    const result = await placed(["Done", "In progress", "Pending Release", "Backlog - Ready", "Won't Do"]);
    assert.deepEqual(result, [
      { name: "Done", status: "done", from: "writer" },
      { name: "In progress", status: "inProgress", from: "writer" },
      { name: "Pending Release", status: "pendingRelease", from: "writer" },
      { name: "Backlog - Ready", status: "ready", from: "writer" },
      { name: "Won't Do", status: "wontDo", from: "writer" },
    ]);
  });

  it("places a board status by the statusMap, however the two are spaced, cased or decorated", async () => {
    const result = await placed(["Ready  for QA \u{1F680}", "UAT", "Waiting-for_client"], { "ready for qa": "inReview", "\u{1F6A7} uat": "blocked", "WAITING FOR CLIENT": "backlog" });
    assert.deepEqual(result, [
      { name: "Ready  for QA \u{1F680}", status: "inReview", from: "statusMap" },
      { name: "UAT", status: "blocked", from: "statusMap" },
      { name: "Waiting-for_client", status: "backlog", from: "statusMap" },
    ]);
  });

  it("lets the statusMap overrule the writer's own words", async () => {
    assert.deepEqual(await placed(["Done"], { done: "wontDo" }), [{ name: "Done", status: "wontDo", from: "statusMap" }]);
  });

  it("gives a board status nothing neither knows as null, and says it needs an answer in extras.statusMap", async () => {
    const report = await listStatuses(makeSite(), { board: board(["UAT", "Done"]) });
    assert.deepEqual(report.board, [
      { name: "UAT", status: null, from: null },
      { name: "Done", status: "done", from: "writer" },
    ]);
    assert.deepEqual(report.lines.slice(-3), [
      "The board's statuses:",
      '"UAT" has no site status. It needs an answer in extras.statusMap.',
      '"Done" is done (Done), from the writer\'s own words.',
    ]);
    assert.deepEqual(Object.keys(report), ["statuses", "board", "lines"]);
  });

  it("names the statusMap in the line for a status it placed", async () => {
    const report = await listStatuses(makeSite(), { board: board(["UAT"], { uat: "inReview" }) });
    assert.equal(report.lines.at(-1), '"UAT" is inReview (In Review), from the statusMap.');
  });

  it("reads a board with no statuses", async () => {
    const report = await listStatuses(makeSite(), { board: board([]) });
    assert.deepEqual(report.board, []);
    assert.equal(report.lines.at(-1), "The board file lists no statuses.");
  });

  it("refuses a statusMap value that is not a site status, naming the ones that are", async () => {
    await assert.rejects(listStatuses(makeSite(), { board: board(["UAT"], { UAT: "testing" }) }), /statusMap sends "UAT" to "testing", which is not a site status\. The site statuses are: done, pendingRelease, inReview, inProgress, blocked, ready, backlog, needsTriage, wontDo\./);
    await assert.rejects(listStatuses(makeSite(), { board: board(["UAT"], { UAT: 3 }) }), /which is not a site status/);
  });

  it("refuses a board that is not a list of names, and a statusMap that is not an object", async () => {
    const site = makeSite();
    await assert.rejects(listStatuses(site, { board: jsonFile({ format: 1 }) }), /needs "board", a list of the board's status names\./);
    await assert.rejects(listStatuses(site, { board: board(["Done", 5]) }), /"board" must list status names as text, not 5\./);
    await assert.rejects(listStatuses(site, { board: board(["Done", " "]) }), /"board" must list status names as text/);
    await assert.rejects(listStatuses(site, { board: jsonFile({ format: 1, board: [], statusMap: ["Done"] }) }), /"statusMap" must be an object/);
  });

  it("checks the format the way the cache and the extras do", async () => {
    const site = makeSite();
    await assert.rejects(listStatuses(site, { board: jsonFile({ board: [] }) }), /input\.json has no "format" field\. Add "format": 1\./);
    await assert.rejects(listStatuses(site, { board: jsonFile({ format: 2, board: [] }) }), /input\.json is input format 2, and this writer reads format 1\. Merge the starter's latest changes into the site/);
    await assert.rejects(listStatuses(site, { board: join(scratch(), "none.json") }), /The board file .*none\.json not found\./);
  });

  it("agrees with a write about where each of the cache's board statuses goes", async () => {
    const site = makeSite();
    const cache = JSON.parse(readFileSync(input("cache.json"), "utf8"));
    // A pull request is left out of the backlog, so it has no row to compare.
    cache.items = cache.items.filter((item) => item.type !== "pull_request");
    const { statusMap } = JSON.parse(readFileSync(input("extras.json"), "utf8"));
    const names = [...new Set(cache.items.map((item) => item.status))];
    const { board: result } = await listStatuses(site, { board: board(names, statusMap) });
    await write(site);
    const rows = sectionOf(readSite(site, "content/sprint-review/sprint-9.json"), "Sprint Backlog").items;
    for (const item of cache.items) {
      const row = rows.find((each) => (item.url ? each.url === item.url : each.title === item.title));
      assert.equal(row.status, result.find((each) => each.name === item.status).status, item.title);
    }
  });
});

describe("statuses on the command line", () => {
  it("reads the board file from a path", () => {
    const result = reported(makeSite(), ["--board", board(["Done", "UAT"])]);
    assert.deepEqual(result.lines.slice(-3), ["The board's statuses:", '"Done" is done (Done), from the writer\'s own words.', '"UAT" has no site status. It needs an answer in extras.statusMap.']);
  });

  it("reads the board file from standard input when the value is -", () => {
    const stdin = JSON.stringify({ format: 1, board: ["Done", "UAT"], statusMap: { uat: "inReview" } });
    const report = JSON.parse(reported(makeSite(), ["--board", "-", "--json"], { stdin }).stdout);
    assert.deepEqual(report.board, [
      { name: "Done", status: "done", from: "writer" },
      { name: "UAT", status: "inReview", from: "statusMap" },
    ]);
    assert.equal(report.lines.at(-1), '"UAT" is inReview (In Review), from the statusMap.');
  });

  it("fails with ERROR on stderr for a bad statusMap, a missing format and bad JSON on standard input", () => {
    const site = makeSite();
    const badId = run(site, ["statuses", "--board", "-"], { stdin: JSON.stringify({ format: 1, board: [], statusMap: { UAT: "nope" } }) });
    assert.equal(badId.status, 1);
    assert.equal(badId.stdout, "");
    assert.match(badId.stderr, /^ERROR: Standard input: statusMap sends "UAT" to "nope", which is not a site status\. The site statuses are: done, /);
    assert.match(run(site, ["statuses", "--board", "-"], { stdin: JSON.stringify({ board: [] }) }).stderr, /^ERROR: Standard input has no "format" field/);
    assert.match(run(site, ["statuses", "--board", "-"], { stdin: JSON.stringify({ format: 2, board: [] }) }).stderr, /^ERROR: Standard input is input format 2, and this writer reads format 1\./);
    assert.match(run(site, ["statuses", "--board", "-"], { stdin: "{ nope" }).stderr, /^ERROR: Standard input is not valid JSON/);
  });
});

describe("what the meanings say, against a write", () => {
  // A cache with one item for each status, its estimate its place in the list, so the first (Done) is worth 1 point.
  const everyStatus = (edit = () => {}) =>
    variant("cache.json", (cache) => {
      cache.items = SITE_STATUSES.map((status, index) => ({
        id: String(200 + index),
        title: `Row ${status.id}`,
        url: `https://github.com/ExampleOrg/Example.Web/issues/${200 + index}`,
        type: "issue",
        status: status.label,
        effort: index + 1,
        assignees: [],
        labels_or_tags: [],
        repository_or_area: "ExampleOrg/Example.Web",
      }));
      cache.ready_backlog_items = [];
      edit(cache);
    });
  const unfinished = SITE_STATUSES.filter((status) => status.meaning.includes("Unfinished:")).map((status) => status.id);
  const rowsOf = (doc) => doc.sections.find((section) => section._template === "backlog").items;

  it("counts only Done toward points done and Delivered, and notes the Pending Release points left out", async () => {
    const site = makeSite();
    const report = await write(site, { cache: everyStatus() });
    assert.equal(report.review.donePoints, 1);
    const velocity = sectionOf(readSite(site, "content/sprint-review/sprint-9.json"), "Recent Velocity").items.find((row) => row.isCurrent);
    assert.equal(velocity.delivered, 1);
    assert.ok(report.notes.some((note) => /1 Pending Release row\(s\) \(2 points\) are not counted/.test(note)));
  });

  it("takes exactly the unfinished statuses into a new forecast when the board has nothing in the next Sprint", async () => {
    const site = makeSite();
    const report = await write(site, { cache: everyStatus() });
    assert.equal(report.forecast.from, "unfinished");
    const carried = rowsOf(readSite(site, "content/sprint-forecast/sprint-10.json")).map((row) => row.status);
    assert.deepEqual([...carried].sort(), [...unfinished].sort());
    assert.deepEqual(unfinished, ["pendingRelease", "inReview", "inProgress", "blocked", "ready", "backlog", "needsTriage"]);
  });

  it("marks exactly the unfinished statuses as moved when the board holds the item in the next Sprint", async () => {
    const site = makeSite();
    const cache = everyStatus((data) => (data.next_sprint_items = data.items.map((item) => ({ ...item }))));
    await write(site, { cache });
    const moved = rowsOf(readSite(site, "content/sprint-review/sprint-9.json")).filter((row) => row.movedTo === 10);
    assert.deepEqual(moved.map((row) => row.status).sort(), [...unfinished].sort());
  });
});

describe("the statuses and the Tina schema", () => {
  // The schema is TypeScript the writer cannot import, so this reads it as text and fails when the two disagree.
  const schemaStatuses = () => {
    const source = readFileSync(join(repoRoot, "tina/collections/shared.ts"), "utf8");
    const block = /export const STATUSES = \[([\s\S]*?)\n\];/.exec(source)?.[1] ?? "";
    return [...block.matchAll(/\{\s*value:\s*"(\w+)",\s*label:\s*"([^"]+)"\s*\}/g)].map((match) => ({ id: match[1], label: match[2] }));
  };

  it("agrees with STATUSES in tina/collections/shared.ts on each status's id, label and order", () => {
    const fromSchema = schemaStatuses();
    assert.ok(fromSchema.length > 0, "found no statuses in shared.ts, so this test reads it wrongly");
    assert.deepEqual(
      SITE_STATUSES.map(({ id, label }) => ({ id, label })),
      fromSchema,
      "STATUSES in tina/collections/shared.ts and the writer's statuses disagree. Update STATUSES in rows.mjs and the list in statuses.mjs, docs/write-sprint.md and this test with the schema."
    );
  });

  it("gives every status a label and a meaning", () => {
    for (const status of SITE_STATUSES) assert.ok(status.label && status.meaning.trim().length > 0, status.id);
  });
});
