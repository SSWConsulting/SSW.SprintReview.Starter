// Tests of `write-sprint.mjs call`: what it lists, what it writes into review N and forecast N+1 after a call, and the Tina schema it follows.

import assert from "node:assert/strict";
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { parseMDX } from "@tinacms/mdx";
import { GOAL_ORDER } from "./call-apply.mjs";
import { listCall, writeCall } from "./call.mjs";
import { CALL_FIELDS } from "./input.mjs";
import { GOAL_LABELS, RETRO_COLUMNS } from "./call-view.mjs";
import { cleanUp, jsonFile, makeSite, oldShapeSprints, previousSprints, readSite, resave, run, scratch, sectionOf, sectionTemplates, snapshot, tinaCollection, variant, write } from "./helpers.mjs";
import { keyOf, points, sortRows } from "./rows.mjs";

after(cleanUp);

const REVIEW = "content/sprint-review/sprint-9.json";
const FORECAST = "content/sprint-forecast/sprint-10.json";

// A site holding review 9 and forecast 10, as the writer leaves them.
async function sprintSite() {
  const site = makeSite(previousSprints);
  await write(site);
  return site;
}
// Changes a Sprint file the way a person's save in Tina would.
const edit = (site, file, change) => {
  const doc = readSite(site, file);
  change(doc);
  writeFileSync(join(site, file), `${JSON.stringify(doc, null, 2)}\n`);
};
const review = (site) => readSite(site, REVIEW);
const forecast = (site) => readSite(site, FORECAST);
const callFile = (parts, name = "call.json") => jsonFile({ format: 1, sprint: 9, ...parts }, name);
const call = (site, parts, options) => writeCall(site, { file: callFile(parts), ...options });
const ran = (site, args, options) => {
  const result = run(site, ["call", ...args], options);
  assert.equal(result.status, 0, result.stderr);
  return result;
};
const listed = (site, sprint = 9) => JSON.parse(ran(site, ["--sprint", String(sprint), "--json"]).stdout);

// What Tina shows for a retro column, read with the parser it uses for a rich-text field set to parser: markdown.
const FIELD = { type: "rich-text", name: "body", parser: { type: "markdown" } };
const blocksOf = (markdown) => parseMDX(markdown, FIELD, (url) => url).children;
const wordsOf = (node) => (typeof node.text === "string" ? node.text : (node.children ?? []).map(wordsOf).join(""));
const entriesOf = (markdown) => blocksOf(markdown).flatMap((block) => (block.type === "ul" || block.type === "ol" ? block.children.map(wordsOf) : []));

// Every part of a call file at once, so a second run and a dry run have something of each kind to do.
const FULL = {
  statusMap: { UAT: "inReview" },
  review: {
    attendees: ["Mei Tanaka"],
    goals: [
      { number: 1, status: "done", fromCall: "Shipped on Tuesday." },
      { title: "Billing queue", text: "Move billing to the new queue", status: "partial" },
    ],
    items: [
      { item: "Example.Web#103", status: "done" },
      { item: "Example.Api#106", status: "UAT" },
    ],
    notes: [
      { section: "sprint_details", text: "Priya was out on Monday." },
      { section: "heads up", text: "Check the rollout." },
      { section: "sprint_retrospective", text: "The retro ran long." },
    ],
    callNotes: [{ heading: "Decisions", body: "We decided web#101 ships first.", label: "Review notes", top: true, placement: "after:sprint_backlog" }],
    retro: { wentWell: ["Pairing worked", { markdown: "**Fast** reviews" }], didntGoWell: ["Flaky CI"], improvements: ["Raise vendor risk early"] },
    snapshot: { open_items: 41, committed: "37" },
  },
  forecast: {
    attendees: ["Tom Reyes"],
    goals: [{ text: "Customers can invite a teammate (web#104)", fromCall: "Confirmed in planning." }, { title: "Audit trail", text: "Record who changed a setting" }],
    items: [{ item: "Example.Web#120", status: "inProgress" }],
    notes: [{ section: "sprint_details", text: "Planning ran twenty minutes over." }],
    callNotes: [{ heading: "Capacity", body: "Sam is out on Friday." }],
  },
};

describe("call, listed", () => {
  it("gives each document's attendees, goals, backlog rows, sections, Call notes blocks, retro and snapshot", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const report = listed(site);
    assert.deepEqual(Object.keys(report), ["sprint", "review", "forecast", "lines"]);
    assert.equal(report.sprint, 9);
    const [first, second] = [report.review, report.forecast];
    assert.deepEqual(Object.keys(first), ["file", "exists", "attendees", "goals", "items", "sections", "callNotes", "retro", "snapshot"]);
    assert.deepEqual(Object.keys(second), ["file", "exists", "attendees", "goals", "items", "sections", "callNotes"]);
    assert.deepEqual([first.file, first.exists, second.file, second.exists], [REVIEW, true, FORECAST, true]);
    assert.deepEqual(first.attendees, ["Sam Lee", "Priya Nair", "Jordan Blake"]);
    assert.deepEqual(first.goals, [{ number: 1, title: "Password reset", text: "Customers can reset their own password (web#101)", status: "suggested", fromCall: "" }]);
    assert.deepEqual(second.goals, [{ number: 1, title: "", text: "Customers can invite a teammate (web#104)", status: "suggested", fromCall: "" }]);
    assert.equal(first.items.length, 13);
    assert.deepEqual(first.items[0], { id: "Example.Web#101", title: "Add password reset", url: "https://github.com/ExampleOrg/Example.Web/issues/101", status: "done" });
    assert.deepEqual(first.items[9], { id: null, title: "Draft: pricing page copy", url: null, status: "backlog" });
    assert.equal(second.items.length, 10);
    assert.deepEqual(first.sections.map((section) => section.id), ["sprint_details", "internal_hours", "sprint_backlog", null, null, null, "recent_velocity", "ai_tool_usage", "ai_stats", "project_snapshot", "sprint_retrospective"]);
    assert.deepEqual(first.sections.map((section) => section.heading).slice(0, 6), ["Sprint Details", "Internal Hours", "Sprint Backlog", "Demo Schedule", "Footnotes", "Heads up"]);
    assert.deepEqual(first.sections.map((section) => Object.keys(section)).flat().filter((key, index, keys) => keys.indexOf(key) === index), ["id", "heading", "fromCall"]);
    assert.deepEqual(second.sections.map((section) => section.id), ["forecast_sprint_details", "forecast_the_team", "forecast_sprint_backlog", null, "forecast_ai_stats"]);
    assert.deepEqual(first.callNotes, [{ heading: "Backlog Changes from Sprint 8 Planning", label: "PLANNING", top: true, body: "" }]);
    assert.deepEqual(second.callNotes, [{ heading: "Planning Notes", label: "FROM CALL", top: false, body: "" }]);
    assert.deepEqual(first.retro, { wentWell: "", didntGoWell: "", improvements: "" });
    assert.deepEqual(first.snapshot, { open_items: "40", committed: "36", avg_velocity: "21.5", backlog_ready: "134" });
    assert.deepEqual(snapshot(site), before);
  });

  it("prints the same lines without --json", async () => {
    const site = await sprintSite();
    const result = ran(site, ["--sprint", "9"]);
    assert.deepEqual(result.lines, listed(site).lines);
    assert.deepEqual(result.lines.slice(0, 4), [
      "Review 9 (content/sprint-review/sprint-9.json):",
      "  Attendees: Sam Lee, Priya Nair, Jordan Blake",
      "  Goal 1, Suggested: Password reset - Customers can reset their own password (web#101)",
      "  Item Example.Web#101, Done: Add password reset",
    ]);
    assert.ok(result.lines.includes("  Item (no id), Backlog: Draft: pricing page copy"));
    assert.ok(result.lines.includes("  Section sprint_details: Sprint Details"));
    assert.ok(result.lines.includes("  Section: Demo Schedule"));
    assert.ok(result.lines.includes("  Call notes: Backlog Changes from Sprint 8 Planning (above Sprint Goals)"));
    assert.ok(result.lines.includes("  Snapshot open_items: 40"));
    assert.ok(result.lines.includes("Forecast 10 (content/sprint-forecast/sprint-10.json):"));
    assert.ok(result.lines.includes("  Section forecast_the_team: The Team"));
    assert.ok(result.lines.includes("  Call notes: Planning Notes"));
  });

  it("numbers a goal by its place among the goals that say something, and shows an outcome, a note and a blank status", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      doc.goals = [{ status: "suggested" }, { title: "Second" }, { status: "done", text: "Third", fromCall: "Shipped." }, { status: "missed", title: "Fourth", text: "Was hard" }];
    });
    const { review: view, lines } = listed(site);
    assert.deepEqual(view.goals, [
      { number: 1, title: "Second", text: "", status: "suggested", fromCall: "" },
      { number: 2, title: "", text: "Third", status: "done", fromCall: "Shipped." },
      { number: 3, title: "Fourth", text: "Was hard", status: "missed", fromCall: "" },
    ]);
    assert.ok(lines.includes("  Goal 1, Suggested: Second"));
    assert.ok(lines.includes("  Goal 2, Done: Third (FROM CALL note)"));
    assert.ok(lines.includes("  Goal 3, Missed: Fourth - Was hard"));
  });

  it("names a backlog row by the id the page lists when the file stores none, and shows what a person has already typed", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      sectionOf(doc, "Sprint Backlog").items.push({ title: "Link only", url: "https://github.com/ExampleOrg/Example.Web/issues/130", status: "ready" });
      sectionOf(doc, "Heads up").fromCall = "Mind the cache.";
      doc.details.fromCall = "Priya joined late.";
      doc.retro = { wentWell: "* Pairing worked\n* Fast reviews\n", didntGoWell: "Flaky CI\n", fromCall: "Short retro." };
    });
    const { review: view, lines } = listed(site);
    assert.deepEqual(view.items.at(-1), { id: "Example.Web#130", title: "Link only", url: "https://github.com/ExampleOrg/Example.Web/issues/130", status: "ready" });
    assert.ok(lines.includes("  Item Example.Web#130, Ready: Link only"));
    for (const row of view.items) assert.ok(lines.some((line) => line.startsWith(`  Item ${row.id ?? "(no id)"}, `) && line.endsWith(`: ${row.title}`)), `the text lists ${row.title} under the id --json gives it`);
    assert.ok(lines.includes("  Section: Heads up (FROM CALL note)"));
    assert.ok(lines.includes("  Section sprint_details: Sprint Details (FROM CALL note)"));
    assert.ok(lines.includes("  Section sprint_retrospective: Sprint Retrospective (FROM CALL note)"));
    assert.deepEqual(view.retro, { wentWell: "* Pairing worked\n* Fast reviews\n", didntGoWell: "Flaky CI\n", improvements: "" });
    assert.ok(lines.includes("  Retro, What went well: 2 entries"));
    assert.ok(lines.includes("  Retro, What didn't go so well: 1 entry"));
    assert.equal(lines.some((line) => line.includes("Improvements for next Sprint")), false);
  });

  it("counts a retro entry once, however many nested items it holds", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.retro = { wentWell: "* Pairing worked:\n  * on billing\n  * on the queue\n* Fast reviews\n", improvements: "1. First:\n   * nested\n2. Second\n3. Third\n" }));
    const { lines } = listed(site);
    assert.ok(lines.includes("  Retro, What went well: 2 entries"), lines.join("\n"));
    assert.ok(lines.includes("  Retro, Improvements for next Sprint: 3 entries"), lines.join("\n"));
  });

  it("says a document that is not on the site is not, and leaves out its other fields", async () => {
    const site = await sprintSite();
    rmSync(join(site, FORECAST));
    const report = listed(site);
    assert.deepEqual(report.forecast, { file: FORECAST, exists: false });
    assert.ok(report.lines.includes("Forecast 10 is not on the site."));
    assert.equal(report.review.exists, true);
    rmSync(join(site, REVIEW));
    const none = listed(site);
    assert.deepEqual(none.review, { file: REVIEW, exists: false });
    assert.deepEqual(none.lines, ["Review 9 is not on the site.", "Forecast 10 is not on the site."]);
  });

  it("lists review N and forecast N+1 for the Sprint it is given", async () => {
    const site = await sprintSite();
    const report = listed(site, 8);
    assert.equal(report.sprint, 8);
    assert.deepEqual([report.review.file, report.review.exists, report.forecast.file, report.forecast.exists], ["content/sprint-review/sprint-8.json", true, "content/sprint-forecast/sprint-9.json", false]);
  });

  it("reads a site that still has the older shape as the migrations would leave it, and writes nothing", () => {
    const site = makeSite(oldShapeSprints);
    const before = snapshot(site);
    const report = listed(site, 8);
    assert.deepEqual(report.review.attendees, ["Sam Lee", "Priya Nair", "Jordan Blake"]);
    assert.equal(report.review.goals[0].status, "done");
    assert.equal(report.forecast.exists, true);
    assert.ok(report.lines.includes("Would bring 2 saved files up to the site's schema with scripts/migrate.mjs:"), "the migrations are named");
    assert.deepEqual(snapshot(site), before);
  });

  it("works from the module as it does from the command line", async () => {
    const site = await sprintSite();
    const report = await listCall(site, { sprint: 9 });
    assert.deepEqual(report, listed(site));
  });

  it("needs --sprint, and refuses a folder that is not a site", async () => {
    const site = await sprintSite();
    const missing = run(site, ["call"]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^ERROR: --sprint is required\./);
    const none = run(scratch(), ["call", "--sprint", "9"]);
    assert.equal(none.status, 1);
    assert.match(none.stderr, /is not a sprint review site/);
    assert.match(run(site, ["call", "--sprint", "nine"]).stderr, /--sprint must be a whole number of 1 or more, not "nine"\./);
  });
});

