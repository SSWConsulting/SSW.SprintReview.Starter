import type React from "react";
import { tinaField } from "tinacms/dist/react";

export type Maybe<T> = T | null | undefined;

export type SectionBlock = {
  __typename?: string;
  heading?: Maybe<string>;
  subsection?: Maybe<boolean>;
  items?: Maybe<Maybe<any>[]>;
  entries?: Maybe<Maybe<string>[]>;
  note?: Maybe<string>;
  body?: Maybe<string>;
  small?: Maybe<boolean>;
  placeholder?: Maybe<string>;
  labelHeading?: Maybe<string>;
  sourceLabel?: Maybe<string>;
  sourceUrl?: Maybe<string>;
  netChange?: Maybe<string>;
  fromCall?: Maybe<string>;
  caption?: Maybe<string>;
  averageVelocity?: Maybe<number>;
  pointsPerDay?: Maybe<number>;
};

export type SprintKind = "review" | "forecast";

/** What every section renderer, built in or custom, is given. */
export type SectionRenderer = React.ComponentType<{
  section: SectionBlock;
  kind: SprintKind;
  githubOwner?: string | null;
  sprintNumber?: number | null;
}>;

export const field = (item: any, name?: string, index?: number) => (item ? tinaField(item, name, index) : undefined);

export const formatNumber = (value?: number | null) => (value == null ? null : value.toLocaleString("en"));

/** One decimal place, and none for a whole number. */
export const oneDecimal = (value: number) => String(Math.round(value * 10) / 10);

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const signed = (value: number) => (value > 0 ? `+${formatNumber(value)}` : formatNumber(value));

/** The non-blank entries of a string list, each with its place in the stored list so a click opens the right one. */
export const present = (entries?: Maybe<Maybe<string>[]>) =>
  (entries ?? []).flatMap((text, index) => (text?.trim() ? [{ text, index }] : []));
