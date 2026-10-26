#!/usr/bin/env node
// Runs the editor and the site from this checkout against a team's content folder, a clone of the team's own content repo.
//
//   npm run dev:team -- --content <folder> [--port 3000] [--tina-port 4001] [--datalayer-port 9000]
//
// One server per checkout: two would rewrite the same tina/__generated__, public/admin and .next. While it runs, the
// state file `.dev-team.json` at the starter root says which folder it serves.

import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const starterRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const STATE_FILE = ".dev-team.json";
export const LOCK_BACKUP = ".dev-team-tina-lock.json";
const LOCK = join("tina", "tina-lock.json");
const DEFAULT_PORTS = { port: 3000, tinaPort: 4001, datalayerPort: 9000 };
const FLAGS = { "--content": "content", "--port": "port", "--tina-port": "tinaPort", "--datalayer-port": "datalayerPort" };

export class UsageError extends Error {}

// `--flag value` or `--flag=value`. Returns { content, port, tinaPort, datalayerPort }, ports as numbers.
export function parseArgs(argv, cwd = process.cwd()) {
  const options = { content: null, ...DEFAULT_PORTS };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    const key = FLAGS[flag];
    if (!key) throw new UsageError(`Unknown option ${argv[i]}.`);
    const value = inline ?? argv[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) throw new UsageError(`${flag} needs a value.`);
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
export function validateContentFolder(folder) {
  if (!existsSync(folder)) return `${folder} does not exist.`;
  if (!existsSync(join(folder, "content", "settings", "settings.json"))) {
    return `${folder} is not a team content folder: content/settings/settings.json is missing.`;
  }
  return null;
}

// Tina joins SPRINT_CONTENT_TINA_PATH onto tina/ and SPRINT_CONTENT_PUBLIC_PATH onto the starter root.
export function teamEnv(root, folder) {
  return {
    SPRINT_CONTENT_DIR: folder,
    SPRINT_CONTENT_TINA_PATH: relative(join(root, "tina"), folder),
    SPRINT_CONTENT_PUBLIC_PATH: relative(root, join(folder, "public")),
  };
}

export function devCommand(root, { port, tinaPort, datalayerPort }) {
  return {
    command: join(root, "node_modules", ".bin", "tinacms"),
    args: ["dev", "-p", String(tinaPort), "--datalayer-port", String(datalayerPort), "-c", `next dev -p ${port}`],
  };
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

// The command line of a process: "" when it is gone, null when this machine has no `ps`.
const psCommand = (pid) => {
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

export const listening = (port) =>
  new Promise((done) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => (socket.destroy(), done(true)));
    socket.once("error", () => done(false));
  });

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

// NOTE: [26 Oct 2026] EK - Mirrors listenerRunsFrom in scripts/tina-site.mjs of prepare-sprint-review (SSWConsulting/SSW.AISkills), whose
// `update` refuses on the same test. Keep the two in step. A listener lsof cannot place counts as this checkout's, as it did before.
export function listenerRunsFrom(root, port, lsof = runLsof) {
  const folders = listenerFolders(port, lsof);
  if (!folders) return true;
  const base = realpathSync(root);
  return folders.some((folder) => {
    const path = relative(base, folder);
    return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
  });
}

const readState = (root) => {
  try {
    return JSON.parse(readFileSync(join(root, STATE_FILE), "utf8"));
  } catch {
    return null;
  }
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
  const state = readState(root);
  if (state && isAlive(state.pid)) return state.contentDir;
  if (state) rmSync(join(root, STATE_FILE), { force: true });
  recoverLock(root, headLock, log);
  return null;
}

async function refuseIfRunning(root, ports) {
  const serving = claimCheckout(root);
  if (serving) fail(`A dev server from this checkout is already serving ${serving}. Stop it first.`);
  let generated = null;
  try {
    generated = graphqlPort(readFileSync(join(root, "tina", "__generated__", "client.ts"), "utf8"));
  } catch {}
  if (generated && (await listening(generated)) && listenerRunsFrom(root, generated)) {
    fail(`Port ${generated} is already in use, so a dev server from this checkout is probably running. Stop it first.`);
  }
  for (const port of ports) {
    if (await listening(port)) {
      fail(`Port ${port} is already in use, so a dev server from this checkout is probably running. Stop it first.`);
    }
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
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

  // The publicFolder override makes tinacms dev rewrite one field of the committed lock.
  copyFileSync(join(starterRoot, LOCK), join(starterRoot, LOCK_BACKUP));
  const { command, args } = devCommand(starterRoot, options);
  const child = spawn(command, args, {
    cwd: starterRoot,
    env: { ...process.env, ...teamEnv(starterRoot, options.content) },
    stdio: "inherit",
    detached: true,
  });
  const writeState = () =>
    writeFileSync(
      join(starterRoot, STATE_FILE),
      `${JSON.stringify({ contentDir: options.content, port: options.port, tinaPort: options.tinaPort, datalayerPort: options.datalayerPort, pid: process.pid, startedAt: new Date().toISOString() }, null, 2)}\n`
    );
  writeState();
  console.log(`Serving ${options.content} at http://localhost:${options.port} (editor at /admin).`);

  let cleaned = false;
  const cleanUp = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
    restoreLock(starterRoot);
    rmSync(join(starterRoot, STATE_FILE), { force: true });
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      try {
        process.kill(-child.pid, signal);
      } catch {}
    });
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
