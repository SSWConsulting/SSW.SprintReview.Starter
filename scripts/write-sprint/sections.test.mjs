// Tests of the starter's section templates against the writer, which carries each one forward by its template name.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { collectNotes } from "./common.mjs";
import { repoRoot, sectionTemplates } from "./helpers.mjs";
import { carrySections } from "./sections.mjs";

describe("the section templates and the Tina schema", () => {
  // A team's own templates are carried without content on purpose. The starter's CI runs this with none.
  const ownTemplates = !/customSectionTemplates: Template\[\] = \[\];/.test(readFileSync(join(repoRoot, "tina/collections/custom-sections.ts"), "utf8"));

  it("carries every template in tina/tina-lock.json by name, never as a custom section", { skip: ownTemplates && "this site has its own section templates" }, async () => {
    for (const collection of ["sprintReview", "sprintForecast"]) {
      for (const { name } of sectionTemplates(collection)) {
        const { notes } = await collectNotes(async () => carrySections([{ _template: name, heading: "A heading" }], [], { sprint: 9 }));
        assert.ok(
          !notes.some((note) => note.includes("custom section")),
          `The writer carries the ${collection} template "${name}" as a custom section, without its content. Give it a case in carrySections in scripts/write-sprint/sections.mjs.`
        );
      }
    }
  });
});
