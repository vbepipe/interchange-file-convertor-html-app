# Handoff

Where Interchange stands, for the person or the AI that continues it. Version 1.2.0, 1 January 2027.

**To continue in a new chat with Claude**, attach two files: this one and `interchange-repository.zip`. A chat starts with an empty workspace, so this page alone is not enough to change anything. Then write, for example:

> This is the handoff of my project Interchange, with its repository. Read HANDOFF.md first, unpack the ZIP, and run the checks named there before you change anything. Then: _(your task)_

- [The project in one minute](#the-project-in-one-minute)
- [What has been decided](#what-has-been-decided)
- [Start here](#start-here)
- [Where things are](#where-things-are)
- [Rules that must not break](#rules-that-must-not-break)
- [Traps](#traps)
- [What was checked, and what was not](#what-was-checked-and-what-was-not)
- [Open tasks](#open-tasks)
- [How to check a change](#how-to-check-a-change)
- [Delivering a new version](#delivering-a-new-version)
- [History](#history)

## The project in one minute

A file converter that runs completely in the browser: 45 formats to open, 32 to save, and no file ever leaves the device. Plain JavaScript without a framework, about 23,000 lines in `src`, and 17 open-source libraries packed beside it. Every file is read into one of three shared models (document, workbook, data) and written from there.

Two editions come from the same source:

| Edition  | Made by         | Result                                                         | For                                                      |
| -------- | --------------- | -------------------------------------------------------------- | -------------------------------------------------------- |
| One file | `npm run build` | `dist/interchange.html`, about 11 MB, in Git                   | saving, sending, offline use, Claude artifact            |
| Website  | `npm run site`  | `dist/site/public`, about 200 KB for a first visit, not in Git | a public server. `dist/site/START-HERE.md` has the steps |

## What has been decided

By the owner, Vinayak Patel:

- **Free for the public, under the MIT licence.** Developers: Vinayak Patel and Claude (AI by Anthropic). Both are named in the footer, in the structured data, in `package.json` and in the README. The copyright line in `LICENSE` names Vinayak Patel alone, because an AI cannot hold a copyright.
- **All documentation belongs to the repository**, for GitHub.
- **Markdown with its pictures** has to come out right in PDF, HTML and the other formats. People had complained about missing pictures. This is the most important conversion to keep working.
- The project is going to be judged and scored, so quality comes before speed.

By Claude, with the reasons in [Decisions](docs/decisions.md): one file first, no network, own readers and writers, one shared scope instead of modules, a planner instead of hundreds of pages for search engines.

## Start here

```sh
unzip interchange-repository.zip && cd interchange
npm ci
npx playwright install chromium        # also firefox and webkit for a full run
npm run test:unit                      # a second
npm run check                          # code, formatting, documentation, and whether dist matches the source
npm test                               # builds the website, then runs everything
```

If `npm run check` and `npm run test:unit` pass, the copy is complete. Node.js 22 or newer is needed.

## Where things are

| To change                                 | Look at                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| a text on the page, the questions         | `src/page.html`                                                                            |
| title and description for search engines  | `site/head.html` (website), `src/head.html` (one file)                                     |
| the map, the planner, the advice          | `src/65-guide.js` for the markup, `src/70-app.js` for what happens                         |
| colours and layout                        | `src/style.css`, [Interface](docs/interface.md)                                            |
| a format, a setting, what can become what | `src/60-formats.js`, [step by step](docs/development.md#add-a-format-to-open)              |
| how a format is read or written           | `src/20…` to `src/34…`, `src/40…` to `src/47…`, [Modules](docs/modules.md)                 |
| pictures in documents                     | `src/17-pictures.js` (checking), `Beside` and `pairFiles` in `src/60-formats.js` (finding) |
| security headers, caching, servers        | `HEADERS` in `scripts/site.mjs`, templates in `site/server` and `site/public/htaccess`     |
| a library                                 | `scripts/engines.mjs`, [Engines](docs/engines.md)                                          |

Start with [Architecture](docs/architecture.md). [Reference](docs/reference.md) lists every shared function.

## Rules that must not break

1. **Nothing is sent anywhere.** No statistics, no fonts or scripts from elsewhere, no advertising. The policy blocks them, and the page promises it.
2. **Nothing gets lost in silence.** What a conversion drops is named beforehand in `guidance` or afterwards in a note.
3. **A file ends in a result or in a sentence that helps**, whatever is in it. Never trust a number, a name or an address from a file.
4. **The one-file edition works from disk**, where browsers allow no modules, no `fetch`, and no worker files.
5. **Edit the source, never `dist`.** Then `npm run build` and `npm run docs`, and commit both together.
6. **Tell people only what is true.** No invented reviews, ratings, user numbers or certificates, also not in the structured data.

## Traps

- **All files in `src` share one scope.** A name may exist only once; the build stops otherwise. Files may use only what comes before them, except inside functions.
- **Functions given to `makeWorker` run elsewhere.** They cannot see anything outside themselves, not even constants in the same file.
- **`PARTS = null` in `src/00-base.js` is replaced by text** when the website is built. Do not reformat that line.
- **`src/page.html`, `src/head.html` and `site/head.html` are not formatted by Prettier**, because the build looks for marks in them. An inline script that changes gets a new checksum in the policy by itself.
- **`65-guide.js` also runs in Node.js** while building. It may use only what `scripts/prerender.mjs` offers.
- **Snapshots** (`test/snapshots`) show what the readers understand. When one changes, read every line before accepting it.
- **The PDF reader** is full of measured rules. One improvement easily breaks three other files: [compare many](docs/testing.md#comparing-many-pdfs).
- **Claude’s artifact viewer** has its own policy: no pictures from the web, no service worker, and downloads only of certain types. `HOSTED` marks these places. Publish only `dist/interchange.html` there, never the website.
- **Canvas and `<foreignObject>`**: drawings with text boxes are loaded from a `data:` address on purpose. From a `blob:` address, Chromium locks the canvas.
- **A page that parses thousands of nested style blocks crashes Chromium.** Parse markup from files only with `parseMarkup`.

## What was checked, and what was not

Checked for 1.2.0, from a clean copy:

| What                                                        | Result                                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| All tests, one-file edition                                 | 1,756 in each of Chromium, Firefox and WebKit. No failures; Firefox and WebKit skip two: the clipboard, and the service worker |
| All tests, website edition                                  | 1,756 in Chromium. One check was worded wrongly for this edition. It was corrected, and it and all attacks then passed         |
| Results opened by other programs (`verify.py`)              | 1,210 files, all accepted                                                                                                      |
| The same results as 1.1.0                                   | 1,161 PDFs, 666 web pages and e-books: no change that was not meant                                                            |
| Real Markdown files to PDF, HTML and Word                   | 382 files, no error                                                                                                            |
| nginx, Apache 2.4 and Caddy 2.6 with the delivered settings | pages, packed copies, caching, headers, hidden files, and refusal of everything but reading                                    |
| Lighthouse, local nginx                                     | 100 in Performance, Accessibility, Best Practices and SEO, for desktop and for a slowed-down phone                             |
| Claude’s artifact viewer                                    | opens, plans and converts                                                                                                      |

Not checked, because it was not possible there:

- results in the real Microsoft Office, Apple’s programs or Adobe Reader
- a real iPhone, iPad or Mac; WebKit on Linux stands in for Safari
- the service worker in Firefox and Safari
- building the Docker image (its nginx configuration was tested)
- the workflows on GitHub, Netlify and Cloudflare Pages
- a public server with a real domain

## Open tasks

For the owner:

1. **Choose the address** and run `node set-address.mjs https://…`, or ask for a build with it.
2. **Put the repository on GitHub**, then add its address to the footer (`src/page.html`) and to `package.json`, and a way to report problems.
3. **Try it in real life**: a few results in Word, Excel and PowerPoint, and the website on an iPhone.
4. **Check the legal side** of running a website in your country, such as a page that says who runs it.
5. After going online: Search Console, Bing Webmaster Tools, and a look at the security headers.

Worth doing next, in this order ([more ideas](docs/maintenance.md#ideas)):

1. Join, split and turn PDFs without changing their pages. People ask converters for this most.
2. More languages for scans, as further engines of the website.
3. The page in other languages.
4. Tables with only horizontal lines in PDFs.

Known limits are in [Maintenance](docs/maintenance.md#known-limits).

## How to check a change

| After a change to     | Run                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------ |
| anything              | `npm run format`, `npm run build`, `npm run docs`, `npm run check`, `npm run test:quick`   |
| a reader              | also `npm run test:attack` and a look at the snapshots                                     |
| a writer              | also `npm run test:write`, and `test/verify.py` with `KEEP`                                |
| the page or its style | also `test/access.test.mjs`, and look at it: light, dark, and 390 pixels wide              |
| the website           | also `npm run test:site`, and `EDITION=site npm test`                                      |
| before a release      | everything, in three browsers, from a clean copy: [Releases](docs/maintenance.md#releases) |

## Delivering a new version

1. New number in `package.json` and `package-lock.json`, and an entry with the date in `CHANGELOG.md`. The website build needs that entry.
2. Build, documentation, checks, tests.
3. Hand over: the repository as a ZIP, the folder `dist/site` as a ZIP, and `dist/interchange.html`.
4. If the owner uses the Claude artifact “Interchange file converter”, update that one instead of making a second.
5. Bring this page up to date.

## History

| Version | Date       | What                                                                      |
| ------- | ---------- | ------------------------------------------------------------------------- |
| 1.0.0   | 2026-12-28 | The converter in one file, with documentation and tests                   |
| 1.1.0   | 2027-01-01 | Markdown with its pictures, diagrams, coloured code and call-outs         |
| 1.2.0   | 2027-01-01 | The website edition, the trip planner, tests against attacks, MIT licence |

Details are in the [change log](CHANGELOG.md).
