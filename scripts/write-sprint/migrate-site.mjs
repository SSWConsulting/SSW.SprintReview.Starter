// Brings the site's saved files to the schema this writer ships with, before any Sprint file is read.

import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrokenFilesError, loadMigrations, runMigrations } from "../migrate.mjs";
import { fail, note } from "./common.mjs";

export const leftLines = (report) => report.files.flatMap((file) => file.left.map((line) => `${file.path}: ${line.message}`));

// What a run prints about the files it migrated, from the migration report.
export function migrationLines(report, dry) {
  if (!report.changed.length) return [];
  const count = report.changed.length;
  return [
    `${dry ? "Would bring" : "Brought"} ${count} saved file${count === 1 ? "" : "s"} up to the site's schema with scripts/migrate.mjs:`,
    ...report.files.filter((file) => file.changes.length).flatMap((file) => [`  ${file.path}`, ...file.changes.map((line) => `    ${line.message} (${line.migration})`)]),
  ];
}

async function run(root, options) {
  try {
    return await runMigrations(root, options);
  } catch (error) {
    if (!(error instanceof BrokenFilesError)) throw error;
    fail(`${error.lines.join("\n")}\nNothing was changed. Fix the file, then run this again.`);
  }
}

// Runs the starter's migrations over the site and returns the folder to read the Sprint files from, with a cleanup,
// the migration report and the lines to print for it. A dry run migrates a throwaway copy, so its preview matches a
// real run. A migration that would still change something on another run has not settled, which stops the write.
export async function migrateSite(root, dry, migrations = null) {
  migrations ??= await loadMigrations();
  const preview = await run(root, { dryRun: true, migrations });
  if (!preview.changed.length) {
    for (const line of leftLines(preview)) note(`The site's migrations left ${line}`);
    return { site: root, cleanup() {}, report: preview, lines: [] };
  }
  const scratch = dry ? mkdtempSync(join(tmpdir(), "write-sprint-")) : null;
  const cleanup = () => scratch && rmSync(scratch, { recursive: true, force: true });
  try {
    if (scratch) cpSync(join(root, "content"), join(scratch, "content"), { recursive: true });
    const site = scratch ?? root;
    // The run was on a copy when dry, but the report is about the site.
    const report = { ...(await run(site, { migrations })), dryRun: dry };
    for (const line of leftLines(report)) note(`The site's migrations left ${line}`);
    const settled = await run(site, { dryRun: true, migrations });
    if (settled.changed.length) {
      fail(`scripts/migrate.mjs ran, but ${settled.changed.join(", ")} would still change on another run. Check what it changed:\n${migrationLines(report, dry).join("\n")}`);
    }
    if (!dry) note(`Brought ${report.changed.join(", ")} up to the site's schema. The Sprint commit holds that change.`);
    return { site, cleanup, report, lines: migrationLines(report, dry) };
  } catch (error) {
    cleanup();
    throw error;
  }
}
