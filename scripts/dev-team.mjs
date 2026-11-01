#!/usr/bin/env node
// Runs the editor and the site from this checkout against a team's content folder, a clone of the team's own content repo.
//
//   npm run dev:team -- --content <folder> [--port 3000] [--tina-port 4001] [--datalayer-port 9000]
//
// One server per checkout: two would rewrite the same tina/__generated__, public/admin and .next. While it runs, the
// state file `.dev-team.json` at the starter root says which folder it serves.
//
//   node scripts/dev-team.mjs status --json
//   node scripts/dev-team.mjs prepare [--content <folder>] [--since <commit>]
//
// `status` prints whether a server from this checkout is running. `prepare` runs `npm ci` when the install is out of date,
// then migrates the content folder.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, linkSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import path, { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const starterRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const STATE_FILE = ".dev-team.json";
export const LOCK_BACKUP = ".dev-team-tina-lock.json";
const LOCK = join("tina", "tina-lock.json");
const DEFAULT_PORTS = { port: 3000, tinaPort: 4001, datalayerPort: 9000 };
const FLAGS = { "--content": "content", "--port": "port", "--tina-port": "tinaPort", "--datalayer-port": "datalayerPort" };

export class UsageError extends Error {}

// NOTE: [28 Oct 2026] EK - prepare-sprint-review (SSWConsulting/SSW.AISkills, scripts/tina-site.mjs) runs `status --json` (running,
// contentDir, port, pid, reason) and `prepare` and reads their output and exit codes, so changing them needs a matching skill change.
// `port` is the web port when a launcher answers and the GraphQL port when only a listener shows a server.
export const EXIT = { usage: 1, install: 2, migrate: 3 };

// `--flag value` or `--flag=value`. Returns { content, port, tinaPort, datalayerPort }, ports as numbers.
export function parseArgs(argv, cwd = process.cwd()) {
  const options = { content: null, ...DEFAULT_PORTS };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    const key = FLAGS[flag];
    if (!key) throw new UsageError(`Unknown option ${argv[i]}.`);
    const value = inline ?? argv[++i];
    if (!value || (inline === undefined && value.startsWith("--"))) throw new UsageError(`${flag} needs a value.`);
    if (key === "content") options.content = resolve(cwd, value);
    else {
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) throw new UsageError(`${flag} needs a port from 1 to 65535, not "${value}".`);
      options[key] = Number(value);
    }
  }
  if (!options.content) throw new UsageError("--content <folder> is required.");
  const ports = [options.port, options.tinaPort, options.datalayerPort];
  if (new Set(ports).size !== ports.length) throw new UsageError("--port, --tina-port and --datalayer-port must differ.");
  return options;
}

// A wrong path otherwise makes Tina serve the starter's sample content with only a warning.
export function validateContentFolder(folder, root = starterRoot, paths = path) {
  if (!existsSync(folder)) return `${folder} does not exist.`;
  if (!existsSync(join(folder, "content", "settings", "settings.json"))) {
    return `${folder} is not a team content folder: content/settings/settings.json is missing.`;
  }
  // Tina joins a relative path onto tina/, and on Windows there is none from one drive to another.
  if (paths.isAbsolute(paths.relative(paths.join(root, "tina"), folder))) {
    return `${folder} is on a different drive from the starter at ${root}, so Tina cannot reach it. Move the folder onto the starter's drive.`;
  }
  return null;
}

// Windows names the variable Path.
const pathKey = (env) => Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";

// Tina joins SPRINT_CONTENT_TINA_PATH onto tina/ and SPRINT_CONTENT_PUBLIC_PATH onto the starter root.
export function teamEnv(root, folder) {
  return {
    SPRINT_CONTENT_DIR: folder,
    SPRINT_CONTENT_TINA_PATH: relative(join(root, "tina"), folder),
    SPRINT_CONTENT_PUBLIC_PATH: relative(root, join(folder, "public")),
  };
}

// The environment tinacms dev runs in. Only npm puts node_modules/.bin on PATH, and `next` is found there.
export function devEnv(root, folder, env = process.env) {
  const key = pathKey(env);
  return { ...env, [key]: `${join(root, "node_modules", ".bin")}${delimiter}${env[key] ?? ""}`, ...teamEnv(root, folder) };
}

export function devCommand(root, { port, tinaPort, datalayerPort }, platform = process.platform) {
  const windows = platform === "win32";
  const tinacms = join(root, "node_modules", ".bin", windows ? "tinacms.cmd" : "tinacms");
  const next = `next dev -p ${port}`;
  return {
    command: windows ? `"${tinacms}"` : tinacms,
    args: ["dev", "-p", String(tinaPort), "--datalayer-port", String(datalayerPort), "-c", windows ? `"${next}"` : next],
    // Windows runs a .cmd only through a shell, and a detached child there gets a console of its own that Ctrl-C never reaches.
    options: { shell: windows, detached: !windows },
  };
}

