# Test files

Every file here was made for this project. The content is invented and tells of a harbour ferry service, so the files may be published. Please keep it that way: no real people, companies or documents, and none in the properties of a file either.

Each file is read and compared with `test/snapshots`, and converted to every format it can become. [Testing](../../docs/testing.md) explains how.

## One report in many formats

The same text as in `report.md`: headings, bold and italic, nested and numbered lists, tick boxes, a table, a quotation, code, links, formulas, a footnote and a picture. A difference between these files is a difference between the readers, or something that the format cannot hold.

| File                                                       | Made with                       |
| ---------------------------------------------------------- | ------------------------------- |
| `report.md`                                                | written by hand                 |
| `report.docx`, `report.pptx`, `report.epub`, `report.html` | pandoc, from `report.md`        |
| `report.odt`, `report.rtf`, `report.doc`, `report.pdf`     | LibreOffice, from `report.docx` |
| `report.ppt`, `report.odp`                                 | LibreOffice, from `report.pptx` |
| `report.mht`                                               | Chrome, from `report.html`      |

## Workbooks

One workbook with orders: codes with zeros in front, dates in several formats, currencies, percentages, formulas, merged cells, a link, a second sheet with a time of day, and a hidden sheet with the word “secret”.

| File                                      | Made with                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `orders-uncalculated.xlsx`                | openpyxl. Its formulas have no saved results, as in many files made by programs |
| `orders.xlsx`                             | the same, opened and saved by LibreOffice, so the results are there             |
| `orders.ods`, `orders.fods`, `orders.xls` | LibreOffice, from `orders.xlsx`                                                 |
| `orders.xlsb`, `orders.numbers`           | SheetJS, from `orders.xlsx`                                                     |

## Tables and data

| File                             | Tests                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `people.csv`                     | names with commas and quotation marks, codes, empty cells, true and false       |
| `german.csv`                     | semicolons, decimal commas, dates such as 31.12.2025                            |
| `depths.tsv`                     | tabs                                                                            |
| `stock.dbf`, `stock.sqlite`      | dBase, and a database with two tables, a view and binary data; made with Python |
| `table-*.parquet`                | the four usual kinds of compression; made with pyarrow                          |
| `company.json`                   | nested objects and lists                                                        |
| `list.json`, `log.jsonl`         | records with different fields, and an ID that is too long for JavaScript        |
| `settings.yaml`, `settings.toml` | settings with empty values, dates, and texts that look like numbers             |
| `catalog.xml`                    | attributes, a namespace, repeated elements, missing elements                    |
| `contacts.vcf`, `calendar.ics`   | two people, two events                                                          |
| `subtitles.srt`, `subtitles.vtt` | several lines, formatting                                                       |

## PDFs

| File                                                                            | Tests                                                               | Made with                            |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------ |
| `article.pdf`                                                                   | a paper in two columns with a table, a figure and formulas          | pdfTeX, from `sources/article.tex`   |
| `invoice.pdf`                                                                   | an invoice with positions, no tags                                  | ReportLab, with `sources/invoice.py` |
| `leaflet.pdf`                                                                   | a web page saved as PDF, with tags                                  | Chrome, from `sources/leaflet.html`  |
| `order-columns.pdf`, `order-lists.pdf`, `order-picture.pdf`, `order-slides.pdf` | reading order: every sentence carries a number, so a test can count | pdfTeX, with `sources/order.py`      |
| `order-lines.pdf`                                                               | the same, with line numbers in the margin                           | pdfTeX, with `sources/order.py`      |
| `scan.pdf`, `scan.jpg`                                                          | scans: pictures of `report.pdf`, a little tilted and noisy          | Pillow                               |

## Messages, texts and pictures

| File                         | Tests                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `message.eml`, `message.msg` | sender, date, a formatted text, an attachment. The second is in Outlook’s format and was made with SheetJS |
| `minutes.txt`                | plain text with a heading in capitals, wrapped lines, nested lists, and columns made of spaces             |
| `handbook.md` | everything that people write in Markdown beyond the basics: a diagram, call-outs, coloured code, a table of contents, emoji names, page breaks. One picture is missing on purpose |
| `languages.md`               | Chinese, Japanese, Korean, Arabic, Hebrew, Hindi, Thai, Vietnamese, Greek, Russian and emoji               |
| `study.ipynb`                | a Jupyter notebook with a formula and a printed result                                                     |
| `chart.*`                    | one drawing in eight picture formats; made with Pillow, the HEIC file with `heif-enc`                      |
| `circle.png`, `circle.ico`   | see-through areas                                                                                          |
| `logo.svg`                   | a drawing with text                                                                                        |

## Adding a file

1. Choose a name that says what it is, with small letters and hyphens.
2. `npm run test:snapshots`, then read the new file in `test/snapshots`.
3. Add a line here.