describe("call, attendees", () => {
  it("adds a name the line does not hold to its end, skips one it holds in any case or spacing, and never removes", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { attendees: ["Mei Tanaka", "sam  LEE", "Mei Tanaka"] }, forecast: { attendees: ["priya nair", "Tom Reyes"] } });
    assert.equal(review(site).details.attendees, "Sam Lee, Priya Nair, Jordan Blake, Mei Tanaka");
    assert.equal(forecast(site).details.attendees, "Sam Lee, Priya Nair, Jordan Blake, Tom Reyes");
    assert.deepEqual([report.review.changes, report.forecast.changes], [["1 attendee"], ["1 attendee"]]);
    assert.deepEqual(report.lines.slice(0, 2), ["Updated review 9: 1 attendee.", "Updated forecast 10: 1 attendee."]);
  });

  it("writes a name as the Attendees field does, and still finds it on the next run", async () => {
    const site = await sprintSite();
    await call(site, { review: { attendees: ["Pat_Jones *Jr*", "A & B"] } });
    assert.equal(review(site).details.attendees, "Sam Lee, Priya Nair, Jordan Blake, Pat\\_Jones \\*Jr\\*, A \\& B");
    const again = await call(site, { review: { attendees: ["Pat_Jones *Jr*", "A & B"] } });
    assert.equal(again.review.action, "keep");
  });

  it("starts the line when the file has none, and keeps the line as Tina saved it", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => delete doc.details.attendees);
    edit(site, FORECAST, (doc) => (doc.details.attendees = "**Sam Lee** and [Priya Nair](https://example.com/priya)\n"));
    await call(site, { review: { attendees: ["Mei Tanaka"] }, forecast: { attendees: ["priya nair", "Tom Reyes"] } });
    assert.equal(review(site).details.attendees, "Mei Tanaka");
    assert.equal(forecast(site).details.attendees, "**Sam Lee** and [Priya Nair](https://example.com/priya), Tom Reyes\n");
  });

  it("reads names typed one per line as names, so it adds none of them again", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.details.attendees = "Sam Lee\nPriya Nair\\\nJordan Blake\n\nMei Tanaka"));
    assert.deepEqual(listed(site).review.attendees, ["Sam Lee", "Priya Nair", "Jordan Blake", "Mei Tanaka"]);
    const report = await call(site, { review: { attendees: ["Priya Nair", "mei tanaka", "Tom Reyes"] } });
    assert.equal(review(site).details.attendees, "Sam Lee\nPriya Nair\\\nJordan Blake\n\nMei Tanaka, Tom Reyes");
    assert.deepEqual(report.review.changes, ["1 attendee"]);
  });

  it("notes a line that is not markdown, and writes the rest", async () => {
    const site = await sprintSite();
    edit(site, FORECAST, (doc) => (doc.details.attendees = ["Sam Lee"]));
    const report = await call(site, { review: { attendees: [null, "Mei Tanaka"] }, forecast: { attendees: ["Tom Reyes"] } });
    assert.equal(review(site).details.attendees, "Sam Lee, Priya Nair, Jordan Blake, Mei Tanaka");
    assert.deepEqual(forecast(site).details.attendees, ["Sam Lee"]);
    assert.deepEqual(report.notes, ["Forecast 10's Attendees is not a line of markdown, so the names were left out."]);
  });
});

