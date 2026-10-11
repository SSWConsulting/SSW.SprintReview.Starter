import type { SectionBlock, SectionRenderer } from "./section-kit";

// Renderers for the templates in tina/collections/custom-sections.ts, keyed by template name.
export const CUSTOM_RENDERERS: Record<string, SectionRenderer> = {};

// A custom section is always copied into the email. Add its name here, with a test for "nothing in
// it", and Copy for Email leaves it out when it is empty, heading and all.
export const CUSTOM_EMPTY: Record<string, (section: SectionBlock) => boolean> = {};
