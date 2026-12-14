# SSW sprint review site

SSW's own Next.js and TinaCMS site for Sprint Reviews, Retros and Forecasts, in the layout and design
of the email the `prepare-sprint-review` skill (ssw-scrum plugin, SSW.AISkills) drafts. It was made
from https://github.com/tinacms/sprint-review-starter and keeps all of its functionality. `README.md`
covers running it and using the editor. This file holds the rules for changing its code. A team keeps
its own notes in `.claude/CLAUDE.md`, which the starter never ships.

The look comes from `templates/review-retro-interactive.html` and `templates/forecast-interactive.html`
in that skill. Where the templates and a real email disagree, the template wins. When a template
changes, change `components/email/theme.ts` and the primitives to match, and run the checks below.

## Where a change goes

- A team's changes go in the files its site owns. A team served from a content folder (by `dev:team`, or as a TinaCloud
  content repo) owns only that folder: `content/`, `public/uploads/` and `.claude/CLAUDE.md`. A team sets its accent and masthead
  colours in Settings (`accentColour`, `bandColour`), which `palette()` in `components/email/theme.ts` turns into the page's and the
  email's colours, with the SSW ones as the default. A change to any other colour or to the custom section types reaches every
  team. A standalone site, a team's own copy of this repo, also owns `tina/collections/custom-sections.ts`,
  `components/sprint/custom-sections.tsx` and the other colours in `components/email/theme.ts`. Everything else is starter code. Fix it in this repo
  (https://github.com/SSWConsulting/SSW.SprintReview.Starter), so every team gets the fix.
- The `tinacms` remote (tinacms/sprint-review-starter) is for reference only. A merge from it conflicts
  in the email files, so take a functional fix from it by cherry-pick.
- After a schema change, such as a new custom section, run `npm run dev` once and commit
  `tina/tina-lock.json` with it. The TinaCloud build fails its schema check without it.
- `npm run dev:team -- --content <folder>` (`scripts/dev-team.mjs`) serves a team's content folder from this checkout
  through the `SPRINT_CONTENT_*` variables read by `tina/config.ts` and `next.config.js`, and `/uploads` is served by
  `app/team-uploads`. Run `npm run test:team` after changing any of them.
- `node scripts/dev-team.mjs status --json` and `prepare` are called by prepare-sprint-review (SSWConsulting/SSW.AISkills,
  `scripts/tina-site.mjs`), so changing their output or exit codes needs a matching skill change.
- While `dev:team` runs, `tina/tina-lock.json` holds the team folder's path, so never commit it then.
- An image a page shows lives under `public/uploads/`. TinaCloud serves image fields from its media
  store, which only holds that folder, so an image anywhere else 404s on a deployed site.
- The sample content is `content/sprint-review/sprint-12.json` and `content/sprint-forecast/sprint-13.json`.
  `write-sprint.mjs inspect` lists the ones still in place (`samples.files`), so the prepare-sprint-review skill moves
  exactly those aside when it sets a team up and holds no path of its own. It tells them apart by the Settings team name,
  the Sprint 12 recording link and a member of the Sprint 13 team (`SAMPLE_TEAM_NAME`, `SAMPLE_REVIEW` and `SAMPLE_FORECAST`
  in `scripts/write-sprint/inspect.mjs`), and a test fails when the content and those constants disagree. A new sample
  file needs its marker in `inspect.mjs`, or the skill never moves it.
- An update that changes what a saved file stores ships a migration, `scripts/migrations/<next number>-<name>.mjs`.
  It exports `collections` (the folders under `content/` it reads) and `migrate(document)`, which changes the
  document in place and returns `{ changes, left }`, the lines to print. It must leave a file already in the new
  shape untouched, because `npm run migrate` runs every migration after every merge. Never rename a published one:
  older copies of prepare-sprint-review check the names. Add its row to the table in the README's Pulling starter
  changes.
- A schema change must still accept the shape before it. TinaCloud reads each team's content repo with the schema on this
  repo's main, and a team's files only move to a new shape when its next prepare-sprint-review run migrates them and pushes.
- On main, never delete or rename a sample file under `content/`, and never change or delete an image under `public/uploads/`.
  TinaCloud applies a push to this repo's main to the same paths in every team's project, so a removed sample drops that
  team's document from its index and a changed image replaces the team's image at that path. (Traced in the tinacloud
  code on 26 Oct 2026, not tested live.)
- A change to what a Sprint file stores (a field, a block, a default layout) updates `scripts/write-sprint.mjs` and
  `scripts/write-sprint/`, its fixtures and tests, and `docs/write-sprint.md` in the same PR as the schema and the
  migration. The writer is what the prepare-sprint-review skill calls, so the skill holds no knowledge of the shape.
  A change to a field of the cache or extras files updates the contract in `docs/write-sprint.md`, and a change to what
  a field means bumps the input format (`INPUT_FORMATS` in `scripts/write-sprint/input.mjs`). Run `npm run test:write`.
- The writer also owns the Settings field names and the nine statuses, so the skill holds neither. It learns them from
  `write-sprint.mjs settings` and `write-sprint.mjs statuses`. `SETTINGS_FIELDS` in `scripts/write-sprint/settings.mjs`
  lists the fields of `tina/collections/settings.ts`, and `DETAILS` in `scripts/write-sprint/statuses.mjs` gives the label
  and meaning of each status in `STATUSES` (`scripts/write-sprint/rows.mjs`, and `tina/collections/shared.ts`). A new,
  renamed or retyped Settings field, or a new, renamed or relabelled status, updates that constant and `docs/write-sprint.md`
  in the same PR as the schema change and its `tina/tina-lock.json`. The drift tests (`settings.test.mjs`,
  `statuses.test.mjs`) read the schema from the lock and fail when it and the writer disagree. A new section template
  needs a case in `carrySections` (`scripts/write-sprint/sections.mjs`), or `sections.test.mjs` fails. A change to what
  the writer does with a status updates that status's meaning in `statuses.mjs`.
- A new field name inside any section's `items` must keep one type across all templates. GraphQL
  rejects `current` as a number in Metrics and a boolean in Velocity, which is why Velocity uses
  `isCurrent`.

## The sheet is the email

Copy for Email copies each page's bordered card into the clipboard for Outlook or Gmail. The card is
built so the page and the email cannot drift apart:

- `#sheet` is a div holding the card (a table, 900px wide with its 2px accent border inside, radius 8,
  `overflow: hidden`) and, after it, the copy-only signature. The masthead and the footer are bands that
  run edge to edge; every other part is a `Section` with `24px 32px` cell padding and a 1px hairline.
- Everything inside the card is built from `components/email/primitives.tsx` (on `react-email`) and the
  tokens in `components/email/theme.ts`: inline styles only, px and hex only, tables for layout. The
  hexes are repeated as custom properties in `app/globals.css` for the page around the card.
- No CSS class may style anything inside the card. `app/globals.css` styles only the page chrome
  (actions bar, home page), and `.sheet-host` resets the card to browser defaults so page styles cannot
  leak in. If a change seems to need a class inside the card, it needs an inline style.
- Spacing is cell padding (`Block`, `Section`), never margins on tables or padding on divs: Outlook
  ignores both.
- Every text element names its own font, size and colour through `text()`. Nothing inherits.
- No web font. The page uses the same system font stack the email gets.
- A heading is a two-row table (`H2`): the text, then an empty cell whose `border-top` is the red rule.
  Never a border on the h2, which Outlook draws thick. The 16px under the rule (`RULE_GAP`) is that
  cell's padding, so what follows it starts with no margin of its own (`Grid` top 0, the first `H3` in a
  part top 0, a list under it margin 0).
