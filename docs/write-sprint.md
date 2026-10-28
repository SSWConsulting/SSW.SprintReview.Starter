# Writing a Sprint from a script

`npm run write-sprint` writes a Sprint's review and the next Sprint's forecast into this site, from two JSON files
a script hands it. The `prepare-sprint-review` skill (ssw-scrum plugin, SSW.AISkills) is the caller today. It
fetches the board, adds its own judgement, and runs this writer. Any other script can do the same.

The code that knows the shape of a Sprint file lives here, beside the Tina schema it writes. The two JSON files
are the interface between the caller and the starter, and this page is their contract.

The writer also owns the Settings fields and the list of statuses. A caller learns them from the `settings` and
`statuses` commands (below) and holds no field names or status names of its own.

```bash
npm run write-sprint -- --cache .sprint-data-cache.json --extras .tina-extras.json --sprint 131
npm run write-sprint -- --cache .sprint-data-cache.json --dry-run
npm run write-sprint -- inspect --json
npm run write-sprint -- settings --json
npm run write-sprint -- settings --set .settings-patch.json
npm run write-sprint -- logo --file ./logo.svg
npm run write-sprint -- statuses --board .board.json --json
```

Run it from the site root, the folder that holds `content/settings/settings.json`. It needs Node 22. A script that
parses `--json` runs `node scripts/write-sprint.mjs` or `npm run --silent write-sprint --`, because a plain `npm run`
prints its own two lines before the JSON.

| Flag | Meaning |
| ---- | ------- |
| `--cache <file>` | The board data (below). Required. |
| `--extras <file>` | The judgement and captures (below). Optional. |
| `--sprint <n>` | The Sprint to write. Defaults to `iteration.number` in the cache. When both are given they must match. |
| `--dry-run` | Print what would happen. Nothing is written. |

A command the writer does not know prints this help and an `ERROR: Unknown command` line, and exits 1.

## What a run does

1. Reads the cache and the extras and checks their `format` and that every field typed as an array (below) is one.
   A problem here stops the run before anything is migrated or written.
2. Runs the starter's migrations over `content/` (`scripts/migrate.mjs`), so every Sprint file is in the shape this
   writer's schema expects. A dry run migrates a throwaway copy, so its preview matches a real run. A migration
   that would still change a file on another run stops the run. A saved file that is not valid JSON stops it too.
3. Review N: creates it, laid out like the newest earlier review, or in the default layout on a first run. If it
   exists and holds no sign of a finished meeting (a recording link, a retro entry, a goal outcome), it refreshes the
   backlog from the board. If it holds a sign, it leaves the review alone.
4. Forecast N+1: creates it from the board's Sprint N+1, or from Sprint N's unfinished items when the board has
   nothing in N+1 yet. If it exists, it takes the board's plan once the board has Sprint N+1 items.
5. Prints `NOTE:` lines for every assumption it made.

The writer never replaces anything people typed, except the caption or headings of a Table with no rows when a capture
fills it, and then a note quotes what it replaced. On an existing file the extras only fill blank slots: an empty
list, an empty Figures body, a Table with no rows, a blank card or caption, a missing detail. A FROM CALL note, a
recording link and a retro are never written. A second run with the same inputs changes nothing.

Output, on stdout: one line per document (`Wrote review 9: ...`, `Refreshed review 9: ...`, `Checked review 9: ...`,
`Kept review 9 as it is: ...`, and the same for the forecast), the migration lines when any file was brought
up to date, then the `NOTE:` lines. `--dry-run` starts with `Dry run: nothing is written.` and says `Would write`,
`Would refresh` and `Would bring`. A failure prints `ERROR: ...` on stderr and exits 1, after the stdout lines of
the steps it finished. A real run can fail after it migrated files or wrote the review, and those lines say so.

