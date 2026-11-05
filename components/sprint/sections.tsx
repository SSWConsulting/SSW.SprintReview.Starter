"use client";
import React from "react";
import { tinaField } from "tinacms/dist/react";
import { A, Badge, Block, Chip, Grid, H2, H3, List, Note, Pending, Section, Td } from "../email/primitives";
import { RichText } from "../email/rich-text";
import { caps, colour, label } from "../email/theme";
import { itemId, linkify } from "../../lib/refs";
import { isRichTextEmpty, type RichTextValue } from "../../lib/rich-text";
import { blankWithNote, hasItems, isBlankFixed, ownSection, templateOf } from "../../lib/sections";
import { CallNotes, isCallNotesEmpty } from "./call-notes";
import { CUSTOM_EMPTY, CUSTOM_RENDERERS } from "./custom-sections";
import { Figures, isFiguresEmpty } from "./figures";
import { FromCall, FromCalls, type FromCallNote } from "./from-call";
import { Adrs, AiTools, Cards, Hours, Team, TeamAiTools, Velocity, isHoursEmpty } from "./ssw-sections";
import { statusBadge } from "./status";
import { TableSection, isTableEmpty } from "./table";
import {
  field,
  formatNumber,
  present,
  signed,
  spaced,
  type Maybe,
  type SectionBlock,
  type SectionRenderer,
  type SprintKind,
} from "./section-kit";

type BacklogItem = {
  title?: Maybe<string>;
  url?: Maybe<string>;
  id?: Maybe<string>;
  assignees?: Maybe<string>;
  estimate?: Maybe<number>;
  status?: Maybe<string>;
  bonus?: Maybe<boolean>;
  movedTo?: Maybe<number>;
  origin?: Maybe<string>;
  bold?: Maybe<boolean>;
};
type Deployment = { product?: Maybe<string>; count?: Maybe<number>; versions?: Maybe<string> };
type Metric = { label?: Maybe<string>; url?: Maybe<string>; previous?: Maybe<number>; current?: Maybe<number>; lowerIsBetter?: Maybe<boolean> };
type Progress = {
  name?: Maybe<string>;
  url?: Maybe<string>;
  group?: Maybe<string>;
  done?: Maybe<number>;
  total?: Maybe<number>;
  previousPercent?: Maybe<number>;
};

const sumPoints = (items: BacklogItem[]) => items.reduce((total, item) => total + (item.estimate ?? 0), 0);
const points = (items: BacklogItem[]) => `${formatNumber(sumPoints(items))} pts`;