- Outlook's paste filter drops some styles, found by a real paste on 26 Sep 2026: `text-transform` and
  `text-decoration-color` everywhere, and padding, margin and `white-space` on inline elements (span,
  a). So small caps are written in capitals (`caps()`), inline spacing is non-breaking spaces (`gap()`),
  and anything boxed gets its shape from text and background, not padding. `lib/outlook-safe.ts` flags
  these, and Copy for Email reports them on the page.
- A status badge (`Badge`, `GoalBadge`) is a one-cell table with `bgcolor`, `nowrap` and padding on the
  cell, its words joined by `gap()`. Do not give that cell `width="1%"`: a percentage cell makes a
  shrink-to-fit table fill its column, so the badge stretches. The goal row's own cell holding the badge
  is `1%`, which is fine because that table is `width: 100%`.
- A chip after a title (`Chip`: BONUS, MOVED TO, CARRY OVER, NEW) is a run of text with a background and
  `gap(2)` either side. It has no padding, margin or radius, because Outlook drops padding and margin on
  a span.
- Text that must stay on one line (table headers, badges) joins its words with `gap()` and sits in a
  cell with `white-space: nowrap`. Non-breaking spaces hold in every client; `Grid` does this for every
  header.
- Columns get spare room, never an exact fit. `Grid` measures each column's narrowest width, adds 25%
  (`COLUMN_SLACK`), gives the rest to the columns that want to grow, and sets the result as percentages
  on the page. An exact fit broke in Outlook ("ESTIM / ATE"): its body sets `overflow-wrap: break-word`,
  it strips `width` attributes and `nowrap` from header cells, and it drew text about 20% wider than
  Chrome measured. The copy step then freezes every column's width into the email. Never hand-set
  column widths on a `Grid` with a header row; a header-less one (deployments, epics) keeps the fixed
  widths its count and progress cells set. `DetailsTable` spans the card with a `1%` label column for
  the same reason: sized to its longest row, that row wrapped in the copy.
