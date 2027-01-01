# Formats and settings

This page is made from the source by `npm run docs`. Change the source, not this page.

Interchange opens 45 formats and saves 32. “Watch for” says what gets lost, whichever way you convert.
[Conversions](conversions.md) lists what each format can become.

## Documents

| Format              | File names              | Opens | Saves | Good for                                               | Watch for                                                     |
| ------------------- | ----------------------- | ----- | ----- | ------------------------------------------------------ | ------------------------------------------------------------- |
| PDF                 | .pdf                    | yes   | yes   | Sharing and printing. It looks the same everywhere.    | Hard to edit. Convert to Word or Markdown to change the text. |
| Word                | .docx .docm .dotx .dotm | yes   | yes   | Editing together, with comments and tracked changes.   | Layout can shift between Word, Google Docs and LibreOffice.   |
| Word 97–2003        | .doc .dot               | yes   |       | Nothing new. Convert it to .docx to keep using it.     | Pictures inside old files are not read.                       |
| OpenDocument        | .odt .ott               | yes   | yes   | LibreOffice, and offices that require open standards.  | Word opens it, but may adjust styles.                         |
| Rich Text           | .rtf                    | yes   | yes   | Moving formatted text between very different programs. | Files with pictures grow large.                               |
| EPUB                | .epub                   | yes   | yes   | E-readers and phones, where text should reflow.        | Books locked with DRM cannot be opened.                       |
| PowerPoint          | .pptx .pptm .ppsx .potx | yes   | yes   | Slides. Headings become slides, lists become bullets.  | Animations and slide design are not read.                     |
| PowerPoint 97–2003  | .ppt .pps               | yes   |       | Nothing new. Convert it to .pptx.                      | Only the text of each slide is read.                          |
| OpenDocument slides | .odp                    | yes   |       | LibreOffice Impress.                                   | Slide design is not read.                                     |
| Email               | .eml                    | yes   |       | Archiving a message as PDF or text.                    | Attachments are listed, not included.                         |
| Outlook email       | .msg                    | yes   |       | Reading Outlook messages without Outlook.              | Attachments are listed, not included.                         |

## Text

| Format           | File names                | Opens | Saves | Good for                                              | Watch for                                                       |
| ---------------- | ------------------------- | ----- | ----- | ----------------------------------------------------- | --------------------------------------------------------------- |
| Markdown         | .md .markdown .mdown .mkd | yes   | yes   | Notes, documentation, and text for AI tools.          | No fonts, colours or page layout.                               |
| Web page         | .html .htm .xhtml         | yes   | yes   | Publishing on the web, or pasting into a site editor. | Pictures on other websites stay as links, unless you load them. |
| Plain text       | .txt .text .log           | yes   | yes   | Anything, anywhere. Just the words.                   | All formatting and pictures are dropped.                        |
| LaTeX            | .tex                      |       | yes   | Papers and theses with formulas.                      | Needs a LaTeX program to become a PDF.                          |
| Saved web page   | .mht .mhtml               | yes   |       | Pages saved from Chrome or Edge with their pictures.  |                                                                 |
| Jupyter notebook | .ipynb                    | yes   |       | Turning an analysis into a report.                    | Interactive outputs are not kept.                               |
| SRT subtitles    | .srt                      | yes   | yes   | Video players and editors.                            |                                                                 |
| WebVTT subtitles | .vtt                      | yes   | yes   | Subtitles for video on websites.                      |                                                                 |

## Tables

| Format             | File names                | Opens | Saves | Good for                                   | Watch for                                             |
| ------------------ | ------------------------- | ----- | ----- | ------------------------------------------ | ----------------------------------------------------- |
| Excel              | .xlsx .xlsm .xltx .xltm   | yes   | yes   | Sorting, formulas and charts.              | Cell colours, charts and macros are not carried over. |
| Excel 97–2003      | .xls .xlt                 | yes   | yes   | Old systems that insist on .xls.           | Holds 65,536 rows at most.                            |
| Excel binary       | .xlsb                     | yes   |       | Very large workbooks in Excel.             |                                                       |
| OpenDocument sheet | .ods .fods                | yes   | yes   | LibreOffice Calc.                          |                                                       |
| Apple Numbers      | .numbers                  | yes   |       | Opening a Mac spreadsheet on any computer. | Charts are not read.                                  |
| CSV                | .csv                      | yes   | yes   | Moving one table between any two programs. | One sheet, no formatting, no formulas.                |
| TSV                | .tsv .tab                 | yes   | yes   | Like CSV, for text full of commas.         |                                                       |
| SQLite             | .sqlite .sqlite3 .db .db3 | yes   | yes   | A whole database in one file.              |                                                       |
| Parquet            | .parquet .pq              | yes   | yes   | Large tables for pandas, DuckDB or Spark.  | Not for opening in Excel.                             |
| dBase              | .dbf                      | yes   |       | Old databases and map data.                |                                                       |

## Data

