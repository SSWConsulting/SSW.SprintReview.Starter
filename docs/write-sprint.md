# Writing a Sprint from a script

`npm run write-sprint` writes a Sprint's review and the next Sprint's forecast into this site, from two JSON files
a script hands it. The `prepare-sprint-review` skill (ssw-scrum plugin, SSW.AISkills) is the caller today. It
fetches the board, adds its own judgement, and runs this writer. Any other script can do the same.

The code that knows the shape of a Sprint file lives here, beside the Tina schema it writes. The two JSON files
are the interface between the caller and the starter, and this page is their contract.

The writer also owns the Settings fields and the list of statuses. A caller learns them from the `settings` and
`statuses` commands (below) and holds no field names or status names of its own.

After the meeting, the `process-sprint-transcript` skill (ssw-scrum plugin, SSW.AISkills) runs `call`. It lists what
review N and forecast N+1 hold, then writes what the Review, Retro or Planning call decided into them: attendees, goal
outcomes, backlog statuses, retro entries and FROM CALL notes.

```bash
npm run write-sprint -- --cache .sprint-data-cache.json --extras .tina-extras.json --sprint 131
npm run write-sprint -- --cache .sprint-data-cache.json --dry-run
npm run write-sprint -- inspect --json
npm run write-sprint -- settings --json
npm run write-sprint -- settings --set .settings-patch.json
npm run write-sprint -- logo --file ./logo.svg
npm run write-sprint -- statuses --board .board.json --json
npm run write-sprint -- call --sprint 131 --json
npm run write-sprint -- call --sprint 131 --file .call.json --dry-run
```

Run it from the site root, the folder that holds `content/settings/settings.json`. It needs Node 22. A script that
parses `--json` runs `node scripts/write-sprint.mjs` or `npm run --silent write-sprint --`, because a plain `npm run`
prints its own two lines before the JSON. A first argument that is a flag runs the `write` command, so the first two
lines above are `write`.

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
   exists and holds no sign of a finished meeting (a recording link, a goal outcome, or anything in the retro, its FROM
   CALL note included), it refreshes the backlog from the board. If it holds a sign, it leaves the review alone.
4. Forecast N+1: creates it from the board's Sprint N+1, or from Sprint N's unfinished items when the board has
   nothing in N+1 yet. If it exists, it takes the board's plan once the board has Sprint N+1 items.
5. Prints `NOTE:` lines for every assumption it made.

The writer never replaces anything people typed, except the caption or headings of a Table with no rows when a capture
fills it, and then a note quotes what it replaced. On an existing file the extras only fill blank slots: an empty
list, an empty Figures body, a Table with no rows, a blank card or caption, a missing detail. A FROM CALL note, a
recording link and a retro are never written. A second run with the same inputs changes nothing.

