# Security and privacy

What protects people and their files, how to check it, and where the protection ends. To report a weakness, see [SECURITY.md](../SECURITY.md).

- [The promise](#the-promise)
- [How it is enforced](#how-it-is-enforced)
- [How to check it](#how-to-check-it)
- [Files from strangers](#files-from-strangers)
- [What the results contain](#what-the-results-contain)
- [What is stored](#what-is-stored)
- [Where the protection ends](#where-the-protection-ends)
- [The supply chain](#the-supply-chain)
- [Rules for changes](#rules-for-changes)

## The promise

**The files that people open, and everything read from them, stay on their device.** There is no server that could receive them, no account, no statistics, and no error reports.

## How it is enforced

The first script in the page sets a [content security policy](https://developer.mozilla.org/docs/Web/HTTP/Guides/CSP), before anything else runs. From then on, the browser itself refuses every request:

```text
default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:;
style-src 'unsafe-inline'; img-src blob: data:; font-src data:; form-action 'none'; base-uri 'none'
```

| Part                                    | Means                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `default-src 'none'`                    | Everything that is not allowed below is forbidden, such as requests, frames from elsewhere, video, and connections |
| `script-src`                            | Only code that is in the page itself, or that the page made from its own contents (`blob:`). `eval` is forbidden   |
| `worker-src blob:`                      | Background workers, also made from the page’s own contents. They inherit the policy                                |
| `style-src`, `font-src`, `img-src`      | Only what is in the page or was made by it                                                                         |
| `form-action 'none'`, `base-uri 'none'` | No form can be sent anywhere, and nothing can change where addresses lead                                          |

So even a mistake in the program, or a malicious library, could not send a file through these channels.

### On a website

The website edition loads its engines from its own address, so `connect-src` is `'self'` there instead of nothing. That is the whole difference, and it means: a file cannot go to anybody else. To its own server, the page only ever sends requests for its own files, without any content. Your browser’s network list shows them, `test/site.test.mjs` checks them, and the server configurations refuse everything but reading.

On the other hand, a server can send rules that a page cannot give itself:

| Header                                                       | Against                                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy` with checksums                     | scripts that somebody slips into the page: only the two that belong there run, and the page’s own files |
| `frame-ancestors 'none'`, `X-Frame-Options`                  | other websites that show the page inside themselves, to trick people into clicking                      |
| `Strict-Transport-Security`                                  | connections without encryption                                                                          |
| `X-Content-Type-Options`                                     | files that a browser takes for something else                                                           |
| `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` | other websites that hold on to the window or use the files                                              |
| `Permissions-Policy`                                         | camera, microphone, location: the page never asks, and cannot                                           |
| `Referrer-Policy`                                            | telling other websites where somebody came from                                                         |

The checksums also stand in the page itself, for servers that cannot send headers. Each engine is compared with its checksum before it is used, so a changed one is refused.

One header is wider than it looks: `connect-src 'self' https:`. It has to leave room for [pictures from the web](#the-one-exception-pictures-from-the-web), because a page can only narrow what the server allows. The first script in the page narrows it at once.

### The one exception: pictures from the web

A Markdown file or web page can name pictures on websites. The page never loads them by itself. It names the sites and offers a button. After a click on it:

1. The page puts the open files into the browser’s own storage and reloads, because a policy cannot be relaxed while a page is open.
2. The first script adds `connect-src` with the sites of these pictures, and nothing else. It deletes the list at once, so the permission is good for one time.
3. The page takes the files out of the storage again and fetches the pictures, without cookies and without saying where the request comes from.
4. It adds a second policy with `connect-src 'none'`. Policies add up, so from then on nothing can be fetched again.

The sites learn the internet address of the person and which pictures were asked for, as with any web page. While the pictures are being fetched, the promise above rests on the code for these sites, not on the browser. If that is too much for your use, remove `loadFromWeb` and the lines about `sites` in `page.html`.

In Claude’s artifact viewer, the viewer’s own policy applies instead. It does not allow requests to other servers either.

## How to check it

- **Without any knowledge:** open the page, disconnect from the internet, convert something.
- **In the browser:** press F12, choose “Network”, and convert something. On a website, the page itself is the only entry. Scripts and workers that the page makes from its own contents appear with addresses that begin with `blob:`; they never leave the browser.
- **In the code:** the policy stands at the top of [`src/page.html`](../src/page.html).
- **Against attacks:** `test/adversarial.test.mjs` plays somebody who means harm. [Testing](testing.md#hostile-files) lists the attacks.
- **Automatically:** `test/privacy.test.mjs` starts a server and tries to reach it from the page in 17 ways, in three browsers. The same attempts are made from a page without the policy, to be sure that the test would notice them. Then it converts files and checks that the server heard nothing.
- **Whether the page is what the source says:** `npm ci`, then `npm run build -- --check`. This builds everything anew and compares it with `dist/interchange.html`.

## Files from strangers

A converter opens files that nobody has checked. These measures keep a harmful one from doing harm:

| Danger                                                                 | What the page does                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scripts in drawings (SVG)                                              | They never run here, and `safeSvg` takes them out, so that they do not travel on in a result either                                                                                                                                 |
| Numbers that ask for endless memory, such as a cell in row 999,999,999 | Counts from files are limited to what the format allows. Whatever else takes too long is ended, with an explanation                                                                                                                 |
| Files nested without end                                               | The browser’s error becomes a sentence. Style sheets that would crash Chromium are emptied before it sees them                                                                                                                      |
| References that multiply (“billion laughs”)                            | In YAML and SVG they are counted before anything is built. XML is left to the browser, which has its own limit                                                                                                                      |
| Names such as `__proto__`                                              | Objects that are filled from a file have no prototype, or get such names as ordinary entries                                                                                                                                        |
| File names that deceive                                                | Folders, control characters and signs that turn the direction of writing are taken out                                                                                                                                              |
| Scripts in web pages, email and e-books                                | HTML is parsed without being shown, so nothing in it runs. Only text, structure and pictures are taken out                                                                                                                          |
| A preview that does something                                          | Previews of web pages are shown in a frame with `sandbox` and a policy of its own: no scripts, no requests                                                                                                                          |
| Names and texts that contain markup                                    | Text enters the page only as text: `h` in `70-app.js` never takes markup. Formulas and slides in previews are markup that the page wrote itself, and `harmless` still takes event handlers and links out of it                      |
| Links such as `javascript:…`                                           | They are removed when a file is read                                                                                                                                                                                                |
| Pictures that report who opens them                                    | Pictures on other servers are not loaded, neither in the preview nor for the result, unless the person asks for it                                                                                                                  |
| Archives that unpack to enormous sizes                                 | Refused above 2 GB, before unpacking                                                                                                                                                                                                |
| Files that keep a reader busy forever                                  | Heavy libraries run in workers, and “Stop” ends them, as does taking the file off the list. A PDF whose first pages take more than 30 seconds is given up. Absurd numbers, such as a cell that spans a million columns, are limited |
| Diagrams made to be enormous                                           | Mermaid runs with its strict setting and refuses more than 50,000 characters or 500 connections. Its drawing is only used as a picture                                                                                              |
| Macros                                                                 | Never read and never written                                                                                                                                                                                                        |
| Weaknesses in a library that is written in C                           | PDF decoders, HEIC, SQLite and Tesseract run as WebAssembly, which cannot reach anything outside its own memory, and in a worker that may not connect                                                                               |

## What the results contain

- Results contain no scripts and no macros.
- Links go where the source’s links went. Look at them before you click, as in any file.
- **CSV:** Excel treats a text that starts with `=`, `@` or the like as a formula. The converter does not change such texts by itself, because they may be meant that way, but it says how many there are. “Stop texts from running as formulas” in the settings puts an apostrophe in front of them. In Excel files, text stays text anyway.
- **Hidden things that travel along:** title and author of a document, speaker notes (they can be switched off), and the camera details of a JPG photo that is placed in a document. Text marked as deleted, comments and hidden slides are left out, and hidden sheets too, except in other spreadsheet formats.
- PDFs made from PDFs are set again. What was only covered with a black box in the source is readable text in the result, because it was readable in the source as well.

## What is stored

One entry in the browser’s local storage, `interchange.settings`, with preferences such as the page size. No file, no file name, no password. “Clear browsing data” removes it.

On a website, the browser also keeps copies of the page and its engines, so that it works offline. They are the same for everybody and say nothing about you.

Files are stored only for the moment of the reload described above, in the browser’s database `interchange`, and are taken out again right afterwards.

Passwords for PDFs are kept in memory while the file is in the list.

## Where the protection ends

- **The policy covers requests, not navigation.** A person who clicks a link in the page leaves it, as everywhere. The page never opens an address by itself.
- **WebRTC** is not covered by such policies in every browser. The page does not use it.
- **Browser extensions** can read every page that the person allows them to read. A private window without extensions helps.
- **Whoever changes the file can change the policy.** Get the page from a place you trust, or build it yourself.
- **The device itself.** Downloads lie in the downloads folder like all others.

## The supply chain

- All libraries have exact versions, and `package-lock.json` holds a checksum for each. `npm ci` refuses anything else.
- Only what `scripts/engines.mjs` names gets into the page. The tools for building and testing do not.
- GitHub’s checks rebuild the page from the source on every change and compare it with the one in `dist`. Nobody can change the page without its source.
- The workflows only use actions made by GitHub. They run with the right to read, except for the two that publish releases and the website.

## Rules for changes

- Never add an address to the policy, or anything that loads from elsewhere. That includes fonts, statistics and advertising.
- Every new reader gets its hostile files in `test/adversarial.test.mjs`. A number, a name or an address from a file is never trusted.
- Never put text from a file into the page with `innerHTML`.
- A new library must work without `eval` and without loading anything. The privacy tests show whether it does.
- New messages must not contain more of a file than necessary, because people paste them into public issues.
