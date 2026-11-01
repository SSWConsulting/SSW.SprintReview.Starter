// Writes a run's extras (the judgement and the captures) into the sections they belong to, found by heading.

import { blank, isObject, list, mean, note, toNumber } from "./common.mjs";
import { aiRowsFrom, teamFrom, velocityRowsFrom } from "./extras.mjs";
import { placeFigure } from "./figures.mjs";
import { markdownFrom } from "./markdown.mjs";
import { snapshotSection } from "./sections.mjs";
import { firstBacklog } from "./rows.mjs";
import { CARD_IDS, FORECAST_IDS, H, REVIEW_IDS, TABLE_TYPES, cardKey, cardLabels, cardValue, customFigures, customTable, knownSectionIds, profileId, snapshotKey } from "./sections.mjs";
import { placeTable, tableFrom, tableId } from "./tables.mjs";

// The current Sprint's row, with the blanks filled from the board. Rows Claude sent keep their numbers.
function velocityRows(part, computed, sprint) {
  const rows = velocityRowsFrom(part.velocity);
  let current = rows.find((row) => row.sprint === sprint);
  if (!current) {
    current = { sprint };
    rows.unshift(current);
  }
  current.isCurrent = true;
  for (const key of ["committed", "delivered", "workingDays"]) if (current[key] == null && computed.current[key] != null) current[key] = computed.current[key];
  return rows;
}

