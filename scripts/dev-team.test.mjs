// Tests of the dev:team launcher's parts that need no server: its options, the folder check, the paths it hands Tina, the stale-state recovery,
// the running check behind `status --json` and the install decision behind `prepare`.

import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path, { delimiter, join } from "node:path";
import { after, describe, it } from "node:test";
import { EXIT, LOCK_BACKUP, STATE_FILE, UsageError, claimCheckout, writeState, detectRunning, devCommand, devEnv, gitHeadLock, graphqlPort, installReason, launcherRunning, listenerFolders, listening, listenerRunsFrom, npmCommand, parseArgs, parsePrepareArgs, stopTree, teamEnv, validateContentFolder, windowsCommand } from "./dev-team.mjs";
import { contentFolder, runMigrations } from "./migrate.mjs";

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
    ["an empty --content=", ["--content="]],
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

  it("refuses a folder on another Windows drive, which Tina cannot reach by a relative path", () => {
    assert.match(validateContentFolder(makeFolder("drive"), "C:\\starter", { ...path.win32, relative: () => "D:\\team" }), /different drive/);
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

describe("devEnv", () => {
  it("puts node_modules/.bin first on PATH, so next is found without npm", () => {
    const env = devEnv("/s", "/t/a", { PATH: "/usr/bin", HOME: "/h" });
    assert.equal(env.PATH, `${join("/s", "node_modules", ".bin")}${delimiter}/usr/bin`);
    assert.equal(env.HOME, "/h");
    assert.equal(env.SPRINT_CONTENT_DIR, "/t/a");
  });

  it("extends the PATH variable under the name Windows gave it", () => {
    const env = devEnv("/s", "/t/a", { Path: "/windows" });
    assert.equal(env.Path, `${join("/s", "node_modules", ".bin")}${delimiter}/windows`);
    assert.equal("PATH" in env, false);
  });
});

describe("devCommand", () => {
  it("runs the local tinacms with the three ports", () => {
    const { command, args } = devCommand("/s", { port: 3641, tinaPort: 4641, datalayerPort: 9641 });
    assert.equal(command, "/s/node_modules/.bin/tinacms");
    assert.deepEqual(args, ["dev", "-p", "4641", "--datalayer-port", "9641", "-c", "next dev -p 3641"]);
  });

  it("starts a process group of its own outside Windows", () => {
    assert.deepEqual(devCommand("/s", { port: 3641, tinaPort: 4641, datalayerPort: 9641 }, "darwin").options, { shell: false, detached: true });
  });

  it("runs the .cmd shim through a shell on Windows, quoting the next command, in the same console", () => {
    const { command, args, options } = devCommand("/s", { port: 3641, tinaPort: 4641, datalayerPort: 9641 }, "win32");
    assert.equal(command, `"${join("/s", "node_modules", ".bin", "tinacms.cmd")}"`);
    assert.equal(args.at(-1), '"next dev -p 3641"');
    assert.deepEqual(options, { shell: true, detached: false });
  });
});

describe("stopTree", () => {
  it("stops the whole tree with taskkill on Windows", () => {
    const calls = [];
    stopTree(4242, "SIGINT", "win32", (...call) => calls.push(call));
    assert.deepEqual(calls, [["taskkill", ["/pid", "4242", "/T", "/F"], { stdio: "ignore" }]]);
  });

  it("ignores a group that is already gone elsewhere", () => {
    assert.doesNotThrow(() => stopTree(2 ** 22 + 12345, "SIGTERM", "darwin"));
  });
});

describe("windowsCommand", () => {
  it("cannot tell one node.exe from another", () => {
    assert.equal(windowsCommand('"node.exe","4242","Console","1","52,000 K"\r\n'), null);
  });

  it("is not a launcher when the pid now runs another program or none", () => {
    assert.equal(windowsCommand('"chrome.exe","4242","Console","1","52,000 K"'), "");
    assert.equal(windowsCommand("INFO: No tasks are running which match the specified criteria."), "");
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

describe("writeState", () => {
  it("lets only the first of two launchers claim the checkout", () => {
    const root = join(base, "state");
    mkdirSync(root, { recursive: true });
    assert.equal(writeState(root, { contentDir: "/t/a", pid: 1 }), true);
    assert.equal(writeState(root, { contentDir: "/t/b", pid: 2 }), false);
    assert.equal(JSON.parse(readFileSync(join(root, STATE_FILE), "utf8")).contentDir, "/t/a");
  });

  it("leaves only the state file behind, whether it claimed the checkout or not", () => {
    const root = join(base, "state-tidy");
    mkdirSync(root, { recursive: true });
    writeState(root, { pid: 1 });
    writeState(root, { pid: 2 });
    assert.deepEqual(readdirSync(root), [STATE_FILE]);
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
    assert.equal(claimCheckout(root, () => false, { headLock: () => Buffer.from("original") }), null);
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "original");
    assert.equal(existsSync(join(root, STATE_FILE)), false);
    assert.equal(existsSync(join(root, LOCK_BACKUP)), false);
  });

  it("drops a backup that no longer matches the committed lock and leaves the lock alone", () => {
    const root = site("stale");
    writeFileSync(join(root, STATE_FILE), JSON.stringify({ pid: 1, contentDir: "/t/a" }));
    writeFileSync(join(root, LOCK_BACKUP), "old");
    writeFileSync(join(root, "tina/tina-lock.json"), "newer");
    const lines = [];
    assert.equal(claimCheckout(root, () => false, { headLock: () => Buffer.from("newer"), log: (line) => lines.push(line) }), null);
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "newer");
    assert.equal(existsSync(join(root, STATE_FILE)), false);
    assert.equal(existsSync(join(root, LOCK_BACKUP)), false);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /npm run dev/);
  });

  it("drops the backup when git cannot give the committed lock", () => {
    const root = site("no-git");
    writeFileSync(join(root, LOCK_BACKUP), "original");
    assert.equal(claimCheckout(root, () => false, { headLock: () => null, log: () => {} }), null);
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "rewritten");
    assert.equal(existsSync(join(root, LOCK_BACKUP)), false);
  });

  for (const [name, content] of [["empty", ""], ["not JSON", '{"pid": 1, "contentD']]) {
    it(`treats a ${name} state file as stale, so the next launcher can claim the checkout`, () => {
      const root = site(`unreadable-${name.replace(" ", "-")}`);
      writeFileSync(join(root, STATE_FILE), content);
      assert.equal(claimCheckout(root, () => true, { headLock: () => null, log: () => {} }), null);
      assert.equal(existsSync(join(root, STATE_FILE)), false);
      assert.equal(writeState(root, { pid: 2 }), true);
    });
  }

  it("keeps a state file another launcher wrote after this one read the stale one", () => {
    const root = site("replaced");
    writeFileSync(join(root, STATE_FILE), JSON.stringify({ pid: 1, contentDir: "/t/a" }));
    const fresh = JSON.stringify({ pid: 2, contentDir: "/t/b" });
    // The liveness check runs between the read and the removal, where the other launcher gets in.
    assert.equal(claimCheckout(root, () => (writeFileSync(join(root, STATE_FILE), fresh), false), { headLock: () => null, log: () => {} }), null);
    assert.equal(readFileSync(join(root, STATE_FILE), "utf8"), fresh);
  });

  it("stays quiet when there is no backup", () => {
    const root = site("no-backup");
    const lines = [];
    claimCheckout(root, () => false, { headLock: () => Buffer.from("x"), log: (line) => lines.push(line) });
    assert.deepEqual(lines, []);
  });

  it("does nothing in a checkout with no state", () => {
    const root = site("clean");
    assert.equal(claimCheckout(root), null);
    assert.equal(readFileSync(join(root, "tina/tina-lock.json"), "utf8"), "rewritten");
  });
});

describe("launcherRunning", () => {
  const command = "node scripts/dev-team.mjs --content ../team-a";

  it("is true for a live pid running this launcher", () => {
    assert.equal(launcherRunning(process.pid, () => command), true);
  });

  it("is false when a live pid now runs something else", () => {
    assert.equal(launcherRunning(process.pid, () => "/usr/bin/vim notes.md"), false);
  });

  it("is false for a pid that no longer exists, without asking ps", () => {
    assert.equal(launcherRunning(2 ** 22 + 12345, () => assert.fail("asked ps")), false);
  });

  it("trusts a live pid when this machine cannot list commands", () => {
    assert.equal(launcherRunning(process.pid, () => null), true);
  });

  it("reads this test process's own command line through ps", () => {
    assert.equal(launcherRunning(process.pid), false);
  });
});

const hasLsof = (() => {
  try {
    execFileSync("lsof", ["-v"], { stdio: "ignore" });
    return true;
  } catch (error) {
    return error.code !== "ENOENT";
  }
})();

// A stand-in for lsof: `listeners` maps the pid of each listening process to the folder it runs from.
const fakeLsof = (listeners) => (args) => {
  if (args.includes("-t")) return Object.keys(listeners).map((pid) => `${pid}\n`).join("");
  const pid = args[args.indexOf("-p") + 1];
  return pid in listeners ? `p${pid}\nfcwd\nn${listeners[pid]}\n` : "";
};

describe("listenerFolders", () => {
  it("lists the folder each listening process runs from", () => {
    assert.deepEqual(listenerFolders(4001, fakeLsof({ 11: "/a", 12: "/b" })), ["/a", "/b"]);
  });

  it("is null when nothing is listed, lsof fails or a folder cannot be read", () => {
    assert.equal(listenerFolders(4001, fakeLsof({})), null);
    assert.equal(listenerFolders(4001, () => null), null);
    assert.equal(listenerFolders(4001, (args) => (args.includes("-t") ? "11\n" : null)), null);
  });
});

describe("listenerRunsFrom", () => {
  const root = realpathSync(makeFolder("checkout"));

  it("is true for a listener running from the checkout or a folder inside it", () => {
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({ 11: root })), true);
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({ 11: join(root, "tina") })), true);
  });

  it("is false for another app's listener, including a folder that only shares the checkout's name", () => {
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({ 11: join(base, "standalone-site") })), false);
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({ 11: `${root}-two` })), false);
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({ 11: base })), false);
  });

  it("is true when any one listener runs from the checkout", () => {
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({ 11: join(base, "elsewhere"), 12: root })), true);
  });

  it("keeps counting the listener when lsof cannot say", () => {
    assert.equal(listenerRunsFrom(root, 4001, () => null), true);
    assert.equal(listenerRunsFrom(root, 4001, fakeLsof({})), true);
    assert.equal(listenerRunsFrom(root, 4001, (args) => (args.includes("-t") ? "11\n" : null)), true);
  });

  it("resolves a checkout reached through a symlink, as lsof reports the real folder", () => {
    const link = join(base, "checkout-link");
    symlinkSync(root, link);
    assert.equal(listenerRunsFrom(link, 4001, fakeLsof({ 11: root })), true);
  });

  it("reads this test process's own listener through lsof", { skip: !hasLsof }, async () => {
    const server = createServer();
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    try {
      const { port } = server.address();
      assert.equal(listenerRunsFrom(process.cwd(), port), true);
      assert.equal(listenerRunsFrom(makeFolder("not-where-the-tests-run"), port), false);
    } finally {
      server.close();
    }
  });
});

