// The wording a run prints, from the data it reports, and the per-run note collector.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectNotes, note } from "./common.mjs";
import { migrationLines } from "./migrate-site.mjs";
import { forecastLine, reviewLine } from "./report.mjs";

describe("the line for a review", () => {
  const written = { number: 9, action: "write", items: 13, points: 39, donePoints: 10 };

  it("says what it wrote, or would write on a dry run", () => {
    assert.equal(reviewLine(written, false), "Wrote review 9: 13 items, 10 of 39 points done.");
    assert.equal(reviewLine(written, true), "Would write review 9: 13 items, 10 of 39 points done.");
  });

  it("says what it refreshed or checked, and that it only filled empty sections when nothing on the board moved", () => {
    const refreshed = { number: 9, action: "refresh", changes: ["Dark mode: estimate (blank) -> 3", "Sprint 9 Delivered 10 -> 13"], filled: false };
    assert.equal(reviewLine(refreshed, false), "Refreshed review 9: Dark mode: estimate (blank) -> 3; Sprint 9 Delivered 10 -> 13.");
    assert.equal(reviewLine(refreshed, true), "Would refresh review 9: Dark mode: estimate (blank) -> 3; Sprint 9 Delivered 10 -> 13.");
    assert.equal(reviewLine({ number: 9, action: "refresh", changes: [], filled: true }, false), "Refreshed review 9: no board changes; filled empty sections from this run.");
    assert.equal(reviewLine({ number: 9, action: "check", changes: [], filled: false }, true), "Checked review 9: no board changes.");
  });

  it("says why it kept a review as it is", () => {
    assert.equal(reviewLine({ number: 9, action: "keep", signs: ["a recording link", "goal outcomes"] }, false), "Kept review 9 as it is: it already holds a recording link and goal outcomes, so its meeting looks done.");
  });
});

describe("the line for a forecast", () => {
  it("says where a new forecast's rows came from", () => {
    const unfinished = { number: 10, action: "write", items: 10, points: 36, from: "unfinished" };
    assert.equal(forecastLine(unfinished, false), "Wrote forecast 10: 10 items, 36 points, from Sprint 9's unfinished items.");
    assert.equal(forecastLine({ ...unfinished, from: "board" }, true), "Would write forecast 10: 10 items, 36 points, from Sprint 10 on the board.");
  });

  it("says what it refreshed against the board, or checked", () => {
    assert.equal(forecastLine({ number: 10, action: "refresh", changes: ["Audit log: status ready -> inProgress"], filled: false }, false), "Refreshed forecast 10 against the board: Audit log: status ready -> inProgress.");
    assert.equal(forecastLine({ number: 10, action: "check", changes: [], filled: false }, false), "Checked forecast 10 against the board: no board changes.");
  });

  it("says its rows stay while the board has nothing in the Sprint", () => {
    const stay = "forecast 10: the board has nothing in Sprint 10 yet, so its rows stay as they are.";
    assert.equal(forecastLine({ number: 10, action: "keep" }, false), `Kept ${stay}`);
    assert.equal(forecastLine({ number: 10, action: "fill" }, false), `Filled empty sections of ${stay}`);
    assert.equal(forecastLine({ number: 10, action: "fill" }, true), `Would fill empty sections of ${stay}`);
  });
});

describe("the lines for migrated files", () => {
  const report = {
    changed: ["content/sprint-review/sprint-8.json"],
    files: [
      { path: "content/sprint-review/sprint-8.json", changes: [{ migration: "003-sprint-details-group", message: "details.attendees: 3 names to one line" }], left: [] },
      { path: "content/sprint-forecast/sprint-9.json", changes: [], left: [{ migration: "002-figures-body", message: "a section left" }] },
    ],
  };

  it("list each changed file with its changes, and leave out a file that only has something left", () => {
    assert.deepEqual(migrationLines(report, false), [
      "Brought 1 saved file up to the site's schema with scripts/migrate.mjs:",
      "  content/sprint-review/sprint-8.json",
      "    details.attendees: 3 names to one line (003-sprint-details-group)",
    ]);
    assert.equal(migrationLines(report, true)[0], "Would bring 1 saved file up to the site's schema with scripts/migrate.mjs:");
  });

  it("are empty when nothing changed", () => {
    assert.deepEqual(migrationLines({ changed: [], files: [] }, false), []);
  });
});

describe("collecting notes", () => {
  it("returns the notes a run raised, once each and in order, with the run's value", async () => {
    const { value, notes } = await collectNotes(async () => {
      note("first");
      note("second");
      note("first");
      return 42;
    });
    assert.deepEqual([value, notes], [42, ["first", "second"]]);
  });

  it("keeps the notes of overlapping runs apart", async () => {
    const run = (name, wait) =>
      collectNotes(async () => {
        note(`${name} before`);
        await new Promise((resolve) => setTimeout(resolve, wait));
        note(`${name} after`);
      });
    const [slow, quick] = await Promise.all([run("slow", 20), run("quick", 0)]);
    assert.deepEqual(slow.notes, ["slow before", "slow after"]);
    assert.deepEqual(quick.notes, ["quick before", "quick after"]);
  });

  it("refuses a note raised outside a run, so none is lost", () => {
    assert.throws(() => note("nobody is listening"), /outside collectNotes/);
  });
});
