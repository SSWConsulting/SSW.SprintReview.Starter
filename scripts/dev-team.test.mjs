// Tests of the dev:team launcher's pure parts: its options, the folder check, the paths it hands Tina and the stale-state recovery.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { LOCK_BACKUP, STATE_FILE, UsageError, claimCheckout, devCommand, graphqlPort, parseArgs, teamEnv, validateContentFolder } from "./dev-team.mjs";
import { contentFolder } from "./migrate.mjs";

const base = mkdtempSync(join(tmpdir(), "dev-team-"));
after(() => rmSync(base, { recursive: true, force: true }));

const makeFolder = (name, withSettings = true) => {
  const folder = join(base, name);
  mkdirSync(join(folder, "content/settings"), { recursive: true });
  if (withSettings) writeFileSync(join(folder, "content/settings/settings.json"), "{}");
  return folder;
};

describe("parseArgs", () => {
  it("defaults to the ports npm run dev uses", () => {
    assert.deepEqual(parseArgs(["--content", "/t"]), { content: "/t", port: 3000, tinaPort: 4001, datalayerPort: 9000 });
  });

  it("reads every option, with a space or an equals sign", () => {
    const options = parseArgs(["--content=/t", "--port", "3641", "--tina-port=4641", "--datalayer-port", "9641"]);
    assert.deepEqual(options, { content: "/t", port: 3641, tinaPort: 4641, datalayerPort: 9641 });
  });

  it("resolves a relative folder from the working folder", () => {
    assert.equal(parseArgs(["--content", "../team"], "/work/starter").content, "/work/team");
  });

  for (const [name, argv] of [
    ["a missing --content", ["--port", "3000"]],
    ["a flag with no value", ["--content"]],
    ["a flag followed by another flag", ["--content", "--port", "3000"]],
    ["an unknown option", ["--content", "/t", "--colour"]],
    ["a port that is not a number", ["--content", "/t", "--port", "abc"]],
    ["a port out of range", ["--content", "/t", "--port", "70000"]],
    ["two options sharing a port", ["--content", "/t", "--port", "4001"]],
  ]) {
    it(`refuses ${name}`, () => assert.throws(() => parseArgs(argv), UsageError));
  }
});

describe("validateContentFolder", () => {
  it("accepts a folder holding content/settings/settings.json", () => {
    assert.equal(validateContentFolder(makeFolder("good")), null);
  });

  it("names a folder that does not exist", () => {
    assert.match(validateContentFolder(join(base, "nope")), /does not exist/);
  });

  it("refuses a folder without settings.json", () => {
    assert.match(validateContentFolder(makeFolder("bare", false)), /content\/settings\/settings\.json is missing/);
  });
});

describe("teamEnv", () => {
  it("gives Tina a path relative to tina/ and a public folder relative to the starter root", () => {
    assert.deepEqual(teamEnv("/work/starter", "/work/teams/a"), {
      SPRINT_CONTENT_DIR: "/work/teams/a",
      SPRINT_CONTENT_TINA_PATH: "../../teams/a",
      SPRINT_CONTENT_PUBLIC_PATH: "../teams/a/public",
    });
  });

  it("handles a folder inside the starter", () => {
    const env = teamEnv("/work/starter", "/work/starter/.claude/teams/a");
    assert.equal(env.SPRINT_CONTENT_TINA_PATH, "../.claude/teams/a");
    assert.equal(env.SPRINT_CONTENT_PUBLIC_PATH, ".claude/teams/a/public");
  });
});

describe("devCommand", () => {
  it("runs the local tinacms with the three ports", () => {
    const { command, args } = devCommand("/s", { port: 3641, tinaPort: 4641, datalayerPort: 9641 });
    assert.equal(command, "/s/node_modules/.bin/tinacms");
    assert.deepEqual(args, ["dev", "-p", "4641", "--datalayer-port", "9641", "-c", "next dev -p 3641"]);
  });
});

describe("graphqlPort", () => {
  it("reads the port from the generated client", () => {
    assert.equal(graphqlPort("export default createClient({ url: 'http://localhost:4641/graphql', queries })"), 4641);
  });

  it("returns null when there is no local address", () => {
    assert.equal(graphqlPort("url: 'https://content.tinajs.io/1.6/content/abc/github/main'"), null);
  });
});

describe("claimCheckout", () => {
  const site = (name) => {
    const root = join(base, name);
    mkdirSync(join(root, "tina"), { recursive: true });
    writeFileSync(join(root, "tina/tina-lock.json"), "rewritten");
    return root;
  };

  it("reports the folder a live launcher serves and touches nothing", () => {
    const root = site("live");
    writeFileSync(join(root, STATE_FILE), JSON.stringify({ pid: 1, contentDir: "/t/a" }));
    writeFileSync(join(root, LOCK_BACKUP), "original");
    assert.equal(claimCheckout(root, () => true), "/t/a");
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "rewritten");
    assert.ok(existsSync(join(root, STATE_FILE)));
  });

  it("clears the state of a dead launcher and puts its lock file back", () => {
    const root = site("dead");
    writeFileSync(join(root, STATE_FILE), JSON.stringify({ pid: 1, contentDir: "/t/a" }));
    writeFileSync(join(root, LOCK_BACKUP), "original");
    assert.equal(claimCheckout(root, () => false), null);
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "original");
    assert.equal(existsSync(join(root, STATE_FILE)), false);
    assert.equal(existsSync(join(root, LOCK_BACKUP)), false);
  });

  it("does nothing in a checkout with no state", () => {
    const root = site("clean");
    assert.equal(claimCheckout(root), null);
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "rewritten");
  });
});

describe("migrate --content", () => {
  it("is null without the flag", () => assert.equal(contentFolder(["--dry-run"]), null));

  it("resolves the folder in either form", () => {
    assert.equal(contentFolder(["--content", "/t/a", "--dry-run"]), "/t/a");
    assert.equal(contentFolder(["--dry-run", "--content=/t/b"]), "/t/b");
  });

  it("refuses a flag with no folder", () => {
    assert.throws(() => contentFolder(["--content"]), /needs a folder/);
    assert.throws(() => contentFolder(["--content", "--dry-run"]), /needs a folder/);
  });
});