`writeSprint(options)` in `scripts/write-sprint/write.mjs` runs the same steps in process and returns a report
instead of printing: `dry`, `migrations` (the report of `scripts/migrate.mjs --json`), `review` and `forecast` (the
`action`, the `number` and the counts or changes behind it), `notes` (the messages) and `lines` (exactly the stdout
above). Its `today` option pins the day the date notes use. A failed run rejects with the error, and the error's
`lines` are those of the steps it finished.

## Input format

Every file a caller hands the writer carries `"format": 1`: the cache, the extras, the Settings patch of `settings
--set` and the board file of `statuses --board`. The writer reads the formats listed in `inputFormats` of `inspect
--json`.

- A file with no `format`, or one that is not a whole number, is refused.
- A file with a format newer than the writer reads is refused, and the message names it: `... is input format 2,
  and this writer reads format 1`. The fix is to merge the starter's latest changes into the site (`git merge
  starter/main`, then `npm ci`) and run again.
- A field of the cache or the extras typed as an array in the tables below that holds an object, a string or a number is
  refused, and the message names the field: `... has "items" as an object, and it must be an array`. `null` reads as left
  out.
- A file read from standard input (`-`) is named `Standard input` in these messages.
- A new optional field does not change the format. Changing what a field means, or making a new field required,
  does. A writer that reads more than one format lists them all in `inputFormats`.

A caller that builds the files checks `inputFormats` first, and tells the person to update the site when its format is
not there. It stamps the same format on all four files.

## The cache

The board's data for one Sprint. `prepare-sprint-review` writes it, in the shape of
`providers/normalized-schema.md` plus `format`. A field not listed here is ignored, so a caller may keep
`fetched_at`, `status_options`, `merged_prs` and the rest in the file.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `format` | `1` | Required. |
| `provider` | `"github"` or `"azure_devops"` | Defaults to GitHub; any other value reads as GitHub. Decides how a Sprint's last day and an item's ID are worked out (below). |
| `iteration.number` | integer | The Sprint number. Required unless `--sprint` is given. |
| `iteration.title` | string | Optional. Names the Sprint in the error when `--sprint` disagrees, and the error says `Sprint N` when it is missing. |
| `iteration.start_date` | `YYYY-MM-DD` | Required. The first day. A longer ISO timestamp is cut to its date. |
| `iteration.end_date` | `YYYY-MM-DD` | Azure DevOps only: the last day, inclusive. GitHub ignores it. |
| `iteration.duration_days` | integer | Calendar days, 14 when missing. GitHub: the Sprint ends the day before `start_date` plus this. Azure DevOps: used only when `end_date` is missing. |
| `iteration.working_days` | integer | The review's working days. When missing or 0, the weekdays in the Sprint less the review's dated weekday holidays (`review.publicHolidays`). |
| `items` | array of items | The Sprint's board items. Each becomes a Sprint Backlog row. |
| `next_sprint_items` | array of items | What the board already holds for Sprint N+1. When it has items they become the forecast's rows. |
| `ready_backlog_items` | array of items | Optional. Fills the Backlog Ready card with its length, and is where `forecast.addFromReady` looks. Leave it out for no Backlog Ready figure. |
| `total_open_item_count` | integer | The Open Items card. Leave it out for no figure and a note. |
| `team` | array of members | Optional. Fills AI Tool Usage and The Team when the extras name no one. |
| `context.portal_url` | string | The board link. Used only to keep a duplicate out of References when Settings has no `boardUrl`. |

An item:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `id` | string or number | The issue number or work item ID. A number shows as `repo#42` on GitHub when `repository_or_area` names the repo (the `SSW.` prefix comes off) and as `#42` otherwise. A key such as `OPS-12` shows as typed. |
| `title` | string | The row title. |
| `url` | string | Optional. A draft item has none, and its row is known by its title. |
| `type` | string | `"pull_request"` (also `"PullRequest"`) is left out of the backlog. Any other value is a backlog item. |
| `status` | string | The board's status word. `extras.statusMap` is read first, then the writer's own list of the usual words, and anything left becomes Backlog with a note. |
| `assignees` | array of `{ name, login }` | `name` is shown, else `login`. A bare string, or an Azure DevOps identity's `displayName` or `uniqueName`, is also read. Names ending in `[bot]` are dropped. |
| `labels_or_tags` | array of strings | A label matching `armada` puts a robot in front of the title. |
| `effort` | number or null | The estimate. Anything else leaves the row without one, and it counts 0 points. |
| `repository_or_area` | string | `owner/repo` on GitHub. Names the repo in the ID. |

