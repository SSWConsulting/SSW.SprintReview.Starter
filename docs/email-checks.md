# Checking the email

Copy for Email must give an email that renders like the page. `CLAUDE.md` says when to run these checks: after any
change to a page, a section renderer (custom ones included), a primitive, the theme or the copy code.

## Parity check

Run this parity check in a browser on a review (`/review/...`) and a forecast
(`/forecast/...`), with the window at least 1100px wide; a narrower one shrinks the sheet and every
position then differs. It copies the email, renders it in a standards-mode iframe (the `<!DOCTYPE>`
matters: quirks mode lays tables out differently), and compares the position and size of every leaf
element against the page. Parts the copy leaves out are skipped on the page side. The signature sits
after the card, outside the compared tree:

```js
const pick = (el, b) => [...el.querySelectorAll("h1,h2,h3,img,td,p,li,span,th")]
  .filter((e) => (e.children.length === 0 || e.tagName === "IMG") && !e.closest("[data-copy=only],[data-copy=skip],[data-copy=empty]"))
  .map((e) => { const r = e.getBoundingClientRect();
    return [e.tagName, (e.textContent || e.getAttribute("alt") || "").trim().slice(0, 22),
      Math.round(r.top - b.top), Math.round(r.left - b.left), Math.round(r.width), Math.round(r.height)]; });
const sheet = document.getElementById("sheet"); const base = sheet.getBoundingClientRect();
const page = pick(sheet, base);
let cap = null;
navigator.clipboard.write = async (items) => { cap = await (await items[0].getType("text/html")).text(); };
document.querySelector(".copy-email").click();
for (let k = 0; k < 60 && !cap; k++) await new Promise((r) => setTimeout(r, 500));
const f = document.createElement("iframe");
f.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:900px;border:0";
document.body.appendChild(f);
f.srcdoc = '<!DOCTYPE html><html><head><meta charset=utf-8></head><body style="margin:0">' + cap + "</body></html>";
await new Promise((r) => (f.onload = r)); await new Promise((r) => setTimeout(r, 1500));
const es = f.contentDocument.querySelector("table[align=center] table"); const eb = es.getBoundingClientRect();
const email = pick(es, eb).slice(0, page.length);
const diffs = page.map((m, i) => { const e = email[i] || [];
  return m[1] !== e[1] || m.slice(2).some((v, j) => Math.abs(v - (e[j + 2] ?? -999)) > 1) ? { page: m, email: e } : null; })
  .filter(Boolean);
f.remove();
({ compared: page.length, diffs: diffs.length, first: diffs.slice(0, 5) });
```

`diffs` must be 0, and the Copy for Email message must read "Copied - paste with Keep source
formatting". A page-only prompt that the copy leaves out (a Table with no caption, a section holding only a
FROM CALL note) is as tall on the page as it is absent from the email, so the check needs every table
captioned and every section filled. "Copied, but N things Outlook will render differently" means the change used a style
Outlook's filter removes, and the console lists them. Reload the page afterwards, since the check stubs
the clipboard. The masthead matches because the picture takes the span's measured box; if a masthead row
differs by more than 1px, adjust the image `display` and the span `vertical-align` until it does not.

## Header stress test

Stress the headers the way Outlook treats them. Render the copy with `overflow-wrap: break-word` on
the body, and on every `th` remove the `width` and `nowrap` attributes and `white-space` (keep the frozen
`style.width`), set `font-size: 16.8px` (14px, 20% wider) and turn non-breaking spaces back into spaces.
No header may break onto a second line. At 20px the Velocity and AI Tool Usage headers do break, which
proves the test can fail.

## Content tests

Run these on a copy of a sample under a throwaway name (move it to `junk/` after):

- Drop test: blank the goals, the Details values, every image, every team member, every retro column,
  every caption, the rows of every Table, the body of every Call notes block and every FROM CALL note. The
  copied email has none of the placeholder text, no heading of an empty part and no FROM CALL, and the note
  beside the button lists each heading it left out.
