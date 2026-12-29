# Conversions

This page is made from the source by `npm run docs`. Change the source, not this page.

“Best” is what the page suggests first. Some targets depend on what is in the file:

- Documents become Excel, CSV or OpenDocument sheets only when they contain a table.
- A scanned PDF can also become a searchable PDF. Its best targets are Word, Searchable PDF, Markdown, Plain text.
- Tables with columns for times and text can also become SRT or WebVTT subtitles.
- Tables with columns for names and phone numbers or emails can also become contacts.

## Documents

| From                | Best                                | Also                                                                                                                              |
| ------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| PDF                 | Word, Markdown, Excel, JPG          | Plain text, Web page, CSV, PNG, EPUB, PowerPoint, OpenDocument, Rich Text, JSON, WebP, TIFF, LaTeX, XML, OpenDocument sheet, YAML |
| Word                | PDF, Markdown, Web page, Plain text | OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet           |
| Word 97–2003        | Word, PDF, Markdown, OpenDocument   | Web page, Plain text, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet   |
| OpenDocument        | Word, PDF, Markdown, Web page       | Plain text, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet             |
| Rich Text           | Word, PDF, Markdown, Web page       | Plain text, OpenDocument, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet          |
| EPUB                | PDF, Word, Markdown, Plain text     | Web page, OpenDocument, Rich Text, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet       |
| PowerPoint          | PDF, Word, Markdown, JPG            | Web page, Plain text, OpenDocument, Rich Text, EPUB, LaTeX, PNG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet      |
| PowerPoint 97–2003  | PowerPoint, PDF, Word, Markdown     | Web page, Plain text, OpenDocument, Rich Text, EPUB, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet |
| OpenDocument slides | PowerPoint, PDF, Word, Markdown     | Web page, Plain text, OpenDocument, Rich Text, EPUB, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet |
| Email               | PDF, Word, Markdown, Plain text     | Web page, OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet |
| Outlook email       | PDF, Word, Markdown, Plain text     | Web page, OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet |

## Text

| From             | Best                                     | Also                                                                                                                                                                                 |
| ---------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown         | Word, PDF, Web page, Plain text          | OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet                                                              |
| Web page         | Markdown, Word, PDF, Plain text          | OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet                                                              |
| Plain text       | Word, PDF, Markdown, Web page            | OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet                                                              |
| Saved web page   | PDF, Markdown, Word, Web page            | Plain text, OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet                                                  |
| Jupyter notebook | PDF, Web page, Markdown, Word            | Plain text, OpenDocument, Rich Text, EPUB, PowerPoint, LaTeX, PNG, JPG, Excel, CSV, JSON, XML, YAML, WebP, TIFF, OpenDocument sheet                                                  |
| SRT subtitles    | WebVTT subtitles, Plain text, Excel, CSV | JSON, PDF, Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG |
| WebVTT subtitles | SRT subtitles, Plain text, Excel, CSV    | JSON, PDF, Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG |

## Tables

| From               | Best                       | Also                                                                                                                                                                                  |
| ------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Excel              | CSV, PDF, JSON, Markdown   | Web page, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG           |
| Excel 97–2003      | Excel, CSV, PDF, JSON      | Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG                |
| Excel binary       | Excel, CSV, PDF, JSON      | Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG |
| OpenDocument sheet | Excel, CSV, PDF, JSON      | Web page, Markdown, Word, TSV, JSON Lines, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG                     |
| Apple Numbers      | Excel, CSV, PDF, JSON      | Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG |
| CSV                | Excel, JSON, PDF, Markdown | CSV, Web page, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG      |
| TSV                | Excel, CSV, JSON, Markdown | PDF, Web page, Word, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG           |
| SQLite             | Excel, CSV, JSON, SQL      | PDF, Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG         |
| Parquet            | CSV, Excel, JSON, SQLite   | PDF, Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG             |
| dBase              | Excel, CSV, JSON, SQLite   | PDF, Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG    |

## Data