A member of `team`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `name`, `login` | string | The person's name, else their login. A member with neither is dropped. |
| `avatar_url` | string | The avatar on The Team card. |

The site's nine statuses: `done`, `pendingRelease`, `inReview`, `inProgress`, `blocked`, `ready`, `backlog`,
`needsTriage`, `wontDo`. The `statuses` command lists them with what each does, and shows which one each of a board's
own statuses gets.

```json
{
  "format": 1,
  "provider": "github",
  "context": { "portal_url": "https://github.com/orgs/ExampleOrg/projects/1" },
  "iteration": { "title": "Sprint 9", "number": 9, "start_date": "2026-01-05", "duration_days": 14, "working_days": 10 },
  "total_open_item_count": 40,
  "items": [
    { "id": "101", "title": "Add password reset", "url": "https://github.com/ExampleOrg/Example.Web/issues/101", "type": "issue", "status": "Done", "effort": 5, "assignees": [{ "login": "priya", "name": "Priya Nair" }], "labels_or_tags": [], "repository_or_area": "ExampleOrg/Example.Web" }
  ],
  "next_sprint_items": [],
  "ready_backlog_items": [],
  "team": [{ "login": "priya", "name": "Priya Nair", "avatar_url": "" }]
}
```

`scripts/write-sprint/fixtures/cache.json` is a fuller one.

## The extras

Everything that needs judgement, and the captured figures. Every field is optional apart from `format`. A caller
that has nothing to add leaves the file out.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `format` | `1` | Required. |
| `statusMap` | object | Board status word to one of the nine site statuses, for words the writer does not know. `{ "UAT": "inReview" }`. A value that is not one of the nine ids is ignored, with a note naming it. |
| `sections` | object of booleans | `false` switches a profile section off, in a new document and in a carried layout. Review ids: `internal_hours`, `recent_velocity`, `rnd`, `ai_tool_usage`, `ai_stats`, `project_snapshot`, `sprint_goals`. Forecast ids: `forecast_the_team`, `forecast_ai_stats`, `forecast_sprint_goals`. The backlog cannot be switched off. The ids of the parts the page always draws (`sprint_details`, `sprint_retrospective`, `references`, `forecast_sprint_details`, `forecast_references`) have no effect, and a note says so. |
| `simple` | boolean | The review holds only the Sprint Backlog. |
| `meeting` | object | `productOwner` (string), `attendees` (array of names, or one string), `to` and `cc` (strings). Used only when the previous review has none; later Sprints carry them. Attendees are written as the one line of text the Attendees field holds, names joined by commas. |
| `references` | array of `{ label, url }` | Links beyond the SSW rule and the Project Portal, which the page draws itself. A link either of those already holds is dropped. A link that is not http, https, mailto, tel or a path on the site is left out, with a note. |
| `custom_sections` | array | The profile's extra sections (below). |
| `figures` | array | Captured figures (below). |
| `tables` | array | Captured tables (below). |
| `review` | object | Values for the review (below). |
| `forecast` | object | Values for the forecast (below). |

