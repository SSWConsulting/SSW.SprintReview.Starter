import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyColours, colour, cssVariables, link, palette } from "./theme.ts";

const TODAY = { accent: "#cc4141", band: "#333333", bandTitle: "#ffffff", bandSub: "#aaaaaa", tintRow: colour.tintRow, accentHover: "#b53838" };

describe("palette", () => {
  it("is today's colours when nothing is set", () => {
    assert.deepEqual(palette({}), TODAY);
    assert.deepEqual(palette({ accentColour: "", bandColour: null }), TODAY);
  });

  it("takes a team's hex and derives the row tint and hover from the accent", () => {
    const blue = palette({ accentColour: "#0065AD", bandColour: "#183B66" });
    assert.equal(blue.accent, "#0065ad");
    assert.equal(blue.band, "#183b66");
    assert.equal(blue.tintRow, "#f5f9fc");
    assert.equal(blue.accentHover, "#005998");
  });

  it("turns the title and dates dark on a light band, and leaves them alone on a dark one", () => {
    const text = (bandColour) => { const { bandTitle, bandSub } = palette({ bandColour }); return [bandTitle, bandSub]; };
    assert.deepEqual(text("#dceeff"), ["#333333", "#555555"]);
    for (const dark of ["#183b66", "#1d2c6c", "#cc4141"]) assert.deepEqual(text(dark), ["#ffffff", "#aaaaaa"]);
  });

  it("keeps the first six digits of an alpha hex and falls back on anything that is not a hex", () => {
    assert.equal(palette({ accentColour: "#0065ADcc" }).accent, "#0065ad");
    for (const bad of ["red", "#fff", "0065ad", "#0065ad;}", 'x" onload="y']) assert.deepEqual(palette({ accentColour: bad, bandColour: bad }), TODAY);
  });

  it("writes the accent into the page variables, and defaults match globals.css", () => {
    assert.deepEqual(cssVariables({ accentColour: "#0065ad" }), { "--accent": "#0065ad", "--accent-hover": "#005998" });
    const globals = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    assert.match(globals, /--accent: #cc4141;/);
    assert.match(globals, /--accent-hover: #b53838;/);
    assert.deepEqual(cssVariables({}), { "--accent": "#cc4141", "--accent-hover": "#b53838" });
  });
});

describe("applyColours", () => {
  it("sets the sheet's colours and the link colour, and resets them when a team clears them", () => {
    applyColours({ accentColour: "#0065ad", bandColour: "#183b66" });
    assert.deepEqual([colour.accent, colour.band, link.color], ["#0065ad", "#183b66", "#0065ad"]);
    applyColours({});
    assert.deepEqual([colour.accent, colour.band, colour.tintRow, link.color], ["#cc4141", "#333333", TODAY.tintRow, "#cc4141"]);
  });
});
