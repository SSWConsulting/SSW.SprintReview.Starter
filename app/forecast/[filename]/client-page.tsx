"use client";
import React from "react";
import { useTina } from "tinacms/dist/react";
import type { SprintForecastQuery } from "../../../tina/__generated__/types";
import { Sheet } from "../../../components/email/primitives";
import { applyColours } from "../../../components/email/theme";
import { References } from "../../../components/sprint/closing";
import { Details } from "../../../components/sprint/details";
import { Goals, Intro } from "../../../components/sprint/goals";
import { Footer, Masthead, Signature, SprintActions, SprintFooterLinks } from "../../../components/sprint/sprint-frame";
import { detailsHook } from "../../../components/sprint/section-kit";
import { type FixedBlock, FixedSubsections, Sections, TopCallouts, fixedBlock, splitGroups } from "../../../components/sprint/sections";
import type { Settings } from "../../../lib/settings";
import type { SiblingLink } from "../../../lib/sibling";
import { backlogOf, backlogPoints } from "../../../lib/sections";

interface ClientPageProps {
  query: string;
  variables: { relativePath: string };
  data: SprintForecastQuery;
  settings: Settings;
  sibling: SiblingLink;
}

export default function SprintForecastPage(props: ClientPageProps) {
  const { data } = useTina({
    query: props.query,
    variables: props.variables,
    data: props.data,
  });

  const { settings } = props;
  applyColours(settings);
  const forecast = data.sprintForecast;
  const committedPoints = backlogPoints(backlogOf(forecast.sections)?.items ?? []);
  // A document may carry its own Sprint Details or References section; that one wins once its body has content.
  // A blank one is left off the list, and its FROM CALL note draws under the fixed block with the group's own.
  const sections = forecast.sections;
  const detailsBlock = fixedBlock(sections, "Sprint Details", { text: forecast.details?.fromCall, tinaField: detailsHook(forecast, "fromCall") });
  const referencesBlock = fixedBlock(sections, "References");
  const fixed = [detailsBlock, referencesBlock];
  const { top, rest } = splitGroups(sections, fixed);
  const under = (block: FixedBlock) => (
    <FixedSubsections block={block} fixed={fixed} kind="forecast" githubOwner={settings.githubOwner} sprintNumber={forecast.number} />
  );

  return (
    <div className="review">
      <SprintActions
        doc={forecast}
        sibling={props.sibling}
        defaultSubject={`${settings.teamName} - Sprint ${forecast.number} Forecast`}
      />

      <div className="sheet-host">
        <Sheet after={<Signature signature={settings.signature} />}>
          <Masthead doc={forecast} settings={settings} title={`${settings.teamName} - Sprint ${forecast.number} Forecast`} />
          <Intro doc={forecast} />
          <TopCallouts groups={top} fixed={fixed} kind="forecast" githubOwner={settings.githubOwner} sprintNumber={forecast.number} />
          <Goals doc={forecast} kind="forecast" githubOwner={settings.githubOwner} />
          {detailsBlock.section ? null : <Details doc={forecast} kind="forecast" settings={settings} committedPoints={committedPoints} notes={detailsBlock.notes} subsections={under(detailsBlock)} />}
          <Sections groups={rest} fixed={fixed} kind="forecast" githubOwner={settings.githubOwner} sprintNumber={forecast.number} />
          {referencesBlock.section ? null : <References doc={forecast} kind="forecast" settings={settings} notes={referencesBlock.notes} subsections={under(referencesBlock)} />}
          <Footer team={settings.teamName} name="Forecast" number={forecast.number} />
        </Sheet>
      </div>

      <SprintFooterLinks sibling={props.sibling} />
    </div>
  );
}
