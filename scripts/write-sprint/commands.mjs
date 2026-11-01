// The commands of write-sprint.mjs, each with the flags it takes.
// NOTE: [16 Oct 2026] EK - `inspect` reports COMMANDS, and prepare-sprint-review requires each command it calls from that
// list, so a command missing here reads as "this site is too old". See https://github.com/SSWConsulting/SSW.AISkills/pull/244.
export const FLAGS = {
  write: ["cache", "extras", "sprint", "dry-run"],
  inspect: ["json"],
  settings: ["set", "dry-run", "json"],
  logo: ["file", "width", "json"],
  statuses: ["board", "json"],
  call: ["sprint", "file", "dry-run", "json"],
};

export const COMMANDS = Object.keys(FLAGS);
