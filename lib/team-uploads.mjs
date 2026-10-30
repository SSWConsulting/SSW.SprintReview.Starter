// Finds the file behind /uploads/... when the site serves a team's content folder (SPRINT_CONTENT_DIR).
// A .mjs so `node --test` can import it; the route in app/team-uploads calls it.

import { readFile, realpath } from "node:fs/promises";
import path from "node:path";

export const CONTENT_TYPES = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

// Anyone who can push the team's content repo writes these files, so an SVG opened on its own must not run script on the
// localhost origin the Tina dev servers trust.
export function uploadHeaders(type) {
  const headers = { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" };
  if (type === CONTENT_TYPES[".svg"]) headers["content-security-policy"] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
  return headers;
}

// The team's uploads first, then the starter's own, so the sample pictures still show.
export function uploadRoots(contentDir, starterRoot) {
  return [contentDir && path.join(contentDir, "public/uploads"), path.join(starterRoot, "public/uploads")].filter(Boolean);
}

// The path of `segments` inside `root`, or null for an empty, `.` or `..` segment or one holding a slash, backslash or NUL.
export function within(root, segments) {
  if (!segments.length || segments.some((segment) => !segment || segment === "." || segment === ".." || /[\\/\0]/.test(segment))) return null;
  const file = path.resolve(root, ...segments);
  return file.startsWith(path.resolve(root) + path.sep) ? file : null;
}

// The bytes and content type of the first root that holds the file, or null for a 404. A refused segment or a symlink
// that leaves its root stops the search; a missing file moves on to the next root.
export async function readUpload(roots, segments) {
  for (const root of roots) {
    const file = within(root, segments);
    if (!file) return null;
    let real;
    try {
      real = await realpath(file);
    } catch {
      continue;
    }
    if (!real.startsWith((await realpath(root)) + path.sep)) return null;
    try {
      return { body: await readFile(real), type: CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream" };
    } catch {
      continue;
    }
  }
  return null;
}
