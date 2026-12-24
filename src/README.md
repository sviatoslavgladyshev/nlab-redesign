# Frontend guide

How the site's interface is put together and where to change things. For the project overview, the database and
the content pipeline, see the [main README](../README.md).

- [Quick start](#quick-start)
- [How it works in one minute](#how-it-works-in-one-minute)
- [Where do I change…?](#where-do-i-change)
- [Pages and routes](#pages-and-routes)
- [Folders](#folders)
- [Styles](#styles)
- [Shared helpers](#shared-helpers)
- [Recipes](#recipes)
- [The library, as a worked example](#the-library-as-a-worked-example)
- [The editor](#the-editor)
- [Saved preferences](#saved-preferences)
- [Before you push](#before-you-push)
- [Troubleshooting](#troubleshooting)

## Quick start

Node 22 is what the deploy uses.

```sh
npm install
npm run dev        # http://localhost:5173, reloads as you save
```

On a fresh clone, run `npm run snapshot` once as well. It generates `public/snapshot/` (page index, library,
search index, forum), which is not in git; without it the library, search and suggestions have no data.

| Command | What it does |
|---|---|
| `npm run dev` | development server |
| `npm run snapshot` | regenerate the data in `public/snapshot/` |
| `npm run build` | production build into `dist/`, then the static article and SEO pages |
| `npm run build:pages` | `snapshot` + `build`; this is what GitHub Actions runs |
| `npm run preview` | serve `dist/` at http://localhost:4173 |

Settings come from `.env` (public values, committed) and `.env.local` (private, ignored by git). Restart the dev
server after changing either. Only names starting with `VITE_` reach the browser, so never give a secret that prefix.

## How it works in one minute

There is **no framework**: plain HTML, CSS and JavaScript modules, bundled by Vite.

The site is **one page**. `index.html` is the only HTML file the browser loads; after that JavaScript changes the content.

1. `index.html` holds the frame: top bar, the light behind the headers (`#sky`), an empty `#view`, the footer. The frame
   is never replaced.
2. `src/main.js` starts the shell (`src/ui/app.js`: styles, icons, top bar, dark mode, mobile menu, sign-in) and the router.
3. `src/router.js` reads the address, loads the matching **view** from `src/pages/<name>/` and shows it in `#view`. It also
   handles link clicks, Back and Forward, scroll positions and the fade between views.
4. A view is a folder with `view.html` (its static markup), its CSS and `index.js`. It is started once and then kept, so
   coming back to it is instant and filters, scroll position and typed text are still there.

`index.js` of a view exports:

```js
export { default as html } from './view.html?raw';
export { default as css } from './my-view.css?inline';   // only applied while the view is shown
export function init(root) {                             // runs once; root is the view's own element
  return { enter() {}, leave() {} };                     // each time it is shown / left
}
```

Search inside `root`, not `document`: other views are kept too. Listeners on `document` or `window` must check that the
view is showing (see `here()` in `src/pages/library/index.js`).

Ordinary links just work. To change page from a script, use `go('library/')` from `src/core/navigate.js`, not
`location.href`, which would reload the site.

Interactive pages keep a plain `state` object and a `render()` function: an event changes `state`, then calls `render()`.

## Where do I change…?

| I want to change… | Go to |
|---|---|
| Home page text and sections | `src/pages/home/view.html` |
| Home page behaviour | `src/pages/home/` |
| 3D models of the fields | `src/ui/field-art.js`; `mesh.js` has the points and triangles they are made of |
| Library | `src/pages/library/` (static parts in `view.html`) |
| How an article looks | `src/pages/wiki/article.css` |
| How an article is assembled (contents, references, context) | `src/pages/wiki/render.js`, `article.js` |
| How nLab source becomes HTML | `src/core/markup.js`; formulas in `src/core/tex.js` |
| Search page | `src/pages/wiki/search.js`; ranking and query language in `src/core/search-engine.js` |
| Search suggestions in every search box | `src/ui/suggest.js` |
| The search menu (`/`): the rows shown before typing | `START` in `src/ui/suggest.js` |
| Recent searches (this browser, or the account when signed in) | `src/core/recent-searches.js` |
| Symbols behind the headers, by page, and where each one leads | `src/ui/symbols.js`; the light itself in `src/ui/sky.js` |
| What scrolling does on the home page | `src/pages/home/scroll.js` |
| Editor | `src/pages/editor/`, see [The editor](#the-editor) |
| Charts: drawing and animation | `src/ui/chart.js` |
| Keyboard shortcuts | the `onKeys({…})` call of that page; in the editor the `KEYS` table in `editor.js` |
| Reactions and the press-and-hold sheet | `src/ui/hold.js`, used in `forum/index.js` and `library/index.js` |
| Write page, drafts list | `src/pages/wiki/write.js` |
| Forum | `src/pages/forum/` |
| CQTS | `src/pages/cqts/`: people in `people.js`, the quantum computer in `cryostat.js`; its parts are made in a worker (`cryostat-mesh.js`, `cryostat-worker.js`), so the page never waits |
| Profile and settings | `src/pages/wiki/profile.js`, `profile.css` |
| Top bar links or footer | `index.html` |
| Moving between pages, the fade | `src/router.js`; the back links in `src/ui/back.js` |
| Sign-in dialog, account menu | `src/ui/account.js` |
| Colours, fonts, corners | `src/styles/` (see [Styles](#styles)) |
| Page titles, descriptions, link previews | `PAGES` in `vite.config.js` |

## Pages and routes

| Address | View |
|---|---|
| `/` | `src/pages/home/` |
| `/library/` | `src/pages/library/` |
| `/forum/` | `src/pages/forum/` |
| `/cqts/`, `/cqts/people/`, … | `src/pages/cqts/` |
| `/wiki/<Page+name>/`, `/search`, `/recent`, `/all`, `/write`, `/suggestions`, `/profile` | `src/pages/wiki/` |

In the last row `src/pages/wiki/index.js` reads the address and calls the matching module.

Every address opens the same `index.html`. The dev server does this through `APP_ROUTES` in `vite.config.js`. For the live
site `scripts/seo.mjs` writes a copy per address after the build, with its own title and preview for search engines; any
other address gets the same app as the 404 page.

**Write links without a leading slash**: `library/`, not `/library/`. The live site sits under `/nlab-redesign/`, and the
build adds a `<base>` tag that makes relative links work in both places. The same goes for `fetch('snapshot/…')`. The
exceptions are `/src/…` in `index.html`, which Vite rewrites. For articles, always use `pageUrl(name)`.

## Folders

```
index.html  the frame around every page
public/     served as is (images, brand, snapshot data)
src/
  main.js   starts the site
  router.js shows the view for the address
  core/     data and logic, no interface
  ui/       interface shared by all pages
  styles/   site-wide CSS
  pages/    one folder per view: view.html, index.js, CSS
  data/     image credits
```

Keep to the direction `pages → ui → core`. If two sections need the same thing, move it to `ui/` or `core/`.

## Styles

`src/ui/app.js` loads the site-wide files, in this order. The section's own CSS sits beside its script.

| File | Holds |
|---|---|
| `base.css` | layout, typography, buttons, top bar, footer |
| `theme.css` | colour variables, dark mode, ADHD reading, mobile, page transitions, scroll animations |
| `science.css` | white paper, thin rules, pill buttons |
| `quiet.css` | the home page's style on every page, and the last word on most things: headers with light and symbols (`ui/sky.js`), articles, dialogs, the account menu, onward links (`.go`), the filled button (`.solid`), the footer |
| `nav-pill.css` | the top bar: transparent at the top of a page, a pill of glass that draws in after scrolling (class `scrolled`, set in `app.js`); its small width is `BAR_SMALL` in `app.js` |

Each part of the site has one colour from the nLab's logo, set by `toneOf()` in `src/router.js`: the library and all pages are green,
the forum and recent changes red, CQTS violet, the rest blue.

### Variables

Use variables, not fixed colours, and dark mode mostly takes care of itself.

| Variable | For |
|---|---|
| `--paper`, `--paper-2`, `--surface` | page background, quiet fill, cards and inputs |
| `--ink`, `--ink-2`, `--muted`, `--faint` | text, from strongest to weakest |
| `--rule`, `--outline` | hairlines, control borders |
| `--primary` | chosen or main controls: the same as ink. Controls are black and white |
| `--hue` | the page's own colour, for symbols, search marks and links under the pointer, never for buttons |
| `--fill`, `--fill-2` | neutral background of quiet controls; the chosen one of several is solid ink. No tinted, see-through pills with coloured text |
| `--display`, `--ui`, `--text`, `--mono` | headings, interface, reading text (all Geist, loaded in `fonts.css`), code |
| `--btn-r`, `--sci-r`, `--sci-card` | corner radius of buttons and fields (pills), of small tags, of cards |

Light values are in `theme.css` under `[data-theme="prism"]`, partly replaced at the top of `science.css`. Dark values
are in `theme.css` under `html[data-mode="dark"]`. To change a light colour, look in `science.css` first.

### "My CSS has no effect"

Most likely `science.css` or `quiet.css` wins: their selectors start with `html[data-theme] body:not(…)`, which outranks a
plain class. Change the rule there, or start your selector the same way. Avoid `!important`.

### Page state on `<html>`

| Attribute | Values | Set by |
|---|---|---|
| `data-mode` | `light`, `dark` | the inline script in `index.html`, then `app.js` |
| `data-lib-view` | `traditional`, `playful` | the inline script in `index.html`, then `src/pages/library/index.js` |

The inline scripts run before the first paint, so the page never flashes the wrong style. Keep them inline.

## Shared helpers

| Import | From | Use |
|---|---|---|
| `icons()` | `ui/app.js` | draws every `<i data-lucide="name">`; **call it after inserting HTML that contains icons** |
| `busy(button)` | `ui/app.js` | spinner on a button; returns a function that restores it |
| `withPageLoading(label, task)` | `ui/page-loading.js` | loading message, shown only if the task is slow |
| `fillPreview(el, name)` | `ui/preview.js` | puts an article's first sentences into `el` |
| `countUp(el, value)` | `ui/count-up.js` | number that counts up when scrolled into view |
| `sky(header, …)` | `ui/sky.js` | moving light and symbols behind a header |
| `onKeys({ 'mod+k': fn })` | `ui/keys.js` | shortcuts; `showKeys()` opens the sheet that lists them |
| `onHold(root, selector, open)` | `ui/hold.js` | press and hold, with mouse, finger or right click |
| `ask({ … })`, `fieldError(input, text)` | `ui/ask.js` | the site's own dialog and error message, instead of the browser's |
| `tour(steps)` | `ui/tour.js` | the short tour of the editor for a first visit |
| `readData(file)` | `core/data-file.js` | rows of a CSV, TSV, JSON or Excel file |
| `keepImage(file)`, `publishImages(source)` | `core/images.js` | pictures wait in the browser and are uploaded when the page is published |
| `mark(…)`, `markOf(…)` | `core/marks.js` | personal signs and bookmarks in the library, only in this browser |
| `phrase(text)` | `core/tex.js` | a title or excerpt with its formulas as readable text, never code |
| `esc(text)` | `core/nlab.js` | escapes text for HTML |
| `pageUrl(name)` | `core/nlab.js` | address of an article |
| `displayTitle(name, isPerson)` | `core/nlab.js` | readable title |
| `fetchSource(name)` | `core/nlab.js` | an article's source, from the database or the GitHub mirror |
| `renderSource(source)` | `core/markup.js` | nLab source → HTML |
| `drafts` | `core/drafts.js` | drafts in the browser, synced when signed in |
| `dbEnabled`, `currentUser()` | `core/db.js` | is there a database, who is signed in |
| `track(event, props)` | `core/analytics.js` | analytics; never send search terms, page names or content |
| `setHero`, `btn`, `link`, `toast` | `pages/wiki/shell.js` | header, buttons and messages, wiki app only |

**Always wrap names, titles and anything a person typed in `esc()`** before putting it into `innerHTML`. Page names come
from a public wiki, so skipping this is a security hole.

## Recipes

### Add an icon

Icons are from [Lucide](https://lucide.dev/icons). In `src/ui/app.js`, add the name in **two** places, the `import` and
the `ICONS` object. Then write `<i data-lucide="kebab-case-name"></i>`. An icon that stays invisible is usually missing
from `ICONS`, or `icons()` was not called after inserting it.

### Add a button

```html
<button type="button" class="tbtn"><i data-lucide="shuffle"></i><span>Random page</span></button>
<a class="tbtn primary" href="write"><i data-lucide="pen-line"></i><span>Write</span></a>
```

`.go` is a quiet link with an icon, `.solid` the filled button. The icon stands right beside the text, without a disc or arrow.

### Change the top bar or footer

Edit `index.html`; there is only one copy. The mobile menu copies the top bar's links by itself.

### Add a view to the wiki app (like `/recent`)

1. Create `src/pages/wiki/my-view.js`; `all-pages.js` is a short one to copy.
2. Add a branch for it in `src/pages/wiki/index.js`.
3. Add the address to `APP_ROUTES` in `vite.config.js`, or the dev server returns the wrong page.
4. Add it to `sections` in `src/core/analytics.js` if its page views should be counted separately.

### Add a section (like `/library/`)

1. Create `src/pages/my-section/` with `view.html`, `my-section.css` and `index.js`; `src/pages/library/` shows the pattern.
2. Add it to the views and the address matching at the top of `src/router.js`.
3. In `vite.config.js`, add it to `PAGES` and `APP_ROUTES`; in `scripts/seo.mjs`, to the list of copies to write.
4. Link to it from the top bar, and add its prefix to `rewriteHref` in `src/core/nlab.js`.

### Add a shared stylesheet

Import it in `ui/app.js` *and* link it in the `<head>` of `index.html`, in the same order. A sheet that only JavaScript
loads arrives after the first paint, and the page visibly jumps.

### Add an animation

Put it inside `@media (prefers-reduced-motion: no-preference)`, so people who turn motion off do not get it. In
JavaScript, check `matchMedia('(prefers-reduced-motion: reduce)').matches`.

## The library, as a worked example

| File | Role |
|---|---|
| `src/pages/library/view.html` | header, the Books / List switch (`playful` / `traditional` in the code), empty containers |
| `src/pages/library/index.js` | loads the data; holds the filters in `state`; `render()` draws everything |
| `src/pages/library/shelves.js` | the playful view: the books and their shelves |
| `src/pages/library/book.js` | an open book: the article laid out on its pages, page turning, "Full article" |
| `src/pages/library/library.css` | styles for all of it |

`readUrl()` and `writeUrl()` keep the filters in the address, so a filtered library can be shared or bookmarked.
The view is a personal preference and is kept out of the address.

**The switch.** A click sets `data-lib-view` on `<html>`, saves it, and calls `render()`. Both views use the same filters,
sorting and "Show more".

**The books** are real 3D boxes. If one cannot be hovered or clicked, something flat in the same row is lying over it: rows
have `pointer-events: none` and books `auto` for that reason.

**A link to a page in a book** (`?sub=…&page=…`) opens the book, also for someone who usually sees the list.

| Also | Role |
|---|---|
| `src/pages/library/solid.js` | draws a book as a lit, rounded solid |
| `src/pages/library/leaf.js` | the page that bends as it turns |

## The editor

| File in `src/pages/editor/` | Role |
|---|---|
| `editor.js` | the workspace: toolbar, modes, outline, shortcuts, “/” menu, tour, saving, publishing |
| `visual.js` | Text mode: the article itself, edited in place, block by block; untouched blocks keep their exact source |
| `object-menu.js` | the toolbar of a picture, table or chart that was clicked |
| `picture.js`, `data.js` | the dialogs for a picture and for a data file |
| `notes.js` | side notes and suggestions, right of the page |

Text and LaTeX mode edit one source. After a change, open a long page with `?suggest`, change one word and look at
“Changes”: only that line may differ.

A chart is a table in a block: `+-- {: .chart .column}` … `=--`; other kinds are `bar`, `line`, `points` and `pie`. On the
original nLab it shows as the table. Text around an object is `+-- {: .wrap-left …}` or `.wrap-right`.

Publishing pictures needs `supabase/images.sql` in the database. Without it, a page with a new picture stays a draft and says so.

## Saved preferences

Kept in the browser's `localStorage`. To see the site as a new visitor, open a private window.

| Key | Holds |
|---|---|
| `nlab-mode` | light or dark; absent means "follow the computer" |
| `nlab-library-view` | `traditional` or `playful` |
| `nlab-editor-tour` | the editor's tour was shown |
| `nlab-marks` | signs and bookmarks in the library, kept topics of the forum |
| `nlab-focus-read`, `nlab-focus-intro` | ADHD reading, and whether its introduction was shown |
| `nlab:article:v1:…`, `nlab:swr:v1:…` | cached public data, safe to delete |

Drafts are in `localStorage` too. **Clearing all site data deletes drafts that were not synced to an account.**

## Before you push

There is no automated test suite or linter for the interface, so check by hand:

- [ ] light and dark mode
- [ ] a phone-sized window (about 390 px), with no sideways scrolling
- [ ] keyboard only: Tab reaches everything and the focus is visible
- [ ] pictures in dark mode: drawings are adapted, photographs on people's pages are not
- [ ] no errors in the browser console
- [ ] `npm run build` finishes; `npm run preview` if you touched links, routes or `vite.config.js`

Pushing to `main` publishes the site (`.github/workflows/`). Work on a branch and open a pull request.

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| `npm run dev` hangs, or fails with `ECANCELED … read` | The project is in a folder synced by iCloud (Desktop, Documents) and macOS has offloaded its files. Best: move the project elsewhere, e.g. `~/Projects`. Otherwise reinstall `node_modules`, then run `xattr -w 'com.apple.fileprovider.ignore#P' 1 node_modules` |
| "The library index could not be loaded", or empty search | `public/snapshot/` is missing: `npm run snapshot` |
| Works in dev, broken links or images on the live site | A path starts with `/`; make it relative |
| Icon does not appear | Not in `ICONS`, or `icons()` was not called |
| CSS has no effect | See ["My CSS has no effect"](#my-css-has-no-effect) |
| Change in `.env` is ignored | Restart the dev server |
| Port 5173 is busy | Another dev server is running; Vite picks the next port and prints it |
| Strange errors after updating packages | Stop the server and run `npx vite --force` |