describe("call, goals", () => {
  const goalsSite = async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      doc.goals = [
        { status: "suggested", title: "Password reset", text: "Customers can reset their own password (web#101)" },
        { title: "Faster checkout", text: "Cut the checkout from five steps to three" },
        { status: "done", title: "Dark mode", text: "Ship the dark theme" },
        { status: "missed", text: "Retire the old API", fromCall: "Pushed to Sprint 11." },
      ];
    });
    return site;
  };

  it("names a goal by its number, and sets an outcome over a blank or suggested status", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ number: 1, status: "done" }, { number: 2, status: "partial" }] } });
    assert.deepEqual(review(site).goals.map((goal) => goal.status), ["done", "partial", "done", "missed"]);
    assert.deepEqual(report.review.changes, ["2 goal outcomes"]);
    assert.deepEqual(report.notes, []);
  });

  it("names a goal by a number given as text", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ number: "2", status: "partial" }] } });
    assert.deepEqual(review(site).goals.map((goal) => goal.status), ["suggested", "partial", "done", "missed"]);
    assert.deepEqual(report.notes, []);
  });

  it("names a goal by its title or its text, ignoring case, spacing and trailing punctuation", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ title: "  password   RESET. " , status: "done" }, { text: "cut the checkout from five steps to three!", status: "missed" }] } });
    assert.deepEqual(review(site).goals.map((goal) => goal.status), ["done", "missed", "done", "missed"]);
    assert.deepEqual(report.review.changes, ["2 goal outcomes"]);
    assert.equal(review(site).goals.length, 4);
  });

  it("keeps an outcome that is already set, and says what it did not write", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ number: 3, status: "missed" }, { number: 4, status: "done" }, { number: 3, status: "done" }] } });
    assert.deepEqual(review(site).goals.map((goal) => goal.status), ["suggested", undefined, "done", "missed"]);
    assert.deepEqual(report.notes, ["Review 9 goal 3 is already done, so the call's missed was not written.", "Review 9 goal 4 is already missed, so the call's done was not written."]);
    assert.equal(report.review.action, "keep");
  });

  it("writes a FROM CALL note on a goal that has none, keeps a different one, and changes nothing for the same one", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ number: 2, fromCall: "Moved to next Sprint." }, { number: 4, fromCall: "Dropped for good." }, { number: 4, fromCall: "  pushed to  sprint 11. " }] } });
    assert.equal(review(site).goals[1].fromCall, "Moved to next Sprint.");
    assert.equal(review(site).goals[3].fromCall, "Pushed to Sprint 11.");
    assert.deepEqual(report.notes, ["Review 9's goal 4 already has a FROM CALL note, so the call's was not written: \"Dropped for good.\""]);
    assert.deepEqual(report.review.changes, ["1 FROM CALL note"]);
  });

  it("changes neither the title nor the text of a goal it names", async () => {
    const site = await goalsSite();
    await call(site, { review: { goals: [{ number: 1, title: "Another title", text: "Another text", status: "done" }] } });
    const goals = review(site).goals;
    assert.deepEqual([goals[0].title, goals[0].text, goals[0].status], ["Password reset", "Customers can reset their own password (web#101)", "done"]);
  });

  it("skips a call goal when a goal holds only some of its words, as that may be another goal", async () => {
    const site = await goalsSite();
    const before = review(site).goals;
    const report = await call(site, { review: { goals: [{ title: "Faster checkout", text: "Reworded", status: "partial" }, { title: "Something new", text: "Ship the dark theme", status: "missed" }] } });
    assert.deepEqual(review(site).goals, before);
    assert.deepEqual(report.notes, [
      "review.goals[0]'s title matches goal 2 of Review 9 but its text does not, so it was skipped. Name the goal meant by its number, and to add a new goal, give words no goal has.",
      "review.goals[1]'s text matches goal 3 of Review 9 but its title does not, so it was skipped. Name the goal meant by its number, and to add a new goal, give words no goal has.",
    ]);
  });

  it("skips a number that names no goal, and says which numbers there are", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ number: 9, status: "done" }, { number: "two", status: "done" }] } });
    assert.deepEqual(report.notes, [
      'review.goals[0] names goal 9, which Review 9 does not have, so it was skipped. Its goals are numbered 1 to 4.',
      'review.goals[1] names goal "two", which Review 9 does not have, so it was skipped. Its goals are numbered 1 to 4.',
    ]);
    assert.equal(report.review.action, "keep");
    const empty = await sprintSite();
    edit(empty, REVIEW, (doc) => (doc.goals = []));
    assert.match((await call(empty, { review: { goals: [{ number: 1, status: "done" }] } })).notes[0], /It has no goals\.$/);
    const single = await sprintSite();
    assert.match((await call(single, { review: { goals: [{ number: 2, status: "done" }] } })).notes[0], /Its only goal is number 1\.$/);
  });

  it("adds a goal that names none at the end, with its title, text, outcome and note in the order the form shows them", async () => {
    const site = await goalsSite();
    const report = await call(site, {
      review: { goals: [{ title: "Billing queue", text: "Move billing to the new queue", status: "partial", fromCall: "Agreed on the call." }, { text: "Only some words" }] },
    });
    const goals = review(site).goals;
    assert.equal(goals.length, 6);
    assert.deepEqual(goals[4], { status: "partial", title: "Billing queue", text: "Move billing to the new queue", fromCall: "Agreed on the call." });
    assert.deepEqual(Object.keys(goals[4]), ["status", "title", "text", "fromCall"]);
    assert.deepEqual(goals[5], { text: "Only some words" });
    assert.deepEqual(report.review.changes, ["2 goals added"]);
  });

  it("gives the same result on every run, in either entry order, when a number lands on a goal another entry adds by its words", async () => {
    const byNumber = { number: 2, status: "done", fromCall: "Shipped." };
    const byWords = { title: "Billing queue", text: "Move billing to the new queue", status: "partial" };
    for (const order of [[byNumber, byWords], [byWords, byNumber]]) {
      for (const [part, file] of [["review", REVIEW], ["forecast", FORECAST]]) {
        const site = await sprintSite();
        const file1 = callFile({ [part]: { goals: order } });
        await writeCall(site, { file: file1 });
        const first = readSite(site, file).goals;
        const again = await writeCall(site, { file: file1 });
        assert.deepEqual(readSite(site, file).goals, first, `${part}, run twice`);
        assert.equal(again[part].action, "keep");
        const added = first.find((goal) => goal.title === "Billing queue");
        assert.deepEqual([added.status, added.fromCall], ["partial", undefined], `${part}: the number never changes the goal the other entry added`);
      }
    }
  });

  it("skips a number that lands on a goal another entry names by its words, and says so", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { goals: [{ number: 1, status: "done" }, { title: "Password reset", fromCall: "Shipped." }] } });
    assert.deepEqual([review(site).goals[0].status, review(site).goals[0].fromCall], ["suggested", "Shipped."]);
    assert.deepEqual(report.notes, ["review.goals[0] names goal 1 by its number, but another entry of the file names that goal by its words, so it was skipped. Name the goal in one entry."]);
  });

  it("names a goal by its number beside entries whose words name another goal with the same title, or no single goal", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.goals = ["Move billing to the new queue", "Fix invoice rounding"].map((text) => ({ status: "suggested", title: "TinaCloud", text }))));
    const parts = {
      review: { goals: [{ number: 1, status: "done" }, { title: "TinaCloud", text: "Fix invoice rounding", status: "partial" }, { title: "TinaCloud", text: "Start the audit log", status: "missed" }] },
    };
    const report = await call(site, parts);
    assert.deepEqual(review(site).goals.map((goal) => goal.status), ["done", "partial"]);
    assert.deepEqual(report.notes, ["review.goals[2] matches goals 1 and 2 of Review 9 by its words, so it was skipped. Name the goal meant by its number, and to add a new goal, give words no goal has."]);
    assert.equal((await call(site, parts)).review.action, "keep");
  });

  it("adds a goal the file names twice once, and applies the second entry to it", async () => {
    const site = await sprintSite();
    const parts = { review: { goals: [{ title: "Billing queue", text: "Move billing to the new queue", status: "partial" }, { title: "billing queue", status: "done", fromCall: "Agreed on the call." }] } };
    const report = await call(site, parts);
    assert.deepEqual(review(site).goals.slice(1), [{ status: "partial", title: "Billing queue", text: "Move billing to the new queue", fromCall: "Agreed on the call." }]);
    assert.deepEqual(report.review.changes, ["1 goal added", "1 FROM CALL note"]);
    assert.deepEqual(report.notes, ["Review 9 goal 2 is already partial, so the call's done was not written."]);
    const before = snapshot(site);
    assert.equal((await call(site, parts)).review.action, "keep");
    assert.deepEqual(snapshot(site), before);
  });

  it("notes an outcome that is not one of the four, and a goal with nothing to name it by", async () => {
    const site = await goalsSite();
    const report = await call(site, { review: { goals: [{ number: 1, status: "finished" }, { title: "New goal", status: "nearly" }, {}, "text"] } });
    assert.equal(review(site).goals[0].status, "suggested");
    assert.equal(review(site).goals[4].status, undefined);
    assert.deepEqual(report.notes, [
      'review.goals[0].status is "finished", which is not one of suggested, done, partial, missed, so it was ignored.',
      'review.goals[1].status is "nearly", which is not one of suggested, done, partial, missed, so the goal was added with no outcome.',
      "review.goals[2] names no goal and has no title or text, so it was skipped.",
      "review.goals[3] is not an object, so it was skipped.",
    ]);
  });

  it("skips a review goal whose words match more than one goal, and names the one that holds every word it gives", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.goals = ["v1", "v2"].map((version) => ({ status: "suggested", title: "Search", text: `Ship search ${version}` }))));
    const report = await call(site, { review: { goals: [{ title: "search", status: "done" }, { title: "Search", text: "Ship search v2", status: "partial" }] } });
    assert.deepEqual(review(site).goals.map((goal) => goal.status), ["suggested", "partial"]);
    assert.deepEqual(report.notes, ["review.goals[0] matches goals 1 and 2 of Review 9 by its words, so it was skipped. Name the goal meant by its number."]);
  });

  it("reads an outcome in any case", async () => {
    const site = await goalsSite();
    await call(site, { review: { goals: [{ number: 1, status: " DONE " }] } });
    assert.equal(review(site).goals[0].status, "done");
  });

  it("removes a forecast suggestion the call did not name, and keeps a goal with an outcome, a FROM CALL note or no outcome set", async () => {
    const site = await sprintSite();
    edit(site, FORECAST, (doc) => {
      doc.goals = [
        { status: "suggested", text: "Customers can invite a teammate (web#104)" },
        { status: "suggested", title: "Audit log", text: "Record who changed what" },
        { title: "Old idea", text: "Never discussed" },
        { status: "partial", title: "Carried", text: "Started last Sprint" },
        { status: "suggested", title: "Pinned", text: "Someone's own goal", fromCall: "Keep this one." },
      ];
    });
    const report = await call(site, { forecast: { goals: [{ text: "Customers can invite a teammate (web#104)", fromCall: "Confirmed in planning." }, { title: "New goal", text: "Something new" }] } });
    assert.deepEqual(forecast(site).goals.map((goal) => goal.title ?? goal.text), ["Customers can invite a teammate (web#104)", "Old idea", "Carried", "Pinned", "New goal"]);
    assert.equal(forecast(site).goals[0].fromCall, "Confirmed in planning.");
    assert.deepEqual(forecast(site).goals.map((goal) => goal.status), [undefined, undefined, "partial", "suggested", undefined]);
    assert.deepEqual(report.forecast.changes, ["1 goal chosen", "1 goal added", "1 goal removed", "1 FROM CALL note"]);
    assert.deepEqual(report.notes, ['Forecast 10: removed the suggested goal "Audit log - Record who changed what", which the call did not name.']);
  });

  it("keeps a forecast goal a person added in Tina, which has no outcome, when the same file runs again", async () => {
    const site = await sprintSite();
    const parts = { forecast: { goals: [{ text: "Customers can invite a teammate (web#104)" }, { title: "Audit trail", text: "Record who changed a setting" }] } };
    await call(site, parts);
    edit(site, FORECAST, (doc) => doc.goals.push({ title: "Billing export", text: "Export invoices as CSV" }));
    const before = snapshot(site);
    const again = await call(site, parts);
    assert.deepEqual(snapshot(site), before);
    assert.equal(again.forecast.action, "keep");
    assert.deepEqual(again.notes, []);
  });

  it("keeps a goal the call chose or added after someone rewords it at /admin, when the same file runs again", async () => {
    const site = await sprintSite();
    edit(site, FORECAST, (doc) => (doc.goals = ["A", "B"].map((name) => ({ status: "suggested", title: name, text: `Suggested goal ${name}` }))));
    const parts = { forecast: { goals: [{ text: "Suggested goal A" }, { text: "Ship single sign-on" }] } };
    const first = await call(site, parts);
    assert.deepEqual(forecast(site).goals, [{ title: "A", text: "Suggested goal A" }, { text: "Ship single sign-on" }]);
    assert.deepEqual(first.forecast.changes, ["1 goal chosen", "1 goal added", "1 goal removed"]);
    edit(site, FORECAST, (doc) => {
      doc.goals[0].text = "Suggested goal A, for Azure AD";
      doc.goals[1].text = "Ship single sign-on for Azure AD";
    });
    const again = await call(site, parts);
    assert.deepEqual(forecast(site).goals.map((goal) => goal.text), ["Suggested goal A, for Azure AD", "Ship single sign-on for Azure AD", "Suggested goal A", "Ship single sign-on"]);
    assert.deepEqual(again.forecast.changes, ["2 goals added"]);
    assert.deepEqual(again.notes, []);
  });

  it("leaves the forecast's goals alone when the call names none that exist, and never removes a review goal", async () => {
    const site = await goalsSite();
    edit(site, FORECAST, (doc) => doc.goals.push({ status: "suggested", title: "Second", text: "Another idea" }));
    const report = await call(site, { review: { goals: [{ number: 1, status: "done" }] }, forecast: { goals: [{ number: 9 }] } });
    assert.equal(forecast(site).goals.length, 2);
    assert.equal(review(site).goals.length, 4);
    assert.deepEqual(report.forecast.changes, []);
    assert.equal(report.notes.length, 1);
  });

  describe("in a forecast, which drops the goals Planning did not name", () => {
    const suggestions = async () => {
      const site = await sprintSite();
      edit(site, FORECAST, (doc) => (doc.goals = ["A", "B", "C"].map((name) => ({ status: "suggested", title: name, text: `Suggested goal ${name}` }))));
      return site;
    };
    const stored = (site) => forecast(site).goals.map((goal) => [goal.title, goal.fromCall]);

    it("finds a goal by its words before its number, so a second run with the same file changes nothing", async () => {
      const site = await suggestions();
      const parts = { forecast: { goals: [{ number: 3, text: "Suggested goal C", fromCall: "About C." }, { number: 2, title: "B" }] } };
      const first = await call(site, parts);
      assert.deepEqual(stored(site), [["B", undefined], ["C", "About C."]]);
      assert.deepEqual(first.forecast.changes, ["2 goals chosen", "1 goal removed", "1 FROM CALL note"]);
      const before = snapshot(site);
      const second = await call(site, parts);
      assert.deepEqual(snapshot(site), before);
      assert.deepEqual(second.notes, []);
      assert.equal(second.forecast.action, "keep");
    });

    it("does not let a number the first run renumbered write a note onto another goal", async () => {
      const site = await suggestions();
      const parts = { forecast: { goals: [{ number: 2, title: "B", fromCall: "About B." }, { number: 3, title: "C" }] } };
      await call(site, parts);
      await call(site, parts);
      assert.deepEqual(stored(site), [["B", "About B."], ["C", undefined]]);
    });

    it("skips a goal named by its number only, so the same file run again cannot give its outcome to another goal", async () => {
      const site = await suggestions();
      edit(site, FORECAST, (doc) => doc.goals.push({ status: "suggested", title: "D", text: "Suggested goal D" }));
      const before = snapshot(site);
      const skipped = (index, number) =>
        `forecast.goals[${index}] names goal ${number} by its number only, but a forecast finds goals by their words, so it was skipped and this run removed no suggested goals. To name a goal, use its title or text.`;
      for (const run of ["first", "second"]) {
        const report = await call(site, { forecast: { goals: [{ number: 2, status: "done" }, { number: 4 }] } });
        assert.deepEqual(snapshot(site), before, `${run} run`);
        assert.deepEqual(report.notes, [skipped(0, 2), skipped(1, 4)]);
      }
    });

    it("removes no suggestion when one entry names a goal by its number only, because it may mean one of them", async () => {
      const site = await suggestions();
      const report = await call(site, { forecast: { goals: [{ title: "B", fromCall: "About B." }, { number: 3 }] } });
      assert.deepEqual(stored(site), [["A", undefined], ["B", "About B."], ["C", undefined]]);
      assert.deepEqual(report.forecast.changes, ["1 goal chosen", "1 FROM CALL note"]);
      assert.equal(report.notes.length, 1);
    });

    it("adds a goal whose words match none, whatever number it carries", async () => {
      const site = await suggestions();
      await call(site, { forecast: { goals: [{ number: 1, title: "D", text: "Suggested goal D" }, { title: "B" }] } });
      assert.deepEqual(stored(site), [["B", undefined], ["D", undefined]]);
    });

    it("says it added a goal because a forecast finds goals by their words, when the goal's number names one", async () => {
      const site = await suggestions();
      const named = ["A", "B", "C"].map((title) => ({ title }));
      const report = await call(site, { forecast: { goals: [...named, { number: 2, title: "D", text: "Suggested goal D" }] } });
      assert.deepEqual(stored(site).map(([title]) => title), ["A", "B", "C", "D"]);
      assert.deepEqual(report.notes, ["forecast.goals[3] names goal 2, but a forecast finds goals by their words and none matches, so it was added as a new goal. To name goal 2, use the title or text it has."]);
    });

    it("skips a goal whose title matches one suggestion and text another, and removes none, on every run", async () => {
      const site = await suggestions();
      const parts = { forecast: { goals: [{ title: "A", text: "Suggested goal B", fromCall: "Which one?" }, { title: "C" }] } };
      const note = "forecast.goals[0] matches goals 1 and 2 of Forecast 10 by its words, so it was skipped and this run removed no suggested goals. To choose one of them, give its words as the list shows them, and to add a new goal, give words no goal has.";
      const first = await call(site, parts);
      assert.deepEqual(forecast(site).goals.map((goal) => [goal.title, goal.status]), [["A", "suggested"], ["B", "suggested"], ["C", undefined]]);
      assert.deepEqual(first.notes, [note]);
      const before = snapshot(site);
      const second = await call(site, parts);
      assert.deepEqual(snapshot(site), before);
      assert.deepEqual(second.notes, [note]);
    });

    it("skips a goal whose words a suggestion holds only some of, and adds and removes none, on every run", async () => {
      const site = await suggestions();
      edit(site, FORECAST, (doc) => doc.goals.push({ status: "suggested", title: "Audit" }));
      const goals = [
        { title: "A", text: "Record every settings change", status: "done" },
        { title: "Billing", text: "Suggested goal B" },
        { title: "Audit", text: "Record who changed a setting", fromCall: "Planned." },
        { title: "C" },
      ];
      const skippedFor = (index, part, number, other) =>
        `forecast.goals[${index}]'s ${part} matches goal ${number} of Forecast 10 but its ${other} does not, so it was skipped and this run removed no suggested goals. To choose goal ${number}, give its words as the list shows them, and to add a new goal, give words no goal has.`;
      const notes = [skippedFor(0, "title", 1, "text"), skippedFor(1, "text", 2, "title"), skippedFor(2, "title", 4, "text")];
      const first = await call(site, { forecast: { goals } });
      assert.deepEqual(forecast(site).goals.map((goal) => [goal.title, goal.status]), [["A", "suggested"], ["B", "suggested"], ["C", undefined], ["Audit", "suggested"]]);
      assert.deepEqual(first.notes, notes);
      const before = snapshot(site);
      const second = await call(site, { forecast: { goals } });
      assert.deepEqual(snapshot(site), before);
      assert.deepEqual(second.notes, notes);
    });

    it("names the one goal holding every word given when goals share a title, and skips words that fit them all", async () => {
      const site = await suggestions();
      edit(site, FORECAST, (doc) => (doc.goals = ["v1", "v2", "v3"].map((version) => ({ status: "suggested", title: "Search", text: `Ship search ${version}` }))));
      const shared = await call(site, { forecast: { goals: [{ title: "SEARCH", fromCall: "Planned." }] } });
      assert.equal(forecast(site).goals.length, 3);
      assert.deepEqual(shared.notes, ["forecast.goals[0] matches goals 1, 2 and 3 of Forecast 10 by its words, so it was skipped and this run removed no suggested goals. Give the title and text of the one goal meant."]);
      const whole = await call(site, { forecast: { goals: [{ title: "search", text: "ship search v2", fromCall: "Planned." }] } });
      assert.deepEqual(forecast(site).goals.map((goal) => [goal.text, goal.fromCall]), [["Ship search v2", "Planned."]]);
      assert.deepEqual(whole.notes, ['Forecast 10: removed the suggested goal "Search - Ship search v1", which the call did not name.', 'Forecast 10: removed the suggested goal "Search - Ship search v3", which the call did not name.']);
    });

    it("says to change one of two goals that read the same, as no words name either", async () => {
      const site = await suggestions();
      edit(site, FORECAST, (doc) => (doc.goals = [1, 2].map(() => ({ status: "suggested", title: "Search", text: "Ship search" }))));
      const report = await call(site, { forecast: { goals: [{ title: "Search", text: "Ship search", status: "done" }] } });
      assert.deepEqual(forecast(site).goals.map((goal) => goal.status), ["suggested", "suggested"]);
      edit(site, FORECAST, (doc) => (doc.goals[1].text = "Ship search v2"));
      const twice = await call(site, { forecast: { goals: [{ title: "Search", text: "search", status: "done" }] } });
      assert.match(twice.notes[0], /Give the title and text of the one goal meant\.$/);
      assert.deepEqual(report.notes, ["forecast.goals[0] matches goals 1 and 2 of Forecast 10 by its words, so it was skipped and this run removed no suggested goals. Those goals read the same, so change the words of one at /admin first."]);
    });

    it("reads the file the same way on a second run when its words name both a goal it holds and one the file adds", async () => {
      const site = await suggestions();
      const parts = { forecast: { goals: [{ title: "A", text: "Brand new", fromCall: "About A." }, { title: "Brand new", text: "Another goal" }] } };
      const first = await call(site, parts);
      assert.deepEqual(stored(site), [["A", undefined], ["B", undefined], ["C", undefined], ["Brand new", undefined]]);
      const before = snapshot(site);
      const second = await call(site, parts);
      assert.deepEqual(snapshot(site), before);
      assert.deepEqual(second.notes, first.notes);
      assert.deepEqual(first.notes, ["forecast.goals[0] matches goals 1 and 4 of Forecast 10 by its words, so it was skipped and this run removed no suggested goals. To choose one of them, give its words as the list shows them, and to add a new goal, give words no goal has."]);
    });

    it("removes no suggestion when it skips a goal entry for any reason, because the entry may name one of them", async () => {
      const site = await suggestions();
      const report = await call(site, { forecast: { goals: [{ title: "A" }, "B", { name: "C" }] } });
      assert.deepEqual(forecast(site).goals.map((goal) => [goal.title, goal.status]), [["A", undefined], ["B", "suggested"], ["C", "suggested"]]);
      assert.deepEqual(report.forecast.changes, ["1 goal chosen"]);
      assert.deepEqual(report.notes, [
        "forecast.goals[1] is not an object, so it was skipped and this run removed no suggested goals.",
        'The call file\'s "forecast.goals[2].name" is not a field the writer reads, so it was ignored.',
        "forecast.goals[2] names no goal and has no title or text, so it was skipped and this run removed no suggested goals.",
      ]);
    });

    it("changes nothing and notes the same on a second run, for goals and call goals drawn from shared words (seeded)", async () => {
      const site = await suggestions();
      // mulberry32, so a failing round can be run again from its number.
      let state = 20261028;
      const random = () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const pick = (choices) => choices[Math.floor(random() * choices.length)];
      const WORDS = ["Search", "search.", "Docs", "Ship search", "Write the docs", undefined];
      const filled = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
      const some = (min, max, make) => Array.from({ length: min + Math.floor(random() * (max - min + 1)) }, make);
      for (let round = 0; round < 150; round++) {
        const goals = some(2, 4, () => filled({ status: pick(["suggested", "suggested", "done", undefined]), title: pick(WORDS), text: pick(WORDS), fromCall: random() < 0.2 ? "Kept." : undefined }));
        edit(site, FORECAST, (doc) => (doc.goals = goals));
        const entries = some(1, 3, () => filled({ title: pick(WORDS), text: pick(WORDS), status: pick(["done", "partial", undefined]), fromCall: pick(["Planned.", undefined]) }));
        const file = callFile({ forecast: { goals: entries } }, "seeded.json");
        const first = await writeCall(site, { file });
        const kept = forecast(site).goals;
        const second = await writeCall(site, { file });
        const context = `round ${round}: ${JSON.stringify({ goals, entries })}`;
        assert.deepEqual(forecast(site).goals, kept, context);
        // The first run's removals renumber the goals, so its notes can give a goal another number than the second run's.
        const unnumbered = (notes) => notes.filter((line) => !line.includes(": removed the suggested goal")).map((line) => line.replace(/\bgoal \d+\b/g, "goal #"));
        assert.deepEqual(unnumbered(second.notes), unnumbered(first.notes), context);
        if (first.notes.some((line) => line.includes("so it was skipped"))) assert.ok(!first.forecast.changes.some((change) => change.includes("removed")), context);
      }
    });

    it("adds a goal whose number names none with no note about the number", async () => {
      const site = await suggestions();
      const named = ["A", "B", "C"].map((title) => ({ title }));
      const report = await call(site, { forecast: { goals: [...named, { number: 9, title: "D" }, { title: "E" }] } });
      assert.deepEqual(stored(site).map(([title]) => title), ["A", "B", "C", "D", "E"]);
      assert.deepEqual(report.notes, []);
    });

  });
});

