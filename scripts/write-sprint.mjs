#!/usr/bin/env node
// Writes a Sprint's review and the next Sprint's forecast into this site, from a cache of the board and an extras
// file of judgement. Needs Node 22 and runs from the site root. `npm run write-sprint -- help` lists the commands,
// and docs/write-sprint.md is the contract for the two input files.

import { resolve } from "node:path";
import { INPUT_FORMATS } from "./write-sprint/input.mjs";
import { COMMANDS, FLAGS } from "./write-sprint/commands.mjs";
import { listCall, writeCall } from "./write-sprint/call.mjs";
import { WriterError, fail, wholeNumberFrom } from "./write-sprint/common.mjs";
import { inspectSite } from "./write-sprint/inspect.mjs";
import { setLogo } from "./write-sprint/logo.mjs";
import { STATUSES } from "./write-sprint/rows.mjs";
import { listSettings, setSettings } from "./write-sprint/settings.mjs";
import { listStatuses } from "./write-sprint/statuses.mjs";
import { writeSprint } from "./write-sprint/write.mjs";

const HELP = `write-sprint.mjs: writes a Sprint's pages into this sprint review site. Run it from the site root.

  write-sprint.mjs --cache <.sprint-data-cache.json> [--extras <file>] [--sprint <n>] [--dry-run]
      Write review <n> and forecast <n+1>, carrying the previous documents forward. An existing
      review is refreshed from the board until it holds meeting notes; an existing forecast takes
      the board's plan once the board has Sprint <n+1> items. Never overwrites anything people typed.
      First runs the starter's migrations over content/. Both files carry "format": ${Math.max(...INPUT_FORMATS)}.
  write-sprint.mjs inspect [--json]
      Report the Sprints on disk, which of the starter's sample files are still in place, the saved files in
      an older shape, and whether the newest review's meeting looks done.

  write-sprint.mjs settings [--set <file or ->] [--dry-run] [--json]
      List every Settings field: its type, whether it is required, what it holds and its value now. With --set,
      merge a JSON object into content/settings/settings.json ("format": ${Math.max(...INPUT_FORMATS)} and the fields to set; - reads
      standard input). A field the writer does not know, or a value of the wrong type, stops it with nothing
      written. null removes a field.
  write-sprint.mjs logo --file <path or URL> [--width <px>] [--json]
      Copy a logo file, or download it from a web address, into public/uploads/brand, and set logo and logoWidth
      in Settings. An SVG with no pixel width and height gets them from its viewBox, and one with neither is
      refused. So is a file that is not a PNG, JPEG, GIF, WebP or SVG image, and an SVG holding script. The width
      defaults to the current logoWidth, else 80.
  write-sprint.mjs statuses [--board <file or ->] [--json]
      List the site's nine statuses in order, each with its label and what the writer does with it. With --board,
      read a JSON object ("format": ${Math.max(...INPUT_FORMATS)}, "board": the board's status names, and an optional "statusMap" of board
      status to site status) and report which site status each board status gets, and whether the statusMap or
      the writer's own words place it. A board status with none needs an answer in extras.statusMap.
  write-sprint.mjs call --sprint <n> [--json]
      List what review <n> and forecast <n+1> hold that a call can write to: the attendees, the goals by number, the
      backlog rows, the sections a FROM CALL note can go under, the Call notes blocks, the retro and the snapshot cards.
      Writes nothing.
  write-sprint.mjs call [--sprint <n>] --file <call file or -> [--dry-run] [--json]
      After a Review, Retro or Planning call, write what it decided into review <n> and forecast <n+1> ("format": ${Math.max(...INPUT_FORMATS)}
      and the review and forecast parts to write; - reads standard input). <n> defaults to the file's "sprint". It adds
      attendees, goals, FROM CALL notes, Call notes blocks and retro entries, sets goal outcomes, and replaces backlog row
      statuses and snapshot cards. A row it sets to done or wontDo loses its moved-to Sprint. Words name a goal only when
      one goal holds them all, and a target that two goals, sections or blocks answer to is skipped with a NOTE. A
      forecast part that names a goal also removes each other goal still set to Suggested with no FROM CALL note, even one
      a person set at /admin, unless it skipped one of its goals. The review's Delivered follows the done points unless
      someone typed it. Anything else people typed stays. A second run with the same file changes nothing. A document the
      file names must already be on the site, and nothing is written until both are checked.

docs/write-sprint.md lists every field the cache, the extras file, the Settings patch, the board file and the call file carry.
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
  return value === undefined ? undefined : wholeNumberFrom(value, `--${key}`);
}

async function main() {
  const { command, opts } = parseArgs(process.argv.slice(2));
  if (!COMMANDS.includes(command)) {
    console.log(HELP);
    if (["help", "--help", "-h"].includes(command)) return;
    fail(`Unknown command "${command}". The commands are ${COMMANDS.join(", ")}.`);
  }
  const root = process.cwd();
  // The commands that report print their lines, or with --json the same data and the lines.
  const print = (result) => {
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else result.lines.forEach((line) => console.log(line));
  };
  if (command === "inspect") return print(await inspectSite(root));
  if (command === "settings") {
    const set = text(opts, "set");
    return print(set === undefined ? listSettings(root) : await setSettings(root, { set: set === "-" ? set : resolve(set), dry: Boolean(opts["dry-run"]) }));
  }
  if (command === "logo") return print(await setLogo(root, { file: text(opts, "file") ?? fail("--file is required."), width: wholeNumber(opts, "width") }));
  if (command === "statuses") {
    const board = text(opts, "board");
    return print(await listStatuses(root, { board: board === undefined || board === "-" ? board : resolve(board) }));
  }
  if (command === "call") {
    const file = text(opts, "file");
    const sprint = wholeNumber(opts, "sprint");
    if (file === undefined) {
      if (opts["dry-run"]) fail("--dry-run needs --file, because listing what a call can write to writes nothing.");
      return print(await listCall(root, { sprint }));
    }
    return print(await writeCall(root, { sprint, file: file === "-" ? file : resolve(file), dry: Boolean(opts["dry-run"]) }));
  }
  const cache = text(opts, "cache") ?? fail("--cache is required.");
  const extras = text(opts, "extras");
  const report = await writeSprint({ root, cache: resolve(cache), extras: extras && resolve(extras), sprint: wholeNumber(opts, "sprint"), dry: Boolean(opts["dry-run"]) });
  report.lines.forEach((line) => console.log(line));
}

try {
  await main();
} catch (error) {
  for (const line of error?.lines ?? []) console.log(line);
  console.error(`ERROR: ${error instanceof WriterError ? error.message : error.stack ?? error.message}`);
  process.exitCode = 1;
}
