"use client";
import React from "react";
import { Callout } from "../email/primitives";
import { linkify } from "../../lib/refs";
import type { Maybe } from "./section-kit";

/** A FROM CALL note. A blank or whitespace-only one draws nothing. */
export function FromCall({
  text,
  tinaField,
  top,
  githubOwner,
}: {
  text?: Maybe<string>;
  tinaField?: string;
  top?: number;
  githubOwner?: string | null;
}) {
  if (!text?.trim()) return null;
  return (
    <Callout top={top} tinaField={tinaField}>
      {linkify(text, githubOwner)}
    </Callout>
  );
}

/** A FROM CALL note and the hook that opens it. */
export type FromCallNote = { text?: Maybe<string>; tinaField?: string };

/** Several notes one under another, each 12px apart by default. */
export function FromCalls({ notes, top = 12, githubOwner }: { notes: FromCallNote[]; top?: number; githubOwner?: string | null }) {
  return (
    <>
      {notes.map((note, index) => (
        <FromCall key={index} text={note.text} tinaField={note.tinaField} top={top} githubOwner={githubOwner} />
      ))}
    </>
  );
}