`custom_sections[]`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `id` | string | Names the section when `title` is missing. A figure's or table's `section` names the section by this id. |
| `title` | string | The heading. A section whose heading is already there is not added twice. |
| `type` | string | `image_zone` is a Figures section. `editable_table` is a Table. `table_and_image` is a Table followed by a Figures section drawn as its subsection. A missing `type` is a Text section. Any other value is a Text section too, with a note. |
| `columns` | array of strings | The Table's column headings. Each entry is a string, or an object with `label`, `title` or `name`. None means no header row. |
| `content_hint` | string | The placeholder of a Figures or Text section. A Table has none. |
| `email` | `"review_retro"`, `"forecast"` or `"both"` | Which document gets it. `review_retro` when missing. |
| `placement` | string | `after:<profile section id>`, such as `after:sprint_backlog`. `sprint_goals` and `sprint_details` put it first, `sprint_retrospective` and `references` last. An unknown id puts it last, with a note. |

`figures[]`, one per captured picture:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `section` | string | Required. The id of the Figures section it goes in, so renaming a heading in the starter never changes the caller. A profile section id: `ai_stats` or `internal_hours` in a review, `forecast_ai_stats` in a forecast (a forecast also reads `ai_stats`, so one `ai_stats` figure with `in: "both"` fills both). Or a custom section's `id`: an `image_zone` is its own Figures section, and a `table_and_image` is the one under its table. A section the document does not have is reported as not placed, unless the profile switched it off. An id the writer does not know is reported, with the ids it does. |
| `image` | string | Required. A path on the site (`/uploads/sprint-9/claude-stats.png`) or a web address. Anything else is left out with a note. |
| `title` | string | The small heading above the figure. When missing, a `match` of Claude or Copilot gets `Claude Stats` or `Copilot Stats`. |
| `match` | string | A word the figure's title carries. A figure already in the body, by image or by this word in a heading, is not added again. |
| `caption` | string or `{ "markdown": string }` | Plain text is escaped so it shows as typed. Use `{ "markdown": ... }` for formatting. The first paragraph sits in the figure's frame, so leave `Figure:` out. |
| `sourceLabel`, `sourceUrl` | string | The dashboard's name and link, ending the caption as ` - label`, linked. They do not carry between Sprints. |
| `in` | `"review"`, `"forecast"` or `"both"` | `review` when missing. |

`tables[]`, one per captured table:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `section` | string | Required. The Table it fills: the `id` of an `editable_table` or `table_and_image` custom section (for a `table_and_image`, its Table), or the heading of a Table the document holds, matched ignoring case, for a Table a team added in Tina. A section the document does not have is reported as not placed, unless the profile switched it off. An id the writer does not know is reported, with the table ids it does. |
| `rows` | array | Required. One array of cells per row, left to right. A cell is a string or a number, and a number is written as its text. A cell keeps a link as typed (`web#42`, `[text](https://...)`), as a Tina cell does. A `null` cell is empty. A row with more or fewer cells than the Table has columns is still written, with a note. An entry with no row to write is skipped, with a note. |
| `columns` | array of strings | The column headings. |
| `caption` | string or `{ "markdown": string }` | The takeaway under the table. Plain text is escaped so it shows as typed. Use `{ "markdown": ... }` for formatting. The page adds `Table:`, so leave it out. |
| `sourceLabel`, `sourceUrl` | string | The dashboard's name and link, ending the caption's first paragraph as ` - label`, linked, as for a figure. They carry only as part of the caption, which carries word for word. |
| `in` | `"review"`, `"forecast"` or `"both"` | `review` when missing. |

In a new document the rows, the caption and the columns replace the carried ones, because a carried caption holds last
Sprint's numbers. A capture with no caption and no source link keeps the carried caption, and one with only a source link
gets the link alone. Columns the capture leaves out keep what was carried. In an existing document a Table that already has rows is left as it is, and a note says the capture was not placed (a row
of blank cells counts as no rows). A run that finds the rows it wrote last time says nothing. A Table with no rows takes
the whole capture, its rows, caption and headings together, because a caption describes the rows under it. A note quotes
any caption or headings it replaced that were not blank or still as carried from the earlier document.

