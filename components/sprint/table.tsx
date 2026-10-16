"use client";
import React from "react";
import { Caption, Grid, Pending, Td } from "../email/primitives";
import { linkify } from "../../lib/refs";
import { isRichTextEmpty } from "../../lib/rich-text";
import { field, type Maybe, type SectionBlock, type SectionRenderer } from "./section-kit";

type Row = { cells?: Maybe<Maybe<string>[]> };

const said = (cell?: Maybe<string>) => !!cell?.trim();

// The editor leaves blank entries at the end of a list, so they are not columns.
const headings = (section: SectionBlock) => {
  const labels = (section.columns ?? []).map((label) => label?.trim() ?? "");
  while (labels.length && !labels[labels.length - 1]) labels.pop();
  return labels;
};

/**
 * The columns to draw and the rows that say something. A header row fixes the column count and drops
 * cells beyond it; with none, the widest row sets the count.
 */
function shape(section: SectionBlock) {
  const head = headings(section);
  const rows = (section.tableRows ?? []).filter((row): row is Row => !!row);
  const widest = Math.max(0, ...rows.map((row) => (row.cells ?? []).reduce((width, cell, index) => (said(cell) ? index + 1 : width), 0)));
  const width = head.length || widest;
  return { head, width, rows: rows.filter((row) => (row.cells ?? []).slice(0, width).some(said)) };
}

export const isTableEmpty = (section: SectionBlock) => !shape(section).rows.length;

export const TableSection: SectionRenderer = ({ section, githubOwner }) => {
  const { head, width, rows } = shape(section);
  if (!rows.length) return <Pending tinaField={field(section, "tableRows")}>Add the rows</Pending>;
  return (
    <>
      <Grid head={head.length ? head.map((label, index) => ({ label, tinaField: field(section, "columns", index) })) : undefined}>
        {rows.map((row, index) => {
          const cells = row.cells ?? [];
          return (
            <tr key={index}>
              {Array.from({ length: width }, (_, column) => (
                <Td key={column} tinaField={column < cells.length ? field(row, "cells", column) : field(row, "cells")}>
                  {said(cells[column]) ? linkify(cells[column]!, githubOwner) : null}
                </Td>
              ))}
            </tr>
          );
        })}
      </Grid>
      {isRichTextEmpty(section.caption) ? (
        <Pending size={14} tinaField={field(section, "caption")}>
          Add a caption: what this table shows
        </Pending>
      ) : (
        <Caption value={section.caption} prefix="Table" before={10} after={0} tinaField={field(section, "caption")} />
      )}
    </>
  );
};
