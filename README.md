# SSW Sprint Review starter

A Next.js and TinaCMS site for SSW's Scrum Sprint Reviews, Retros and Forecasts. Each Sprint is a page
your team edits in Tina, and the page is also the email: **Copy for Email** puts it on the clipboard,
ready to paste into Outlook or Gmail with the layout intact.

The page has the layout and design of the Sprint emails the `prepare-sprint-review` skill drafts (the
ssw-scrum plugin in SSW.AISkills): the dark masthead with the SSW logo, red rules under each heading,
square status badges, and the same sections in the same order. It was made from
https://github.com/tinacms/sprint-review-starter and keeps all of its functionality.

![The Sprint 12 sample review](docs/review.png)

## Quick start

You need Node 22 or later.

```bash
npm install
npm run dev
```

- The site is at http://localhost:3000. Start with the sample Sprint 12 review and Sprint 13 forecast.
- The editor is at http://localhost:3000/admin. In local mode, saving writes the JSON files in
  `content/` and needs no account.

## What you get

- **Settings**: team name, the white SSW logo for the masthead, the accent and masthead colours (SSW red and dark grey until a team picks its own), the Project Portal link, the two row
  headings, the GitHub owner used for issue links, and the email signature (plain text, or HTML pasted
  from your mail client).
- **Sprint Reviews** and **Sprint Forecasts**: one page per Sprint, named `sprint-<number>`.

A **review** is these parts, in this order:

| Part                     | Where it comes from                                                       |
| ------------------------ | ------------------------------------------------------------------------- |
| Masthead                 | Settings (team, logo, colours) and the Sprint number and dates            |
| Call notes (optional)    | Any Call notes you tick **Show above Sprint Goals** on, in list order     |
| Sprint Goals             | The goals you list, each with its outcome and an optional FROM CALL note  |
| Sprint Details           | Sprint, duration, project, Project Portal, Product Owner, attendees, recording, and an optional FROM CALL note, all edited in the Sprint Details group |
| Your sections            | Added, removed and reordered in the editor (below)                        |
| Sprint Retrospective     | What went well, what didn't, improvements, and an optional FROM CALL note |
| References               | The SSW rule, the Project Portal, and any links you add                   |
| Footer                   | Team, Sprint, the date it was generated and the site version              |

A **forecast** opens with a greeting and the quoted Scope line instead of the masthead facts, then any
Call notes shown above the goals, the goals, the details (with public holidays, capacity, committed points and the review date), your
sections, the references and the footer.

A new review starts with Internal Hours, Sprint Backlog, Recent Velocity, R&D, AI Tool Usage, AI Stats
and Overall Project Snapshot. A new forecast starts with The Team, Sprint Backlog and AI Stats.

**Sections** you add, remove and reorder in the editor:

| Section          | Use it for                                                                            |
| ---------------- | ------------------------------------------------------------------------------------- |
| Backlog          | The Sprint's backlog: ID, title, assignee, status badge (nine statuses), effort, BONUS, MOVED TO and CARRY OVER tags, and the stats line |
| Figures          | Internal hours, AI stats, dashboards and screenshots, with titles, captions, links and lists, in one editor |
| Recent Velocity  | Committed against delivered for the last Sprints, with the current one highlighted    |
| AI Tool Usage    | Who uses which AI tools and how much of their plan they used                          |
| Cards            | Big numbers, four to a row (the Overall Project Snapshot)                             |
| The Team         | Avatar, GitHub handle and availability, with unavailable people struck through        |
| Deployments      | Releases per product this Sprint                                                      |
| Metrics          | A number last Sprint against this Sprint, with the change coloured                    |
| Progress         | Epics or milestones as closed / total, and the change in percent                      |
| List             | Highlights, R&D, risks                                                                |
| Text             | Anything else, as body text or small print, with bold, italic, links and lists        |
| Table            | A grid of your own: column headings, rows of cells and a Table: caption               |
| Call notes       | Notes from the meeting in the yellow FROM CALL box, such as the backlog changes from Planning |
| Hours worked     | Each team's hours this Sprint against last Sprint's, with its screenshot or figures under the line |
| AI Tools         | A table of person, tools, utilization at last reset and utilization today, for a team that tracks each person's tools |
| ADR changes      | A table of the architecture decision records added or changed this Sprint, with their PRs |

Tick **Part of the section above** to show a section with a smaller heading, as part of the one before
it. Give a figure, list or text a **Placeholder** to say what belongs there until someone fills it in.

