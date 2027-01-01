# Testing

What the tests check, how to add one, and how to judge changes that no test can judge.

- [Overview](#overview)
- [Running them](#running-them)
- [Snapshots](#snapshots)
- [Hostile files](#hostile-files)
- [Adding a test](#adding-a-test)
- [Test files](#test-files)
- [Checking results with other software](#checking-results-with-other-software)
- [Comparing many PDFs](#comparing-many-pdfs)
- [What the tests cannot tell](#what-the-tests-cannot-tell)

## Overview

Apart from the unit tests, all tests open the built page in a real browser, from disk, because that is where browsers allow the least. There are no mock objects. What passes is what people get.

| File                   | Question                                                                                                                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unit.test.mjs`        | Do single functions give the right answer, also for odd input? Runs in Node.js in a second, without a browser                                                                                       |
| `adversarial.test.mjs` | What can somebody do who means harm? See [Hostile files](#hostile-files)                                                                                                                            |
| `site.test.mjs`        | Is the website fast, readable for search engines, strict about scripts, the same on every server, and usable offline?                                                                               |
| `read.test.mjs`        | Does each reader understand its test files as before? Are scans read, and are columns read in the right order?                                                                                      |
| `write.test.mjs`       | Can each test file become every format it is offered? Is each result valid, and does it still hold the words and cells when it is opened again?                                                     |
| `markdown.test.mjs`    | Is a picture found however the text names it? Do diagrams, call-outs, tables of contents and the like come through?                                                                                 |
| `fixes.test.mjs`       | Does every mistake that was once found stay fixed?                                                                                                                                                  |
| `interface.test.mjs`   | Does the page work the way people use it: choosing, converting, joining, stopping, saving, pasting, dropping, and the functions for scripts?                                                        |
| `access.test.mjs`      | Does axe find accessibility problems, in light and dark, wide and narrow?                                                                                                                           |
| `privacy.test.mjs`     | Can anything in the page reach a server? It tries 17 ways while a server listens, and makes sure that a page without the policy would get through. Do conversions work under the page’s own policy? |
| `verify.py`            | Do other programs open the results? Not part of `npm test`, because it needs Python                                                                                                                 |

`helpers.mjs` holds what they share, `server.mjs` sends the website with exactly the headers it is delivered with, and `outline.mjs` turns a model into readable lines.

GitHub runs everything on each change: the checks, the tests in Chromium, Firefox and WebKit, which is the engine of Safari, and `verify.py`.

## Running them

```sh
npm run build                                  # the tests use the built page
npm run test:unit                              # single functions, in a second
npm run test:attack                            # hostile and damaged files
npm run test:site                              # the website
npm test                                       # everything, in Chromium
npm run test:quick                             # the parts that catch most mistakes
BROWSER=webkit npm test                        # another browser: chromium, firefox or webkit
EDITION=site npm test                          # all tests against the website instead of the one file
FUZZ=20 SEED=5 npm run test:attack             # damage every test file 20 times, in new ways
BROWSER_PATH=/usr/bin/google-chrome npm test   # an installed browser instead of Playwright’s own
```

If all tests fail at once, the page did not start. Open it in a browser and look into the console: the first message there says why.

## Snapshots

`test/snapshots` holds one text file for each test file: what the reader understood, in readable lines.

```text
heading 2: What changed
paragraph: The council added a third vessel in March[note 1].
list
  item
    paragraph: Longer turnaround at [i: Pier 4]
```

When a test says that a snapshot differs, there are two possibilities:

- **You did not mean to change this.** Then the test has found a mistake.
- **You did.** Run `npm run test:snapshots`, then read the difference in Git line by line. Commit it only if every line is better or equal.

## Hostile files

A public converter gets files from everybody, and some are made to harm. `adversarial.test.mjs` plays that part:

| Attack                    | What must happen                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code in 22 kinds of files | Nothing runs, in no preview and no result. A parser also looks through the results, down to the drawings inside e-books                               |
| Files made to freeze it   | 48 bombs, endless nestings, entities and references that multiply, and patterns that make regular expressions slow: an answer within 40 seconds       |
| Names JavaScript uses     | `__proto__` and `constructor` in every data format change nothing outside the file                                                                    |
| File names                | No way out of a folder, no hidden ending, no markup                                                                                                   |
| A wrong ending            | Every test file is recognised under a false name, or refused with a reason                                                                            |
| Outside addresses in XML  | Neither files of the device nor websites are read                                                                                                     |
| The page’s own memory     | A changed list of websites or broken settings cannot weaken the policy or stop the page                                                               |
| Formulas in CSV           | A warning, and a setting that makes them harmless                                                                                                     |
| Damage at random          | Every test file is changed by chance, also inside Office files. The result is a file or an explanation, never a crash. `SEED` repeats the same damage |

**The rule behind all of it:** a file ends in a result or in a sentence that a person can act on. A `TypeError` is a failed test.

When the fuzz test finds something, it names the file and the round. Run it again with the same `SEED` and `FUZZ` to get the same file, make it smaller by hand, and add it as a case with a name.

## Adding a test

**For a mistake**, add its smallest example to `test/fixes.test.mjs`, before you correct the code:

```js
test('a calendar line that ends with "=" does not swallow the next one', async () => {
  const [event] = await toJson(
    'a.ics',
    lines('BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:A=', 'LOCATION:B', 'END:VEVENT', 'END:VCALENDAR'),
  );
  assert.equal(event.Location, 'B');
});
```

Three helpers do most of the work:

- `convert(page, file, target, options)` returns the files made, as `{ name, bytes, text }`. `convertText` returns only the text of the one file. `file` is the name of a test file, or `{ name, data }`.
- `inPage(page, file, async source => …)` runs a function in the page with an opened file. All of the page’s own functions can be used in it.
- `toJson(name, data)` converts to JSON and parses it.

**For a new kind of file**, put one into `test/fixtures`. It is then read, compared, and converted to every format without another line of code.

**For the interface**, use the page the way a person does: `choose`, `convertTo`, `save`, and Playwright’s `click` and `fill`.

## Test files

The files in `test/fixtures` were made for this project, with invented content about a harbour ferry. [Their list](../test/fixtures/README.md) says what each contains and which program made it.

Rules for new ones:

- **No real people, companies or documents.** The repository is public, and so is its history.
- Small: a few kilobytes if possible.
- Made by the program that people really use for this format, not only by a library.
- One line in the list.

## Checking results with other software

A file that opens here again may still be refused by Word. So the results are also opened by software that has nothing to do with this project:

```sh
KEEP=/tmp/converted npm run test:write     # keep all results
pip install -r test/requirements.txt
python3 test/verify.py /tmp/converted
```

`verify.py` uses python-docx, python-pptx, openpyxl, xlrd, pyarrow, SQLite, EPUBCheck, qpdf and Poppler. It skips what is not installed and says so.

After a change to the writer for Word or PowerPoint, also open a few results in the real program. Both are stricter than every library: they refuse a whole file for one attribute in the wrong place. Microsoft’s [Open XML SDK](https://github.com/dotnet/Open-XML-SDK) contains a validator that finds most such mistakes without Office.

## Comparing many PDFs

The PDF reader works with measurements and rules of thumb. The test files here show whether it still works, but not whether a change is good. For that, compare a large collection before and after:

1. Collect a few hundred PDFs of all kinds: papers, invoices, slides, forms, manuals. The test files of [PDF.js](https://github.com/mozilla/pdf.js/tree/master/test/pdfs) are a good start. Do not add them to the repository.
2. Convert all to Markdown with the page as it was, and again with the changed page. The script in [Scripting](scripting.md#from-nodejs) needs only small changes for this.
3. Compare the two folders, for example with `git diff --no-index before after`.
4. Look at every file that changed. Count what got better and what got worse.

A rule is worth keeping when nearly all changes are improvements, and the others are no disaster.

## What the tests cannot tell

- **Microsoft Office, Apple Pages, Keynote and Numbers** are not available to the tests. LibreOffice and libraries stand in for them.
- **Safari on a Mac or iPhone** is not the same as WebKit on Linux, which the tests use. Saving, copying, dropping folders and large pictures differ.
- **Looks.** Nobody but a person can tell whether a page of a PDF is well set.
- **Handwriting, poor scans, rare languages.** The scans in the tests are clean and English.

Before a release, go through the [list in Maintenance](maintenance.md#releases).
