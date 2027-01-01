# Reference

This page is made from the source by `npm run docs`. Change the source, not this page.

Everything that the source files share with each other, in the order of the files. [Modules](modules.md) explains how they work together.

- [00-base.js](#00-basejs): Helpers
- [10-model.js](#10-modeljs): The shared models
- [15-math.js](#15-mathjs): Formulas
- [16-code.js](#16-codejs): Code, diagrams and call-outs
- [17-pictures.js](#17-picturesjs): The pictures of a document, checked once after reading
- [20-read-html.js](#20-read-htmljs): Reader: web pages
- [21-read-text.js](#21-read-textjs): Readers: Markdown, plain text and notebooks
- [22-read-docx.js](#22-read-docxjs): Reader: Word
- [23-read-office.js](#23-read-officejs): Readers: OpenDocument, PowerPoint and EPUB
- [24-read-legacy.js](#24-read-legacyjs): Readers: Rich Text, old Office files and mail
- [30-read-data.js](#30-read-datajs): Readers: spreadsheets, data and special pictures
- [33-read-pdf.js](#33-read-pdfjs): Reader: PDF
- [34-ocr.js](#34-ocrjs): Reading text in pictures
- [40-write-text.js](#40-write-textjs): Writers: HTML, Markdown and plain text
- [41-write-docx.js](#41-write-docxjs): Writer: Word
- [42-write-xlsx.js](#42-write-xlsxjs): Writers: Excel and OpenDocument sheets
- [43-write-pptx.js](#43-write-pptxjs): Writer: PowerPoint
- [44-write-more.js](#44-write-morejs): Writers: OpenDocument, EPUB, Rich Text and LaTeX
- [45-write-pdf.js](#45-write-pdfjs): Writer: PDF
- [46-write-data.js](#46-write-datajs): Writers: data and tables
- [47-write-image.js](#47-write-imagejs): Writers: pictures
- [60-formats.js](#60-formatsjs): Formats and conversions
- [65-guide.js](#65-guidejs): The guide on the page
- [70-app.js](#70-appjs): The interface

## 00-base.js

**Helpers.** Small helpers that everything else uses, the loader for the packed engines, background workers, ZIP, XML, picture sizes and canvases. [Open the file](../src/00-base.js)

- `enc`: Shared UTF-8 encoder.
- `utf8(s)`: Text to UTF-8 bytes.
- `class UserError`: An error whose message is written for the person using the page.
- `explained(e)`: Gives an error that the browser raised a wording that helps: files nested without end, and files that are too large.
- `HTML_ESC`: The characters that must be escaped in HTML and XML text.
- `esc(s)`: Escapes text for HTML, attribute values included.
- `decodeUri(s)`: Undoes percent-encoding in an address or path. Text that is not valid percent-encoding, such as "100%", stays as it is.
- `unsafeLink(u)`: True for addresses that would run code when followed. Browsers ignore white space and control characters inside them, so these are ignored here too.
- `xmlSafe(s)`: Removes characters that XML 1.0 forbids, including halves of surrogate pairs.
- `xesc(s)`: Escapes text for XML and drops characters that XML cannot hold.
- `clamp(n, lo, hi)`: Keeps a number between two limits.
- `sum(a)`: Adds up a list of numbers.
- `most(list, of, least)`: The largest value in a list of any length. Math.max(...list) fails beyond about 100,000 items.
- `append(list, items)`: Adds all items of one list to another. list.push(...items) fails with very long lists, beyond about 100,000 items in Chrome.
- `uniq(a)`: The list without repeats, in its first order.
- `isObj(v)`: True for plain objects: not null, arrays or dates.
- `setOwn(o, k, v)`: Sets a property on a plain object even when its name has a special meaning, such as \_\_proto\_\_.
- `pad2(n)`: A number with at least two digits, for times.
- `median(a)`: The middle value of a list, or 0 when it is empty.
- `plural(n, one, many)`: A count with its noun: "1 page", "1,200 rows".
- `listed(a)`: A list in words: "tables, links and pictures".
- `breathe`: Gives the browser a chance to paint between heavy steps.
- `lastBreath`: When the page last had a chance to paint (see maybeBreathe).
- `maybeBreathe()`: Calls breathe() at most every 40 ms, so that it can sit inside tight loops.
- `sleep(ms)`: Waits for a number of milliseconds.
- `untilStopped(work, signal)`: Work that can be left at any time: rejects as soon as the signal says so, even while an engine is stuck on a damaged file.
- `sideBySide(limit)`: Runs work side by side, at most `limit` pieces at once. add() waits for a free place, end() for everything. Either one throws when a piece has failed.
- `fileSize(n)`: A size in words, in decimal units: "9.6 KB".
- `splitName(name)`: Splits "report.v2.pdf" into its base name and its extension in lower case.
- `safeName(s)`: A file name that every operating system accepts. Signs that turn the direction of writing go too: they can make a program look like a document.
- `slug(s)`: An identifier for headings and anchors: "Costs & fees" becomes "costs-fees".
- `namer()`: Makes names unique inside one set: "a.csv", "a 2.csv"...
- `b64ToBytes(b64)`: Base64 text to bytes. Accepts line breaks, missing padding and the URL-safe alphabet.
- `bytesToB64(bytes)`: Bytes to base64 text.
- `dataUri(bytes, mime)`: Bytes as a data: address, for pictures inside HTML.
- `latin1(bytes, a, b)`: Bytes to a string, one character per byte. Used to look for signatures in binary files.
- `concatBytes(parts)`: Joins several byte arrays.
- `hash32(bytes)`: A quick fingerprint used to notice the same picture twice. Not for security.
- `decodeText(bytes, forced)`: Text from bytes: honours byte-order marks, then UTF-8, then falls back to the Windows Western code page.
- `PARTS`: Where the engines lie when they are not in the page: {id: [address, checksum]}. Only the edition for web servers has this, and the build fills it in (scripts/site.mjs). In the page that is one file it stays null.
- `fetchPart(id)`: Fetches one engine from beside the page. The checksum makes sure that it is the one this page was built with.
- `Packs`: Loader for the engines, which sit in the page as compressed text (see docs/architecture.md). Each is unpacked once, when it is first needed.
- `patienceFor(bytes)`: How long a library may take to read a file, in milliseconds: generous even on a phone, but not endless.
- `workerMain(glue)`: What runs inside every background worker: it waits for the WebAssembly, then answers calls. It sees nothing of the page.
- `makeWorker(packIds, glue, wasmIds)`: A background worker made from a function in this file plus some packed scripts. `glue` runs inside the worker and returns an object of async methods; the returned proxy calls them by name: `await w.call('read', bytes)`.
- `STORED`: File types that are compressed already, so zipping them again would only cost time.
- `zipFiles(files, { storeFirst })`: files: {path: string|Uint8Array}. Entries keep their order; already-compressed media are stored.
- `UNPACK_LIMIT`: The most an archive may unpack to. Larger ones would crash the tab.
- `tooLarge()`: The message for an archive that is over the limit.
- `isBomb(packedSize, size)`: Whether something unpacks to a suspicious size. Real documents shrink to a tenth or a fiftieth. Shrinking to less than a three hundredth and still being large is only reached by files that are made to fill the memory.
- `bomb()`: The message for such a file.
- `checkArchive(bytes)`: Looks at what a ZIP says it holds, without unpacking it. For libraries that unpack by themselves.
- `unzip(bytes, keep)`: Opens a ZIP, or an Office file, which is a ZIP too: {path: bytes}. With `keep` false it only checks the sizes.
- `gunzip(bytes)`: Opens a .gz file, which holds one file.
- `deepest(css)`: How deep the braces of a style sheet are nested.
- `tameStyles(text)`: Style sheets nested thousands of blocks deep crash the tab in Chromium, even when nothing is shown. Empties such sheets.
- `parseMarkup(text, type)`: Parses markup from a file. Nothing in it runs, loads or is shown.
- `parseXml(text)`: Reads XML. Stray ampersands, the most common mistake in hand-made files, are repaired.
- `harmless(root)`: Takes out of parsed markup what could act once it stands in the page: event handlers and links.
- `kids(node, name)`: Child elements by local name, ignoring namespace prefixes.
- `kid(node, name)`: The first child element with a local name, or null.
- `attr(node, name)`: An attribute by local name, ignoring its namespace prefix, or null.
- `IMG_MIME`: File extension to picture type.
- `MIME_EXT`: Picture type to file extension.
- `sniffImage(b)`: The picture type told by the first bytes, or null.
- `imageSize(b, mime)`: Pixel size read from the file header, without decoding.
- `jpegInfo(b)`: Size, orientation and colour layout from a JPEG's header. Width and height are given as the picture is shown.
- `exifOrientation(t)`: The orientation flag that cameras store in a photo, 1 to 8.
- `svgSize(text)`: The size of an SVG drawing in pixels, from its width and height or else its viewBox.
- `makeCanvas(w, h)`: A new canvas of at least one pixel.
- `canDraw(c)`: Whether anything appears on a canvas. Safari on phones draws nothing, without a word, when a canvas is too large for it.
- `roomyCanvas(w, h)`: A canvas for a large picture. When the browser cannot draw on one of that size, it is smaller, and `full` holds the size that was asked for.
- `canvasBlob(canvas, mime, q)`: A canvas as a picture file. Fails with a clear message when the browser cannot make one that large.
- `canvasBytes(canvas, mime, q)`: The same as canvasBlob, but as bytes.
- `loadImageElement(from)`: Decodes a picture with an &lt;img&gt; element, for types that createImageBitmap does not take. Takes a blob or an address.
- `toCanvas(bytes, mime, { max, scale, background })`: Any picture the browser can show, drawn upright onto a canvas. `max` limits the longer side.
- `readable(context)`: Whether the pixels of a canvas can be read. The browser forbids it after painting something it does not trust.

## 10-model.js

**The shared models.** The three shapes that carry every conversion, and the functions that clean them up and turn one into another. [Open the file](../src/10-model.js)

- `MARKS`: The formatting a run of text can carry. Two runs look the same when all of these agree.
- `run(v, marks)`: A piece of text with its formatting.
- `marksOf(r)`: Only the formatting of a run, without its text.
- `sameMarks(a, b)`: True when two runs look the same.
- `para(c, extra)`: A paragraph from a string or from inline content.
- `head(level, c, extra)`: A heading from a string or from inline content.
- `cellOf(x, extra)`: A table cell from a string, inline content or blocks.
- `mkDoc(blocks, meta, extra)`: A new document.
- `mkBook(sheets, meta)`: A new workbook.
- `tidyInlines(list, { pre })`: Joins neighbouring runs that look the same, collapses white space and trims the ends.
- `plain(c, brk)`: Inline content as plain text. Pictures appear as their description in brackets.
- `UNSPACED`: Chinese, Japanese, Thai, Lao, Khmer and Burmese are written without spaces.
- `lineGap(a, b)`: What goes between two lines of one paragraph when they are joined: a space, or nothing in writing that has none.
- `isBlank(c)`: True when inline content shows nothing.
- `eachBlock(blocks, fn, depth)`: Visits every block, including those inside lists, quotes and table cells.
- `eachInline(doc, fn)`: Visits every inline piece of a document, footnotes included. fn(node, block).
- `docImages(doc)`: Every picture in a document.
- `blocksText(blocks, sep)`: The text of some blocks, with tabs between table cells.
- `tidyDoc(doc)`: Final clean-up every reader's document goes through.
- `tableGrid(t)`: Lays a table's cells on a full grid, so merged cells are easy to follow. slot: {cell, r, c, first}
- `tableRows(t)`: A table as rows of plain text. Cells hidden by a merge are empty.
- `headFromContent(t)`: An unmarked first row is a header when it is all short labels and there are numbers or dates beneath it.
- `docTables(doc)`: Every table in a document with the best name for it: its caption, or the heading above it.
- `spellNotes(doc)`: The blocks and footnotes of a document as they read without footnotes: each mark is written out as [1], and the notes are plain text.
- `bookFromDoc(doc, { scope })`: The tables of a document as sheets. A document without tables becomes one sheet with a row for each paragraph.
- `tableMerges(t)`: The merged areas of a table as [firstRow, firstColumn, lastRow, lastColumn].
- `sheetNamer()`: Excel's rules for sheet names: 31 characters, none of []:*?/\ and no repeats.
- `utcDate(y, m, d, h, mi, s, ms)`: A date from its parts, or null when there is no such day. Dates are wall-clock times kept in UTC.
- `hasTime(d)`: True when a date also carries a time of day.
- `isoDate(d)`: 2026-03-01, or 2026-03-01T09:30:00 when there is a time.
- `serialFromDate(d)`: A date as Excel counts it: days since the end of 1899.
- `dateFromSerial(n)`: Excel's day count as a date.
- `MONTHS`: English month names, by their first three letters.
- `classify(raw)`: What a piece of text looks like. k: empty dash bool num date dmy text
- `swapMarks(s)`: Swaps commas and points, to read 1.234,56 as 1,234.56.
- `commaDecimals(sheet)`: True when a sheet writes 1.234,56 rather than 1,234.56. Only numbers that can be read one way count.
- `typeSheet(sheet, { dates })`: Turns a sheet that came from text (CSV, a PDF table...) into typed cells. Works column by column: a column becomes numeric or a date only if its values agree.
- `showCell(sheet, r, c)`: Text a person would expect to see in a cell.
- `rawCell(v)`: Text for data files: plain numbers and ISO dates.
- `trimSheet(sheet)`: Trims empty rows and columns from the outside of a sheet.
- `guessHeader(rows)`: Is the first row a header? All text, no blanks or repeats, and something below that differs in kind.
- `headerNames(sheet, cols)`: One name for each column, unique and never empty.
- `sheetRecords(sheet, { nested, blank })`: A sheet as a list of objects, one per row, for JSON, YAML and the like.
- `setPath(o, path, v)`: Writes to a nested place given by a dotted name: "address.city" or "lines.0.price".
- `dataFromBook(book, opts)`: A workbook as JSON-like data: one list, or one list for each sheet name.
- `bookFromData(value, { split, name })`: JSON-like values to sheets. Nested objects become dotted columns; lists of objects inside rows get a sheet of their own.
- `tableFromSheet(sheet)`: A sheet as a document table, with merged cells, links and right-aligned numbers.
- `docFromBook(book, { title })`: A workbook as a document: one table for each sheet, each under its name.
- `docFromData(value, { title })`: A readable report from nested data: tables where the data is tabular, headings and key/value rows elsewhere.
- `dataFromDoc(doc)`: A plain description of a document's content, for JSON, YAML and XML.

## 15-math.js

**Formulas.** Formulas travel as TeX. Word stores them as OMML and web pages as MathML, so these functions translate between the three. [Open the file](../src/15-math.js)

- `TEX_SYMBOLS`: TeX command names and the characters they stand for.
- `SYMBOL_TEX`: The same table the other way round: character to TeX command.
- `TEX_FUNCS`: Function names that TeX sets upright.
- `TEX_ACCENTS`: Accent characters to TeX accent commands.
- `charsToTex(s)`: Characters to TeX, e.g. "α≤∞" to "\alpha \leq \infty ".
- `texGroup(s)`: Puts braces around TeX unless it is one symbol already.
- `texArg(s)`: Puts braces around TeX, always.
- `texFence(c)`: A bracket character as TeX writes it after \left or \right.
- `mathmlToTex(node)`: MathML from a web page or e-book to TeX. Uses the TeX that many pages store beside it when there is some.
- `ommlToTex(node)`: A Word formula (OMML) to TeX.
- `texToText(tex)`: A readable one-line version for formats with no formula support.
- `mathEngine()`: Loads the TeX engine only when a document really contains formulas.
- `mathmlToOmml(mathml)`: MathML (as made by the TeX engine) to Word's own formula markup, so formulas stay editable.

## 16-code.js

**Code, diagrams and call-outs.** Gives code its colours, draws Mermaid diagrams, and knows the kinds of call-outs. Markdown uses all three, and so do notebooks and web pages. [Open the file](../src/16-code.js)

- `CODE_INK`: The ink for each kind of word in code. Every colour is readable on the grey behind code.
- `INK_OF`: The same by the class names of highlight.js.
- `colourCode(doc)`: Colours the code blocks of a document whose language is known, as `parts`: pieces of the text, some with a colour.
- `codeLines(b)`: The lines of a code block, each a list of text pieces for a writer. Tabs become four spaces.
- `drawDiagrams(doc)`: Draws the Mermaid diagrams of a document. A block that was drawn gets `drawing`, a picture. One with a mistake in it stays code, and doc.undrawn says why.
- `withDrawings(doc)`: A document in which every drawn diagram is a picture instead of code.
- `CALLS`: The kinds of call-outs that GitHub knows, with their names and colours.
- `CALL_NAMES`: What other programs call the same kinds.
- `callKind(word)`: The kind of a call-out from the word a file uses, or nothing.

## 17-pictures.js

**The pictures of a document, checked once after reading.** Every writer relies on pictures that a browser can show. This is where the others are turned into such, or set aside with their names. It is also where drawings lose everything that could run. [Open the file](../src/17-pictures.js)

- `PIXEL_LIMIT`: More pixels than any browser can hold. A damaged header can claim them.
- `countShapes(root)`: How many shapes a drawing has once every &lt;use&gt; is filled in. A few lines can make a billion.
- `safeSvg(bytes)`: An SVG drawing without anything that could run or call a server once somebody opens it by itself.
- `usablePicture(bytes, mime)`: A picture that every writer can use, or null when it is damaged or of a kind that browsers cannot show.
- `checkPictures(doc)`: Looks at every picture of a document. Those that cannot be used lose their bytes, and doc.broken lists their names.

## 20-read-html.js

**Reader: web pages.** Reads HTML into a document. Markdown, e-books, mail, saved pages, notebooks and pasted text go through it too. [Open the file](../src/20-read-html.js)

- `colorHex`: Any CSS colour as #rrggbb, or null when it is absent or see-through.
- `luminance(hex)`: How bright a colour looks, from 0 (black) to 1 (white), as WCAG defines it.
- `inkColor(hex, onDark)`: A text colour worth keeping: not black, not the dark greys sites use for body text, not too pale for white paper.
- `HTML_SKIP`: Elements that hold nothing to read.
- `HTML_CHROME`: Menus, banners, share buttons and the like, left out when only the main article is wanted.
- `HTML_BLOCK`: Elements that start a new block of text.
- `cssLookup(doc)`: Collects the few CSS rules that change meaning: weight, slant, alignment, hidden parts.
- `class HtmlReader`: Walks a parsed web page and turns it into blocks. Also the last step for Markdown, EPUB, e-mail and Word's paste format, which all arrive as HTML.
  - `findNotes()`: Finds footnote markers that point at a note elsewhere on the page, so both become a real note.
  - `children(node, marks, ctx)`: Reads an element's children into blocks.
  - `marks(n, tag, css, m, cx)`: The formatting an element adds to the text inside it, from its tag and its styles.
  - `url(h)`: An address as the document should keep it: anchors within the page stay as they are, the rest is made complete.
  - `inlineOnly(node, marks, ctx)`: Headings and list labels: everything inside as one line of inline content.
  - `list(node, marks, ctx, css)`: A list element, with the lists inside its items.
  - `wordListItem(p, level, marks, ctx, out)`: Paragraphs that Word marks as list items when text is pasted from it.
  - `definitions(node, marks, ctx)`: A definition list: terms in bold, explanations indented below them.
  - `table(node, marks, ctx)`: A table element. Tables that only arrange a page become plain blocks.
  - `code(node)`: A code block with its language, if a class names it.
  - `image(n, tag, css)`: A picture element, from inside the file, from beside it, or as a link.
- `fitImage(img)`: Fills in the display size of a picture (CSS pixels) from whatever is known.
- `docFromHtml(html, env)`: Reads a web page. env: { mainOnly, base, resolve(path) } where resolve returns the bytes of a picture or style sheet that the page names, when they came along with it.

## 21-read-text.js

**Readers: Markdown, plain text and notebooks.** Reads Markdown, finds the structure of plain text, and reads Jupyter notebooks. [Open the file](../src/21-read-text.js)

- `githubSlug(s)`: The anchor name that GitHub gives a heading.
- `braces(s)`: Settings after a picture or a heading, as in `{width=50%}` or `{#name .class}`. Returns {id, width, height}.
- `applyBraces(d)`: Applies settings in braces to the pictures and headings they follow, and takes them out of the text.
- `PICTURE_NAME`: Names that can only mean a picture.
- `imageTag(src, alt, size)`: A picture as HTML. A size such as `300`, `300x200` or `50%` is optional.
- `docFromMarkdown(text, env)`: Reads Markdown: GitHub's dialect plus front matter, footnotes, formulas, ==marks==, H~2~O and x^2^, call-outs, definition lists, emoji names, [TOC], page breaks, and the picture and page links of Obsidian. Goes through HTML, so raw HTML inside it works too.
- `looksLikeMarkdown(t)`: Enough Markdown signs in a .txt file to treat it as Markdown.
- `BULLET`: Signs that start a bullet in plain text.
- `NUMBER`: Numbers and letters that start a list item in plain text.
- `docFromText(text)`: Finds the structure in plain text: underlined and capital headings, lists, wrapped paragraphs and text lined up in columns.
- `isCapsHeading(s)`: True for a short line in capitals that reads as a heading.
- `textPara(lines)`: Lines of text as one paragraph. Hard-wrapped lines are joined, others keep their breaks.
- `textList(lines)`: Lines that start with bullets or numbers as a list, nested by their indent.
- `docFromNotebook(text, env)`: Reads a Jupyter notebook: text, code and the saved results.

## 22-read-docx.js

**Reader: Word.** Reads .docx: styles, numbering, fields, notes, pictures, text boxes and tables. [Open the file](../src/22-read-docx.js)

- `SYMBOL_FONT`: Letters typed in the old Symbol font, and the real characters they show.
- `WINGDINGS`: The same for Wingdings, for the signs that people use most.
- `symbolChar(font, code)`: The real character behind a letter set in a symbol font.
- `MONO_FONT`: Typeface names that mean code.
- `SERIF_FONT`: Typeface names with serifs, so that the result can use a similar face.
- `WORD_HIGHLIGHT`: Word's named highlight colours.
- `toRoman(n)`: 12 becomes xii. Numbers that Roman numerals cannot show stay as they are.
- `toLetters(n)`: 27 becomes aa, as in Word's lists.
- `listNumber(n, style)`: The label of a list item in a given style.
- `WORD_NUMFMT`: Word's numbering styles by the names this program uses.
- `joinPath(base, target)`: Resolves a relative path inside a package, such as ../media/image1.png.
- `class OfficePackage`: Shared by .docx and .pptx: parts, relationships and media of an Office package.
  - `file(path)`: The bytes of one part, whichever way its name is written.
  - `part(path)`: One part as XML, or null.
  - `rels(path)`: The relationships of a part: id to {target, type, external}.
  - `byType(path, type)`: The part that a relationship type leads to.
  - `props()`: Title, author and the other details of the file.
  - `picture(rel, w, h, alt)`: The picture that a relationship leads to, as an inline piece.
  - `smartArt(path)`: The texts of a SmartArt drawing, as a list, or null.
  - `chart(path)`: The numbers behind a chart, as a table: charts themselves are drawn by Office, not stored as pictures.
- `class DocxReader`: Reads a Word document. Works out styles, numbering and fields, then turns paragraphs and tables into blocks.
  - `val(n, name)`: The value of a setting such as &lt;w:b w:val="0"/&gt;.
  - `readStyles()`: Reads the style sheet.
  - `style(id)`: A style by its id, with everything it inherits.
  - `rpr(n)`: The formatting that run properties ask for.
  - `ppr(n)`: What paragraph properties say: style, level, list, alignment, indents.
  - `readNumbering()`: Reads how each list counts and which bullet it uses.
  - `number(id, lvl)`: Advances a numbered paragraph's counter and returns its label.
  - `read()`: The whole file as a document.
  - `blocks(node)`: Reads everything block-level inside a node, then nests list paragraphs.
  - `nest(flat)`: Turns paragraphs with list levels into nested lists, and neighbouring lines of code into one block.
  - `paragraph(p)`: One paragraph as blocks: usually one, more when it holds text boxes or page breaks.
  - `marks(r, cx)`: The formatting of one run, with its styles taken into account.
  - `scanFields(p)`: Follows the fields in a paragraph that is itself skipped, so that one which began there also ends.
  - `fieldChar(n)`: Moves through the parts of a field: its code, then its result.
  - `inlines(node, rpr, cx, emit)`: The inline content of a paragraph.
  - `run(r, base, cx, emit)`: One run: text, breaks, notes, pictures, symbols.
  - `note(kind, id)`: Reads a footnote or endnote by its id. Returns false when there is none.
  - `drawing(n, cx, emit)`: A picture, text box, chart or shape.
  - `table(tbl)`: A table, with merged cells.
- `promoteHeadings(blocks, body)`: For documents that fake their headings with big or bold text. Mutates the list.

## 23-read-office.js

**Readers: OpenDocument, PowerPoint and EPUB.** Reads .odt, .odp, .pptx and .epub. [Open the file](../src/23-read-office.js)

- `class OdfReader`: Reads OpenDocument text (.odt) and slides (.odp).
  - `addStyle(s)`: Remembers what a style asks for.
  - `style(name)`: A style with everything it inherits.
  - `marks(st, cx)`: The formatting of a stretch of text, from its style.
  - `inlines(node, st, cx, emit)`: The inline content of a paragraph.
  - `frame(n, cx, emit)`: A frame: a picture, a text box or an embedded formula.
  - `para(n, extra)`: One paragraph or heading.
  - `blocks(node)`: The blocks inside an element.
  - `list(n, depth, inherited)`: A list, with the lists inside its items.
  - `table(n)`: A table, with merged and repeated cells.
  - `read()`: The whole file as a document.
- `class PptxReader`: Reads PowerPoint slides: titles, text in reading order, tables, pictures, chart numbers and speaker notes.
  - `read()`: The whole file as a document, one heading for each slide.
  - `slide(root, path, n)`: One slide as blocks, in reading order.
  - `box(s, ph)`: Where a shape sits, from itself, its layout or its master.
  - `group(s)`: Shapes in a group are placed in the group's own coordinates. Returns a function that moves a box to the slide's.
  - `match(root, ph)`: The placeholder of a layout or master that belongs to one on a slide.
  - `bullet(pPr, lvl, type, ph, shape)`: Whether a paragraph shows a bullet: its own setting, then the shape, layout and master.
  - `text(tb, type, ph, shape)`: The paragraphs of a shape, with nested lists.
  - `table(tbl)`: A table on a slide.
- `nestLevels(flat)`: Turns a flat run of levelled items into nested lists.
- `docFromEpub(files, env)`: Reads an e-book: its chapters in order, each through the HTML reader.

## 24-read-legacy.js

**Readers: Rich Text, old Office files and mail.** Reads .rtf, the binary .doc and .ppt files from before 2007, and messages: .eml, .msg and .mht. [Open the file](../src/24-read-legacy.js)

- `RTF_CHARSET`: RTF's character set numbers by the browser's names for them.
- `CODEPAGE(cp)`: A Windows code page number by the browser's name for it.
- `decoder`: Text decoders, made once for each character set.
- `gatherCode(blocks)`: Consecutive paragraphs set entirely in a typewriter font become one code block.
- `docFromRtf(bytes)`: Reads Rich Text. Follows the control words one by one, with a state for each open group.
- `class OleFile`: The container behind Office files from before 2007 and behind .msg: a small file system inside one file.
  - `open(b)`: Reads the tables that say where everything is.
  - `off(s)`: Where a sector starts in the file.
  - `chain(s)`: The bytes of a chain of sectors.
  - `data(e)`: The contents of one stream.
  - `children(e)`: What a folder inside the container holds. Without an argument: the top level.
  - `stream(name, dir)`: A stream by its name, or null.
  - `has(name)`: Whether the top level holds something of this name.
- `docRow(def)`: Where the cells of one row of an old Word table begin and end, and which of them are merged.
- `gridFromEdges(rows)`: Word stores where each cell of a row begins and ends, not which column it is in. Turns those positions, which stand in `edges` beside each row, into columns and spans that the whole table shares. Works for .doc and for Rich Text.
- `docFromDoc(bytes)`: Word 97-2003: text, headings, bold and italic, lists, links and tables. Pictures are not read.
- `docFromPpt(bytes)`: PowerPoint 97-2003: the text of each slide, in order.
- `parseMime(bytes)`: Splits an e-mail or a saved web page into its headers, HTML, plain text and attached parts.
- `mailDoc({ subject, rows, html, text, parts, web })`: Lays out a message: subject, a table of people and dates, the body, and a list of attachments. For a saved web page, `web` is its address, and only the body is kept.
- `docFromEml(bytes, { web })`: Reads an .eml message, or with web: true a saved web page (.mht).
- `docFromMsg(bytes)`: Reads an Outlook .msg message. Every property is a stream named after its number and its type.
- `lzfu(b)`: Outlook's compressed RTF.

## 30-read-data.js

**Readers: spreadsheets, data and special pictures.** Reads workbooks, CSV, JSON, YAML, TOML, XML, contacts, calendars, subtitles, SQLite, Parquet, HEIC and TIFF. [Open the file](../src/30-read-data.js)

- `sheetWorker`: Runs SheetJS off the page, so that a large workbook does not freeze it.
- `bookFromSpreadsheet(bytes, { hidden, password, signal, fmt })`: Reads .xlsx, .xls, .xlsb, .numbers, .dbf and .ods. Hidden sheets are left out unless asked for.
- `NEWER_FN`: Functions that came after Excel 2007. Excel files store them with a prefix, _xlfn.
- `excelFormula(f)`: OpenFormula to Excel: of:=SUM([.A1:.B2];1) becomes SUM(A1:B2,1).
- `excelFormat(style, all, depth)`: An OpenDocument number, date or currency style as an Excel format code.
- `readOds(bytes)`: Reads .ods and .fods directly from their XML.
- `cropSheet(s)`: Drops blank rows above and blank columns left of the data, and remembers how many there were.
- `sniffDelimiter(text)`: Works out which character separates the values, and whether the text looks like a table at all.
- `parseCsv(text, delim)`: CSV to rows. Handles quotes, doubled quotes and line breaks inside quotes.
- `bookFromCsv(text, { delim, name })`: A CSV or TSV file as a workbook of one sheet.
- `exactNumbers(text)`: For JSON.parse: whole numbers too long for JavaScript to hold exactly, such as some IDs, stay as text instead of being rounded.
- `parseJson(text)`: Reads JSON, and also JSON with comments and trailing commas. A mistake is reported with its line.
- `parseJsonLines(text)`: Reads one JSON value per line.
- `plainDates(v)`: Turns the date and big-number objects that YAML and TOML give into plain text and numbers.
- `parseYaml(text)`: Reads YAML. Several documents in one file become a list.
- `countValues(value, sizes)`: In YAML one value can stand in many places. Twelve lines can so become a billion values, and a value can even contain itself. Counts what would come out, without building it, and refuses too much.
- `parseToml(text)`: Reads TOML.
- `xmlToData(text)`: &lt;a x="1"&gt;&lt;b&gt;2&lt;/b&gt;&lt;/a&gt; becomes {a: {"@x": 1, b: 2}}; repeated tags become lists.
- `unfold(t)`: Joins the lines that contact and calendar files split.
- `vLine(l)`: One line of a contact or calendar file as {name, parameters, value}.
- `vText(s)`: Undoes the escaping inside contact and calendar values.
- `bookFromVcf(text)`: Contacts as one row for each person.
- `bookFromIcs(text)`: Calendar events and tasks as rows, sorted by start.
- `cueTime(s)`: A subtitle time stamp such as 00:01:02,500 in milliseconds, or NaN.
- `cueStamp(ms, sep)`: Milliseconds as a subtitle time stamp.
- `bookFromSubtitles(text)`: SRT or WebVTT as rows. The original cues are kept too, for writing subtitles again.
- `sqlWorker`: Runs SQLite, compiled to WebAssembly, off the page.
- `parquetWorker`: Reads and writes Parquet off the page.
- `bookFromSqlite(bytes, { signal })`: Every table and view of a database as a sheet.
- `bookFromParquet(bytes, { name, signal })`: A Parquet file as one sheet.
- `pictureWorker`: Decodes HEIC and TIFF, which most browsers cannot show by themselves.
- `openPicture(bytes, mime, { signal })`: A picture file as one or more frames. Frames the browser can decode itself keep their original bytes.

## 33-read-pdf.js

**Reader: PDF.** A PDF stores positioned pieces of text, not paragraphs. Reading one means working back from the positions to lines, columns, tables, lists and headings. [Open the file](../src/33-read-pdf.js)

- `pdfLib()`: Loads PDF.js.
- `pdfWorker(lib)`: The engine's worker as a plain script: opened from disk, browsers refuse module workers or run them on the page itself.
- `class PackedPdfData`: Hands PDF.js its character maps, fonts and decoders from the page itself, where it would normally download them.
  - `fetch({ filename })`: PDF.js asks for a character map, a font or a decoder by its name.
- `openPdf(bytes, { password, signal })`: Opens a PDF. Returns {pdf, pages, meta, stop, answers}. Call stop() when it is no longer needed, or abort the signal, which also works while the PDF is being opened. answers() tells whether the engine still reacts: a damaged page can keep it busy without end.
- `renderPdfPage(src, n, scale, { background, max })`: Draws one page onto a canvas. `max` limits the longer side in pixels.
- `LOOSE`: Accents set as separate characters, and the combining marks they stand for.
- `joinAccents(s)`: TeX sets accents as separate marks: "na¨ıve" is really "naïve".
- `mendAccents(c)`: Applies joinAccents to a line, also where the accent and its letter are in different runs.
- `PUA`: Private characters that symbol fonts use for bullets and signs, and what they show.
- `fixGlyphs(s)`: Replaces private characters and drops control characters and soft hyphens.
- `readPdfPage(src, n, { pictures })`: One page's raw material: text pieces, drawn lines, pictures and links, in top-down page coordinates.
- `wholeBoxes(fills)`: Shading behind text is often drawn line by line. Strips of one colour and width that touch each other count as one box.
- `findDrawings(pg, taken)`: Groups drawn shapes into charts and diagrams, leaving out table lines, underlines and shaded text boxes.
- `pdfImageCanvas(o, lib)`: A decoded PDF picture as a canvas.
- `encodePicture(c, max)`: Photographs become JPEG; drawings, screenshots and anything see-through become PNG.
- `CLOSED`: Ordinary words that happen to be made of two others, so a line-end hyphen inside them is never real.
- `MARKER`: A bullet, number or letter at the start of a line.
- `ENDS`: The end of a sentence, in Western and East Asian writing.
- `CAPTION`: The first words of a caption: "Figure 3", "Table 1", "Abb. 2".
- `fragsText(list)`: Pieces of one line as text, with spaces where there are gaps.
- `gapSpace(p, f)`: True when the gap between two pieces is wide enough to be a space.
- `mainType(frags)`: The size and baseline most of a line's characters are set in.
- `class PageLayout`: Turns one page of positioned text into blocks. build() is the way in; docs/architecture.md describes the steps.
  - `untangle(frags)`: When text switches font for a word or two, a piece can span a gap that other pieces fill: split it there.
  - `chunks(frags)`: Joins neighbouring pieces on one baseline into runs of text.
  - `rows(chunks)`: Runs of text on the same baseline, from top to bottom. Bullets and dotted lines are joined with their text.
  - `join(cells)`: Several runs of one row as one.
  - `columns(objs, depth)`: Splits text set in columns into regions, in reading order.
  - `between(l, r)`: A page number or another small thing standing in the gap between two columns would hide the gap, so it is set aside.
  - `tail(side, other)`: Text that runs around a picture can end in a short line below it, which seems to belong to the caption's column.
  - `learnColumns()`: Remembers where this page has its columns, for pages where the text alone would not show them.
  - `isSameColumn(objs, edge)`: Whether these few lines sit where a column of the document sits.
  - `isColumns(l, r)`: Whether the text on both sides of a gap is columns of running text, and not two columns of a table.
  - `markRules(frags)`: Lines under words are underlines, and lines through words strike them out; neither is a table border.
  - `ruled(frags)`: Tables drawn with lines. Returns the tables and marks the text they use.
  - `cut(f, xs)`: Splits a piece of text where a table line runs through it.
  - `cellAlign(frags, area)`: Whether the text of a cell is centred or on the right.
  - `finish(t)`: Finds the heading rows of a table, by weight or colour, and takes the bold out of them.
  - `aligned(rows)`: Tables with no lines: rows whose text sits in the same columns.
  - `gridFrom(list, cols)`: Builds a table from rows and the columns their text lines up in.
  - `inline(frags)`: The pieces of one line as inline content, with raised and lowered characters.
  - `captions(rows)`: Takes the captions out of rows where running text goes on beside them. They come back as {y, frags}.
  - `flow(frags, area, objs)`: Text in one column to blocks: paragraphs, list items, tables, pictures.
  - `block(b, L, R)`: A group of lines as a paragraph, list item or code block.
  - `seam(content, next)`: Prepares inline content for the line that follows it: drops the hyphen of a divided word, or adds the space between two words.
  - `softHyphen(a, b)`: Whether a hyphen at a line end was only added by typesetting. The rest of the document is the dictionary.
  - `lists(blocks)`: Nests list items by how far their markers are indented.
  - `decorate(frags)`: Attaches links and underlines to the text they cover.
  - `build()`: The whole page: lined tables first, then columns, then text inside each column.
- `marginNumbers(rows)`: Manuscripts and court papers number every line, or every fifth, in the margin. Returns the pieces of text that hold those numbers.
- `dropRunningText(pages)`: Repeated page headers, footers, page numbers and line numbers are marked so that they drop out of the text.
- `docFromPdf(src, { pages, headers, pictures, ocr, progress, signal, breaks })`: Every page to one document.
- `outlineTitles(src)`: The PDF's own bookmarks: title to level.
- `pdfNotes(blocks, notes)`: Small print at the foot of a page that starts with a raised number becomes a real footnote, if the number is used above.
- `joinAcross(blocks, D)`: Paragraphs, lists and tables that run over a column or page edge become whole again.
- `setHeadings(blocks, body, marks)`: Decides which paragraphs are headings from their size, weight and the document's own bookmarks.
- `taggedBlocks(pg, D)`: Many PDFs carry a hidden outline of their structure ("tags"). When it is complete and sensible it beats guessing from positions, so it is used first. Returns null when the tags are missing or not to be trusted.

## 34-ocr.js

**Reading text in pictures.** Tesseract, compiled to WebAssembly, runs in background workers. English is built in, and a dropped .traineddata file adds a language. [Open the file](../src/34-ocr.js)

- `Ocr`: Tesseract, compiled to WebAssembly, in up to three background workers. English is built in; dropping a .traineddata file on the page adds another language.
  - `langs`: The languages at hand, by their code: a name, and a function that gives the data.
  - `pool`: The workers, as a promise for a list of {w, up, busy}.
  - `loaded`: The language they were started for.
  - `timer`: Ends idle workers after a while.
  - `size`: How many pages are read at once. One processor core is left for the page itself, and phones have less memory to spare.
  - `make()`: One worker with its own copy of Tesseract.
  - `ready(lang)`: The workers for a language. Each starts when it gets its first page.
  - `stop()`: Ends all workers and frees their memory.
  - `read(canvas, { lang, unit, progress, signal })`: Reads one picture. Returns text pieces in `unit`-scaled coordinates, ready for the page layout step.
  - `lines(slot, canvas, progress, signal)`: Lets one worker read a picture. When that fails, or is stopped, the worker is started afresh the next time.
  - `pieces(lines, canvas, unit)`: The words that Tesseract found as pieces of text with a size, a weight and a baseline, in `unit`-scaled coordinates.
- `inkReader(canvas)`: Looks at the pixels behind the words: how thick the strokes are, and small marks before a line that the reader skipped.
- `steadySizes(frags)`: Type sizes measured from pixels wobble, so they snap to steps of 16%: headings of one kind get one size.
- `ocrCanvas(src, target)`: Prepares a picture for reading: enlarges small ones, limits huge ones, turns light-on-dark into dark-on-light.
- `pageProgress(tell, label, total)`: Adds up how far pages are that are read side by side. Pages in between that needed no reading count as done.
- `pdfOcr(src, { lang, progress, signal })`: OCR for the pages of a scanned PDF. Returns a function that reads one page and gives it the shape of an ordinary one.
- `docFromPictures(frames, { lang, progress, signal })`: A picture of text to a document, using the same layout step as PDF pages.

## 40-write-text.js

**Writers: HTML, Markdown and plain text.** Also numbers footnotes and headings for all the other writers. [Open the file](../src/40-write-text.js)

- `anchorsOf(doc)`: Gives every heading a stable id and maps the document's own anchors onto those ids.
- `fillContents(doc)`: Puts a list of links to the headings where a document asks for a table of contents. The title above it and small headings stay out.
- `noteOrder(doc)`: Footnotes in the order they are first mentioned.
- `nestMarks(runs, order, leaf, wrap)`: Turns flat runs into nested formatting, always putting the longest-lasting mark on the outside.
- `PAGE_CSS`: The style sheet of a finished web page made by writeHtml.
- `htmlBody(doc, ctx)`: Document to HTML. images: 'embed' | 'files' | 'none'; with 'files', pictures are collected into ctx.files.
- `hasMath(doc)`: True when a document contains a formula.
- `imageBin(dir)`: Collects pictures as files with short, unique names.
- `writeHtml(doc, { style, images, title })`: A document as a web page (style: 'page') or as bare markup (style: 'bare'). Returns {text, files}, where files holds pictures kept beside it.
- `writeMarkdown(doc, { images, front })`: A document as Markdown in GitHub's dialect. Characters that Markdown would read as formatting are escaped. Returns {text, files}.
- `wide(s)`: How many columns a text takes in a fixed-width font. Chinese, Japanese and Korean characters and emoji take two.
- `writeText(doc, { links })`: A document as plain text, with tables lined up in columns.

## 41-write-docx.js

**Writer: Word.** Writes .docx with real styles, lists, footnotes and formulas. Also prepares pictures, column widths and page sizes for the other writers. [Open the file](../src/41-write-docx.js)

- `preparePictures(doc, { allow, max, jpegOnly, links, diagrams })`: Makes sure each picture is in a format the target can hold, cropped as the source showed it, and no larger than needed. Works on a copy of the nodes.
- `isRtl(s)`: True when a text runs from right to left, judged by its first letter.
- `columnWeights(t, cols, grid)`: Relative column widths from what the cells hold: long text gets more room, numbers just enough.
- `splitWideTables(doc, max, app, note)`: Cuts tables with more than `max` columns into several, each starting with the first column again. Word cannot even open a file with a table of more than 63 columns.
- `pageSizes`: Paper sizes in points.
- `XML`: The first line of every XML part.
- `nowIso()`: The current time, as Office files store it.
- `coreProps(meta)`: Title, author and dates, as every Office file stores them.
- `writeDocx(doc, { page, orientation, font, numbers })`: A document as Word: real styles, numbering, tables, footnotes, links and editable formulas.
- `localPage()`: Letter in the countries that use it, A4 everywhere else.

## 42-write-xlsx.js

**Writers: Excel and OpenDocument sheets.** Writes .xlsx and .ods, and hands .xls to SheetJS. [Open the file](../src/42-write-xlsx.js)

- `colName(c)`: A column number as letters: 0 is A, 27 is AB.
- `restoreOffset(s)`: Puts a sheet's cells back where they were in the original workbook, so formulas still point at the right ones.
- `spreadsheetSheets(book, { types })`: Sheets ready for a spreadsheet file: typed cells, legal names, sensible column widths.
- `cutLongCells(book, note)`: A cell of an Excel file holds 32,767 characters. Longer texts are cut there, and the person is told.
- `withinLimits(sheets, max)`: Excel and LibreOffice stop at 1,048,576 rows, so a longer sheet continues on the next one, with its header repeated.
- `excelDay(d)`: A date as Excel counts it, or null when Excel cannot show it: its calendar starts in 1900, with a 29 February that never was.
- `writeXlsx(book, { types, style })`: A workbook as .xlsx. Written here and not by SheetJS, whose free version cannot style cells or freeze the header row.
- `writeOtherSheet(book, type, { types })`: The other two workbook formats: .ods, written below, and the old .xls, written by SheetJS.
- `odsFormula(f)`: An Excel formula as OpenFormula: =SUM(A1:B2, 'My sheet'!C3) becomes of:=SUM([.A1:.B2];[$'My sheet'.C3]).
- `odsFormat(code, name)`: An Excel number format as OpenDocument styles. Returns {xml, kind} where kind is number, percentage, date or time.
- `writeOds(book, { types })`: A workbook as .ods, with formulas, formats, merged cells, links and hidden sheets.

## 43-write-pptx.js

**Writer: PowerPoint.** Cuts a document into slides and writes them as .pptx. [Open the file](../src/43-write-pptx.js)

- `planSlides(doc, W, H)`: Cuts a document into slides: a new one at each main heading, more when the text would not fit.
- `writePptx(doc, { shape })`: A document as PowerPoint slides, built on real layouts and placeholders so that the design can be changed in PowerPoint.

## 44-write-more.js

**Writers: OpenDocument, EPUB, Rich Text and LaTeX.** Writes .odt, .epub, .rtf and .tex. [Open the file](../src/44-write-more.js)

- `writeOdt(doc, { page, font })`: A document as OpenDocument text.
- `writeEpub(doc)`: A document as an e-book (EPUB 3), with a chapter for each main heading and a table of contents.
- `writeRtf(doc, { page, font })`: A document as Rich Text.
- `writeLatex(doc)`: A document as LaTeX source that compiles as it is. Returns {text, files}.

## 45-write-pdf.js

**Writer: PDF.** Sets type itself: embedded fonts with only the letters used, real text, links, bookmarks, repeated table headings, and tags for screen readers. Scripts that the built-in fonts lack are drawn with the fonts of the device and stay searchable. [Open the file](../src/45-write-pdf.js)

- `class TrueType`: Reads one of the built-in fonts, measures text with it, and cuts it down to the letters used.
  - `readCmap()`: Reads which character is which glyph.
  - `readKern()`: Reads how much closer together, or further apart, pairs of glyphs stand.
  - `adv(g)`: How wide a glyph is, in the font's own units.
  - `has(cp)`: Whether the font has this character.
  - `shape(text)`: Glyphs with kerning, in thousandths of the type size.
  - `width(text, size)`: How wide a text is at a type size, with its kerning.
  - `glyph(g)`: The outline of a glyph as stored in the font.
  - `subset(keep)`: A font file holding only the glyphs in use; numbering stays the same.
- `class PdfFile`: The file format itself: numbered objects, packed into compressed object streams.
  - `ref()`: Reserves a number for an object that is written later.
  - `set(id, body, stream)`: Writes the object with this number.
  - `add(body, stream)`: Adds an object and returns its number.
  - `flate(dict, bytes)`: A compressed stream with its dictionary.
  - `finish(root, info)`: Adds the cross-reference table and returns the file.
- `ghostFont(P, F, chars)`: A font with no visible letters, for the searchable text behind pictures of words.
- `hex16()`: Sixteen random bytes as hexadecimal, for file identifiers.
- `pdfStr(s)`: Text as a PDF string.
- `num(n)`: A number the way PDF writes it: short, with no exponent.
- `rgb(hex)`: A #rrggbb colour as PDF operands.
- `SANS_STACK`: Device fonts for scripts that the built-in sans-serif lacks.
- `SERIF_STACK`: The same for the serif face.
- `CJK`: Characters that may break a line on either side: Chinese, Japanese and Korean.
- `NO_START`: Characters that must not begin a line.
- `NO_END`: Characters that must not end a line.
- `NO_SPACES`: Scripts written without spaces, where the browser finds the word breaks.
- `class PdfWriter`: Lays out a document on pages: line breaking, tables that continue with their header repeated, lists, notes, and the tags that screen readers follow.
  - `el(type, parent, extra)`: Opens an element in the tag tree, which screen readers use.
  - `faceName(r)`: The built-in font for a run: sans, serif or mono, with its weight and slant.
  - `sysFont(r, px)`: The device's own font, for text that the built-in fonts cannot show.
  - `sysWidth(text, r, size)`: How wide a text is in the device's own font.
  - `segments(text, r, size, sys)`: Splits text by which font can draw it.
  - `lines(c, width, st)`: Breaks inline content into lines no wider than `width`.
  - `imageBox(n, maxW, maxH)`: The size of a picture on the page, made smaller when it does not fit.
  - `lineFrag(l, width, st, el)`: One laid-out line as something the page builder can place.
  - `text(c, width, st, el)`: Breaks inline content into lines, each ready to be placed.
  - `gap(h)`: Empty space between two blocks.
  - `shift(list, dx, decor)`: Moves pieces to the right, and can draw something beside each, such as the bar of a quotation.
  - `style(k)`: The basic type size and line spacing, larger or smaller by a factor.
  - `blocks(list, width, el, cx)`: Turns blocks into pieces that can be placed one below the other.
  - `table(t, width, el, cx)`: Sets a table, over several pages if needed, with its heading rows repeated.
  - `newPage()`: Starts a page.
  - `flow(list)`: Places the pieces on pages, and decides where each page ends.
  - `finish(meta, { numbers })`: Writes page numbers, links, bookmarks and tags, and returns the file.
  - `addImage(n)`: Stores a picture once and returns its name. Runs before any page is drawn.
  - `maskImage(m)`: One colour seen through a mask: how formulas are stored.
  - `canvasImage(c)`: Stores a canvas as a picture in the file.
  - `ghostCode(ch)`: A code for one character of the unseen text layer; characters beyond 16 bits get a spare code of their own.
  - `sysImage(text, r, size, color)`: Text in a script the built-in fonts lack, drawn with the device's fonts.
- `visualOrder(s)`: Right-to-left text is stored the way it appears, which is what PDF readers expect when copying.
- `toUnicode(pairs)`: The table that lets PDF readers turn glyphs back into text, for search and copying.
- `class PdfPage`: The drawing commands of one page.
  - `mark(el, fn)`: Runs `fn` as tagged content belonging to a structure element.
  - `rect(x, y, w, h, color)`: Fills a rectangle, as decoration that screen readers skip.
  - `text(items, by, st, rtl)`: Draws the pieces of one line.
  - `picture(n, x, y, w, h)`: Places a picture.
  - `link(x, y, w, h, url, el)`: Makes an area a link.
  - `box(x, y, s, on, el)`: Draws a tick box, ticked or empty.
- `mathElement(mathml)`: MathML as an element that can stand in the page without risk: nothing in it runs or leads anywhere, whatever the formula was.
- `formulaPictures(doc, progress)`: Draws formulas with the browser's own maths layout and keeps them as sharp, compact masks.
- `writePdf(doc, { page, orientation, font, size, margins, numbers }, progress)`: A document as PDF (version 1.7, tagged). `progress` is told how far it is.

## 46-write-data.js

**Writers: data and tables.** Writes CSV, JSON, YAML, XML, TOML, SQL, SQLite, Parquet, contacts and subtitles. [Open the file](../src/46-write-data.js)

- `FORMULA`: Text that Excel takes for a formula when it opens a CSV file. Numbers and phone numbers such as -5 and +49 30 1234 are not meant.
- `writeCsv(sheet, { delim, values, bom, header, harmless })`: A sheet as CSV or TSV. values: 'clean' gives plain numbers and ISO dates, 'shown' gives what the sheet shows. Returns {text, bom}.
- `jsonText(value, { indent })`: Any value as JSON, indented as asked.
- `jsonLines(list)`: One JSON value per line.
- `yamlText(value)`: Any value as YAML.
- `tomlText(value)`: Any value as TOML, which has no empty values. Returns {text, dropped}, where dropped counts the ones left out.
- `xmlText(value, { root, item })`: The reverse of xmlToData. "@name" becomes an attribute, "#text" the text, and lists repeat their tag.
- `cleanColumn(s)`: A column name that every database accepts: "Unit price" becomes unit_price.
- `typedColumns(sheet, { tidy })`: Column names, one type per column, and values that fit the type.
- `writeSql(book, { dialect, tidy })`: A workbook as CREATE TABLE and INSERT statements for one of four databases.
- `writeSqlite(book, { tidy })`: A workbook as an SQLite database, with one table for each sheet.
- `writeParquet(sheet, { tidy })`: A sheet as Parquet.
- `cellTime(sheet, r, c)`: A cell as a subtitle time in milliseconds, or NaN. It can hold a time stamp, a number of seconds, or a time the way spreadsheets keep it.
- `cueColumns(sheet)`: Which columns of a sheet hold subtitles: {from, to, text}, or null. Names such as From and To can mean anything, so most of the first cells must hold times too.
- `writeSubtitles(book, kind)`: Subtitles as SRT or WebVTT, from the original ones or from a table with the columns Start, End and Text.
- `transcript(book)`: What is said in subtitles, as paragraphs. A pause of 2.5 seconds starts a new one.
- `CONTACT`: Column names that are recognised as parts of a contact.
- `contactColumns(sheet)`: Which columns of a sheet hold contact details, or null when it does not look like an address book.
- `writeVcf(book)`: A sheet of people as contacts (vCard 3.0).

## 47-write-image.js

**Writers: pictures.** Writes JPG, PNG, WebP, BMP, TIFF and icons, and pictures as PDF. [Open the file](../src/47-write-image.js)

- `resized(c, max)`: A canvas no larger than `max` on its longer side, scaled in halves so that thin lines survive.
- `onPaper(c, colour)`: A canvas on a solid background, for formats that cannot be see-through.
- `encodeImage(canvas, kind, { quality, max })`: One canvas to the bytes of a picture file.
- `bmpBytes(c)`: A canvas as BMP, 24 bits per pixel.
- `icoBytes(c)`: A canvas as an icon with every usual size up to 256 pixels.
- `tiffBytes(list, dpi)`: Any number of pictures in one .tiff, losslessly packed. They can come one by one, so that only one has to be in memory.
- `picturesToPdf(pages, { page, margin, title })`: Pictures as PDF pages, one each. With `words`, the text found by OCR goes behind the picture, so the page can be searched and copied from.

## 60-formats.js

**Formats and conversions.** What can be opened, what can be saved, the route between, the settings, the guidance, and the functions for scripts. [Open the file](../src/60-formats.js)

- `LINES`: The five groups of formats, drawn as the five lines of the map.
- `FORMATS`: Every format by its id. This table feeds the map, the format list, the file picker and the detection by file name.
- `EXT_FORMAT`: File extension to format id.
- `KIND`: How each format is read: as a document, a workbook, data or a PDF. Formats that are not listed are pictures.
- `kindOf(fmt)`: The kind of a format id.
- `ACCEPT`: The file types offered in the file picker.
- `detectFormat(b, name)`: Works out what a file really is from its contents; the name only breaks ties.
- `looksLikeLines(t)`: True when a text starts with one JSON object per line.
- `sourceSeq`: The number given to the last opened file.
- `pathKey(path)`: A path in a form that can be compared: / between folders, no drive letter, no difference between capitals or between ways to write é.
- `fileName(path)`: The last part of a path.
- `namesPictures(fmt)`: Formats whose text can name pictures beside it.
- `class Beside`: Files that came along with a text. Finds the one that the text means, even when folders, capitals or separators differ.
  - `find(from, ref)`: The bytes of the file that the text at `from` calls `ref`, or null.
- `class Source`: One chosen file. Parsing happens on first use and is remembered per set of reading options.
  - `patience`: How long the first look at a PDF may take, in seconds. More than a thousand real ones took two at most.
  - `once(key, make)`: Does something once and remembers the result. When it is under way for another conversion, this one waits for it too. If that one is stopped, the work begins again for this one.
  - `text`: The file as text, in the encoding that was found or chosen.
  - `resolve(ref)`: The bytes of a picture or style sheet that the text of this file names, or null.
  - `mentions(name)`: Whether the text of this file names a file, whatever folder it gives.
  - `inspectPdf()`: Looks at the first pages of a PDF: is there text, or is it a scan?
  - `inspect(cx)`: A quick look, so the page can describe the file and suggest what to do.
  - `look(cx)`: The work of inspect().
  - `pdf()`: The PDF, opened.
  - `picture()`: The picture, decoded: one frame, or several for TIFF.
  - `doc(o, cx)`: The file as a document.
  - `readDoc(o, env)`: Reads the document out of a file, whatever its format.
  - `book(o, cx)`: The file as a workbook. Documents give their tables.
  - `data(o, cx)`: The file as data.
  - `canvases(o, cx)`: Pages or pictures as canvases, one at a time to keep memory low.
  - `close()`: Forgets everything read so far and frees the memory of open PDFs. The source can still be used: it then reads the file again.
  - `recover()`: After a stop: closes a PDF whose engine is stuck, so that the next conversion opens it anew.
- `words1(s)`: A file name as words: "annual_report" becomes "annual report".
- `parsePages(text, total)`: "1-3, 7" to [1,2,3,7]; empty means every page.
- `pageDefault()`: The paper size used when the source has none of its own.
- `OPTIONS`: Every setting a person can change. Settings with on: 'source' change how a file is read and belong to that file; the others are remembered as preferences. docs/formats.md lists them.
- `MIME`: The media type of each result.
- `pictureDoc(src)`: Pictures placed in a document, for when the picture itself is wanted.
- `sourceDoc(src, o, cx)`: The document behind any source. For a picture, option `how` decides between its text, the picture itself, or both.
- `sourceOrPicture(src, o, cx)`: For formats that can hold a picture: when there is nothing to read in it, the picture itself goes in.
- `checkLength(doc, rowsEach, noun)`: Refuses tables so long that nobody could use their pages or slides. The largest would also take all of the browser's memory.
- `withTitle(doc, src)`: Gives a document without a title the name of its file.
- `textDoc(src, r, ext)`: A text result together with the pictures saved beside it.
- `perSheet(src, o, cx, ext, make)`: One file for each sheet, for formats that hold a single table.
- `csvFiles(src, o, cx, ext, options)`: One CSV or TSV file per sheet, with a warning when a spreadsheet would run some of its texts as formulas.
- `tellSmaller({ full, width, height }, o, cx)`: Says so when a picture had to be made smaller, because it is more than this browser can draw.
- `pageFiles(src, o, cx, kind)`: One picture for each page or frame.
- `DOC_OPTS`: Settings shared by the word-processor formats.
- `IMG_OPTS`: Settings shared by the picture formats.
- `TARGETS`: Every format that can be saved: its settings, and run(source, options, context), which returns the files made.
- `pageAsText(pg)`: A page of a PDF as text on a grid, keeping its columns where they were.
- `ROUTES`: The targets that suit each kind of source, best first.
- `FIRST`: A better order for particular formats. The first four are shown as "Best for this file".
- `SAME_OK`: Formats that are worth saving again in the same format, because the settings change something.
- `targetsFor(src)`: Everything this file can become: {best, all}.
- `optionsFor(src, target)`: The options worth showing for one source and target.
- `optionDefault(id, src, target)`: The starting value of a setting for one source and target.
- `settle(src, target, chosen)`: Fills in defaults and maps option names to what the readers and writers expect.
- `showsPictures(target)`: Whether the pictures of a document are part of what this format shows.
- `missingParts(src, target)`: What could not be read from a file, in sentences, so that nothing is left out silently.
- `describeFiles(files, target)`: Adds the media type and the size to the files that a conversion made.
- `convert(src, target, chosen, { progress, signal })`: Runs one conversion. Returns the files made, plus notes worth telling the person.
- `guidance(src, target)`: What a conversion keeps and leaves out, and one tip: {kept, lost, tip}. Shown before the person relies on the result.
- `renumberNotes(doc, tag)`: Gives every footnote of a document a number of its own, so that documents can be joined. The text and the notes change together.
- `combine(...args)`: Several files as one: pages in turn, or one sheet per file. `chosen` holds the settings, or is a function that gives them for each source. The result also carries what the preview shows, as `src` or `book`.
- `combined(sources, target, chosen, cx)`: The work of combine().
- `canCombine(sources, target)`: Whether these files can be joined into one result.
- `servesPage(name)`: Style sheets and scripts. When the web page that uses them is opened with them, they are part of it and not files to convert.
- `pairFiles(texts, others)`: Gives pictures and style sheets to the texts that name them. Returns the texts that got something, and the pictures that are now part of a text.
- `openFiles(list, { onError })`: Turns dropped files into sources: unpacks archives, and pairs pictures and style sheets with the text that uses them.
- `openForScript(files)`: Opens one file or several for a script. The first one that cannot be read stops everything.

## 65-guide.js

**The guide on the page.** Builds the map, the trip planner, the advice and the list of formats. Nothing here waits for a click or looks at the page, so the build runs the same functions and puts their markup into the page (see scripts/prerender.mjs). Search engines and people without JavaScript can read it there, and nothing jumps when the page starts. [Open the file](../src/65-guide.js)

- `h(spec, props, ...children)`: Builds an element: h('button.go', { onclick }, 'Text', child). Strings are always text, never markup.
- `upper(s)`: Text with a capital first letter.
- `badge(id)`: The coloured label of a format, such as DOCX.
- `TRAIN`: A small train seen from the side, with three windows, drawn around 0,0.
- `GOALS`: The advice under "Which format should you choose?": the goal, a usual start, the format, and the reason.
- `STOP`: Shorter names for the map.
- `CREDITS`: The libraries and typefaces inside the page.
- `tripLink(from, to)`: The address of a trip within the page, such as #pdf-to-docx.
- `tripOf(hash)`: Reads such an address. Gives null for everything that is not a conversion this page can do.
- `typical(fmt)`: Stands in for a file of a format, to ask what such a file can become and what is kept.
- `goesTo(fmt)`: Everything a format can become here.
- `aFile(id)`: "a PDF", "an Excel": the right article in front of the name of a format.
- `POPULAR`: What people ask for most, as links into the planner.
- `mapParts()`: The five lines of the map with their stops.
- `goalParts()`: The advice, each entry a link into the planner.
- `popularParts()`: The links to what people ask for most.
- `tripChoices(ids, chosen)`: The choices of one list of the planner, grouped like the map.
- `tripParts({ from, to })`: What to expect of a trip: what is kept, what is not, and a tip.
- `tableParts(words, open)`: The list of formats, all or those that contain the words looked for.
- `creditParts()`: The libraries and their licences.

## 70-app.js

**The interface.** The map, the list of files, the previews, and everything that answers a click, a key, a drop or a paste. [Open the file](../src/70-app.js)

- `$(id)`: An element by its id.
- `swap(host, ...nodes)`: Replaces what is inside `host`, keeping the keyboard focus on the element with the same id.
- `say(text)`: Announces a message to screen readers.
- `WHY`: What each result is for, in a few words.
- `why(target, src)`: The same, worded for the file at hand: pages of a document turned into pictures get their own wording.
- `app`: Everything the interface knows: the open files, the selected one, and the remembered settings.
- `current()`: The selected file, or null when all files are selected together.
- `ready()`: The files that opened without a problem.
- `chosenFor(f)`: The settings that apply to a file: remembered ones first, then its own.
- `describe(src)`: A few words about a file: pages, rows or words.
- `fileNotes(f)`: Things about a file that change what a person should expect from any conversion.
- `webFailed`: Addresses that could not be loaded, so that the page does not offer it again.
- `HOSTED`: True in Claude's artifact viewer, which lets no page load anything from the web.
- `webAddress(url)`: Where to fetch a picture from: a picture's page on GitHub leads to the picture itself.
- `siteOf(url)`: The site of an address, or an empty text when it is no address.
- `askForPictures(files)`: Asks for the pictures that the texts name and the page does not have.
- `readAgain(f)`: Reads a text again after its pictures arrived, and repeats its conversion.
- `addPictures(list)`: Adds chosen files only as pictures of the texts that are open. Everything else in a folder is ignored.
- `keepState()`: Everything that has to survive a reload: the files with their pictures, and what was chosen for them.
- `restoreState(state)`: Opens the files of keepState() again and repeats their conversions.
- `parcel`: The files while the page reloads, in the browser's own storage. They are taken out again at once.
  - `store(work)`: Runs one piece of work on the storage.
- `loadFromWeb()`: Reloads the page with permission to fetch from the sites of the missing pictures. The first script in page.html reads the list.
- `finishWebLoad()`: After that reload: opens the files again, fetches their pictures, and gives the permission back.
- `fetchPictures(got)`: Fetches the pictures that the open texts name on the web into `got`, and returns those texts.
- `closeNetwork()`: Takes back the permission to fetch. Policies add up, and the strictest one counts.
- `addFiles(list, { prepare })`: Opens files and shows them. Files that cannot be opened appear in the list with the reason. Pictures that an open text was waiting for go into that text. Returns the new entries of the list. prepare(source) is called before a file is read.
- `inspect(f)`: Takes a first look at a file, so that the page can describe it and suggest formats.
- `messageOf(e)`: Any error as a sentence for the person. Unexpected errors also go to the browser's console.
- `dropJoint()`: Drops the joined result, because the list of files has changed.
- `letGo(f)`: Ends all work for a file and frees its memory.
- `removeFile(f)`: Takes a file off the list and stops its work.
- `startOver()`: Back to the empty page.
- `dropped(dt)`: Files and folders from a drop, folders walked through.
- `queue`: Conversions waiting for their turn.
- `active`: The conversion that is running.
- `scannedPages(f, target)`: How many scanned pages a conversion has to read.
- `PAGES_AT_ONCE`: Up to this many scanned pages are read at once. More take minutes, so the person decides.
- `enqueue(f, { key, pages, sure, sources, run })`: Puts a conversion in the queue, or lets it wait for a go-ahead when it would take long.
- `start(f, { sure })`: Converts a file, or shows its result again when the same settings were used before.
- `startJoint(target, { sure })`: Converts all files into one, which is kept beside the single files.
- `again(f)`: Gives the go-ahead, or tries again after a stop or an error.
- `convertAll(target)`: Converts all files to one format, each on its own or joined. Files that cannot become it are left out.
- `pump()`: Runs the next conversion in the queue.
- `tickAt`: The pending repaint of the progress display, if any.
- `tick(f, job)`: Repaints the progress of a conversion, at most once per frame.
- `shown()`: The file, or joined result, that the result column is showing.
- `changed(f)`: Repaints what depends on one file.
- `choose(target)`: Chooses the target format for the selected file or files, and starts.
- `showFile(f)`: Shows one file. If it was only converted together with others so far, it now gets a result of its own.
- `showAll()`: Shows all files together. If they had a format, files that were added or changed since then get it too.
- `keepPrefs()`: Remembers the settings in this browser. Nothing about the files is stored.
- `later`: The timer that waits for typing to pause.
- `setOption(id, value)`: Applies a changed setting and converts again.
- `saver`: The viewer's save function: undefined while unknown, null when there is none.
- `saverReady`: Settles once it is known whether the viewer can save.
- `HOSTED_TYPES`: The file types that the viewer can save. Others travel inside a ZIP.
- `blobOf(f)`: A result file as a Blob.
- `packed(files, name)`: Several result files as one ZIP.
- `needsZip(files)`: Whether the results have to be saved as a ZIP.
- `save(files, name, button)`: Saves the result files.
- `flash(button, text)`: Shows a short confirmation on a button.
- `problem(text)`: Shows a problem under the result's buttons.
- `copyResult(f, job, button)`: Text as text, tables so that they paste into cells, documents with their formatting.
- `canCopy(job)`: Whether a result can go to the clipboard.
- `resultName(job)`: A result in words: its file name, and how many more there are.
- `renderAll()`: Draws everything again.
- `renderFiles()`: Draws the list of files.
- `renderTargets()`: Draws the formats to choose from.
- `unlockForm(f)`: The password box for a locked PDF.
- `renderResult()`: Draws the result column.
- `renderHead()`: Name, buttons and messages for the result.
- `doing(j)`: What a conversion is doing right now, in words.
- `paintProgress(j)`: Updates the words and the bar of a running conversion.
- `leftOut(files, t)`: Says which files of a batch cannot be converted, and why.
- `batchHead()`: The result column's head when several files are converted together.
- `renderExpect()`: What a conversion keeps and what it drops, before the person relies on it.
- `settingsFor`: Which settings are on show, so that typing in one does not redraw it.
- `renderSettings()`: Draws the settings of the chosen format.
- `renderBar()`: Draws the bar at the foot of a phone's screen.
- `shownKey`: What the preview is showing, so that it is only drawn again when that changes.
- `viewSeq`: Counts previews, so that a slow one that is no longer wanted gives up.
- `viewClean`: Frees what the last preview held.
- `renderPreview()`: Draws the preview of the result or of the original.
- `NO_NETWORK`: A policy for previews of web pages: nothing runs, and nothing is loaded.
- `view`: The previews, one for each way of showing a result.
  - `text(box, text, wide)`: Text as it is, up to a length that the browser shows without trouble.
  - `texts(box, files, wide)`: Several text files, such as one CSV per sheet, with a tab for each.
  - `html(box, html)`: A web page, in a frame that runs nothing and loads nothing from the network, whatever the page contains.
  - `doc(box, doc)`: The beginning of a document, shown as a web page.
  - `pdf(box, src, alive)`: The pages of a PDF. Each is drawn when it comes near the visible part, and forgotten when many others were drawn after it.
  - `pictures(box, list)`: Pictures below each other, with their names.
  - `grid(box, book)`: The first rows of a workbook, with a tab for each sheet.
  - `slides(box, doc, shape)`: Slides as they are planned, without PowerPoint's exact layout.
- `formatted(s, r, c)`: A cell the way a spreadsheet will show it, for the formats this page itself writes.
- `slideText(rows)`: The lines of a planned slide as ordinary blocks, for the preview.
- `viewOriginal(box, f, alive)`: Shows a file as it was opened.
- `viewPictures(box, list, alive)`: Shows pictures, turning formats that the browser cannot display into PNG or JPEG first.
- `viewResult(box, f, j, alive)`: Shows what a conversion made.
- `svgPath(d, props)`: An SVG path element.
- `drawMap()`: Draws the coloured lines on the start page, from the real positions of the format names.
- `drawRoute()`: Draws the line above the columns, with the train as progress marker.
- `trip`: The trip in the planner. `mine` is true once the person has chosen it, so that it is also used for files that are dropped.
- `showTrip({ from, to }, { ride })`: Shows a trip: fills both lists, colours the line, and lets the train run.
- `chooseTrip(next, { scroll })`: A trip that the person chose: it also goes into the address, so that it can be shared and bookmarked.
- `followTrip(fresh)`: Converts new files as planned, when they are of the planned kind.
- `openAndFollow(list)`: Opens files that the person picked, dropped or pasted, and follows the plan.
- `trace(stop)`: While a stop of the map is pointed at, only the formats it can become stay bright.
- `buildGuide()`: Fills in the map, the planner, the advice, the format list, the samples and the credits.
- `aboutFormat(id)`: Opens the box with details about one format.
- `SAMPLE_REPORT`: The text of the sample report.
- `SAMPLES`: The sample files, made by the converter itself when they are opened.
- `startSite()`: Keeps the page on the device, and offers to fetch the engines that were not needed yet.
- `pickFiles(accept, { folder, then })`: Phones and tablets grey out the types they do not know, so there any file can be chosen.
- `typedFile(text, html)`: Pasted or typed text as a file, with its format worked out from the contents.