Every section has a **From the call** box, as do Sprint Details and the retro. Call notes is the one
exception, because it is that box already. What you type there is drawn as a yellow FROM CALL note under
the content. A section holding only that note still counts as filled, so its heading stays in the email.

### Finding your way around the editor

The document form is short: the Sprint number, **Sprint Details**, **Sprint Goals**, **Sections**, the retrospective,
**More references** and the **Email header**, in that order.

- **Sprint Details** is one group that holds the dates, working days, public holidays, duration note, Product Owner,
  attendees, recording link and length and its FROM CALL note (and a forecast's capacity and Sprint Review date). Click any
  row in the page's Sprint Details table, or the Sprint dates under the title, and the group opens with that field
  focused. Attendees are one text field: type the names separated by commas.
- Clicking a goal or a section on the page opens that one item. To reorder or delete goals and sections, click the
  Sprint's name in the breadcrumb at the top of the form (`sprint-12`). It goes back to the document form, where the Goals and
  Sections lists sit near the top with a drag handle, an edit pencil and a bin on each row.

### Tables and call notes

A **Table** is column headings, rows and a caption. Leave the column headings empty for a table with no
header row, such as key and value facts. Each row is a list of cells, one per column, left to right. A row
with fewer cells than columns gets empty ones, and cells past the last column are left out when there is a
header row. Write `web#42` or `[text](https://...)` in a cell and it links. The email adds `Table:` in front
of the caption. A table with no text in any cell is left out of the email.

A **Call notes** block is the yellow FROM CALL box at full width, for notes from the meeting such as
Backlog Changes from Sprint 14 Planning. Its body takes bold, italic, links, bulleted and numbered lists and
one heading level, which is drawn as a bold line inside the box (New PBIs, Closed on the call). **Box label**
changes the small label in the corner, which reads FROM CALL when it is blank. A blank **Heading** draws no
heading. Tick **Show above Sprint Goals** to draw the block between the masthead and the goals instead of
in its place in the list (after the greeting on a forecast). Several blocks keep their list order, and a
section ticked **Part of the section above** after one is drawn under it. A block with no body is left out
of the email.

Write an issue as `web#42` in a goal, list or text section and it links to
`github.com/<GitHub owner>/web/issues/42`. Write `acme/web#42` to name the owner. `[label](https://...)`
is a link in a goal or list; a text section has a link button instead (see below).

In AI Tool Usage, enter each person's **Plan used** as a percent of their AI plan this Sprint, 0 to 100.
The table shows it as a dot and the number: 🟢 75 and up, 🟡 50 to 74, 🔴 below 50. A row with no percent keeps
the Hitting limits answer it was saved with, so a document from before this field renders as it did until
someone types a percent.

### Formatting the retro, the captions and the text

The three retro columns, the AI Tool Usage and Table captions, each person's AI tools, the Sprint Details attendees (bold, italic and link only) and the
body of a Text or Call notes section are rich text. Click one and its editor opens with a small toolbar: bold, italic, link, bulleted list and numbered list. A
caption has no bold button, because the template sets every caption in bold already. A Text section you
saved earlier as plain text opens in the same editor, with its links and paragraphs as they were. Shift+Enter starts a new line inside a paragraph
or list item. Headings, quotes, code, images and tables are not offered, because the email cannot carry
them, and anything of that kind pasted in is shown as plain text. Call notes is the one exception: it offers a
single heading level, drawn as a bold line.

Each of these fields is saved in the Sprint's JSON file as markdown, so the file still reads and diffs
well:

```json
"wentWell": "* Priya: **password reset** shipped early\n* Jordan: pairing fixed the checkout bug\n"
```

An emptied field is saved as `""`. The page then shows its placeholder, and the copied email leaves the
column or caption out.

### Figures

A Figures section is one rich-text editor, so a screenshot, its title, its caption and a note about it sit
where you put them. The toolbar adds an image button and one heading level to the usual bold, italic, link, bulleted list and
numbered list.

- **Image** opens Tina's media manager. Upload a screenshot there and it is saved in `public/uploads/`, then
  insert it. The picture sits in the template's grey frame.
- A **heading** above a picture is that figure's title, for example Claude Stats. It is drawn in the template's
  small heading style.
- The **paragraph straight under a picture** is its caption, inside the frame in the template's bold caption
  style. The email adds `Figure:` in front. A link in it is the source link.
- Any other paragraph, list or heading is drawn as text between the figures.

```json
"body": "### Claude Stats\n\n![](/uploads/sprint-12/claude-stats.svg)\n\nClaude Code usage, Sprint 12 - [Usage report](https://example.com/usage)\n"
```

An empty body shows the section's Placeholder on the page, and the copied email leaves the section out. A
section saved before this, as a list of figures that each held a title, image, caption and source, still opens
and draws. Its list shows as "Figures (old)" in the editor until `npm run migrate` moves it into the body.

### What an empty part does

The page always shows a placeholder, so people can see what to fill in. The copied email leaves out
every part with nothing in it, its heading and rule with it: a section with no items (or only blank
ones, such as a Sprint Backlog row with no title, ID or link), a Figures section with nothing in its body, a retro column, caption, Text section or Call notes block with no text, a Table with no text in any cell, a Details row with no value, the goals, the greeting. A note
beside the Copy for Email button lists what was left out, so it is never a surprise. A FROM CALL note is content: a section with a note and nothing else keeps its heading and the note, and the
page's prompt for the missing content is left out. A section you write
yourself is always copied unless you say when it is empty (`CLAUDE.md` shows how).

## Running a Sprint with it

1. **At Sprint Planning**, add a Sprint Forecast and enter the Sprint number. The file is named
   `sprint-<number>` for you. Fill in the goals, the team's availability and the backlog you forecast.
2. **At the Sprint Review**, add a Sprint Review with the same number. Bring the goals and backlog
   across, set each status and outcome, paste in the figures, and capture the retro live.
3. **Send it**: click Copy for Email, paste into a new email (in Outlook, choose Keep source
   formatting), and use the Subject, To and Cc buttons for the header.

A Sprint's end date is its last day, so a Sprint of 15 to 21 September ends on the 21st. The review and
the forecast for the next Sprint link to each other, and the home page groups them by the review day.

### With prepare-sprint-review

The `prepare-sprint-review` skill can write these pages instead of two HTML files. Choose the Tina
output for a team and the skill sets up a site from the starter, fills in Settings, and writes the
review and the next forecast from the board. You then open them at `/admin`, add what only the meeting
knows, and copy the email. `npm run write-sprint -- inspect` lists which of the sample files (`sprint-12` and
`sprint-13`) are still in place, so the skill moves exactly those aside when it sets a team up.

The skill writes the retro empty, for people to fill in at the meeting, and puts each dashboard it captures
into a Figures section as a heading, the picture and its caption. It hands the pages to the writer that ships
with this starter (below), so a site made from an older starter needs the starter's changes merged first (see
Pulling starter changes), and the skill says so.

