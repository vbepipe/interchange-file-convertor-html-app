# User guide

Interchange converts files between 45 formats inside your browser. This guide takes you from opening the page to a result you can rely on.

- [Open the page](#open-the-page)
- [Plan a conversion](#plan-a-conversion)
- [Convert a file](#convert-a-file)
- [Convert several files](#convert-several-files)
- [Read scans and photos of text](#read-scans-and-photos-of-text)
- [Advice for common jobs](#advice-for-common-jobs)
- [Tables: numbers, dates and long codes](#tables-numbers-dates-and-long-codes)
- [Settings](#settings)
- [How large a file can be](#how-large-a-file-can-be)
- [What stays on your device](#what-stays-on-your-device)
- [Keyboard, screen readers and phones](#keyboard-screen-readers-and-phones)

## Open the page

Open `interchange.html` in a current version of Chrome, Edge, Firefox or Safari. You can double-click the file, or open it from a website if somebody has put it on one. There is nothing to install.

A saved file needs no internet connection at all. A website needs one for the first visit. After that it opens offline, together with the parts you have used; “Keep everything for offline use”, under “Does it work without the internet?”, fetches the others. Chrome, Edge and phones also offer to install the website like an app.

On a phone, open the page from a website. Phones usually show only a preview of a saved page, in which nothing works.

## Plan a conversion

You can skip this, but it answers “Will my tables survive?” before you begin. Under “Plan a conversion”, choose what you have and what you need. The page shows what is kept, what is not, and a tip. “Choose a PDF file” then opens your file and converts it right away.

The address at the top of the browser changes with your choice, for example to `…/#pdf-to-docx`. Save it as a bookmark for a conversion you need often. Selecting a stop on the map shows everything that format can become.

## Convert a file

1. **Choose a file.** Select “Choose files”, or drop the file anywhere on the page. The four samples are there if you only want to look around.
2. **Pick a format.** Under “Convert to” you see the four that suit this file best, and every other format it can become. The conversion starts as soon as you pick one.
3. **Check the result.** The preview shows the content of the new file. “Original” beside it shows the file you started with. Above the preview you can read what was kept and what was not.
4. **Download it.** The button shows the name and size. “Copy” puts the result on the clipboard instead: Word and other documents with their formatting, and tables so that they paste into cells.

![A report converted to Word: the file on the left, the formats in the middle, the result on the right](images/result.png)

To try another format, pick it. Nothing has to be opened again, and a result you already had comes back at once.

Your original file is never changed.

### Paste text instead

Select “Paste text”, or press Ctrl+V (Command+V on a Mac) anywhere on the page. Markdown, HTML, CSV and JSON are recognised. Text copied from a web page, Word or Excel keeps its headings, lists and tables.

## Convert several files

Choose or drop several files, a folder, or a ZIP. Everything in them that the page can open is listed.

![Three files converted to PDF at once, with one download for all of them](images/several-files.png)

- **All of them to one format.** Select “All files” and pick a format. The download is one ZIP. Files that cannot become that format are left out, and the page says which kind they are.
- **Each to its own format.** Select a file in the list and pick a format for it.
- **All of them into one file.** Select “All files”, pick a format, then tick “Join everything into one file”. Documents follow one another, each on a new page. Tables go into one workbook with a sheet for each file. Joining works for PDF, Word, OpenDocument, Rich Text, EPUB, PowerPoint, Markdown, web pages, plain text, LaTeX, Excel and OpenDocument sheets.

Pictures become one PDF the same way: drop them together, pick PDF, and join them.

**Markdown and web pages with pictures beside them:** see [the next part](#convert-markdown-with-its-pictures). A saved web page also uses its style sheets, so menus and banners that it hides stay out.

## Convert Markdown with its pictures

A Markdown file does not contain its pictures, it only names them. There are three ways to bring them along:

- **Together.** Drop the text and its pictures at once, or the whole folder, or a ZIP.
- **Afterwards.** Open the text first. The page lists the pictures that are missing. Choose “Add the pictures” or “Add their folder”, or drop them on the page. The result is made again with them.
- **From the web.** When pictures are on websites, the page names the sites and offers “Load the pictures”. It then reloads once and fetches them from there and nowhere else. The sites see your internet address and which pictures you load. This does not work in Claude’s viewer, and some sites do not allow it. Save such pictures and add them by hand.

Folders, capitals and the kind of slash do not have to match, only the names.

These also come through, beyond headings, lists, tables and the like:

| In the file                                        | In the result                         |
| -------------------------------------------------- | ------------------------------------- |
| ` ```mermaid `                                     | the diagram, as a picture             |
| ` ```js `, ` ```python ` and about 50 more         | code in colours                       |
| `$x^2$`, `$$…$$`, ` ```math `                      | formulas, which stay editable in Word |
| `> [!NOTE]`, `:::tip`, `!!! warning`               | call-outs with a coloured bar         |
| `[TOC]`, `[[_TOC_]]`                               | a table of contents with links        |
| `:ship:`                                           | the emoji                             |
| `[^1]`                                             | footnotes                             |
| `- [x]`                                            | tick boxes                            |
| `\newpage`, `<!-- pagebreak -->`                   | a new page                            |
| `![[picture.png\|300]]`, `{width=50%}`, `=300x200` | the picture in that size              |
| `[[Page]]`                                         | the name of the page                  |
| a term, then `: its meaning`                       | a definition list                     |

## Read scans and photos of text

The page notices when a PDF is only a scan. It then reads the words with OCR (text recognition), on your device.

- Up to six pages are read straight away. For more, the page tells you how long it will take and waits for you to start.
- To try it on a few pages first, open “Settings” and enter them under “Pages”, such as `1-3`.
- Check names and figures afterwards. Clear print is read well, and handwriting is not.

**To keep the pages as they look** and still search and copy the words, pick “Searchable PDF”. It keeps the pages as pictures and puts the words behind them.

**For photos of text**, pick Word, Markdown or plain text. To put the photo itself into the file, choose “Place the picture itself” under “Picture” in the settings.

### Other languages

English is built in. For another language:

1. Download its file from Tesseract’s [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) collection, for example `deu.traineddata` for German or `hin.traineddata` for Hindi.
2. Drop that file on the page, like any other file.
3. Choose the language in the settings, under “Language of the scan”. “All of these” reads mixed pages, but takes longer.

The language stays until you close the page. Chinese, Japanese, Arabic and other scripts work the same way, though the page has been tested most with English.

## Advice for common jobs

| You want to                                    | Pick                   | Good to know                                                                                                          |
| ---------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Change the text of a PDF                       | Word                   | You get normal, editable text, not a copy of each page. If tables come out wrong, compare them with the original.     |
| Get the tables out of a PDF                    | Excel                  | Each table gets a sheet. If one is missing or split, try Word, which keeps tables in place with the text around them. |
| Give a document to an AI tool                  | Markdown               | Small, and it keeps headings, links and tables.                                                                       |
| Send a document that looks the same everywhere | PDF                    | The text is set again with built-in fonts. For an exact copy of Word’s own pages, use Save as PDF in Word.            |
| Put a document on a website                    | Web page               | “Clean code only, no styling” gives markup to paste into a site editor.                                               |
| Read a document on a phone or e-reader         | EPUB                   | Each main heading starts a chapter.                                                                                   |
| Turn notes into slides                         | PowerPoint             | Each main heading starts a slide, and lists become bullets. Footnotes go to the speaker notes.                        |
| Move a table to another program                | CSV                    | If Excel in your country expects semicolons, choose them under “Separate values with”.                                |
| Load a table into a database                   | SQL, SQLite or Parquet | SQL writes statements for PostgreSQL, MySQL, SQLite or SQL Server. SQLite and Parquet are ready-made files.           |
| Correct or translate subtitles                 | Excel, then SRT        | Change the text in the table, then open the table here and pick SRT or WebVTT. Keep the columns Start, End and Text.  |
| Share iPhone photos                            | JPG                    | HEIC pictures open on Apple devices; JPG opens everywhere.                                                            |
| Make an icon for a website                     | Icon                   | One file with every usual size. Start from a square PNG or SVG.                                                       |
| Combine PDFs with other files                  | PDF, joined            | The text of each PDF is set again. To join PDFs without changing their pages, use a PDF tool.                         |

## Tables: numbers, dates and long codes

- **Codes stay as they are.** `00123` keeps its zeros, and numbers with more than 15 digits stay as text, because spreadsheets would change their last digits.
- **A column becomes numbers or dates only when its values agree.** One stray word in a column of dates leaves the whole column as text. To keep everything as text, turn off “Turn numbers and dates into real values”.
- **Dates such as 03/04/2026** are only turned into dates when another date in the column shows which part is the day, such as 25/04/2026. Otherwise they stay as text.
- **European numbers** such as `1.234,56` are recognised.
- **Formulas** travel between Excel and OpenDocument sheets. Every other format gets their results. If a file was made by a program and never opened in Excel, its formulas have no results yet. The page then says so.
- **Hidden sheets** stay hidden in Excel and OpenDocument sheets, and are left out of all other formats. “Include hidden sheets” in the settings adds them.
- **Several sheets** become several CSV files in a ZIP, because a CSV file holds one table.

## Settings

Most conversions need no settings. The list appears under the download button, and only shows what makes a difference for this file and format. The result is made again as soon as you change something.

Settings for the result, such as the page size, are remembered for the next time. Settings for reading, such as the pages or the sheet, belong to the file.

[Formats and settings](formats.md) lists all of them.

## How large a file can be

A laptop handles PDFs of several hundred pages and tables of a few hundred thousand rows. A phone manages less. The limits that are built in:

| What                                       | Limit                                                          |
| ------------------------------------------ | -------------------------------------------------------------- |
| Archives and Office files, unpacked        | 2 GB                                                           |
| Files from a dropped folder                | 2,000                                                          |
| Rows in a table that becomes PDF or slides | 60,000                                                         |
| Rows in `.xlsx` and `.ods`                 | 1,048,576 on a sheet; longer tables continue on a second sheet |
| Columns in `.xlsx` and `.ods`              | 16,384                                                         |
| Rows and columns in `.xls`                 | 65,536 rows and 256 columns, which the format itself allows    |
| Characters in a cell of an Excel file      | 32,767; longer texts are cut, and the page says so             |
| Columns of a table in Word and Rich Text   | 63; the others follow in a second table                        |
| Columns of a table on a slide              | 75; the others follow in a second table                        |
| Columns in SQLite                          | 2,000                                                          |
| Width and height of a WebP picture         | 16,383 pixels                                                  |
| Pages of a document that become pictures   | 200; for a PDF there is no limit                               |

If a file is too big, convert some of its pages or one sheet at a time.

## What stays on your device

Everything. The files are read and converted inside the page, and the page is not allowed to contact any server. To see for yourself, disconnect from the internet and convert something.

- Pictures on websites are only loaded when you ask for it. Otherwise they stay links.
- The page remembers your settings in the browser, such as the page size. It does not remember files, file names or passwords.
- A password for a PDF is only used to open that file.
- Photos lose their camera details, such as the place where they were taken, when they are saved in another picture format. A JPG that is placed in a PDF or another document keeps them.

[Security and privacy](security.md) explains how this is enforced, and where its limits are.

## Keyboard, screen readers and phones

- Everything can be reached with the Tab key and used with Enter or Space. Escape closes the boxes.
- Screen readers hear when a file has opened, when a result is ready, and when something went wrong.
- PDFs made here carry tags, so screen readers can follow their headings, lists and tables.
- The page follows the light or dark setting of your device, and its setting for less movement.
- On a phone the columns stand below each other, and the download button stays at the foot of the screen.

![The page on a phone](images/phone.png)

If something does not work, see [Troubleshooting](troubleshooting.md).