- Every list item is editable on its own: table cells carry `tinaField(row, "<field>")`, string list
  items carry `tinaField(doc, "<list>", index)` (`List` takes `itemField` for this), and an item's box
  carries `tinaField(item)`. A list-level hook goes only on the empty-state placeholder, so the first
  item can be added. On a populated list it makes a click select the whole list, and for a list of
  objects Tina opens an empty input you cannot type in. A rich-text field (a retro column, a caption) is
  one field, so it takes one hook, on its wrapper; the Figures body draws separate blocks, so each carries
  the body's hook. A `Grid` header cell takes an optional `tinaField`, which a Table uses to open its
  column heading. Fixed text has no hook: the details labels, the rule links, the footer and the headings
  of the fixed parts.
- Sprint Details is one object field, `details` (`detailsField()` in `tina/collections/shared.ts`), on the review and the
  forecast. Only the Sprint number stays at the top, because it names the file. Every reader takes the rest from
  `doc.details`: the masthead dates, the forecast greeting, the home page, the details table. A Details row carries
  `detailsHook(doc, "<field>")` (`tinaField(doc.details, "<field>")`), so a click opens the group with that field
  focused; a document with no `details` saved falls back to `tinaField(doc, "details")`. The Sprint row opens the top-level
  number. `attendees` is one rich-text field, drawn as one line through `RichText` with one hook on the row. A file saved
  before the group keeps these fields at the top level, where the page cannot read them; `oldShapeFields` lets the Duration
  row say to run `npm run migrate`, but a file holding neither of its two fields (say, only a Product Owner) is not caught.
- The document form is short on purpose: Sprint number, Sprint Details, Sprint Goals, Sections, Retrospective, References,
  Email header, then any other field. Tina cannot open a list from a click (a `tinaField(doc, "goals")` hook opens a blank
  item form), so the way to the Goals and Sections lists, for reordering and deleting, is the breadcrumb: from any item
  the document crumb (the file name, `sprint-12`) goes back to the document form, which shows both lists without scrolling.
  Put a new document-level field in a group, or after Email header, so the form stays short.
- A part with nothing in it shows a placeholder on the page and is left out of the copy, heading and
  hairline with it. Two markers, written on the part's outermost element (the `Block` table, a `tr` for
  a details row): `data-copy="skip"` is a prompt or dashed box, and `data-copy="empty"` with
  `data-empty-label` is a part with no content. `EMPTY` in `components/sprint/sections.tsx` says what
  empty means for each template. A custom section is never empty unless
  `components/sprint/custom-sections.tsx` exports a test for it in `CUSTOM_EMPTY`. The copy reports what
  it left out beside the button.
