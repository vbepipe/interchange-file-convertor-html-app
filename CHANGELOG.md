# Change log

What changed for the people who use the page, newest first. [Maintenance](docs/maintenance.md#releases) explains the numbers.

## Not yet released

Nothing so far.

## 1.2.0 – 2027-01-01

Ready for a public website: small to load, found by search engines, and tested against files that mean harm.

### Added

- **A website edition**, made with `npm run site`. The first visit loads about 200 KB instead of 11 MB. It works offline after the first visit, can be installed like an app, and comes with configurations for Apache, nginx, Caddy, Docker, Netlify and Cloudflare Pages.
- **Plan a conversion**: choose “from” and “to”, and see what is kept and what is not before you begin. Every conversion has an address that can be shared, such as `#md-to-pdf`.
- Pointing at a stop of the map shows what that format can become.
- Questions and answers, privacy and authors stand on the page. Everything can be read without JavaScript.
- iPhone photos (HEIC) and TIFF pictures beside a Markdown file or web page are converted instead of left out.
- CSV and TSV: a warning when texts would run as formulas in Excel, and a setting that prevents it.
- The [MIT licence](LICENSE).

### Fixed

- **One damaged picture stopped the whole PDF.** Now the PDF is made, and a note names the picture. Other formats left such pictures out without a word; they name them too.
- **Drawings (SVG) with text boxes**, as draw.io makes them, could not be converted.
- **OpenDocument sheets** whose parts come in an unusual order were read by the wrong reader, which lost formats and could fill the memory.
- Damaged files that kept the page busy without end: a workbook with a cell in row 999,999,999, number formats with a billion digits, dBase files that claim millions of rows, and some TIFF pictures. Reading now ends after a while, with an explanation.
- A web page with style sheets nested thousands of blocks deep closed the tab in Chrome.
- A footnote named `__proto__`, colours in Rich Text that are out of range, and mistakes in notebooks gave a general error instead of a result or an explanation.
- Files nested without end, and YAML that refers to itself, are refused with a sentence that says why.

### Security

- Scripts inside an SVG picture were passed on into e-books and saved pictures. They are taken out now. They never ran in the page itself.
- Names of results can no longer contain signs that turn the direction of writing, which can hide the real ending of a file.
- More than 100 tests play an attacker, and a fuzz test damages every test file by chance.

## 1.1.0 – 2027-01-01

Markdown comes out the way its authors see it, with its pictures.

### Fixed

- **Pictures in Markdown, web pages and notebooks** were only found when they were dropped in the same moment as the text. They can now come later or earlier, and the result is made again.
- **Names of pictures** with spaces, brackets, other capitals, accents from a Mac or folders in the way of Windows were not recognised, and neither were Obsidian’s `![[picture.png]]` and sizes such as `=300x200`.
- **Pictures in table cells** were cut off in OpenDocument and Rich Text when the column was narrow, and missing in slides.
- **Merged heading cells** lost their height on web pages when they reached into the body of the table.
- Long lines of code were cut off when a web page was printed.
- Code on a shaded ground in a PDF was sometimes taken for a drawing, so its words were missing in the result.

### Added

- The page lists the pictures that are missing and has buttons to add them or their folder. The result also says which ones are not in it.
- Pictures on websites can be loaded, after a question and from the named sites only.
- Mermaid diagrams are drawn, and code gets colours.
- Call-outs keep their kind and colour, as GitHub, Obsidian, Docusaurus and MkDocs write them.
- `[TOC]`, emoji names, definition lists, `math` blocks, page breaks, names and sizes in braces, and page links of Obsidian.
- Emoji keep their colours in PDFs.

## 1.0.0 – 2026-12-28

The first version with a number. It opens 45 formats and saves 32, in one HTML file that works without a network.

Copies of the page from before have no version at their foot. Replace them, because this version corrects mistakes that changed or lost content:

### Fixed

- **PDF:** the two columns of papers got mixed when a page number stood between them. Lines were broken in the wrong places, headings and lists were cut at column edges, and line numbers in margins got into the text.
- **Contacts:** phone numbers and email addresses that followed a photo were lost.
- **Tables:** in old Excel files (`.xls`), texts were cut after 255 characters. Long IDs in JSON Lines and YAML were rounded. Dates before 1900 could not be seen in Excel. Decimal numbers from Apple Numbers had rounding noise, and lengths of time became dates.
- **Word:** tables with more than 63 columns made a file that Word refuses. They are now divided.
- **Footnotes** were lost in slides, in JSON, YAML and XML, from old Word files and saved web pages, and when files were converted one by one after they had been joined.
- **Saved web pages:** menus and banners that the page had hidden appeared in the result.
- **Rich Text:** cells to the right of a merged cell moved to the left.
- **Several files:** the preview of joined files only showed the first one. Settings such as “Include hidden sheets” had no effect on joined files. Files that were added later were called impossible to convert.
- **Pictures of workbooks** ignored a change of the chosen sheet.
- **Scans:** reading failed once after another scan had been stopped.
- **Changing the format** while a long PDF was still being read stopped the conversion.
- **Preview of a PDF** with a damaged page stayed empty. The other pages now appear.
- **Damaged PDFs** that keep the page busy without end are given up after 30 seconds, and no longer hold up the files after them.
- **Long files:** Markdown of a few megabytes took minutes, and very long web pages and emails could not be read.
- **Phones:** photos of more than 16 million pixels could come out blank on older iPhones.
- Links that would run code are removed. Archives of more than 2 GB are refused before they fill the memory.

### Added

- Scans are read up to three pages at a time.
- Subtitles can be corrected as a table and turned back into subtitles.
- For scripts: `Interchange.convert` takes several files and can join them, and `Interchange.targets` and `Interchange.version` are new.
- The page forbids itself all network traffic.
- The page says what it left out: deleted text, hidden slides, charts, tables of contents, cells that are too long for Excel.
- The version stands at the foot of the page.
- The source, with tests and documentation.