### Writing a Sprint from a script

`npm run write-sprint` writes a review and the next forecast from two JSON files, so a script can fill in
what the board knows. The `prepare-sprint-review` skill is the caller: it fetches the board, adds its own
judgement and captures, then runs this command. The writer lives here, beside the schema it writes, so a
schema change and the writer change together.

```bash
npm run write-sprint -- --cache .sprint-data-cache.json --extras .tina-extras.json --sprint 131
npm run write-sprint -- --cache .sprint-data-cache.json --dry-run
npm run write-sprint -- inspect --json
npm run write-sprint -- settings --json
npm run write-sprint -- settings --set .settings-patch.json
npm run write-sprint -- logo --file ./logo.svg --width 96
npm run write-sprint -- statuses --board .board.json --json
npm run write-sprint -- call --sprint 131 --file .call.json
```

Run it from the site root. It runs the starter's migrations over `content/` first. It then writes review N and
forecast N+1 with last Sprint's layout carried forward, refreshes an existing review from the board until its
meeting has happened, and never replaces what people typed (a captured table's caption and headings are the one exception, with a
note). A second run with the same files changes nothing.
`--dry-run` prints the same lines and writes nothing. `inspect --json` reports the Sprints on disk, which sample
files are still in place, the saved files in an older shape, whether the newest review's meeting looks done and which
extras fields this writer reads.

