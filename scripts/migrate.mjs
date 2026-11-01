#!/usr/bin/env node
// Brings every saved document up to the starter's current schema by running each migration in scripts/migrations,
// in name order. Run it after every starter merge. A migration only changes what is still in an older
// shape, so running it again changes nothing. `npm run write-sprint` runs it before every write.
//
//   npm run migrate                convert every file in place
//   npm run migrate -- --dry-run   only say what would change
//   npm run migrate -- --json      print the result as JSON, for scripts
//   npm run migrate -- --content <folder>   migrate a team's content folder instead of this site

import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// A file that is not valid JSON stops the run before anything is written.
export class BrokenFilesError extends Error {
  constructor(lines) {
    super(lines.join("\n"));
    this.lines = lines;
  }
}

// NOTE: [13 Oct 2026] EK - Older copies of prepare-sprint-review read `--json` and check the names for the newest migration
// they need, so a published migration keeps its file name. See tina-site.mjs in SSWConsulting/SSW.AISkills.
export async function loadMigrations(folder = join(here, "migrations")) {
  const names = readdirSync(folder).filter((name) => /^\d{3}-[\w-]+\.mjs$/.test(name)).sort();
  return Promise.all(names.map(async (name) => ({ name: name.replace(/\.mjs$/, ""), ...(await import(pathToFileURL(join(folder, name)).href)) })));
}

// A team's content repo can commit a symlink, so a file whose real path leaves the folder is skipped, never read or written.
const jsonFiles = (root, collection) => {
  const top = realpathSync(root) + sep;
  const inside = (name) => {
    try {
      return realpathSync(join(root, "content", collection, name)).startsWith(top);
    } catch {
      return false;
    }
  };
  try {
    return readdirSync(join(root, "content", collection)).filter((name) => name.endsWith(".json") && inside(name)).sort();
  } catch {
    return [];
  }
};

// Runs every migration over the site at `root` and returns the report that `--json` prints. Every file is read
// before any is written, so a broken one stops the run with nothing half done.
export async function runMigrations(root, { dryRun = false, migrations } = {}) {
  const loaded = migrations ?? (await loadMigrations());
  const documents = [];
  const broken = [];
  const collections = [...new Set(loaded.flatMap((migration) => migration.collections))];
  for (const collection of collections) {
    for (const name of jsonFiles(root, collection)) {
      const path = `content/${collection}/${name}`;
      try {
        documents.push({ collection, path, document: JSON.parse(readFileSync(join(root, path), "utf8")) });
      } catch (error) {
        broken.push(`${path} is not valid JSON: ${error.message}`);
      }
    }
  }
  if (broken.length) throw new BrokenFilesError(broken);

  const files = documents.map(({ collection, path, document }) => {
    const changes = [];
    const left = [];
    for (const migration of loaded.filter((each) => each.collections.includes(collection))) {
      const result = migration.migrate(document);
      changes.push(...result.changes.map((message) => ({ migration: migration.name, message })));
      left.push(...result.left.map((message) => ({ migration: migration.name, message })));
    }
    if (changes.length && !dryRun) writeFileSync(join(root, path), `${JSON.stringify(document, null, 2)}\n`);
    return { path, changes, left };
  });

  return {
    migrations: loaded.map((migration) => migration.name),
    dryRun,
    checked: files.length,
    changed: files.filter((file) => file.changes.length).map((file) => file.path),
    files: files.filter((file) => file.changes.length || file.left.length),
  };
}

export function reportLines(report) {
  const lines = [];
  for (const file of report.files) {
    lines.push(file.path);
    [...file.changes, ...file.left].forEach((line) => lines.push(`  ${line.message}`));
  }
  const leftCount = report.files.reduce((sum, file) => sum + file.left.length, 0);
  const left = leftCount ? ` ${leftCount} left as ${leftCount === 1 ? "it is" : "they are"}, listed above.` : "";
  const count = report.changed.length;
  lines.push(
    count
      ? `${report.dryRun ? "Would change" : "Changed"} ${count} of ${report.checked} files.${left}`
      : `Nothing to change in ${report.checked} files.${left}`
  );
  return lines;
}

// The folder `--content <folder>` names, resolved from the working folder (the starter root under `npm run`), or null when the flag is absent.
export function contentFolder(argv) {
  const index = argv.findIndex((arg) => arg === "--content" || arg.startsWith("--content="));
  if (index === -1) return null;
  const value = argv[index].startsWith("--content=") ? argv[index].slice("--content=".length) : argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error("--content needs a folder.");
  return resolve(value);
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  let root = join(here, "..");
  try {
    const team = contentFolder(process.argv.slice(2));
    if (team && !existsSync(join(team, "content"))) throw new Error(`${team} has no content/ folder.`);
    root = team ?? root;
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  let report;
  try {
    report = await runMigrations(root, { dryRun });
  } catch (error) {
    if (!(error instanceof BrokenFilesError)) throw error;
    error.lines.forEach((line) => console.error(line));
    console.error("Nothing was changed. Fix the file, then run this again.");
    process.exit(1);
  }
  if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
  else reportLines(report).forEach((line) => console.log(line));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
