# Modules

What each source file does, where to start reading, and what to know before you change it. Read [Architecture](architecture.md) first. [Reference](reference.md) lists every function.

| File                                      | In short                                                                     |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| [`00-base.js`](#00-basejs)                | helpers, engine loader, workers, ZIP, XML, pictures                          |
| [`10-model.js`](#10-modeljs)              | the three shared models and the bridges between them                         |
| [`15-math.js`](#15-mathjs)                | formulas: TeX, MathML and Word’s own                                         |
| [`16-code.js`](#16-codejs)                | colours for code, Mermaid diagrams, call-outs                                |
| [`17-pictures.js`](#17-picturesjs)        | checks, cleans and converts the pictures of a document                       |
| [`20-read-html.js`](#20-read-htmljs)      | reads web pages, and everything that arrives as HTML                         |
| [`21-read-text.js`](#21-read-textjs)      | reads Markdown, plain text, notebooks                                        |
| [`22-read-docx.js`](#22-read-docxjs)      | reads Word                                                                   |
| [`23-read-office.js`](#23-read-officejs)  | reads OpenDocument, PowerPoint, EPUB                                         |
| [`24-read-legacy.js`](#24-read-legacyjs)  | reads Rich Text, old Word and PowerPoint, email                              |
| [`30-read-data.js`](#30-read-datajs)      | reads spreadsheets, databases, data files, HEIC and TIFF                     |
| [`33-read-pdf.js`](#33-read-pdfjs)        | reads PDF                                                                    |
| [`34-ocr.js`](#34-ocrjs)                  | reads text in pictures                                                       |
| [`40-write-text.js`](#40-write-textjs)    | writes HTML, Markdown, plain text                                            |
| [`41-write-docx.js`](#41-write-docxjs)    | writes Word, and prepares pictures and tables for the others                 |
| [`42-write-xlsx.js`](#42-write-xlsxjs)    | writes Excel and OpenDocument sheets                                         |
| [`43-write-pptx.js`](#43-write-pptxjs)    | writes PowerPoint                                                            |
| [`44-write-more.js`](#44-write-morejs)    | writes OpenDocument, EPUB, Rich Text, LaTeX                                  |
| [`45-write-pdf.js`](#45-write-pdfjs)      | writes PDF                                                                   |
| [`46-write-data.js`](#46-write-datajs)    | writes CSV, JSON, YAML, XML, TOML, SQL, SQLite, Parquet, contacts, subtitles |
| [`47-write-image.js`](#47-write-imagejs)  | writes pictures                                                              |
| [`60-formats.js`](#60-formatsjs)          | what can become what, and how                                                |
| [`65-guide.js`](#65-guidejs)              | the map, the trip planner, the advice, as markup                             |
| [`70-app.js`](#70-appjs)                  | the interface                                                                |
| [Beside them](#beside-the-numbered-files) | `page.html`, `style.css`, `engines/`                                         |

## Base and models

### 00-base.js

Small helpers that every other file uses. Have a look at the list before you write a new one: `plural`, `append`, `most`, `clamp`, `median`, `namer`, `safeName`, `decodeText`, `parseXml`, `kids`, `attr`, `sideBySide`.

- **`Packs`** unpacks an engine when it is first needed, and only once: `bytes`, `bundle`, `script`, `module`. A failed attempt is forgotten, so the next one starts anew.
- **`makeWorker`** builds a worker from packed libraries and a glue function. `call(name, args, { transfer, progress, signal })` runs a method in it. An abort ends the worker, and the next call starts a fresh one.
- **`UserError`** is an error whose message is meant for the person. Everything else is treated as a mistake in the program.
- **`parseXml`, `kids`, `kid`, `attr`** read XML by local names. Programs use different namespace prefixes for the same thing.
- **`roomyCanvas`** gives a canvas for a large picture. Phones draw nothing on a canvas that is too large, without an error, so it tries and falls back to a smaller one.

Before you change it: the glue function of a worker is turned into text. It cannot use any of these helpers.

### 10-model.js

The three models, described in [Data models](data-models.md), with four groups of functions:

- **Building**: `para`, `head`, `run`, `cellOf`, `mkDoc`, `mkBook`.
- **Walking**: `eachBlock`, `eachInline`, `docImages`, `docTables`, `blocksText`, `plain`.
- **Cleaning**: `tidyDoc` for documents, `typeSheet` and `trimSheet` for sheets.
- **Bridges**: `docFromBook`, `bookFromDoc`, `bookFromData`, `dataFromBook`, `docFromData`, `dataFromDoc`.

`classify` decides what a piece of text is: a number with its currency, sign and thousands marks, a date, true or false, a dash, or text. It is careful on purpose. A code that becomes a number is a real loss, while a number that stays text is only a nuisance.

Before you change it: nearly every snapshot depends on `tidyDoc`, `typeSheet` and `classify`. Run `npm run test:quick` and read each difference.

### 15-math.js

Formulas travel through the models as TeX. `mathmlToTex` and `ommlToTex` read them from web pages and Word. `mathEngine` loads Temml to turn TeX into MathML, and `mathmlToOmml` turns that into Word’s own markup, so formulas can be edited in Word. `texToText` gives a readable line for formats without formulas, such as slides.

Before you change it: a formula that cannot be understood must come out as its source text. It must never stop a conversion.

### 16-code.js

What Markdown, notebooks and web pages have in common when they talk about code.

- `colourCode` gives each code block `parts`, the same text in coloured pieces. `codeLines` hands them to the writers line by line.
- `drawDiagrams` turns Mermaid blocks into pictures, and `withDrawings` puts those pictures in place of the code. Markdown keeps the code, because GitHub draws it itself.
- `CALLS` lists the kinds of call-outs, and `callKind` knows what other programs call them.

Before you change it: `Source.doc()` runs these after every reader. The engines are only loaded when a document has a code block that needs them.

### 17-pictures.js

- `checkPictures` runs after every reader. What browsers cannot show becomes JPG or PNG, and what is damaged loses its bytes and gets on the list `doc.broken`.
- `safeSvg` takes everything out of a drawing that could run or call a server. It also refuses drawings whose `<use>` elements multiply into more shapes than a browser can hold.

Before you change it: a drawing that only looks harmless here can run its code once it is saved and opened by itself. `test/adversarial.test.mjs` looks into every result.

## Readers

### 20-read-html.js

`docFromHtml` reads a web page. Markdown, e-books, email, saved pages, notebooks and pasted text arrive here too, because all of them are turned into HTML first.

- `HtmlReader` walks the parsed page. The page is only parsed, never shown, so nothing in it runs or loads.
- `cssLookup` collects the few style rules that change meaning: bold, italic, alignment, hidden parts.
- With `mainOnly`, menus, banners and footers are left out. The page offers this as “Main text only”.
- Tables that only arrange the page become ordinary blocks.
- Footnote marks are recognised in the forms that pandoc, Word, GitHub and e-books use.

Before you change it: test a Markdown file, an e-book and an email as well, not only a web page.

### 21-read-text.js

- `docFromMarkdown` uses marked for GitHub’s dialect and adds front matter, footnotes, formulas, `==marks==`, `H~2~O`, `x^2^`, call-outs in four notations, definition lists, emoji names, `[TOC]`, page breaks, sizes in braces, and the links of Obsidian. The HTML that comes out goes through `20-read-html.js`.
- `docFromText` finds structure in plain text: underlined headings, headings in capitals, bullets, numbers, columns made of spaces, and lines that were wrapped by hand.
- `docFromNotebook` reads Jupyter notebooks with their saved results.

Before you change it: marked asks an extension at every paragraph where its next match starts. Search only the current paragraph (`starts`), or a long file takes minutes.

### 22-read-docx.js

`DocxReader` works in this order: styles with everything they inherit, numbering, then the body.

- `OfficePackage` gives access to the parts of an Office file and is shared with PowerPoint. It also reads the numbers behind charts and the texts in SmartArt.
- Numbered lists are counted the way Word counts them, with levels, restarts and overrides (`number`).
- Fields such as links and page numbers are followed through `fieldChar`, because they can start in one paragraph and end in another.
- Text marked as deleted is left out and reported. Inserted text is kept.
- `promoteHeadings` finds headings in documents that only use large or bold text.

Before you change it: Word writes the same thing in several ways. `report.docx` comes from pandoc and looks different from Word’s own files, so try both.

### 23-read-office.js

- `OdfReader` reads `.odt` and `.odp`: automatic styles, lists, frames, tables with repeated cells, notes.
- `PptxReader` reads slides. Text is put in reading order by where the boxes stand: rows from top to bottom, and left to right inside a row. A box without a position takes it from its layout or master. Hidden slides are left out and reported.
- `docFromEpub` reads the chapters in their order, each through the HTML reader, and follows links between them.

### 24-read-legacy.js

- `docFromRtf` follows the control words of Rich Text one by one, with a state for each open group.
- `OleFile` opens the container that Office used before 2007. It is a small file system inside one file.
- `docFromDoc` and `docFromPpt` read the binary formats from it: the piece table for the text, then properties of paragraphs and characters.
- `docFromEml` and `docFromMsg` read email. `mailDoc` lays a message out: subject, a table of people and dates, the text, the names of the attachments. Saved web pages (`.mht`) use the same parser.
- `gridFromEdges` turns the positions of table cells into columns. Both old Word files and Rich Text say where a cell ends, but not which column it is in.

Before you change it: Microsoft describes these formats byte by byte in [MS-DOC], [MS-PPT] and [MS-OXMSG].

[MS-DOC]: https://learn.microsoft.com/openspecs/office_file_formats/ms-doc/ccd7b486-7881-484c-a137-51170af7cc22
[MS-PPT]: https://learn.microsoft.com/openspecs/office_file_formats/ms-ppt/6be79dde-33c1-4c1b-8ccc-4b2301c08662
[MS-OXMSG]: https://learn.microsoft.com/openspecs/exchange_server_protocols/ms-oxmsg/b046868c-9fbf-41ae-9ffb-8de2bd4eec82

### 30-read-data.js

Everything that is rows and columns or nested values, and the two picture formats that most browsers cannot show.

- `sheetWorker` runs SheetJS for Excel, Numbers and dBase files. It returns rows, with formats, shown texts, formulas and merges beside them.
- `readOds` reads OpenDocument sheets directly, since dates, links and hidden sheets got lost otherwise.
- `parseCsv`, `parseJson`, `parseYaml`, `parseToml` and `xmlToData` report a mistake with its line.
- `exactNumbers` keeps IDs that are too long for JavaScript as text.
- `sqlWorker`, `parquetWorker` and `pictureWorker` hold SQLite, Parquet, and the decoders for HEIC and TIFF. The first two also write.

Before you change it: times and dates are the hard part. Excel counts days since 1900 and has a 29 February 1900 that never was, files from old Macs count from 1904, and a length of time looks like a date. There are tests for each.

### 33-read-pdf.js

The largest reader. [Architecture](architecture.md#reading-a-pdf) describes its steps.

- `openPdf` and `renderPdfPage` are also used for previews and for turning pages into pictures.
- `readPdfPage` collects the raw material of a page. Nothing is interpreted there.
- `PageLayout` holds everything that depends on positions, and `docFromPdf` everything that depends on the whole document.
- `taggedBlocks` uses the structure stored in the file, when there is one and it covers the text. It returns `null` otherwise, and the positions decide.

Before you change it: [compare many files](testing.md#comparing-many-pdfs) before and after. With `INTERCHANGE_DEBUG = true` in the console, the page says how much of each page the stored structure covers.

### 34-ocr.js

- `Ocr` holds the languages and up to three workers with Tesseract. `read` waits for a free one.
- `ocrCanvas` prepares a picture: size, and light on dark.
- `inkReader` measures strokes to find bold text, and finds bullets that Tesseract skipped.
- `pdfOcr` and `docFromPictures` hand the words to the same layout step as ordinary PDFs.

Before you change it: results differ slightly between browsers, because they scale pictures differently. The tests therefore look for words, not for exact text.

## Writers

### 40-write-text.js

- `htmlBody` turns a document into HTML. The web page, the e-book and the previews all use it.
- `writeMarkdown` escapes what Markdown would read as formatting. A Markdown table has one heading row and one line for each cell, so several heading rows become one, and several paragraphs are divided by `<br>`.
- `writeText` lines tables up in columns. `wide` counts characters that take two columns.
- `anchorsOf` and `noteOrder` give headings their names and footnotes their numbers, for all writers.
- `nestMarks` turns flat runs into nested tags with as few tags as possible.

### 41-write-docx.js

`writeDocx` writes the parts of a Word file as text: styles, numbering, footnotes, pictures, links, formulas. Three helpers serve other writers too:

- `preparePictures` converts pictures to types that the target can hold, crops them, and limits their size.
- `splitWideTables` cuts tables of more than 63 columns, because Word cannot open a file that has one.
- `columnWeights` works out how wide each column should be.

Before you change it: Word is strict. A missing attribute or a wrong order makes it refuse the whole file, while LibreOffice opens it. Validate the result as described in [Testing](testing.md#checking-results-with-other-software).

### 42-write-xlsx.js

- `writeXlsx` writes Excel files, `writeOds` OpenDocument sheets, and `writeOtherSheet` hands `.xls` to SheetJS.
- `spreadsheetSheets` prepares the sheets for all three: types, names, column widths, hidden sheets.
- `withinLimits` and `cutLongCells` respect the limits of Excel, and say so when something had to be cut.
- `odsFormula` and `odsFormat` translate formulas and number formats into those of OpenDocument. `excelFormula` and `excelFormat` in the reader do the reverse.

### 43-write-pptx.js

`planSlides` decides what goes on which slide: a new slide for each main heading, more when the text does not fit, a slide for each table part, picture and piece of code. `writePptx` writes real layouts and placeholders, so that the design can be changed in PowerPoint. Footnotes go to the speaker notes.

Before you change it: the preview in `70-app.js` uses `planSlides` as well.

### 44-write-more.js

`writeOdt`, `writeEpub`, `writeRtf` and `writeLatex`. Each walks over the blocks once. EPUB splits the document at its main headings and points links to the right chapter. The first entry of an EPUB and an OpenDocument file has to be `mimetype`, uncompressed; `zipFiles` does that with `storeFirst`.

### 45-write-pdf.js

[Architecture](architecture.md#writing-a-pdf) describes the parts. A block becomes a list of _pieces_, each with a height `h` and a function `draw(page, x, y)`. `flow` places them on pages. A piece with `keep` stays with the next one, and `brk` starts a new page.

Before you change it: check a table over several pages, a right-to-left text, a Chinese text, and a file with tags in a PDF reader. `test/verify.py` runs qpdf over every PDF.

### 46-write-data.js

One function for each format. `typedColumns` finds one type for each column and serves SQL, SQLite and Parquet. `writeSql` knows four dialects. `contactColumns` and `cueColumns` recognise tables that can become contacts or subtitles.

### 47-write-image.js

`encodeImage` saves a canvas as PNG, JPG or WebP through the browser, and as BMP, TIFF or icon by hand. `picturesToPdf` places pictures on pages. With words from OCR it makes a searchable PDF: the words lie behind the picture in a font without visible letters (`ghostFont`).

## Core and interface

### 60-formats.js

The place where everything meets. [Architecture](architecture.md#formats-routes-and-settings) explains the tables. The functions follow the life of a file: `openFiles`, `detectFormat`, `Source`, `targetsFor`, `optionsFor`, `settle`, `convert`, `guidance`, `combine`. At the end stands `Interchange`, the interface for [scripts](scripting.md).

`Beside` finds the picture or style sheet that a text means, whatever it says about folders and capitals. `pairFiles` decides which files belong to which text.

Before you change it:

- A new setting must only appear where it changes something. `optionsFor` decides that.
- `Source` remembers what it read, with a key made of the settings. A new reading setting must be part of that key, or it has no effect the second time.
- `combine` converts several files into one. It must not change the documents it joins, because each can still be converted on its own.

### 65-guide.js

Functions such as `mapParts`, `tripParts` and `tableParts` return elements and do nothing else: no events, no look at the page. That is why the build can run them in Node.js.

- `h` builds elements. Text is always text, so a file name can never become markup.
- `tripOf` reads addresses such as `#pdf-to-docx`. It answers only for conversions that exist, whatever stands in the address.
- `typical` stands in for a file of a format, so that `guidance` and `targetsFor` can be asked before there is one.

Before you change it: if something here needs more of a document than `scripts/prerender.mjs` offers, the build stops. Add it there, or do it in `70-app.js`.

### 70-app.js

From top to bottom: helpers for drawing, the state, opening files, running conversions, saving and copying, drawing the columns, previews, the coloured lines, the advice on the page, the samples, and at the very end the event handlers. [Interface](interface.md) describes the design and the wording.

- **`askForPictures`** shows what is missing. `addPictures` takes chosen files, `loadFromWeb` and `finishWebLoad` fetch pictures from websites with a reload in between, and `readAgain` repeats the conversion.
- **`buildGuide`** brings the guide to life: the stops of the map, the trip planner (`showTrip`, `chooseTrip`, `followTrip`) and the search.
- **`startSite`** does what only the website needs: the service worker and the button for offline use.
- `swap` replaces the content of an element and keeps the keyboard focus.
- `renderAll` and its parts draw from the state in `app`. Change the state first, then draw.
- `convertAll`, `showAll` and `dropJoint` keep a batch or a joined result in step with the list of files.

Before you change it: try it with the keyboard only, on a narrow window, and in dark mode. `test/access.test.mjs` finds part of what can go wrong.

## Beside the numbered files

- **`src/page.html`** is the page without its code: the policy at the top, the text, the containers that the interface fills, and the marks that the build replaces. The policy script must stay first.
- **`src/head.html`** and **`site/head.html`** hold the title and the descriptions, for the one file and for the website.
- **`site/`** has everything else that only the website needs: the service worker, the manifest, the page for wrong addresses, and the configurations for servers.
- **`src/style.css`** holds all styles. The colours are variables at the top, once for light and twice for dark: for the system’s setting, and for `data-theme`.
- **`src/engines/`** has one small file for each library that is bundled from modules. It imports what is needed and puts it into a global name.