describe("call, backlog rows", () => {
  const rowOf = (doc, id) => sectionOf(doc, "Sprint Backlog").items.find((row) => row.id === id);

  it("names a row by its link, by its id, and by a bare number that matches one row", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      review: {
        items: [
          { item: "https://github.com/ExampleOrg/Example.Web/issues/103", status: "done" },
          { item: "Example.Api#105", status: "blocked" },
          { item: "107", status: "inProgress" },
          { item: "#110", status: "backlog" },
        ],
      },
    });
    const doc = review(site);
    assert.deepEqual(["Example.Web#103", "Example.Api#105", "Example.Api#107", "Example.Web#110"].map((id) => rowOf(doc, id).status), ["done", "blocked", "inProgress", "backlog"]);
    assert.deepEqual(report.review.changes, ["4 item statuses", "Sprint 9 Delivered 10 -> 18"]);
    assert.deepEqual(report.notes, []);
  });

  it("names a row that has no stored id by the id the page lists for its link", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => sectionOf(doc, "Sprint Backlog").items.push({ title: "Link only", url: "https://github.com/ExampleOrg/Example.Web/issues/130", status: "ready" }));
    await call(site, { review: { items: [{ item: "Example.Web#130", status: "done" }] } });
    assert.equal(sectionOf(review(site), "Sprint Backlog").items.at(-1).status, "done");
  });

  it("reads a status as a site status id, a board word from the file's statusMap, or one of the writer's own words", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      statusMap: { UAT: "inReview", "Ready for QA": "pendingRelease" },
      review: { items: [{ item: "Example.Api#106", status: "UAT" }, { item: "Example.Web#108", status: "ready for qa" }, { item: "Example.Api#107", status: "In Progress" }, { item: "Example.Web#110", status: "WONTDO" }] },
      forecast: { items: [{ item: "Example.Web#120", status: "Blocked" }] },
    });
    const doc = review(site);
    assert.deepEqual(["Example.Api#106", "Example.Web#108", "Example.Api#107", "Example.Web#110"].map((id) => rowOf(doc, id).status), ["inReview", "pendingRelease", "inProgress", "wontDo"]);
    assert.equal(sectionOf(forecast(site), "Sprint Backlog").items.find((row) => row.id === "Example.Web#120").status, "blocked");
    assert.deepEqual(report.review.changes, ["4 item statuses"]);
    assert.deepEqual(report.forecast.changes, ["1 item status"]);
  });

  it("reads the file's statusMap before a site status id, as write does", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      statusMap: { Ready: "pendingRelease", Blocked: "inProgress" },
      review: { items: [{ item: "Example.Web#104", status: "Ready" }, { item: "Example.Web#111", status: "BLOCKED" }, { item: "Example.Api#106", status: "done" }] },
    });
    const doc = review(site);
    assert.deepEqual(["Example.Web#104", "Example.Web#111", "Example.Api#106"].map((id) => rowOf(doc, id).status), ["pendingRelease", "inProgress", "done"]);
    assert.deepEqual(report.review.changes, ["3 item statuses", "Sprint 9 Delivered 10 -> 12"]);
  });

  it("puts the backlog back in the order write sorts it in when a status changes, and leaves rows a person arranged where they are", async () => {
    const site = await sprintSite();
    await call(site, { review: { items: [{ item: "Example.Api#105", status: "done" }] } });
    const rows = sectionOf(review(site), "Sprint Backlog").items;
    assert.deepEqual(rows.map(keyOf), sortRows(rows).map(keyOf));
    assert.ok(rows.findIndex((row) => row.id === "Example.Api#105") < rows.findIndex((row) => row.id === "Example.Web#103"));

    const arranged = await sprintSite();
    edit(arranged, REVIEW, (doc) => sectionOf(doc, "Sprint Backlog").items.reverse());
    const order = sectionOf(review(arranged), "Sprint Backlog").items.map((row) => row.id);
    await call(arranged, { review: { items: [{ item: "Example.Api#105", status: "done" }] } });
    assert.deepEqual(sectionOf(review(arranged), "Sprint Backlog").items.map((row) => row.id), order);
  });

  it("leaves the backlog in script order, so a later write still sorts it", async () => {
    const site = await sprintSite();
    await call(site, { review: { items: [{ item: "Example.Api#105", status: "done" }] } });
    const cache = variant("cache.json", (data) => {
      data.items.find((item) => String(item.id) === "105").status = "Done";
      data.items.push({ ...data.items.find((item) => item.status === "Done" && item.type !== "pull_request"), id: 999, title: "Late addition, done", url: "https://github.com/ExampleOrg/Example.Web/issues/999", status: "Done" });
    });
    await write(site, { cache });
    const rows = sectionOf(review(site), "Sprint Backlog").items;
    assert.ok(rows.some((row) => row.id === "Example.Web#999"));
    assert.deepEqual(rows.map(keyOf), sortRows(rows).map(keyOf));
  });

  it("clears the Sprint a row moved to when the call finishes it, and keeps it for a status that is not finished", async () => {
    const cache = variant("cache.json", (data) => (data.next_sprint_items = data.items.filter((item) => item.type !== "pull_request" && item.status !== "Done").slice(0, 4)));
    const site = makeSite(previousSprints);
    await write(site, { cache });
    const ids = ["Example.Web#103", "Example.Web#104", "Example.Api#105"];
    assert.deepEqual(ids.map((id) => rowOf(review(site), id).movedTo), [10, 10, 10]);
    const report = await call(site, { review: { items: [{ item: ids[0], status: "done" }, { item: ids[1], status: "wontDo" }, { item: ids[2], status: "blocked" }] } });
    const doc = review(site);
    assert.deepEqual(ids.map((id) => rowOf(doc, id).status), ["done", "wontDo", "blocked"]);
    assert.deepEqual(ids.map((id) => "movedTo" in rowOf(doc, id)), [false, false, true]);
    assert.equal(rowOf(doc, ids[2]).movedTo, 10);
    assert.deepEqual(report.review.changes, ["3 item statuses", "Sprint 9 Delivered 10 -> 18"]);
  });

  it("gives a row named twice the last status once, so a row finished then reopened keeps the Sprint it moved to", async () => {
    const cache = variant("cache.json", (data) => (data.next_sprint_items = data.items.filter((item) => item.type !== "pull_request" && item.status !== "Done").slice(0, 4)));
    const site = makeSite(previousSprints);
    await write(site, { cache });
    const id = "Example.Web#103";
    const was = rowOf(review(site), id).status;
    const report = await call(site, { review: { items: [{ item: id, status: "done" }, { item: id, status: was }, { item: id, status: was }] } });
    assert.deepEqual([rowOf(review(site), id).status, rowOf(review(site), id).movedTo], [was, 10]);
    assert.equal(report.review.action, "keep");
    assert.deepEqual(report.notes, [`Review 9: item "${id}" names the same row as an earlier item, so the row takes the last status given (${was}).`]);
  });

  it("replaces a row's status even when a person set it, and changes nothing for the status it already has", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { items: [{ item: "Example.Web#101", status: "done" }, { item: "Example.Web#102", status: "wontDo" }] } });
    assert.deepEqual([rowOf(review(site), "Example.Web#101").status, rowOf(review(site), "Example.Web#102").status], ["done", "wontDo"]);
    assert.deepEqual(report.review.changes, ["1 item status", "Sprint 9 Delivered 10 -> 7"]);
  });

  it("moves Delivered with the done points a call changes, as write does, and leaves a Delivered someone typed alone", async () => {
    const current = (site) => sectionOf(review(site), "Recent Velocity").items.find((row) => row.isCurrent);
    const donePoints = (site) => points(sectionOf(review(site), "Sprint Backlog").items, "done");
    const site = await sprintSite();
    const before = current(site).delivered;
    assert.equal(before, donePoints(site));
    const report = await call(site, { review: { items: [{ item: "Example.Web#103", status: "done" }] } });
    assert.ok(donePoints(site) > before);
    assert.equal(current(site).delivered, donePoints(site));
    assert.deepEqual(report.review.changes, ["1 item status", `Sprint 9 Delivered ${before} -> ${donePoints(site)}`]);

    const typed = await sprintSite();
    edit(typed, REVIEW, (doc) => (sectionOf(doc, "Recent Velocity").items.find((row) => row.isCurrent).delivered = 20));
    const kept = await call(typed, { review: { items: [{ item: "Example.Web#103", status: "done" }] } });
    assert.equal(current(typed).delivered, 20);
    assert.deepEqual(kept.review.changes, ["1 item status"]);
  });

  it("skips an item that matches no row or more than one, naming the fix, and one with a status nothing places", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => Object.assign(rowOf(doc, "Example.Api#112"), { id: "Example.Api#101", url: "https://github.com/ExampleOrg/Example.Api/issues/101" }));
    const before = review(site);
    const report = await call(site, {
      review: {
        items: [{ item: "nope#1", status: "done" }, { item: "101", status: "done" }, { item: "Example.Web#102", status: "Shipped" }, { item: "Example.Web#103" }, { item: "", status: "done" }, { status: "done" }, "Example.Web#104"],
      },
    });
    assert.deepEqual(review(site), before);
    assert.equal(report.review.action, "keep");
    assert.deepEqual(report.notes.slice(0, 2), [
      'Review 9: item "nope#1" matched 0 backlog rows, so its status was not changed.',
      'Review 9: item "101" matched 2 backlog rows, so its status was not changed. Name the row by its ID: Example.Web#101, Example.Api#101.',
    ]);
    assert.match(report.notes[2], /^Review 9: item "Example\.Web#102" has status "Shipped", which no site status takes, so it was skipped\. Add the board status to "statusMap", or use one of: done, pendingRelease, /);
    assert.match(report.notes[3], /^Review 9: item "Example\.Web#103" has no status, so it was skipped\./);
    assert.equal(report.notes[4], 'review.items[4] has no "item", so it was skipped.');
    assert.equal(report.notes[5], 'review.items[5] has no "item", so it was skipped.');
    assert.equal(report.notes[6], "review.items[6] is not an object, so it was skipped.");
  });

  it("tells rows that share a link to be named by an ID that tells them apart, or to be given one at /admin", async () => {
    const site = await sprintSite();
    const link = "https://github.com/ExampleOrg/Example.Web/issues/140";
    edit(site, REVIEW, (doc) => sectionOf(doc, "Sprint Backlog").items.push({ title: "Twin one", url: link, status: "ready" }, { title: "Twin two", url: link, status: "ready" }));
    const first = await call(site, { review: { items: [{ item: link, status: "done" }] } });
    assert.deepEqual(first.notes, [`Review 9: item "${link}" matched 2 backlog rows, so its status was not changed. These rows show the same ID, so set a different ID on the one you mean at /admin and name it by that.`]);
    edit(site, REVIEW, (doc) => Object.assign(sectionOf(doc, "Sprint Backlog").items.find((row) => row.title === "Twin two"), { id: "Example.Web#141" }));
    const second = await call(site, { review: { items: [{ item: link, status: "done" }] } });
    assert.deepEqual(second.notes, [`Review 9: item "${link}" matched 2 backlog rows, so its status was not changed. Name the row by its ID: Example.Web#140, Example.Web#141.`]);
    const named = await call(site, { review: { items: [{ item: "Example.Web#141", status: "done" }] } });
    assert.deepEqual(named.review.changes, ["1 item status"], "the advice can be followed");
  });

  it("tells rows that show the same ID but have links of their own to be named by their links", async () => {
    const site = await sprintSite();
    const links = ["https://github.com/OrgA/Example.Web/issues/150", "https://github.com/OrgB/Example.Web/issues/150"];
    edit(site, REVIEW, (doc) => sectionOf(doc, "Sprint Backlog").items.push(...links.map((url, index) => ({ title: `Fork ${index + 1}`, url, status: "ready" }))));
    const report = await call(site, { review: { items: [{ item: "Example.Web#150", status: "done" }] } });
    assert.deepEqual(report.notes, [`Review 9: item "Example.Web#150" matched 2 backlog rows, so its status was not changed. Name the row by its link: ${links.join(", ")}.`]);
    const named = await call(site, { review: { items: [{ item: links[1], status: "done" }] } });
    assert.deepEqual(named.review.changes, ["1 item status"], "the advice can be followed");
  });

  it("names a statusMap value that is not a site status, and does not use it", async () => {
    const site = await sprintSite();
    const report = await call(site, { statusMap: { UAT: "testing" }, review: { items: [{ item: "Example.Api#106", status: "UAT" }] } });
    assert.match(report.notes[0], /^The call file's statusMap sends "UAT" to "testing", which is not a site status, so it was ignored\. The site statuses are: done, pendingRelease, inReview, /);
    assert.equal(rowOf(review(site), "Example.Api#106").status, "blocked");
  });
});

