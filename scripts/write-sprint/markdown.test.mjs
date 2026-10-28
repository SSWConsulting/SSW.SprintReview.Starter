// markdownFrom, and the helpers the call command reads and appends with, read back with the parser Tina uses for a rich-text field set to parser: markdown.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseMDX } from "@tinacms/mdx";
import { resave } from "./helpers.mjs";
import { addAttendees, appendBullets, attendeeNames, markdownFrom, markdownUnits, plainText } from "./markdown.mjs";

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

describe("markdown read as the words it shows", () => {
  it("drops escapes, link wrappers, list marks and emphasis marks, and keeps an escaped character as a literal one", () => {
    assert.equal(plainText("**Sam** [Lee](https://example.com/sam), _Priya_ Nair\n"), "Sam Lee, Priya Nair");
    assert.equal(plainText("- a \\_literal\\_ name"), "a _literal_ name");
    assert.equal(plainText("Shipped\\\nthe fix"), "Shipped the fix");
    assert.equal(plainText("<https://example.com/x> and ![alt](/a.png)"), "https://example.com/x and alt");
    assert.equal(plainText("## Heading\n> quote\n1. one"), "Heading quote one");
    assert.equal(plainText("* - a\n  > > b\n3. # c"), "a b c");
    assert.equal(plainText("* \\- a literal dash"), "- a literal dash");
  });

  it("reads a nested list as the same words after Tina saves it again, however deep it goes", () => {
    for (const markdown of ["* A:\n  - b\n    - c\n* D\n", "1. First:\n   - nested\n2. Second\n", "- Parent\n\n  - Child after a blank\n- Sibling\n"]) {
      assert.equal(plainText(resave(markdown)), plainText(markdown), JSON.stringify(markdown));
    }
    assert.equal(plainText("* A:\n  - b\n    - c\n* D\n"), "A: b c D");
  });

  it("leaves a web address as typed, so it reads the same before and after Tina links it", () => {
    assert.equal(plainText("see https://example.com/a_b_c now"), "see https://example.com/a_b_c now");
    const addresses = ["see https://dev.azure.com/acme/web/_workitems/edit/412 now", "www.example.com/~sam/*x*", "<https://example.com/a_b>", "**https://example.com/a_b** done", "_https://example.com/x_ done"];
    for (const markdown of addresses) {
      assert.equal(plainText(resave(markdown)), plainText(markdown), JSON.stringify(markdown));
    }
  });

  it("reads an address a person bolds or italicises as the words the call wrote, with the punctuation that follows it", () => {
    const cases = [
      ["See https://example.com/docs.", "See **https://example.com/docs**."],
      ["See https://example.com/docs.", "See _https://example.com/docs_."],
      ["See https://example.com/docs.", "**See https://example.com/docs.**"],
      ["Is it https://example.com/docs?", "Is it *https://example.com/docs*?"],
      ["Docs: https://example.com/docs, then", "Docs: **https://example.com/docs**, then"],
      ["(see https://example.com/docs)", "(see **https://example.com/docs**)"],
    ];
    for (const [written, styled] of cases) {
      assert.equal(plainText(styled), written, JSON.stringify(styled));
      assert.equal(plainText(resave(styled)), written, JSON.stringify(styled));
    }
  });

  it("reads an address with punctuation after it the same before and after Tina links it", () => {
    for (const written of ["See https://example.com/docs.", "See https://example.com/docs", "Is it https://example.com/docs?", "(see https://example.com/docs)", "https://example.com/docs, then"]) {
      assert.equal(plainText(resave(written)), plainText(written), JSON.stringify(written));
      assert.equal(plainText(written), written);
    }
  });

  it("reads the names on an Attendees line, splitting on commas, semicolons, ampersands and the word and", () => {
    assert.deepEqual(attendeeNames("Sam Lee, Priya Nair & Jordan Blake and Mei Tanaka; Tom Reyes\n"), ["Sam Lee", "Priya Nair", "Jordan Blake", "Mei Tanaka", "Tom Reyes"]);
    assert.deepEqual(attendeeNames("Anderson, Sandra"), ["Anderson", "Sandra"]);
    assert.deepEqual([attendeeNames(""), attendeeNames(undefined)], [[], []]);
  });
});

