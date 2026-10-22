// Shared by the tests: a throwaway site, the CLI run against it, and a snapshot of its content.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMDX, serializeMDX } from "@tinacms/mdx";
import { writeSprint } from "./write.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const fixtures = join(here, "fixtures");
export const repoRoot = join(here, "..", "..");
const script = join(repoRoot, "scripts", "write-sprint.mjs");

// A collection of the Tina schema, from tina/tina-lock.json, which holds it as JSON and is committed with every schema change.
export const tinaCollection = (name) =>
  JSON.parse(readFileSync(join(repoRoot, "tina/tina-lock.json"), "utf8")).schema.collections.find((collection) => collection.name === name);
// The section templates a Sprint collection offers, a team's own ones included.
export const sectionTemplates = (collection) => tinaCollection(collection).fields.find((field) => field.name === "sections").templates;

const made = [];
export function cleanUp() {
  made.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true }));
}

export function scratch() {
  const path = mkdtempSync(join(tmpdir(), "write-sprint-test-"));
  made.push(path);
  return path;
}

// A site holding only Settings. `copy` maps a fixture path to where it goes under the site.
export function makeSite(copy = {}) {
  const site = scratch();
  cpSync(join(fixtures, "site", "content"), join(site, "content"), { recursive: true });
  for (const [from, to] of Object.entries(copy)) {
    mkdirSync(dirname(join(site, to)), { recursive: true });
    cpSync(join(fixtures, from), join(site, to));
  }
  return site;
}

export const previousSprints = {
  "previous/sprint-review/sprint-8.json": "content/sprint-review/sprint-8.json",
  "previous/sprint-forecast/sprint-8.json": "content/sprint-forecast/sprint-8.json",
};

export const oldShapeSprints = {
  "old-shape/sprint-review/sprint-8.json": "content/sprint-review/sprint-8.json",
  "old-shape/sprint-forecast/sprint-9.json": "content/sprint-forecast/sprint-9.json",
};

// The sample files as the starter's origin/main (1d41995) shipped them, before the details group.
export const mainSamples = {
  "main-samples/sprint-review/sprint-12.json": "content/sprint-review/sprint-12.json",
  "main-samples/sprint-forecast/sprint-13.json": "content/sprint-forecast/sprint-13.json",
};

export const input = (name) => join(fixtures, name);

// Writes a JSON file of its own and returns its path.
export function jsonFile(data, name = "input.json") {
  const path = join(scratch(), name);
  writeFileSync(path, JSON.stringify(data, null, 2));
  return path;
}

// Writes a changed copy of a fixture and returns its path.
export function variant(name, edit) {
  const data = JSON.parse(readFileSync(input(name), "utf8"));
  edit(data);
  const path = join(scratch(), name);
  writeFileSync(path, JSON.stringify(data, null, 2));
  return path;
}

export const defaultArgs = () => ["--cache", input("cache.json"), "--extras", input("extras.json")];

// The writer run in this process against `site`, with the fixture cache and extras unless others are given. Resolves
// to the report; a run that fails rejects.
export const write = (site, { cache = input("cache.json"), extras = input("extras.json"), ...options } = {}) =>
  writeSprint({ root: site, cache, extras, ...options });

// The command line run in a child process, for what only it does: parse flags, print, read standard input and set the exit code.
export function run(site, args, { stdin } = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: site, encoding: "utf8", input: stdin });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, lines: result.stdout.split("\n").filter(Boolean) };
}

export const readSite = (site, path) => JSON.parse(readFileSync(join(site, path), "utf8"));

// Every file under content/ with its bytes, so two runs can be compared exactly.
export function snapshot(site) {
  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else files[path.slice(site.length + 1)] = readFileSync(path, "utf8");
    }
  };
  walk(join(site, "content"));
  return files;
}

export const sectionOf = (doc, heading) => doc.sections.find((section) => section.heading === heading);

// A rich-text column as Tina writes it back to the JSON file when a person opens and saves it without a change.
const RICH_TEXT = { type: "rich-text", name: "body", parser: { type: "markdown" } };
export const resave = (markdown) => serializeMDX(parseMDX(markdown, RICH_TEXT, (url) => url), RICH_TEXT, (url) => url);