describe("call, FROM CALL notes", () => {
  it("fills a blank note under Sprint Details, a section by its id or its heading, and the Retrospective", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      review: {
        notes: [
          { section: "sprint_details", text: "Priya was out on Monday." },
          { section: "sprint_backlog", text: "Two rows moved." },
          { section: "HEADS  up", text: "Check the rollout." },
          { section: "Demo Schedule", text: "The demo moved to Friday." },
          { section: "sprint_retrospective", text: "The retro ran long." },
        ],
      },
    });
    const doc = review(site);
    assert.equal(doc.details.fromCall, "Priya was out on Monday.");
    assert.equal(sectionOf(doc, "Sprint Backlog").fromCall, "Two rows moved.");
    assert.equal(sectionOf(doc, "Heads up").fromCall, "Check the rollout.");
    assert.equal(sectionOf(doc, "Demo Schedule").fromCall, "The demo moved to Friday.");
    assert.deepEqual(doc.retro, { fromCall: "The retro ran long." });
    assert.deepEqual(report.review.changes, ["5 FROM CALL notes"]);
  });

  it("reads a forecast section by its id with or without the forecast_ prefix", async () => {
    const site = await sprintSite();
    await call(site, { forecast: { notes: [{ section: "sprint_details", text: "Planning ran over." }, { section: "the_team", text: "Jordan is on leave." }, { section: "forecast_sprint_backlog", text: "Ten rows." }] } });
    const doc = forecast(site);
    assert.equal(doc.details.fromCall, "Planning ran over.");
    assert.equal(sectionOf(doc, "The Team").fromCall, "Jordan is on leave.");
    assert.equal(sectionOf(doc, "Sprint Backlog").fromCall, "Ten rows.");
  });

  it("changes nothing for the same note under Sprint Details, a section or the Retrospective, in any case or spacing", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      doc.details.fromCall = "Priya was out on Monday.";
      doc.retro = { fromCall: "The retro ran long." };
      sectionOf(doc, "Heads up").fromCall = "Check the rollout.";
    });
    const before = snapshot(site);
    const report = await call(site, {
      review: {
        notes: [
          { section: "sprint_details", text: "  priya was out   on MONDAY. " },
          { section: "sprint_retrospective", text: "the retro ran long." },
          { section: "heads up", text: "CHECK the  rollout." },
        ],
      },
    });
    assert.equal(report.review.action, "keep");
    assert.deepEqual(report.notes, []);
    assert.deepEqual(snapshot(site), before);
  });

  it("keeps a different note, writing the call's text in a note instead, and fills a note of only spaces", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      doc.details.fromCall = "Priya was out on Monday.";
      doc.retro = { fromCall: "The retro ran long." };
      sectionOf(doc, "Heads up").fromCall = "Check the rollout.";
      sectionOf(doc, "Sprint Backlog").fromCall = "   ";
    });
    const report = await call(site, {
      review: {
        notes: [
          { section: "sprint_details", text: "Priya was out all week." },
          { section: "sprint_retrospective", text: "The retro was short." },
          { section: "Heads up", text: "Something else entirely." },
          { section: "sprint_backlog", text: "Two rows moved." },
        ],
      },
    });
    const doc = review(site);
    assert.equal(doc.details.fromCall, "Priya was out on Monday.");
    assert.equal(doc.retro.fromCall, "The retro ran long.");
    assert.equal(sectionOf(doc, "Heads up").fromCall, "Check the rollout.");
    assert.equal(sectionOf(doc, "Sprint Backlog").fromCall, "Two rows moved.");
    assert.deepEqual(report.review.changes, ["1 FROM CALL note"]);
    assert.deepEqual(report.notes, [
      'Review 9\'s sprint_details already has a FROM CALL note, so the call\'s was not written: "Priya was out all week."',
      'Review 9\'s sprint_retrospective already has a FROM CALL note, so the call\'s was not written: "The retro was short."',
      'Review 9\'s "Heads up" already has a FROM CALL note, so the call\'s was not written: "Something else entirely."',
    ]);
  });

  it("skips a section the document lacks, listing the sections it has, and a note with no section or no text", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { notes: [{ section: "rnd", text: "Nothing to say." }, { section: "Sprint Backlog" }, { text: "Where?" }, { section: "Planning Notes", text: "Not a section" }] } });
    assert.equal(report.review.action, "keep");
    assert.match(report.notes[0], /^Review 9 has no section "rnd", so its note was skipped\. Its sections are: sprint_details, internal_hours, sprint_backlog, "Demo Schedule", "Footnotes", "Heads up", recent_velocity, ai_tool_usage, ai_stats, project_snapshot, sprint_retrospective\.$/);
    assert.equal(report.notes[1], 'review.notes[1] needs a "section" and some "text", so it was skipped.');
    assert.equal(report.notes[2], 'review.notes[2] needs a "section" and some "text", so it was skipped.');
    assert.match(report.notes[3], /^Review 9 has no section "Planning Notes"/);
  });

  it("skips a note that two sections answer to, by heading or by id, and writes it to neither", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => doc.sections.push({ _template: "text", heading: "heads  UP" }));
    edit(site, FORECAST, (doc) => doc.sections.push(structuredClone(sectionOf(doc, "Sprint Backlog"))));
    const before = snapshot(site);
    const report = await call(site, { review: { notes: [{ section: "Heads up", text: "Check the rollout." }] }, forecast: { notes: [{ section: "sprint_backlog", text: "Two rows moved." }] } });
    assert.deepEqual(snapshot(site), before);
    assert.deepEqual(report.notes, [
      'Review 9 has 2 sections that "Heads up" names, so its note was skipped. Give one of them another heading at /admin first.',
      'Forecast 10 has 2 sections that "sprint_backlog" names, so its note was skipped. Give one of them another heading at /admin first.',
    ]);
  });

  it("does not offer the Retrospective on a forecast, and says so", async () => {
    const site = await sprintSite();
    const report = await call(site, { forecast: { notes: [{ section: "sprint_retrospective", text: "Not here." }] } });
    assert.match(report.notes[0], /^Forecast 10 has no section "sprint_retrospective", so its note was skipped\. Its sections are: forecast_sprint_details, forecast_the_team, forecast_sprint_backlog, "Demo Schedule", forecast_ai_stats\.$/);
  });
});

describe("call, Call notes blocks", () => {
  const headings = (doc) => doc.sections.map((section) => section.heading);

  it("adds a block after the section it names, with its label, position and plain text escaped like a caption", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { callNotes: [{ heading: "Decisions", body: "We decided web#101 ships first, and *only* then web#102.", label: "Review notes", top: true, placement: "after:sprint_backlog" }] } });
    const doc = review(site);
    const at = headings(doc).indexOf("Sprint Backlog");
    assert.equal(doc.sections[at + 1].heading, "Decisions");
    assert.deepEqual(doc.sections[at + 1], { _template: "callNotes", heading: "Decisions", label: "Review notes", body: "We decided web#101 ships first, and \\*only\\* then web#102.\n", top: true });
    assert.deepEqual(Object.keys(doc.sections[at + 1]), ["_template", "heading", "label", "body", "top"]);
    assert.deepEqual(report.review.changes, ["1 Call notes block"]);
  });

  it("goes after the subsections that follow the section it is placed after, so it takes none of them with it", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      const at = headings(doc).indexOf("Sprint Backlog");
      doc.sections.splice(at + 1, 0, { _template: "text", heading: "Carried over", subsection: true, body: "Two rows carried from Sprint 8.\n" }, { _template: "text", heading: "Also carried", subsection: true, body: "Another.\n" });
    });
    await call(site, { review: { callNotes: [{ heading: "Decisions", body: "We decided Example.Web#101 ships first.", top: true, placement: "after:sprint_backlog" }] } });
    const found = headings(review(site));
    const at = found.indexOf("Sprint Backlog");
    assert.deepEqual(found.slice(at, at + 5), ["Sprint Backlog", "Carried over", "Also carried", "Decisions", "Demo Schedule"]);
  });

  it("finds the section a profile id names when the team changed its heading's case or spacing, as the list names it", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.sections.find((section) => section.heading === "Sprint Backlog").heading = "Sprint  backlog"));
    assert.equal(listed(site).review.sections.find((section) => section.heading === "Sprint  backlog").id, "sprint_backlog");
    await call(site, { review: { callNotes: [{ heading: "Decisions", body: "We decided web#101 ships first.", placement: "after:sprint_backlog" }] } });
    const found = headings(review(site));
    assert.equal(found[found.indexOf("Sprint  backlog") + 1], "Decisions");
  });

  it("goes below the figures a table_and_image section keeps under its table", async () => {
    const site = makeSite(previousSprints);
    await write(site, { extras: variant("extras.json", (data) => data.custom_sections.push({ id: "load-test", title: "Load test", type: "table_and_image", columns: ["Run", "p95"], placement: "after:sprint_backlog" })) });
    await call(site, { review: { callNotes: [{ heading: "Decisions", body: "We decided to rerun the load test.", placement: "after:Load test" }] } });
    const { sections } = review(site);
    const at = headings(review(site)).indexOf("Load test");
    assert.deepEqual(sections.slice(at, at + 3).map((section) => [section._template, section.heading ?? null, Boolean(section.subsection)]), [["table", "Load test", false], ["figures", null, true], ["callNotes", "Decisions", false]]);
  });

  it("puts a block with no placement after the last section, and reads a placement of a section's heading or of the top", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      review: {
        callNotes: [
          { heading: "Last", body: "At the end." },
          { heading: "After the schedule", body: "Next to the demos.", placement: "after:Demo Schedule" },
          { heading: "First", body: "At the top.", placement: "after:sprint_details" },
          { heading: "After the retro", body: "Past the sections.", placement: "after:sprint_retrospective" },
        ],
      },
    });
    const found = headings(review(site));
    assert.equal(found[0], "First");
    assert.equal(found[found.indexOf("Demo Schedule") + 1], "After the schedule");
    assert.deepEqual(found.slice(-2), ["Last", "After the retro"]);
    assert.deepEqual(report.review.changes, ["4 Call notes blocks"]);
    assert.deepEqual(report.notes, []);
  });

  it("goes at the end, with a note, when the placement names a section the document lacks", async () => {
    const site = await sprintSite();
    const report = await call(site, { forecast: { callNotes: [{ heading: "Capacity", body: "Sam is out.", placement: "after:rnd" }, { heading: "Odd", body: "Odd placement.", placement: "before:x" }] } });
    assert.deepEqual(headings(forecast(site)).slice(-2), ["Capacity", "Odd"]);
    assert.deepEqual(report.notes, [
      'Call notes block "Capacity" asked to go after "rnd", which this forecast does not have, so it went at the end.',
      'forecast.callNotes[1].placement must look like "after:sprint_backlog", so the block went at the end.',
    ]);
  });

  it("keeps the file's order for blocks placed after the same section", async () => {
    const site = await sprintSite();
    const block = (heading, placement) => ({ heading, body: `${heading}.`, placement });
    await call(site, {
      review: { callNotes: [block("First", "after:sprint_backlog"), block("Second", "after:sprint_backlog"), block("Top one", "after:sprint_details"), block("Top two", "after:sprint_details")] },
    });
    const found = headings(review(site));
    assert.deepEqual(found.slice(0, 2), ["Top one", "Top two"]);
    assert.deepEqual(found.slice(found.indexOf("Sprint Backlog") + 1, found.indexOf("Sprint Backlog") + 3), ["First", "Second"]);
  });

  it("goes after a section whose heading ends in references, rather than at the end", async () => {
    const site = makeSite(previousSprints);
    await write(site, { extras: variant("extras.json", (data) => data.custom_sections.push({ id: "client-references", title: "Client references", placement: "after:sprint_backlog" })) });
    const report = await call(site, { review: { callNotes: [{ heading: "Decisions", body: "We asked two clients.", placement: "after:Client references" }] } });
    const found = headings(review(site));
    assert.equal(found[found.indexOf("Client references") + 1], "Decisions");
    assert.deepEqual(report.notes, []);
  });

  it("gives a block that is already there a blank body, changes nothing for the same body, and keeps a different one", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      review: { callNotes: [{ heading: "backlog changes from Sprint 8 planning", body: "Moved three rows." }] },
      forecast: { callNotes: [{ heading: "Planning Notes", body: "We planned 27 points." }] },
    });
    const carried = review(site).sections.find((section) => section.heading === "Backlog Changes from Sprint 8 Planning");
    assert.deepEqual([carried.label, carried.top, carried.body], ["PLANNING", true, "Moved three rows.\n"]);
    assert.equal(review(site).sections.filter((section) => section._template === "callNotes").length, 1);
    assert.deepEqual([report.review.changes, report.forecast.changes], [["1 Call notes block"], ["1 Call notes block"]]);
    const again = await call(site, {
      review: { callNotes: [{ heading: "Backlog Changes from Sprint 8 Planning", body: "  moved three   rows. " }] },
      forecast: { callNotes: [{ heading: "Planning Notes", body: "We planned 30 points." }] },
    });
    assert.equal(again.review.action, "keep");
    assert.equal(again.forecast.action, "keep");
    assert.deepEqual(again.notes, ['Forecast 10\'s Call notes block "Planning Notes" already has notes, so the call\'s were not written: "We planned 30 points."']);
    assert.equal(forecast(site).sections.find((section) => section.heading === "Planning Notes").body, "We planned 27 points.\n");
  });

  it("skips a block whose heading two blocks have, and fills neither", async () => {
    const site = await sprintSite();
    edit(site, FORECAST, (doc) => doc.sections.push(...["Decisions", "decisions "].map((heading) => ({ _template: "callNotes", heading, body: "" }))));
    const before = snapshot(site);
    const report = await call(site, { forecast: { callNotes: [{ heading: "Decisions", body: "We chose the audit trail." }] } });
    assert.deepEqual(snapshot(site), before);
    assert.deepEqual(report.notes, ['Forecast 10 has 2 Call notes blocks headed "Decisions", so the call\'s block was skipped. Give one of them another heading at /admin first.']);
  });

  it("knows a block with no heading by its body", async () => {
    const site = await sprintSite();
    await call(site, { review: { callNotes: [{ body: "Notes with no heading." }] } });
    const added = review(site).sections.at(-1);
    assert.deepEqual(added, { _template: "callNotes", body: "Notes with no heading.\n" });
    const again = await call(site, { review: { callNotes: [{ body: "notes   with no heading." }] } });
    assert.equal(again.review.action, "keep");
    assert.equal(review(site).sections.filter((section) => section._template === "callNotes").length, 2);
  });

  it("keeps a { markdown } body as written, and notes a body that is missing or blank", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { callNotes: [{ heading: "Actions", body: { markdown: "- Sam: send the invoice\n- Priya: book the demo" } }, { heading: "Empty" }, { heading: "Blank", body: "  " }] } });
    assert.equal(review(site).sections.find((section) => section.heading === "Actions").body, "- Sam: send the invoice\n- Priya: book the demo\n");
    assert.equal(review(site).sections.some((section) => ["Empty", "Blank"].includes(section.heading)), false);
    assert.deepEqual(report.notes, ['review.callNotes[1] has no body, so it was skipped.', 'review.callNotes[2] has no body, so it was skipped.']);
  });
});