`call` is the one command that writes a FROM CALL note or a retro. It runs after the meeting and writes them from the
call's own notes, and a person adds the recording link in Tina.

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
--set`, the board file of `statuses --board` and the call file of `call --file`. The writer reads the formats listed
in `inputFormats` of `inspect --json`.

- A file with no `format`, or one that is not a whole number, is refused.
- A file with a format newer than the writer reads is refused, and the message names it: `... is input format 2,
  and this writer reads format 1`. The fix is to merge a reviewed starter commit into the site (`CLAUDE.md`,
  Pulling starter changes) and run again.
- A field of the cache, the extras or the call file typed as an array in the tables below that holds an object, a string
  or a number is refused, and the message names the field: `... has "items" as an object, and it must be an array`. The
  call file's object fields (`review`, `forecast`, `statusMap`, `retro` and `snapshot`) are refused the same way when
  they hold anything but an object. `null` reads as left out.
- A text, number or true-or-false field of the call file's entries is refused the same way when it holds another type,
  and the message names the field and the type it must be: `... has "review.callNotes[0].top" as a string, and it must
  be true or false`. That covers the fields of a goal, an item, a note and a Call notes block, each name in `attendees`,
  each retro entry and each snapshot value, with the types the call file tables give. An entry of `goals`, `items`,
  `notes` or `callNotes` that is not an object is skipped, with a note.
- A file read from standard input (`-`) is named `Standard input` in these messages.
- A new optional field does not change the format. Changing what a field means, or making a new field required,
  does. A writer that reads more than one format lists them all in `inputFormats`.

A caller that builds the files checks `inputFormats` first, and tells the person to update the site when its format is
not there. It stamps the same format on all five files.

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
| `placement` | string | `after:<profile section id>`, such as `after:sprint_backlog`. The section goes after that one and the subsections that follow it, and sections placed in the same spot keep the profile's order. `sprint_goals` and `sprint_details` put it first, `sprint_retrospective` and `references` last. An unknown id puts it last, with a note. |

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
Progress sections keep their rows, with last Sprint's figure as the baseline. Hours worked keeps each team's name, and
its hours become the next Sprint's `previousHours` (a team with no hours keeps the `previousHours` it had), while the
figures and screenshots do not carry. AI Tools and ADR changes start with no rows. When the cache names the team, the new AI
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

## `call`

`npm run write-sprint -- call` writes what a Review, Retro or Planning call decided into review N and forecast N+1.
The `process-sprint-transcript` skill (ssw-scrum plugin, SSW.AISkills) runs it after the meeting, from a call file it
builds out of the transcript. `write` only suggests goals and never writes a FROM CALL note or a retro, so `call` is
how a script adds them. It also sets goal outcomes, backlog statuses and snapshot cards, adds Call notes blocks, and
gives the forecast the goals Planning chose, removing the suggestions Planning did not name.

With `--sprint` alone the command lists what the two documents hold that a call can write to, and writes nothing. A
caller lists first and names goals, backlog rows and sections the way the site holds them. With `--file` it writes the
call file.

| Flag | Meaning |
| ---- | ------- |
| `--sprint <n>` | The review's Sprint. The forecast is Sprint n+1. Required to list. To write, it defaults to `sprint` in the call file, and when both are given they must match. |
| `--file <file>` | The call file (below). `-` reads standard input. Without it the command lists. |
| `--dry-run` | With `--file`: print what would be written. Nothing is written. Without `--file` it stops with `ERROR:`, because a list writes nothing. |
| `--json` | Print one JSON object that carries the same data and `lines`. |

### The list

The list reads review N and forecast N+1 as the migrations would leave them, so a site in an older shape lists the same
fields. A document that is not on the site has `exists: false` and none of the other fields.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `sprint` | integer | The review's Sprint. |
| `review`, `forecast` | object | One document each (below). |
| `lines` | array of strings | Exactly what the command prints without `--json`. |

A document:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `file` | string | The path from the site root. |
| `exists` | boolean | `false` when the site has no such file. |
| `attendees` | array of strings | The names on the Attendees line. |
| `goals` | array | One entry for each goal with a title or text: `number`, `title`, `text`, `status` and `fromCall`. `number` counts those goals from 1, as the page does, and a call file names a goal by it. `status` is `suggested`, `done`, `partial` or `missed`, and reads `suggested` when the file holds none. `fromCall` is the goal's FROM CALL note, or an empty string. |
| `items` | array | One entry for each row of the first Sprint Backlog section: `id`, `title`, `url` and `status`. `id` is the one the page's ID column shows: the stored one, else one read from the link, as the text listing names the row. A link it reads no ID from gives `Link`. It is `null` only for a row with neither an ID nor a link. `url` and `status` are `null` when the row has none. |
| `sections` | array | The places a FROM CALL note can go, in page order: `id`, `heading` and `fromCall`. Sprint Details comes first, then each section except a Call notes block, and a review ends with the Sprint Retrospective. `id` is the profile id (`sprint_details`, `sprint_backlog`, `forecast_the_team`) of the section whose heading matches, ignoring case and spacing, so a section a person added under a profile heading has that id too. Any other section has `null`. `fromCall` is the note, or an empty string. |
| `callNotes` | array | One entry for each Call notes block: `heading`, `label`, `top` and `body`, the stored markdown. |
| `retro` | object | Review only. `wentWell`, `didntGoWell` and `improvements`, the stored markdown of each column. |
| `snapshot` | object | Review only. The Overall Project Snapshot's values as stored text, by card id (`open_items`, `committed`, `avg_velocity`, `backlog_ready`), for the cards the review has. |

Without `--json` the lines are a heading for each document, then an indented line for the attendees and for each goal,
item, section, Call notes block, retro column and snapshot card, then the migration lines and the `NOTE:` lines:

```text
Review 9 (content/sprint-review/sprint-9.json):
  Attendees: Sam Lee, Priya Nair, Jordan Blake
  Goal 1, Suggested: Password reset - Customers can reset their own password (web#101)
  Item Example.Web#101, Done: Add password reset
  Section sprint_details: Sprint Details
  Section: Demo Schedule
  Call notes: Backlog Changes from Sprint 8 Planning (above Sprint Goals)
  Retro, What went well: 2 entries
  Snapshot open_items: 40
```

A document that is not on the site prints one line, `Review 9 is not on the site.`

### The call file

The call file is one JSON object. A part it leaves out stays as it is.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `format` | `1` | Required. |
| `sprint` | integer | The review's Sprint. Required unless `--sprint` is given. |
| `statusMap` | object | Board status word to one of the nine site statuses, as in `extras.statusMap`. It places the `status` of an item, ahead of the site status ids and the writer's own words. A value that is not one of the nine ids is ignored, with a note naming it. |
| `review` | object | What to write into review N. |
| `forecast` | object | What to write into forecast N+1. |

`review` and `forecast` both take:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `attendees` | array of strings | Names to add to the Attendees line. |
| `goals` | array | Outcomes and notes for existing goals, and new goals (below). |
| `items` | array | New statuses for backlog rows (below). |
| `notes` | array | FROM CALL notes (below). |
| `callNotes` | array | Call notes blocks to add (below). |

`review` also takes:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `retro` | object | `wentWell`, `didntGoWell` and `improvements`. Each is an array of the entries to add to that column, as strings or `{ "markdown": string }`. |
| `snapshot` | object | Values for the Overall Project Snapshot cards, keyed by card id: `open_items`, `committed`, `avg_velocity`, `backlog_ready`. A card's label works as its key too. Each is a number or text. |

`goals[]`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `number` | integer, or text holding one | Names the goal by its number in the list. A forecast does not read it: there a call goal with only a `number` is skipped, with a note. |
| `title`, `text` | string | Name the goal when `number` is missing, and always in a forecast: the one goal that holds each of them as its title or text, ignoring case, spacing and trailing punctuation. A call goal is skipped with a note when no single goal holds all its words, which covers a goal that holds only some of them. One whose words no goal holds is added at the end. |
| `status` | `"suggested"`, `"done"`, `"partial"` or `"missed"` | The goal's outcome. Any other text gets a note. |
| `fromCall` | string | The goal's FROM CALL note. |

`items[]`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `item` | string or number | Required. The row's link or ID, as stored or as the list shows it. When no row's link or ID is that text, a bare number such as `101` or `#101` names a row when exactly one row's ID or link ends in it. |
| `status` | string | Required. A board status word or a site status id, in any case. `statusMap` is read first, as in `write`, so an entry there wins even for a word that is also a site status id. Then comes a site status id, then the writer's own list of the usual words. |

`notes[]`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `section` | string | Required. A section `id` from the list, or the section's heading, ignoring case. A forecast also takes an id without its `forecast_` prefix, such as `the_team`. |
| `text` | string | Required. The note, as plain text. |

`callNotes[]`:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `heading` | string | The block's heading. A block with this heading, ignoring case, is the same block. |
| `body` | string or `{ "markdown": string }` | Required. Plain text is escaped so it shows as typed. Use `{ "markdown": ... }` for formatting. |
| `label` | string | The label on the block. The page shows FROM CALL when it is blank. |
| `top` | boolean | `true` draws the block above Sprint Goals. |
| `placement` | string | `after:<profile section id>`, read as `custom_sections[].placement` is, so the block goes after that section's subsections too. The id finds the section whose heading is the profile's, ignoring case and spacing, as the list does. It also takes the heading of a section the document holds. |

An example call file:

```json
{
  "format": 1,
  "sprint": 9,
  "statusMap": { "UAT": "inReview" },
  "review": {
    "attendees": ["Mei Tanaka"],
    "goals": [
      { "number": 1, "status": "done", "fromCall": "Shipped on Tuesday." },
      { "title": "Billing queue", "text": "Move billing to the new queue", "status": "partial" }
    ],
    "items": [
      { "item": "https://github.com/ExampleOrg/Example.Web/issues/103", "status": "done" },
      { "item": "Example.Api#106", "status": "UAT" }
    ],
    "notes": [{ "section": "sprint_details", "text": "Priya was out on Monday." }],
    "callNotes": [{ "heading": "Decisions", "body": "We decided Example.Web#101 ships first.", "top": true, "placement": "after:sprint_backlog" }],
    "retro": { "wentWell": ["Pairing worked", { "markdown": "**Fast** reviews" }], "didntGoWell": ["Flaky CI"], "improvements": ["Raise vendor risk early"] },
    "snapshot": { "open_items": 41, "committed": "37" }
  },
  "forecast": {
    "goals": [{ "text": "Customers can invite a teammate (web#104)", "fromCall": "Confirmed in planning." }, { "title": "Audit trail", "text": "Record who changed a setting" }],
    "items": [{ "item": "Example.Web#120", "status": "inProgress" }],
    "notes": [{ "section": "sprint_details", "text": "Planning ran twenty minutes over." }],
    "callNotes": [{ "heading": "Capacity", "body": "Sam is out on Friday." }]
  }
}
```

### What a call writes

It writes only what the file names, only under `content/`, and only review N and forecast N+1. It fills blanks and
appends. The call replaces two values, a backlog row's status and a snapshot card's value, because it holds the later
figure. Nothing else people typed is replaced.

- `attendees`: It adds a name to the end of the Attendees line, written the way the Attendees field writes names
  (joined by commas, markdown escaped). It skips a name the line already holds, ignoring case and spacing, and never
  removes one. A name on a line of its own counts as a name, as do names joined by commas, semicolons, `&` or "and".
- `goals`: A call goal names an existing goal by `number`, else by its words, the `title` and `text` it gives. The
  words name the one goal that holds each of them, as its title or its text. When no single goal holds them all, the
  call goal is skipped, and its note gives the numbers of the goals its words matched, so a call never guesses which
  goal was meant. That covers a goal that holds only some of the words, because it may be another goal, such as a
  suggestion whose words the team changed. The goals a file adds go in before any call goal is applied, so the same file
  run again matches each call goal against the same goals. A `number` that names no goal gets a note that gives the
  numbers the document has, and the goal is skipped. So does a `number` that lands on a goal another entry of the same
  file names by its words (for example one that entry adds). On a named goal, it sets `status` while the goal is blank
  or `suggested`. A goal that holds a different outcome keeps it, and a note says so. `title` and `text` never change.
  It adds a call goal whose words no goal holds at the end, with its `status` when that is an outcome and no `status`
  otherwise, as Tina saves a goal a person adds. A goal the file names twice is added once, because the second call goal
  names the goal the first one added.
  A forecast names goals only by their words: a call goal with a `title` or `text` names a goal by them and its `number`
  is ignored. When the words match no goal, the call goal is added, and a note says so when its `number` names a goal.
  A call goal with only a `number` is skipped with a note, because removing the goals Planning did not name (below)
  renumbers the rest, so the same file run again would give its outcome to another goal.
- `goals` in a forecast: Planning decides a forecast's goals. Once a call has named or added a goal, it removes each
  goal the call did not name whose stored `status` is `suggested` (what `write` gives its suggestions) and that has no
  FROM CALL note, and a note quotes it. A goal with an outcome or a FROM CALL note stays, and so does one with no
  `status`, which is how Tina saves a goal a person adds. The list shows that goal as `suggested` too, but a call leaves
  it alone. A goal the forecast part names loses a stored `suggested`, which the report counts as a goal chosen, and one
  it adds has no `status`, so a later run keeps both even after someone changes their words at `/admin`.
  A goal a person set to Suggested at `/admin` looks like one `write` set, so a call removes it as well. A call that
  names no goal removes none, and neither does a call that skipped any of the forecast's call goals (only a `number`,
  words that name no single goal, nothing to name a goal by, or not an object), because the skipped goal may be one
  the removal would take. Each of those notes says the run removed no suggested goals.
