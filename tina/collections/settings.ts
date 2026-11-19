import type { Collection } from "tinacms";

// NOTE: [16 Oct 2026] EK - The writer's settings command lists these fields from SETTINGS_FIELDS in scripts/write-sprint/settings.mjs.
// A new, renamed or retyped field updates that list and docs/write-sprint.md in the same PR, and settings.test.mjs checks the
// list against tina/tina-lock.json.
const settings: Collection = {
  label: "Settings",
  name: "settings",
  path: "content/settings",
  format: "json",
  ui: {
    allowedActions: { create: false, delete: false },
  },
  fields: [
    { type: "string", name: "teamName", label: "Team name", required: true },
    {
      type: "image",
      name: "logo",
      label: "Logo",
      description: "Shown top right on the dark masthead, so use the white SSW logo. An SVG needs width and height attributes.",
    },
    { type: "number", name: "logoWidth", label: "Logo width (px)", description: "Defaults to 80" },
    {
      type: "string",
      name: "accentColour",
      label: "Accent colour",
      description: "The card border, heading rules, links and the page buttons. Defaults to SSW red (#cc4141)",
      ui: { component: "color", colorFormat: "hex" },
    },
    {
      type: "string",
      name: "bandColour",
      label: "Masthead colour",
      description: "The band behind the title and logo. Defaults to dark grey (#333333), so keep it dark for a white logo",
      ui: { component: "color", colorFormat: "hex" },
    },
    { type: "string", name: "boardHeading", label: "Board heading", description: "Defaults to Project Portal" },
    { type: "string", name: "boardLabel", label: "Board link text", description: "For example: SSWConsulting / ExampleApp Product Backlog" },
    { type: "string", name: "boardUrl", label: "Board link" },
    { type: "string", name: "recordingHeading", label: "Recording heading", description: "Defaults to Summary Recording" },
    {
      type: "string",
      name: "githubOwner",
      label: "GitHub owner",
      description: 'Links "web#42" in goals and lists to github.com/<owner>/web/issues/42',
    },
    {
      type: "string",
      name: "signature",
      label: "Email signature",
      description: "Added below the copied email only. Plain text, one line per line, or HTML pasted from your mail client",
      ui: { component: "textarea" },
    },
  ],
};

export default settings;