describe("call, the retro", () => {
  it("adds each entry as a bullet, escaping plain text and keeping { markdown } as written, and Tina reads them back as one list", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      review: {
        retro: {
          wentWell: ["Pairing on billing", { markdown: "**Fast** reviews, see [the PR](https://example.com/pr/1)" }],
          didntGoWell: ["Flaky <CI> & slow *builds*"],
          improvements: ["Raise vendor risk early"],
        },
      },
    });
    const { retro } = review(site);
    assert.deepEqual(Object.keys(retro), ["wentWell", "didntGoWell", "improvements"]);
    assert.equal(retro.wentWell, "* Pairing on billing\n* **Fast** reviews, see [the PR](https://example.com/pr/1)\n");
    assert.equal(retro.didntGoWell, "* Flaky \\<CI> \\& slow \\*builds\\*\n");
    assert.deepEqual(blocksOf(retro.wentWell).map((block) => block.type), ["ul"]);
    assert.deepEqual(entriesOf(retro.wentWell), ["Pairing on billing", "Fast reviews, see the PR"]);
    assert.deepEqual(entriesOf(retro.didntGoWell), ["Flaky <CI> & slow *builds*"]);
    assert.deepEqual(report.review.changes, ["4 retro entries"]);
  });

  it("adds to what a column holds: under a list in its own mark, numbering on, and after a blank line when it holds a paragraph", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => {
      doc.retro = { wentWell: "We shipped the billing queue.\n", didntGoWell: "- Slow reviews\n- Flaky CI\n", improvements: "1. Write the plan first\n2. Pair more\n", fromCall: "Short retro." };
    });
    await call(site, { review: { retro: { wentWell: ["Pairing worked"], didntGoWell: ["Late handovers"], improvements: ["Share the board earlier"] } } });
    const { retro } = review(site);
    assert.equal(retro.wentWell, "We shipped the billing queue.\n\n* Pairing worked\n");
    assert.equal(retro.didntGoWell, "- Slow reviews\n- Flaky CI\n- Late handovers\n");
    assert.equal(retro.improvements, "1. Write the plan first\n2. Pair more\n3. Share the board earlier\n");
    assert.equal(retro.fromCall, "Short retro.");
    assert.deepEqual(blocksOf(retro.wentWell).map((block) => block.type), ["p", "ul"]);
    assert.deepEqual(blocksOf(retro.didntGoWell).map((block) => block.type), ["ul"]);
    assert.deepEqual(entriesOf(retro.didntGoWell), ["Slow reviews", "Flaky CI", "Late handovers"]);
    assert.deepEqual(blocksOf(retro.improvements).map((block) => block.type), ["ol"]);
    assert.deepEqual(entriesOf(retro.improvements), ["Write the plan first", "Pair more", "Share the board earlier"]);
  });

  it("skips an entry the column holds, ignoring case, spacing and markdown marks, and an entry given twice", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.retro = { wentWell: "* **Pairing**   worked\n* Fast [reviews](https://example.com)\n", didntGoWell: "Flaky CI\n" }));
    const report = await call(site, { review: { retro: { wentWell: ["pairing worked", "FAST REVIEWS", "New one", "new one"], didntGoWell: ["flaky ci", "Another"] } } });
    const { retro } = review(site);
    assert.equal(retro.wentWell, "* **Pairing**   worked\n* Fast [reviews](https://example.com)\n* New one\n");
    assert.equal(retro.didntGoWell, "Flaky CI\n\n* Another\n");
    assert.deepEqual(report.review.changes, ["2 retro entries"]);
  });

  it("adds a { markdown } entry with a nested list once, on a second run and after Tina saves the column again", async () => {
    const site = await sprintSite();
    const parts = { review: { retro: { improvements: [{ markdown: "Tighten the release checklist:\n- run the smoke test\n- tag the build" }] } } };
    await call(site, parts);
    assert.equal(review(site).retro.improvements, "* Tighten the release checklist:\n  - run the smoke test\n  - tag the build\n");
    const first = snapshot(site);
    const again = await call(site, parts);
    assert.equal(again.review.action, "keep");
    assert.deepEqual(snapshot(site), first);
    edit(site, REVIEW, (doc) => (doc.retro.improvements = resave(doc.retro.improvements)));
    assert.equal(review(site).retro.improvements, "* Tighten the release checklist:\n  * run the smoke test\n  * tag the build\n");
    const saved = snapshot(site);
    const afterSave = await call(site, parts);
    assert.equal(afterSave.review.action, "keep");
    assert.deepEqual(snapshot(site), saved);
  });

  it("adds a { markdown } entry that starts with a list mark as one item of the column's list, once, after Tina saves it too", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.retro = { improvements: "1. Write the plan first\n\n   It saved a day.\n" }));
    const parts = { review: { retro: { wentWell: [{ markdown: "- Pairing worked" }, { markdown: "> Fast reviews" }], improvements: [{ markdown: "1. Pair more" }] } } };
    const report = await call(site, parts);
    const { retro } = review(site);
    assert.equal(retro.wentWell, "* Pairing worked\n* > Fast reviews\n");
    assert.equal(retro.improvements, "1. Write the plan first\n\n   It saved a day.\n2. Pair more\n");
    assert.deepEqual(blocksOf(retro.wentWell).map((block) => [block.type, block.children.length]), [["ul", 2]]);
    assert.deepEqual(blocksOf(retro.improvements).map((block) => [block.type, block.children.length]), [["ol", 2]]);
    assert.deepEqual(report.review.changes, ["3 retro entries"]);
    const first = snapshot(site);
    assert.equal((await call(site, parts)).review.action, "keep");
    assert.deepEqual(snapshot(site), first);
    edit(site, REVIEW, (doc) => {
      doc.retro.wentWell = resave(doc.retro.wentWell);
      doc.retro.improvements = resave(doc.retro.improvements);
    });
    const saved = snapshot(site);
    assert.equal((await call(site, parts)).review.action, "keep");
    assert.deepEqual(snapshot(site), saved);
  });

  it("recognises an entry and a Call notes body that hold a web address with underscores after Tina links it", async () => {
    const site = await sprintSite();
    const url = "https://dev.azure.com/acme/web/_workitems/edit/412";
    const parts = { review: { retro: { wentWell: [`Fixed the login bug ${url}`] }, callNotes: [{ heading: "Decisions", body: `Track it in ${url}` }] } };
    await call(site, parts);
    edit(site, REVIEW, (doc) => {
      doc.retro.wentWell = resave(doc.retro.wentWell);
      sectionOf(doc, "Decisions").body = resave(sectionOf(doc, "Decisions").body);
    });
    assert.match(review(site).retro.wentWell, /^\* Fixed the login bug \[https:\/\/dev\.azure\.com\/acme\/web\/\\_workitems\/edit\/412\]\(/);
    const saved = snapshot(site);
    const again = await call(site, parts);
    assert.equal(again.review.action, "keep");
    assert.deepEqual(again.notes, []);
    assert.deepEqual(snapshot(site), saved);
  });

  it("changes nothing for entries it already holds, and leaves out a column the call does not name", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.retro = { wentWell: "* Pairing worked\n" }));
    const before = snapshot(site);
    const report = await call(site, { review: { retro: { wentWell: ["Pairing worked"], improvements: [], didntGoWell: null } } });
    assert.equal(report.review.action, "keep");
    assert.deepEqual(snapshot(site), before);
    assert.deepEqual(review(site).retro, { wentWell: "* Pairing worked\n" });
  });

  it("notes a retro column that is not markdown and a column it does not know, and leaves out an entry that is null", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.retro = { wentWell: { type: "root", children: [{ type: "p", children: [{ type: "text", text: "Typed in an older Tina" }] }] } }));
    const report = await call(site, { review: { retro: { wentWell: ["Pairing worked"], didntGoWell: [null, "Flaky CI"], surprises: ["x"] } } });
    assert.equal(review(site).retro.wentWell.type, "root");
    assert.equal(review(site).retro.didntGoWell, "* Flaky CI\n");
    assert.deepEqual(report.notes, [
      'The call file\'s "review.retro.surprises" is not a field the writer reads, so it was ignored.',
      'Review 9\'s "What went well" is not a markdown string, so the call\'s entries for it were left out.',
    ]);
  });

  it("writes no retro for a forecast, and says the field is not one it reads", async () => {
    const site = await sprintSite();
    const report = await call(site, { forecast: { retro: { wentWell: ["x"] }, snapshot: { open_items: 1 } } });
    assert.equal("retro" in forecast(site), false);
    assert.deepEqual(report.notes, ['The call file\'s "forecast.retro" is not a field the writer reads, so it was ignored.', 'The call file\'s "forecast.snapshot" is not a field the writer reads, so it was ignored.']);
  });
});

describe("call, the snapshot", () => {
  const cards = (doc) => Object.fromEntries(sectionOf(doc, "Overall Project Snapshot").items.map((card) => [card.label, card.value]));

  it("replaces a card's value, formatting a number as the writer does, and keeps the label", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { snapshot: { open_items: 41, committed: "37", avg_velocity: 22.54, backlog_ready: 150 } } });
    assert.deepEqual(cards(review(site)), { "Open Items": "41", "Committed (S10)": "37", "Avg Velocity": "22.5", "Backlog Ready": "150" });
    assert.deepEqual(report.review.changes, ["4 snapshot cards"]);
  });

  it("reads a key spelled as the card's label, and changes nothing for a value the card holds", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { snapshot: { "Open Items": 40, "Committed (next Sprint)": 38, "Backlog Ready": "134" } } });
    assert.deepEqual(cards(review(site)), { "Open Items": "40", "Committed (S10)": "38", "Avg Velocity": "21.5", "Backlog Ready": "134" });
    assert.deepEqual(report.review.changes, ["1 snapshot card"]);
  });

  it("skips a key that names no card, with the cards the document has, and a value that is blank", async () => {
    const site = await sprintSite();
    const report = await call(site, { review: { snapshot: { unknown_card: 3, open_items: "  ", committed: "", backlog_ready: null, avg_velocity: Infinity } } });
    assert.equal(report.review.action, "keep");
    assert.deepEqual(report.notes, [
      'Review 9 has no snapshot card "unknown_card", so its value was skipped. Its cards are: Open Items, Committed (S10), Avg Velocity, Backlog Ready. The starter\'s cards are open_items, committed, avg_velocity, backlog_ready.',
      'review.snapshot["open_items"] must be a number or text, so it was skipped.',
    ]);
  });

  it("fills the Cards section write fills and no other, so a snapshot renamed in Tina is skipped by both", async () => {
    const site = await sprintSite();
    const values = (heading) => sectionOf(review(site), heading).items.map((card) => card.value);
    // write fills a blank card, so blank cards show which section it fills: the snapshot gets its values back, the renamed one stays blank.
    const blanks = (heading) => edit(site, REVIEW, (doc) => sectionOf(doc, heading).items.forEach((card) => (card.value = "")));
    blanks("Overall Project Snapshot");
    await write(site);
    assert.deepEqual(values("Overall Project Snapshot"), ["40", "36", "21.5", "134"]);
    edit(site, REVIEW, (doc) => (sectionOf(doc, "Overall Project Snapshot").heading = "Project health"));
    assert.deepEqual(listed(site).review.snapshot, {});
    const report = await call(site, { review: { snapshot: { open_items: 41 } } });
    assert.equal(report.review.action, "keep");
    assert.match(report.notes[0], /^Review 9 has no snapshot card "open_items", so its value was skipped\. It has no snapshot cards\./);
    blanks("Project health");
    await write(site);
    assert.deepEqual(values("Project health"), ["", "", "", ""]);
  });

  it("skips the snapshot when the review has two of the sections write fills, and writes to neither", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => doc.sections.push(structuredClone(sectionOf(doc, "Overall Project Snapshot"))));
    const before = snapshot(site);
    const report = await call(site, { review: { snapshot: { open_items: 41 } } });
    assert.deepEqual(snapshot(site), before);
    assert.deepEqual(report.notes, ['Review 9 has 2 "Overall Project Snapshot" sections, so the snapshot values were skipped. Remove or rename the extra one at /admin first.']);
    assert.equal((await call(site, { review: { snapshot: { open_items: "" } } })).notes.length, 0);
  });

  it("says a review with no cards has none", async () => {
    const site = await sprintSite();
    edit(site, REVIEW, (doc) => (doc.sections = doc.sections.filter((section) => section._template !== "cards")));
    const report = await call(site, { review: { snapshot: { open_items: 1 } } });
    assert.match(report.notes[0], /^Review 9 has no snapshot card "open_items", so its value was skipped\. It has no snapshot cards\. The starter's cards are /);
  });
});

