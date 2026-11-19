// Tests of `write-sprint.mjs settings`, and of the field list against the Tina schema it describes.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { cleanUp, jsonFile, makeSite, readSite, repoRoot, run, scratch, snapshot, tinaCollection } from "./helpers.mjs";
import { SETTINGS_FIELDS, listSettings, setSettings } from "./settings.mjs";

after(cleanUp);

const FILE = "content/settings/settings.json";
const rawSettings = (site) => readFileSync(join(site, FILE), "utf8");
const patchOf = (patch) => jsonFile({ format: 1, ...patch });
const set = (site, patch, options = {}) => setSettings(site, { set: patchOf(patch), ...options });
const edit = (site, change) => {
  const settings = readSite(site, FILE);
  change(settings);
  writeFileSync(join(site, FILE), `${JSON.stringify(settings, null, 2)}\n`);
};
const listed = (site) => {
  const result = run(site, ["settings", "--json"]);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};

describe("settings, listed", () => {
  it("gives each field's name, type, whether it is required, what it holds and its value now", () => {
    const site = makeSite();
    const before = snapshot(site);
    const report = listed(site);
    assert.deepEqual(Object.keys(report), ["fields", "lines"]);
    assert.deepEqual(
      report.fields.map((field) => [field.name, field.type, field.required]),
      [
        ["teamName", "text", true],
        ["logo", "image", false],
        ["logoWidth", "number", false],
        ["accentColour", "text", false],
        ["bandColour", "text", false],
        ["boardHeading", "text", false],
        ["boardLabel", "text", false],
        ["boardUrl", "text", false],
        ["recordingHeading", "text", false],
        ["githubOwner", "text", false],
        ["signature", "text", false],
      ]
    );
    for (const field of report.fields) {
      assert.deepEqual(Object.keys(field), ["name", "type", "required", "meaning", "value"]);
      assert.ok(field.meaning.endsWith("."), field.name);
    }
    const value = (name) => report.fields.find((field) => field.name === name).value;
    assert.deepEqual([value("teamName"), value("logo"), value("logoWidth"), value("signature")], ["Example Team", "/uploads/brand/logo.png", 80, ""]);
    assert.deepEqual(snapshot(site), before);
  });

  it("reads a field the file does not have as null, and says it is not set", () => {
    const site = makeSite();
    edit(site, (settings) => delete settings.boardLabel);
    const report = listed(site);
    assert.equal(report.fields.find((field) => field.name === "boardLabel").value, null);
    assert.ok(report.lines.some((line) => line.startsWith("boardLabel (text): ") && line.endsWith(" Now: not set.")));
  });

  it("prints the same lines without --json", () => {
    const site = makeSite();
    const result = run(site, ["settings"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.lines, listed(site).lines);
    assert.equal(result.lines.length, SETTINGS_FIELDS.length + 1);
    assert.ok(result.lines.includes(listSettings(site).lines[1]));
    assert.match(result.lines[1], /^teamName \(text, required\): .* Now: "Example Team"\.$/);
    assert.match(result.lines[2], /^logo \(image path\): /);
  });

  it("refuses a folder that is not a site", () => {
    const result = run(scratch(), ["settings", "--json"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not a sprint review site/);
  });
});

describe("settings --set", () => {
  it("merges the fields into the file, keeps the others, and does not write the format", async () => {
    const site = makeSite();
    const before = readSite(site, FILE);
    const report = await set(site, { teamName: "New Team", logoWidth: 120, boardLabel: "New board" });
    assert.deepEqual(report.set, { teamName: "New Team", logoWidth: 120, boardLabel: "New board" });
    assert.deepEqual(report.removed, []);
    assert.deepEqual(report.lines, ['Set teamName to "New Team".', "Set logoWidth to 120.", 'Set boardLabel to "New board".']);
    assert.deepEqual(Object.keys(report), ["dry", "file", "set", "removed", "lines"]);
    assert.equal(report.file, FILE);
    const after = { ...before, teamName: "New Team", logoWidth: 120, boardLabel: "New board" };
    assert.deepEqual(readSite(site, FILE), after);
    assert.deepEqual(Object.keys(readSite(site, FILE)), Object.keys(before));
    assert.equal(rawSettings(site), `${JSON.stringify(after, null, 2)}\n`);
  });

  it("adds a field the file did not have after the ones it did", async () => {
    const site = makeSite();
    edit(site, (settings) => delete settings.boardLabel);
    await set(site, { boardLabel: "Back again" });
    assert.equal(Object.keys(readSite(site, FILE)).at(-1), "boardLabel");
  });

  it("refuses a field it does not know, names the fields it knows, and writes nothing", async () => {
    const site = makeSite();
    const before = snapshot(site);
    await assert.rejects(set(site, { teamName: "Other", banner: "red" }), (error) => {
      assert.match(error.message, /^"banner" is not a Settings field\. The fields are: teamName \(text\), logo \(image path\), logoWidth \(number\), accentColour \(text\), bandColour \(text\), boardHeading \(text\)/);
      return true;
    });
    assert.deepEqual(snapshot(site), before);
  });

  it("refuses a value of the wrong type, names the fields it knows, and writes nothing", async () => {
    const site = makeSite();
    const before = snapshot(site);
    for (const patch of [{ logoWidth: "wide" }, { teamName: 5 }, { logo: ["a"] }, { signature: { a: 1 } }, { logoWidth: true }]) {
      await assert.rejects(set(site, { boardLabel: "Fine", ...patch }), new RegExp(`"${Object.keys(patch)[0]}" takes (text|a number|an image path), not .*The fields are: teamName \\(text\\)`), JSON.stringify(patch));
    }
    assert.deepEqual(snapshot(site), before);
  });

  it("removes a field that is set to null, and says so when it was not set", async () => {
    const site = makeSite();
    edit(site, (settings) => delete settings.boardLabel);
    const report = await set(site, { signature: null, boardLabel: null });
    assert.deepEqual(report.removed, ["signature"]);
    assert.deepEqual(report.set, {});
    assert.deepEqual(report.lines, ["Removed signature.", "boardLabel is not set, so there is nothing to remove."]);
    assert.equal("signature" in readSite(site, FILE), false);
    assert.equal(readSite(site, FILE).teamName, "Example Team");
  });

  it("will not remove the required team name", async () => {
    const site = makeSite();
    const before = snapshot(site);
    await assert.rejects(set(site, { teamName: null }), /"teamName" is required, so it cannot be removed\./);
    assert.deepEqual(snapshot(site), before);
  });

  it("will not blank the required team name", async () => {
    const site = makeSite();
    const before = snapshot(site);
    for (const teamName of ["", "  ", "\n\t"]) {
      await assert.rejects(set(site, { teamName }), /"teamName" is required, so it cannot be blank\./, JSON.stringify(teamName));
    }
    await assert.rejects(set(site, { teamName: "  ", signature: "Cheers" }), /"teamName" is required, so it cannot be blank\./);
    assert.deepEqual(snapshot(site), before);
  });

  it("still lets an optional text field be blank", async () => {
    const site = makeSite();
    const report = await set(site, { boardLabel: "" });
    assert.deepEqual(report.set, { boardLabel: "" });
    assert.equal(readSite(site, FILE).boardLabel, "");
  });

  it("says what it would do on a dry run and writes nothing", async () => {
    const site = makeSite();
    const before = snapshot(site);
    const report = await set(site, { teamName: "Later", signature: null, githubOwner: null }, { dry: true });
    assert.equal(report.dry, true);
    assert.deepEqual(report.lines, ["Dry run: nothing is written.", 'Would set teamName to "Later".', "Would remove signature.", "Would remove githubOwner."]);
    assert.deepEqual(report.set, { teamName: "Later" });
    assert.deepEqual(report.removed, ["signature", "githubOwner"]);
    assert.deepEqual(snapshot(site), before);
  });

  it("still checks the patch on a dry run", async () => {
    const site = makeSite();
    await assert.rejects(set(site, { logoWidth: "wide" }, { dry: true }), /takes a number/);
  });

  it("sets nothing from a patch with only the format", async () => {
    const site = makeSite();
    const before = snapshot(site);
    const report = await set(site, {});
    assert.deepEqual(report.lines, ["The patch holds no fields, so nothing is set."]);
    assert.deepEqual(snapshot(site), before);
  });

  it("refuses a folder that is not a site, before it reads the patch", async () => {
    await assert.rejects(setSettings(scratch(), { set: patchOf({}) }), /is not a sprint review site/);
  });

  it("refuses a Settings file that is not valid JSON", async () => {
    const site = makeSite();
    writeFileSync(join(site, FILE), "{ not json");
    await assert.rejects(set(site, { teamName: "X" }), /content\/settings\/settings\.json is not valid JSON/);
  });
});

describe("the Settings patch's format", () => {
  const patch = (data) => setSettings(makeSite(), { set: jsonFile(data) });

  it("is required", async () => {
    await assert.rejects(patch({ teamName: "X" }), /input\.json has no "format" field\. Add "format": 1\./);
  });

  it("is refused when it is newer than the writer reads, and the message names it", async () => {
    await assert.rejects(patch({ format: 2, teamName: "X" }), /input\.json is input format 2, and this writer reads format 1\. Merge a reviewed starter commit into the site/);
  });

  it("must be a whole number of 1 or more", async () => {
    for (const format of ["1", 1.5, 0, null]) {
      await assert.rejects(patch({ format, teamName: "X" }), /which is not a whole number of 1 or more/, JSON.stringify(format));
    }
  });

  it("is checked before any field, and nothing is written", async () => {
    const site = makeSite();
    const before = snapshot(site);
    await assert.rejects(setSettings(site, { set: jsonFile({ format: 2, colour: "red" }) }), /input format 2/);
    assert.deepEqual(snapshot(site), before);
  });

  it("goes with a patch that is one JSON object that parses", async () => {
    const site = makeSite();
    const notJson = join(scratch(), "bad.json");
    writeFileSync(notJson, "{ nope");
    await assert.rejects(setSettings(site, { set: notJson }), /bad\.json is not valid JSON/);
    await assert.rejects(setSettings(site, { set: jsonFile([1]) }), /input\.json must hold one JSON object\./);
    await assert.rejects(setSettings(site, { set: join(scratch(), "missing.json") }), /The Settings patch .*missing\.json not found\./);
  });
});

describe("settings --set on the command line", () => {
  it("reads the patch from a file and prints what it set", () => {
    const site = makeSite();
    const result = run(site, ["settings", "--set", patchOf({ teamName: "From File" })]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.lines, ['Set teamName to "From File".']);
    assert.equal(readSite(site, FILE).teamName, "From File");
  });

  it("reads the patch from standard input when the value is -", () => {
    const site = makeSite();
    const result = run(site, ["settings", "--set", "-"], { stdin: JSON.stringify({ format: 1, teamName: "Piped", signature: null }) });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.lines, ['Set teamName to "Piped".', "Removed signature."]);
    assert.equal(readSite(site, FILE).teamName, "Piped");
    assert.equal("signature" in readSite(site, FILE), false);
  });

  it("prints the data and the lines with --json, and writes nothing on --dry-run", () => {
    const site = makeSite();
    const before = snapshot(site);
    const result = run(site, ["settings", "--set", "-", "--dry-run", "--json"], { stdin: JSON.stringify({ format: 1, logoWidth: 100 }) });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(report, { dry: true, file: FILE, set: { logoWidth: 100 }, removed: [], lines: ["Dry run: nothing is written.", "Would set logoWidth to 100."] });
    assert.deepEqual(snapshot(site), before);
  });

  it("fails with ERROR on stderr and writes nothing for an unknown field", () => {
    const site = makeSite();
    const before = snapshot(site);
    const result = run(site, ["settings", "--set", "-"], { stdin: JSON.stringify({ format: 1, colour: "red" }) });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^ERROR: "colour" is not a Settings field\. The fields are: teamName \(text\)/);
    assert.deepEqual(snapshot(site), before);
  });

  it("names standard input when what it holds is not usable", () => {
    const site = makeSite();
    const bad = run(site, ["settings", "--set", "-"], { stdin: "{ nope" });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /^ERROR: Standard input is not valid JSON/);
    const none = run(site, ["settings", "--set", "-"], { stdin: JSON.stringify({ teamName: "X" }) });
    assert.match(none.stderr, /^ERROR: Standard input has no "format" field\. Add "format": 1\./);
    const newer = run(site, ["settings", "--set", "-"], { stdin: JSON.stringify({ format: 2 }) });
    assert.match(newer.stderr, /^ERROR: Standard input is input format 2, and this writer reads format 1\./);
  });

  it("needs a value for --set", () => {
    const result = run(makeSite(), ["settings", "--set"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--set needs a value\./);
  });
});

