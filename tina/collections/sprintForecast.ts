import type { Collection } from "tinacms";
import { fromCall } from "./fields";
import { GOAL_STATUSES, detailsField, emailField, numberField, oldStartDateField, referencesField, sectionsField, sprintFilename } from "./shared";

const sprintForecast: Collection = {
  label: "Sprint Forecasts",
  name: "sprintForecast",
  path: "content/sprint-forecast",
  format: "json",
  defaultItem: () => ({
    details: { workingDays: 5 },
    sections: [
      { _template: "team", heading: "The Team" },
      { _template: "backlog", heading: "Sprint Backlog" },
      { _template: "figures", heading: "AI Stats", placeholder: "Paste the Claude Stats and Copilot Stats screenshots in the editor" },
    ],
  }),
  fields: [
    numberField,
    detailsField({ kind: "forecast" }),
    {
      type: "object",
      name: "goals",
      label: "Sprint Goals",
      list: true,
      fields: [
        { type: "string", name: "status", label: "Outcome", description: "Left blank, it reads as suggested", options: GOAL_STATUSES },
        { type: "string", name: "title", label: "Title", description: "Shown in bold before the goal" },
        { type: "string", name: "text", label: "Goal", ui: { component: "textarea" } },
        fromCall("A yellow FROM CALL note under the goal"),
      ],
      ui: { itemProps: (item) => ({ label: item?.title || item?.text }) },
    },
    sectionsField({ kind: "forecast" }),
    referencesField,
    emailField,
    {
      type: "string",
      name: "scopeNote",
      label: "Intro quote",
      description: "The quoted line under the greeting. Left blank, SSW's standard wording is used",
      ui: { component: "textarea" },
    },
    oldStartDateField,
  ],
  ui: {
    filename: sprintFilename,
    router: ({ document }) => `/forecast/${document._sys.filename}`,
  },
};

export default sprintForecast;