`review`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `goals` | array of `{ title, text }` or strings | Suggested goals. Used when the site has no forecast for this Sprint with goals of its own. |
| `committed` | array of strings | Links, or titles for draft items, of what the Sprint planned. Used when the site has no forecast for this Sprint. Rows not in it are marked bonus. |
| `backlogNote`, `netChange` | string | The Sprint Backlog's footnote and net change line. |
| `velocity` | array of objects | Past Sprints, newest first: `sprint`, `committed`, `delivered`, `workingDays` (numbers), `workingNote` (string). The current Sprint's row is added on top. Leave the current Sprint out. |
| `averageVelocity`, `pointsPerDay` | number | Override what the page works out from the past rows. |
| `aiTools` | array of `{ member, tools, planUsed }` or `"Name - tools"` strings | `planUsed` is a percent from 0 to 100 (send 62 for 62%). Anything else is left blank with a note. |
| `aiToolsCaption` | string or `{ "markdown": string }` | The takeaway under the AI Tool Usage table. |
| `snapshot` | object | Values for the Overall Project Snapshot cards, keyed by card id: `open_items`, `committed`, `avg_velocity`, `backlog_ready`. A card's label can change in the starter and its id does not. Any other key is written to a card with that label, with a note. |
| `publicHolidays` | array of `{ date, name }` or strings | `date` is `YYYY-MM-DD`. A dated weekday inside the Sprint takes a day off the review's working days when neither `workingDays` nor `iteration.working_days` is given. Plain text is shown as written but not counted. |
| `workingDays` | number | Overrides `iteration.working_days`. |

`forecast`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `goals` | array of `{ title, text }` or strings | Shown as suggestions. |
| `capacity` | string | One line, such as `~27 pts (3-Sprint average, 10% buffer)`. The page adds the committed points. |
| `publicHolidays` | array of `{ date, name }` or strings | As for the review. Weekdays inside the Sprint reduce its working days. |
| `workingDays` | number | Overrides the weekdays in the Sprint less the holidays. |
| `reviewDate` | `YYYY-MM-DD` | The next Sprint Review. On Azure DevOps it defaults to the weekday after the forecast Sprint's last day. |
| `team` | array of `{ name, handle, avatar, availability, unavailable, reason }` or `"Name (@handle) - unavailable"` strings | The Team cards. Without it everyone in the cache's `team` is listed with the Sprint's working days. |
| `addFromReady` | array of strings | Links, or unique IDs, of `ready_backlog_items` that top the forecast up. They go after the board's rows. An ID that matches no item, or more than one, is skipped with a note. |
| `backlogNote`, `netChange` | string | As for the review. |

`review.velocityNote`, `forecast.details` and `figures[].heading` are no longer used, and a note says so.

```json
{
  "format": 1,
  "statusMap": { "UAT": "inReview" },
  "meeting": { "productOwner": "Sam Lee", "attendees": ["Sam Lee", "Priya Nair"], "to": "sam.lee@example.com", "cc": "" },
  "custom_sections": [{ "id": "demo-schedule", "title": "Demo Schedule", "type": "editable_table", "columns": ["Client", "Date"], "email": "both", "placement": "after:sprint_backlog" }],
  "figures": [{ "section": "ai_stats", "match": "Claude", "image": "/uploads/sprint-9/claude-stats.png", "caption": "Claude Code usage this Sprint", "in": "both" }],
  "tables": [{ "section": "demo-schedule", "columns": ["Client", "Date"], "rows": [["Acme", "Mon 12 Jan"], ["Globex", "Thu 15 Jan"]], "caption": "Two demos booked", "sourceLabel": "Demo tracker", "sourceUrl": "https://example.com/demos" }],
  "review": { "velocity": [{ "sprint": 8, "committed": 26, "delivered": 24, "workingDays": 10 }], "aiTools": [{ "member": "Priya Nair", "tools": "Claude Code", "planUsed": 62 }], "snapshot": { "backlog_ready": 134 } },
  "forecast": { "capacity": "~27 pts", "publicHolidays": [{ "date": "2026-01-26", "name": "Example Day" }] }
}
```

