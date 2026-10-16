import type { Template } from "tinacms";

// Your own section types. Each one needs a renderer under the same name in
// components/sprint/custom-sections.tsx. Every section gets a heading, the subsection switch and a
// FROM CALL note added for it, so never define fromCall here. tina/collections/fields.ts has the
// other shared building blocks.
export const customSectionTemplates: Template[] = [];
