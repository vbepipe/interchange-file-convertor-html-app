# Maintenance

What keeps the project healthy: updates, releases, the parts that need care now and then, what is known not to work, and ideas for later.

- [Through the year](#through-the-year)
- [Updates](#updates)
- [Releases](#releases)
- [When a check fails](#when-a-check-fails)
- [Fonts, language data and pictures](#fonts-language-data-and-pictures)
- [Known limits](#known-limits)
- [Ideas](#ideas)

## Through the year

| When                    | What                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| When something comes in | Answer issues. Make a small file that shows the problem, and add it as a test                                                      |
| Every month             | Go through Dependabot’s pull requests. Run `npm audit`                                                                             |
| Every three months      | Try the page in the current Chrome, Firefox and Safari, on a phone too. Open a few results in Word, Excel and PowerPoint           |
| Once a year             | Raise the Node.js version in `.nvmrc` to the current long-term one. Read the [known limits](#known-limits) again: some may be gone |

There is no server, no database and no key that could expire. If nobody touches the project for two years, the page still works.

## Updates

Dependabot opens a pull request every month for the engines, the tools, the GitHub actions, and the Python packages of `verify.py`.

**Its pull requests for engines always fail at first.** The page contains the engines, so it has to be built again, and Dependabot cannot do that. Take over the branch:

```sh
git fetch
git switch NAME-OF-THE-BRANCH
npm ci
npm run build
npm run docs
npm run check
npm test
git commit -am "Build with the updated engines"
git push
```

Then look at changed snapshots and read the notes of the library. [Engines](engines.md#update-an-engine) lists what to watch for in each. Update an engine alone if it is PDF.js or SheetJS, so that a changed result has one possible cause.

Security matters less here than usual, and more in one place. Nothing in the page listens to a network, but it does open files from strangers. Update PDF.js, SheetJS, libheif and Tesseract soon when a weakness in them becomes known.

## Releases

The version is in `package.json` and appears at the foot of the page. Numbers follow [Semantic Versioning](https://semver.org), read this way:

- **Third number**: mistakes corrected.
- **Second number**: new formats, settings or features.
- **First number**: something that people or scripts rely on has changed or gone, such as a function of `Interchange`.

Steps:

1. Write the new version into `package.json`, and run `npm install` so that `package-lock.json` has it too.
2. In `CHANGELOG.md`, give the changes a heading with the version and the date.
3. `npm run build`, `npm run docs`, `npm run check`, `npm test`.
4. Try what the tests cannot:
   - open the page from disk in Chrome, Firefox and Safari, and convert one file of each group
   - drop a folder, paste a table, read a scan
   - open a result in Word, Excel, PowerPoint and Adobe Reader
   - open the page on a phone
5. Commit, and bring it to `main`, with a pull request if your rules ask for one.
6. On GitHub: Releases, “Draft a new release”. Create the tag, which is `v` and the version, such as `v1.1.0`. Copy the changes into the text, and publish.

GitHub then adds `interchange.html` and the licence texts to the release, and puts the page on the website if Pages is switched on. A tag that does not match the version stops this with a message.

If the page is also published as a Claude artifact, update it there as well: [Deployment](deployment.md#claude-artifact).

## When a check fails

| Message                                                       | What to do                                                                                                                          |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| “These do not match the source. Run "npm run build"”          | Build, and commit the page                                                                                                          |
| “These do not match the source. Run "npm run docs"”           | Make the pages, and commit them                                                                                                     |
| “These texts count the formats wrongly”                       | A format was added or removed. Correct the numbers in the places named                                                              |
| “… has no comment that says what it is for”                   | Add a comment above the function or constant                                                                                        |
| “Code style issues found”                                     | `npm run format`                                                                                                                    |
| “… is declared twice”                                         | Two files use the same name at the top level. Rename one                                                                            |
| “The page is 16.3 MiB. Claude's viewer takes 16 MiB at most.” | Something large was added. `npm run build -- --sizes` shows where. Without the artifact, the limit in `scripts/build.mjs` can go up |
| A snapshot differs                                            | See [Testing](testing.md#snapshots)                                                                                                 |
| Only WebKit or Firefox fails                                  | Run it here with `BROWSER=webkit`. Often the reason is a function that this browser does not have                                   |

## Fonts, language data and pictures

These change rarely, and each has a script or a note:

- **Fonts in PDFs**: `scripts/fonts.py` makes them from the originals in `assets/fonts/source`. Run it when a character is missing in PDFs that the typeface does have.
- **Data for reading scans**: `assets/ocr/eng.traineddata` is the English file from [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast). [Development](development.md#build-in-another-language-for-scans) explains how to add a language.
- **Screenshots in this documentation**: `node scripts/screenshots.mjs`, after a change to the look of the page.

## Known limits

What does not work today, although somebody might expect it. Most of it is also said in the page, where it matters.

### Reading PDFs

- Tables with only horizontal lines and labels that run over several lines, such as financial statements, often come out with wrong rows.
- Forms keep the values that were typed in, but not the look of the form.
- Drawings made of more than 8,000 lines, such as maps, are left out.
- Some PDFs that were made to trap PDF.js, such as `bug2099432_w.pdf` and `issue22630.pdf` from its own test collection, keep it busy without end. The page gives them up after 30 seconds, and “Stop” ends them. The second one fills the memory so fast that the browser may close the tab before.

### Office files

- Headers, footers and comments are not carried over. Tracked changes are applied: inserted text stays, and deleted text goes.
- Charts become tables with their numbers, and SmartArt becomes a list of its texts. Other drawings are left out, except for the text in them.
- Pictures in `.doc` and `.ppt` files are not read.
- Tables inside tables in Rich Text files become plain text in the outer cell.
- Cell colours, charts, macros and pivot tables of workbooks are not carried over.
- Numbers files made by other software than Apple’s are often not readable.

### Pictures that a text names

- The page cannot fetch them from the device by itself. Browsers do not allow it, and there is no setting for it.
- Pictures on websites need a click, and the website must allow other pages to read them. Many do not. Claude’s viewer does not allow it at all.
- A name without its ending, such as `![plan](plan)` for `plan.png`, is not recognised.
- Only Mermaid diagrams are drawn. PlantUML, Graphviz and others stay code.

### Results

- PDFs are set again, never copied. There is no way to join or split PDFs without changing their pages.
- Scripts that the built-in fonts lack are drawn with the fonts of the device. The same file can therefore look different on another computer.
- Password protection cannot be added to a result.

### Scans

- Only printed text. English is built in, and other languages are added by hand.
- Pictures inside a scanned page are not cut out.

## Ideas

In the order of how much people would gain from them:

1. **Join, split and turn PDFs** without changing the pages. This needs a writer that copies pages, for which [pdf-lib](https://github.com/Hopding/pdf-lib) or its successors could serve.
2. **Tables with only horizontal lines** in PDFs. Collect fifty such files first, and work with the comparison described in [Testing](testing.md#comparing-many-pdfs).
3. **More languages for scans**, loaded from the same website as the page when it runs on one. That needs an exception in the page’s policy.
4. **Headers and footers of Word files**, at least the page numbers.
5. **Pictures in old Word files.**
6. **A page in other languages.** All texts are in `src/page.html`, `src/60-formats.js` and `src/70-app.js`, and in the messages of readers and writers. They would have to move into one table for each language.
7. **Modules instead of one shared scope**, once several people work on the code at the same time. [Decisions](decisions.md#one-shared-scope-instead-of-modules) says what stands in the way.
