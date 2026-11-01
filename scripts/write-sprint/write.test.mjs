// End-to-end tests of `write-sprint.mjs`, run against throwaway sites built from the fixtures.

import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { collectNotes } from "./common.mjs";
import { cleanUp, defaultArgs, input, makeSite, mainSamples, oldShapeSprints, previousSprints, readSite, run, scratch, sectionOf, snapshot, variant, write } from "./helpers.mjs";
import { migrateSite } from "./migrate-site.mjs";

after(cleanUp);

const REVIEW = "content/sprint-review/sprint-9.json";
const FORECAST = "content/sprint-forecast/sprint-10.json";
const row = (doc, title) => sectionOf(doc, "Sprint Backlog").items.find((item) => item.title === title);
const edit = (site, path, change) => {
  const doc = readSite(site, path);
  change(doc);
  writeFileSync(join(site, path), `${JSON.stringify(doc, null, 2)}\n`);
};

describe("a first run", () => {
  const site = makeSite();
  let report;
  before(async () => {
    report = await write(site);
  });

  it("reports what it wrote", () => {
    assert.equal(report.dry, false);
    assert.deepEqual(report.review, { number: 9, action: "write", items: 13, points: 39, donePoints: 10 });
    assert.deepEqual(report.forecast, { number: 10, action: "write", items: 10, points: 36, from: "unfinished" });
    assert.deepEqual(report.migrations.changed, []);
    assert.ok(report.migrations.migrations.length > 0);
  });

  it("writes the review with the Sprint Details group and the default layout", () => {
    const review = readSite(site, REVIEW);
    assert.deepEqual(Object.keys(review), ["number", "details", "email", "references", "goals", "sections", "retro"]);
    assert.deepEqual(review.details, {
      startDate: "2026-01-05T00:00:00.000Z",
      endDate: "2026-01-18T00:00:00.000Z",
      workingDays: 10,
      publicHolidays: ["Mon 12 Jan (Example Day)"],
      productOwner: "Sam Lee",
      attendees: "Sam Lee, Priya Nair, Jordan Blake",
      recordingUrl: "",
    });
    assert.deepEqual(review.email, { subject: "", to: "sam.lee@example.com", cc: "team@example.com" });
    assert.deepEqual(review.goals, [{ status: "suggested", title: "Password reset", text: "Customers can reset their own password (web#101)" }]);
    assert.deepEqual(
      review.sections.map((section) => section.heading),
      ["Internal Hours", "Sprint Backlog", "Demo Schedule", "Recent Velocity", "AI Tool Usage", "AI Stats", "Overall Project Snapshot"]
    );
    assert.deepEqual(review.retro, {});
  });

  it("maps board items to rows", () => {
    const review = readSite(site, REVIEW);
    const statuses = Object.fromEntries(sectionOf(review, "Sprint Backlog").items.map((item) => [item.title, item.status]));
    assert.equal(Object.keys(statuses).length, 13);
    assert.equal(statuses["Add password reset"], "done");
    assert.equal(statuses["Dashboard speed-up"], "pendingRelease");
    assert.equal(statuses["Check the UAT build"], "inReview");
    assert.equal(statuses["Billing webhook retries"], "blocked");
    assert.equal(statuses["Audit log"], "ready");
    assert.equal(statuses["Dark mode"], "backlog");
    assert.equal(statuses["Triage the new bug"], "needsTriage");
    assert.equal(statuses["Old feature request"], "wontDo");
    assert.equal(statuses["Bump dependencies"], undefined);
    assert.equal(row(review, "Add password reset").id, "Example.Web#101");
    assert.equal(row(review, "Add password reset").assignees, "Priya Nair");
    assert.equal(row(review, "Fix checkout rounding").assignees, "Jordan Blake");
    assert.equal(row(review, "\u{1F916} Tidy the CI cache").status, "done");
    assert.equal("url" in row(review, "Draft: pricing page copy"), false);
    assert.equal("estimate" in row(review, "Dark mode"), false);
  });

  it("marks rows the forecast did not commit as bonus", () => {
    const review = readSite(site, REVIEW);
    assert.equal(row(review, "Fix checkout rounding").bonus, false);
    assert.equal(row(review, "Billing webhook retries").bonus, true);
  });

  it("fills the extras into their sections", () => {
    const review = readSite(site, REVIEW);
    assert.equal(sectionOf(review, "Sprint Backlog").note, "Two items moved to the next Sprint");
    assert.equal(
      sectionOf(review, "AI Stats").body,
      "### Claude Stats\n\n![](/uploads/sprint-9/claude-stats.png)\n\nClaude Code usage this Sprint, 214 sessions - [Claude Code dashboard](https://example.com/claude)\n"
    );
    assert.deepEqual(sectionOf(review, "Demo Schedule").columns, ["Client", "Date", "Owner"]);
    assert.deepEqual(sectionOf(review, "Demo Schedule").tableRows, [
      { cells: ["Acme", "Mon 12 Jan", "Priya (web#101)"] },
      { cells: ["Globex", "Thu 15 Jan", "[Jordan](https://example.com/people/jordan)"] },
    ]);
    assert.deepEqual(
      sectionOf(review, "Recent Velocity").items.map(({ sprint, committed, delivered }) => [sprint, committed, delivered]),
      [[9, 24, 10], [8, 26, 24], [7, 20, 19]]
    );
    assert.deepEqual(sectionOf(review, "Overall Project Snapshot").items, [
      { label: "Open Items", value: "40" },
      { label: "Committed (S10)", value: "36" },
      { label: "Avg Velocity", value: "21.5" },
      { label: "Backlog Ready", value: "134" },
    ]);
  });

  it("writes the forecast from the unfinished items plus the top-up", () => {
    const forecast = readSite(site, FORECAST);
    assert.deepEqual(forecast.details, {
      startDate: "2026-01-19T00:00:00.000Z",
      endDate: "2026-02-01T00:00:00.000Z",
      workingDays: 9,
      publicHolidays: ["Mon 26 Jan (Another Day)"],
      capacity: "~27 pts (3-Sprint average, 10% buffer)",
      productOwner: "Sam Lee",
      attendees: "Sam Lee, Priya Nair, Jordan Blake",
      recordingUrl: "",
    });
    const backlog = sectionOf(forecast, "Sprint Backlog");
    assert.equal(backlog.items.length, 10);
    assert.equal(backlog.items.find((item) => item.title === "Single sign-on").origin, "new");
    assert.equal(backlog.items.find((item) => item.title === "Export to CSV").origin, "carryOver");
    assert.equal(backlog.items.some((item) => item.status === "done" || "bonus" in item), false);
    const team = sectionOf(forecast, "The Team").items;
    assert.equal(team.find((member) => member.handle === "jordan").unavailable, true);
    assert.equal(sectionOf(forecast, "Demo Schedule").heading, "Demo Schedule");
  });

  it("reports what it assumed as notes, and prints them as NOTE lines after the results", () => {
    assert.ok(report.notes.some((note) => note.startsWith("1 pull request(s)")));
    assert.ok(report.notes.some((note) => note.includes("Forecast 10's goals are suggestions")));
    assert.equal(report.lines.length, 2 + report.notes.length);
    assert.deepEqual(report.lines.slice(2), report.notes.map((note) => `NOTE: ${note}`));
  });
});

