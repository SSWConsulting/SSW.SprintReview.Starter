import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectNotes } from "./common.mjs";
import { isPullRequest, makeStatusOf, rowFrom } from "./rows.mjs";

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

  it("is mapped quietly once extras.statusMap names it", async () => {
    const { value, notes } = await collectNotes(async () => makeStatusOf({ UAT: "inReview" })("UAT"));
    assert.deepEqual([value, notes], [{ status: "inReview", mapped: true }, []]);
  });
});