| Format     | File names                                  | Opens | Saves | Good for                                     | Watch for                                    |
| ---------- | ------------------------------------------- | ----- | ----- | -------------------------------------------- | -------------------------------------------- |
| JSON       | .json .geojson .webmanifest                 | yes   | yes   | Web apps, APIs and scripts.                  | Dates become text.                           |
| JSON Lines | .jsonl .ndjson                              | yes   | yes   | Logs, big exports and AI training sets.      | One record per line.                         |
| YAML       | .yaml .yml                                  | yes   | yes   | Settings files people edit by hand.          | Comments are lost when converting.           |
| XML        | .xml .rss .atom .kml .gpx .plist .xsd .opml | yes   | yes   | Older business systems, feeds and GPS files. |                                              |
| TOML       | .toml                                       | yes   | yes   | Settings for developer tools.                | Has no empty values, so blanks are left out. |
| SQL        | .sql                                        |       | yes   | Loading a table into a database.             | Check the column types before running it.    |
| Contacts   | .vcf .vcard                                 | yes   | yes   | Phone and email address books.               | Photos are not kept.                         |
| Calendar   | .ics .ical                                  | yes   |       | Listing events in a spreadsheet.             | Repeating events appear once.                |

## Pictures

| Format | File names       | Opens | Saves | Good for                                       | Watch for                            |
| ------ | ---------------- | ----- | ----- | ---------------------------------------------- | ------------------------------------ |
| JPG    | .jpg .jpeg .jfif | yes   | yes   | Photos to send or upload.                      | Slightly blurs text and sharp edges. |
| PNG    | .png             | yes   | yes   | Screenshots, logos and see-through pictures.   | Large files for photos.              |
| WebP   | .webp            | yes   | yes   | Small pictures for websites.                   | Some older programs cannot open it.  |
| HEIC   | .heic .heif      | yes   |       | iPhone photos. Convert to JPG to share them.   |                                      |
| AVIF   | .avif            | yes   |       | Very small web pictures.                       |                                      |
| GIF    | .gif             | yes   |       | Simple animations.                             | Only the first frame is kept.        |
| SVG    | .svg             | yes   |       | Logos and drawings that scale to any size.     | Converts to pixels.                  |
| TIFF   | .tif .tiff       | yes   | yes   | Print shops, scanners and archives.            | Very large files.                    |
| BMP    | .bmp .dib        | yes   | yes   | Old Windows programs.                          | Very large files.                    |
| Icon   | .ico             | yes   | yes   | Website and app icons, in all the usual sizes. |                                      |

A PDF that is only a scan can also be saved as a **searchable PDF** (`spdf`): the same pages with their text underneath, so that it can be found and copied.

## Settings for reading a file

These belong to one file. The page shows a setting only where it changes something. The first column is its name for [scripts](scripting.md).

| Name          | Setting                                   | Choices                                                                                                                                                                                                                                        | Starts as           |
| ------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `pages`       | Pages                                     | All pages, or 1-3, 7                                                                                                                                                                                                                           | empty               |
| `ocrLang`     | Language of the scan                      | `eng` English                                                                                                                                                                                                                                  | `eng`               |
| `keepHeaders` | Keep repeated page headers and footers    | on or off                                                                                                                                                                                                                                      | off                 |
| `mainOnly`    | Main text only, without menus and footers | on or off                                                                                                                                                                                                                                      | on                  |
| `breaks`      | Keep every line break                     | on or off                                                                                                                                                                                                                                      | off                 |
| `asMarkdown`  | Read # and ** as formatting               | on or off                                                                                                                                                                                                                                      | depends on the file |
| `notes`       | Include speaker notes                     | on or off                                                                                                                                                                                                                                      | on                  |
| `sheet`       | Sheets                                    | `all` All sheets                                                                                                                                                                                                                               | `all`               |
| `hidden`      | Include hidden sheets                     | on or off                                                                                                                                                                                                                                      | off                 |
| `header`      | First row                                 | `auto` Decide for me<br>`yes` Column names<br>`no` Data                                                                                                                                                                                        | `auto`              |
| `delim`       | Values are separated by                   | `auto` Decide for me<br>`,` Commas<br>`;` Semicolons<br>`\t` Tabs<br>`\|` Pipes \|                                                                                                                                                             | `auto`              |
| `encoding`    | Text encoding                             | `auto` Decide for me<br>`utf-8` UTF-8<br>`windows-1252` Western (Windows)<br>`windows-1250` Central European<br>`windows-1251` Cyrillic<br>`shift_jis` Japanese (Shift-JIS)<br>`gbk` Chinese (GBK)<br>`big5` Chinese (Big5)<br>`euc-kr` Korean | `auto`              |
| `how`         | Picture                                   | `text` Read the text in it<br>`picture` Place the picture itself<br>`both` Both                                                                                                                                                                | `text`              |
| `scope`       | What to take                              | `auto` Tables only<br>`all` Tables and all other text                                                                                                                                                                                          | `auto`              |

`how` starts as `picture` for PDF, and as `text` for everything else.

## Settings for writing the result

The page remembers these for the next time.