| From       | Best                       | Also                                                                                                                                                                                  |
| ---------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSON       | Excel, CSV, YAML, Markdown | JSON, XML, TOML, JSON Lines, TSV, Web page, PDF, Word, OpenDocument sheet, SQL, SQLite, Parquet, Plain text, Excel 97–2003                                                            |
| JSON Lines | Excel, CSV, JSON, Parquet  | YAML, XML, TOML, TSV, Web page, Markdown, PDF, Word, OpenDocument sheet, SQL, SQLite, Plain text, Excel 97–2003                                                                       |
| YAML       | JSON, Excel, TOML, CSV     | XML, JSON Lines, TSV, Web page, Markdown, PDF, Word, OpenDocument sheet, SQL, SQLite, Parquet, Plain text, Excel 97–2003                                                              |
| XML        | Excel, JSON, CSV, YAML     | TOML, JSON Lines, TSV, Web page, Markdown, PDF, Word, OpenDocument sheet, SQL, SQLite, Parquet, Plain text, Excel 97–2003                                                             |
| TOML       | JSON, YAML, Excel, CSV     | XML, JSON Lines, TSV, Web page, Markdown, PDF, Word, OpenDocument sheet, SQL, SQLite, Parquet, Plain text, Excel 97–2003                                                              |
| Contacts   | Excel, CSV, JSON, PDF      | Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG |
| Calendar   | Excel, CSV, PDF, JSON      | Web page, Markdown, Word, TSV, JSON Lines, OpenDocument sheet, Excel 97–2003, SQL, SQLite, Parquet, XML, YAML, Plain text, OpenDocument, Rich Text, PowerPoint, TOML, LaTeX, PNG, JPG |

## Pictures

| From | Best                        | Also                                                                                                             |
| ---- | --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| JPG  | PDF, Word, Plain text, WebP | JPG, PNG, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, Icon, OpenDocument, Rich Text, JSON         |
| PNG  | JPG, PDF, WebP, Word        | Plain text, PNG, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, Icon, OpenDocument, Rich Text, JSON  |
| WebP | JPG, PNG, PDF, Plain text   | Word, WebP, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, Icon, OpenDocument, Rich Text, JSON       |
| HEIC | JPG, PNG, PDF, WebP         | Word, Plain text, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, Icon, OpenDocument, Rich Text, JSON |
| AVIF | JPG, PNG, PDF, WebP         | Word, Plain text, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, Icon, OpenDocument, Rich Text, JSON |
| GIF  | PNG, JPG, PDF, WebP         | Word, Plain text, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, Icon, OpenDocument, Rich Text, JSON |
| SVG  | PNG, JPG, PDF, Icon         | Word, Plain text, WebP, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, OpenDocument, Rich Text, JSON |
| TIFF | JPG, PDF, Word, PNG         | Plain text, WebP, Searchable PDF, Markdown, Excel, CSV, Web page, BMP, Icon, OpenDocument, Rich Text, JSON       |
| BMP  | PNG, JPG, PDF, WebP         | Word, Plain text, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, Icon, OpenDocument, Rich Text, JSON      |
| Icon | PNG, JPG, WebP, PDF         | Word, Plain text, Searchable PDF, Markdown, Excel, CSV, Web page, TIFF, BMP, OpenDocument, Rich Text, JSON       |

## Names of the targets

[Scripts](scripting.md) use these names: `await Interchange.convert(file, 'docx')`.

| Target             | Name      |
| ------------------ | --------- |
| PDF                | `pdf`     |
| Searchable PDF     | `spdf`    |
| Word               | `docx`    |
| OpenDocument       | `odt`     |
| Rich Text          | `rtf`     |
| EPUB               | `epub`    |
| PowerPoint         | `pptx`    |
| Web page           | `html`    |
| Markdown           | `md`      |
| Plain text         | `txt`     |
| LaTeX              | `tex`     |
| SRT subtitles      | `srt`     |
| WebVTT subtitles   | `vtt`     |
| Excel              | `xlsx`    |
| OpenDocument sheet | `ods`     |
| Excel 97–2003      | `xls`     |
| CSV                | `csv`     |
| TSV                | `tsv`     |
| JSON               | `json`    |
| JSON Lines         | `jsonl`   |
| YAML               | `yaml`    |
| XML                | `xml`     |
| TOML               | `toml`    |
| SQL                | `sql`     |
| SQLite             | `sqlite`  |
| Parquet            | `parquet` |
| Contacts           | `vcf`     |
| PNG                | `png`     |
| JPG                | `jpg`     |
| WebP               | `webp`    |
| BMP                | `bmp`     |
| Icon               | `ico`     |
| TIFF               | `tiff`    |
