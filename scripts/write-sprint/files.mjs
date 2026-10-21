// Where a site keeps its Sprint files.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fail, readJson } from "./common.mjs";

export function requireSite(root) {
  if (!existsSync(join(root, "content/settings/settings.json"))) {
    fail(`${root} is not a sprint review site (no content/settings/settings.json). Run this from the site root.`);
  }
}

// A Sprint file's path from the site root, as the reports list it.
export const docFile = (kind, number) => `content/sprint-${kind}/sprint-${number}.json`;

export const docPaths = (root, number) => ({
  review: join(root, docFile("review", number)),
  forecast: join(root, docFile("forecast", number)),
});

export const sprintNumbers = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .map((name) => /^sprint-(\d+)\.json$/.exec(name)?.[1])
        .filter(Boolean)
        .map(Number)
        .sort((a, b) => a - b)
    : [];

// The newest earlier file, so a Sprint nobody prepared does not reset the layout and meeting details.
export function latestBefore(dir, number) {
  const found = sprintNumbers(dir).filter((n) => n < number).at(-1);
  return found == null ? null : { number: found, doc: readJson(join(dir, `sprint-${found}.json`)) };
}
