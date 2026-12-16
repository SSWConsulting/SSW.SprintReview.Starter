import type { CSSProperties } from "react";

// Outlook drops stylesheets, custom properties and rem, so the sheet is styled only through these
// px values and hex colours, written inline on every element. The hexes are repeated as custom
// properties in app/globals.css for the page around the sheet.
export const colour = {
  paper: "#f8f9fa",
  sheet: "#ffffff",
  ink: "#333333",
  inkLabel: "#444444",
  inkMuted: "#555555",
  inkSoft: "#666666",
  inkFaint: "#888888",
  inkStruck: "#999999",
  line: "#dee2e6",
  lineSoft: "#eeeeee",
  chip: "#f1f3f5",
  band: "#333333",
  bandTitle: "#ffffff",
  bandSub: "#aaaaaa",
  accent: "#cc4141",
  tintRow: "#fff8f8",
  accentText: "#cc4141",
  accentLight: "#f8d7da",
  doneText: "#155724",
  doneLight: "#d4edda",
  reviewText: "#004085",
  reviewLight: "#cce5ff",
  blockedText: "#721c24",
  blockedLight: "#f8d7da",
  idleText: "#383d41",
  idleLight: "#e2e3e5",
  callBar: "#facc15",
  callBody: "#fefce8",
  callTag: "#fef3c7",
  callText: "#92400e",
  frame: "#fafafa",
};

const DEFAULTS = {
  accent: colour.accent,
  band: colour.band,
  bandTitle: colour.bandTitle,
  bandSub: colour.bandSub,
  tintRow: colour.tintRow,
  accentHover: "#b53838",
};

// A team's colour, or the starter's when it is blank or not a hex. Tina's colour field can save eight digits (alpha), which the
// email cannot use, so only the first six count. Anything else could reach a style attribute, so it falls back.
const hexOr = (value: string | null | undefined, fallback: string) =>
  /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value ?? "") ? value!.slice(0, 7).toLowerCase() : fallback;

const mix = (hex: string, towards: number, amount: number) =>
  "#" +
  [1, 3, 5]
    .map((start) => Math.round(parseInt(hex.slice(start, start + 2), 16) * (1 - amount) + towards * amount))
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("");

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// White and ink read equally well at about this luminance, so a lighter band takes ink.
const LIGHT_BAND = 0.25;

const bandText = (band: string) =>
  luminance(band) > LIGHT_BAND ? { bandTitle: colour.ink, bandSub: colour.inkMuted } : { bandTitle: DEFAULTS.bandTitle, bandSub: DEFAULTS.bandSub };

export type TeamColours = { accentColour?: string | null; bandColour?: string | null };

// The one mapping from a team's Settings to its colours. The sheet reads it through applyColours and the page around it through
// the --accent variables the root layout writes, so the two cannot disagree. With nothing set it is today's colours exactly.
export function palette({ accentColour, bandColour }: TeamColours) {
  const accent = hexOr(accentColour, DEFAULTS.accent);
  const custom = accent !== DEFAULTS.accent;
  const band = hexOr(bandColour, DEFAULTS.band);
  return {
    accent,
    band,
    ...bandText(band),
    tintRow: custom ? mix(accent, 255, 0.96) : DEFAULTS.tintRow,
    accentHover: custom ? mix(accent, 0, 0.12) : DEFAULTS.accentHover,
  };
}

export const cssVariables = (colours: TeamColours) => {
  const { accent, accentHover } = palette(colours);
  return { "--accent": accent, "--accent-hover": accentHover } as CSSProperties;
};

// NOTE: [19 Nov 2026] EK - Call this before the sheet renders, in the server and the browser alike (the client pages do), because
// `colour` and `link` are module state that every renderer reads. A site shows one team, so one palette is right for all requests.
export function applyColours(colours: TeamColours) {
  const { accent, band, bandTitle, bandSub, tintRow } = palette(colours);
  Object.assign(colour, { accent, band, bandTitle, bandSub, tintRow });
  link.color = accent;
}

// No web font: Outlook cannot load one, so the page shows the same system face the email gets.
export const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export const SHEET_WIDTH = 900;
export const SECTION_PAD = "24px 32px";
// The card is a table, which browsers size border-box, so its 2px border is inside the width.
export const CONTENT_WIDTH = SHEET_WIDTH - 4 - 64;
// Space between a heading's red rule and what follows, as the template's copied output has it.
export const RULE_GAP = 16;

// NOTE: [26 Sep 2026] EK - Every text element names its own font, size and colour. A pasted email
// has no body to inherit from, so anything left to inheritance arrives in Outlook as Times.
export const text = (size = 16, colourValue = colour.ink, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: FONT,
  fontSize: `${size}px`,
  lineHeight: 1.6,
  color: colourValue,
  margin: 0,
  ...extra,
});

// NOTE: [26 Sep 2026] EK - Outlook's paste filter drops text-transform and text-decoration-color
// everywhere, and padding, margin and white-space on a span. Small caps are written in capitals,
// underlines stay the text colour, and inline spacing is non-breaking spaces. lib/outlook-safe.ts
// flags any of these that creep back in.
export const label: CSSProperties = text(12, colour.inkMuted, {
  fontWeight: 600,
  letterSpacing: "0.5px",
});

export const caps = (value: string) => value.toUpperCase();

/** Non-breaking spaces: the only horizontal spacing Outlook keeps on inline text. */
export const gap = (count = 1) => " ".repeat(count);

/** Words joined by non-breaking spaces, so a badge or header stays on one line in every client. */
export const joined = (value: string) => value.replace(/ /g, gap());

export const link: CSSProperties = {
  color: colour.accent,
  textDecoration: "underline",
};

type Badge = { label: string; background: string; text: string };

/** Backlog item status, keyed as stored. An unknown key falls back to backlog. */
export const STATUS_BADGES: Record<string, Badge> = {
  done: { label: "DONE", background: "#d4edda", text: "#155724" },
  pendingRelease: { label: "PENDING RELEASE", background: "#cfe2ff", text: "#084298" },
  inReview: { label: "IN REVIEW", background: "#cce5ff", text: "#004085" },
  inProgress: { label: "IN PROGRESS", background: "#fff3cd", text: "#856404" },
  ready: { label: "READY", background: "#d1ecf1", text: "#0c5460" },
  blocked: { label: "BLOCKED", background: "#f8d7da", text: "#721c24" },
  backlog: { label: "BACKLOG", background: "#e2e3e5", text: "#383d41" },
  needsTriage: { label: "NEEDS TRIAGE", background: "#e2e3e5", text: "#383d41" },
  wontDo: { label: "WON’T DO", background: "#f8d7da", text: "#721c24" },
};

/** Sprint goal outcome. The review label carries a symbol; the forecast label does not. */
export const GOAL_BADGES: Record<string, Badge & { symbol: string }> = {
  suggested: { label: "SUGGESTED", symbol: "⚠", background: "#e2e3e5", text: "#383d41" },
  done: { label: "DONE", symbol: "✔", background: "#d4edda", text: "#155724" },
  partial: { label: "PARTIAL", symbol: "◯", background: "#fff3cd", text: "#856404" },
  missed: { label: "MISSED", symbol: "✘", background: "#f8d7da", text: "#721c24" },
};

/** The small tags after a backlog title. */
export const CHIPS = {
  bonus: { background: "#e7f5ff", text: "#1971c2" },
  movedTo: { background: "#fff3cd", text: "#856404" },
  carryOver: { background: "#fff3cd", text: "#856404" },
  new: { background: "#d4edda", text: "#155724" },
} as const;
