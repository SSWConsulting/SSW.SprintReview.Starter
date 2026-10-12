#!/usr/bin/env node
// Brings every saved document up to the starter's current schema by running each migration in scripts/migrations,
// in name order. Run it after every `git merge starter/main`. A migration only changes what is still in an older
// shape, so running it again changes nothing.
//
//   npm run migrate                convert every file in place
//   npm run migrate -- --dry-run   only say what would change
//   npm run migrate -- --json      print the result as JSON, for scripts such as prepare-sprint-review

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const asJson = process.argv.includes("--json");

// NOTE: [13 Oct 2026] EK - prepare-sprint-review reads --json and checks the names for the newest migration its
// writer needs, so a published migration keeps its file name. See tina-site.mjs in SSWConsulting/SSW.AISkills.
const folder = join(root, "scripts/migrations");
const names = readdirSync(folder).filter((name) => /^\d{3}-[\w-]+\.mjs$/.test(name)).sort();
const migrations = await Promise.all(
  names.map(async (name) => ({ name: name.replace(/\.mjs$/, ""), ...(await import(pathToFileURL(join(folder, name)).href)) }))
);

const jsonFiles = (collection) => {
  try {
    return readdirSync(join(root, "content", collection)).filter((name) => name.endsWith(".json")).sort();
  } catch {
    return [];
  }
};

// Every file is read before any is written, so a broken one stops the run with nothing half done.
const documents = [];
const broken = [];
const collections = [...new Set(migrations.flatMap((migration) => migration.collections))];
for (const collection of collections) {
  for (const name of jsonFiles(collection)) {
    const path = `content/${collection}/${name}`;
    try {
      documents.push({ collection, path, document: JSON.parse(readFileSync(join(root, path), "utf8")) });
    } catch (error) {
      broken.push(`${path} is not valid JSON: ${error.message}`);
    }
  }
}
if (broken.length) {
  broken.forEach((line) => console.error(line));
  console.error("Nothing was changed. Fix the file, then run this again.");
  process.exit(1);
}

const files = documents.map(({ collection, path, document }) => {
  const changes = [];
  const left = [];
  for (const migration of migrations.filter((each) => each.collections.includes(collection))) {
    const result = migration.migrate(document);
    changes.push(...result.changes.map((message) => ({ migration: migration.name, message })));
    left.push(...result.left.map((message) => ({ migration: migration.name, message })));
  }
  if (changes.length && !dryRun) writeFileSync(join(root, path), `${JSON.stringify(document, null, 2)}\n`);
  return { path, changes, left };
});

const changed = files.filter((file) => file.changes.length);
const leftCount = files.reduce((sum, file) => sum + file.left.length, 0);

if (asJson) {
  console.log(JSON.stringify({ migrations: migrations.map((migration) => migration.name), dryRun, checked: files.length, changed: changed.map((file) => file.path), files: files.filter((file) => file.changes.length || file.left.length) }, null, 2));
} else {
  for (const file of files.filter((each) => each.changes.length || each.left.length)) {
    console.log(file.path);
    [...file.changes, ...file.left].forEach((line) => console.log(`  ${line.message}`));
  }
  const left = leftCount ? ` ${leftCount} section${leftCount === 1 ? "" : "s"} left as ${leftCount === 1 ? "it is" : "they are"}.` : "";
  console.log(
    changed.length
      ? `${dryRun ? "Would change" : "Changed"} ${changed.length} of ${files.length} files.${left}`
      : `Nothing to change in ${files.length} files.${left}`
  );
}