describe("names added to an Attendees line", () => {
  it("adds a name the line does not hold, in the line's own closing newline, and keeps the line as it is", () => {
    assert.deepEqual(addAttendees("Sam Lee, Priya Nair\n", ["Mei Tanaka", "sam lee"]), { line: "Sam Lee, Priya Nair, Mei Tanaka\n", added: ["Mei Tanaka"] });
    assert.deepEqual(addAttendees("Sam Lee", []), { line: "Sam Lee", added: [] });
    assert.deepEqual(addAttendees(undefined, ["Mei Tanaka"]), { line: "Mei Tanaka", added: ["Mei Tanaka"] });
  });

  it("skips what is not a name, and writes a leading dash as text", () => {
    assert.deepEqual(addAttendees("Sam Lee", [5, "", "  ", null]), { line: "Sam Lee", added: [] });
    assert.deepEqual(addAttendees("", ["- Mei"]), { line: "\\- Mei", added: ["- Mei"] });
  });

  it("finds a name again that has an ampersand or a comma in it, so a second run adds nothing", () => {
    for (const name of ["A & B", "Smith, John", "Pat_Jones *Jr*"]) {
      const once = addAttendees("Sam Lee", [name]);
      assert.equal(once.added.length, 1, name);
      assert.deepEqual(addAttendees(once.line, [name]), { line: once.line, added: [] }, name);
    }
  });
});