describe("call, a second run, a dry run and the migrations", () => {
  it("writes everything the file names, and a second run with the same file changes nothing", async () => {
    const site = await sprintSite();
    const first = await call(site, FULL);
    assert.deepEqual(Object.keys(first), ["dry", "sprint", "migrations", "review", "forecast", "notes", "lines"]);
    assert.deepEqual(first.review, {
      action: "update",
      number: 9,
      changes: ["1 attendee", "1 goal outcome", "1 goal added", "2 item statuses", "4 retro entries", "2 snapshot cards", "4 FROM CALL notes", "1 Call notes block", "Sprint 9 Delivered 10 -> 18"],
    });
    assert.deepEqual(first.forecast, { action: "update", number: 10, changes: ["1 attendee", "1 goal chosen", "1 goal added", "1 item status", "2 FROM CALL notes", "1 Call notes block"] });
    assert.deepEqual(first.notes, []);
    assert.deepEqual(first.lines, [
      "Updated review 9: 1 attendee, 1 goal outcome, 1 goal added, 2 item statuses, 4 retro entries, 2 snapshot cards, 4 FROM CALL notes, 1 Call notes block, Sprint 9 Delivered 10 -> 18.",
      "Updated forecast 10: 1 attendee, 1 goal chosen, 1 goal added, 1 item status, 2 FROM CALL notes, 1 Call notes block.",
    ]);
    const written = snapshot(site);
    const second = await call(site, FULL);
    assert.deepEqual(snapshot(site), written);
    assert.deepEqual(second.review, { action: "keep", number: 9, changes: [] });
    assert.deepEqual(second.forecast, { action: "keep", number: 10, changes: [] });
    assert.deepEqual(second.notes, []);
    assert.deepEqual(second.lines, ["Kept review 9 as it is: the call file changes nothing in it.", "Kept forecast 10 as it is: the call file changes nothing in it."]);
  });

  it("saves a file with two-space indent and a closing newline, and fields in the order the form shows them", async () => {
    const site = await sprintSite();
    await call(site, FULL);
    for (const file of [REVIEW, FORECAST]) {
      const text = readFileSync(join(site, file), "utf8");
      assert.equal(text, `${JSON.stringify(readSite(site, file), null, 2)}\n`);
    }
    assert.deepEqual(Object.keys(review(site).details), ["startDate", "endDate", "workingDays", "publicHolidays", "productOwner", "attendees", "recordingUrl", "fromCall"]);
    assert.deepEqual(Object.keys(review(site).goals[0]), ["status", "title", "text", "fromCall"]);
    assert.deepEqual(Object.keys(review(site).retro), ["wentWell", "didntGoWell", "improvements", "fromCall"]);
  });

  it("does not touch a document the file does not name, and says so", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const report = await call(site, { forecast: { attendees: ["Tom Reyes"] } });
    const after = snapshot(site);
    assert.equal(after[REVIEW], before[REVIEW]);
    assert.notEqual(after[FORECAST], before[FORECAST]);
    assert.deepEqual(report.lines, ['Left review 9 alone: the call file has no "review".', "Updated forecast 10: 1 attendee."]);
    assert.deepEqual(report.review, { action: "skip", number: 9, changes: [] });
  });

  it("changes only the files under content/ for review N and forecast N+1", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    await call(site, FULL);
    const changed = Object.keys(snapshot(site)).filter((path) => snapshot(site)[path] !== before[path]);
    assert.deepEqual(changed.sort(), [FORECAST, REVIEW]);
  });

  it("previews with --dry-run on the same words, and writes nothing", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const report = await call(site, FULL, { dry: true });
    assert.equal(report.dry, true);
    assert.deepEqual(report.lines.slice(0, 3), [
      "Dry run: nothing is written.",
      "Would update review 9: 1 attendee, 1 goal outcome, 1 goal added, 2 item statuses, 4 retro entries, 2 snapshot cards, 4 FROM CALL notes, 1 Call notes block, Sprint 9 Delivered 10 -> 18.",
      "Would update forecast 10: 1 attendee, 1 goal chosen, 1 goal added, 1 item status, 2 FROM CALL notes, 1 Call notes block.",
    ]);
    assert.deepEqual(snapshot(site), before);
    assert.equal(report.review.action, "update");
    assert.deepEqual((await call(site, FULL)).review.changes, report.review.changes);
  });

  it("brings an older site up to date first, then writes the call, and a dry run on it writes neither", async () => {
    const site = makeSite(oldShapeSprints);
    const before = snapshot(site);
    const parts = { sprint: 8, review: { attendees: ["Mei Tanaka"], goals: [{ number: 1, fromCall: "Held up." }] } };
    const dry = await writeCall(site, { file: jsonFile({ format: 1, ...parts }), dry: true });
    assert.deepEqual(snapshot(site), before);
    assert.equal(dry.lines[0], "Dry run: nothing is written.");
    assert.deepEqual(dry.lines.slice(1, 3), ["Would update review 8: 1 attendee, 1 FROM CALL note.", 'Left forecast 9 alone: the call file has no "forecast".']);
    assert.ok(dry.migrations.changed.includes("content/sprint-review/sprint-8.json"));
    const real = await writeCall(site, { file: jsonFile({ format: 1, ...parts }) });
    assert.deepEqual(real.lines.slice(0, 2), ["Updated review 8: 1 attendee, 1 FROM CALL note.", 'Left forecast 9 alone: the call file has no "forecast".']);
    assert.ok(real.lines.length > 2, "the migrations are named after the documents");
    const doc = readSite(site, "content/sprint-review/sprint-8.json");
    assert.equal(doc.details.attendees, "Sam Lee, Priya Nair, Jordan Blake, Mei Tanaka");
    assert.equal(doc.goals[0].fromCall, "Held up.");
    assert.equal("attendees" in doc, false);
    assert.equal(readSite(site, "content/sprint-forecast/sprint-9.json").details.attendees, "Sam Lee, Priya Nair");
    const again = await writeCall(site, { file: jsonFile({ format: 1, ...parts }) });
    assert.deepEqual(again.lines, ["Kept review 8 as it is: the call file changes nothing in it.", 'Left forecast 9 alone: the call file has no "forecast".']);
  });
});

describe("call, and a write that follows it", () => {
  const row = (site) => sectionOf(review(site), "Sprint Backlog").items.find((each) => each.id === "Example.Web#101");
  const backlogLine = (report) => report.lines.find((line) => /review 9/i.test(line));

  it("lets write refresh a row status the call set, while the review holds no sign of a finished meeting", async () => {
    const site = await sprintSite();
    await call(site, { review: { items: [{ item: "Example.Web#101", status: "blocked" }] } });
    assert.equal(row(site).status, "blocked");
    assert.match(backlogLine(await write(site)), /^Refreshed review 9: .*status blocked -> done/);
    assert.equal(row(site).status, "done");
  });

  it("lets write keep the review once the call wrote a goal outcome or a retro entry", async () => {
    for (const parts of [{ goals: [{ number: 1, status: "done" }] }, { retro: { wentWell: ["Pairing worked"] } }]) {
      const site = await sprintSite();
      await call(site, { review: { items: [{ item: "Example.Web#101", status: "blocked" }], ...parts } });
      assert.match(backlogLine(await write(site)), /^Kept review 9 as it is: it already holds (goal outcomes|retro entries), so its meeting looks done\./);
      assert.equal(row(site).status, "blocked");
    }
  });

  it("lets write refresh a forecast row status the call set, once the board holds items for the next Sprint", async () => {
    const cache = variant("cache.json", (data) => (data.next_sprint_items = data.items.filter((item) => item.type !== "pull_request" && item.status !== "Done").slice(0, 4)));
    const site = makeSite(previousSprints);
    await write(site, { cache });
    const { id, status: planned } = sectionOf(forecast(site), "Sprint Backlog").items[0];
    const planRow = () => sectionOf(forecast(site), "Sprint Backlog").items.find((each) => each.id === id);
    await call(site, { forecast: { items: [{ item: id, status: planned === "blocked" ? "done" : "blocked" }], goals: [{ title: "New one", text: "Another goal" }] } });
    assert.notEqual(planRow().status, planned);
    assert.match((await write(site, { cache })).lines.find((line) => /forecast 10/i.test(line)), /^Refreshed forecast 10 against the board: .*status/);
    assert.equal(planRow().status, planned);
    assert.equal(forecast(site).goals.at(-1).title, "New one", "the goal the call added stays");
  });
});