Three more commands keep the caller free of the site's own names. `settings` lists the Settings fields (name, type,
whether it is required, what it means and what it holds now), and `settings --set <file or ->` merges a JSON patch
into `content/settings/settings.json`. It refuses a field it does not know or a value of the wrong type, and writes
nothing then. `null` removes a field, and `--dry-run` prints the changes without writing. `logo --file <path or URL>`
copies or downloads a logo into `public/uploads/brand/`, gives an SVG its pixel width and height from the viewBox,
and sets `logo` and `logoWidth`. `statuses` lists the nine statuses with what each does, and `--board <file or ->`
shows which one each of a board's own statuses gets. A caller learns the fields and statuses from these commands
and holds no names of its own.

After the meeting, the `process-sprint-transcript` skill runs `call`, which writes what the Review, Retro or Planning
call decided into review N and forecast N+1: attendees, goal outcomes, the forecast goals Planning chose (removing the
suggestions it did not name), backlog statuses, retro entries, snapshot cards, FROM CALL notes and Call notes blocks. `call --sprint <n>` lists what a call can write to, and `--dry-run` previews a write.

The cache, the extras, the Settings patch, the board file and the call file each carry `"format": 1`, and the writer
refuses a newer format with a message naming it.
[docs/write-sprint.md](docs/write-sprint.md) lists every field the files carry and how the format number works.
`npm run test:write` runs the writer's tests.

### Running against a team's content folder

One checkout can serve any team's Sprints from a folder outside it, such as a clone of the team's own content repo:

```bash
npm run dev:team -- --content ../team-a [--port 3000] [--tina-port 4001] [--datalayer-port 9000]
npm run migrate -- --content ../team-a
```

The folder holds the same layout as this repo's own content: `content/settings/settings.json`,
`content/sprint-review/*.json`, `content/sprint-forecast/*.json` and `public/uploads/**`. The launcher refuses a folder
without `settings.json`. The site and the editor read and save there, a picture under `/uploads/` comes from the team's
`public/uploads/` first and this repo's second, and the folder's git status shows exactly what was edited. To write
into the folder, run `node <this checkout>/scripts/write-sprint.mjs` from inside it. `npm run write-sprint` always runs
in this checkout, so it writes this repo's own content.

Run one server per checkout: two rewrite the same `tina/__generated__`, `public/admin` and `.next`. While it runs, the
launcher writes `.dev-team.json` (gitignored) naming the folder and ports, refuses to start over a running server, and
puts `tina/tina-lock.json` back on exit. Without `--content`, nothing changes.

Two more commands of the same script keep a shared checkout current. `node scripts/dev-team.mjs status --json` prints
`{"running", "contentDir", "port", "pid", "reason"}` and exits 0. A live launcher gives its pid and web port. When only the
generated GraphQL port is listening from this checkout, pid is null and port is that GraphQL port. `node scripts/dev-team.mjs prepare [--content <folder>] [--since <commit>]` runs `npm ci` when
`node_modules` is missing, `package-lock.json` changed since `<commit>` or the last install did not finish, then migrates
the folder. It refuses while a dev server from the checkout runs, and exits 2 when the install fails and 3 when the migration does. prepare-sprint-review calls both after a
`git merge --ff-only`.

## Make it yours

- **Colours** live in `components/email/theme.ts`, as hex values. The page around the card uses the same
  hexes as custom properties in `app/globals.css`, so change both.
- **Signature**: an HTML signature is added below the email exactly as pasted, so include any space
  you want above it. A plain-text one gets the spacing for you.
- **Logo and team name** are in Settings. Use the white SSW logo, which sits on the dark masthead. An
  SVG logo needs `width` and `height` attributes; it is turned into a PNG when copied, because Outlook
  cannot show SVG.
- **Colours**: Settings has an Accent colour (the card border, heading rules, links and page buttons) and a
  Masthead colour (the band behind the title and logo, so keep it dark for a white logo). On a light band
  the title and dates turn dark. Leave both colours blank for SSW red and dark grey. The page and Copy for
  Email take the same two colours.
- **Your own section types** go in two files: the template in `tina/collections/custom-sections.ts`
  (the building blocks are in `tina/collections/fields.ts`) and its renderer, under the same name, in
  `components/sprint/custom-sections.tsx`. Keeping them there leaves the rest of the starter
  untouched, so later starter changes copy straight across. Every section already gets a From the call
  box, so a custom template does not define `fromCall` and its renderer does not draw one.
- **Issue links** for a tracker other than GitHub are in `lib/refs.tsx`. A Sprint Backlog row with a link
  and no ID shows the number from a GitHub, Azure DevOps link or the key from a Jira or Linear one
  (`ABC-123`), and the word Link for anything else. Type the ID to show something different.

