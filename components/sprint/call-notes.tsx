"use client";
import React from "react";
import { Callout, Pending } from "../email/primitives";
import { RichText } from "../email/rich-text";
import { isRichTextEmpty } from "../../lib/rich-text";
import { field, type SectionBlock, type SectionRenderer } from "./section-kit";

export const isCallNotesEmpty = (section: SectionBlock) => isRichTextEmpty(section.body);

/** Notes from the meeting in the FROM CALL box, full width. A heading in the body draws as a bold line. */
export const CallNotes: SectionRenderer = ({ section, githubOwner }) => {
  if (isCallNotesEmpty(section)) return <Pending tinaField={field(section, "body")}>Add the notes from the call</Pending>;
  return (
    <Callout top={0} label={section.label} labelField={field(section, "label")}>
      <RichText value={section.body} size={16} gap={8} linkIssues githubOwner={githubOwner} tinaField={field(section, "body")} />
    </Callout>
  );
};