describe("gitHeadLock", () => {
  it("reads the lock committed at HEAD, whatever the working copy holds", () => {
    const root = join(base, "repo");
    mkdirSync(join(root, "tina"), { recursive: true });
    const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: root, stdio: "ignore" });
    git("init", "-q");
    writeFileSync(join(root, "tina/tina-lock.json"), "committed");
    git("add", ".");
    git("commit", "-q", "-m", "lock");
    writeFileSync(join(root, "tina/tina-lock.json"), "rewritten");
    assert.equal(gitHeadLock(root).toString(), "committed");
  });

  it("is null outside a git repository", () => {
    assert.equal(gitHeadLock(makeFolder("not-a-repo")), null);
  });
});

describe("the committed tina-lock.json", () => {
  const committed = gitHeadLock(join(import.meta.dirname, ".."));

  // A SIGKILLed launcher leaves tinacms free to rewrite the lock with a team's publicFolder. Anyone who commits that breaks
  // TinaCloud media, so this fails on HEAD, which a running dev:team never changes.
  it("keeps the media publicFolder at public", { skip: !committed }, () => {
    assert.equal(JSON.parse(committed).schema.config.media.tina.publicFolder, "public");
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

  it("never reads or writes through a symlink that leaves the folder", async () => {
    const team = makeFolder("migrate-links");
    const outside = join(base, "migrate-outside");
    mkdirSync(join(outside, "notes"), { recursive: true });
    writeFileSync(join(outside, "victim.json"), '{"old":true}\n');
    writeFileSync(join(outside, "secret.txt"), "not json");
    writeFileSync(join(outside, "notes/other.json"), '{"old":true}\n');
    mkdirSync(join(team, "content/sprint-review"));
    writeFileSync(join(team, "content/sprint-review/own.json"), '{"old":true}\n');
    symlinkSync(join(outside, "victim.json"), join(team, "content/sprint-review/victim.json"));
    symlinkSync(join(outside, "secret.txt"), join(team, "content/sprint-review/secret.json"));
    symlinkSync(join(outside, "notes"), join(team, "content/sprint-forecast"));
    const migrations = [{ name: "001-test", collections: ["sprint-review", "sprint-forecast"], migrate: (doc) => (doc.old ? (delete doc.old, { changes: ["moved"], left: [] }) : { changes: [], left: [] }) }];
    const report = await runMigrations(team, { migrations });
    assert.deepEqual(report.changed, ["content/sprint-review/own.json"]);
    assert.equal(readFileSync(join(outside, "victim.json"), "utf8"), '{"old":true}\n');
    assert.equal(readFileSync(join(outside, "notes/other.json"), "utf8"), '{"old":true}\n');
  });
});

describe("detectRunning", () => {
  const checkout = (name, port) => {
    const root = join(base, name);
    mkdirSync(join(root, "tina/__generated__"), { recursive: true });
    if (port) writeFileSync(join(root, "tina/__generated__/client.ts"), `export default createClient({ url: 'http://localhost:${port}/graphql' })`);
    return root;
  };

  it("finds nothing running in a clean checkout", async () => {
    assert.deepEqual(await detectRunning(checkout("detect-clean")), { running: false, contentDir: null, port: null, pid: null, reason: null });
  });

  it("treats the state file of a dead launcher as nothing running and clears it", async () => {
    const root = checkout("detect-dead");
    writeFileSync(join(root, STATE_FILE), JSON.stringify({ pid: 2 ** 22 + 12345, contentDir: "/t/a", port: 3000 }));
    assert.equal((await detectRunning(root)).running, false);
    assert.equal(existsSync(join(root, STATE_FILE)), false);
  });

  it("gives the pid and folder of a live launcher", { skip: process.platform === "win32" }, async () => {
    const root = checkout("detect-live");
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)", "scripts/dev-team.mjs"]);
    try {
      writeFileSync(join(root, STATE_FILE), JSON.stringify({ pid: child.pid, contentDir: "/t/a", port: 3641 }));
      const found = await detectRunning(root);
      assert.deepEqual(found, { ...found, running: true, contentDir: "/t/a", port: 3641, pid: child.pid });
    } finally {
      child.kill();
    }
  });

  it("finds nothing when the generated port is not listening", async () => {
    const server = createServer();
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address();
    await new Promise((done) => server.close(done));
    assert.equal((await detectRunning(checkout("detect-closed", port))).running, false);
  });

  it("finds the generated port listening from the checkout, and not one that listens from elsewhere", { skip: !hasLsof }, async () => {
    const root = checkout("detect-listening");
    const child = spawn(process.execPath, ["-e", "const s = require('net').createServer().listen(0, '127.0.0.1', () => console.log(s.address().port))"], { cwd: root });
    try {
      const port = Number(await new Promise((done) => child.stdout.once("data", done)));
      writeFileSync(join(root, "tina/__generated__/client.ts"), `export default createClient({ url: 'http://localhost:${port}/graphql' })`);
      const found = await detectRunning(root);
      assert.deepEqual(found, { ...found, running: true, contentDir: null, port, pid: null });
      assert.match(found.reason, new RegExp(`Port ${port}`));
      assert.equal((await detectRunning(checkout("detect-elsewhere", port))).running, false);
    } finally {
      child.kill();
    }
  });
});

describe("parsePrepareArgs", () => {
  it("defaults to neither option", () => {
    assert.deepEqual(parsePrepareArgs([]), { content: null, since: null });
  });

  it("reads both options, with a space or an equals sign, and resolves the folder from the working folder", () => {
    assert.deepEqual(parsePrepareArgs(["--content", "../team", "--since=abc123"], "/work/starter"), { content: "/work/team", since: "abc123" });
  });

  for (const [name, argv] of [
    ["an unknown option", ["--port", "3000"]],
    ["a flag with no value", ["--since"]],
    ["a flag followed by another flag", ["--content", "--since", "abc"]],
    ["an empty value", ["--since="]],
    ["a --since that git would read as an option", ["--since=--output=/tmp/x"]],
  ]) {
    it(`refuses ${name}`, () => assert.throws(() => parsePrepareArgs(argv), UsageError));
  }
});

describe("installReason", () => {
  const install = (name, { modules = true, marker = true, markerAge = 0, manifestAge = 0 } = {}) => {
    const root = join(base, name);
    mkdirSync(join(root, "node_modules"), { recursive: true });
    writeFileSync(join(root, "package-lock.json"), "{}");
    utimesSync(join(root, "package-lock.json"), 1000, 1000);
    writeFileSync(join(root, "package.json"), "{}");
    utimesSync(join(root, "package.json"), 1000 + manifestAge, 1000 + manifestAge);
    if (marker) {
      writeFileSync(join(root, "node_modules/.package-lock.json"), "{}");
      utimesSync(join(root, "node_modules/.package-lock.json"), 1000 + markerAge, 1000 + markerAge);
    }
    if (!modules) rmSync(join(root, "node_modules"), { recursive: true });
    return root;
  };

  it("is null when the install is newer than package.json and the lock, and neither changed", () => {
    assert.equal(installReason(install("install-fresh"), false), null);
  });

  it("names a missing node_modules, even when the lock did not change", () => {
    assert.equal(installReason(install("install-missing", { modules: false }), false), "node_modules is missing");
  });

  it("names package.json or the lock changing since the commit the caller started from", () => {
    assert.equal(installReason(install("install-lock", { markerAge: 10 }), true), "package.json or package-lock.json changed");
  });

  it("names an install that never finished or is older than the lock", () => {
    assert.match(installReason(install("install-no-marker", { marker: false }), false), /did not finish/);
    assert.match(installReason(install("install-old", { markerAge: -10 }), false), /did not finish/);
  });

  it("names an install older than package.json, even when the lock is older still", () => {
    assert.match(installReason(install("install-old-manifest", { markerAge: 5, manifestAge: 10 }), false), /predates package\.json/);
  });
});

describe("npmCommand", () => {
  it("runs the npm beside node, first on PATH, with no shell off Windows", () => {
    const { command, args, options } = npmCommand("/n/bin/node", "linux", { PATH: "/usr/bin" }, () => true);
    assert.equal(command, "/n/bin/npm");
    assert.deepEqual(args, ["ci"]);
    assert.equal(options.shell, false);
    assert.equal(options.env.PATH, `/n/bin${delimiter}/usr/bin`);
  });

  it("runs npm.cmd through a shell on Windows, and extends the PATH variable under the name Windows gave it", () => {
    const { command, options } = npmCommand("/n/bin/node", "win32", { Path: "/windows" }, () => true);
    assert.equal(command, '"/n/bin/npm.cmd"');
    assert.equal(options.shell, true);
    assert.equal(options.env.Path, `/n/bin${delimiter}/windows`);
    assert.equal("PATH" in options.env, false);
  });

  it("falls back to the npm on PATH when node has none beside it", () => {
    assert.equal(npmCommand("/n/bin/node", "linux", { PATH: "/usr/bin" }, () => false).command, "npm");
    assert.equal(npmCommand("/n/bin/node", "win32", { Path: "/windows" }, () => false).command, '"npm.cmd"');
  });
});

// A copy of the launcher and what it runs, in a root of its own: the real checkout may be serving a dev server, and these
// tests start, stop and recover launchers. tinacms is a stand-in that records how it was called and stays up until `stop` holds an exit code.
const ORIGINAL_LOCK = '{"original":true}\n';
const FAKE_TINACMS = `#!${process.execPath}
const fs = require("node:fs");
fs.writeFileSync("tina/tina-lock.json", "rewritten by tinacms");
fs.writeFileSync("fake-tinacms.json", JSON.stringify({ pid: process.pid, args: process.argv.slice(2), cwd: process.cwd(), env: process.env }));
setInterval(() => fs.existsSync("stop") && process.exit(Number(fs.readFileSync("stop", "utf8"))), 20);
`;

const scratchRoot = (name, { installed = true } = {}) => {
  const root = join(realpathSync(base), name);
  const here = import.meta.dirname;
  mkdirSync(join(root, "scripts"), { recursive: true });
  for (const file of ["dev-team.mjs", "migrate.mjs"]) copyFileSync(join(here, file), join(root, "scripts", file));
  cpSync(join(here, "migrations"), join(root, "scripts", "migrations"), { recursive: true });
  mkdirSync(join(root, "tina"));
  writeFileSync(join(root, "tina/tina-lock.json"), ORIGINAL_LOCK);
  for (const file of ["package.json", "package-lock.json"]) {
    writeFileSync(join(root, file), "{}");
    utimesSync(join(root, file), 1000, 1000);
  }
  mkdirSync(join(root, "node_modules/.bin"), { recursive: true });
  writeFileSync(join(root, "node_modules/.bin/tinacms"), FAKE_TINACMS, { mode: 0o755 });
  if (installed) {
    writeFileSync(join(root, "node_modules/.package-lock.json"), "{}");
    utimesSync(join(root, "node_modules/.package-lock.json"), 2000, 2000);
  }
  // npmCommand takes the npm beside process.execPath, so the preload points execPath at this folder to run a failing npm.
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, "bin/npm"), '#!/bin/sh\necho "$@" > npm-args\nexit "${FAKE_NPM_EXIT:-0}"\n', { mode: 0o755 });
  writeFileSync(join(root, "preload.mjs"), 'process.execPath = process.env.FAKE_EXEC_PATH;\n');
  return root;
};