- `items`: `item` names a row of the first Sprint Backlog section, and `status` replaces the row's status. It skips an
  item that matches no row or more than one, or that has a status nothing places, and a note says why. For more than one
  row, the note lists their IDs to name one by. When the rows show the same ID it lists their links, and when they share
  the link too (and have no ID of their own) it says to set an ID on the one meant at `/admin`. A row set to `done` or
  `wontDo` loses its `movedTo`, because `write` sets that only on a row that is not finished. A row that several items
  name takes the last status they give, set once, and a note says so when the statuses differ. In a review, when the
  status changes move the done points, the current Sprint's Delivered moves with them as a `write` refresh moves it,
  unless Delivered no longer equals the old done points, which means someone typed it. When the rows are in the order
  `write` sorts them in, a status change sorts them again, so a later `write` still sorts them. Rows a person arranged
  by hand stay where they are.
- `notes` and `goals[].fromCall`: It writes a note where the section or goal has none. The same note again, ignoring
  case and spacing, changes nothing. A different note stays, and a `NOTE:` line quotes the call's. It skips a section
  the document does not have, with a note that lists the ones it has. It also skips a note that two sections answer
  to, such as two with the same heading, because nothing tells them apart, and the note says to rename one at `/admin`.
- `callNotes`: A block with the same heading is the same block. When two blocks have that heading, it skips the call's
  block with a note, because nothing tells them apart. The call fills its body when it is blank, changes
  nothing for the same body and keeps a different one, with a note that quotes the call's. A block with no heading is
  known by its body. `label`, `top` and `placement` apply to a new block, and an existing block keeps its own. A new
  block with no `placement`, or with one the document lacks (which gets a note), goes after the last section. New blocks
  placed in the same spot keep the file's order. It skips a block with no body, with a note.
