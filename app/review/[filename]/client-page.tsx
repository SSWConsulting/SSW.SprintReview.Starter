"use client";
import React from "react";
import { useTina } from "tinacms/dist/react";
import type { SprintReviewQuery } from "../../../tina/__generated__/types";
import { Sheet } from "../../../components/email/primitives";
import { applyColours } from "../../../components/email/theme";
import { RetroSection, References } from "../../../components/sprint/closing";
import { Details } from "../../../components/sprint/details";
import { Goals } from "../../../components/sprint/goals";
import { Footer, Masthead, Signature, SprintActions, SprintFooterLinks } from "../../../components/sprint/sprint-frame";
import { detailsHook } from "../../../components/sprint/section-kit";
import { type FixedBlock, FixedSubsections, Sections, TopCallouts, fixedBlock, splitGroups } from "../../../components/sprint/sections";
import type { Settings } from "../../../lib/settings";
import type { SiblingLink } from "../../../lib/sibling";

interface ClientPageProps {
  query: string;
  variables: { relativePath: string };
  data: SprintReviewQuery;
  settings: Settings;
  sibling: SiblingLink;
}

export default function SprintReviewPage(props: ClientPageProps) {
  const { data } = useTina({
    query: props.query,
    variables: props.variables,
    data: props.data,
  });

  const { settings } = props;
  applyColours(settings);
  const review = data.sprintReview;
  // A document may carry its own Sprint Details or References section; that one wins once its body has content.
  // A blank one is left off the list, and its FROM CALL note draws under the fixed block with the group's own.
  const sections = review.sections;
  const detailsBlock = fixedBlock(sections, "Sprint Details", { text: review.details?.fromCall, tinaField: detailsHook(review, "fromCall") });
  const referencesBlock = fixedBlock(sections, "References");
  const fixed = [detailsBlock, referencesBlock];
  const { top, rest } = splitGroups(sections, fixed);
  const under = (block: FixedBlock) => (
    <FixedSubsections block={block} fixed={fixed} kind="review" githubOwner={settings.githubOwner} sprintNumber={review.number} />
  );

  return (
    <div className="review">
      <SprintActions
        doc={review}
        sibling={props.sibling}
        defaultSubject={`${settings.teamName} - Sprint ${review.number} Review + Retro`}
      />

      <div className="sheet-host">
        <Sheet after={<Signature signature={settings.signature} />}>
          <Masthead doc={review} settings={settings} title={`${settings.teamName} - Sprint ${review.number} Review + Retro`} />
          <TopCallouts groups={top} fixed={fixed} kind="review" githubOwner={settings.githubOwner} sprintNumber={review.number} />
          <Goals doc={review} kind="review" githubOwner={settings.githubOwner} />
          {detailsBlock.section ? null : <Details doc={review} kind="review" settings={settings} committedPoints={0} notes={detailsBlock.notes} subsections={under(detailsBlock)} />}
          <Sections groups={rest} fixed={fixed} kind="review" githubOwner={settings.githubOwner} sprintNumber={review.number} />
          <RetroSection doc={review} githubOwner={settings.githubOwner} />
          {referencesBlock.section ? null : <References doc={review} kind="review" settings={settings} notes={referencesBlock.notes} subsections={under(referencesBlock)} />}
          <Footer team={settings.teamName} name="Review + Retro" number={review.number} />
        </Sheet>
      </div>

      <SprintFooterLinks sibling={props.sibling} />
    </div>
  );
}
