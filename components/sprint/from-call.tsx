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