describe("bullets appended to a rich-text column", () => {
  const itemsOf = (markdown) => blocksOf(markdown).flatMap((block) => (block.type === "ul" || block.type === "ol" ? block.children.map((item) => item.children[0].children.map((child) => child.text).join("")) : []));

  it("starts a list in an empty column, and numbers on from an ordered list in its own mark", () => {
    assert.deepEqual(appendBullets("", ["a", "b"]), { markdown: "* a\n* b\n", added: 2 });
    assert.deepEqual(appendBullets(undefined, ["z"]), { markdown: "* z\n", added: 1 });
    assert.deepEqual(appendBullets("1. a\n2. b\n", ["c"]), { markdown: "1. a\n2. b\n3. c\n", added: 1 });
    assert.deepEqual(appendBullets("3) x\n4) y\n", ["z"]), { markdown: "3) x\n4) y\n5) z\n", added: 1 });
  });

  it("adds straight under a list with the list's own mark, under its top level when it has a nested one, and after a blank line otherwise", () => {
    assert.equal(appendBullets("- a\n  - nested\n", ["b"]).markdown, "- a\n  - nested\n- b\n");
    assert.equal(appendBullets("* a\n\n* b\n", ["c"]).markdown, "* a\n\n* b\n* c\n");
    assert.equal(appendBullets("Just words\n", ["c"]).markdown, "Just words\n\n* c\n");
    assert.equal(appendBullets("Intro\n\n* a\n\nClosing words\n", ["b"]).markdown, "Intro\n\n* a\n\nClosing words\n\n* b\n");
  });

  it("indents the lines of an entry that has more than one, so they stay in its bullet", () => {
    assert.equal(appendBullets("", ["line one\nline two"]).markdown, "* line one\n  line two\n");
  });

  it("drops a list mark an entry starts with, so the entry is an item of the list and a second run finds it", () => {
    const entries = ["- Pairing worked", "1. Fast reviews", "> Quoted"];
    const once = appendBullets("", entries);
    assert.equal(once.markdown, "* Pairing worked\n* Fast reviews\n* > Quoted\n");
    assert.deepEqual(appendBullets(once.markdown, entries), { markdown: once.markdown, added: 0 });
  });

  it("goes on in the list's own mark under a last item that runs to a second paragraph", () => {
    assert.equal(appendBullets("1. First\n\n   more on first\n", ["Second"]).markdown, "1. First\n\n   more on first\n2. Second\n");
    assert.equal(appendBullets("- a\n\n  more\n", ["b"]).markdown, "- a\n\n  more\n- b\n");
  });

  it("returns the column as it was when every entry is already there, in any case, spacing or markup", () => {
    const column = "* **A** b\n* [Link text](https://example.com)\n";
    assert.deepEqual(appendBullets(column, ["a b", "LINK   text", "  "]), { markdown: column, added: 0 });
    assert.deepEqual(appendBullets("* a\n", []), { markdown: "* a\n", added: 0 });
  });

  it("reads each result back as the list and the entries a person would see", () => {
    const cases = [
      ["", ["a", "b"], ["ul"], ["a", "b"]],
      ["1. a\n2. b\n", ["c"], ["ol"], ["a", "b", "c"]],
      ["Just words\n", ["c"], ["p", "ul"], ["c"]],
      ["- a\n  - nested\n", ["b"], ["ul"], ["a", "b"]],
      ["* a\n\n* b\n", ["c"], ["ul"], ["a", "b", "c"]],
      ["", ["- Pairing worked"], ["ul"], ["Pairing worked"]],
      ["1. First\n\n   more on first\n", ["Second"], ["ol"], ["First", "Second"]],
    ];
    for (const [column, entries, types, items] of cases) {
      const { markdown } = appendBullets(column, entries);
      assert.deepEqual(blocksOf(markdown).map((block) => block.type), types, JSON.stringify(markdown));
      assert.deepEqual(itemsOf(markdown), items, JSON.stringify(markdown));
    }
  });

  it("splits a column into the list items and paragraphs it holds", () => {
    assert.deepEqual(markdownUnits("* a\n  more\n* b\n\nPara\ntwo\n"), ["* a\n  more", "* b", "Para\ntwo"]);
    assert.deepEqual(markdownUnits(""), []);
  });

  it("keeps a nested list in the item it belongs to at any depth, and starts a new item at a list line indented less than the item's text", () => {
    assert.deepEqual(markdownUnits("* a\n  - b\n  - c\n* d\n"), ["* a\n  - b\n  - c", "* d"]);
    assert.deepEqual(markdownUnits("* A:\n  - b\n    - c\n* D\n"), ["* A:\n  - b\n    - c", "* D"]);
    assert.deepEqual(markdownUnits("1. First:\n   - nested\n2. Second\n"), ["1. First:\n   - nested", "2. Second"]);
    assert.deepEqual(markdownUnits("- Parent\n\n  - Child after a blank\n- Sibling\n"), ["- Parent\n  - Child after a blank", "- Sibling"]);
    assert.deepEqual(markdownUnits("  * a\n  * b\n"), ["  * a", "  * b"]);
    assert.deepEqual(markdownUnits("1. a\n  - b\n"), ["1. a", "  - b"]);
    assert.deepEqual(markdownUnits("* a\n * b\n- c\n"), ["* a", " * b", "- c"]);
  });

  it("does not add an entry again that holds a nested list, whichever marks Tina saves it with", () => {
    for (const entry of ["Tighten the checklist:\n- run the smoke test\n- tag the build", "A:\n- b\n  - c", "First:\n  1. one\n  2. two"]) {
      const { markdown } = appendBullets("", [entry]);
      assert.equal(markdownUnits(markdown).length, 1, JSON.stringify(markdown));
      assert.equal(appendBullets(markdown, [entry]).added, 0, JSON.stringify(markdown));
      assert.equal(appendBullets(resave(markdown), [entry]).added, 0, JSON.stringify(resave(markdown)));
    }
  });
});
