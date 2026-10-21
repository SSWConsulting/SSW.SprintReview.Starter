import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectNotes } from "./common.mjs";
import { isPullRequest, makeStatusOf, placeStatus, rowFrom } from "./rows.mjs";

describe("a backlog row from a cache item", () => {
  it("takes assignees as objects, bare logins or Azure DevOps identities, and drops bots", () => {
    const item = { title: "Fix login", status: "Done", assignees: ["octo", { displayName: "Ada Lovelace" }, { name: "Sam" }, { login: "dependabot[bot]" }] };
    assert.equal(rowFrom(item, makeStatusOf()).assignees, "octo, Ada Lovelace, Sam");
  });

  it("treats pull_request and PullRequest as pull requests, and nothing else", () => {
    assert.ok(isPullRequest({ type: "pull_request" }));
    assert.ok(isPullRequest({ type: "PullRequest" }));
    assert.ok(!isPullRequest({ type: "issue" }));
    assert.ok(!isPullRequest({}));
  });
});

describe("a board status the writer does not know", () => {
  it("shows as Backlog and says to add it to extras.statusMap", async () => {
    const { value, notes } = await collectNotes(async () => makeStatusOf()("UAT"));
    assert.deepEqual(value, { status: "backlog", mapped: false });
    assert.deepEqual(notes, ['Board status "UAT" has no site status yet, so its rows show as Backlog. Add it to extras.statusMap.']);
  });

  it("says which extras.statusMap value to fix when the map sends it somewhere that is not a site status", async () => {
    const { value, notes } = await collectNotes(async () => makeStatusOf({ UAT: "inreview" })("UAT"));
    assert.deepEqual(value, { status: "backlog", mapped: false });
    assert.deepEqual(notes, [
      'extras.statusMap sends "UAT" to "inreview", which is not a site status, so the writer ignored it. The site statuses are: done, pendingRelease, inReview, inProgress, blocked, ready, backlog, needsTriage, wontDo.',
      'Board status "UAT" has no site status, so its rows show as Backlog until its extras.statusMap value is fixed.',
    ]);
  });

  it("is mapped quietly once extras.statusMap names it", async () => {
    const { value, notes } = await collectNotes(async () => makeStatusOf({ UAT: "inReview" })("UAT"));
    assert.deepEqual([value, notes], [{ status: "inReview", mapped: true }, []]);
  });
});

describe("where a board status goes", () => {
  it("takes extras.statusMap before the writer's words, and says which one answered", () => {
    const place = placeStatus({ "  Ready   for QA \u{1F680}": "inReview", Done: "wontDo", Odd: "nonsense" });
    assert.deepEqual(place("ready for qa"), { status: "inReview", from: "statusMap" });
    assert.deepEqual(place("DONE"), { status: "wontDo", from: "statusMap" });
    assert.deepEqual(place("In Progress"), { status: "inProgress", from: "writer" });
  });

  it("has no answer for a word neither knows, or one mapped to something that is not a site status", () => {
    const place = placeStatus({ Odd: "nonsense" });
    assert.deepEqual(place("UAT"), { status: null, from: null });
    assert.deepEqual(place("Odd"), { status: null, from: null });
  });
});
