import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