- `retro`: It adds each entry as a bullet after what the column holds. A column that ends in a list takes the entries
  straight under its last item, in that list's own mark, and numbers carry on, even when that item runs to a second
  paragraph. Any other column starts a list after a blank line. A `{ markdown }` entry that starts with a list mark
  loses the mark, because the entry becomes an item of that list. It skips an entry the column already holds, ignoring
  case, spacing and markup, and escapes plain text so it shows as typed. A column's entries are its top-level list items
  and its paragraphs. A list nested under an item belongs to that item, so an entry with one is skipped on a second run,
  and `call --sprint` counts it as one entry.
- `snapshot`: The value replaces the card's and is written as `write` writes a card, so a number rounds to one decimal.
  The cards are those of the Cards section headed Overall Project Snapshot, the one `write` fills, so a snapshot renamed
  in Tina has none and the call skips its keys. When the review has two such sections, it skips the snapshot with a
  note. It skips a key that names no card, with a note that lists the cards.

The run as a whole:

- It runs the starter's migrations first, as `write` does, so every Sprint file is in the shape this writer expects.
  `--dry-run` migrates a throwaway copy and writes nothing.
- It works out both documents before it writes either. When the file has a `review` and review N is not on the site,
  or a `forecast` and forecast N+1 is not, it stops with `ERROR:` and writes nothing. The message names the fix: write
  the Sprint first with `write-sprint --cache`.