## Keeping the email right

Everything inside the bordered card is copied as-is, so it follows email rules rather than web rules:

- Style only through the primitives in `components/email/primitives.tsx` and `text()` from the
  theme. Inline styles, px and hex only. No CSS classes inside the card.
- Lay out with tables, never flex or grid, and space things with cell padding. Outlook ignores margins
  on tables and padding on divs.
- No web fonts: the email cannot load one, so the page uses the same system fonts.
- No `text-transform`, and no padding, margin or `white-space` on inline elements. Copy for Email checks
  for these (`lib/outlook-safe.ts`) and says so if it finds any.
- Never set column widths by hand on a table with a header row: `Grid` sizes those from the content.
  Either way, the copy freezes the widths the page drew into the email.
- Give each list item its own `tinaField` so clicking it on the page opens that item in the editor. A
  rich-text field is one field, so it takes one `tinaField` on its wrapper.
- Draw a rich-text field with `RichText` from `components/email/rich-text.tsx`, which keeps to the
  paragraphs, lists, links, bold and italic the email can carry.

`CLAUDE.md` has the full rules, a parity check that compares the copied email with the page, and the
list of styles still to be pasted into a real Outlook. Run the check after changing a section, custom
ones included.

## Pulling starter changes

Anyone can push this repo's main, so a site made from this starter merges one commit someone has reviewed, never
`starter/main` itself, and never pulls from the starter. After a fetch, read its sha with `git rev-parse starter/main`
and show the files it changes. `CLAUDE.md` lists the ones to check and points to the full steps. Once that sha is approved, run
`git merge --no-ff <sha>`, `npm ci`, `npm run migrate` and `npm run dev`. A clean merge commits itself, so commit what the
migration changed, and `tina/tina-lock.json` if it changed, as a second commit. `npm run write-sprint` runs the same
migrations before it writes.

Some updates change the shape of what a Sprint file stores. Each of those ships a migration in
`scripts/migrations/`, and `npm run migrate` runs every one in order. A migration only touches a file still
in the older shape, so run it after every merge: a file that is already up to date is left alone, and a second
run changes nothing. It prints each file and field it changes. Add `-- --dry-run` to see that list without
writing.

| Migration             | What it changes |
| --------------------- | --------------- |
| `001-retro-rich-text` | Each retro column saved as a list becomes one bulleted list. Entries keep their words as typed, apart from `*` and `**`, which now make italic and bold. Until it runs, a column still saved as a list shows a notice on the page and is left out of the copied email. |
| `002-figures-body`    | A Figures list moves into the section's body with its titles, images, captions and source links, and the email reads the same. A section that only holds prompts becomes the section's Placeholder. |
| `003-sprint-details-group` | The Sprint Details fields (`startDate`, `endDate`, `workingDays`, `publicHolidays`, `durationLabel`, `productOwner`, `attendees`, `recordingUrl`, `recordingMinutes`, `detailsFromCall` as `fromCall`, and a forecast's `capacity` and `reviewDate`) move from the top of the file into one `details` group, and an `attendees` list becomes one line of text, names joined by commas. Until it runs, the Sprint Details rows, the masthead dates and the forecast greeting show empty, and the Duration row says to run it. A field that both the top level and `details` hold with different values is left as it is and listed: the page shows the one in `details`, and the old one is deleted by hand. |

A Figures list moves only when every figure in the section has its image. A figure still waiting for its
picture, with a caption or source already typed in, would start showing in the email as text with no picture,
so the section stays as it is and the output says which figure to finish. Run `npm run migrate` again once it
has its picture.

## Deploying with TinaCloud

1. Push this repo to GitHub and create a project for it at https://app.tina.io.
2. Copy `.env.example` to `.env` and fill in `NEXT_PUBLIC_TINA_CLIENT_ID` and `TINA_TOKEN` from that
   project. Set `NEXT_PUBLIC_TINA_BRANCH` to your content branch, or delete that line so your host's
   branch variable is used. Set the same variables wherever you host the site.
3. Deploy with `npm run build` (Vercel works out of the box). Editors then sign in at `/admin` and
   their saves are committed to the repo.

Copy for Email reads pictures from the TinaCloud media store through the site's own `/tina-media` path, because the
store sends no CORS headers. A host that serves only static files has no such path, and those pictures stay links in
the copied email.

`npm run build-local` builds without TinaCloud. CI uses it to check pull requests.