// Writes this run's extras (Claude's judgement and the captures) into their sections. On a
// document that already exists, onlyEmpty keeps anything people have typed and fills only blank slots.
// carriedFrom is the earlier document it was carried from, so text still as carried counts as blank.
export function fill(sections, extras, kind, computed, { onlyEmpty = false, carriedFrom = [] } = {}) {
  const find = (heading, template) => sections.find((section) => section.heading === heading && (!template || section._template === template));
  // A section the profile switched off, or --simple left out, is missing on purpose.
  const ids = kind === "review" ? REVIEW_IDS : FORECAST_IDS;
  const switchedOff = (id) => (extras.simple && kind === "review") || extras.sections?.[id] === false;
  const off = new Set(Object.entries(ids).filter(([id]) => switchedOff(id)).map(([, heading]) => heading));
  const missing = (what, heading) => note(`There is no "${heading}" section in this ${kind}, so ${what} was not placed. Add the section in Tina if you want it.`);
  const placed = (what, heading, template) => {
    const section = find(heading, template);
    if (!section && !off.has(heading)) missing(what, heading);
    return section;
  };
  // The Figures section a capture's `section` id names: a profile section id, or a custom section's id.
  const figureSection = (capture) => {
    const id = typeof capture.section === "string" ? capture.section.trim() : "";
    if (!id) return null;
    const what = `the ${id} capture`;
    const profile = profileId(id, ids);
    if (profile) {
      const section = find(ids[profile]);
      if (section?._template === "figures") return { section, name: ids[profile] };
      if (section) note(`"${ids[profile]}" is not a Figures section, so ${what} was not placed.`);
      else if (!switchedOff(profile)) missing(what, ids[profile]);
      return null;
    }
    const custom = list(extras.custom_sections).find((each) => each?.id === id);
    const other = kind === "review" ? "forecast" : "review";
    if (!custom && Object.hasOwn(kind === "review" ? FORECAST_IDS : REVIEW_IDS, id)) {
      note(`figures[].section "${id}" names a section of the ${other}, so ${what} was not placed in this ${kind}.`);
      return null;
    }
    if (!custom) {
      note(`figures[].section "${id}" is not a section id the writer knows. It knows: ${knownSectionIds(extras.custom_sections).join(", ")}.`);
      return null;
    }
    if (custom.type !== "image_zone" && custom.type !== "table_and_image") {
      note(`Custom section "${id}" holds no figure (its type is ${custom.type || "not set"}), so ${what} was not placed. Use type image_zone or table_and_image.`);
      return null;
    }
    const section = customFigures(sections, custom);
    if (!section && !switchedOff(id)) missing(what, custom.title || id);
    return section ? { section, name: custom.title || id } : null;
  };
  // The Table section a table capture's `section` names: the id of an editable_table or table_and_image custom section, else the
  // heading of a Table the document holds, whatever its case.
  const tableSection = (capture) => {
    const id = tableId(capture);
    if (!id) {
      note('A tables[] entry has no "section", so it was not placed. Name its section by id or heading (docs/write-sprint.md).');
      return null;
    }
    const what = `the ${id} table`;
    const custom = list(extras.custom_sections).find((each) => each?.id === id);
    if (custom) {
      if (!TABLE_TYPES.includes(custom.type)) {
        note(`Custom section "${id}" holds no table (its type is ${custom.type || "not set"}), so ${what} was not placed. Use type ${TABLE_TYPES.join(" or ")}.`);
        return null;
      }
      const section = customTable(sections, custom);
      if (!section && !switchedOff(id)) missing(what, custom.title || id);
      return section ? { section, name: custom.title || id } : null;
    }
    if (Object.hasOwn(kind === "review" ? FORECAST_IDS : REVIEW_IDS, id)) {
      note(`tables[].section "${id}" names a section of the ${kind === "review" ? "forecast" : "review"}, so ${what} was not placed in this ${kind}.`);
      return null;
    }
    const section = sections.find((each) => each._template === "table" && String(each.heading ?? "").trim().toLowerCase() === id.toLowerCase());
    if (section) return { section, name: section.heading };
    if (!switchedOff(id)) {
      const known = list(extras.custom_sections).filter((each) => TABLE_TYPES.includes(each?.type) && each.id).map((each) => each.id);
      note(`tables[].section "${id}" is not the id of an editable_table or table_and_image section, and this ${kind} holds no Table with that heading, so ${what} was not placed.${known.length ? ` The ids are: ${known.join(", ")}.` : ""}`);
    }
    return null;
  };
  const part = (kind === "review" ? extras.review : extras.forecast) ?? {};
  const setItems = (section, items) => {
    if (section && items?.length && (!onlyEmpty || !section.items?.length)) section.items = items;
  };
  const setText = (target, key, value) => {
    if (target && value && (!onlyEmpty || blank(target[key]))) target[key] = value;
  };

  const backlog = firstBacklog({ sections });
  setText(backlog, "note", part.backlogNote);
  setText(backlog, "netChange", part.netChange);

  if (kind === "review") {
    const velocity = find(H.velocity, "velocity");
    if (velocity) {
      if (onlyEmpty && velocity.items?.length) {
        const current = velocity.items.find((row) => row?.isCurrent);
        for (const key of ["committed", "delivered", "workingDays"]) if (current && current[key] == null && computed.current[key] != null) current[key] = computed.current[key];
      } else {
        velocity.items = velocityRows(part, computed, computed.sprint);
      }
      if (part.averageVelocity != null && (!onlyEmpty || velocity.averageVelocity == null)) velocity.averageVelocity = toNumber(part.averageVelocity);
      if (part.pointsPerDay != null && (!onlyEmpty || velocity.pointsPerDay == null)) velocity.pointsPerDay = toNumber(part.pointsPerDay);
    } else if (list(part.velocity).length) {
      placed("the velocity rows", H.velocity, "velocity");
    }

    const given = aiRowsFrom(part.aiTools);
    const tools = find(H.aiTools, "aiTools");
    if (tools) {
      setItems(tools, given.length ? given : computed.aiTools);
      // Rows people already have keep what they typed, so a percent Claude learned later only fills a blank one.
      for (const row of given) {
        const existing = (tools.items ?? []).find((item) => item?.member?.toLowerCase() === row.member.toLowerCase());
        if (existing && existing.planUsed == null && row.planUsed !== undefined) existing.planUsed = row.planUsed;
      }
      setText(tools, "caption", markdownFrom(part.aiToolsCaption, "review.aiToolsCaption"));
    } else if (given.length) {
      placed("the AI tool rows", H.aiTools, "aiTools");
    }

    // Average velocity comes from the past Sprints written above when Claude did not send one.
    const past = (velocity?.items ?? []).filter((row) => row && !row.isCurrent && row.delivered != null).map((row) => row.delivered);
    const average = toNumber(part.averageVelocity) ?? velocity?.averageVelocity ?? mean(past);
    const values = new Map(Object.entries({ ...computed.snapshot, ...(average != null ? { "avg velocity": average } : {}) }).filter(([, value]) => value != null));
    const explicit = Object.entries(part.snapshot ?? {}).filter(([, value]) => value != null && value !== "");
    for (const [given, value] of explicit) values.set(snapshotKey(given), value);
    const snapshot = snapshotSection(sections);
    if (!snapshot) {
      if (explicit.length) placed("the snapshot values", H.snapshot, "cards");
    } else {
      const fresh = !snapshot.items?.length;
      const labels = cardLabels(computed.sprint);
      const explicitKeys = new Set(explicit.map(([given]) => snapshotKey(given)));
      for (const [given] of explicit) {
        if (!(snapshotKey(given) in labels)) note(`review.snapshot["${given}"] is not one of the starter's cards, so it is written to a card with that label. The starter's cards are ${Object.keys(CARD_IDS).join(", ")}.`);
      }
      snapshot.items = snapshot.items ?? [];
      const present = new Set();
      for (const card of snapshot.items) {
        const key = cardKey(card.label);
        present.add(key);
        if (values.has(key) && (!onlyEmpty || blank(card.value))) card.value = cardValue(values.get(key));
      }
      // Cards the team deleted stay deleted; only a new section or an explicit extra adds one.
      for (const [key, value] of values) {
        if (present.has(key) || !(fresh || explicitKeys.has(key))) continue;
        const label = labels[key] ?? explicit.find(([given]) => snapshotKey(given) === key)?.[0] ?? key;
        snapshot.items.push({ label, value: cardValue(value) });
      }
    }
  } else {
    const team = teamFrom(part.team);
    setItems(placed("the team cards", H.team, "team"), team.length ? team : computed.team);
  }

  for (const capture of extras.figures ?? []) {
    if (!capture?.image) continue;
    const target = capture.in ?? "review";
    if (target !== "both" && target !== kind) continue;
    const found = figureSection(capture);
    if (found) placeFigure(found.section, capture, found.name);
  }

  for (const capture of list(extras.tables)) {
    if (!isObject(capture)) {
      note("tables[] takes one object per table, so an entry that is not one was left out.");
      continue;
    }
    const target = capture.in ?? "review";
    if (target !== "both" && target !== kind) continue;
    const table = tableFrom(capture);
    const found = table && tableSection(capture);
    if (!found) continue;
    const carried = list(carriedFrom).find((each) => each?._template === found.section._template && each?.heading === found.section.heading);
    placeTable(found.section, table, found.name, { onlyEmpty, carried });
  }
  return sections;
}