describe("call, a file it stops on", () => {
  const stops = async (site, parts, message, options) => {
    const before = snapshot(site);
    await assert.rejects(call(site, parts, options), message);
    assert.deepEqual(snapshot(site), before, "nothing is written");
  };

  it("stops when the file names a review that is not on the site, names the fix, and writes nothing", async () => {
    const site = makeSite();
    await stops(site, { review: { attendees: ["Mei Tanaka"] } }, /The call file has "review", but review 9 is not on the site \(content\/sprint-review\/sprint-9\.json\)\. Write the Sprint first with write-sprint --cache, then run call again\. Nothing was changed\./);
  });

  it("stops when the file names a forecast that is not on the site, before it changes the review", async () => {
    const site = await sprintSite();
    rmSync(join(site, FORECAST));
    await stops(site, { review: { attendees: ["Mei Tanaka"] }, forecast: { attendees: ["Tom Reyes"] } }, /The call file has "forecast", but forecast 10 is not on the site \(content\/sprint-forecast\/sprint-10\.json\)\. Write the Sprint first with write-sprint --cache/);
  });

  it("names both when both are missing", async () => {
    await stops(makeSite(), { review: {}, forecast: {} }, /The call file has "review", but review 9 is not on the site .* The call file has "forecast", but forecast 10 is not on the site /);
  });

  it("does not need a document the file does not name", async () => {
    const site = await sprintSite();
    rmSync(join(site, FORECAST));
    const report = await call(site, { review: { attendees: ["Mei Tanaka"] } });
    assert.deepEqual(report.lines, ["Updated review 9: 1 attendee.", 'Left forecast 10 alone: the call file has no "forecast".']);
  });

  it("says what was saved and what was not when the forecast cannot be saved after the review was", async () => {
    const site = await sprintSite();
    chmodSync(join(site, FORECAST), 0o444);
    await assert.rejects(call(site, { review: { attendees: ["Mei Tanaka"] }, forecast: { attendees: ["Tom Reyes"] } }), /forecast 10 could not be saved \(content\/sprint-forecast\/sprint-10\.json\): .*\. Saved: review 9\. Not saved: forecast 10\. Fix the cause and run the same call file again\./);
    assert.equal(review(site).details.attendees.includes("Mei Tanaka"), true, "the review is saved");
    assert.equal(forecast(site).details.attendees.includes("Tom Reyes"), false);
  });

  it("stops on a Sprint file that is not JSON, and names it", async () => {
    const site = await sprintSite();
    writeFileSync(join(site, REVIEW), "{ not json");
    await stops(site, { review: { attendees: ["Mei Tanaka"] } }, /content\/sprint-review\/sprint-9\.json is not valid JSON/);
    writeFileSync(join(site, REVIEW), "[1]");
    await stops(site, { review: { attendees: ["Mei Tanaka"] } }, /content\/sprint-review\/sprint-9\.json must hold one JSON object\./);
  });

  it("checks the format the way the cache and the extras do", async () => {
    const site = await sprintSite();
    const file = (data) => jsonFile(data, "call.json");
    await assert.rejects(writeCall(site, { sprint: 9, file: file({ review: {} }) }), /call\.json has no "format" field\. Add "format": 1\./);
    await assert.rejects(writeCall(site, { sprint: 9, file: file({ format: 2, review: {} }) }), /call\.json is input format 2, and this writer reads format 1\. Merge the starter's latest changes into the site/);
    await assert.rejects(writeCall(site, { sprint: 9, file: file({ format: "1", review: {} }) }), /"format": "1", which is not a whole number of 1 or more/);
    await assert.rejects(writeCall(site, { sprint: 9, file: file([1]) }), /call\.json must hold one JSON object\./);
    await assert.rejects(writeCall(site, { sprint: 9, file: join(scratch(), "none.json") }), /The call file .*none\.json not found\./);
    const broken = join(scratch(), "broken.json");
    writeFileSync(broken, "{ nope");
    await assert.rejects(writeCall(site, { sprint: 9, file: broken }), /broken\.json is not valid JSON/);
  });

  it("refuses a field of the wrong type before it changes anything, naming the field", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const wrong = [
      [{ review: { attendees: "Sam" } }, /has "review\.attendees" as a string, and it must be an array\./],
      [{ review: { goals: { number: 1 } } }, /has "review\.goals" as an object, and it must be an array\./],
      [{ review: { items: 3 } }, /has "review\.items" as a number, and it must be an array\./],
      [{ forecast: { notes: true } }, /has "forecast\.notes" as true or false, and it must be an array\./],
      [{ forecast: { callNotes: "x" } }, /has "forecast\.callNotes" as a string, and it must be an array\./],
      [{ review: { retro: { wentWell: "Pairing" } } }, /has "review\.retro\.wentWell" as a string, and it must be an array\./],
      [{ review: { retro: { improvements: {} } } }, /has "review\.retro\.improvements" as an object, and it must be an array\./],
      [{ review: [] }, /has "review" as an array, and it must be an object\./],
      [{ forecast: "x" }, /has "forecast" as a string, and it must be an object\./],
      [{ statusMap: ["UAT"] }, /has "statusMap" as an array, and it must be an object\./],
      [{ review: { retro: ["a"] } }, /has "review\.retro" as an array, and it must be an object\./],
      [{ review: { snapshot: 3 } }, /has "review\.snapshot" as a number, and it must be an object\./],
    ];
    for (const [parts, message] of wrong) await assert.rejects(call(site, parts), message, JSON.stringify(parts));
    assert.deepEqual(snapshot(site), before);
  });

  it("refuses a text, number or true-or-false field of the wrong type inside an entry, naming the field and the type it needs", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const wrong = [
      [
        { review: { goals: [{ number: 1, fromCall: 5, status: true }], notes: [{ section: "sprint_details", text: 42 }], callNotes: [{ heading: "Decisions", body: "x", top: "yes" }], snapshot: { open_items: false } } },
        /has "review\.goals\[0\]\.status" as true or false, and it must be a string\./,
      ],
      [{ review: { goals: [{ number: 1, fromCall: 5 }] } }, /has "review\.goals\[0\]\.fromCall" as a number, and it must be a string\./],
      [{ forecast: { goals: [{ title: ["Audit"] }] } }, /has "forecast\.goals\[0\]\.title" as an array, and it must be a string\./],
      [{ review: { goals: [{ number: true, status: "done" }] } }, /has "review\.goals\[0\]\.number" as true or false, and it must be a number or a string\./],
      [{ review: { items: [{ item: true, status: "done" }] } }, /has "review\.items\[0\]\.item" as true or false, and it must be a number or a string\./],
      [{ review: { items: [{ item: "Example.Web#103", status: 5 }] } }, /has "review\.items\[0\]\.status" as a number, and it must be a string\./],
      [{ review: { notes: [{ section: "sprint_details", text: 42 }] } }, /has "review\.notes\[0\]\.text" as a number, and it must be a string\./],
      [{ forecast: { notes: [{ section: {}, text: "Hi" }] } }, /has "forecast\.notes\[0\]\.section" as an object, and it must be a string\./],
      [{ review: { callNotes: [{ heading: "Decisions", body: "x", top: "yes" }] } }, /has "review\.callNotes\[0\]\.top" as a string, and it must be true or false\./],
      [{ review: { callNotes: [{ heading: "Decisions", body: 5 }] } }, /has "review\.callNotes\[0\]\.body" as a number, and it must be a string or \{ "markdown": "\.\.\." \}\./],
      [{ review: { callNotes: [{ heading: 3, body: "x" }] } }, /has "review\.callNotes\[0\]\.heading" as a number, and it must be a string\./],
      [{ forecast: { callNotes: [{ heading: "Capacity", body: "x", label: false }] } }, /has "forecast\.callNotes\[0\]\.label" as true or false, and it must be a string\./],
      [{ review: { callNotes: [{ heading: "Decisions", body: "x", placement: 4 }] } }, /has "review\.callNotes\[0\]\.placement" as a number, and it must be a string\./],
      [{ review: { attendees: [7, "Mei Tanaka"] } }, /has "review\.attendees\[0\]" as a number, and it must be a string\./],
      [{ forecast: { attendees: ["Tom Reyes", {}] } }, /has "forecast\.attendees\[1\]" as an object, and it must be a string\./],
      [{ review: { retro: { didntGoWell: [3, "Flaky CI"] } } }, /has "review\.retro\.didntGoWell\[0\]" as a number, and it must be a string or \{ "markdown": "\.\.\." \}\./],
      [{ review: { retro: { wentWell: [{ markdown: 5 }] } } }, /has "review\.retro\.wentWell\[0\]" as an object, and it must be a string or \{ "markdown": "\.\.\." \}\./],
      [{ review: { snapshot: { open_items: false } } }, /has "review\.snapshot\.open_items" as true or false, and it must be a number or a string\./],
      [{ review: { snapshot: { committed: { value: 1 } } } }, /has "review\.snapshot\.committed" as an object, and it must be a number or a string\./],
    ];
    for (const [parts, message] of wrong) await assert.rejects(call(site, parts), message, JSON.stringify(parts));
    assert.deepEqual(snapshot(site), before);
  });

  it("refuses a field of the wrong type in a dry run too", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    await assert.rejects(call(site, { review: { callNotes: [{ heading: "Decisions", body: "x", top: "yes" }] } }, { dry: true }), /has "review\.callNotes\[0\]\.top" as a string, and it must be true or false\./);
    assert.deepEqual(snapshot(site), before);
  });

  it("type checks every field the call file reads, so a field cannot be read without its check", async () => {
    const site = await sprintSite();
    for (const [array, fields] of [["goals", CALL_FIELDS.goals], ["items", CALL_FIELDS.items], ["notes", CALL_FIELDS.notes], ["callNotes", CALL_FIELDS.callNotes]]) {
      for (const field of fields) {
        const parts = { review: { [array]: [{ [field]: { wrong: "type" } }] } };
        await assert.rejects(call(site, parts), new RegExp(`has "review\\.${array}\\[0\\]\\.${field}" as an object`), `${array}.${field}`);
      }
    }
    assert.deepEqual(CALL_FIELDS.retro, Object.keys(RETRO_COLUMNS), "the retro columns it checks are the ones it writes");
  });

  it("reads null for a field inside an entry as left out", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      review: {
        attendees: [null],
        goals: [{ number: 1, title: null, text: null, status: "done", fromCall: null }],
        callNotes: [{ heading: "Decisions", body: "x", label: null, top: null, placement: null }],
        retro: { wentWell: [null, "Pairing worked"] },
        snapshot: { open_items: null },
      },
    });
    assert.deepEqual(report.notes, []);
    assert.deepEqual(report.review.changes, ["1 goal outcome", "1 retro entry", "1 Call notes block"]);
  });

  it("reads null as left out", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const report = await call(site, { review: { attendees: null, goals: null, items: null, notes: null, callNotes: null, retro: null, snapshot: null }, forecast: null, statusMap: null });
    assert.deepEqual(report.lines, ["Kept review 9 as it is: the call file changes nothing in it.", 'Left forecast 10 alone: the call file has no "forecast".']);
    assert.deepEqual(snapshot(site), before);
  });

  it("needs a Sprint from --sprint or from the file, and the two must agree", async () => {
    const site = await sprintSite();
    const parts = { review: { attendees: ["Mei Tanaka"] } };
    const without = jsonFile({ format: 1, ...parts });
    await assert.rejects(writeCall(site, { file: without }), /--sprint is required, or "sprint" in the call file\./);
    assert.equal((await writeCall(site, { sprint: 9, file: without })).sprint, 9);
    assert.equal((await writeCall(site, { file: callFile(parts) })).sprint, 9);
    assert.equal((await writeCall(site, { sprint: 9, file: callFile(parts) })).sprint, 9);
    await stops(site, parts, /The call file holds Sprint 9, not Sprint 10\. Pass a call file for Sprint 10, or leave out --sprint to use Sprint 9\./, { sprint: 10 });
    await assert.rejects(writeCall(site, { file: callFile({ ...parts, sprint: "nine" }) }), /"sprint" in the call file must be a whole number of 1 or more, not "nine"\./);
  });

  it("names a field the writer does not read, and writes the rest", async () => {
    const site = await sprintSite();
    const report = await call(site, {
      bogus: 1,
      review: { attendees: ["Mei Tanaka"], bogus: 1, goals: [{ number: 1, status: "done", colour: "red" }], items: [{ item: "Example.Web#103", status: "done", why: "x" }], notes: [{ section: "heads up", text: "Hi", extra: 1 }], callNotes: [{ heading: "A", body: "b", id: 1 }] },
      forecast: { attendees: ["Tom Reyes"], bogus: 2 },
    });
    assert.deepEqual(report.notes, [
      'The call file\'s "bogus" is not a field the writer reads, so it was ignored.',
      'The call file\'s "review.bogus" is not a field the writer reads, so it was ignored.',
      'The call file\'s "review.goals[0].colour" is not a field the writer reads, so it was ignored.',
      'The call file\'s "review.items[0].why" is not a field the writer reads, so it was ignored.',
      'The call file\'s "review.notes[0].extra" is not a field the writer reads, so it was ignored.',
      'The call file\'s "review.callNotes[0].id" is not a field the writer reads, so it was ignored.',
      'The call file\'s "forecast.bogus" is not a field the writer reads, so it was ignored.',
    ]);
    assert.equal(review(site).details.attendees.endsWith("Mei Tanaka"), true);
    assert.equal(report.lines.at(-1), 'NOTE: The call file\'s "forecast.bogus" is not a field the writer reads, so it was ignored.');
  });
});

describe("call on the command line", () => {
  it("writes from a file path, prints a line for each document, then the notes, and exits 0", async () => {
    const site = await sprintSite();
    const file = callFile({ review: { attendees: ["Mei Tanaka"], bogus: 1 }, forecast: { attendees: ["Tom Reyes"] } });
    const result = ran(site, ["--file", file]);
    assert.deepEqual(result.lines, ["Updated review 9: 1 attendee.", "Updated forecast 10: 1 attendee.", 'NOTE: The call file\'s "review.bogus" is not a field the writer reads, so it was ignored.']);
    assert.equal(review(site).details.attendees, "Sam Lee, Priya Nair, Jordan Blake, Mei Tanaka");
  });

  it("reads the call file from standard input when the value is -, and takes the Sprint from it", async () => {
    const site = await sprintSite();
    const stdin = JSON.stringify({ format: 1, sprint: 9, forecast: { attendees: ["Tom Reyes"] } });
    const result = ran(site, ["--file", "-"], { stdin });
    assert.deepEqual(result.lines, ['Left review 9 alone: the call file has no "review".', "Updated forecast 10: 1 attendee."]);
    const flagged = ran(site, ["--sprint", "9", "--file", "-", "--json"], { stdin: JSON.stringify({ format: 1, forecast: { attendees: ["Ann Lee"] } }) });
    assert.equal(JSON.parse(flagged.stdout).forecast.changes[0], "1 attendee");
  });

  it("prints the report as JSON with --json, the same lines included, and with --dry-run writes nothing", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const file = callFile(FULL);
    const report = JSON.parse(ran(site, ["--file", file, "--dry-run", "--json"]).stdout);
    assert.deepEqual(Object.keys(report), ["dry", "sprint", "migrations", "review", "forecast", "notes", "lines"]);
    assert.equal(report.dry, true);
    assert.equal(report.sprint, 9);
    assert.deepEqual(report.review.action, "update");
    assert.deepEqual(report.migrations.changed, []);
    assert.equal(report.lines[0], "Dry run: nothing is written.");
    assert.deepEqual(snapshot(site), before);
    assert.deepEqual(ran(site, ["--file", file, "--dry-run"]).lines, report.lines);
  });

  it("fails with ERROR on stderr and exit 1 for --dry-run without --file, a missing Sprint, a mismatch and a missing document", async () => {
    const site = await sprintSite();
    const before = snapshot(site);
    const file = callFile({ review: { attendees: ["Mei Tanaka"] } });
    const failed = (args, message, options) => {
      const result = run(site, ["call", ...args], options);
      assert.equal(result.status, 1, args.join(" "));
      assert.match(result.stderr, message);
      return result;
    };
    failed(["--sprint", "9", "--dry-run"], /^ERROR: --dry-run needs --file, because listing what a call can write to writes nothing\./);
    failed(["--file", "-"], /^ERROR: --sprint is required, or "sprint" in the call file\./, { stdin: JSON.stringify({ format: 1 }) });
    failed(["--sprint", "10", "--file", file], /^ERROR: The call file holds Sprint 9, not Sprint 10\./);
    failed(["--sprint", "9", "--file", "-"], /^ERROR: Standard input has no "format" field/, { stdin: "{}" });
    failed(["--sprint", "9", "--file", "-"], /^ERROR: Standard input is not valid JSON/, { stdin: "{ nope" });
    failed(["--sprint", "9", "--file", "-"], /^ERROR: Standard input has "review\.attendees" as a string, and it must be an array\./, { stdin: JSON.stringify({ format: 1, review: { attendees: "x" } }) });
    failed(["--sprint", "9", "--file", "-"], /^ERROR: Standard input has "review\.callNotes\[0\]\.top" as a string, and it must be true or false\./, { stdin: JSON.stringify({ format: 1, review: { callNotes: [{ heading: "A", body: "b", top: "yes" }] } }) });
    failed(["--file"], /^ERROR: --file needs a value\./);
    const missing = failed(["--file", "-"], /^ERROR: The call file has "review", but review 12 is not on the site/, { stdin: JSON.stringify({ format: 1, sprint: 12, review: {} }) });
    assert.equal(missing.stdout, "");
    assert.deepEqual(snapshot(site), before);
  });

  it("is one of inspect's commands, and takes only its own flags", async () => {
    const site = await sprintSite();
    assert.ok(JSON.parse(run(site, ["inspect", "--json"]).stdout).commands.includes("call"));
    const result = run(site, ["call", "--sprint", "9", "--board", "x"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^ERROR: call does not take --board\. It takes: --sprint, --file, --dry-run, --json\./);
    assert.match(run(site, ["call", "--not-a-flag"]).stderr, /^ERROR: call does not take --not-a-flag\./);
  });
});

describe("call and the Tina schema", () => {
  const fieldsOf = (collection, name) => tinaCollection(collection).fields.find((field) => field.name === name).fields;
  const sectionFields = (collection, template) => sectionTemplates(collection).find((each) => each.name === template).fields;

  it("names the four goal outcomes the form offers, with the labels the list prints", () => {
    for (const collection of ["sprintReview", "sprintForecast"]) {
      const status = fieldsOf(collection, "goals").find((field) => field.name === "status");
      assert.deepEqual(Object.fromEntries(status.options.map(({ value, label }) => [value, label])), GOAL_LABELS, collection);
      assert.deepEqual(fieldsOf(collection, "goals").map((field) => field.name), GOAL_ORDER, collection);
    }
  });

  it("names the three retro columns, in the order the form shows them, as rich text", () => {
    const columns = fieldsOf("sprintReview", "retro");
    assert.deepEqual(columns.filter((field) => field.type === "rich-text").map((field) => field.name), Object.keys(RETRO_COLUMNS));
    for (const [name, label] of Object.entries(RETRO_COLUMNS)) assert.ok(columns.find((field) => field.name === name).label.endsWith(label), name);
    assert.equal(columns.find((field) => field.name === "fromCall").type, "string");
  });

  it("gives a FROM CALL note to Sprint Details, the retro and every section but a Call notes block", () => {
    for (const collection of ["sprintReview", "sprintForecast"]) {
      assert.equal(fieldsOf(collection, "details").find((field) => field.name === "fromCall").type, "string");
      assert.equal(fieldsOf(collection, "details").find((field) => field.name === "attendees").type, "rich-text");
      for (const template of sectionTemplates(collection)) {
        const note = template.fields.find((field) => field.name === "fromCall");
        assert.equal(Boolean(note), template.name !== "callNotes", `${collection} ${template.name}`);
        if (note) assert.equal(note.type, "string");
      }
    }
  });

  it("knows a Call notes block by the fields the form has: heading, label, body and Show above Sprint Goals", () => {
    for (const collection of ["sprintReview", "sprintForecast"]) {
      const fields = Object.fromEntries(sectionFields(collection, "callNotes").map((field) => [field.name, field]));
      assert.deepEqual([fields.heading.type, fields.label.type, fields.body.type, fields.top.type], ["string", "string", "rich-text", "boolean"]);
      assert.equal(fields.top.label, "Show above Sprint Goals");
    }
  });

  it("reads the snapshot cards by the label and value the cards template has", () => {
    const fields = sectionFields("sprintReview", "cards").find((field) => field.name === "items").fields;
    assert.deepEqual(fields.map((field) => field.name).sort(), ["label", "value"]);
  });
});
