// markdownFrom, read back with the parser Tina uses for a rich-text field set to parser: markdown.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseMDX } from "@tinacms/mdx";
import { markdownFrom } from "./markdown.mjs";

const FIELD = { type: "rich-text", name: "body", parser: { type: "markdown" } };
const blocksOf = (markdown) => parseMDX(markdown, FIELD, (url) => url).children;
const wordsOf = (block) => block.children.map((child) => (child.type === "break" ? "\n" : child.text)).join("");

describe("plain text as markdown", () => {
  it("writes a line of dashes or equals signs with its first character escaped", () => {
    assert.equal(markdownFrom("Shipped the fix\n-", "Test"), "Shipped the fix\\\n\\-\n");
    assert.equal(markdownFrom("Shipped the fix\n==", "Test"), "Shipped the fix\\\n\\==\n");
  });

  it("reads back as one paragraph of the same words, whatever the line is or starts with", () => {
    const lines = ["-", "--", "---", "----", "=", "==", "====", "#", "###", "+", "1.", "2)", "# Title", "- item", "> quote", "1. step"];
    for (const line of lines) {
      for (const text of [line, `Shipped the fix\n${line}`]) {
        const blocks = blocksOf(markdownFrom(text, "Test"));
        assert.deepEqual(blocks.map((block) => block.type), ["p"], JSON.stringify(text));
        assert.equal(wordsOf(blocks[0]), text);
      }
    }
  });
});