- A list of items is empty when no item says anything (`hasItems` in `lib/sections.ts`). Tina saves `{}`
  for an item added and left blank, and a new review starts with snapshot cards that have labels and no
  numbers, so a backlog row needs a title, ID or link, a card a number and a team member a name or handle.
  The page keeps its placeholder in that case too.
- The retro columns, the AI Tool Usage and Table captions, the AI Tool Usage tools, the Sprint Details attendees, and the bodies of Text, Call notes and Figures sections are Tina rich-text fields. `richText()` in
  `tina/collections/fields.ts` limits the toolbar to what the email carries and sets the `markdown` parser,
  so a field is saved as a markdown string in the JSON file (`""` once emptied) and read back as a tree.
  A caption has no bold button because the template's captions are bold already. The default `mdx` parser
  rejects text such as `<T>` or `{braces}` as unreadable, so it is not used. A Text body saved as a plain
  string reads as markdown, so its `[label](url)` links and blank-line paragraphs render as before; `RichText`
  is given `githubOwner` there, so `web#42` still links, as it does in a goal or list.
- A Figures section is one rich-text field, `body` (`figuresBody()` in `tina/collections/fields.ts`), cut into parts by
  `figureParts()` in `lib/figures.ts`. The README's Figures section says how each part draws.
- A Figures section saved before the body holds a list, `items`, each with a title, image, caption, source and
  placeholder. It draws through `OldFigures` in `components/sprint/figures.tsx` while its body is empty, exactly
  as before, and the editor shows the list as "Figures (old)". `npm run migrate` moves it into the body,
  keeping the email the same, but only when every figure has its image: a figure with a caption or source and no picture
  would otherwise start showing in the email as bare text. Remove `OldFigures` and `items` once no site holds the list.
- A rich-text field is drawn only by `RichText` (`components/email/rich-text.tsx`) through `TinaMarkdown`,
  after `toBlocks()` in `lib/rich-text.ts` has cut the tree down to paragraphs, lists, links, bold, italic and
  line breaks. A heading, quote, code block, image, table or other mark that gets in by paste or shortcut
  becomes plain text, and a link that is not http, https, mailto, tel or relative loses its link. Spacing is
  a margin on each block, so there is no empty paragraph for a trailing blank line to draw.
- A rich-text field is empty when `toBlocks()` draws nothing from it (`isRichTextEmpty`), however many empty
  paragraphs the editor saved, so a field holding only a table is empty and one holding only `<br>` is not.
  A retro column still saved as a list reads as empty and says so on the page. Tina gives `children` as one
  object, not an array, when a list item holds a single raw HTML element, so read it through `kids()`.
- A document's own Sprint Details or References section replaces the fixed block of that name only once
  its body has content (`ownSection` with `isBodyEmpty`). A section of that name with an empty body is left off the list,
  so the fixed block shows alone under one heading. Its FROM CALL note (if it has one) and the subsections ticked after it draw
  under the fixed block, the note first, so they never join the section above (`blankWithNote` and `isBlankFixed` in
  `lib/sections.ts`; `fixedBlock`, `splitGroups` and `FixedSubsections` in `components/sprint/sections.tsx`; `FromCalls`). When an own section does replace the
  block, `details.fromCall`, then those notes, then those subsections draw under it, after the section's own note, whether it is a main
  section or a subsection. The notes keep their own hooks.
- The 16px between neighbouring parts that can be dropped (retro columns, figures, subsections) comes from
  `spaced()` in `components/sprint/section-kit.ts`. The first part the copy keeps has no gap above it. A
  dropped part ahead of it carries that gap on the page and takes it away when it goes.
- The FROM CALL sentence is 16px `colour.ink`, as the template's pattern inherits it.
- A FROM CALL note is a `Callout`. Its small-caps label reads FROM CALL unless `label` says otherwise, written in
  capitals and joined by `gap()`, never `text-transform`. Every section can carry one, except Call notes, which is
  that box already: `fromCall` is one string field (`fromCall()` in `tina/collections/fields.ts`, which a goal uses
  too) that `withCommonFields` adds to every other template, so no template, custom ones included, defines its own,
  and a renderer never draws one. A custom template saved with its own `fromCall` keeps it and gets no second one,
  because Tina rejects a duplicate field name. Every note is drawn by `FromCall` (`components/sprint/from-call.tsx`),
  which draws nothing for a blank or whitespace-only note: the section list, Sprint Details, the retro and a goal all
  use it.
  `SectionGroups` in `components/sprint/sections.tsx` draws a section's note once, 12px under the content, with
  `tinaField(section, "fromCall")` on the box. The fixed parts keep theirs in `details.fromCall` (Sprint Details) and
  `retro.fromCall`, and a goal keeps its own. `isEmpty` is true only for a section with an empty body and no note
  (`isBodyEmpty` tests the body alone), so a section holding only a note keeps its heading and the page-only prompt
  above it is not copied.