const Backlog: SectionRenderer = ({ section, kind, githubOwner, sprintNumber }) => {
  const items = (section.items ?? []).filter((item): item is BacklogItem => !!item);
  const review = kind === "review";
  if (!hasItems(section)) return <Pending tinaField={field(section, "items")}>Add the backlog items</Pending>;

  const stats: React.ReactNode[] = [];
  if (review) {
    const done = items.filter((item) => item.status === "done");
    // An item moved to a later Sprint is counted there, not as still in progress.
    const inProgress = items.filter((item) => item.status === "inProgress" && item.movedTo == null);
    const moved = items.filter((item) => item.movedTo != null);
    const targets = [...new Set(moved.map((item) => item.movedTo as number))].sort((a, b) => a - b);
    const bonus = items.filter((item) => item.bonus).length;
    stats.push(`${done.length} completed (${points(done)})`);
    if (inProgress.length) stats.push(`${inProgress.length} in progress (${points(inProgress)})`);
    targets.forEach((target) => {
      const group = moved.filter((item) => item.movedTo === target);
      stats.push(`${group.length} moved to Sprint ${target} (${points(group)})`);
    });
    if (bonus) stats.push(`${bonus} bonus`);
  } else {
    const carried = items.filter((item) => item.origin === "carryOver").length;
    const added = items.filter((item) => item.origin === "new").length;
    stats.push(`${items.length} items${carried + added ? ` (${carried} carry-over + ${added} new)` : ""}`);
    stats.push(<strong key="total">Total committed: {points(items)}</strong>);
  }
  if (section.netChange?.trim()) {
    stats.push(
      <span key="net" data-tina-field={field(section, "netChange")}>
        Net change: {linkify(section.netChange, githubOwner)}
      </span>
    );
  }

  return (
    <>
      {review ? (
        <Note top={0} bottom={12} size={16} italic>
          Items assigned to Sprint {sprintNumber} on the project board (single source of truth). <strong>Bold</strong> items were
          discussed during the review.
        </Note>
      ) : null}
      <Grid
        head={[
          { label: "ID" },
          { label: "Title" },
          { label: "Assignee" },
          ...(review ? [{ label: "Status" }] : []),
          { label: "Effort" },
        ]}
      >
        {items.map((item, index) => {
          const id = itemId(item);
          const badge = statusBadge(item.status);
          return (
            <tr key={index}>
              <Td tinaField={field(item, item.url ? "url" : "id")} style={{ whiteSpace: "nowrap" }}>
                {id ? item.url ? <A href={item.url}>{id}</A> : id : null}
              </Td>
              <Td tinaField={field(item, "title")}>
                {item.bold ? <strong>{item.title}</strong> : item.title}
                {review && item.bonus ? (
                  <Chip kind="bonus" tinaField={field(item, "bonus")}>
                    Bonus
                  </Chip>
                ) : null}
                {review && item.movedTo != null ? (
                  <Chip kind="movedTo" tinaField={field(item, "movedTo")}>
                    {`Moved to S${item.movedTo}`}
                  </Chip>
                ) : null}
                {!review && item.origin === "carryOver" ? (
                  <Chip kind="carryOver" tinaField={field(item, "origin")}>
                    Carry over
                  </Chip>
                ) : null}
                {!review && item.origin === "new" ? (
                  <Chip kind="new" tinaField={field(item, "origin")}>
                    New
                  </Chip>
                ) : null}
              </Td>
              <Td tinaField={field(item, "assignees")}>
                {item.assignees?.trim() ? item.assignees : <span style={{ color: colour.inkFaint }}>-</span>}
              </Td>
              {review ? (
                <Td tinaField={field(item, "status")}>
                  <Badge badge={badge} label={badge.label} />
                </Td>
              ) : null}
              <Td tinaField={field(item, "estimate")} style={{ whiteSpace: "nowrap" }}>
                {item.estimate != null ? `${formatNumber(item.estimate)} pts` : null}
              </Td>
            </tr>
          );
        })}
      </Grid>
      <Note>
        {stats.map((stat, index) => (
          <React.Fragment key={index}>
            {index > 0 ? " \u00b7 " : null}
            {stat}
          </React.Fragment>
        ))}
      </Note>
      {section.note?.trim() ? (
        <Note top={8} size={13} tinaField={field(section, "note")}>
          {linkify(section.note, githubOwner)}
        </Note>
      ) : null}
    </>
  );
};

const Deployments: SectionRenderer = ({ section }) => {
  const items: Maybe<Deployment>[] = section.items ?? [];
  if (!hasItems(section)) return <Pending tinaField={field(section, "items")}>Add the products</Pending>;
  return (
    <Grid top={0}>
      {items.map((deployment, index) => {
        const shipped = (deployment?.count ?? 0) > 0;
        return (
          <tr key={index}>
            <Td
              num
              tinaField={field(deployment, "count")}
              style={{
                width: "48px",
                fontSize: "24px",
                fontWeight: 700,
                letterSpacing: "-1px",
                lineHeight: 1.2,
                color: shipped ? colour.doneText : colour.inkFaint,
              }}
            >
              {deployment?.count ?? 0}
            </Td>
            <Td tinaField={field(deployment, "product")} style={{ fontWeight: 600, paddingLeft: "12px" }}>
              {deployment?.product}
            </Td>
            <Td tinaField={field(deployment, "versions")} style={{ color: colour.inkSoft, fontSize: "14px" }}>
              {deployment?.versions || "No release this Sprint"}
            </Td>
          </tr>
        );
      })}
    </Grid>
  );
};

const Metrics: SectionRenderer = ({ section }) => {
  const items: Maybe<Metric>[] = section.items ?? [];
  if (!hasItems(section)) return <Pending tinaField={field(section, "items")}>Add the metrics</Pending>;
  return (
    <>
      <Grid
        top={0}
        head={[
          { label: section.labelHeading || "Metric" },
          { label: "Last Sprint", num: true },
          { label: "This Sprint", num: true },
          { label: "Change", num: true },
        ]}
      >
        {items.map((metric, index) => {
          const delta = metric?.current == null || metric?.previous == null ? null : metric.current - metric.previous;
          const better = delta != null && (metric?.lowerIsBetter ? delta < 0 : delta > 0);
          return (
            <tr key={index}>
              <Td tinaField={field(metric, "label")}>{metric?.url ? <A href={metric.url}>{metric.label}</A> : metric?.label}</Td>
              <Td num tinaField={field(metric, "previous")}>
                {formatNumber(metric?.previous)}
              </Td>
              <Td num tinaField={field(metric, "current")}>
                {formatNumber(metric?.current)}
              </Td>
              <Td num style={{ color: !delta ? colour.inkFaint : better ? colour.doneText : colour.accentText }}>
                {delta == null ? null : signed(delta)}
              </Td>
            </tr>
          );
        })}
      </Grid>
      {section.note ? <Note tinaField={field(section, "note")}>{section.note}</Note> : null}
    </>
  );
};

