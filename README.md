# Sprint Review starter

A Next.js and TinaCMS site for your Scrum Sprint Reviews, Retros and Forecasts. Each Sprint is a page
your team edits in Tina, and the page is also the email: **Copy for Email** puts it on the clipboard,
ready to paste into Outlook or Gmail with the layout intact.

![The Sprint 12 sample review](docs/review.png)

## Quick start

You need Node 22 or later.

```bash
npm install
npm run dev
```

- The site is at http://localhost:3000. Start with the sample Sprint 12 review.
- The editor is at http://localhost:3000/admin. In local mode, saving writes the JSON files in
  `content/` and needs no account.

## What you get

- **Settings**: team name, logo, board link, the masthead headings, the GitHub owner used for issue
  links, and the email signature (plain text, or HTML pasted from your mail client).
- **Sprint Reviews**: the masthead (dates, Product Owner, board, recording, attendees), Sprint Goals,
  your sections, and the Retrospective.
- **Sprint Forecasts**: Sprint Goals, a scope note and your sections.
- **Sections** you add, remove and reorder in the editor:

  | Section     | Use it for                                                         |
  | ----------- | ------------------------------------------------------------------ |
  | Backlog     | The Sprint's backlog, with the points closed or forecast           |
  | Figures     | Burnup, dashboards, analytics screenshots, each with a source link |
  | Deployments | Releases per product this Sprint                                   |
  | Metrics     | A number last Sprint against this Sprint, with the change coloured |
  | Progress    | Epics or milestones as closed / total, and the change in percent   |
  | List        | Highlights, R&D, risks                                             |
  | Text        | Anything else, as body text or small print                         |

  Tick **Part of the section above** to show a section with a smaller heading and a smaller gap, as
  part of the one before it. Give a figure, list or text a **Placeholder** to say what belongs there until
  someone fills it in.

Write an issue as `web#42` in a goal, list or text section and it links to
`github.com/<GitHub owner>/web/issues/42`. Write `acme/web#42` to name the owner. In a text section,
`[label](https://...)` is a link.

## Running a Sprint with it

1. **At Sprint Planning**, add a Sprint Forecast and enter the Sprint number. The file is named
   `sprint-<number>` for you. Fill in the goals and the backlog you forecast.
2. **At the Sprint Review**, add a Sprint Review with the same number. Bring the goals and backlog
   across, set each status, paste in the figures, and capture the retro live.
3. **Send it**: click Copy for Email, paste into a new email (in Outlook, choose Keep source
   formatting), and use the Subject, To and Cc buttons for the header.

The review and the forecast for the next Sprint link to each other, and the home page groups them by
meeting day.

## Make it yours

- **Colours** live in `components/email/theme.ts`, as hex values. The page around the sheet uses
  `app/globals.css`.
- **Signature**: an HTML signature is added below the email exactly as pasted, so include any space
  you want above it. A plain-text one gets the spacing for you.
- **Logo and team name** are in Settings. An SVG logo needs `width` and `height` attributes; it is
  turned into a PNG when copied, because Outlook cannot show SVG.
- **Your own section types** go in two files: the template in `tina/collections/custom-sections.ts`
  (the building blocks are in `tina/collections/fields.ts`) and its renderer, under the same name, in
  `components/sprint/custom-sections.tsx`. Keeping them there leaves the rest of the starter
  untouched, so later starter changes copy straight across.
- **Issue links** for a tracker other than GitHub are in `lib/refs.tsx`.

## Keeping the email right

Everything inside the bordered sheet is copied as-is, so it follows email rules rather than web
rules:

- Style only through the primitives in `components/email/primitives.tsx` and `text()` from the
  theme. Inline styles, px and hex only. No CSS classes inside the sheet.
- Lay out with tables, never flex or grid, and space things with cell padding. Outlook ignores margins
  on tables and padding on divs.
- No web fonts: the email cannot load one, so the page uses the same system fonts.
- No `text-transform`, and no padding, margin or `white-space` on inline elements. Copy for Email checks
  for these (`lib/outlook-safe.ts`) and says so if it finds any.
- Never set column widths by hand on a table with a header row: `Grid` sizes those from the content.
  Either way, the copy freezes the widths the page drew into the email.
- Give each list item its own `tinaField` so clicking it on the page opens that item in the editor.

`CLAUDE.md` has the full rules and a parity check that compares the copied email with the page. Run it
after changing a section, custom ones included.

## Deploying with TinaCloud

1. Push this repo to GitHub and create a project for it at https://app.tina.io.
2. Copy `.env.example` to `.env` and fill in `NEXT_PUBLIC_TINA_CLIENT_ID` and `TINA_TOKEN` from that
   project. Set `NEXT_PUBLIC_TINA_BRANCH` to your content branch, or delete that line so your host's
   branch variable is used. Set the same variables wherever you host the site.
3. Deploy with `npm run build` (Vercel works out of the box). Editors then sign in at `/admin` and
   their saves are committed to the repo.

`npm run build-local` builds without TinaCloud. CI uses it to check pull requests.
