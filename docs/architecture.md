# Architecture

This page explains how Interchange is built and why. Read it before changing anything larger than a line. [Modules](modules.md) then goes through the source files one by one.

- [The idea in one minute](#the-idea-in-one-minute)
- [What shaped the design](#what-shaped-the-design)
- [The parts](#the-parts)
- [What happens to a file](#what-happens-to-a-file)
- [The shared models](#the-shared-models)
- [Formats, routes and settings](#formats-routes-and-settings)
- [The engines and how they are loaded](#the-engines-and-how-they-are-loaded)
- [States, the queue and stopping](#states-the-queue-and-stopping)
- [Reading a PDF](#reading-a-pdf)
- [Reading scans](#reading-scans)
- [Writing a PDF](#writing-a-pdf)
- [Mistakes and losses](#mistakes-and-losses)
- [Memory and speed](#memory-and-speed)
- [Where the page runs](#where-the-page-runs)
- [What a browser must offer](#what-a-browser-must-offer)

## The idea in one minute

Interchange is one HTML file of about 11 MB, and also a website made from the same source. It contains the interface, the code that reads and writes the formats, and fifteen open-source libraries. There is no server.

Every file is read into one of three **shared models**: a document, a workbook, or data. Every result is written from one of these models. A reader does not know what its result will become, and a writer does not know where its input came from. So a new reader gives a whole row of new conversions, and a new writer a whole column.

```mermaid
flowchart LR
  subgraph files [Files]
    pdf[PDF]
    word[Word, HTML, Markdown, EPUB, email]
    sheet[Excel, CSV, SQLite, Parquet]
    json[JSON, YAML, XML, TOML]
    pic[Pictures]
  end
  subgraph models [Shared models]
    doc([document])
    book([workbook])
    data([data])
  end
  subgraph results [Results]
    r1[PDF, Word, Markdown, HTML, slides]
    r2[Excel, CSV, SQL, SQLite, Parquet]
    r3[JSON, YAML, XML, TOML]
    r4[Pictures]
  end
  pdf -->|layout, or OCR| doc
  word --> doc
  sheet --> book
  json --> data
  pic -->|OCR| doc
  doc <--> book
  book <--> data
  data --> doc
  doc --> r1
  book --> r2
  data --> r3
  pdf -->|draw the pages| r4
  pic --> r4
```

## What shaped the design

Six requirements explain almost everything that looks unusual in the source. [Decisions](decisions.md) weighs the alternatives.

1. **One file.** People save the page, mail it, and open it years later. So nothing may be loaded from beside it, and the libraries travel inside. Since 1.2.0 there is a second edition for websites, [made from the same source](#two-editions).
2. **It works when opened from disk.** Browsers give a `file://` page the fewest rights: no modules, no `fetch`, and workers that can load nothing. The code is written for this case, and then it also works everywhere else.
3. **Nothing leaves the device.** The page forbids itself every request to the network. The browser enforces this, not only good intentions.
4. **Any format to any other that makes sense.** 45 formats to open and 32 to save cannot be handled in pairs, which is why there are shared models.
5. **Honest results.** What cannot be kept is said beforehand. What could not be read is said afterwards. Nothing is dropped in silence.
6. **At most 16 MiB.** Claude’s artifact viewer accepts no larger page. This also keeps the page quick to open.

## The parts

```mermaid
flowchart TB
  subgraph page [The page]
    ui["Interface and guide<br>65-guide.js, 70-app.js"]
    core["Formats and conversions<br>60-formats.js"]
    readers["Readers<br>20 to 34"]
    writers["Writers<br>40 to 47"]
    model["Shared models and formulas<br>10-model.js, 15-math.js, 16-code.js, 17-pictures.js"]
    base["Helpers, engine loader, workers, ZIP, XML<br>00-base.js"]
  end
  packs[("Engines, compressed<br>pk- blocks")]
  workers["Background workers"]
  ui --> core
  core --> readers
  core --> writers
  readers --> model
  writers --> model
  readers --> base
  writers --> base
  model --> base
  base -->|unpack when needed| packs
  base -->|start| workers
```

The number in front of a file name is its place in the page. The build joins the files in that order into one script, and they share one scope: a function in one file can call a function in any other. The rule is that **files use what stands below them in the picture, never what stands above**. Readers and writers know nothing of the interface, and nothing except the interface touches the visible page. This also lets [scripts](scripting.md) and tests use the converter without it.

| Files        | Layer     | Holds                                                                                                     |
| ------------ | --------- | --------------------------------------------------------------------------------------------------------- |
| `00`         | Base      | Text and byte helpers, the engine loader, workers, ZIP, XML, picture headers, canvases                    |
| `10` to `17` | Models    | The three models, the bridges between them, types in text, formulas, code, and the check of every picture |
| `20` to `34` | Readers   | One or more formats each, ending in a model                                                               |
| `40` to `47` | Writers   | One or more formats each, starting from a model                                                           |
| `60`         | Core      | The table of formats, detection, sources, settings, routes, guidance, joining, the script interface       |
| `65`         | Guide     | The map, the planner, the advice and the format list, as markup without behaviour. The build runs it too  |
| `70`         | Interface | State, queue, drawing, previews, saving, samples                                                          |

[Reference](reference.md) lists every shared function with a sentence about each.

## What happens to a file

```mermaid
sequenceDiagram
  actor P as Person
  participant A as Interface (70)
  participant F as Formats (60)
  participant R as Reader (20–34)
  participant W as Writer (40–47)
  P->>A: drops a file
  A->>F: openFiles()
  F->>F: unpack ZIPs, detectFormat() from the contents
  F-->>A: a Source for each file
  A->>F: source.inspect()
  F->>R: a first look
  R-->>F: pages, rows, words, hidden sheets, scan or not
  A->>F: targetsFor(source)
  F-->>A: the best four formats, and all others
  P->>A: picks a format
  A->>F: guidance() for “Kept” and “Not kept”
  A->>A: puts the conversion in the queue
  A->>F: convert(source, target, settings)
  F->>F: settle() fills in the settings
  F->>R: source.doc(), book() or data()
  R-->>F: a shared model, remembered for next time
  F->>W: the writer for this target
  W-->>F: files
  F-->>A: files, and notes about what was left out
  A->>P: preview, then download
```

Step by step, with the functions to look for:

1. **Opening.** `openFiles` unpacks `.zip` and `.gz`, and asks `detectFormat` what each file really is. The first bytes and the contents decide. The file name only breaks ties, so a CSV file named `.txt` or a JPG named `.png` still works. A `.traineddata` file adds a language for scans. `pairFiles` gives pictures and style sheets to the Markdown files, web pages and notebooks that name them. They can also come later: `addFiles` pairs new pictures with texts that are open, and `readAgain` repeats the conversion.
2. **A source.** Each file becomes a `Source`: its bytes, its format, and its _kind_, which is `pdf`, `doc`, `book`, `data` or `image`. A source reads its file at most once for each set of reading settings, and remembers the result.
3. **A first look.** `inspect` reads just enough to describe the file: pages, rows, words, whether it is a scan, whether sheets are hidden, whether pictures are missing.
4. **Suggestions.** `targetsFor` lists what the file can become, the most useful first. `optionsFor` picks the settings that make a difference.
5. **Converting.** `convert` calls the target’s `run` function in the `TARGETS` table. That function asks the source for the model it needs, `source.doc()`, `source.book()` or `source.data()`, and passes it to a writer.
6. **Showing and saving.** The interface shows the result. The preview is made from the result itself where that is possible, such as for PDF, pictures and text, and from the same model otherwise.

## The shared models

| Model    | `kind` | For                                      | In short                                                        |
| -------- | ------ | ---------------------------------------- | --------------------------------------------------------------- |
| Document | `doc`  | anything that is read from top to bottom | a list of blocks: headings, paragraphs, lists, tables, code     |
| Workbook | `book` | anything made of rows and columns        | sheets with typed cells, formulas, number formats, merged cells |
| Data     | `data` | nested values                            | any JSON-like value                                             |

[Data models](data-models.md) describes every field.

A source gives any of the three, whatever its own kind is. The bridges are in `10-model.js`:

| From     | To document                                                    | To workbook                                                            | To data                                  |
| -------- | -------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------- |
| Document |                                                                | `bookFromDoc`: a sheet for each table                                  | `dataFromDoc`: every block with its type |
| Workbook | `docFromBook`: a table for each sheet                          |                                                                        | `dataFromBook`: a record for each row    |
| Data     | `docFromData`: tables where rows are found, headings elsewhere | `bookFromData`: nested objects as `a.b` columns, lists as extra sheets |                                          |

PDFs and pictures are kinds of their own, because they have a second life as pages to draw. When their text is wanted, they become documents: a PDF through its layout, a picture through OCR.

**Every document goes through `tidyDoc`** before anybody else sees it. This is where neighbouring runs with the same look are merged, empty blocks go, split lists are joined, header rows are recognised, and links that would run code are removed. A reader can be simple because of it, and a writer can rely on clean input.

**Every picture goes through `checkPictures`** right after a document is read. HEIC and TIFF are turned into JPG or PNG, drawings lose their scripts, and a damaged picture is set aside with its name for a note. So no writer ever meets a picture that it cannot use.

## Formats, routes and settings

`60-formats.js` holds the knowledge about formats in tables, not in code:

- `FORMATS`: name, file names, whether it opens and saves, what it is good for, what to watch for
- `KIND`: which model each format is read into
- `TARGETS`: the settings of each result and the function that makes it
- `ROUTES` and `FIRST`: which results suit which kind of file, best first
- `OPTIONS`: every setting with its label, its choices and its starting value

The map on the start page, the file picker, the settings, the format list, the script interface and [three pages of this documentation](README.md) all come from these tables. A format or setting is described in one place.

A setting with `on: 'source'` changes how a file is read, such as the page range. It belongs to that file. All others change how the result is written, and are remembered as preferences. `settle` combines them with the starting values, just before a conversion.

`guidance` returns what a conversion keeps, what it leaves out, and one tip. It is a separate function on purpose: a change to a writer must be followed by a look at what is promised there.

## Two editions

`src/page.html` is a template with marks such as `{{JS}}`. Two scripts fill it:

```mermaid
flowchart LR
  src["src/*.js, style.css, page.html"] --> fill["fillPage, pageCode<br>scripts/build.mjs"]
  guide["65-guide.js"] -->|runs in Node.js| pre["scripts/prerender.mjs"] --> fill
  eng["scripts/engines.mjs"] --> one
  eng --> site
  fill --> one["dist/interchange.html<br>everything inside"]
  fill --> site["dist/site/public<br>scripts/site.mjs"]
  site --- parts["index.html, app, font,<br>22 engines, sw.js"]
```

|              | One file                                   | Website                                                                     |
| ------------ | ------------------------------------------ | --------------------------------------------------------------------------- |
| The code     | as written, with its comments, in the page | made smaller by esbuild, `assets/app.….js`                                  |
| Engines      | `pk-` blocks in the page                   | files in `engines/`, loaded by `fetchPart` and compared with their checksum |
| How it knows | `PARTS` is `null`                          | the build replaces `PARTS` in `00-base.js` with the list of files           |
| Policy       | no connection at all                       | connections to its own address only; inline scripts need the right checksum |
| Offline      | by itself                                  | `site/public/sw.js`, a service worker                                       |

**Nothing else differs.** All tests can run against either: `EDITION=site npm test`.

**The guide is written into the page when it is built.** `prerender.mjs` runs the source in Node.js with a tiny stand-in for a document and calls the same functions that the page uses. So search engines and people without JavaScript read the map, the planner, the advice, the list of formats and the questions, and nothing jumps when the script starts.

**The service worker** asks the server for the page every time, and uses its copy only when no answer comes. Files with a checksum in their name never change, so their copy is used first. An engine that is no longer part of the page is thrown away.

## The engines and how they are loaded

The libraries make up most of the page, and most conversions need one of them or none. So they are not part of the script. The build compresses each (deflate, then base64) into a block that the browser treats as plain text:

```html
<script type="text/plain" id="pk-marked" data-size="65236">
  …
</script>
```

`Packs` in `00-base.js` unpacks a block when it is first needed. The page therefore opens fast, and a conversion pays only for what it uses. `fflate`, which handles ZIP files, is the only library that is loaded from the start.

```mermaid
sequenceDiagram
  participant C as A reader or writer
  participant P as Packs, makeWorker
  participant B as pk- block in the page
  participant W as Worker
  Note over C,B: in the page: Markdown, YAML, TOML, formulas, PDF.js
  C->>P: Packs.script('marked')
  P->>B: read the text, undo base64, inflate
  P->>P: add it as a script from a blob address
  P-->>C: ready. The next call returns at once
  Note over C,W: in a worker: Excel, SQLite, Parquet, HEIC, TIFF, OCR
  C->>P: worker.call('read', [bytes])
  P->>B: unpack the library and the WebAssembly
  P->>W: start one script that holds the library and the glue code
  P->>W: hand over the WebAssembly in a message
  W-->>C: progress, then the result
```

**Workers.** Heavy libraries run outside the page’s own thread, so the page never freezes. `makeWorker` takes the names of the blocks and a function, the _glue_, which returns the methods that can be called. Two rules come from pages opened from disk, where a worker may load nothing at all:

- The library and the glue code are **one script**, made at run time. There is no `importScripts`.
- WebAssembly arrives **by message**, not by address.

The glue function is turned into text and runs in the worker. It cannot see anything of the page: not the helpers in `00-base.js`, not even constants beside it in the same file. Whatever it needs must be passed as an argument.

PDF.js brings its own worker and is started in a similar way by `pdfWorker` in `33-read-pdf.js`. It asks for character maps, fonts and decoders by name, and `PackedPdfData` hands them out from the page.

[Engines](engines.md) lists the libraries, their versions and their sizes, and explains how to add or update one.

## States, the queue and stopping

The interface keeps everything in one object, `app`: the open files, the selected one, the joined result, and the preferences. Drawing functions read it and rebuild their part of the page. Event handlers change it and then draw. There is no framework.

A file has a state:

```mermaid
stateDiagram-v2
  [*] --> reading: chosen or dropped
  reading --> ready: inspect() worked
  reading --> locked: PDF with a password
  locked --> reading: password typed
  reading --> bad: cannot be opened
  ready --> [*]: removed
  locked --> [*]: removed
  bad --> [*]: removed
```

A conversion, called a _job_, has another. It belongs to a file, or to all files together when they are joined:

```mermaid
stateDiagram-v2
  [*] --> wait: format picked, or a setting changed
  [*] --> ask: more than six scanned pages to read
  [*] --> done: same settings as before, so the result is still there
  ask --> wait: go-ahead
  wait --> run: its turn has come
  run --> done
  run --> error
  run --> stopped: Stop
  wait --> stopped: Stop
  error --> wait: Try again
  stopped --> wait: Start again
```

- **One conversion runs at a time.** `enqueue` adds a job to `queue`, and `pump` takes the next one. The engines need a lot of memory, and most conversions take less than a second.
- **Results are remembered.** A file keeps its last six results. Going back to an earlier format or setting shows its result at once.
- **Stop always works.** `untilStopped` lets the page move on at once, even when an engine hangs on a damaged file. The worker is ended and started afresh next time. For PDFs, `recover` first asks whether the engine still answers.
- **No library is waited for without end.** Calls to workers that read a file have a `patience` that grows with its size. After that the worker is ended, and the person gets an explanation.
- **Opening can be stopped too.** Files are opened one after another, and taking one off the list ends its turn. A PDF whose first pages take longer than `Source.patience` is given up, so that it does not hold up the others.
- **Outdated work is dropped.** Changing the format or a setting aborts the job that was running for that file. Previews carry a number, and a slow one that is no longer wanted gives up.

## Reading a PDF

A PDF does not contain paragraphs. It contains instructions such as “put these letters at this place”. `33-read-pdf.js` works its way back to headings, lists, tables and reading order. It is the largest reader, and the one where changes have the most side effects.

```mermaid
flowchart TB
  open["openPdf: open with PDF.js"] --> raw["readPdfPage: text pieces, lines, shapes,<br>pictures, links, form fields, tags"]
  raw --> scan{"Only a picture?"}
  scan -->|yes| ocr["pdfOcr: draw the page and read it"]
  scan -->|no| run["dropRunningText: mark repeated headers, footers,<br>page numbers and line numbers"]
  ocr --> run
  run --> stats["the document’s body size, its vocabulary,<br>and where its columns are"]
  stats --> tags{"Good tags?"}
  tags -->|yes| tagged["taggedBlocks: use the structure<br>stored in the file"]
  tags -->|no| layout["PageLayout.build: work it out<br>from the positions"]
  tagged --> join["joinAcross: join what runs over<br>a column or page edge"]
  layout --> join
  join --> notes["pdfNotes: small print becomes footnotes"]
  notes --> heads["setHeadings: from bookmarks, size and weight"]
  heads --> tidy["tidyDoc"]
```

`PageLayout.build` takes one page through these steps:

1. **Decoration.** Links and underlines are attached to the text they cover.
2. **Tables with lines.** `ruled` finds grids of drawn lines and takes the text inside them. This runs first, because a table would otherwise look like columns of text.
3. **Runs of text.** `chunks` joins pieces on the same baseline into runs, and decides where a gap is a space.
4. **Columns.** `columns` cuts the page into regions, in reading order. The hard question is whether two blocks side by side are columns of running text or columns of a table. `isColumns` answers it from line lengths, sentences and what other pages look like.
5. **Flow.** Inside each region, `flow` builds paragraphs, list items, code and captions from lines, and `aligned` finds tables that have no lines.
6. **Lists.** `lists` nests items by how far they are indented.

Many of the rules are measurements, such as “a gap wider than 0.6 times the body size”. They were tuned on more than a thousand PDFs. A change that repairs one file often breaks three others, so compare many files before and after. [Testing](testing.md#comparing-many-pdfs) describes how.

## Reading scans

A page whose content is a picture without real text is a scan. `34-ocr.js` reads it with Tesseract:

1. The page is drawn at up to 300 dpi. Light text on a dark ground is inverted, small pictures are enlarged.
2. Up to three pages are read side by side, each by a worker with its own copy of Tesseract. `Ocr.size` decides how many, from the number of processor cores. After a minute without work the workers are ended, because each holds a lot of memory.
3. Tesseract returns words with their positions. `Ocr.read` turns them into the same text pieces that a PDF page has, and `inkReader` looks at the pixels again for what Tesseract does not report: bold strokes, and bullets in front of lines.
4. The pieces go through the same `PageLayout` as an ordinary PDF. Columns, tables and lists in scans are found by the same code.

## Writing a PDF

There is no print function that a script may call without a dialog, so `45-write-pdf.js` sets type itself.

- `TrueType` reads the built-in fonts, measures text with kerning, and cuts each font down to the letters that were used.
- `PdfWriter` turns blocks into pieces with a height, breaks lines, and places the pieces on pages. Tables repeat their header row on every page. Headings stay with the text below them.
- `PdfFile` writes the file format: objects, compressed streams, and the cross-reference table.

The result is PDF 1.7 with real text, links, bookmarks and tags for screen readers. Letters that the built-in fonts lack, such as Chinese or Arabic, are drawn with the fonts of the device and placed as pictures with invisible, searchable text behind them. Formulas are laid out by the browser’s own MathML and stored as sharp masks.

Word, Excel, PowerPoint, OpenDocument and EPUB files are XML in a ZIP, and the writers produce that XML themselves. Libraries write only `.xls`, SQLite, Parquet, YAML and TOML, and the browser itself packs JPG, PNG and WebP.

## Mistakes and losses

Something can go wrong in four ways, and each has its own path:

| What happened                                             | How the code says it                                                                  | What the person sees                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------- |
| The file or the request is at fault                       | `throw new UserError('…')` with a full sentence that says what to do                  | that sentence                                     |
| Something was left out, but the rest is fine              | `cx.note('…')`, or a field in `source.info` that `missingParts` turns into a sentence | a note above the result                           |
| The format cannot hold it, or the reader does not read it | `losses` in the document, and the lists in `guidance`                                 | “Not kept”, before the download                   |
| The browser gives up: too deep, or out of memory          | `explained` turns its error into a `UserError`                                        | a sentence that fits                              |
| A mistake in the program                                  | any other error                                                                       | a general sentence; the details go to the console |

## Memory and speed

- Everything is held in memory. There is no streaming, so the largest file is a question of what the browser tab can hold.
- Loops that run for long call `maybeBreathe`, which lets the browser paint at most every 40 milliseconds.
- PDF pages become pictures one at a time, and each is packed before the next is drawn. The preview keeps only the pages near the visible part.
- Archives that claim to unpack to more than 2 GB are refused before unpacking.
- `list.push(...items)` and `Math.max(...items)` fail with about 100,000 items. Use `append` and `most` for lists that depend on the file.
- Code that looks at “the rest of the text” in a loop is quadratic, and a long file then takes minutes. `test/fixes.test.mjs` has a test for each case that was found.

## Where the page runs

|                 | Opened from disk                                  | On a website                  | In Claude’s artifact viewer                                                |
| --------------- | ------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| Content policy  | the page’s own                                    | the page’s own                | the viewer’s, which is stricter in other ways; the page leaves its own out |
| Saving          | an ordinary download                              | an ordinary download          | through `window.claude`, only certain types; others travel in a ZIP        |
| Workers         | from a blob, may load nothing                     | from a blob                   | from a blob                                                                |
| Dropped folders | through file handles in Chrome, entries elsewhere | through entries               | through entries                                                            |
| Web pictures    | after a question and a reload                     | after a question and a reload | not possible                                                               |
| Settings        | kept in this browser                              | kept in this browser          | kept for this viewer, and carried over when a new version is loaded        |

`HOSTED` in `70-app.js` is true in the viewer. The very first script in the page sets the policy, and only when `window.claude` does not exist.

## What a browser must offer

Current versions of Chrome, Edge, Firefox and Safari. The page uses `<dialog>`, regular expressions that look behind, WebAssembly with SIMD, and MathML for formulas. `DecompressionStream` is used when it is there, and `fflate` takes over when it is not. In a browser that cannot run the script, a sentence at the top of the page says so.
