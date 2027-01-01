# Decisions

The choices that shaped the project, why they were made, what they cost, and when to think again.

- [One HTML file](#one-html-file)
- [A second edition for websites](#a-second-edition-for-websites)
- [MIT licence, and who made it](#mit-licence-and-who-made-it)
- [Made for pages opened from disk](#made-for-pages-opened-from-disk)
- [No network at all](#no-network-at-all)
- [Shared models instead of pairs](#shared-models-instead-of-pairs)
- [Own readers and writers for documents](#own-readers-and-writers-for-documents)
- [A PDF writer of its own](#a-pdf-writer-of-its-own)
- [PDFs become text, not a picture of the page](#pdfs-become-text-not-a-picture-of-the-page)
- [One shared scope instead of modules](#one-shared-scope-instead-of-modules)
- [JavaScript without types and frameworks](#javascript-without-types-and-frameworks)
- [One conversion at a time](#one-conversion-at-a-time)
- [English for scans, and other languages by hand](#english-for-scans-and-other-languages-by-hand)
- [The built page is part of the repository](#the-built-page-is-part-of-the-repository)
- [No video and audio](#no-video-and-audio)

## One HTML file

**Why.** People can save the page, send it, and use it without installing anything. It works on computers where nobody may install programs. Nothing can go missing beside it.

**Price.** About 11 MB before anything happens. A browser cannot keep the libraries when only the code changes.

**Thought again** in 1.2.0, when the page was to go on a public website: see the next part. The one file stays, as the edition to keep.

## A second edition for websites

**Why.** 11 MB before anything happens is too much for a first visit, on a phone most of all, and search engines rank slow pages lower. Now 200 KB are enough to start.

**Price.** A second build, a service worker, and configurations for servers, all of which can go wrong in ways that one file cannot. The tests open the website with the real headers, and every other test can run against it too.

**What was not done:** a page of its own for every pair of formats, as many converters have. Hundreds of nearly equal pages are made for search engines, not for people. The planner gives each pair an address instead, such as `#pdf-to-docx`.

**Think again** if people search for a few conversions so often that real guides for them would help.

## MIT licence, and who made it

**Why.** Everybody may use it, also at work and in other programs. Most of the libraries have the same licence.

Vinayak Patel holds the copyright. Claude, the AI that wrote most of the code with him, is named as a developer, but an AI cannot hold a copyright. How far the law protects code that an AI wrote is open in many countries; with a licence this generous, little depends on it.

## Made for pages opened from disk

**Why.** A saved page that does not work after a double click would be a disappointment, and people would not know why.

**Price.** No modules, no `fetch`, no worker files. Workers are made from text at run time, and WebAssembly is passed to them by message. This took more effort than anything else outside the PDF reader.

**Think again** never, as long as “one file” holds.

## No network at all

**Why.** “Your files stay on your device” is the main reason to use this page instead of a website. A promise that the browser enforces is worth more than one in a text.

**Price.** Languages for scans have to be dropped on the page by hand. Nobody learns which errors people meet, unless they report them.

**One exception** since 1.1.0: pictures that a document names on the web, because people asked for them. It is off until somebody clicks, for the named sites only, and for one time. [Security](security.md#the-one-exception-pictures-from-the-web) describes it.

**Think again** only for something that people ask for loudly, and then with a switch that is off at first.

## Diagrams and coloured code inside the page

**Why.** Many Markdown files are written for GitHub, which draws Mermaid diagrams and colours code. Without them, a PDF looks unfinished.

**Price.** Mermaid is the largest single library and adds 1.2 MB. It is only unpacked when a document has a diagram.

**Think again** when the page comes near the 16 MiB that Claude’s viewer accepts.

## Shared models instead of pairs

**Why.** 45 formats to open and 32 to save would be more than 1,000 converters. With shared models it is one reader or writer for each format. A better reader improves every conversion that starts from it.

**Price.** What the models cannot hold is lost, even between similar formats. A Word file that becomes OpenDocument loses its headers, although both formats have them. The models grow when many people miss the same thing.

**Think again** for single pairs where the loss hurts, with a direct path beside the general one.

## Own readers and writers for documents

**Why.** Pandoc and LibreOffice exist as WebAssembly, but are too large: Pandoc alone takes 16 MB compressed, more than the whole page may have, and LibreOffice about ten times that. The usual libraries that read Word files in JavaScript aim at HTML, and drop what it has no place for, such as formulas, list numbers and page breaks. With code of its own, the project decides what is kept, and can say exactly what is not.

**Price.** Much code, and every oddity of every format has to be found and handled here. The test files and snapshots exist because of this.

Where a library does the job well, it is used: PDF.js, SheetJS, SQLite, Tesseract and others.

**Excel files are written here as well**, although SheetJS could do it. Its free version cannot style cells or freeze the header row.

**Think again** when one of the large programs becomes small enough, or for a format that takes more care than it is worth.

## A PDF writer of its own

**Why.** Browsers cannot save a PDF without the print dialog. The usual libraries place text at positions, but do not lay out documents. What was wanted: real text in embedded fonts, tables that continue on the next page with their header, links, bookmarks, footnotes, and tags for screen readers.

**Price.** Nearly 2,000 lines that have to know about fonts, line breaking and the PDF format.

**Think again** when browsers offer a way to print into a file.

## PDFs become text, not a picture of the page

**Why.** Two ways lead from PDF to Word. One copies the look with hundreds of text boxes, and nobody can work with the result. The other rebuilds paragraphs, lists and tables. People who convert a PDF to Word want to change the text.

**Price.** The result looks different from the original, and complicated tables can go wrong. The page says so beforehand. For the exact look, there are pictures of the pages and the searchable PDF.

**Think again** if people ask for both. The look would be a second way, not a replacement.

## One shared scope instead of modules

**Why.** Pages opened from disk cannot load modules. A bundler would solve this, but the built page would then hold changed code. Now it holds the source as it was written, with its comments: anybody can read it in the browser, and errors point to lines that exist. Tests and the console can call every function directly.

**Price.** Names must be unique across all files. An editor cannot see which file needs which. Nothing but discipline keeps the layers apart, together with the rule that files only use what comes before them.

**Think again** when several people work on the code at the same time. The way there: turn the files into modules one by one, from the bottom up, bundle them with esbuild, which is already used for the engines, and let the tests reach functions through one object made for them.

## JavaScript without types and frameworks

**Why.** The interface has one screen. A framework would add size and a second way of thinking, and would age faster than the page. Without types there is no step between the source and the page.

**Price.** Mistakes that a type checker would find show up in the tests, or later. The models are described in text, not in code.

**Think again** together with modules. Types can be added as comments (JSDoc) and checked by TypeScript without changing how the page is built. `jsconfig.json` has the switch, `checkJs`.

## One conversion at a time

**Why.** The engines need much memory, and phones have little. Most conversions take less than a second. Scans are the exception, and there up to three pages are read side by side within one conversion.

**Price.** With fifty files, only one processor core is busy.

**Think again** if people often convert many large files.

## English for scans, and other languages by hand

**Why.** Each language adds 1 to 4 MB, and no choice of languages suits everybody. The fast English data is a good compromise between size and quality.

**Price.** People with documents in other languages have to find and drop a file.

**Think again** if most people who use the page need a certain language. [Development](development.md#build-in-another-language-for-scans) shows how to build one in.

## The built page is part of the repository

**Why.** People who want to use the page should be able to download it without installing Node.js. The checks make sure that it matches the source.

**Price.** Conflicts in `dist` when branches are merged, which are solved by building again. Git has to store the changes in a large file; since it stores differences, a normal build adds a few kilobytes.

**Think again** if releases become the only way people get the page. `dist` can then go into `.gitignore`.

## No video and audio

**Why.** They need an engine such as FFmpeg, whose WebAssembly takes about 30 MB. Even compressed, the page would be more than twice as large, and most phones would not have the memory for it. Programs for this exist everywhere.

**Think again** never for this page. A second page could do it.