- Rich text: in a copy of a review, put bold, italic, a link, a bulleted list, a numbered list and a line
  break into a retro column and a Call notes body (with a heading too), and italic, a link and a list into a
  caption, in the editor. Save. The file
  holds markdown, the page shows each, and the parity check gives 0 diffs. The check only compares leaf
  elements, so also compare every `li`, `p`, `strong`, `em`, `a` and `br` between the page and the copy.
- Figures: in a copy of a review, open a Figures section in the editor. Upload a screenshot through the media
  manager and insert it, put a heading above it, a paragraph with a link under it, and a bulleted list after that.
  Save. The file holds `### `, `![](/uploads/...)` and the paragraph as markdown, the picture is in the file under
  `public/uploads/`, and the page shows the frame, the title, the caption with Figure: and the list. The parity
  check gives 0 diffs, and the `li`, `p`, `strong`, `em`, `a` and `br` comparison differs only in the masthead date.
  Blank the body: the page shows the placeholder, and the copy leaves the section out.
- Image types: in a copy of a review, put two WebPs into a Figures body from `public/uploads/`, one narrower and one
  wider than twice its displayed width, with a PNG, a JPEG and an animated GIF, and a WebP from another origin at a
  URL with no extension (a server that sends CORS headers). In the copy each WebP is a `data:image/png`, the narrow
  one at its own size and the wide one at twice its displayed width, and the PNG, JPEG and GIF hash the same as their
  files. The logo, the title, the dates and an SVG figure are unchanged, and the parity check gives 0 diffs. A picture
  from another host that sends no CORS headers stays linked. For assets.tina.io, run the server with
  `NEXT_PUBLIC_TINA_CLIENT_ID` set to a project that has pictures there (a public site's id is in its image URLs) and put
  a WebP whose name has spaces, a JPEG, a PNG and an SVG from it into the body at their assets.tina.io URLs. The copy has
  each WebP and the SVG as a `data:image/png`, the JPEG and PNG hash the same as the files on the host, and a picture
  under another client id stays linked.
- Old shape: a retro column saved as a list shows the notice, and a Figures section saved as `items` still draws;
  `npm run migrate` moves both, and the copy of a document before and after it is the same
  (compare a hash of the HTML, apart from the picture's `alt`, which now holds the whole caption).
- Old shape: a document saved with the Sprint Details fields at the top level shows its Details rows empty, the Duration
  row saying to run `npm run migrate`, until the migration moves them into `details`. After it, the copy is the same as the old code gave, apart from the
  Attendees cell (names in spans become one paragraph, so compare a hash with that cell reduced to its text).
- Old shape: a document saved before the SSW look (goals with a backlog status, `list` for velocity)
  renders with no console error and every non-empty section in the copy.
- Long title: a 54 character team name wraps the title in the page and in the redrawn picture alike.
- Narrow window: copy a review with the window 700px wide and again at 1100px. The two copies must be
  identical (compare a hash of the HTML), and the title picture one line, 658px by 38px.

## Pasting into Outlook

The check proves the copied HTML renders like the page in Chrome. It cannot see what Outlook's paste
filter strips, and the guard only knows the drops found so far. So when a change uses a style property
the sheet has not used before, also paste into a fresh Outlook web draft with Keep source formatting and
look. Add anything newly dropped to `lib/outlook-safe.ts`.

## Not yet checked in Outlook

These are new to the sheet and have not been pasted into Outlook yet. Paste both documents into a fresh
Outlook web draft with Keep source formatting and compare with the page. Anything dropped goes into
`lib/outlook-safe.ts`, and the part gets a fallback.

- `opacity` on the unavailable team avatar. Fallback: a full-opacity avatar, with the strike and red
  text carrying the state.
- `border-radius` on the avatar, the cards, the figure frame and the card table. Desktop Word shows
  square corners, which is accepted.
- `overflow: hidden` on the card table.
- `border-left` and `border-top` on a cell or a nested table (goal cards, quote, team cards).
- `text-decoration: line-through` on the unavailable name and handle.
- `em`, `br` and `ol` in the retro columns and captions, and the margin on `ul` and `ol` that spaces them.
- `bgcolor` with `background-color` on the masthead band.
- `letter-spacing` on the snapshot labels.
- The redrawn masthead title in Outlook Web, desktop and Mac.