describe("the command line", () => {
  it("prints the report's lines and nothing else", async () => {
    const result = run(makeSite(), defaultArgs());
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.lines[0], "Wrote review 9: 13 items, 10 of 39 points done.");
    assert.equal(result.lines[1], "Wrote forecast 10: 10 items, 36 points, from Sprint 9's unfinished items.");
    assert.equal(result.stdout, `${(await write(makeSite())).lines.join("\n")}\n`);
  });

  it("prints a dry run and a migration the same way", async () => {
    const result = run(makeSite(oldShapeSprints), [...defaultArgs(), "--dry-run"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `${(await write(makeSite(oldShapeSprints), { dry: true })).lines.join("\n")}\n`);
  });

  it("answers a command it does not know with the help on stdout, an ERROR on stderr and exit 1", () => {
    for (const args of [["newer-command"], ["newer-command", "--json"]]) {
      const result = run(makeSite(), args);
      assert.equal(result.status, 1, args.join(" "));
      assert.match(result.stderr, /^ERROR: Unknown command "newer-command"/);
      assert.match(result.stdout, /^write-sprint\.mjs: writes /);
    }
  });

  it("answers help, --help and -h with the help and exit 0", () => {
    for (const command of ["help", "--help", "-h"]) {
      const result = run(makeSite(), [command]);
      assert.deepEqual([result.status, result.stderr], [0, ""], command);
      assert.match(result.stdout, /^write-sprint\.mjs: writes /);
    }
  });

  // prepare-sprint-review requires the commands it calls from this list, so each one named must be a command the CLI runs.
  it("runs every command that inspect lists, and refuses one it does not", () => {
    const site = makeSite();
    const listed = JSON.parse(run(site, ["inspect", "--json"]).stdout).commands;
    assert.ok(listed.length > 0);
    for (const name of listed) {
      const result = run(site, [name, "--not-a-flag"]);
      assert.equal(result.status, 1, name);
      assert.match(result.stderr, new RegExp(`^ERROR: ${name} does not take --not-a-flag`), name);
    }
    const unlisted = run(site, ["not-a-command"]);
    assert.equal(unlisted.status, 1);
    assert.match(unlisted.stderr, /^ERROR: Unknown command "not-a-command"/);
  });
});

describe("the notes of a run", () => {
  it("belong to that run, however many have gone before it", async () => {
    const site = makeSite();
    const first = await write(site);
    const second = await write(site);
    assert.ok(first.notes.some((note) => note.includes("Forecast 10's goals are suggestions")));
    assert.equal(second.notes.some((note) => note.includes("Forecast 10's goals are suggestions")), false);
  });

  it("stay with their own run when two runs overlap", async () => {
    const settled = makeSite();
    await write(settled);
    const freshAlone = (await write(makeSite())).notes;
    const settledAlone = (await write(settled)).notes;
    assert.notDeepEqual(freshAlone, settledAlone);
    const [fresh, again] = await Promise.all([write(makeSite()), write(settled)]);
    assert.deepEqual(fresh.notes, freshAlone);
    assert.deepEqual(again.notes, settledAlone);
  });

  it("follow today, which a caller can pin", async () => {
    const onDay = async (today) => (await write(makeSite(), { today })).notes.filter((note) => note.startsWith("Sprint 9 "));
    assert.deepEqual(await onDay("2026-01-01"), ["Sprint 9 has not started yet (it starts 2026-01-05), so review 9 shows the plan."]);
    const running = ["Sprint 9 runs until 2026-01-18, so its backlog statuses and points can still change. Run again before the meeting to refresh the backlog."];
    assert.deepEqual(await onDay("2026-01-05"), running);
    assert.deepEqual(await onDay("2026-01-18"), running);
    assert.deepEqual(await onDay("2026-01-19"), []);
  });
});