`scripts/write-sprint/fixtures/extras.json` is a fuller one.

## What the writer carries from the previous Sprint

A new review takes its layout from the newest earlier review, and a new forecast from the newest earlier forecast. A
section keeps its heading, look and placeholder. A Table also keeps its column headings and caption, and a Call notes
block its label and `top`. The content starts empty: backlog rows, Figures bodies, Table rows, Call notes bodies, list
entries, card values, velocity and Team rows, and the body of a Text section unless it is small print. Metrics and
Progress sections keep their rows, with last Sprint's figure as the baseline. When the cache names the team, the new AI
Tool Usage rows start from the tools each person had last Sprint. A Table's rows start empty, and `tables` (above)
fills them, replacing the carried headings and caption as that section says.

The Product Owner, the attendees, the email's To and Cc, the References and a forecast's scope wording carry too.
A FROM CALL note, a recording link and a retro never do.

## `inspect`

`node scripts/write-sprint.mjs inspect --json` reads the site and prints one JSON object. It writes nothing. The
skill's `status` uses it, so no other script needs to read the shape of a Sprint file.

A caller reads `inputFormats`, `commands`, `extras`, `samples` and `lines`. The other fields are for a person reading
the output, and they can change without a new input format.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `root` | string | The site folder. |
| `inputFormats` | array of integers | The input formats this writer reads. |
| `commands` | array of strings | The commands this writer runs. A caller checks it holds every command it calls, and tells the person to update the site when one is missing. |
| `extras` | array of strings | The top-level extras fields this writer reads. A caller that sends a field missing from it tells the person to update the site, because an older writer ignores a field it does not know. |
| `teamName` | string or null | From Settings. |
| `reviews`, `forecasts` | array of integers | The Sprint numbers on disk, oldest first. |
| `samples` | `{ settings, files }` | `settings` is true while Settings still hold the starter's sample team (`SSW.ExampleApp`). `files` lists the site-relative path of each starter sample file still in `content/` (`content/sprint-review/sprint-12.json`, `content/sprint-forecast/sprint-13.json`), so a caller moves exactly those and holds no path of its own. A file is a sample while it carries the starter's marker: the review its recording link, the forecast a member of its team. A Sprint 12 or 13 the team wrote is not listed. |
| `migrations.names` | array of strings | The migrations this writer ships with. |
| `migrations.changed` | array of strings | Saved files still in an older shape. A write migrates them first. |
| `migrations.left` | array of strings | `path: message` for each section a migration could not move, such as a Figures list still waiting for its picture. |
| `migrations.files` | array | The migration report per file: `path`, `changes` and `left`, each a list of `{ migration, message }`. |
| `newestReview` | object or null | The newest review: `number`, `meetingLooksDone` and `signs`, which lists `a recording link`, `retro entries` and `goal outcomes` as they apply. |
| `problems` | array of strings | A file `inspect` could not read. The rest of the report is still filled. |
| `lines` | array of strings | The report as the lines the command prints without `--json`, so a caller prints the writer's own wording and reads only `inputFormats`, `commands`, `extras` and `samples`. |

Without `--json` it prints those lines.

## `settings`

`npm run write-sprint -- settings` lists the Settings fields of `content/settings/settings.json`. With `--set` it
changes them. A caller learns the names, types and meanings here and holds none of its own.

| Flag | Meaning |
| ---- | ------- |
| `--set <file>` | A JSON file of the fields to set (below). `-` reads standard input. |
| `--dry-run` | With `--set`: print what would be set. Nothing is written. |
| `--json` | Print one JSON object that carries the same data and `lines`. |

