import type { TinaField } from "tinacms";

export const textarea = { component: "textarea" } as const;

export const heading: TinaField = { type: "string", name: "heading", label: "Heading" };

export const subsection: TinaField = {
  type: "boolean",
  name: "subsection",
  label: "Part of the section above",
  description: "A smaller heading and a smaller gap, so it reads as part of the previous section",
};

export const placeholder = (description: string): TinaField => ({
  type: "string",
  name: "placeholder",
  label: "Placeholder",
  description,
});

type RichTextTool = "bold" | "italic" | "link" | "ul" | "ol";

// NOTE: [12 Oct 2026] EK - Only what the email carries is offered. No heading levels also switches off
// the "## " shortcut, and the floating toolbar only turns text into a heading, so it is off.
export const richText = (tools: RichTextTool[], field: { name: string; label: string; description?: string }): TinaField => ({
  type: "rich-text",
  ...field,
  parser: { type: "markdown" },
  overrides: { toolbar: tools, headingLevels: [], showFloatingToolbar: false },
});

/** A caption is bold in the email already, so bold is not offered. */
export const captionField = (description = "The email adds the Figure: prefix"): TinaField =>
  richText(["italic", "link", "ul", "ol"], { name: "caption", label: "Caption", description });

export const figureFields: TinaField[] = [
  { type: "image", name: "image", label: "Figure" },
  { type: "string", name: "title", label: "Title", description: "A small heading above the figure, for example Claude Stats" },
  captionField(),
  { type: "string", name: "sourceLabel", label: "Source" },
  { type: "string", name: "sourceUrl", label: "Source link" },
  placeholder("Shown in the empty frame until the image is added"),
];

export const sectionLabel = (item: { heading?: string }) => ({ label: item?.heading });