- It saves review N, then forecast N+1. When a save fails after the review was saved, the `ERROR:` names the file and the
  cause, then what was saved and what was not (`Saved: review 9. Not saved: forecast 10.`). Run the same file again to
  finish.
- A second run with the same file changes nothing, byte for byte.
- A field the writer does not read gets a `NOTE:` that names it, and the rest of the file is still written. A field of
  the wrong type stops the run, as in Input format above, except an entry of `goals`, `items`, `notes` or `callNotes`
  that is not an object, which is skipped with a note.

`write` refreshes backlog statuses from the board. In an existing review it does so until the review holds a sign of a
finished meeting (a recording link, a goal outcome, or anything in the retro, its FROM CALL note included). In an
existing forecast it does so whenever the board holds Sprint N+1 items. A status a call set survives a later `write`
only where `write` leaves the rows alone, so run `write` before the call. A call that also writes a goal outcome, a
retro entry or a FROM CALL note on the retro gives the review its sign.

### Output

One line for each document, then the migration lines when any file was brought up to date, then the `NOTE:` lines:

```text
Updated review 9: 1 attendee, 1 goal outcome, 1 goal added, 2 item statuses, 4 retro entries, 2 snapshot cards, 2 FROM CALL notes, 1 Call notes block, Sprint 9 Delivered 10 -> 18.
Updated forecast 10: 1 goal chosen, 1 goal added, 1 item status, 2 FROM CALL notes, 1 Call notes block.
```