Without `--set` it writes nothing and prints a line that says how to set fields, then one line per field:
`teamName (text, required): <meaning> Now: "Example Team".` A field the file does not hold ends `Now: not set.`

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `fields` | array | Every Settings field, in the order of the Settings form. |
| `fields[].name` | string | The field's key in `settings.json`. |
| `fields[].type` | `"text"`, `"number"` or `"image"` | `image` is a path on the site, such as `/uploads/brand/logo.png`. The lines call it `image path`. |
| `fields[].required` | boolean | Whether the site needs a value. |
| `fields[].meaning` | string | What the field holds and where the page shows it. |
| `fields[].value` | text, number or null | What the file holds now. `null` when it holds nothing for the field. |
| `lines` | array of strings | Exactly what the command prints without `--json`. |

The patch is one JSON object. Its `format` is checked as above and is not written, and every other key is a field:

```json
{ "format": 1, "teamName": "SSW.ExampleApp", "logoWidth": 96, "boardLabel": null }
```

- A key that is not a Settings field, or a value that is not the field's type, stops the command with `ERROR:` and
  the fields it knows. The whole patch is checked first, so a refused patch writes nothing.
- `null` removes the field. The required `teamName` cannot be removed, and cannot be set to an empty or blank string.
- The values are merged into `settings.json`. Fields the patch leaves out keep their values. The file is written with
  a 2-space indent and a trailing newline.

With `--set` it prints one line for each field in the patch, in order: `Set logoWidth to 96.`, `Removed boardLabel.`, or
`boardLabel is not set, so there is nothing to remove.` A patch with only `format` prints `The patch holds no fields,
so nothing is set.` `--dry-run` starts with `Dry run: nothing is written.` and says `Would set` and `Would remove`.

| JSON field with `--set` | Type | Meaning |
| ----------------------- | ---- | ------- |
| `dry` | boolean | Whether it was a dry run. |
| `file` | string | `content/settings/settings.json`. |
| `set` | object | Each field it set (or would set) and its value. |
| `removed` | array of strings | The fields it removed (or would remove). |
| `lines` | array of strings | Exactly what the command prints without `--json`. |

## `logo`

`npm run write-sprint -- logo --file ./logo.svg` puts a logo into the site and sets it in Settings.

| Flag | Meaning |
| ---- | ------- |
| `--file <path or URL>` | Required. A local file, or an `http://` or `https://` address. A relative path is read from the folder the command runs in, the site root. |
| `--width <px>` | A whole number of 1 or more. Defaults to the `logoWidth` Settings hold, else 80. |
| `--json` | Print one JSON object that carries the same data and `lines`. |

- It copies a file, or downloads an address with `fetch`, into `public/uploads/brand/<name>`, the media folder Tina
  serves images from. The name is the file's own with every run of characters other than letters, digits, `_`, `.`
  and `-` turned into `-`, and `logo` when nothing is left.
- The bytes must be a PNG, JPEG, GIF, WebP or SVG image, whatever the name or the server says, so a sign-in page
  saved from a share link is refused. The copy's extension follows the bytes: a PNG named `mark.jpg` or `mark` is
  saved as `mark.png`.
- An SVG holding script (a `<script>` or `<foreignObject>` element, with or without a namespace prefix, an `on...`
  attribute or a `javascript:` link) is refused, because the site serves the logo from its own origin. A link is read as
  a browser reads it, so `jav&#x61;script:`, `javascript&colon;` and a tab or newline inside the word are caught too.
  A refused file leaves nothing copied.
- An SVG with a pixel width and height is copied as it is. One without them gets the viewBox's width and height on its
  `<svg>` tag, because Copy for Email redraws an SVG logo as a PNG and needs them. One with neither is refused, and
  nothing is copied.
- It then sets `logo` and `logoWidth` through the same code as `settings --set`.

Output: `Copied <path> to public/uploads/brand/<name>.` (or `Downloaded <address> to ...`), then
`Set width="120" height="40" on the copied SVG, from its viewBox.` when it did that, then the `settings --set` lines
`Set logo to ...` and `Set logoWidth to ...`.

