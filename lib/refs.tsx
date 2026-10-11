import React from "react";
import { A } from "../components/email/primitives";
import { link } from "../components/email/theme";

// "web#42" links into the team's GitHub owner; "acme/web#42" names its owner.
const ISSUE_REF = /\b(?:([\w.-]+)\/)?([\w.-]+)#(\d+)\b/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

export function linkifyRefs(text: string, githubOwner?: string | null, keyPrefix = "") {
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  for (const match of text.matchAll(ISSUE_REF)) {
    const [ref, owner = githubOwner, repo, number] = match;
    if (!owner) continue;
    parts.push(text.slice(cursor, match.index));
    parts.push(
      <a key={`${keyPrefix}${match.index}-${ref}`} href={`https://github.com/${owner}/${repo}/issues/${number}`} style={link}>
        {ref}
      </a>
    );
    cursor = (match.index ?? 0) + ref.length;
  }
  parts.push(text.slice(cursor));

  return parts;
}

/** Issue references plus [label](https://...) links. */
export function linkify(text: string, githubOwner?: string | null) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const [whole, label, href] = match;
    parts.push(...linkifyRefs(text.slice(cursor, match.index), githubOwner, `${cursor}:`));
    parts.push(
      <A key={`link-${match.index}`} href={href}>
        {label}
      </A>
    );
    cursor = (match.index ?? 0) + whole.length;
  }
  parts.push(...linkifyRefs(text.slice(cursor), githubOwner, `${cursor}:`));

  return parts;
}

/** What the backlog ID column shows: a typed ID, else one read from the link, else nothing. */
export function itemId(item: { id?: string | null; url?: string | null }) {
  if (item.id?.trim()) return item.id.trim();
  const url = item.url?.trim();
  if (!url) return null;
  const github = url.match(/github\.com\/[^/]+\/([^/]+)\/(?:issues|pull)\/(\d+)/);
  if (github) return `${github[1].replace(/^SSW\./, "")}#${github[2]}`;
  const numeric = url
    .split(/[?#]/)[0]
    .split("/")
    .reverse()
    .find((segment) => /^\d+$/.test(segment));
  return numeric ? `#${numeric}` : url;
}
