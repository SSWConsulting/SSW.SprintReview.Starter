// Tests of the /uploads lookup behind app/team-uploads: refused segments, the fallback to the starter's pictures and a symlink that leaves the folder.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { readUpload, uploadHeaders, uploadRoots, within } from "./team-uploads.mjs";

const base = mkdtempSync(join(tmpdir(), "team-uploads-"));
after(() => rmSync(base, { recursive: true, force: true }));

const team = join(base, "team");
const starter = join(base, "starter");
const outside = join(base, "outside");
for (const dir of [join(team, "public/uploads/sprint-1"), join(starter, "public/uploads/sprint-1"), outside]) mkdirSync(dir, { recursive: true });
writeFileSync(join(team, "public/uploads/sprint-1/chart.svg"), "<svg>team</svg>");
writeFileSync(join(starter, "public/uploads/sprint-1/chart.svg"), "<svg>starter</svg>");
writeFileSync(join(starter, "public/uploads/sprint-1/only-starter.png"), "png");
writeFileSync(join(starter, "public/uploads/sprint-1/blob.xyz"), "x");
writeFileSync(join(outside, "secret.txt"), "secret");
symlinkSync(join(outside, "secret.txt"), join(team, "public/uploads/link.txt"));
symlinkSync(outside, join(team, "public/uploads/linked-dir"));

const roots = uploadRoots(team, starter);
const text = async (segments) => {
  const upload = await readUpload(roots, segments);
  return upload && upload.body.toString();
};

describe("uploadRoots", () => {
  it("lists the team's uploads before the starter's", () => {
    assert.deepEqual(roots, [join(team, "public/uploads"), join(starter, "public/uploads")]);
  });

  it("lists only the starter's when there is no team folder", () => {
    assert.deepEqual(uploadRoots(undefined, starter), [join(starter, "public/uploads")]);
  });
});

describe("within", () => {
  it("joins plain segments under the root", () => {
    assert.equal(within("/r", ["a", "b.png"]), join("/r", "a", "b.png"));
  });

  for (const [name, segments] of [
    ["an empty list", []],
    ["an empty segment", ["a", "", "b.png"]],
    ["a dot segment", ["a", ".", "b.png"]],
    ["a dot-dot segment", ["..", "etc", "passwd"]],
    ["a forward slash", ["a/../../b.png"]],
    ["a backslash", ["a\\b.png"]],
    ["a NUL byte", ["a\0.png"]],
  ]) {
    it(`refuses ${name}`, () => assert.equal(within("/r", segments), null));
  }
});

describe("readUpload", () => {
  it("serves the team's file over the starter's file of the same path", async () => {
    assert.equal(await text(["sprint-1", "chart.svg"]), "<svg>team</svg>");
    assert.equal((await readUpload(roots, ["sprint-1", "chart.svg"])).type, "image/svg+xml");
  });

  it("falls back to the starter's own uploads", async () => {
    const upload = await readUpload(roots, ["sprint-1", "only-starter.png"]);
    assert.equal(upload.body.toString(), "png");
    assert.equal(upload.type, "image/png");
  });

  it("gives an unknown extension a binary type", async () => {
    assert.equal((await readUpload(roots, ["sprint-1", "blob.xyz"])).type, "application/octet-stream");
  });

  it("returns null for a file in neither root and for a folder", async () => {
    assert.equal(await readUpload(roots, ["sprint-1", "missing.png"]), null);
    assert.equal(await readUpload(roots, ["sprint-1"]), null);
  });

  it("returns null for a traversal that would reach a real file", async () => {
    assert.equal(await readUpload(roots, ["..", "..", "..", "outside", "secret.txt"]), null);
    assert.equal(await readUpload(roots, ["..%2F..%2Foutside", "secret.txt"]), null);
  });

  it("refuses a symlink to a file outside the team's uploads", async () => {
    assert.equal(await readUpload(roots, ["link.txt"]), null);
  });

  it("refuses a file under a symlinked folder outside the team's uploads", async () => {
    assert.equal(await readUpload(roots, ["linked-dir", "secret.txt"]), null);
  });

  it("serves a symlink that stays inside the root", async () => {
    symlinkSync(join(team, "public/uploads/sprint-1/chart.svg"), join(team, "public/uploads/alias.svg"));
    assert.equal(await text(["alias.svg"]), "<svg>team</svg>");
  });
});

describe("uploadHeaders", () => {
  it("stops an SVG from running script when it is opened on its own", () => {
    assert.match(uploadHeaders("image/svg+xml")["content-security-policy"], /default-src 'none'.*sandbox/);
  });

  it("leaves other types to the browser, so a PDF still opens in its viewer", () => {
    assert.deepEqual(uploadHeaders("application/pdf"), { "content-type": "application/pdf", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  });
});
