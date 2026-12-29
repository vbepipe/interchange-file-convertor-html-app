# Change log

What changed for the people who use the page, newest first. [Maintenance](docs/maintenance.md#releases) explains the numbers.

## Not yet released

Nothing so far.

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
