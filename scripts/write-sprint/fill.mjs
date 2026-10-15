// Writes a run's extras (the judgement and the captures) into the sections they belong to, found by heading.

import { blank, list, mean, note, toNumber } from "./common.mjs";
import { aiRowsFrom, teamFrom, velocityRowsFrom } from "./extras.mjs";
import { placeFigure } from "./figures.mjs";
import { markdownFrom } from "./markdown.mjs";
import { firstBacklog } from "./rows.mjs";
import { FORECAST_IDS, H, REVIEW_IDS, cardKey, cardLabels, cardValue } from "./sections.mjs";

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

// Writes this run's extras (Claude's judgement and the captures) into sections found by heading. On a
// document that already exists, onlyEmpty keeps anything people have typed and fills only blank slots.
export function fill(sections, extras, kind, computed, { onlyEmpty = false } = {}) {
  const find = (heading, template) => sections.find((section) => section.heading === heading && (!template || section._template === template));
  // A section the profile switched off, or --simple left out, is missing on purpose.
  const ids = kind === "review" ? REVIEW_IDS : FORECAST_IDS;
  const off = new Set(Object.entries(ids).filter(([id]) => extras.simple && kind === "review" ? true : extras.sections?.[id] === false).map(([, heading]) => heading));
  const placed = (what, heading, template) => {
    const section = find(heading, template);
    if (!section && !off.has(heading)) note(`There is no "${heading}" section in this ${kind}, so ${what} was not placed. Add the section in Tina if you want it.`);
    return section;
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
    for (const [label, value] of explicit) values.set(cardKey(label), value);
    const snapshot = find(H.snapshot, "cards");
    if (!snapshot) {
      if (explicit.length) placed("the snapshot values", H.snapshot, "cards");
    } else {
      const fresh = !snapshot.items?.length;
      const labels = cardLabels(computed.sprint);
      const explicitKeys = new Set(explicit.map(([label]) => cardKey(label)));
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
        const label = labels[key] ?? explicit.find(([given]) => cardKey(given) === key)?.[0] ?? key;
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
    const section = placed(`the ${capture.heading} capture`, capture.heading, "figures");
    if (section) placeFigure(section, capture);
  }
  return sections;
}
