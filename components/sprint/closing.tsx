"use client";
import React from "react";
import { tinaField } from "tinacms/dist/react";
import { A, Block, H2, H3, List, Pending, Section } from "../email/primitives";
import type { Settings } from "../../lib/settings";
import { DEFAULT_PORTAL_HEADING, RULE_FORECAST, RULE_REVIEW } from "../../lib/ssw";
import type { SprintDoc } from "./sprint-frame";
import { present, type Maybe, type SprintKind } from "./section-kit";

type Retro = {
  wentWell?: Maybe<Maybe<string>[]>;
  didntGoWell?: Maybe<Maybe<string>[]>;
  improvements?: Maybe<Maybe<string>[]>;
};

const RETRO = [
  { key: "wentWell", title: "✅ What Went Well" },
  { key: "didntGoWell", title: "❌ What Didn't Go Well" },
  { key: "improvements", title: "💡 Improvements for Next Sprint" },
] as const;

/** The three retro columns. An empty column, or the whole part, is left out of the email. */
export function RetroSection({ doc }: { doc: { retro?: Maybe<Retro> } }) {
  const retro = doc.retro;
  const allEmpty = RETRO.every((column) => !present(retro?.[column.key]).length);
  return (
    <Section tinaField={tinaField(doc as any, "retro")} empty={allEmpty} label="Sprint Retrospective">
      <H2>Sprint Retrospective</H2>
      {RETRO.map((column, index) => {
        const entries = present(retro?.[column.key]);
        return (
          <Block
            key={column.key}
            copy={entries.length ? undefined : "empty"}
            label={`Sprint Retrospective: ${column.title.replace(/^\S+\s/, "")}`}
          >
            <H3 tone="ink" top={index === 0 ? 0 : 16}>
              {column.title}
            </H3>
            {entries.length ? (
              <List
                items={entries.map((entry) => entry.text)}
                itemField={(item) => (retro ? tinaField(retro as any, column.key, entries[item].index) : undefined)}
              />
            ) : (
              <Pending size={14} tinaField={retro ? tinaField(retro as any, column.key) : undefined}>
                Click here to add items...
              </Pending>
            )}
          </Block>
        );
      })}
    </Section>
  );
}

/** The rule, the Project Portal, and any links the team adds. */
export function References({ doc, kind, settings }: { doc: SprintDoc; kind: SprintKind; settings: Settings }) {
  const rule = kind === "review" ? RULE_REVIEW : RULE_FORECAST;
  const fixed = [
    <A key="rule" href={rule.url}>
      {rule.label}
    </A>,
    ...(settings.boardUrl
      ? [
          <A key="portal" href={settings.boardUrl}>
            {settings.boardHeading || DEFAULT_PORTAL_HEADING}: {settings.teamName}
          </A>,
        ]
      : []),
  ];
  const extra = (doc.references ?? []).filter((reference) => reference?.url);
  return (
    <Section>
      <H2>References</H2>
      <List
        size={16}
        indent={20}
        gap={0}
        inset={0}
        margin="0 0 16px"
        items={[
          ...fixed,
          ...extra.map((reference, index) => (
            <A key={index} href={reference?.url}>
              {reference?.label || reference?.url}
            </A>
          )),
        ]}
        itemField={(index) => (index >= fixed.length ? tinaField(doc as any, "references", index - fixed.length) : undefined)}
      />
    </Section>
  );
}