describe("the field list and the Tina schema", () => {
  const TINA_TYPES = { string: "text", number: "number", image: "image" };

  it("agrees with the Settings collection in tina/tina-lock.json on each field's name, type and required flag", () => {
    const fromSchema = tinaCollection("settings").fields.map((field) => ({ name: field.name, type: TINA_TYPES[field.type] ?? field.type, required: field.required === true }));
    assert.deepEqual(
      SETTINGS_FIELDS.map(({ name, type, required }) => ({ name, type, required })),
      fromSchema,
      "The Settings collection in tina/tina-lock.json and SETTINGS_FIELDS in scripts/write-sprint/settings.mjs disagree. After a change to tina/collections/settings.ts, run npm run dev to update the lock, then update the list and docs/write-sprint.md to match."
    );
  });

  it("gives every field a meaning", () => {
    for (const field of SETTINGS_FIELDS) assert.ok(field.meaning.trim().length > 0, field.name);
  });

  it("lists the values this repo's own Settings hold, and every key they hold is a known field", () => {
    const stored = JSON.parse(readFileSync(join(repoRoot, FILE), "utf8"));
    const report = listSettings(repoRoot);
    assert.deepEqual(Object.fromEntries(report.fields.filter((field) => field.value !== null).map((field) => [field.name, field.value])), stored);
  });
});
