// Tests of `fill` that need the starter's own tables changed, which the command line cannot do.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fill } from "./fill.mjs";
import { CARD_ALIASES, CARD_LABELS } from "./sections.mjs";

const SNAPSHOT = "Overall Project Snapshot";
const computed = { sprint: 9, snapshot: {}, current: {} };
const filled = (items) => fill([{ _template: "cards", heading: SNAPSHOT, items }], { review: { snapshot: { backlog_ready: 134 } } }, "review", computed)[0].items;

// What a starter label change looks like: a new label for the key, and the new label's words as an alias.
function renamed(run) {
  const label = CARD_LABELS["backlog ready"];
  CARD_LABELS["backlog ready"] = () => "Ready Items";
  CARD_ALIASES["ready items"] = "backlog ready";
  try {
    return run();
  } finally {
    CARD_LABELS["backlog ready"] = label;
    delete CARD_ALIASES["ready items"];
  }
}

describe("a snapshot card renamed in the starter", () => {
  it("still gets its value from the same id, in a file saved under the old label and under the new one", () => {
    renamed(() => {
      assert.deepEqual(filled([{ label: "Backlog Ready", value: "" }]), [{ label: "Backlog Ready", value: "134" }]);
      assert.deepEqual(filled([{ label: "Ready Items", value: "" }]), [{ label: "Ready Items", value: "134" }]);
    });
  });

  it("draws the new label on a new section, once", () => {
    renamed(() => assert.deepEqual(filled([]), [{ label: "Ready Items", value: "134" }]));
    assert.deepEqual(filled([]), [{ label: "Backlog Ready", value: "134" }]);
  });
});
