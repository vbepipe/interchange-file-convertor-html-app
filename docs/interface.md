# Interface

How the page looks, behaves and speaks, and the rules that keep it consistent. The code is in `src/page.html`, `src/style.css` and [`src/70-app.js`](modules.md#70-appjs).

- [The idea](#the-idea)
- [The trip planner](#the-trip-planner)
- [Colours](#colours)
- [Type and sizes](#type-and-sizes)
- [Layout](#layout)
- [States](#states)
- [Accessibility](#accessibility)
- [Wording](#wording)
- [Making a change](#making-a-change)

## The idea

The page borrows the language of an underground map. Every group of formats is a line with its own colour, and every format is a stop on it. A conversion is a journey: from one stop, through a change of lines, to another. This is not decoration. The colour of a format is the same on the map, in the file list, on the buttons and in the result, so people see at a glance what kind of file they have and what it becomes.

Three signs on the map carry meaning: a round stop can be opened and saved, a tick can only be opened, and a square can only be saved.

Pointing at a stop leaves only the formats bright that it can become, and a click opens the advice about it.

## The trip planner

“Plan a conversion” is the same idea as a form: from, to, and the line between them, with a train that runs once when the trip changes. Below stands what is kept, what is not, and a tip, from the same `guidance` that describes real results. Every trip has an address, such as `#md-to-pdf`, so it can be linked and bookmarked. The links under “Often needed”, the advice under “Which format should you choose?” and the formats in the box about a stop all lead there.

After somebody has planned a trip, files of that kind are converted to that format at once. Others open as usual.

![The start page](images/start.png)

## Colours

Each colour is a variable at the top of `style.css`, once for light and twice for dark: for the device’s setting, and for a forced `data-theme`. When you change a dark colour, change both.

| Variable            | Light                | Dark                 | For                                 |
| ------------------- | -------------------- | -------------------- | ----------------------------------- |
| `--doc`             | `#0a5cff`            | `#5b97ff`            | documents                           |
| `--text`            | `#dc2018`            | `#ff6f64`            | text formats                        |
| `--table`           | `#00854b`            | `#2fd089`            | tables                              |
| `--data`            | `#7a2ff0`            | `#b18cff`            | data                                |
| `--image`           | `#ffb400`            | `#ffc933`            | pictures                            |
| `--go`              | `#0a5cff`            | `#5b97ff`            | the main button, and the focus ring |
| `--ground`, `--ink` | white, black         | `#0a1230`, white     | background and text                 |
| `--soft`            | `#4a4f59`            | `#b9c2e0`            | less important text                 |
| `--rule`, `--wash`  | `#c9ced8`, `#f2f3f5` | `#3b4775`, `#141e46` | dividing lines, quiet areas         |
| `--notice`, `--bad` | `#ffb400`, `#c4150d` | `#d99e00`, `#ff8d84` | the section on limits, errors       |

Each line colour has a partner for the text on it, such as `--on-doc`. In the code, an element with `data-line="table"` gets both as `--c` and `--on`. **Colour never stands alone**: a badge always carries the name of the format as well.

## Type and sizes

One typeface, [Figtree](https://fonts.google.com/specimen/Figtree), in weights from 300 to 900. It is part of the page, cut down to the letters the page needs. Text you type or preview uses the device’s own fonts.

Buttons and fields are at least 44 pixels high, and the main buttons 48. The stops on the map are smaller, with 36 pixels on touch screens.

## Layout

With files, the page shows three columns: **From**, **Convert to**, **Result**. A coloured line runs through their headings, and a small train on it shows the progress of a conversion.

| Width            | What changes                                                                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1100 px and more | three columns                                                                                                                                                                                                         |
| 680 to 1099 px   | the files stand above, over the full width; the formats and the result are two columns below them                                                                                                                     |
| below 680 px     | one column; the menu gets a line of its own; the lines on the map are thinner; the lists of the planner stand above each other; the format list folds; a bar with the download button stays at the foot of the screen |

`drawMap` and `drawRoute` draw the lines from the real positions of the elements, every time the size changes. There is nothing to adjust by hand when text gets longer.

## States

Everything the page can show in the result column:

| State                 | What people see                                                      |
| --------------------- | -------------------------------------------------------------------- |
| A file, no format yet | “Choose a format to see the result here”, and the original           |
| Waiting, working      | what is happening, in words, with a percentage; “Stop”               |
| A long scan           | how long it will take; “Read 40 pages”                               |
| Done                  | the name; “Download” with type and size; “Copy” where it makes sense |
| Failed                | what went wrong and what to do; “Try again”                          |
| Stopped               | “Start again”                                                        |
| Several files         | a list with the state of each; one download for all                  |

A locked PDF shows a password box in the middle column. A file that could not be opened stays in the list with the reason, so that nobody wonders where it went.

## Accessibility

The page is meant to work without a mouse, without colour vision, without sight, and with little patience.

- `npm test` runs [axe](https://github.com/dequelabs/axe-core) over four states of the page, in light and dark, wide and narrow. It has to report nothing.
- Headings, lists, buttons and forms are real ones. The three columns are headings on the same level.
- `say` announces results and errors to screen readers. Progress is not announced, because a voice that counts percentages is of no help.
- `swap` keeps the keyboard focus when a part of the page is drawn again. It works by `id`, so an element that can have the focus needs one.
- Boxes are `<dialog>` elements, so Escape and the focus work by themselves.
- Motion is switched off for people who ask their device for less of it.

axe finds perhaps half of what can go wrong. After a change, go through the page once with the Tab key, and once with a screen reader if you can.

## Wording

The page explains itself in plain English, and all texts are in the source next to the code that shows them. The rules:

- **Say what happens**, not how. “Reading the words”, not “Running OCR worker”.
- **Use everyday words**: “pictures”, “sheets”, “column names”. Name a format the way people know it: “Word”, not “DOCX document”.
- **A button says what it does**: “Download Excel, 24 KB”, “Read 40 pages”.
- **A problem comes with a way out**: what is wrong, then what to do. No codes, no blame, no “Oops”.
- **Promise only what is true.** “Kept” and “Not kept” are part of the interface. If a writer loses something, the text must say so.
- Sentences start with a capital and end with a full stop. Buttons and labels have no full stop.
- Quotation marks are “curly”, and format names in the lists have no dot, while file endings do: PDF, `.pdf`.

The page speaks English only. There is no system for translations. [Maintenance](maintenance.md#ideas) says what one would take.

## Making a change

1. `npm run build`, then open `dist/interchange.html`. There is no separate mode for development. The build takes about three seconds.
2. Look at the start page, one file, several files, an error, and a locked PDF.
3. Look at each at 1280 and 390 pixels, in light and dark.
4. Run `node --test test/interface.test.mjs test/access.test.mjs`.
5. If the change shows in the screenshots of this documentation, run `node scripts/screenshots.mjs`.