describe("figures and snapshot cards named by id", () => {
  const AI_STATS = "### Claude Stats\n\n![](/uploads/sprint-9/claude-stats.png)\n\nClaude Code usage this Sprint, 214 sessions - [Claude Code dashboard](https://example.com/claude)\n";
  const shot = (extra) => ({ image: "/uploads/sprint-9/shot.png", title: "Conversion", caption: "Checkout conversion", ...extra });
  const written = async (edit) => {
    const site = makeSite();
    const report = await write(site, { extras: variant("extras.json", edit) });
    return { review: readSite(site, REVIEW), forecast: readSite(site, FORECAST), notes: report.notes };
  };

  it("places an ai_stats figure in the review and in the forecast", async () => {
    const site = makeSite();
    await write(site);
    assert.equal(sectionOf(readSite(site, REVIEW), "AI Stats").body, AI_STATS);
    assert.equal(sectionOf(readSite(site, FORECAST), "AI Stats").body, AI_STATS);
  });

  it("places a figure by a custom image_zone id, whatever the section is titled", async () => {
    const { review, forecast, notes } = await written((data) => {
      data.custom_sections.push({ id: "kpi-shots", title: "KPI Screenshots", type: "image_zone", email: "review_retro", placement: "after:sprint_backlog" });
      data.figures = [{ section: "kpi-shots", ...shot() }];
    });
    assert.match(sectionOf(review, "KPI Screenshots").body, /^### Conversion\n\n!\[\]\(\/uploads\/sprint-9\/shot\.png\)\n\nCheckout conversion\n$/);
    assert.equal(sectionOf(review, "AI Stats").body, "");
    assert.equal(sectionOf(forecast, "KPI Screenshots"), undefined);
    assert.deepEqual(notes.filter((note) => note.includes("capture")), []);
  });

  it("places a figure by a table_and_image id in the figures subsection under the table", async () => {
    const { review } = await written((data) => {
      data.custom_sections.push({ id: "funnel", title: "Funnel", type: "table_and_image", columns: ["Step", "Rate"], email: "review_retro", placement: "after:sprint_backlog" });
      data.figures = [{ section: "funnel", ...shot() }];
    });
    const at = review.sections.findIndex((section) => section.heading === "Funnel");
    assert.equal(review.sections[at]._template, "table");
    assert.equal("body" in review.sections[at], false);
    assert.equal(review.sections[at + 1]._template, "figures");
    assert.equal(review.sections[at + 1].subsection, true);
    assert.match(review.sections[at + 1].body, /^### Conversion\n\n!\[\]\(\/uploads\/sprint-9\/shot\.png\)/);
  });

  it("places a custom section after the subsections of the section it follows, so the new section takes none of them", async () => {
    const site = makeSite(previousSprints);
    edit(site, "content/sprint-review/sprint-8.json", (doc) => {
      const at = doc.sections.findIndex((section) => section.heading === "Sprint Backlog");
      doc.sections.splice(at + 1, 0, { _template: "text", heading: "Carried over", subsection: true, body: "" }, { _template: "text", heading: "Also carried", subsection: true, body: "" });
    });
    await write(site, { extras: variant("extras.json", (data) => data.custom_sections.push({ id: "funnel", title: "Funnel", type: "table_and_image", columns: ["Step", "Rate"], email: "review_retro", placement: "after:sprint_backlog" })) });
    const { sections } = readSite(site, REVIEW);
    const at = sections.findIndex((section) => section.heading === "Sprint Backlog");
    assert.deepEqual(sections.slice(at, at + 5).map((section) => [section.heading, Boolean(section.subsection)]), [["Sprint Backlog", false], ["Carried over", true], ["Also carried", true], ["Funnel", false], [undefined, true]]);
  });

  it("keeps the profile's order for custom sections placed in the same spot", async () => {
    const site = makeSite(previousSprints);
    await write(site, {
      extras: variant("extras.json", (data) =>
        data.custom_sections.push(
          { id: "funnel", title: "Funnel", type: "table_and_image", columns: ["Step", "Rate"], email: "review_retro", placement: "after:sprint_backlog" },
          { id: "churn", title: "Churn", type: "editable_table", columns: ["Month", "Rate"], email: "review_retro", placement: "after:sprint_backlog" },
          { id: "intro", title: "Intro", email: "review_retro", placement: "after:sprint_goals" },
          { id: "context", title: "Context", email: "review_retro", placement: "after:sprint_goals" }
        )
      ),
    });
    const { sections } = readSite(site, REVIEW);
    const at = sections.findIndex((section) => section.heading === "Sprint Backlog");
    const backlogSubsections = sections.slice(at + 1).findIndex((section) => !section.subsection);
    const after = sections.slice(at + 1 + backlogSubsections, at + 4 + backlogSubsections);
    assert.deepEqual(after.map((section) => [section.heading, Boolean(section.subsection)]), [["Funnel", false], [undefined, true], ["Churn", false]]);
    assert.deepEqual(sections.slice(0, 2).map((section) => section.heading), ["Intro", "Context"]);
  });

  it("finds the section a placement names when the team changed its heading's case or spacing", async () => {
    const site = makeSite(previousSprints);
    edit(site, "content/sprint-review/sprint-8.json", (doc) => {
      const backlog = doc.sections.find((section) => section.heading === "Sprint Backlog");
      backlog.heading = "Sprint  backlog";
    });
    await write(site, { extras: variant("extras.json", (data) => data.custom_sections.push({ id: "funnel", title: "Funnel", type: "editable_table", columns: ["Step", "Rate"], email: "review_retro", placement: "after:sprint_backlog" })) });
    const headings = readSite(site, REVIEW).sections.map((section) => section.heading);
    assert.equal(headings[headings.indexOf("Sprint  backlog") + 1], "Funnel");
  });

  it("keeps a custom section of an unknown type as a Text section and says so, and a missing type quietly", async () => {
    const { review, notes } = await written((data) => {
      data.custom_sections.push({ id: "risks", title: "Risks", type: "chart", content_hint: "Add the risks" }, { id: "wins", title: "Wins" });
    });
    assert.deepEqual([sectionOf(review, "Risks")._template, sectionOf(review, "Risks").placeholder], ["text", "Add the risks"]);
    assert.equal(sectionOf(review, "Wins")._template, "text");
    const typeNotes = notes.filter((note) => note.includes("which the writer does not know"));
    assert.deepEqual(typeNotes, ['Custom section "Risks" has type "chart", which the writer does not know (image_zone, editable_table, table_and_image), so it is a Text section.']);
  });

  it("says a custom section of another type holds no figure", async () => {
    const { review, notes } = await written((data) => {
      delete data.tables;
      data.figures = [{ section: "demo-schedule", ...shot() }];
    });
    assert.deepEqual(sectionOf(review, "Demo Schedule").tableRows, []);
    assert.ok(notes.some((note) => note.startsWith('Custom section "demo-schedule" holds no figure (its type is editable_table)')));
  });

  it("does not place a figure that names a heading, and says figures[].heading is not read", async () => {
    const { review, notes } = await written((data) => (data.figures = [{ heading: "AI Stats", ...shot() }]));
    assert.equal(sectionOf(review, "AI Stats").body, "");
    assert.ok(notes.some((note) => note.startsWith("figures[].heading is no longer read") && note.includes("figures[].section")));
  });

  it("does not place a figure that names an id the writer does not know, and lists the ids it does", async () => {
    const { review, notes } = await written((data) => (data.figures = [{ section: "ai_statz", ...shot() }]));
    assert.equal(sectionOf(review, "AI Stats").body, "");
    const note = notes.find((each) => each.includes('"ai_statz"'));
    assert.match(note, /^figures\[\]\.section "ai_statz" is not a section id the writer knows\. It knows: internal_hours, /);
    for (const id of ["ai_stats", "forecast_ai_stats", "demo-schedule"]) assert.ok(note.includes(id), id);
  });

  it("stays quiet about a figure for a section the profile switched off", async () => {
    const { review, forecast, notes } = await written((data) => {
      data.sections = { ...data.sections, ai_stats: false };
      data.figures = [{ section: "ai_stats", ...shot(), in: "both" }];
    });
    assert.equal(sectionOf(review, "AI Stats"), undefined);
    assert.match(sectionOf(forecast, "AI Stats").body, /^### Conversion/);
    assert.deepEqual(notes.filter((note) => note.includes("capture")), []);
  });

  it("says when a figure's id names a section of the other document", async () => {
    const { review, notes } = await written((data) => (data.figures = [{ section: "internal_hours", ...shot(), in: "both" }]));
    assert.match(sectionOf(review, "Internal Hours").body, /shot\.png/);
    assert.ok(notes.includes('figures[].section "internal_hours" names a section of the review, so the internal_hours capture was not placed in this forecast.'));
  });

  it("says when a custom section is not in the document the figure is for", async () => {
    const { notes } = await written((data) => {
      data.custom_sections.push({ id: "kpi-shots", title: "KPI Screenshots", type: "image_zone", email: "forecast" });
      data.figures = [{ section: "kpi-shots", ...shot() }];
    });
    assert.ok(notes.includes('There is no "KPI Screenshots" section in this review, so the kpi-shots capture was not placed. Add the section in Tina if you want it.'));
  });

  it("writes snapshot values keyed by card id, and a key that is not a card as a card with that label", async () => {
    const { review, notes } = await written((data) => (data.review.snapshot = { open_items: 41, backlog_ready: 150, "Bugs": 3 }));
    assert.deepEqual(sectionOf(review, "Overall Project Snapshot").items, [
      { label: "Open Items", value: "41" },
      { label: "Committed (S10)", value: "36" },
      { label: "Avg Velocity", value: "21.5" },
      { label: "Backlog Ready", value: "150" },
      { label: "Bugs", value: "3" },
    ]);
    const note = notes.find((each) => each.startsWith('review.snapshot["Bugs"]'));
    assert.match(note, /is not one of the starter's cards.*open_items, committed, avg_velocity, backlog_ready\.$/);
    assert.equal(notes.filter((each) => each.startsWith("review.snapshot[")).length, 1);
  });

  it("still reads an older label spelling onto the same card", async () => {
    const { review } = await written((data) => (data.review.snapshot = { "Backlog Ready": 150, "Average Velocity": 20 }));
    const cards = sectionOf(review, "Overall Project Snapshot").items;
    assert.equal(cards.length, 4);
    assert.deepEqual([cards[2], cards[3]], [{ label: "Avg Velocity", value: "20" }, { label: "Backlog Ready", value: "150" }]);
  });
});

describe("captured tables", () => {
  const ROWS = [["Acme", "Mon 12 Jan", "Priya (web#101)"], ["Globex", "Thu 15 Jan", "[Jordan](https://example.com/people/jordan)"]];
  const cells = (rows) => rows.map((row) => ({ cells: row }));
  const demo = (doc) => sectionOf(doc, "Demo Schedule");
  const table = (extra) => ({ section: "demo-schedule", rows: ROWS, ...extra });
  // Writes a new Sprint 9 (and 10) from the fixture extras with `tables` set to `tables`, unless `edit` is given.
  const written = async (tables, { site = makeSite(), edit = () => {} } = {}) => {
    const report = await write(site, {
      extras: variant("extras.json", (data) => {
        data.tables = tables;
        edit(data);
      }),
    });
    return { site, review: readSite(site, REVIEW), forecast: readSite(site, FORECAST), notes: report.notes };
  };
  const tableNotes = (notes) => notes.filter((each) => /table|tables\[\]|Demo Schedule/i.test(each));

  it("fills a custom editable_table's rows, caption and source link in a new review, and leaves the forecast's alone", async () => {
    const { review, forecast, notes } = await written([table({ caption: "Two demos booked", sourceLabel: "Demo tracker", sourceUrl: "https://example.com/demos" })]);
    assert.deepEqual(demo(review).tableRows, cells(ROWS));
    assert.equal(demo(review).caption, "Two demos booked - [Demo tracker](https://example.com/demos)\n");
    assert.deepEqual(demo(review).columns, ["Client", "Date", "Owner"]);
    assert.deepEqual(demo(forecast).tableRows, []);
    assert.deepEqual(tableNotes(notes), []);
  });

  it("writes a number as its text, a null cell as an empty one, and a caption as typed", async () => {
    const { review, notes } = await written([table({ rows: [["Acme", 12, null], ["Globex", 0.5, "web#42"]], caption: "Up 5% *so far*" })]);
    assert.deepEqual(demo(review).tableRows, cells([["Acme", "12", ""], ["Globex", "0.5", "web#42"]]));
    assert.equal(demo(review).caption, "Up 5% \\*so far\\*\n");
    assert.deepEqual(tableNotes(notes), []);
  });

  it("keeps a markdown caption as written, and ends a source-only caption with the link alone", async () => {
    const markdown = await written([table({ caption: { markdown: "**Two** demos" }, sourceLabel: "Demo tracker" })]);
    assert.equal(demo(markdown.review).caption, "**Two** demos - Demo tracker\n");
    const source = await written([table({ sourceLabel: "Demo tracker", sourceUrl: "https://example.com/demos" })]);
    assert.equal(demo(source.review).caption, "[Demo tracker](https://example.com/demos)\n");
  });

  it("fills the Table half of a table_and_image and leaves its figures alone", async () => {
    const { review } = await written([{ section: "funnel", columns: ["Step", "Rate"], rows: [["Visit", "100%"], ["Buy", "4%"]] }], {
      edit: (data) => data.custom_sections.push({ id: "funnel", title: "Funnel", type: "table_and_image", columns: ["Step", "Rate"], email: "review_retro", placement: "after:sprint_backlog" }),
    });
    const at = review.sections.findIndex((section) => section.heading === "Funnel");
    assert.deepEqual(review.sections[at].tableRows, cells([["Visit", "100%"], ["Buy", "4%"]]));
    assert.equal(review.sections[at + 1]._template, "figures");
    assert.equal(review.sections[at + 1].body, "");
  });

  it("takes a Table by its heading, ignoring case, when it is not in custom_sections", async () => {
    const { review, notes } = await written([table({ section: "  demo SCHEDULE " })], { site: makeSite(previousSprints), edit: (data) => delete data.custom_sections });
    assert.deepEqual(demo(review).tableRows, cells(ROWS));
    assert.deepEqual(tableNotes(notes), []);
  });

  it("replaces the carried headings and caption on a new review, and keeps them when the capture has none", async () => {
    const replaced = await written([table({ columns: ["Customer", "Day", "Who"], caption: "This Sprint's demos" })], { site: makeSite(previousSprints) });
    assert.deepEqual(demo(replaced.review).columns, ["Customer", "Day", "Who"]);
    assert.equal(demo(replaced.review).caption, "This Sprint's demos\n");
    const kept = await written([table()], { site: makeSite(previousSprints) });
    assert.deepEqual(demo(kept.review).columns, ["Client", "Date", "Owner"]);
    assert.equal(demo(kept.review).caption, "Booked demos\n");
    assert.deepEqual(demo(kept.review).tableRows, cells(ROWS));
  });

  it("puts a table for the forecast in the forecast only, and one for both in both", async () => {
    const forecast = await written([table({ in: "forecast" })]);
    assert.deepEqual(demo(forecast.review).tableRows, []);
    assert.deepEqual(demo(forecast.forecast).tableRows, cells(ROWS));
    const both = await written([table({ in: "both" })]);
    assert.deepEqual(demo(both.review).tableRows, cells(ROWS));
    assert.deepEqual(demo(both.forecast).tableRows, cells(ROWS));
  });

  it("writes a row with the wrong number of cells and names the table", async () => {
    const { review, notes } = await written([table({ rows: [["Acme", "Mon 12 Jan"], ["Globex", "Thu 15 Jan", "Jordan"], ["Initech", "Fri 16 Jan", "Sam", "extra"]] })]);
    assert.equal(demo(review).tableRows.length, 3);
    assert.deepEqual(tableNotes(notes), ['"Demo Schedule" has 3 columns, but rows 1 and 3 do not have 3 cells. They were written as sent.']);
  });

  it("skips an entry with no usable rows, with a note", async () => {
    const { review, notes } = await written([table({ rows: [] }), table({ rows: [{ not: "a list" }, []] })]);
    assert.deepEqual(demo(review).tableRows, []);
    assert.deepEqual(tableNotes(notes), [
      "The demo-schedule table has no rows to place, so it was not placed.",
      "The demo-schedule table has 2 row(s) that are empty or not a list of cells, so they were left out. tables[].rows takes one list of cells per row.",
    ]);
    assert.deepEqual((await written([{ section: "demo-schedule" }])).notes.filter((each) => each.includes("no rows")), ["The demo-schedule table has no rows to place, so it was not placed."]);
  });

  it("says when a table names a section it cannot place it in", async () => {
    const { review, notes } = await written([
      table({ section: "demo-schedul" }),
      table({ section: "ai_stats" }),
      table({ section: "forecast_the_team" }),
      { rows: ROWS },
      "not an object",
    ]);
    assert.deepEqual(demo(review).tableRows, []);
    assert.deepEqual(tableNotes(notes), [
      'tables[].section "demo-schedul" is not the id of an editable_table or table_and_image section, and this review holds no Table with that heading, so the demo-schedul table was not placed. The ids are: demo-schedule.',
      'tables[].section "ai_stats" is not the id of an editable_table or table_and_image section, and this review holds no Table with that heading, so the ai_stats table was not placed. The ids are: demo-schedule.',
      'tables[].section "forecast_the_team" names a section of the forecast, so the forecast_the_team table was not placed in this review.',
      'A tables[] entry has no "section", so it was not placed. Name its section by id or heading (docs/write-sprint.md).',
      "tables[] takes one object per table, so an entry that is not one was left out.",
    ]);
  });

  it("says a custom section of another type holds no table", async () => {
    const { notes } = await written([table({ section: "kpi-shots" })], { edit: (data) => data.custom_sections.push({ id: "kpi-shots", title: "KPI Screenshots", type: "image_zone" }) });
    assert.ok(notes.includes('Custom section "kpi-shots" holds no table (its type is image_zone), so the kpi-shots table was not placed. Use type editable_table or table_and_image.'));
  });

  it("says when a custom table is not in the document the capture is for", async () => {
    const { notes } = await written([table({ in: "both" })], { edit: (data) => (data.custom_sections[0].email = "review_retro") });
    assert.deepEqual(tableNotes(notes), ['There is no "Demo Schedule" section in this forecast, so the demo-schedule table was not placed. Add the section in Tina if you want it.']);
  });

  it("stays quiet about a table for a section the profile switched off or a simple review left out", async () => {
    const off = await written([table()], { edit: (data) => (data.sections = { ...data.sections, "demo-schedule": false }) });
    assert.deepEqual(tableNotes(off.notes), []);
    const simple = await written([table(), table({ section: "Demo Schedule" })], { edit: (data) => (data.simple = true) });
    assert.deepEqual(tableNotes(simple.notes), []);
  });

  describe("on a review that exists", () => {
    const TYPED = [["Typed", "Mon 1 Jan", "Sam"]];
    const exists = async (change, tables = [table({ caption: "From the capture" })]) => {
      const site = makeSite();
      await write(site);
      edit(site, REVIEW, (review) => change(demo(review)));
      const report = await write(site, { extras: variant("extras.json", (data) => (data.tables = tables)) });
      return { site, review: readSite(site, REVIEW), report };
    };

    it("leaves a Table that has rows as it is, and says the capture was not placed", async () => {
      const { review, report } = await exists((each) => {
        each.tableRows = cells(TYPED);
        each.caption = "Typed caption\n";
      });
      assert.deepEqual(demo(review).tableRows, cells(TYPED));
      assert.equal(demo(review).caption, "Typed caption\n");
      assert.deepEqual(tableNotes(report.notes), ['"Demo Schedule" already has rows, so the captured table was not placed. Delete its rows in Tina and run again to take the capture.']);
    });

    it("fills an empty Table whole, and quotes a caption people typed that the capture replaced", async () => {
      const { review, report } = await exists((each) => {
        each.tableRows = [];
        each.caption = "Typed caption\n";
        each.columns = ["Who", "When", "What"];
      });
      assert.deepEqual(demo(review).tableRows, cells(ROWS));
      assert.equal(demo(review).caption, "From the capture\n");
      assert.deepEqual(demo(review).columns, ["Who", "When", "What"]);
      assert.deepEqual(tableNotes(report.notes), ['"Demo Schedule" had no rows, so the capture replaced its caption "Typed caption". Put them back in Tina if they were meant to stay.']);
    });

    it("replaces a caption and headings still as carried from last Sprint when a later run brings the capture", async () => {
      const site = makeSite(previousSprints);
      await write(site, { extras: variant("extras.json", (data) => delete data.tables) });
      assert.equal(demo(readSite(site, REVIEW)).caption, "Booked demos\n");
      const report = await write(site, { extras: variant("extras.json", (data) => (data.tables = [table({ columns: ["Customer", "Day", "Who"], caption: "From the capture" })])) });
      assert.deepEqual(demo(readSite(site, REVIEW)).tableRows, cells(ROWS));
      assert.equal(demo(readSite(site, REVIEW)).caption, "From the capture\n");
      assert.deepEqual(demo(readSite(site, REVIEW)).columns, ["Customer", "Day", "Who"]);
      assert.deepEqual(tableNotes(report.notes), []);
    });

    it("fills a blank caption and missing headings, and counts a row of blank cells as no rows", async () => {
      const { review } = await exists((each) => {
        each.tableRows = [{ cells: ["", ""] }, {}];
        each.caption = "";
        delete each.columns;
      }, [table({ columns: ["Client", "Date", "Owner"], caption: "From the capture" })]);
      assert.deepEqual(demo(review).tableRows, cells(ROWS));
      assert.equal(demo(review).caption, "From the capture\n");
      assert.deepEqual(demo(review).columns, ["Client", "Date", "Owner"]);
    });

    it("says nothing on a second run that finds the rows it wrote itself", async () => {
      const site = makeSite();
      await write(site);
      const first = snapshot(site);
      const report = await write(site);
      assert.deepEqual(snapshot(site), first);
      assert.deepEqual(tableNotes(report.notes), []);
    });

    it("names a caption that is not markdown text without quoting it", async () => {
      const { review, report } = await exists((each) => {
        each.tableRows = [];
        each.caption = { type: "root", children: [{ type: "p", children: [{ type: "text", text: "Typed" }] }] };
      });
      assert.equal(demo(review).caption, "From the capture\n");
      assert.deepEqual(tableNotes(report.notes), ['"Demo Schedule" had no rows, so the capture replaced its caption. Put them back in Tina if they were meant to stay.']);
    });

    it("takes the capture's headings over typed ones on an empty Table, and quotes them", async () => {
      const { review, report } = await exists((each) => {
        each.tableRows = [];
        each.caption = "";
        each.columns = ["Who", "When"];
      }, [table({ columns: ["A", "B", "C"], caption: "From the capture" })]);
      assert.deepEqual(demo(review).columns, ["A", "B", "C"]);
      assert.deepEqual(tableNotes(report.notes), ['"Demo Schedule" had no rows, so the capture replaced its headings "Who", "When". Put them back in Tina if they were meant to stay.']);
    });

    it("takes a new capture whole after people delete the rows the last one wrote", async () => {
      const site = makeSite();
      await write(site, { extras: variant("extras.json", (data) => (data.tables = [table({ rows: [ROWS[0]], caption: "One demo booked" })])) });
      edit(site, REVIEW, (review) => (demo(review).tableRows = []));
      await write(site, { extras: variant("extras.json", (data) => (data.tables = [table({ caption: "Two demos booked" })])) });
      assert.deepEqual(demo(readSite(site, REVIEW)).tableRows, cells(ROWS));
      assert.equal(demo(readSite(site, REVIEW)).caption, "Two demos booked\n");
    });
  });
});

describe("a second run", () => {
  it("is byte-identical and checks instead of writing", async () => {
    const site = makeSite();
    await write(site);
    const first = snapshot(site);
    const second = await write(site);
    assert.deepEqual(snapshot(site), first);
    assert.deepEqual(second.review, { number: 9, action: "check", changes: [], filled: false });
    assert.deepEqual(second.forecast, { number: 10, action: "keep" });
  });
});

describe("references from the extras", () => {
  it("leaves out a link that is not a web, mail or phone address, and says so", async () => {
    const site = makeSite();
    const extras = variant("extras.json", (data) => {
      data.references = [{ label: "Bad", url: "java\nscript:alert(1)" }, { label: "Good", url: "https://example.com/good" }];
    });
    const report = await write(site, { extras });
    for (const doc of [readSite(site, REVIEW), readSite(site, FORECAST)]) {
      const labels = doc.references.map((reference) => reference.label);
      assert.ok(labels.includes("Good") && !labels.includes("Bad"), labels.join(", "));
    }
    assert.ok(report.notes.some((note) => note.startsWith('The reference "Bad" links to')));
  });
});

describe("the working days", () => {
  const reviewOf = async (cacheEdit, extrasEdit = () => {}) => {
    const site = makeSite();
    await write(site, { cache: variant("cache.json", cacheEdit), extras: variant("extras.json", extrasEdit) });
    return readSite(site, REVIEW);
  };
  const withoutWorkingDays = (data) => delete data.iteration.working_days;
  const currentRow = (review) => sectionOf(review, "Recent Velocity").items.find((item) => item.isCurrent);

  it("take a dated weekday holiday off the review's weekdays when the cache has none, as the forecast does", async () => {
    const review = await reviewOf(withoutWorkingDays);
    assert.equal(review.details.workingDays, 9);
    assert.deepEqual(review.details.publicHolidays, ["Mon 12 Jan (Example Day)"]);
    assert.equal(currentRow(review).workingDays, 9);
  });

  it("are not reduced by a weekend holiday, one outside the Sprint or one given as text", async () => {
    const review = await reviewOf(withoutWorkingDays, (data) => {
      data.review.publicHolidays = [{ date: "2026-01-17", name: "Saturday" }, { date: "2026-01-19", name: "Next Sprint" }, "Founders Day"];
    });
    assert.equal(review.details.workingDays, 10);
  });

  it("are the cache's working_days, or review.workingDays over it, as given", async () => {
    assert.equal((await reviewOf((data) => (data.iteration.working_days = 8))).details.workingDays, 8);
    assert.equal((await reviewOf(withoutWorkingDays, (data) => (data.review.workingDays = 7))).details.workingDays, 7);
  });
});

describe("an existing forecast", () => {
  it("loses the board rows Planning dropped and keeps a row typed with a link", async () => {
    const site = makeSite();
    await write(site);
    assert.ok(row(readSite(site, FORECAST), "Audit log"));
    edit(site, FORECAST, (forecast) => {
      sectionOf(forecast, "Sprint Backlog").items.push({ title: "Typed link row", url: "https://example.com/plan", status: "backlog", bold: false });
    });
    const planned = variant("cache.json", (cache) => {
      cache.next_sprint_items = cache.ready_backlog_items.filter((item) => item.id === "120");
    });
    const report = await write(site, { cache: planned });
    const forecast = readSite(site, FORECAST);
    assert.ok(row(forecast, "Single sign-on"));
    assert.ok(row(forecast, "Typed link row"));
    assert.equal(row(forecast, "Audit log"), undefined);
    assert.ok(report.forecast.changes.includes("removed Audit log"));
    assert.ok(report.notes.some((note) => note.includes('keeps "Typed link row"')));
  });
});

describe("an existing review", () => {
  const moved = () =>
    variant("cache.json", (cache) => {
      cache.items.find((item) => item.id === "105").status = "Done";
      cache.items.find((item) => item.id === "108").effort = 3;
    });

  it("is refreshed from the board, and what people typed is kept", async () => {
    const site = makeSite();
    await write(site);
    edit(site, REVIEW, (review) => {
      sectionOf(review, "Sprint Backlog").note = "Typed by the team\n";
      sectionOf(review, "AI Tool Usage").caption = "Typed caption\n";
      sectionOf(review, "Overall Project Snapshot").items[0].value = "99";
      sectionOf(review, "Sprint Backlog").items.push({ title: "Typed row", status: "backlog", bold: false });
      review.goals.push({ status: "suggested", title: "Typed goal", text: "Typed" });
    });
    const extras = variant("extras.json", (data) => {
      data.review.backlogNote = "From the extras";
      data.review.aiToolsCaption = "From the extras";
    });
    const report = await write(site, { cache: moved(), extras });
    assert.equal(report.review.action, "refresh");
    assert.deepEqual(report.review.changes.slice(0, 2), ["Export to CSV: status inProgress -> done", "Dark mode: estimate (blank) -> 3"]);
    const review = readSite(site, REVIEW);
    assert.equal(row(review, "Export to CSV").status, "done");
    assert.equal(row(review, "Dark mode").estimate, 3);
    assert.equal(sectionOf(review, "Sprint Backlog").note, "Typed by the team\n");
    assert.equal(sectionOf(review, "AI Tool Usage").caption, "Typed caption\n");
    assert.equal(sectionOf(review, "Overall Project Snapshot").items[0].value, "99");
    assert.ok(row(review, "Typed row"));
    assert.equal(review.goals.at(-1).title, "Typed goal");
    assert.ok(report.notes.some((note) => note.includes('keeps "Typed row"')));
  });

  it("follows Delivered while the figure still matches the table, and not after it was typed over", async () => {
    const site = makeSite();
    await write(site);
    await write(site, { cache: moved() });
    assert.equal(sectionOf(readSite(site, REVIEW), "Recent Velocity").items[0].delivered, 13);
    edit(site, REVIEW, (review) => (sectionOf(review, "Recent Velocity").items[0].delivered = 20));
    const later = variant("cache.json", (cache) => (cache.items.find((item) => item.id === "104").status = "Done"));
    await write(site, { cache: later });
    assert.equal(sectionOf(readSite(site, REVIEW), "Recent Velocity").items[0].delivered, 20);
  });

  it("is left alone once its meeting has happened", async () => {
    const site = makeSite();
    await write(site);
    edit(site, REVIEW, (review) => (review.details.recordingUrl = "https://example.com/recordings/sprint-9"));
    const before = snapshot(site);
    const report = await write(site, { cache: moved() });
    assert.deepEqual(report.review, { number: 9, action: "keep", signs: ["a recording link"] });
    assert.deepEqual(snapshot(site), before);
  });

  it("is left alone when the retro or a goal outcome holds the signs", async () => {
    const site = makeSite();
    await write(site);
    edit(site, REVIEW, (review) => {
      review.retro.wentWell = "* A real entry\n";
      review.goals[0].status = "done";
    });
    const report = await write(site, { cache: moved() });
    assert.deepEqual(report.review.signs, ["retro entries", "goal outcomes"]);
  });
});

describe("carrying the previous Sprint forward", () => {
  const site = makeSite(previousSprints);
  let report;
  let review;
  let forecast;
  before(async () => {
    report = await write(site, { extras: variant("extras.json", (data) => delete data.tables) });
    review = readSite(site, REVIEW);
    forecast = readSite(site, FORECAST);
  });

  it("runs and says which review it carried from", () => {
    assert.equal(report.review.action, "write");
    assert.equal(report.notes.some((note) => note.includes("There is no review")), false);
  });

  it("keeps a Table's headings and caption, and starts it without rows", () => {
    const table = sectionOf(review, "Demo Schedule");
    assert.equal(table._template, "table");
    assert.deepEqual(table.columns, ["Client", "Date", "Owner"]);
    assert.equal(table.caption, "Booked demos\n");
    assert.deepEqual(table.tableRows, []);
    assert.equal("fromCall" in table, false);
  });

  it("keeps a Call notes block's label and top, and starts it without a body", () => {
    const notes = sectionOf(review, "Backlog Changes from Sprint 8 Planning");
    assert.equal(notes._template, "callNotes");
    assert.equal(notes.label, "PLANNING");
    assert.equal(notes.top, true);
    assert.equal(notes.body, "");
    assert.equal("fromCall" in notes, false);
    assert.deepEqual(review.sections.map((section) => section._template).slice(0, 4), ["figures", "backlog", "table", "callNotes"]);
  });

  it("keeps small print, empties other prose, and never carries a FROM CALL note", () => {
    assert.equal(sectionOf(review, "Footnotes").body, "Small print that stays\n");
    assert.equal(sectionOf(review, "Heads up").body, "");
    assert.equal(review.sections.some((section) => "fromCall" in section), false);
    assert.equal(review.goals.some((goal) => "fromCall" in goal), false);
    assert.equal("fromCall" in review.details, false);
    assert.equal("fromCall" in review.retro, false);
  });

  it("replaces the backlog and the figures, and keeps the Figures placeholder from the titles", () => {
    assert.equal(sectionOf(review, "Sprint Backlog").items.some((item) => item.title === "Last Sprint row"), false);
    assert.equal(sectionOf(review, "Sprint Backlog").note, "Two items moved to the next Sprint");
    assert.equal(sectionOf(review, "Internal Hours").body, "");
    assert.equal(sectionOf(review, "Internal Hours").placeholder, "Paste the Hours screenshot in the editor");
    assert.match(sectionOf(review, "AI Stats").body, /^### Claude Stats\n\n!\[\]\(\/uploads\/sprint-9\/claude-stats\.png\)/);
  });

  it("carries the meeting's people but not the recording", () => {
    assert.equal(review.details.productOwner, "Sam Lee");
    assert.equal(review.details.attendees, "Sam Lee, Priya Nair, Jordan Blake");
    assert.equal(review.details.recordingUrl, "");
    assert.equal("recordingMinutes" in review.details, false);
    assert.deepEqual(
      review.references.map((reference) => reference.label),
      ["Sprint 8 retro board", "Team handbook"]
    );
  });

  it("leaves out a section the extras switch off", () => {
    assert.equal(sectionOf(review, "R&D"), undefined);
  });

  it("starts the AI Tool Usage rows from last Sprint's tools, without last Sprint's percent", async () => {
    const other = makeSite(previousSprints);
    await write(other, { extras: variant("extras.json", (data) => delete data.review.aiTools) });
    assert.deepEqual(sectionOf(readSite(other, REVIEW), "AI Tool Usage").items, [
      { member: "Priya Nair", tools: "Claude Code" },
      { member: "Jordan Blake", tools: "" },
    ]);
  });

  it("carries the forecast's layout and scope wording", () => {
    const notes = sectionOf(forecast, "Planning Notes");
    assert.deepEqual([notes._template, notes.label, notes.top, notes.body], ["callNotes", "FROM CALL", false, ""]);
    assert.equal(forecast.scopeNote, "Scope wording the team changed");
    assert.equal("fromCall" in sectionOf(forecast, "Sprint Backlog"), false);
    assert.equal(sectionOf(forecast, "The Team").items.length, 2);
  });
});

describe("a site in an older shape", () => {
  const prepare = () => makeSite(oldShapeSprints);

  it("is migrated first, then written", async () => {
    const site = prepare();
    const report = await write(site);
    assert.equal(report.migrations.dryRun, false);
    assert.deepEqual(report.migrations.changed, ["content/sprint-review/sprint-8.json", "content/sprint-forecast/sprint-9.json"]);
    const changes = report.migrations.files.find((file) => file.path === "content/sprint-review/sprint-8.json").changes;
    assert.ok(changes.some((change) => change.migration === "003-sprint-details-group" && change.message === "details.attendees: 3 names to one line"));
    assert.deepEqual([...new Set(report.migrations.files.flatMap((file) => file.changes.map((change) => change.migration)))].sort(), ["001-retro-rich-text", "002-figures-body", "003-sprint-details-group"]);
    assert.equal(report.lines[0], "Brought 2 saved files up to the site's schema with scripts/migrate.mjs:");
    assert.ok(report.lines.includes("  content/sprint-review/sprint-8.json"));
    assert.ok(report.lines.includes("    details.attendees: 3 names to one line (003-sprint-details-group)"));

    const old = readSite(site, "content/sprint-review/sprint-8.json");
    assert.equal(old.details.attendees, "Sam Lee, Priya Nair, Jordan Blake");
    assert.equal("startDate" in old, false);
    assert.equal(old.retro.wentWell, "* Typed retro entry\n");
    assert.match(sectionOf(old, "AI Stats").body, /claude-stats\.png/);

    const review = readSite(site, REVIEW);
    assert.equal(review.details.productOwner, "Sam Lee");
    assert.equal(review.details.attendees, "Sam Lee, Priya Nair, Jordan Blake");
    assert.deepEqual(review.goals, [{ status: "suggested", text: "Customers can reset their password (web#101)" }]);
    assert.equal(sectionOf(review, "Standing notes").body, "Small print that stays\n");
    const forecast = readSite(site, "content/sprint-forecast/sprint-9.json");
    assert.equal(forecast.details.capacity, "~25 pts");
    assert.ok(report.notes.some((note) => note.startsWith("Brought content/sprint-review/sprint-8.json")));
  });

  it("is left exactly as it was by a dry run, which reports what a real run reports", async () => {
    const site = prepare();
    const before = snapshot(site);
    const dry = await write(site, { dry: true });
    assert.deepEqual(snapshot(site), before);
    assert.equal(dry.dry, true);
    assert.equal(dry.migrations.dryRun, true);
    assert.equal(dry.lines[0], "Dry run: nothing is written.");
    assert.equal(dry.lines[1], "Would bring 2 saved files up to the site's schema with scripts/migrate.mjs:");

    const real = await write(prepare());
    assert.deepEqual([dry.review, dry.forecast], [real.review, real.forecast]);
    const asReal = (lines) =>
      lines
        .filter((line) => line !== "Dry run: nothing is written." && !line.startsWith("NOTE: Brought "))
        .map((line) => line.replace(/^Would (bring|write|refresh)/, (_, verb) => ({ bring: "Brought", write: "Wrote", refresh: "Refreshed" })[verb]));
    assert.deepEqual(asReal(dry.lines), asReal(real.lines));
  });

  it("stops when a migration would still change a file on another run", async () => {
    const never = [{ name: "999-never-settles", collections: ["sprint-review"], migrate: (doc) => ({ changes: [`bump ${(doc.bumps = (doc.bumps ?? 0) + 1)}`], left: [] }) }];
    const site = prepare();
    const before = snapshot(site);
    await assert.rejects(
      collectNotes(() => migrateSite(site, true, never)),
      (error) => /would still change on another run/.test(error.message) && error.message.includes("bump 1 (999-never-settles)")
    );
    assert.deepEqual(snapshot(site), before);
  });

  it("migrates the sample files the starter shipped before the details group", async () => {
    const site = makeSite(mainSamples);
    const sprint12 = readSite(site, "content/sprint-review/sprint-12.json");
    const cache = variant("cache.json", (data) => {
      data.iteration = { ...data.iteration, title: "Sprint 13", number: 13, start_date: "2026-01-05" };
    });
    const report = await write(site, { cache, extras: null });
    assert.deepEqual(report.migrations.changed, ["content/sprint-review/sprint-12.json", "content/sprint-forecast/sprint-13.json"]);
    assert.equal(report.lines[0], "Brought 2 saved files up to the site's schema with scripts/migrate.mjs:");
    const migrated = readSite(site, "content/sprint-review/sprint-12.json");
    assert.equal(migrated.details.productOwner, sprint12.productOwner);
    assert.equal(migrated.details.attendees, sprint12.attendees.join(", "));
    assert.equal(readSite(site, "content/sprint-review/sprint-13.json").details.productOwner, sprint12.productOwner);
  });
});

describe("a bad input", () => {
  const untouched = (site, args, pattern) => {
    const before = snapshot(site);
    const result = run(site, args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout.includes("Wrote"), false);
    assert.match(result.stderr, pattern);
    assert.deepEqual(snapshot(site), before);
    return result;
  };

  it("refuses a newer cache format and names it, before migrating anything", () => {
    const cache = variant("cache.json", (data) => (data.format = 2));
    const result = untouched(makeSite(oldShapeSprints), ["--cache", cache], /input format 2, and this writer reads format 1/);
    assert.match(result.stderr, /^ERROR: /);
    assert.match(result.stderr, /reviewed starter commit/);
  });

  it("refuses a newer extras format", () => {
    const extras = variant("extras.json", (data) => (data.format = 3));
    untouched(makeSite(oldShapeSprints), ["--cache", input("cache.json"), "--extras", extras], /input format 3, and this writer reads format 1/);
  });

  it("refuses a file with no format, or one that is not a whole number", () => {
    untouched(makeSite(), ["--cache", variant("cache.json", (data) => delete data.format)], /has no "format" field. Add "format": 1/);
    untouched(makeSite(), ["--cache", variant("cache.json", (data) => (data.format = "1"))], /"format": "1", which is not a whole number/);
    untouched(makeSite(), ["--cache", input("cache.json"), "--extras", variant("extras.json", (data) => delete data.format)], /extras.json has no "format" field/);
  });

  it("refuses an array field that holds an object, naming it, before migrating an old-shape site", () => {
    const cache = variant("cache.json", (data) => (data.items = {}));
    untouched(makeSite(oldShapeSprints), ["--cache", cache], /cache\.json has "items" as an object, and it must be an array\./);
  });

  it("refuses every array field of the cache and the extras that holds something else, with nothing changed", async () => {
    const site = makeSite(oldShapeSprints);
    const before = snapshot(site);
    const cacheFields = {
      items: (data) => (data.items = {}),
      next_sprint_items: (data) => (data.next_sprint_items = "none"),
      ready_backlog_items: (data) => (data.ready_backlog_items = {}),
      team: (data) => (data.team = 4),
      "items[0].assignees": (data) => (data.items[0].assignees = {}),
      "next_sprint_items[0].labels_or_tags": (data) => (data.next_sprint_items = [{ title: "Next", labels_or_tags: "armada" }]),
    };
    const extrasFields = {
      references: (data) => (data.references = {}),
      custom_sections: (data) => (data.custom_sections = {}),
      figures: (data) => (data.figures = {}),
      tables: (data) => (data.tables = {}),
      "tables[0].rows": (data) => (data.tables[0].rows = "Acme"),
      "tables[0].columns": (data) => (data.tables[0].columns = {}),
      "review.goals": (data) => (data.review.goals = "Ship it"),
      "review.committed": (data) => (data.review.committed = {}),
      "review.velocity": (data) => (data.review.velocity = {}),
      "review.aiTools": (data) => (data.review.aiTools = {}),
      "review.publicHolidays": (data) => (data.review.publicHolidays = {}),
      "forecast.goals": (data) => (data.forecast.goals = {}),
      "forecast.publicHolidays": (data) => (data.forecast.publicHolidays = "Mon 26 Jan"),
      "forecast.team": (data) => (data.forecast.team = {}),
      "forecast.addFromReady": (data) => (data.forecast.addFromReady = "120"),
      "custom_sections[0].columns": (data) => (data.custom_sections[0].columns = "Client"),
    };
    const refuses = async (options, name) =>
      assert.rejects(write(site, options), (error) => error.message.includes(`has "${name}" as `) && error.message.includes("must be an array"), name);
    for (const [name, edit] of Object.entries(cacheFields)) await refuses({ cache: variant("cache.json", edit) }, name);
    for (const [name, edit] of Object.entries(extrasFields)) await refuses({ extras: variant("extras.json", edit) }, name);
    assert.deepEqual(snapshot(site), before);
  });

  it("reads an array field that is null as left out", async () => {
    const cache = variant("cache.json", (data) => Object.assign(data, { next_sprint_items: null, ready_backlog_items: null, team: null }));
    const extras = variant("extras.json", (data) => Object.assign(data, { references: null, figures: null, tables: null, review: { ...data.review, goals: null }, forecast: { addFromReady: null } }));
    const report = await write(makeSite(), { cache, extras });
    assert.equal(report.review.items, 13);
  });

  it("refuses a Sprint the cache does not hold", () => {
    untouched(makeSite(), [...defaultArgs(), "--sprint", "8"], /The cache holds Sprint 9, not Sprint 8/);
  });

  it("names the Sprint the cache holds as Sprint N when iteration.title is missing or empty", () => {
    for (const title of [undefined, ""]) {
      const cache = variant("cache.json", (data) => (data.iteration.title = title));
      untouched(makeSite(), ["--cache", cache, "--sprint", "8"], /^ERROR: The cache holds Sprint 9, not Sprint 8\. Fetch Sprint 8 into the cache first\./);
    }
  });

  it("reads a numeric iteration.number given as a string, as --sprint does", () => {
    const cache = variant("cache.json", (data) => (data.iteration.number = "9"));
    for (const extra of [[], ["--sprint", "9"]]) {
      const site = makeSite();
      const result = run(site, ["--cache", cache, ...extra]);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(Object.keys(snapshot(site)).filter((path) => path.includes("sprint-1")), ["content/sprint-forecast/sprint-10.json"]);
      assert.equal(readSite(site, REVIEW).number, 9);
    }
  });

  it("refuses an iteration.number that is not a whole number of 1 or more, before comparing it with --sprint", () => {
    for (const number of ["nine", "9.5", "", 0, -9, 9.5, true, [9]]) {
      const cache = variant("cache.json", (data) => (data.iteration.number = number));
      const pattern = new RegExp(`iteration\\.number in the cache must be a whole number of 1 or more, not "${String(number)}"`);
      untouched(makeSite(), ["--cache", cache], pattern);
      untouched(makeSite(), ["--cache", cache, "--sprint", "9"], pattern);
    }
    untouched(makeSite(), [...defaultArgs(), "--sprint", "nine"], /^ERROR: --sprint must be a whole number of 1 or more, not "nine"\./);
  });

  it("stops on a Sprint file that is not valid JSON, with nothing changed", () => {
    const site = makeSite(oldShapeSprints);
    writeFileSync(join(site, "content/sprint-review/sprint-1.json"), "{ not json");
    untouched(site, defaultArgs(), /sprint-1\.json is not valid JSON/);
  });

  it("prints the lines of the steps it finished when it fails after writing the review", () => {
    const site = makeSite();
    const forecasts = join(site, "content/sprint-forecast");
    mkdirSync(forecasts, { recursive: true });
    chmodSync(forecasts, 0o555);
    try {
      const result = run(site, defaultArgs());
      assert.equal(result.status, 1);
      assert.match(result.lines[0], /^Wrote review 9: /);
      assert.equal(result.lines.length, 1);
      assert.match(result.stderr, /EACCES/);
    } finally {
      chmodSync(forecasts, 0o755);
    }
  });

  it("runs only from a site root", () => {
    const result = run(scratch(), defaultArgs());
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not a sprint review site/);
  });
});