| Name          | Setting                                    | Choices                                                                                                                   | Starts as              | Used for                                                   |
| ------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------- |
| `page`        | Page size                                  | `auto` Automatic (A4 if unsure)<br>`A4` A4<br>`Letter` US Letter<br>`Legal` US Legal<br>`A3` A3<br>`A5` A5                | `auto`                 | PDF, Word, OpenDocument, Rich Text, pictures of a document |
| `orientation` | Direction                                  | `auto` Automatic<br>`portrait` Upright<br>`landscape` Sideways                                                            | `auto`                 | PDF, Word                                                  |
| `font`        | Typeface                                   | `auto` Like the original<br>`sans` Sans-serif<br>`serif` Serif                                                            | `auto`                 | PDF, Word, OpenDocument, Rich Text                         |
| `size`        | Text size                                  | `small` Small<br>`normal` Normal<br>`large` Large                                                                         | `normal`               | PDF, pictures of a document                                |
| `margins`     | Margins                                    | `narrow` Narrow<br>`normal` Normal<br>`wide` Wide                                                                         | `normal`               | PDF                                                        |
| `numbers`     | Page numbers                               | on or off                                                                                                                 | on                     | PDF                                                        |
| `docNumbers`  | Page numbers                               | on or off                                                                                                                 | off                    | Word                                                       |
| `imgPage`     | Page size                                  | `fit` Fit the picture<br>`A4` A4<br>`Letter` US Letter                                                                    | `fit`                  | PDF from pictures                                          |
| `images`      | Pictures                                   | `files` In an images folder (ZIP)<br>`embed` Inside the file<br>`none` Leave out                                          | `files`                | Markdown                                                   |
| `htmlImages`  | Pictures                                   | `embed` Inside the file<br>`files` In an images folder (ZIP)<br>`none` Leave out                                          | `embed`                | Web page                                                   |
| `htmlStyle`   | Style                                      | `page` A finished page<br>`bare` Clean code only, no styling                                                              | `page`                 | Web page                                                   |
| `front`       | Title and author at the top (front matter) | on or off                                                                                                                 | off                    | Markdown                                                   |
| `links`       | Show link addresses                        | on or off                                                                                                                 | on                     | Plain text                                                 |
| `layout`      | Arrange the text                           | `flow` In reading order<br>`layout` Spaced like the page                                                                  | `flow`                 | Plain text from PDF                                        |
| `csvDelim`    | Separate values with                       | `,` Commas<br>`;` Semicolons (Excel in Europe)<br>`\|` Pipes \|                                                           | `,`                    | CSV                                                        |
| `csvValues`   | Numbers and dates                          | `clean` Plain, for other programs<br>`shown` As shown in the sheet                                                        | `clean`                | CSV, TSV                                                   |
| `bom`         | Mark as UTF-8 so Excel shows accents       | on or off                                                                                                                 | decided by the content | CSV                                                        |
| `noFormulas`  | Stop texts from running as formulas        | on or off                                                                                                                 | off                    | CSV, TSV                                                   |
| `types`       | Turn numbers and dates into real values    | on or off                                                                                                                 | on                     | Excel, OpenDocument sheet, Excel 97–2003                   |
| `split`       | Give nested lists a sheet of their own     | on or off                                                                                                                 | on                     | tables and databases from JSON, YAML, TOML and XML         |
| `indent`      | Indentation                                | `2` Indented, 2 spaces<br>`4` Indented, 4 spaces<br>`tab` Indented, tabs<br>`none` Compact                                | `2`                    | JSON                                                       |
| `nested`      | Turn “a.b” columns into nested objects     | on or off                                                                                                                 | off                    | JSON, JSON Lines, YAML, TOML                               |
| `dialect`     | Database                                   | `postgres` PostgreSQL<br>`mysql` MySQL or MariaDB<br>`sqlite` SQLite<br>`mssql` SQL Server                                | `postgres`             | SQL                                                        |
| `tidy`        | Tidy column names (unit_price)             | on or off                                                                                                                 | on                     | SQL, SQLite                                                |
| `shape`       | Slide shape                                | `16:9` Widescreen 16:9<br>`4:3` Standard 4:3                                                                              | `16:9`                 | PowerPoint                                                 |
| `dpi`         | Sharpness                                  | `96` Screen, 96 dpi<br>`150` Good, 150 dpi<br>`200` High, 200 dpi<br>`300` Print, 300 dpi                                 | `150`                  | PNG, JPG, WebP, TIFF                                       |
| `max`         | Longest side                               | `0` Keep the size<br>`4000` 4000 px<br>`2560` 2560 px<br>`1920` 1920 px<br>`1280` 1280 px<br>`800` 800 px<br>`400` 400 px | `0`                    | PNG, JPG, WebP, BMP, TIFF                                  |
| `quality`     | Quality                                    | `0.95` Best<br>`0.88` High<br>`0.75` Medium, smaller file<br>`0.55` Low, smallest file                                    | `0.88`                 | JPG, WebP                                                  |
