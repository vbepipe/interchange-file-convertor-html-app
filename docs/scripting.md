# Scripting

The converter can be used without its buttons: from the browser’s console, from a script that drives a browser, or from your own page. Everything goes through one global object, `Interchange`.

- [The four functions](#the-four-functions)
- [Names of formats and settings](#names-of-formats-and-settings)
- [Mistakes](#mistakes)
- [In the console](#in-the-console)
- [From Node.js](#from-nodejs)
- [In your own page](#in-your-own-page)

## The four functions

### `Interchange.convert(files, target, options)`

Converts one file, or each file of a list. Resolves to a [`File`](https://developer.mozilla.org/docs/Web/API/File), or to a list of them when the conversion makes more than one.

```js
const word = await Interchange.convert(file, 'docx');
const pages = await Interchange.convert(file, 'jpg', { pages: '1-3', dpi: '200' });
const report = await Interchange.convert([first, second], 'pdf', { join: true });
```

| Argument  | Is                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| `files`   | a `File`, or a list of them. A `Blob` works too; the result is then named `file`                                          |
| `target`  | the name of a format, such as `'docx'`                                                                                    |
| `options` | settings by their names, all optional. `join: true` makes one file out of several. Settings that do not apply are ignored |

What makes more than one file: a workbook with several sheets as CSV, a PDF with several pages as pictures, Markdown with pictures. The pictures then have names such as `images/image-01.png`.

### `Interchange.targets(file)`

Resolves to the names of the formats that this file can become, the most useful first.

```js
await Interchange.targets(new File(['a,b\n1,2\n'], 'table.csv')); // ['xlsx', 'json', 'pdf', 'md', …]
```

### `Interchange.formats()`

Returns every format as `{ id, name, extensions, opens, saves }`.

```js
Interchange.formats()
  .filter(f => f.saves)
  .map(f => f.id);
```

### `Interchange.version`

The version, such as `'1.2.0'`.

## Names of formats and settings

- [Conversions](conversions.md#names-of-the-targets) lists the names of all targets.
- [Formats and settings](formats.md) lists the settings, their choices, and what they start as.

Give values the way the tables show them. Most are text, also when they look like numbers: `{ dpi: '200' }`.

## Mistakes

`convert` and `targets` reject with an `Error`. When its `name` is `UserError`, the message is a sentence that can be shown to people. Its `code` is `'password'` for locked files and `'no-text'` for pictures without text. Anything else is a mistake in the program or in the call.

```js
try {
  await Interchange.convert(file, 'pdf');
} catch (error) {
  alert(error.name === 'UserError' ? error.message : 'Something went wrong.');
}
```

With a list, the first file that cannot be read stops the whole call.

The functions do not tell what was left out, as the page does. A PDF that is locked with a password can only be opened in the page.

## In the console

Open the page, press F12, choose “Console”, and paste:

```js
const pick = document.createElement('input');
pick.type = 'file';
pick.multiple = true;
pick.onchange = async () => {
  for (const file of [await Interchange.convert(pick.files, 'md')].flat()) {
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    link.click();
  }
};
pick.click();
```

This asks for files and saves each as Markdown.

## From Node.js

The converter needs a browser, so a script opens one with [Playwright](https://playwright.dev). This converts every Word file in a folder to PDF:

```js
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const folder = process.argv[2] || '.';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.resolve('interchange.html')).href);

for (const name of fs.readdirSync(folder).filter(n => n.endsWith('.docx'))) {
  const base64 = fs.readFileSync(path.join(folder, name)).toString('base64');
  const made = await page.evaluate(
    async ([name, base64]) => {
      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const file = await Interchange.convert(new File([bytes], name), 'pdf');
      const url = await new Promise(done => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsDataURL(file);
      });
      return { name: file.name, base64: url.split(',')[1] };
    },
    [name, base64],
  );
  fs.writeFileSync(path.join(folder, made.name), Buffer.from(made.base64, 'base64'));
  console.log(made.name);
}
await browser.close();
```

Save it as `convert.mjs` beside `interchange.html`, run `npm install playwright` and `npx playwright install chromium` once, then `node convert.mjs FOLDER`.

Pictures and PDFs with other scripts, such as Chinese, use the fonts of the computer that runs the browser. On a server without such fonts, install some first.

## In your own page

The page can run in an `<iframe>` of another page from the **same** address, for example when both lie on your server:

```html
<iframe id="converter" src="/interchange.html" hidden></iframe>
<script>
  async function toMarkdown(file) {
    const { Interchange, File } = document.getElementById('converter').contentWindow;
    const copy = new File([await file.arrayBuffer()], file.name);
    return (await Interchange.convert(copy, 'md', { images: 'none' })).text();
  }
</script>
```

Browsers do not allow this between different addresses, nor for pages opened from disk. There is no version of the converter as a library. The source has no modules, for [reasons](decisions.md#one-shared-scope-instead-of-modules) that would have to be weighed again.
