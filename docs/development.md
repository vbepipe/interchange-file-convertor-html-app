# Development

How to set up, how a normal day of work looks, and step-by-step instructions for the changes people make most.

- [Set up](#set-up)
- [Commands](#commands)
- [The folders](#the-folders)
- [Daily work](#daily-work)
- [Finding a fault](#finding-a-fault)
- [How the code is written](#how-the-code-is-written)
- [Add a format to open](#add-a-format-to-open)
- [Add a format to save](#add-a-format-to-save)
- [Add a setting](#add-a-setting)
- [Improve a reader or writer](#improve-a-reader-or-writer)
- [Build in another language for scans](#build-in-another-language-for-scans)
- [Windows](#windows)

## Set up

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22 or newer. `.nvmrc` names the version that the checks on GitHub use.

```sh
git clone ADDRESS-OF-THE-REPOSITORY interchange
cd interchange
npm ci                                          # the exact versions from package-lock.json
npx playwright install chromium firefox webkit  # browsers for the tests; chromium alone is enough to begin
npm run build
npm test
```

`npm ci` takes about 300 MB of disk space, and each browser a few hundred more. On Linux, `npx playwright install --with-deps chromium` also installs what the browser needs from the system.

Any editor will do. `jsconfig.json` tells editors such as VS Code that the files in `src` share their names, so “Go to definition” works across files. `.editorconfig` sets indentation and line ends.

## Commands

| Command                  | Does                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `npm run build`          | writes `dist/interchange.html` and `THIRD-PARTY-NOTICES.txt`. With `-- --sizes` it lists the engines          |
| `npm run site`           | writes the website to `dist/site`. `-- https://…` fills in its address                                        |
| `npm run docs`           | writes the generated pages of this documentation                                                              |
| `npm run format`         | corrects formatting and simple mistakes                                                                       |
| `npm run lint`           | looks for mistakes in code, formatting and Markdown                                                           |
| `npm run check`          | `lint`, and whether the built page and the generated pages match the source. GitHub runs this on every change |
| `npm test`               | builds the website, then runs all tests, in four to eight minutes                                             |
| `npm run test:unit`      | single functions, in a second and without a browser                                                           |
| `npm run test:attack`    | hostile and damaged files                                                                                     |
| `npm run test:site`      | the website: speed, search engines, headers, offline use                                                      |
| `npm run test:quick`     | reading, fixed mistakes, Markdown and the interface, in about a minute                                        |
| `npm run test:write`     | every test file into every format                                                                             |
| `npm run test:snapshots` | writes down anew what the readers understand. Look at the difference before you commit it                     |

One file, one browser, or one test:

```sh
node --test test/fixes.test.mjs
BROWSER=firefox npm run test:quick
node --test --test-name-pattern="orders.xlsx" test/read.test.mjs
```

## The folders

```text
src/                 the source: numbered files, page.html, head.html, style.css
src/engines/         one small file for each library that is bundled
site/                what only the website needs: service worker, manifest, server configurations
assets/              fonts, the language data for scans, icons, licence texts
scripts/             both builds, documentation, fonts, icons, screenshots
test/                the tests, test files and snapshots
docs/                this documentation
dist/                the built page, which belongs to the repository, and dist/site, which does not
.github/             checks, releases, website, forms for issues
```

## Daily work

1. Make a branch.
2. Change the source.
3. `npm run build`, and open `dist/interchange.html` in a browser. Reload after each build.
4. Write a test. For a mistake, write it **first** and see it fail.
5. `npm run format`, `npm run docs`, `npm run check`, `npm test`.
6. Commit the source together with `dist/interchange.html` and the generated pages.

There is nothing that watches files and rebuilds. The build takes about three seconds.

**Two branches always conflict in `dist/interchange.html`.** Do not try to merge it by hand. Take either version, then run `npm run build` and commit the result.

## Finding a fault

The one-file page contains the source as it is, not shortened. Look for faults there, not in the website, whose code is made smaller. So the browser’s tools show the code you know, with its comments.

- **Every shared function can be called in the console**, because there are no modules:

  ```js
  const source = app.files[0].src; // the first file in the list
  await source.doc(); // what the reader understood
  source.info; // what the page knows about the file
  targetsFor(source); // what it can become
  detectFormat(utf8('a;b\n1;2'), 'x'); // any function, any input
  ```

- **For a conversion that fails**, look into the console. Unexpected errors appear there with their place in the code.
- **For a wrong result**, find out which half is to blame. If `source.doc()` is already wrong, it is the reader. If it is right, it is the writer.
- **For PDFs**, `readPdfPage(await source.pdf(), 1)` shows the raw pieces of page 1 with their positions, and `INTERCHANGE_DEBUG = true` makes the reader say how much of a page the stored structure covers.
- **In workers**, errors come back as a message without their place. Put a `console.log` into the glue function, and rebuild.

The page forbids `eval`. If a tool or a snippet needs it, use the tests’ `page.evaluate` instead.

## How the code is written

- Modern JavaScript, no framework, no build step besides joining files.
- **Files use what stands before them**, never what comes later, except inside functions that run after everything is loaded. [Architecture](architecture.md#the-parts) shows the layers.
- **Every function and constant at the top level has a comment** that says what it is for, in one or two sentences. `npm run docs` fails without it, because the [reference](reference.md) is made of these comments.
- Comments say why, not what. A strange rule names the case that needs it.
- Messages for people follow the rules in [Interface](interface.md#wording).
- `npm run format` settles all questions of layout.
- Names in the shared scope must be unique. The build stops when two files declare the same one.

## Add a format to open

The example adds `.ini` files. It works as written: after these steps, `.ini` files can become everything that other settings files can.

**1. Write a reader** that returns one of the models. Settings are nested values, so this one returns data. It goes into `src/30-read-data.js`:

```js
/** Reads an .ini file: each section becomes an object. */
function parseIni(text) {
  const all = Object.create(null);
  let section = all;
  for (const line of text.split(/\r?\n/)) {
    const title = /^\s*\[(.+)\]\s*$/.exec(line);
    const pair = /^\s*([^;#=\s][^=]*?)\s*=\s*(.*?)\s*$/.exec(line);
    if (title) setOwn(all, title[1], (section = Object.create(null)));
    else if (pair) setOwn(section, pair[1], pair[2]);
  }
  return all;
}
```

**2. Describe the format** in `src/60-formats.js`. In `FORMATS`, after `toml`:

```js
    ini: ['INI', 'data', 'ini cfg', 1, 0, 'Settings of Windows programs.', 'Comments are lost when converting.'],
```

The fields are: name, line of the map, file names, opens, saves, good for, watch for. In `KIND`, say how it is read:

```js
  ini: 'data',
```

**3. Call the reader.** `Source` has one method for each model. In `data()`, add the format to the chain:

```js
              : this.fmt === 'ini'
                ? parseIni(t)
```

A format that is read as a document goes into the `switch` in `doc()`, and one that is read as a workbook into the one in `book()`.

**4. Let the contents decide**, if they can. `detectFormat` looks at the first bytes. Add a line there when the format can be recognised without its file name. An `.ini` file cannot, so its ending has to do.

**5. Suggest the best targets** in `FIRST`, if the ones for its kind do not suit it:

```js
  ini: ['json', 'yaml', 'toml', 'xlsx'],
```

**6. Say what gets lost** in `guidance`, if it is not covered already.

**7. Test it.** Put a small file with invented content into `test/fixtures`, such as `settings.ini`, and add a line about it to `test/fixtures/README.md`. Then:

```sh
npm run build
npm run test:snapshots
npm run test:write
```

Read `test/snapshots/settings.ini.txt`. It must show everything that is in the file. The tests now convert the file to every format, without another line of code.

**8. Attack it.** Add two or three hostile files to `test/adversarial.test.mjs`: code in a value, endless nesting, a number that is far too large. Use `Object.create(null)` for objects that are filled from the file.

**9. Finish.** `npm run docs` updates the lists of formats. `npm run check` then points to every place that still names the old number of formats. Add a line to `CHANGELOG.md`.

## Add a format to save

**1. Write a writer** that takes a model and returns text or bytes. Look at a short one first, such as `jsonLines` in `src/46-write-data.js`. For a document, go through the blocks with one `switch` that handles every block type. What the format cannot show must come out as plain text, not disappear.

**2. Describe it** in `src/60-formats.js`:

- `FORMATS`: a new entry, or change the fifth field of an existing one to `1`.
- `MIME`: its media type.
- `TARGETS`: its settings and its `run` function, which returns a list of files:

  ```js
  ini: { opts: [], run: async (s, o, cx) => [{ name: `${s.base}.ini`, text: iniText((await s.data(o, cx)).value) }] },
  ```

- `ROUTES`: add it to `also` for each kind of file that it suits, or `best`.
- `guidance`: what it keeps and what it loses.

**3. Give it a reason** in `WHY` in `src/70-app.js`: a few words that say what the result is for. If the preview should be more than text, look at `viewResult`.

**4. Test it.** `CHECKS` in `test/write.test.mjs` needs an entry that says what a valid file looks like, best with a library that has nothing to do with this page. For formats with real programs behind them, also add a check to `test/verify.py`, and open some results in the program itself.

## Add a setting

1. In `OPTIONS` in `src/60-formats.js`, add the label, the kind (`toggle`, `select` or `text`), the choices, and the starting value. With `on: 'source'` it belongs to the file and changes how it is read.
2. For a result, name it in `opts` of each target that uses it. For reading, add it in `optionsFor`, and only where it makes a difference.
3. It arrives in the reader or writer as `o.name`. For a reading setting, make it part of the key under which `Source` remembers its result.
4. Add a test: the setting changes the result, and changing it back restores the first one.
5. `npm run docs`.

The interface, the script functions and [Formats and settings](formats.md) need no further change.

## Improve a reader or writer

1. Find the smallest file that shows the problem. Make one yourself if the original is private.
2. Add it to `test/fixes.test.mjs` as text, or to `test/fixtures` if it needs a real program.
3. Change the code until the test passes.
4. Run `npm run test:quick` and read **every** changed snapshot. A rule that helps one file can harm another.
5. For PDFs, [compare many files](testing.md#comparing-many-pdfs).

## Build in another language for scans

People can drop language files on the page. To build one in for good:

1. Put the `.traineddata` file from [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) into `assets/ocr`.
2. In `scripts/engines.mjs`, copy the entry `ocr-eng` and change its `id` and its file, for example to `ocr-deu`.
3. In `src/34-ocr.js`, add it to `langs`:

   ```js
   ['deu', { name: 'German', data: () => Packs.bytes('ocr-deu') }],
   ```

4. Build, and check the size. Most languages add 1 to 4 MB to the page, and the limit is 16 MiB.

## Windows

Everything works in PowerShell, with one difference: variables are set before the command.

```powershell
$env:BROWSER = 'firefox'; npm run test:quick; Remove-Item Env:BROWSER
$env:KEEP = "$env:TEMP\converted"; npm run test:write; Remove-Item Env:KEEP
```

`.gitattributes` makes Git keep Unix line ends in this repository on every system, since the build compares files byte by byte.