- A Table section is `columns` (header labels) and `tableRows`, each row a list of string `cells`. It never uses
  `items`, whose shapes already differ between templates. `components/sprint/table.tsx` draws it through `Grid`.
- Hours worked (`hours`), AI Tools (`teamAiTools`) and ADR changes (`adrs`) are the TinaCMS team's templates. A site that
  declares a template of one of these names fails to build, because Tina rejects two templates with one name ("Templates
  must have unique names"). Such a site deletes its own copy, and its renderer, when it merges.
- The masthead title and dates are `<span data-raster ...>` and the logo has `data-raster-bg`. Copy for
  Email redraws them as PNGs with the band colour baked in, because Outlook Web recolours text on a dark
  band and flattens a transparent PNG against white.
- `lib/copy-for-email.ts` strips editing hooks, leaves out the empty parts, freezes column widths,
  redraws the masthead text and embeds images. It reads three things off the page: column widths, the
  box of each `[data-raster]` span and where the browser broke each title line. All are read with the sheet at its full 900px (`atEmailWidth`),
  whatever the window width, so a narrow window or a zoomed page cannot bake a wrapped title into the
  email. It never reads styles, so do not add style fix-ups there. Fix the primitive instead.
  Each title line is drawn where the browser broke it (after a hyphen too) and squeezed to the width the browser gave it, because the canvas
  measures some system fonts wider than the page (a 471px title measured 524px on macOS), which cropped the end of it.
- An image is embedded as a data URI. A logo on the band, and any SVG, is redrawn as a PNG; one from
  another origin is fetched first, because drawing it directly taints the canvas. Any other image goes by the
  type it is fetched as: PNG, JPEG and GIF are embedded as they are, and anything else (WebP, AVIF, BMP) is
  redrawn as a PNG no wider than twice its displayed width and no bigger than its own pixels, since only
  those three are known to show in Outlook. A URL that is not an image, that answers with an error, or that
  sends no CORS headers stays linked. assets.tina.io sent none on 22 Oct 2026, so `readable()` in
  `lib/copy-for-email.ts` fetches the TinaCloud media store's pictures through this site's own `/tina-media/`
  (`app/tina-media/[...path]/route.ts`). That route serves from the site's origin, so it answers only for this
  project's client id (`NEXT_PUBLIC_TINA_CLIENT_ID`, set wherever the site is hosted), only for a path inside that
  project's folder (the media host decodes `%2F` and resolves dot segments, so a slash or a dot segment would leave
  it), only for images, and with a CSP that stops an uploaded SVG or HTML from running there. `npm run test:media`
  holds all four. A host that serves only static files has no route, and those pictures stay linked. Delete the
  route and `readable()` once the media host sends CORS headers.

## Check the email after every change

After any change to a page, a section renderer (custom ones included), a primitive, the theme or the copy code, run
the checks in `docs/email-checks.md`. A style property the sheet has not used before also needs a real paste into a
fresh Outlook web draft with Keep source formatting; add anything it drops to `lib/outlook-safe.ts`.

## Pulling starter changes

Anyone can push this repo's main, so a site made from this starter merges one reviewed commit, never `starter/main`
itself, and never runs `git pull` from the starter. Before the merge, show the person every path
`git diff --raw --no-renames --ignore-submodules=none "$(git merge-base HEAD <sha>)" <sha>` lists outside `content/`
(`public/` counts, because the dev server serves it beside `/admin`), plus every agent file, `HEAD` file and link. The
README has the merge steps, and the prepare-sprint-review skill's tina-site.md, "Update a site from the starter", has
the full ones.
