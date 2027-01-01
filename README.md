# Interchange

A file converter in one HTML page. It opens 45 formats, saves 32, and uploads nothing: every conversion runs in the browser, on your own device.

![The start page: a map of all formats, drawn as five coloured lines](docs/images/start.png)

Developed by **Vinayak Patel** and **Claude**, an AI made by Anthropic. Free for everybody under the [MIT licence](LICENSE).

There are two editions, built from the same source:

| Edition                     | What it is                                                                                              | For                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **One file**                | `dist/interchange.html`, about 11 MB, with everything inside                                            | saving, sending, and using without the internet           |
| **Website**, `npm run site` | a folder to upload. The first visit loads about 200 KB, and each engine only when a conversion needs it | a public website, found by search engines and installable |

## Use it

1. Download [`dist/interchange.html`](dist/interchange.html). On GitHub, open the file and choose “Download raw file”.
2. Open it in a current version of Chrome, Edge, Firefox or Safari. There is nothing to install, and it works without an internet connection.
3. Choose a file, pick a format, check the preview, and download the result.

On the start page, **Plan a conversion** shows what is kept and what is not before you begin.

The [user guide](docs/user-guide.md) covers the rest: several files at once, scans, settings, and what to expect from each kind of conversion.

## What it converts

| Group     | Opens and saves                                                        | Only opens                                                               | Only saves |
| --------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------- |
| Documents | PDF, Word, OpenDocument, Rich Text, EPUB, PowerPoint                   | old Word and PowerPoint files, OpenDocument slides, email, Outlook email |            |
| Text      | Markdown, web pages, plain text, SRT and WebVTT subtitles              | saved web pages, Jupyter notebooks                                       | LaTeX      |
| Tables    | Excel, old Excel files, OpenDocument sheets, CSV, TSV, SQLite, Parquet | Excel binary, Apple Numbers, dBase                                       |            |
| Data      | JSON, JSON Lines, YAML, XML, TOML, contacts                            | calendars                                                                | SQL        |
| Pictures  | JPG, PNG, WebP, TIFF, BMP, icons                                       | HEIC, AVIF, GIF, SVG                                                     |            |

[Formats and settings](docs/formats.md) describes each one, and [Conversions](docs/conversions.md) lists what can become what. Scanned PDFs and photos of text are read with OCR.

## What to expect

- **PDF to Word, Markdown or Excel** rebuilds paragraphs, headings, lists and tables from where the words stand on the page. You get text to edit, not a copy of the layout. Look over complicated tables.
- **Word to PDF** sets the text again in a clean layout with built-in fonts. When the exact pages matter, use Save as PDF in Word.
- **OCR** reads clear print. It does not read handwriting.

Before you download a result, the page says what was kept and what was left out.

## Put it online

```sh
npm ci
npm run site -- https://convert.example.org
```

Then upload `dist/site/public`. Configurations for Apache, nginx, Caddy, Docker, Netlify and Cloudflare Pages are included and send strict security headers. [Deployment](docs/deployment.md) goes through it step by step. Every release also has the finished website as a ZIP.

## Work on it

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
npm ci                           # install the tools and engines
npx playwright install chromium  # the browser for the tests, once
npm run build                    # write dist/interchange.html
npm run test:unit                # a second, without a browser
npm test                         # build the website, then run all tests
```

The source is plain JavaScript without a framework. [Development](docs/development.md) explains the daily work and how to add a format, and [Architecture](docs/architecture.md) explains how everything fits together.

## Documentation

| To                                            | Read                                                                                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| use the page                                  | [User guide](docs/user-guide.md), [Formats and settings](docs/formats.md), [Conversions](docs/conversions.md), [Troubleshooting](docs/troubleshooting.md)                                        |
| understand the system                         | [Architecture](docs/architecture.md), [Modules](docs/modules.md), [Data models](docs/data-models.md), [Engines](docs/engines.md), [Interface](docs/interface.md), [Decisions](docs/decisions.md) |
| change it                                     | [Development](docs/development.md), [Testing](docs/testing.md), [Reference](docs/reference.md), [Contributing](CONTRIBUTING.md)                                                                  |
| run it for others and keep it going           | [Deployment](docs/deployment.md), [Maintenance](docs/maintenance.md), [Security and privacy](docs/security.md)                                                                                   |
| take over the project, or continue with an AI | [Handoff](HANDOFF.md)                                                                                                                                                                            |
| convert files from a script                   | [Scripting](docs/scripting.md)                                                                                                                                                                   |

What changed in each version is in the [change log](CHANGELOG.md).

## Licence

[MIT](LICENSE). Copyright 2026–2027 Vinayak Patel. You may use, change, sell and host it, as long as the notice stays with it. It comes without any warranty: look over important results before you rely on them.

The libraries and typefaces inside the page keep their own licences, listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). One of them, libheif for iPhone photos, is under the LGPL 3.0 and used unchanged.
