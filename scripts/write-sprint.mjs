#!/usr/bin/env node
// Writes a Sprint's review and the next Sprint's forecast into this site, from a cache of the board and an extras
// file of judgement. Needs Node 22 and runs from the site root. `npm run write-sprint -- help` lists the commands,
// and docs/write-sprint.md is the contract for the two input files.

import { resolve } from "node:path";
import { INPUT_FORMATS } from "./write-sprint/input.mjs";
import { WriterError, fail, takeNotes } from "./write-sprint/common.mjs";
import { inspectLines, inspectSite } from "./write-sprint/inspect.mjs";
import { STATUSES } from "./write-sprint/rows.mjs";
import { writeSprint } from "./write-sprint/write.mjs";

const FLAGS = {
  write: ["cache", "extras", "sprint", "dry-run"],
  inspect: ["json"],
};

const HELP = `write-sprint.mjs: writes a Sprint's pages into this sprint review site. Run it from the site root.

  write-sprint.mjs --cache <.sprint-data-cache.json> [--extras <file>] [--sprint <n>] [--dry-run]
      Write review <n> and forecast <n+1>, carrying the previous documents forward. An existing
      review is refreshed from the board until it holds meeting notes; an existing forecast takes
      the board's plan once the board has Sprint <n+1> items. Never overwrites anything people typed.
      First runs the starter's migrations over content/. Both files carry "format": ${Math.max(...INPUT_FORMATS)}.
  write-sprint.mjs inspect [--json]
      Report the Sprints on disk, whether the starter's samples are still in place, the saved files in an
      older shape, and whether the newest review's meeting looks done.

docs/write-sprint.md lists every field the cache and the extras file carry.
Site statuses: ${STATUSES.join(", ")}.`;

function parseArgs(argv) {
  const [first = "help", ...others] = argv;
  const implicit = first.startsWith("--") && first !== "--help";
  const command = implicit ? "write" : first;
  const rest = implicit ? argv : others;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith("--")) fail(`Unexpected argument "${arg}". Flags start with --.`);
    let key = arg.slice(2);
    let value;
    const equals = key.indexOf("=");
    if (equals !== -1) {
      value = key.slice(equals + 1);
      key = key.slice(0, equals);
    } else {
      const next = rest[i + 1];
      value = next === undefined || next.startsWith("--") ? true : (i++, next);
    }
    opts[key] = value;
  }
  const allowed = FLAGS[command];
  if (allowed) {
    const unknown = Object.keys(opts).filter((key) => !allowed.includes(key));
    if (unknown.length) fail(`${command} does not take ${unknown.map((k) => `--${k}`).join(", ")}. It takes: ${allowed.map((k) => `--${k}`).join(", ")}.`);
  }
  return { command, opts };
}

function text(opts, key) {
  const value = opts[key];
  if (value === undefined) return undefined;
  if (value === true) fail(`--${key} needs a value.`);
  return String(value);
}

function wholeNumber(opts, key) {
  const value = text(opts, key);
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) fail(`--${key} must be a whole number of 1 or more, not "${value}".`);
  return number;
}

async function main() {
  const { command, opts } = parseArgs(process.argv.slice(2));
  if (!["write", "inspect"].includes(command)) {
    console.log(HELP);
    if (!["help", "--help", "-h"].includes(command)) process.exitCode = 1;
    return;
  }
  const root = process.cwd();
  if (command === "inspect") {
    const result = await inspectSite(root);
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else inspectLines(result).forEach((line) => console.log(line));
    return;
  }
  const cache = text(opts, "cache") ?? fail("--cache is required.");
  const extras = text(opts, "extras");
  await writeSprint({ root, cache: resolve(cache), extras: extras && resolve(extras), sprint: wholeNumber(opts, "sprint"), dry: Boolean(opts["dry-run"]) });
  for (const message of takeNotes()) console.log(`NOTE: ${message}`);
}

try {
  await main();
} catch (error) {
  console.error(`ERROR: ${error instanceof WriterError ? error.message : error.stack ?? error.message}`);
  process.exitCode = 1;
}