A line names only the counts that changed, in this order: attendees, goal outcomes, goals chosen, goals added, goals
removed, item statuses, retro entries, snapshot cards, FROM CALL notes, Call notes blocks. A review whose Delivered
moved with the done points ends its line with the move, such as `Sprint 9 Delivered 10 -> 18`. A document the call
changes nothing in prints `Kept review 9 as it is: the call file changes nothing in it.` A document the file does not
name prints `Left review 9 alone: the call file has no "review".` `--dry-run` starts with `Dry run: nothing is written.`
and says `Would update`. A failure prints `ERROR: ...` on stderr and exits 1, after the stdout lines of the steps it
finished.

| JSON field with `--file` | Type | Meaning |
| ------------------------ | ---- | ------- |
| `dry` | boolean | Whether it was a dry run. |
| `sprint` | integer | The review's Sprint. |
| `migrations` | object | The migration report, the same as in a `write` report. |
| `review`, `forecast` | object | `action`, `number` and `changes`. `action` is `update`, `keep` (the call file changes nothing in the document) or `skip` (the file has no such part). `changes` lists the counts the line names, such as `["1 attendee", "2 FROM CALL notes"]`, then a review's Delivered move, such as `"Sprint 9 Delivered 10 -> 18"`. |
| `notes` | array of strings | The messages behind the `NOTE:` lines. |
| `lines` | array of strings | Exactly what the command prints without `--json`. |

`listCall(root, { sprint })` and `writeCall(root, { sprint, file, dry })` in `scripts/write-sprint/call.mjs` run the same
steps in process and return the list and this report. A failed `writeCall` rejects with the error, and the error's
`lines` are those of the steps it finished.

## Changing this contract

A change to what a Sprint file stores updates `scripts/write-sprint.mjs` and `scripts/write-sprint/`, its fixtures and
tests, and this page, in the same PR as the schema and the migration. A change to a field of the cache, the extras or
the call file updates this page and, when it changes what a field means, the format number. `npm run test:write` runs
the tests.

A new, renamed or retyped Settings field updates `SETTINGS_FIELDS` in `scripts/write-sprint/settings.mjs` and this page
in the same PR as the schema change. A new, renamed or relabelled status updates `STATUSES` in
`scripts/write-sprint/rows.mjs`, the labels and meanings in `scripts/write-sprint/statuses.mjs` and this page the same
way. `settings.test.mjs` and `statuses.test.mjs` read the schema from `tina/tina-lock.json`, which `npm run dev` updates
and a schema change commits, and fail when it and the writer disagree. A new section template needs a case in
`carrySections` in `scripts/write-sprint/sections.mjs`, or `sections.test.mjs` fails. A new command goes in `FLAGS` in
`scripts/write-sprint/commands.mjs`, which also lists it in `inspect`'s `commands`.

A new field of the call file goes in `ENTRY_FIELDS` (an entry field, with its type) or `CALL_ARRAYS` in
`scripts/write-sprint/input.mjs`, and in the `call` tables above. `CALL_FIELDS` there is built from them. It is the list
the type check reads and the one `call` reads for the fields it does not know, so a field listed there is checked and
read together. A new retro column goes in `RETRO_ARRAYS` there as well as `RETRO_COLUMNS`, and a new goal field goes in
`GOAL_ORDER` in `scripts/write-sprint/call-apply.mjs`. `call.test.mjs` fails when either order no longer matches the
form in `tina/tina-lock.json` or `RETRO_COLUMNS`.

A new, renamed or relabelled goal outcome or retro column updates `GOAL_LABELS` or `RETRO_COLUMNS` in
`scripts/write-sprint/call-view.mjs` and the `call` tables above. `call.test.mjs` reads the schema from
`tina/tina-lock.json` and fails when those, the `fromCall` fields, the Call notes fields or the snapshot card fields no
longer match it. `listedId` in the same file and `displayId` in `scripts/write-sprint/rows.mjs` copy `itemId` in
`lib/refs.tsx`, which draws the ID column, so a change to one changes all three.
