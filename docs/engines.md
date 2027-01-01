# Engines

The libraries that Interchange builds on, how they get into the page, and how to add, update or remove one.

- [What is inside](#what-is-inside)
- [From the package to the page](#from-the-package-to-the-page)
- [Using an engine in the source](#using-an-engine-in-the-source)
- [Add an engine](#add-an-engine)
- [Update an engine](#update-an-engine)
- [Remove an engine](#remove-an-engine)
- [Fonts](#fonts)
- [Licences](#licences)

## What is inside

Each row is one compressed block in the page. The table is made from [`scripts/engines.mjs`](../scripts/engines.mjs) by `npm run docs`.

<!-- engines: start -->

| Block        | What it does                                                                    | Made from                                                                                                                                                                                                                       | Runs        | Loaded by         | Size unpacked |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------- | ------------- |
| `marked`     | Markdown to HTML                                                                | [marked](https://www.npmjs.com/package/marked) 18.4.4                                                                                                                                                                           | in the page | `21-read-text.js` | 64 KB         |
| `emoji`      | Emoji names such as :ship: in Markdown                                          | [gemoji](https://www.npmjs.com/package/gemoji) 8.1.0                                                                                                                                                                            | in the page | `21-read-text.js` | 51 KB         |
| `highlight`  | Colours for code                                                                | [highlight.js](https://www.npmjs.com/package/highlight.js) 11.13.0                                                                                                                                                              | in the page | `16-code.js`      | 201 KB        |
| `mermaid`    | Mermaid diagrams to drawings                                                    | [mermaid](https://www.npmjs.com/package/mermaid) 13.0.0                                                                                                                                                                         | in the page | `16-code.js`      | 2599 KB       |
| `yaml`       | YAML, reading and writing                                                       | [js-yaml](https://www.npmjs.com/package/js-yaml) 5.6.1                                                                                                                                                                          | in the page | `30-read-data.js` | 58 KB         |
| `toml`       | TOML, reading and writing                                                       | [smol-toml](https://www.npmjs.com/package/smol-toml) 1.9.1                                                                                                                                                                      | in the page | `30-read-data.js` | 14 KB         |
| `temml`      | TeX formulas to MathML                                                          | [temml](https://www.npmjs.com/package/temml) 0.14.1                                                                                                                                                                             | in the page | `15-math.js`      | 165 KB        |
| `pdf`        | Reads and draws PDFs: the part that runs in the page                            | [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) 6.5.438                                                                                                                                                                  | in the page | `33-read-pdf.js`  | 525 KB        |
| `pdf-worker` | Reads and draws PDFs: the part that does the work                               | [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) 6.5.438                                                                                                                                                                  | in a worker | `33-read-pdf.js`  | 1296 KB       |
| `pdf-data`   | Character maps, two symbol fonts, and the JPEG 2000 and JBIG2 decoders for PDFs | [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) 6.5.438                                                                                                                                                                  | in a worker | `33-read-pdf.js`  | 1506 KB       |
| `fonts`      | The typefaces that the PDF writer embeds                                        | [assets/fonts](../assets/fonts)                                                                                                                                                                                                 | holds data  | `45-write-pdf.js` | 929 KB        |
| `xlsx`       | Reads Excel, Numbers and dBase files, and writes .xls                           | [@e965/xlsx](https://www.npmjs.com/package/@e965/xlsx) 0.20.3                                                                                                                                                                   | in a worker | `30-read-data.js` | 930 KB        |
| `parquet`    | Parquet, reading and writing                                                    | [hyparquet](https://www.npmjs.com/package/hyparquet) 1.35.3<br>[hyparquet-compressors](https://www.npmjs.com/package/hyparquet-compressors) 1.1.5<br>[hyparquet-writer](https://www.npmjs.com/package/hyparquet-writer) 0.18.12 | in a worker | `30-read-data.js` | 231 KB        |
| `sql`        | SQLite databases                                                                | [sql.js](https://www.npmjs.com/package/sql.js) 1.17.0                                                                                                                                                                           | in a worker | `30-read-data.js` | 62 KB         |
| `sql-wasm`   | SQLite itself, as WebAssembly                                                   | [sql.js](https://www.npmjs.com/package/sql.js) 1.17.0                                                                                                                                                                           | in a worker | `30-read-data.js` | 672 KB        |
| `utif`       | TIFF pictures                                                                   | [utif2](https://www.npmjs.com/package/utif2) 4.1.0                                                                                                                                                                              | in a worker | `30-read-data.js` | 106 KB        |
| `heif`       | HEIC pictures from iPhones                                                      | [libheif-js](https://www.npmjs.com/package/libheif-js) 1.23.7                                                                                                                                                                   | in a worker | `30-read-data.js` | 89 KB         |
| `heif-wasm`  | libheif and libde265, as WebAssembly                                            | [libheif-js](https://www.npmjs.com/package/libheif-js) 1.23.7                                                                                                                                                                   | in a worker | `30-read-data.js` | 1423 KB       |
| `ocr`        | Reads text in pictures                                                          | [tesseract.js-core](https://www.npmjs.com/package/tesseract.js-core) 7.0.0                                                                                                                                                      | in a worker | `34-ocr.js`       | 87 KB         |
| `ocr-wasm`   | Tesseract itself, as WebAssembly                                                | [tesseract.js-core](https://www.npmjs.com/package/tesseract.js-core) 7.0.0                                                                                                                                                      | in a worker | `34-ocr.js`       | 2791 KB       |
| `ocr-eng`    | What Tesseract knows about printed English                                      | [assets/ocr](../assets/ocr)                                                                                                                                                                                                     | holds data  | `34-ocr.js`       | 4017 KB       |
| `notices`    | The licence texts behind “Show the full licence texts”                          | the licence texts                                                                                                                                                                                                               | holds data  | `70-app.js`       |               |

<!-- engines: end -->

One library is missing from the table, because it is not packed: [fflate](https://www.npmjs.com/package/fflate) handles ZIP files and unpacks the other blocks in browsers that cannot do it themselves. It is part of the script and always there.

`npm run build -- --sizes` shows how much room each block takes in the page.

## From the package to the page

```mermaid
flowchart LR
  npm["node_modules"] --> make["make() in scripts/engines.mjs"]
  assets["assets/"] --> make
  make --> deflate["deflate, then base64"]
  deflate --> block["&lt;script type=text/plain id=pk-…&gt;"]
  block --> page["dist/interchange.html"]
```

`ENGINES` in `scripts/engines.mjs` lists the blocks. `make` returns the bytes of a block. There are four ways to do that:

| Helper         | For                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `bundle`       | libraries that come as modules. A small file in `src/engines/` imports them and gives them a global name |
| `script`       | libraries that come as a finished script                                                                 |
| `files`        | several small files in one block, such as fonts. `Packs.bundle` hands them out by name                   |
| `readFileSync` | a single file, such as WebAssembly                                                                       |

On the website, the same compressed bytes lie in files of their own, without base64, and `Packs` fetches them. Whoever calls `Packs` does not notice.

## Using an engine in the source

In the page:

```js
await Packs.script('yaml'); // runs the script once; its global name is there afterwards
const value = YAML.load(text);
```

In a worker, for anything heavy:

```js
const worker = makeWorker(
  ['sql'], // blocks that hold scripts
  wasm => {
    // this function runs in the worker and sees nothing of the page
    let SQL;
    return {
      async count(bytes) {
        SQL ||= await initSqlJs({ wasmBinary: wasm['sql-wasm'] });
        const db = new SQL.Database(bytes);
        return db.exec('select count(*) from sqlite_master')[0].values[0][0];
      },
    };
  },
  ['sql-wasm'], // blocks that hold WebAssembly
);
const tables = await worker.call('count', [bytes]);
```

`Packs.bytes(id)` gives the plain bytes of a block, and `Packs.module(id)` loads a block that is a module.

## Add an engine

1. **Check that it fits.** It must run without a server and without downloading anything, its licence must allow it to be passed on, and the page must stay below 16 MiB. Many libraries fetch a worker or WebAssembly by address. They need an option to take it from memory, such as `wasmBinary`.
2. Install it with its exact version: `npm install --save-exact NAME`.
3. If it comes as modules, add a file to `src/engines/` that puts what you need into a global name.
4. Add an entry to `ENGINES`, and its licence to `LICENCES`, in `scripts/engines.mjs`. Libraries inside the library count too: look into its `node_modules` and its source.
5. Add the global name to `globals` in `eslint.config.mjs`.
6. Name it in `CREDITS` in `src/70-app.js`.
7. Run `npm run build`, `npm run docs` and the tests.
8. Try a page opened from disk, in Chrome, Firefox and Safari. This is where new engines usually fail.

## Update an engine

1. Read what changed in the library since the version in the table.
2. `npm install --save-exact NAME@VERSION`
3. `npm run build`, `npm run docs`, `npm run check`, `npm test`
4. Look at every changed snapshot. A better result is a reason to update the snapshot; a worse one is a reason to stay on the old version.
5. Commit the change together with the new page.

Points to watch:

- **PDF.js** changes often. The code uses its `legacy` build, and reaches into a few details: the names of the drawing instructions, the way fonts are described, and `BinaryDataFactory`, which hands over character maps and decoders. [Compare many PDFs](testing.md#comparing-many-pdfs) after an update.
- **tesseract.js-core** has a newer version than the one that npm calls “latest”. npm shows 6.1.2 as the newest, but 7.0.0 is newer, and Tesseract inside it as well. Do not “update” it back.
- **@e965/xlsx** is SheetJS Community Edition, repackaged. SheetJS itself no longer publishes to npm, where the package named `xlsx` is old and has known weaknesses.
- **libheif-js** is under the LGPL. It is used unchanged and as a block of its own, so that it could be replaced. Keep it that way.
- **katex** in `overrides` in `package.json` belongs to `markdownlint-cli2`, a tool. It raises the version of a package with a known weakness, and nothing of it reaches the page.

Dependabot suggests updates every month. [Maintenance](maintenance.md#updates) explains what to do with its pull requests.

## Remove an engine

Take the entry out of `ENGINES` and `LICENCES`, the package out of `package.json`, the name out of `eslint.config.mjs` and `CREDITS`, and the code that used it. The build then fails if something still asks for the block by name in a test, and `npm run docs` updates this page.

## Fonts

The PDF writer embeds fonts from `assets/fonts`. They are cut-down copies of the originals in `assets/fonts/source`: Latin, Greek and Cyrillic letters, with kerning in the old form that is easy to read. `scripts/fonts.py` makes them, and the start of that file says how to run it.

| In the page                 | Made from       | Used for                                     |
| --------------------------- | --------------- | -------------------------------------------- |
| Interchange Sans            | Source Sans 3   | text in PDFs                                 |
| Interchange Serif           | Source Serif 4  | text in PDFs whose source had a serif face   |
| Interchange Mono            | Source Code Pro | code in PDFs                                 |
| Interchange Symbols         | DejaVu Sans     | arrows, ticks and mathematical signs in PDFs |
| Figtree, as `figtree.woff2` | Figtree         | the page itself                              |

The copies have names of their own, because the licence reserves the name “Source” for the unchanged fonts.

## Licences

`npm run build` collects the full licence texts in `THIRD-PARTY-NOTICES.txt` and also packs them into the page, behind “Show the full licence texts” at its foot. Whoever passes the page on passes them on too, which is what the licences ask for.

<!-- licences: start -->

| Part                                                                 | Licence                          |
| -------------------------------------------------------------------- | -------------------------------- |
| PDF.js                                                               | Apache 2.0                       |
| Adobe character maps, in PDF.js                                      | BSD 3-clause                     |
| OpenJPEG, in PDF.js                                                  | BSD 2-clause                     |
| OpenJPEG build for PDF.js                                            | BSD 2-clause                     |
| JBIG2 decoder from PDFium, in PDF.js                                 | BSD 3-clause                     |
| JBIG2 build for PDF.js                                               | Apache 2.0                       |
| Foxit fonts from PDFium, in PDF.js                                   | BSD 3-clause                     |
| SheetJS Community Edition                                            | Apache 2.0                       |
| Tesseract, tesseract.js-core and the English data from tessdata_fast | Apache 2.0                       |
| Leptonica, in Tesseract                                              | BSD 2-clause                     |
| sql.js (SQLite itself is in the public domain)                       | MIT                              |
| hyparquet                                                            | MIT                              |
| hyparquet-writer                                                     | MIT                              |
| hyparquet-compressors                                                | MIT                              |
| hysnappy                                                             | MIT                              |
| fzstd                                                                | MIT                              |
| libheif and libde265                                                 | LGPL 3.0                         |
| GNU General Public License 3, which the LGPL refers to               | GPL 3.0                          |
| UTIF2                                                                | MIT                              |
| pako                                                                 | MIT and Zlib                     |
| marked                                                               | MIT                              |
| Mermaid                                                              | MIT                              |
| Libraries inside Mermaid                                             | MIT, ISC, BSD and others         |
| highlight.js                                                         | BSD 3-clause                     |
| gemoji                                                               | MIT                              |
| Temml                                                                | MIT                              |
| js-yaml                                                              | MIT                              |
| smol-toml                                                            | BSD 3-clause                     |
| fflate                                                               | MIT                              |
| Figtree                                                              | SIL Open Font License 1.1        |
| Source Sans 3                                                        | SIL Open Font License 1.1        |
| Source Serif 4                                                       | SIL Open Font License 1.1        |
| Source Code Pro                                                      | SIL Open Font License 1.1        |
| DejaVu Sans                                                          | Bitstream Vera and Arev licences |

<!-- licences: end -->

The libraries permit use in open and in closed projects. The LGPL asks that people may replace the library, and the GPL text is only there because the LGPL refers to it. This is a summary, not legal advice.