function ProgressBar({ percent }: { percent: number }) {
  const cell = { height: "6px", padding: 0, fontSize: "1px", lineHeight: "1px" };
  return (
    <table style={{ width: "144px", borderCollapse: "collapse" }}>
      <tbody>
        <tr>
          {percent > 0 ? (
            <td height={6} style={{ ...cell, width: `${percent}%`, backgroundColor: colour.accent }}>
              &nbsp;
            </td>
          ) : null}
          {percent < 100 ? (
            <td height={6} style={{ ...cell, backgroundColor: colour.line }}>
              &nbsp;
            </td>
          ) : null}
        </tr>
      </tbody>
    </table>
  );
}

const ProgressSection: SectionRenderer = ({ section }) => {
  const items: Maybe<Progress>[] = section.items ?? [];
  if (!hasItems(section)) return <Pending tinaField={field(section, "items")}>Add the epics</Pending>;
  const groups = items.reduce<Record<string, Maybe<Progress>[]>>((byGroup, item) => {
    const key = item?.group ?? "";
    byGroup[key] = [...(byGroup[key] ?? []), item];
    return byGroup;
  }, {});

  return (
    <>
      <Grid top={0}>
        {Object.entries(groups).map(([group, rows]) => (
          <React.Fragment key={group}>
            {group ? (
              <tr>
                <td colSpan={4} style={{ ...label, padding: "24px 0 8px", borderBottom: `1px solid ${colour.lineSoft}` }}>
                  {caps(group)}
                </td>
              </tr>
            ) : null}
            {rows.map((item, index) => {
              const done = item?.done ?? 0;
              const percent = Math.round((done / Math.max(item?.total ?? 1, 1)) * 100);
              const change = item?.previousPercent == null ? null : percent - item.previousPercent;
              return (
                <tr key={index}>
                  <Td tinaField={field(item, "name")}>{item?.url ? <A href={item.url}>{item.name}</A> : item?.name}</Td>
                  <Td style={{ width: "160px", verticalAlign: "middle" }}>
                    <ProgressBar percent={percent} />
                  </Td>
                  <Td num tinaField={field(item, "done")} style={{ width: "80px", color: colour.inkSoft, whiteSpace: "nowrap" }}>
                    {done} / {item?.total ?? 0}
                  </Td>
                  <Td
                    num
                    tinaField={field(item, "previousPercent")}
                    style={{
                      width: "96px",
                      fontSize: "13px",
                      color: change ? (change > 0 ? colour.doneText : colour.accentText) : colour.inkFaint,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {change == null ? null : change === 0 ? "no change" : `${signed(change)}%`}
                  </Td>
                </tr>
              );
            })}
          </React.Fragment>
        ))}
      </Grid>
      {section.sourceLabel ? (
        <Note>
          <A href={section.sourceUrl}>{section.sourceLabel}</A>
        </Note>
      ) : null}
    </>
  );
};

const ListSection: SectionRenderer = ({ section, githubOwner }) => {
  const entries = present(section.entries);
  if (!entries.length) {
    return (
      <Pending size={14} tinaField={field(section, "entries")}>
        {section.placeholder || "Click here to add items..."}
      </Pending>
    );
  }
  return (
    <List
      items={entries.map((entry) => linkify(entry.text, githubOwner))}
      itemField={(item) => tinaField(section as any, "entries", entries[item].index)}
    />
  );
};

const TextSection: SectionRenderer = ({ section, githubOwner }) => {
  if (isRichTextEmpty(section.body)) {
    return <Pending tinaField={field(section, "body")}>{section.placeholder || "Nothing added yet"}</Pending>;
  }
  return (
    <RichText
      value={section.body}
      size={section.small ? 14 : 16}
      colour={section.small ? colour.inkSoft : colour.ink}
      gap={12}
      linkIssues
      githubOwner={githubOwner}
      tinaField={field(section, "body")}
    />
  );
};

const RENDERERS: Record<string, SectionRenderer> = {
  backlog: Backlog,
  figures: Figures,
  velocity: Velocity,
  aiTools: AiTools,
  cards: Cards,
  team: Team,
  deployments: Deployments,
  metrics: Metrics,
  progress: ProgressSection,
  list: ListSection,
  text: TextSection,
  table: TableSection,
  callNotes: CallNotes,
  hours: Hours,
  teamAiTools: TeamAiTools,
  adrs: Adrs,
  ...CUSTOM_RENDERERS,
};

const keyed = <T,>(table: Record<string, T>, section: SectionBlock) =>
  Object.entries(table).find(([name]) => name.toLowerCase() === templateOf(section))?.[1];

const rendererFor = (section: SectionBlock) => keyed(RENDERERS, section);

const noItems = (section: SectionBlock) => !hasItems(section);

// A section with nothing in it keeps its placeholder on the page and is left out of the copied email.
// A custom section is never left out unless custom-sections.tsx says so in CUSTOM_EMPTY. A site's renderer
// of a starter template's name has only CUSTOM_EMPTY judge it, since its fields may not be the starter's.
const EMPTY: Record<string, (section: SectionBlock) => boolean> = {
  backlog: noItems,
  deployments: noItems,
  metrics: noItems,
  progress: noItems,
  velocity: noItems,
  aiTools: noItems,
  cards: noItems,
  team: noItems,
  figures: isFiguresEmpty,
  list: (section) => !present(section.entries).length,
  text: (section) => isRichTextEmpty(section.body),
  table: isTableEmpty,
  callNotes: isCallNotesEmpty,
  hours: isHoursEmpty,
  teamAiTools: noItems,
  adrs: noItems,
};

const hasCall = (section: SectionBlock) => !!section.fromCall?.trim();

/** Whether the section's own content is blank, whatever FROM CALL note it carries. */
export const isBodyEmpty = (section: SectionBlock) =>
  (keyed(CUSTOM_RENDERERS, section) ? keyed(CUSTOM_EMPTY, section) : (keyed(EMPTY, section) ?? keyed(CUSTOM_EMPTY, section)))?.(section) ?? false;

/** A section whose only content is its FROM CALL note is not empty. */
export const isEmpty = (section: SectionBlock) => isBodyEmpty(section) && !hasCall(section);

// A Call notes block with "Show above Sprint Goals" ticked is drawn there, not in the sections list.
const isTop = (section: SectionBlock) => templateOf(section) === "callnotes" && !!section.top;

export type Group = { main: SectionBlock; subsections: SectionBlock[] };

// A subsection joins the cell of the section above it, so their margins collapse as one section's.
// A top Call notes block always starts a group, so it never joins the section above it.
// NOTE: [28 Oct 2026] EK - scripts/write-sprint/sections.mjs copies this rule as joinsAbove() in placementIndex, because the writer
// cannot import TypeScript. Change both together, or a section the writer places lands between a section and the subsections drawn with it.
const grouped = (sections: Maybe<Maybe<SectionBlock>[]>) =>
  (sections ?? []).reduce<Group[]>((groups, section) => {
    if (!section || !rendererFor(section)) return groups;
    const last = groups[groups.length - 1];
    if (section.subsection && last && !isTop(section)) last.subsections.push(section);
    else groups.push({ main: section, subsections: [] });
    return groups;
  }, []);

/**
 * The sections cut into groups once: those led by a top Call notes block (with their subsections), and the rest.
 * A blank section under a fixed block's heading is left out with the subsections after it, which draw under the block.
 */
export const splitGroups = (sections: Maybe<Maybe<SectionBlock>[]>, fixed: { heading: string }[] = []) => {
  const blank = (section: SectionBlock) => isBlankFixed(section, fixed, isBodyEmpty);
  const all = grouped(sections)
    .filter((group) => !blank(group.main))
    .map((group) => ({ ...group, subsections: group.subsections.filter((sub) => !blank(sub)) }));
  return { top: all.filter((group) => isTop(group.main)), rest: all.filter((group) => !isTop(group.main)) };
};

type Props = {
  kind: SprintKind;
  githubOwner?: string | null;
  sprintNumber?: number | null;
};

/**
 * What the page keeps outside the sections for a fixed block (Sprint Details, References): the document's own
 * section of that name, which stands in for the block once its body has content, and what is drawn under whichever
 * is shown. A blank section of that name is left off the list, and its FROM CALL note joins `notes` while the
 * subsections after it become `subsections`.
 */
export type FixedBlock = { heading: string; section?: SectionBlock; notes: FromCallNote[]; subsections: SectionBlock[] };

export const fixedBlock = (sections: Maybe<Maybe<SectionBlock>[]>, heading: string, own?: FromCallNote): FixedBlock => ({
  heading,
  section: ownSection(sections, heading, isBodyEmpty),
  notes: [
    ...(own ? [own] : []),
    ...blankWithNote(sections, heading, isBodyEmpty).map((section) => ({ text: section.fromCall, tinaField: field(section, "fromCall") })),
  ],
  subsections: grouped(sections)
    .filter((group) => isBlankFixed(group.main, [{ heading }], isBodyEmpty))
    .flatMap((group) => group.subsections),
});

type Drawing = Props & { fixed?: FixedBlock[] };

function drawing({ kind, githubOwner, sprintNumber, fixed }: Drawing) {
  const body = (section: SectionBlock) => {
    const Renderer = rendererFor(section)!;
    return <Renderer section={section} kind={kind} githubOwner={githubOwner} sprintNumber={sprintNumber} />;
  };
  // The FROM CALL note closes its section's content. With nothing above it, it starts flush under the heading.
  const note = (section: SectionBlock) => (
    <FromCall text={section.fromCall} tinaField={field(section, "fromCall")} top={isBodyEmpty(section) ? 0 : 12} githubOwner={githubOwner} />
  );
  const subsection = (sub: SectionBlock, key: string, gap: { top: number; bottom: number }, dropped: boolean, name: string) => (
    <div
      key={key}
      data-tina-field={field(sub)}
      data-copy={dropped ? "empty" : undefined}
      data-empty-label={dropped ? sub.heading || name : undefined}
      style={dropped ? { paddingBottom: `${gap.bottom}px` } : undefined}
    >
      {sub.heading ? (
        <H3 top={gap.top} tinaField={field(sub, "heading")}>
          {sub.heading}
        </H3>
      ) : null}
      {body(sub)}
      {note(sub)}
      {fixedUnder(sub)}
    </div>
  );
  // The subsections of a blank section a fixed block replaced. Something is always drawn above them, so the first has its gap.
  const held = (subsections: SectionBlock[], name: string) => {
    const shown = subsections.filter((sub) => !isBlankFixed(sub, fixed ?? [], isBodyEmpty));
    const dropped = shown.map(isEmpty);
    const gaps = spaced([false, ...dropped]);
    return shown.map((sub, index) => subsection(sub, `${name}-${index}`, gaps[index + 1], dropped[index], name));
  };
  // What a fixed block draws under the section that stands in for it: its notes, then the subsections held for it.
  const fixedUnder = (section: SectionBlock) => {
    const blocks = (fixed ?? []).filter((block) => block.section === section);
    return (
      <>
        <FromCalls notes={blocks.flatMap((block) => block.notes)} githubOwner={githubOwner} />
        {blocks.flatMap((block) => held(block.subsections, block.heading))}
      </>
    );
  };
  return { body, note, subsection, held, fixedUnder };
}

function SectionGroups({ groups, ...props }: Drawing & { groups: Group[] }) {
  const { body, note, subsection, fixedUnder } = drawing(props);
  return (
    <>
      {groups.map(({ main, subsections }, index) => {
        const mainEmpty = isEmpty(main);
        const subEmpty = subsections.map(isEmpty);
        const allEmpty = mainEmpty && subEmpty.every(Boolean);
        const name = main.heading || "A section";
        const gaps = spaced([mainEmpty, ...subEmpty]);
        return (
          <Section key={index} tinaField={field(main)} empty={allEmpty} label={name}>
            {main.heading ? <H2 tinaField={field(main, "heading")}>{main.heading}</H2> : null}
            {mainEmpty && !allEmpty ? (
              <div data-copy="empty" data-empty-label={name} style={{ paddingBottom: `${gaps[0].bottom}px` }}>
                {body(main)}
              </div>
            ) : (
              <>
                {body(main)}
                {note(main)}
                {fixedUnder(main)}
              </>
            )}
            {subsections.map((sub, subIndex) => subsection(sub, String(subIndex), gaps[subIndex + 1], subEmpty[subIndex], name))}
          </Section>
        );
      })}
    </>
  );
}

/** The team's own sections, in the order the editor lists them. */
export const Sections = SectionGroups;

/** The Call notes blocks ticked "Show above Sprint Goals", which sit between the masthead and the goals. */
export const TopCallouts = SectionGroups;

/** The subsections of a blank own Sprint Details or References section, drawn under the fixed block that stands in for it. */
export function FixedSubsections({ block, ...props }: Drawing & { block: FixedBlock }) {
  return <>{drawing(props).held(block.subsections, block.heading)}</>;
}