const waitFor = async (what, ready) => {
  for (let i = 0; i < 500; i++) {
    const value = ready();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error(`Timed out waiting for ${what}.`);
};

describe("the launcher from the command line", { skip: process.platform === "win32" }, () => {
  const run = (root, args, { fakeNpm = false, env = {} } = {}) =>
    spawnSync(process.execPath, [...(fakeNpm ? ["--import", join(root, "preload.mjs")] : []), join(root, "scripts/dev-team.mjs"), ...args], {
      encoding: "utf8",
      env: { ...process.env, FAKE_EXEC_PATH: join(root, "bin/node"), ...env },
    });

  let ports = 55000;
  // Starts the launcher with tinacms faked, waits until the stand-in is up, and kills both whatever the test does.
  const serve = async (name, test) => {
    const root = scratchRoot(name);
    const team = makeFolder(`${name}-team`);
    const [port, tinaPort, datalayerPort] = [ports++, ports++, ports++];
    const launcher = spawn(process.execPath, [join(root, "scripts/dev-team.mjs"), "--content", team, "--port", port, "--tina-port", tinaPort, "--datalayer-port", datalayerPort], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    launcher.stdout.on("data", (chunk) => (stdout += chunk));
    const exited = new Promise((done) => launcher.once("exit", (code, signal) => done({ code, signal })));
    const file = (...parts) => join(root, ...parts);
    try {
      const fake = await waitFor("tinacms to start", () => existsSync(file("fake-tinacms.json")) && JSON.parse(readFileSync(file("fake-tinacms.json"), "utf8")));
      await test({ root, team, port, tinaPort, datalayerPort, launcher, exited, fake, stdout: () => stdout, file });
    } finally {
      launcher.kill("SIGKILL");
      try {
        process.kill(-JSON.parse(readFileSync(file("fake-tinacms.json"), "utf8")).pid, "SIGKILL");
      } catch {}
    }
  };

  const assertCleanedUp = ({ file }) => {
    assert.equal(readFileSync(file("tina/tina-lock.json"), "utf8"), ORIGINAL_LOCK);
    assert.equal(existsSync(file(LOCK_BACKUP)), false);
    assert.equal(existsSync(file(STATE_FILE)), false);
  };

  it("claims the checkout, hands Tina the folder and the ports, and cleans up when tinacms exits, passing its exit code on", async () => {
    await serve("serve-exit", async (served) => {
      const { file, team, port, tinaPort, datalayerPort, fake } = served;
      const state = JSON.parse(readFileSync(file(STATE_FILE), "utf8"));
      assert.deepEqual(state, { ...state, contentDir: team, port, tinaPort, datalayerPort, pid: served.launcher.pid });
      assert.equal(readFileSync(file(LOCK_BACKUP), "utf8"), ORIGINAL_LOCK);
      assert.equal(fake.env.SPRINT_CONTENT_DIR, team);
      assert.equal(fake.cwd, file());
      assert.equal(fake.env.PATH.split(delimiter)[0], file("node_modules/.bin"));
      assert.match(await waitFor("the first line", () => served.stdout()), /^Starting /);
      assert.deepEqual(fake.args, ["dev", "-p", String(tinaPort), "--datalayer-port", String(datalayerPort), "-c", `next dev -p ${port}`]);
      const status = JSON.parse(run(file(), ["status", "--json"]).stdout);
      assert.deepEqual(status, { running: true, contentDir: team, port, pid: served.launcher.pid, reason: status.reason });
      writeFileSync(file("stop"), "7");
      assert.deepEqual(await served.exited, { code: 7, signal: null });
      assertCleanedUp(served);
    });
  });

  it("stops tinacms, restores the lock and exits 143 on SIGTERM", async () => {
    await serve("serve-term", async (served) => {
      served.launcher.kill("SIGTERM");
      assert.deepEqual(await served.exited, { code: 143, signal: null });
      assertCleanedUp(served);
      assert.throws(() => process.kill(served.fake.pid, 0), { code: "ESRCH" });
    });
  });

  it("prints one JSON object for status --json and exits 0", () => {
    const result = run(scratchRoot("status-idle"), ["status", "--json"]);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { running: false, contentDir: null, port: null, pid: null, reason: null });
  });

  it("refuses status without --json and prepare with an unknown option", () => {
    const root = scratchRoot("usage");
    assert.equal(run(root, ["status"]).status, EXIT.usage);
    assert.equal(run(root, ["prepare", "--port", "3000"]).status, EXIT.usage);
  });

  it("refuses a content folder that is not one before it installs anything", () => {
    const root = scratchRoot("prepare-no-folder", { installed: false });
    const result = run(root, ["prepare", "--content", join(base, "no-such-folder")], { fakeNpm: true });
    assert.equal(result.status, EXIT.usage);
    assert.match(result.stderr, /does not exist/);
    assert.equal(existsSync(join(root, "npm-args")), false);
  });

  it("runs npm ci for an install that did not finish, and exits 0 when it works", () => {
    const root = scratchRoot("prepare-install", { installed: false });
    const result = run(root, ["prepare"], { fakeNpm: true });
    assert.equal(result.status, 0);
    assert.equal(readFileSync(join(root, "npm-args"), "utf8"), "ci\n");
  });

  it(`exits ${EXIT.install} when npm ci fails`, () => {
    const root = scratchRoot("prepare-install-fails", { installed: false });
    const result = run(root, ["prepare", "--content", makeFolder("prepare-install-fails-team")], { fakeNpm: true, env: { FAKE_NPM_EXIT: "1" } });
    assert.equal(result.status, EXIT.install);
    assert.match(result.stderr, /npm ci failed/);
  });

  it("migrates the content folder and exits 0", () => {
    const root = scratchRoot("prepare-migrates");
    const result = run(root, ["prepare", "--content", makeFolder("prepare-migrates-team")]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Skipped npm ci/);
    assert.match(result.stdout, /Nothing to change/);
  });

  it(`exits ${EXIT.migrate} when a content file is not valid JSON`, () => {
    const root = scratchRoot("prepare-migrate-fails");
    const team = makeFolder("prepare-migrate-fails-team");
    mkdirSync(join(team, "content/sprint-review"));
    writeFileSync(join(team, "content/sprint-review/bad.json"), "{ not json");
    const result = run(root, ["prepare", "--content", team]);
    assert.equal(result.status, EXIT.migrate);
    assert.match(result.stderr, /Nothing was changed/);
  });

  it("keeps the exit codes a caller tells failures apart by", () => {
    assert.deepEqual(EXIT, { usage: 1, install: 2, migrate: 3 });
  });
});

describe("listening", () => {
  const listenOn = (host) =>
    new Promise((done) => {
      const server = createServer();
      server.once("error", () => done(null));
      server.listen(0, host, () => done(server));
    });

  for (const host of ["127.0.0.1", "::1"]) {
    it(`counts a port bound to ${host} alone`, async (t) => {
      const server = await listenOn(host);
      if (!server) return t.skip(`${host} is not available here`);
      try {
        assert.equal(await listening(server.address().port), true);
      } finally {
        server.close();
      }
    });
  }

  it("is false for a closed port", async () => {
    const server = await listenOn("127.0.0.1");
    const { port } = server.address();
    await new Promise((done) => server.close(done));
    assert.equal(await listening(port), false);
  });
});
