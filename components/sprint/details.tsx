"use client";
import React from "react";
import { A, DetailsTable, type DetailRow, H2, Section } from "../email/primitives";
import { RichText } from "../email/rich-text";
import { colour } from "../email/theme";
import { calendarDays, formatDate, formatRange } from "../../lib/dates";
import { isRichTextEmpty } from "../../lib/rich-text";
import { DEFAULT_PORTAL_HEADING, DEFAULT_RECORDING_HEADING } from "../../lib/ssw";
import type { Settings } from "../../lib/settings";
import { FromCalls, type FromCallNote } from "./from-call";
import type { SprintDetails, SprintDoc } from "./sprint-frame";
import { detailsHook, field, plural, present, type SprintKind } from "./section-kit";

function duration(details?: SprintDetails | null) {
  const range = formatRange(details?.startDate, details?.endDate);
  if (!range) return "";
  const days = calendarDays(details?.startDate, details?.endDate);
  if (details?.workingDays != null && days != null) {
    const holidays = present(details.publicHolidays).length;
    const note = holidays ? `, ${plural(holidays, "public holiday")}` : "";
    return `${range} (${plural(days, "calendar day")} / ${plural(details.workingDays, "working day")}${note})`;
  }
  return details?.durationLabel ? `${range} (${details.durationLabel})` : range;
}

const OLD_SHAPE = "Sprint Details is saved in the old shape, which this page cannot read. Run npm run migrate.";

const recordingLink = (details: SprintDetails | null | undefined, label: string) => (
  <A href={details?.recordingUrl}>
    {label}
    {details?.recordingMinutes ? ` (${Math.round(details.recordingMinutes)} min)` : null}
  </A>
);

/** Sprint Details: the facts of the Sprint as label and value pairs. Each row opens its field in the Sprint Details group. */
export function Details({
  doc,
  kind,
  settings,
  committedPoints,
  notes,
  subsections,
}: {
  doc: SprintDoc;
  kind: SprintKind;
  settings: Settings;
  /** The forecast's total of backlog efforts. */
  committedPoints: number;
  /** The FROM CALL notes under the rows: the group's own, then those of blank sections of this name. */
  notes: FromCallNote[];
  /** The subsections of a blank own Sprint Details section, drawn after the notes. */
  subsections?: React.ReactNode;
}) {
  const review = kind === "review";
  const details = doc.details;
  const holidays = present(details?.publicHolidays).map((holiday) => holiday.text);
  const durationText = duration(details);
  const oldShape = !!doc.startDate || doc.workingDays != null;

  const sprint: DetailRow = { label: "Sprint", value: doc.number, field: field(doc, "number"), empty: doc.number == null, prompt: "Set the Sprint number" };
  const durationRow: DetailRow = {
    label: "Duration",
    value: durationText,
    field: detailsHook(doc, "startDate"),
    empty: !durationText,
    prompt: oldShape ? OLD_SHAPE : "Set the Sprint start and end dates",
  };
  const project: DetailRow[] = settings.teamName ? [{ label: "Project", value: settings.teamName }] : [];
  const portal: DetailRow[] = settings.boardUrl
    ? [
        {
          label: settings.boardHeading || DEFAULT_PORTAL_HEADING,
          value: <A href={settings.boardUrl}>{settings.boardLabel || settings.boardUrl}</A>,
        },
      ]
    : [];
  const productOwner: DetailRow = {
    label: "Product Owner",
    value: details?.productOwner,
    field: detailsHook(doc, "productOwner"),
    empty: !details?.productOwner?.trim(),
    prompt: "Set the Product Owner",
  };
  const attendeeRow: DetailRow = {
    label: "Attendees",
    value: <RichText value={details?.attendees} size={16} colour={colour.ink} />,
    field: detailsHook(doc, "attendees"),
    empty: isRichTextEmpty(details?.attendees),
    prompt: "Add the attendees",
  };

  const rows: DetailRow[] = review
    ? [
        sprint,
        durationRow,
        ...project,
        ...portal,
        productOwner,
        attendeeRow,
        {
          label: settings.recordingHeading || DEFAULT_RECORDING_HEADING,
          value: recordingLink(details, "Watch the review"),
          field: detailsHook(doc, "recordingUrl"),
          empty: !details?.recordingUrl,
          prompt: "Paste review recording link here",
        },
      ]
    : [
        sprint,
        durationRow,
        {
          label: "Public Holidays",
          value: holidays.join(", "),
          field: detailsHook(doc, "publicHolidays"),
          empty: !holidays.length,
          prompt: "Add any public holidays",
        },
        ...project,
        ...portal,
        {
          label: "Capacity",
          value: details?.capacity,
          field: detailsHook(doc, "capacity"),
          empty: !details?.capacity?.trim(),
          prompt: "Set the capacity",
        },
        { label: "Committed", value: `~${committedPoints} pts`, empty: !committedPoints, prompt: "Add backlog items to total the points" },
        productOwner,
        {
          label: "Sprint Review",
          value: formatDate(details?.reviewDate || details?.endDate),
          field: detailsHook(doc, "reviewDate"),
          empty: !(details?.reviewDate || details?.endDate),
          prompt: "Set the Sprint Review date",
        },
        attendeeRow,
        ...(details?.recordingUrl
          ? [
              {
                label: "Planning Recording",
                value: recordingLink(details, "Watch the planning"),
                field: detailsHook(doc, "recordingUrl"),
              },
            ]
          : []),
      ];

  return (
    <Section>
      <H2>Sprint Details</H2>
      <DetailsTable rows={rows} />
      <FromCalls notes={notes} githubOwner={settings.githubOwner} />
      {subsections}
    </Section>
  );
}