| JSON field | Type | Meaning |
| ---------- | ---- | ------- |
| `source` | string | The address, or the full path of the local file. |
| `file` | string | Where the copy is, from the site root. |
| `logo` | string | The value it set for `logo`. |
| `logoWidth` | number | The value it set for `logoWidth`. |
| `svgSize` | `{ width, height }` or null | The size it added to an SVG. `null` when it added none. |
| `lines` | array of strings | Exactly what the command prints without `--json`. |

## `statuses`

`npm run write-sprint -- statuses` lists the site's nine statuses in the order the writer sorts rows, with what each one
does. With `--board` it also shows which site status each of a board's own statuses gets. It writes nothing.

| Flag | Meaning |
| ---- | ------- |
| `--board <file>` | A board file (below). `-` reads standard input. |
| `--json` | Print one JSON object that carries the same data and `lines`. |

The statuses are `statuses` in the JSON. The lines are a heading, `The site's statuses, in the order the writer sorts rows:`, then one line each: `done (Done): Finished. ...`.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `statuses` | array | The nine statuses, in order. |
| `statuses[].id` | string | The value a row stores and `extras.statusMap` names. |
| `statuses[].label` | string | The name the Tina form and the page show. |
| `statuses[].meaning` | string | What the writer does with a row in that status. Done counts toward points done and the Delivered figure. Every status but Done and Won't Do is unfinished: not counted as done, marked as moved when the board holds it in the next Sprint, and taken into a new forecast when the board has nothing in the next Sprint yet. |
| `board` | array | With `--board` only: one entry for each board status, in the file's order. |
| `board[].name` | string | The board status as the file gives it. |
| `board[].status` | string or null | The site status id it gets. `null` when nothing places it. |
| `board[].from` | `"statusMap"`, `"writer"` or null | What placed it: the file's `statusMap`, or the writer's own list of the usual words. `null` with no status. |
| `lines` | array of strings | Exactly what the command prints without `--json`. |

The board file:

```json
{ "format": 1, "board": ["Done", "In QA", "UAT"], "statusMap": { "UAT": "inReview" } }
```

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `format` | `1` | Required. |
| `board` | array of strings | Required. The board's status names. |
| `statusMap` | object | Optional. Board status to site status id, as in `extras.statusMap`. A value that is not one of the nine ids stops the command with `ERROR:` and the ids. |

A board status is placed the way a write places it. `statusMap` is read first, matching words and ignoring case,
spacing, punctuation and emoji. The writer's own list of the usual words comes next. Anything left has no site status.
With `--board` it adds `The board's statuses:` and one line for each board status: `"Done" is done (Done), from the
writer's own words.`, `"UAT" is inReview (In Review), from the statusMap.` or `"In QA" has no site status. It needs an
answer in extras.statusMap.` A board file with no statuses adds `The board file lists no statuses.` A status with no
site status shows as Backlog in a write, with a note.

## Changing this contract

A change to what a Sprint file stores updates `scripts/write-sprint.mjs` and `scripts/write-sprint/`, its fixtures and
tests, and this page, in the same PR as the schema and the migration. A change to a field of the cache or the extras
updates this page and, when it changes what a field means, the format number. `npm run test:write` runs the tests.

A new, renamed or retyped Settings field updates `SETTINGS_FIELDS` in `scripts/write-sprint/settings.mjs` and this page
in the same PR as the schema change. A new, renamed or relabelled status updates `STATUSES` in
`scripts/write-sprint/rows.mjs`, the labels and meanings in `scripts/write-sprint/statuses.mjs` and this page the same
way. `settings.test.mjs` and `statuses.test.mjs` read the schema from `tina/tina-lock.json`, which `npm run dev` updates
and a schema change commits, and fail when it and the writer disagree. A new section template needs a case in
`carrySections` in `scripts/write-sprint/sections.mjs`, or `sections.test.mjs` fails. A new command goes in `FLAGS` in
`scripts/write-sprint/commands.mjs`, which also lists it in `inspect`'s `commands`.
