# Data models

Every file is read into one of three shapes, and every result is written from one. This page describes them field by field. The code is in [`src/10-model.js`](../src/10-model.js).

- [Document](#document)
- [Workbook](#workbook)
- [Data](#data)
- [Moving from one model to another](#moving-from-one-model-to-another)
- [Looking at a model](#looking-at-a-model)
- [When you change a model](#when-you-change-a-model)

A question mark after a name means that the field may be missing.

## Document

```js
{
  kind: 'doc',
  meta: { title: 'Ferry report', author: 'Mara Lindqvist', lang: 'en' },
  blocks: [
    { t: 'h', level: 1, c: [{ t: 'text', v: 'Ferry report' }] },
    { t: 'p', c: [
      { t: 'text', v: 'Two routes ' },
      { t: 'text', v: 'run full', b: true },
      { t: 'note', id: '1' },
    ] },
  ],
  notes: { 1: [{ t: 'p', c: [{ t: 'text', v: 'On weekday mornings.' }] }] },
}
```

| Field        | Holds                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `meta`       | `title`, `author`, `subject`, `keywords`, `description`, `created`, `lang` and whatever else the file says about itself |
| `blocks`     | the content, from top to bottom                                                                                         |
| `notes`      | footnotes and endnotes: an id, and the blocks of the note                                                               |
| `page?`      | page size in points, `{ w, h }`, with `margin: { t, r, b, l }` when it is known, and `slide: true` for slides           |
| `typo?`      | the look of the text: `{ serif, size }`. “Like the original” uses it                                                    |
| `slides?`    | true when the document came from slides                                                                                 |
| `fromBook?`  | true when it was made from a workbook. Each sheet may then get a page shape of its own                                  |
| `book?`      | true for e-books, where a page break between chapters matters                                                           |
| `losses?`    | what the reader had to leave out, as words that `guidance` knows: `toc`, `tracked`, `chart`, `hidden`, `body`           |
| `broken?`    | names of pictures that are damaged or of a kind that browsers cannot show                                               |
| `undrawn?`   | why some Mermaid diagrams could not be drawn                                                                            |
| `lostPages?` | numbers of PDF pages that could not be read                                                                             |

### Blocks

`t` says what a block is.

| `t`     | Is                  | Fields                                                                                                                                                                    |
| ------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `h`     | a heading           | `level` 1 to 6, `c`, `align?`. `title: true` marks the title of the document, `slide: true` the title of a slide                                                          |
| `p`     | a paragraph         | `c`, `align?`: `center`, `right` or `justify`. `caption: true` marks a caption                                                                                            |
| `list`  | a list              | `ordered`, `start?`, `style?` (`lower-alpha`, `upper-alpha`, `lower-roman`, `upper-roman`), and `items`: `{ blocks, checked? }`. `checked` makes a tick box               |
| `table` | a table             | `rows`, a list of rows with a list of cells each. `head` is the number of heading rows. `align?` and `widths?` hold a value for each column, and `caption?` a title       |
| `code`  | code                | `lang`, `text`. `output: true` marks what a notebook printed. `parts` is the same text in coloured pieces, `{ v, color? }`. `drawing` is the picture of a Mermaid diagram |
| `quote` | a quotation         | `blocks`. `notes: true` marks the speaker notes of a slide. `call` makes it a call-out: `note`, `tip`, `important`, `warning` or `caution`                                |
| `math`  | a displayed formula | `tex`                                                                                                                                                                     |
| `hr`    | a dividing line     |                                                                                                                                                                           |
| `page`  | a page break        | `soft: true` when it only comes from how the source is divided. Writers keep soft breaks between sheets, slides and chapters, and skip them elsewhere                     |

A reader may also leave a block `toc` where a table of contents belongs. `fillContents` turns it into a list of links before anyone else sees it.

Headings and paragraphs can also have `id` or `ids`, the names that links inside the document point to.

**Cells** are `{ blocks, span?, rspan?, align?, bg?, th? }`. `span` counts columns and `rspan` rows. A cell that is covered by a merged one is simply missing from its row, as in HTML. `tableGrid` lays a table out on a full grid, which is much easier to work with. A table with `keyed: true` has its labels in the first column instead of the first row.

### Inline content

`c` is a list of pieces in reading order.

| `t`    | Is              | Fields                                                                                                                                                                                 |
| ------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text` | text            | `v` and the formatting below                                                                                                                                                           |
| `br`   | a line break    |                                                                                                                                                                                        |
| `img`  | a picture       | `bytes` and `mime`, or `url` when it was not loaded. `w` and `h` are the size on the page in CSS pixels. `alt?`, `link?`, and `crop?` with the parts to cut off each side, from 0 to 1 |
| `math` | a formula       | `tex`                                                                                                                                                                                  |
| `note` | a footnote mark | `id`, a key in `notes`                                                                                                                                                                 |

Text can carry these marks. A mark that does not apply is left out.

| Mark               | Means                                                   |
| ------------------ | ------------------------------------------------------- |
| `b`, `i`, `u`, `s` | bold, italic, underlined, struck out                    |
| `code`             | typewriter text                                         |
| `sup`, `sub`       | raised, lowered                                         |
| `hl`, `color`      | highlight and text colour, as `#rrggbb`                 |
| `size`             | size in points, only when it differs from the body text |
| `link`             | an address, or `#name` for a place in the same document |

### What readers can rely on, and writers too

Every reader ends with `tidyDoc`. It

- joins neighbouring pieces that look the same, and reduces white space,
- removes empty paragraphs, lists and tables,
- turns `☐` and `☑` at the start of a list item into `checked`,
- turns a line of dashes into `hr`,
- finds the heading row of a table when the reader did not mark one,
- removes links that would run code,
- takes the title from the first heading when the file has none.

So a reader may hand over untidy blocks, and a writer never has to deal with them.

## Workbook

```js
{
  kind: 'book',
  meta: { title: 'Orders' },
  sheets: [{
    name: 'Orders',
    head: true,
    rows: [
      ['Order', 'Date', 'Total'],
      ['00123', new Date(Date.UTC(2026, 0, 5)), 59.97],
    ],
    fmt: [null, [null, 'yyyy-mm-dd', '#,##0.00']],
    fx: [null, [null, null, 'D2*E2']],
  }],
}
```

`rows` holds the values: text, numbers, true or false, dates, or `null` for an empty cell.

> **Dates are wall-clock times kept in UTC.** 5 January 2026, 09:30 is always `Date.UTC(2026, 0, 5, 9, 30)`, whatever the time zone of the computer. Use the `getUTC…` functions, `utcDate`, `isoDate`, `serialFromDate` and `dateFromSerial`. `getDate()` and the like give wrong days in half of the world.

The other fields of a **sheet** lie over the rows like a second layer. `fmt[r][c]` belongs to `rows[r][c]`. Rows and cells without an entry may be missing.

| Field      | Holds                                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| `head`     | true when the first row holds the column names                                                                              |
| `fmt?`     | number formats in Excel’s notation, such as `0.0%`                                                                          |
| `disp?`    | the text that the original program showed, where it differs from the value                                                  |
| `fx?`      | formulas in Excel’s notation, without the `=`                                                                               |
| `raw?`     | the number behind a cell whose value is given as text, such as a time of day: Excel keeps it as a part of a day             |
| `links?`   | addresses by position: `{ '3,0': 'https://…' }`                                                                             |
| `merges?`  | merged areas: `[firstRow, firstColumn, lastRow, lastColumn]`                                                                |
| `widths?`  | column widths in characters                                                                                                 |
| `offset?`  | `[rows, columns]` that were empty above and left of the data and were cut off. Formulas need it to point at the right cells |
| `textual?` | true when every value is still text, as in a CSV file. `typeSheet` then finds the numbers and dates                         |

Fields of the **workbook** itself:

| Field         | Holds                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| `native?`     | true when it came from a spreadsheet file. Sheet names and formulas are then kept as they are |
| `names?`      | defined names, `{ name, ref }`                                                                |
| `hiddenList?` | hidden sheets that were left out                                                              |
| `unsaved?`    | how many formulas had no saved result                                                         |
| `cues?`       | the original subtitles, `{ from, to, text }` with times in milliseconds                       |

### Types in text

CSV files, tables in documents and XML hold only text. `typeSheet` turns it into values, one column at a time, with `classify` looking at each cell:

- A column becomes numbers or dates only when its values agree.
- Codes such as `00123`, and numbers of more than 15 digits, stay text.
- `03/04/2026` stays text unless another cell in the column shows which part is the day.
- A column with decimal commas is recognised as a whole.

It returns a new sheet. The original stays text, because some results, such as CSV, want exactly what was there.

## Data

```js
{ kind: 'data', value: { routes: [{ id: 1, name: 'North loop' }] }, meta: {} }
```

`value` is anything that JSON can hold. Three conventions:

- Whole numbers that JavaScript cannot hold exactly, such as long IDs, are text.
- Dates in YAML and TOML files become text in ISO form.
- In data from XML, a name with `@` in front is an attribute, `#text` is the text beside other content, and a repeated tag becomes a list.

## Moving from one model to another

| Function       | From     | To       | How                                                                                                                                     |
| -------------- | -------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `docFromBook`  | workbook | document | a table for each sheet, under its name                                                                                                  |
| `bookFromDoc`  | document | workbook | a sheet for each table. With `scope: 'all'`, or without tables, one row for each block instead                                          |
| `dataFromBook` | workbook | data     | a list of records. With several sheets, an object with a list for each                                                                  |
| `bookFromData` | data     | workbook | a row for each record. Nested objects become columns such as `address.city`, and nested lists get a sheet of their own that refers back |
| `docFromData`  | data     | document | a readable report: tables where there are records, headings elsewhere                                                                   |
| `dataFromDoc`  | document | data     | every block with its type, and the footnotes                                                                                            |

`Source.doc()`, `Source.book()` and `Source.data()` in `60-formats.js` call these, so a writer never has to.

## Looking at a model

The easiest way is a small script in the browser’s console on the built page:

```js
const [source] = await openFiles([new File(['# Hi\n\nSome **bold** text.'], 'note.md')]);
(await source.doc()).blocks;
```

The console sees every shared function, because the page has no modules. The tests use the same trick. `test/outline.mjs` prints a model as readable lines, and `test/snapshots` holds those lines for every test file.

## When you change a model

A new field touches both sides. Go through this list:

1. Describe the field at the top of `10-model.js` and on this page.
2. Set it in each reader that can know it.
3. Use it in each writer that can show it. Where a format cannot, check that `guidance` says so.
4. Does `tidyDoc`, `tableGrid`, `typeSheet`, `trimSheet` or `restoreOffset` have to carry it along?
5. Do the bridges have to carry it?
6. Print it in `test/outline.mjs`, so that the snapshots notice when it goes missing.