// Windows has no process groups, so taskkill /T stops the shell and everything it started.
export function stopTree(pid, signal, platform = process.platform, run = spawnSync) {
  if (platform === "win32") return run("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
  try {
    process.kill(-pid, signal);
  } catch {}
}

// The GraphQL port tinacms dev last wrote into the generated client, or null.
export function graphqlPort(clientSource) {
  const match = /https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)\/graphql/.exec(clientSource);
  return match ? Number(match[1]) : null;
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

const LAUNCHER_SCRIPT = "scripts/dev-team.mjs";

// tasklist names only the image, so a node.exe stays unknown (null) and any other program is not a launcher ("").
export const windowsCommand = (tasklistRow) => (/^"node(\.exe)?"/i.test(tasklistRow.trim()) ? null : "");

// The command line of a process: "" when it is gone, null when this machine cannot say.
const psCommand = (pid) => {
  if (process.platform === "win32") {
    try {
      return windowsCommand(execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    } catch {
      return null;
    }
  }
  try {
    return execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch (error) {
    return error.code === "ENOENT" ? null : "";
  }
};

// A pid the OS has since handed to another program is not a live launcher.
export const launcherRunning = (pid, commandOf = psCommand) => {
  if (!alive(pid)) return false;
  const command = commandOf(pid);
  return command === null || command.includes(LAUNCHER_SCRIPT);
};

const answers = (port, host) =>
  new Promise((done) => {
    const socket = createConnection({ port, host });
    socket.setTimeout(500);
    socket.once("connect", () => (socket.destroy(), done(true)));
    socket.once("timeout", () => (socket.destroy(), done(false)));
    socket.once("error", () => done(false));
  });

// tinacms dev binds GraphQL to localhost, which is ::1 alone on macOS, so either loopback address answering counts.
export const listening = async (port) => (await answers(port, "127.0.0.1")) || (await answers(port, "::1"));

const runLsof = (args) => {
  try {
    return execFileSync("lsof", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
};

// The working folder of each process listening on `port`, or null when lsof is missing, fails or sees no listener.
export function listenerFolders(port, lsof = runLsof) {
  const pids = [...new Set((lsof(["-nP", "-t", `-iTCP:${port}`, "-sTCP:LISTEN"]) ?? "").split(/\s+/).filter(Boolean))];
  if (!pids.length) return null;
  const folders = [];
  for (const pid of pids) {
    const line = (lsof(["-a", "-p", pid, "-d", "cwd", "-Fn"]) ?? "").split(/\r?\n/).find((each) => each.startsWith("n"));
    if (!line) return null;
    folders.push(line.slice(1));
  }
  return folders;
}

// A listener lsof cannot place counts as this checkout's.
export function listenerRunsFrom(root, port, lsof = runLsof) {
  const folders = listenerFolders(port, lsof);
  if (!folders) return true;
  const base = realpathSync(root);
  return folders.some((folder) => {
    const path = relative(base, folder);
    return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
  });
}

const readRawState = (root) => {
  try {
    return readFileSync(join(root, STATE_FILE));
  } catch {
    return null;
  }
};

// null for a missing, empty or unparseable state file.
const parseState = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const readState = (root) => parseState(readRawState(root));

// A launcher that read a stale file must not delete the fresh one another launcher wrote in its place.
const removeStateIfUnchanged = (root, raw) => {
  try {
    if (readFileSync(join(root, STATE_FILE)).equals(raw)) rmSync(join(root, STATE_FILE), { force: true });
  } catch {}
};

const restoreLock = (root) => {
  const backup = join(root, LOCK_BACKUP);
  if (!existsSync(backup)) return;
  copyFileSync(backup, join(root, LOCK));
  rmSync(backup);
};

// The lock committed at HEAD, or null when git cannot say.
export const gitHeadLock = (root) => {
  try {
    return execFileSync("git", ["show", `HEAD:${LOCK.replaceAll("\\", "/")}`], { cwd: root, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
};

// After a crash the backup may predate a pull that changed the lock, and restoring it would undo that pull.
const recoverLock = (root, headLock, log) => {
  const backup = join(root, LOCK_BACKUP);
  if (!existsSync(backup)) return;
  const committed = headLock(root);
  if (committed && committed.equals(readFileSync(backup))) return restoreLock(root);
  rmSync(backup);
  log(`Dropped ${LOCK_BACKUP}: it no longer matches the ${LOCK} committed at HEAD. Left ${LOCK} as it is; a plain \`npm run dev\` regenerates it.`);
};

// A state file whose launcher died (SIGKILL, power cut) left the lock rewritten: put it back before anything else.
// Returns the folder a live launcher is still serving, or null.
export function claimCheckout(root, isAlive = launcherRunning, { headLock = gitHeadLock, log = console.log } = {}) {
  const raw = readRawState(root);
  const state = parseState(raw);
  if (state && isAlive(state.pid)) return state.contentDir;
  // An unreadable file counts as stale too, or writeState would refuse to claim the checkout for good.
  if (raw) removeStateIfUnchanged(root, raw);
  recoverLock(root, headLock, log);
  return null;
}

// Takes the checkout for this launcher. The file is written whole beside the state file and linked into place, so it is
// never seen partial, and of two launchers started at once past refuseIfRunning the second gets false instead of overwriting.
export function writeState(root, state) {
  const temp = join(root, `${STATE_FILE}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
  try {
    writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`);
    linkSync(temp, join(root, STATE_FILE));
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  } finally {
    rmSync(temp, { force: true });
  }
}

// Whether a server from this checkout is running: a live launcher holds the state file, or the generated GraphQL port is
// listening from this checkout. Recovers a dead launcher's lock first. `pid` is the live launcher's, or null when only a listener shows it.
export async function detectRunning(root) {
  const serving = claimCheckout(root, launcherRunning, { log: console.error });
  if (serving) {
    const state = readState(root);
    return { running: true, contentDir: serving, port: state?.port ?? null, pid: state?.pid ?? null, reason: `A dev server from this checkout is already serving ${serving}.` };
  }
  let generated = null;
  try {
    generated = graphqlPort(readFileSync(join(root, "tina", "__generated__", "client.ts"), "utf8"));
  } catch {}
  if (generated && (await listening(generated)) && listenerRunsFrom(root, generated)) {
    return { running: true, contentDir: null, port: generated, pid: null, reason: `Port ${generated} is already in use, so a dev server from this checkout is probably running.` };
  }
  return { running: false, contentDir: null, port: null, pid: null, reason: null };
}

async function refuseIfRunning(root, ports) {
  const found = await detectRunning(root);
  if (found.running) fail(`${found.reason} Stop it first.`);
  for (const port of ports) {
    if (await listening(port)) {
      fail(`Port ${port} is already in use. Stop whatever holds it, or pick other ports with --port, --tina-port and --datalayer-port.`);
    }
  }
}

const PREPARE_FLAGS = { "--content": "content", "--since": "since" };

// `--flag value` or `--flag=value`. Returns { content, since }, content resolved from `cwd`, either null when absent.
export function parsePrepareArgs(argv, cwd = process.cwd()) {
  const options = { content: null, since: null };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    const key = PREPARE_FLAGS[flag];
    if (!key) throw new UsageError(`Unknown option ${argv[i]}.`);
    const value = inline ?? argv[++i];
    if (!value || (inline === undefined && value.startsWith("--"))) throw new UsageError(`${flag} needs a value.`);
    if (key === "since" && value.startsWith("-")) throw new UsageError(`--since needs a commit, not "${value}".`);
    options[key] = key === "content" ? resolve(cwd, value) : value;
  }
  return options;
}

const MANIFESTS = ["package.json", "package-lock.json"];

// Why the checkout needs `npm ci`, or null. npm writes node_modules/.package-lock.json when an install finishes, so a folder
// without one, or with one older than package.json or package-lock.json, holds an install that stopped or that predates them.
export function installReason(root, manifestsChanged) {
  const modules = join(root, "node_modules");
  if (!existsSync(modules)) return "node_modules is missing";
  if (manifestsChanged) return "package.json or package-lock.json changed";
  try {
    const installed = statSync(join(modules, ".package-lock.json")).mtimeMs;
    if (MANIFESTS.every((file) => installed >= statSync(join(root, file)).mtimeMs)) return null;
  } catch {}
  return "the last install did not finish, or predates package.json or package-lock.json";
}

// Whether package.json or package-lock.json differs between `since` and HEAD. A commit git cannot compare counts as changed.
const manifestsChangedSince = (root, since) => {
  if (!since) return false;
  const diff = spawnSync("git", ["diff", "--name-only", since, "HEAD", "--", ...MANIFESTS], { cwd: root, encoding: "utf8" });
  return diff.status !== 0 || diff.stdout.trim() !== "";
};

// The npm beside the running node, so the install runs on the Node this launcher runs on. Node refuses to run a .cmd without a shell.
export function npmCommand(execPath = process.execPath, platform = process.platform, env = process.env, exists = existsSync) {
  const bin = dirname(execPath);
  const windows = platform === "win32";
  const key = pathKey(env);
  const beside = join(bin, windows ? "npm.cmd" : "npm");
  // A bare node build, such as the one npx fetches, ships no npm, so the npm on PATH runs instead.
  const command = exists(beside) ? beside : windows ? "npm.cmd" : "npm";
  return {
    command: windows ? `"${command}"` : command,
    args: ["ci"],
    options: { shell: windows, env: { ...env, [key]: `${bin}${delimiter}${env[key] ?? ""}` } },
  };
}

// npm ci replaces node_modules, so it never runs under a live server from this checkout.
async function prepare(root, { content, since }) {
  await refuseIfRunning(root, []);
  if (content) {
    const problem = validateContentFolder(content);
    if (problem) fail(problem);
  }
  const reason = installReason(root, manifestsChangedSince(root, since));
  if (reason) {
    console.log(`Running npm ci (${reason}).`);
    const { command, args, options } = npmCommand();
    const install = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
    if (install.status !== 0) {
      console.error(`npm ci failed in ${root}${install.error ? `: ${install.error.message}` : ` (exit ${install.status ?? install.signal})`}. Run it again once the install works.`);
      process.exit(EXIT.install);
    }
  } else console.log("Skipped npm ci: node_modules was installed from this package-lock.json.");
  if (!content) return;
  console.log(`Migrating ${content}.`);
  const migrate = spawnSync(process.execPath, [join(root, "scripts", "migrate.mjs"), "--content", content], { cwd: root, stdio: "inherit" });
  // migrate.mjs reads every file before it writes any, so invalid JSON changes nothing, but any other stop can leave files already migrated.
  if (migrate.status !== 0) {
    console.error(`scripts/migrate.mjs failed for ${content} (exit ${migrate.status ?? migrate.signal}), as its message above says. Unless that message says "Nothing was changed", it may have migrated some files before it stopped; running prepare again finishes the rest once the cause is fixed.`);
    process.exit(EXIT.migrate);
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
  const [subcommand, ...rest] = process.argv.slice(2);
  if (subcommand === "status" || subcommand === "prepare") {
    try {
      if (subcommand === "status") {
        if (rest.join(" ") !== "--json") throw new UsageError("status takes --json and nothing else.");
        console.log(JSON.stringify(await detectRunning(starterRoot)));
      } else await prepare(starterRoot, parsePrepareArgs(rest));
    } catch (error) {
      if (!(error instanceof UsageError)) throw error;
      fail(`${error.message}\nUsage: node scripts/dev-team.mjs status --json | prepare [--content <folder>] [--since <commit>]`);
    }
    return;
  }
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    fail(`${error.message}\nUsage: npm run dev:team -- --content <folder> [--port <web>] [--tina-port <graphql>] [--datalayer-port <n>]`);
  }
  const problem = validateContentFolder(options.content);
  if (problem) fail(problem);
  await refuseIfRunning(starterRoot, [options.port, options.tinaPort, options.datalayerPort]);

  // Written before the backup, so a status call in between sees a live launcher rather than a crash to recover.
  const state = { contentDir: options.content, port: options.port, tinaPort: options.tinaPort, datalayerPort: options.datalayerPort, pid: process.pid, startedAt: new Date().toISOString() };
  if (!writeState(starterRoot, state)) fail("Another dev server from this checkout started at the same moment. Stop it first.");
  // The publicFolder override makes tinacms dev rewrite one field of the committed lock.
  copyFileSync(join(starterRoot, LOCK), join(starterRoot, LOCK_BACKUP));
  const { command, args, options: spawnOptions } = devCommand(starterRoot, options);
  const child = spawn(command, args, {
    cwd: starterRoot,
    env: devEnv(starterRoot, options.content),
    stdio: "inherit",
    ...spawnOptions,
  });
  console.log(`Starting ${options.content} at http://localhost:${options.port} (editor at /admin).`);

  let cleaned = false;
  const cleanUp = () => {
    if (cleaned) return;
    cleaned = true;
    stopTree(child.pid, "SIGTERM");
    restoreLock(starterRoot);
    rmSync(join(starterRoot, STATE_FILE), { force: true });
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => stopTree(child.pid, signal));
  }
  process.on("exit", cleanUp);
  child.on("error", (error) => {
    cleanUp();
    fail(`Could not start tinacms: ${error.message}`);
  });
  child.on("exit", (code, signal) => {
    cleanUp();
    process.exit(code ?? 128 + (signal === "SIGINT" ? 2 : signal === "SIGHUP" ? 1 : 15));
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
