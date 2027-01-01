/** Markdown: every usual way to name a picture finds it, and what people write beyond plain Markdown comes through. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { unzipSync } from 'fflate';
import { convert, convertText, fixture, inPage, openPage } from './helpers.mjs';

let session;
let page;
before(async () => {
  session = await openPage();
  page = session.page;
});
after(async () => {
  await session.browser.close();
  assert.deepEqual(session.mistakes, []);
});

const picture = fs.readFileSync(fixture('circle.png'));
/** Opens a text and a picture from one folder, and says what became of them. */
const together = (markdown, file, home = 'a.md') =>
  page.evaluate(
    async ([markdown, file, home, base64]) => {
      const entry = (path, bytes) => ({ name: path.split('/').pop(), path, bytes });
      const list = await openFiles([entry(home, utf8(`# Title\n\n${markdown}\n`)), entry(file, b64ToBytes(base64))]);
      const text = list.find(s => s.fmt === 'md');
      const html = (await convert(text, 'html', {})).files[0].text;
      const pdf = latin1((await convert(text, 'pdf', {})).files[0].bytes);
      const word = Object.keys(unzip((await convert(text, 'docx', {})).files[0].bytes));
      return {
        listed: list.length,
        html: /<img src="data:image/.test(html),
        pdf: /\/Subtype ?\/Image/.test(pdf),
        word: word.some(name => name.startsWith('word/media/')),
        width: +/<img[^>]* width="(\d+)"/.exec(html)?.[1],
        body: /<body>([\s\S]*)<\/body>/.exec(html)[1],
      };
    },
    [markdown, file, home, picture.toString('base64')],
  );

describe('pictures beside the text', () => {
  const ways = {
    'the same folder': ['![a](pic.png)', 'pic.png'],
    'a folder below': ['![a](./images/pic.png)', 'images/pic.png'],
    'a folder that was not chosen with it': ['![a](images/pic.png)', 'pic.png'],
    'a folder above': ['![a](../assets/pic.png)', 'assets/pic.png', 'docs/a.md'],
    'the top of a website': ['![a](/static/pic.png)', 'static/pic.png', 'docs/a.md'],
    'a title': ['![a](pic.png "A title")', 'pic.png'],
    'spaces as %20': ['![a](my%20pic.png)', 'my pic.png'],
    'spaces as they are': ['![a](my pic.png)', 'my pic.png'],
    brackets: ['![a](<pic (1).png>)', 'pic (1).png'],
    'brackets and spaces as they are': ['![a](pic (1).png)', 'pic (1).png'],
    'folders in the way of Windows': ['![a](images\\pic.png)', 'images/pic.png'],
    'a full path on Windows': ['![a](C:\\Users\\me\\Pictures\\pic.png)', 'pic.png'],
    'an address of a file': ['![a](file:///C:/Users/me/pic.png)', 'pic.png'],
    'other capitals': ['![a](Images/Pic.PNG)', 'images/pic.png'],
    'accents from a Mac': ['![a](für.png)', 'fu\u0308r.png'],
    'a reference': ['![a][p]\n\n[p]: images/pic.png', 'images/pic.png'],
    HTML: ['<p align="center"><img src="images/pic.png"></p>', 'images/pic.png'],
    Obsidian: ['![[pic.png]]', 'attachments/pic.png', 'notes/a.md'],
    'a question mark': ['![a](pic.png?raw=true)', 'pic.png'],
    'a link around it': ['[![a](pic.png)](https://example.org)', 'pic.png'],
    'a table': ['| A |\n| - |\n| ![a](pic.png) |', 'pic.png'],
    'an address on GitHub': ['![a](https://github.com/u/r/blob/main/pic.png?raw=true)', 'pic.png'],
  };
  for (const [name, [markdown, file, home]] of Object.entries(ways))
    test(name, async () => {
      const { listed, html, pdf, word } = await together(markdown, file, home);
      assert.deepEqual({ listed, html, pdf, word }, { listed: 1, html: true, pdf: true, word: true });
    });
  const sizes = {
    '![[pic.png|120]]': 120,
    '![a](pic.png =120x)': 120,
    '![a](pic.png){width=120}': 120,
    '![a](pic.png){width=50%}': 330,
    '<img src="pic.png" width="50%">': 330,
  };
  for (const [markdown, width] of Object.entries(sizes))
    test(`the size in ${markdown}`, async () => {
      const made = await together(markdown, 'pic.png');
      assert.equal(made.width, width);
      assert.doesNotMatch(made.body, /[{}]/);
    });
  test('of two pictures with one name, the one in the named folder is used', async () => {
    const names = await page.evaluate(() => {
      const beside = new Beside();
      beside.add('x/one/pic.png', 'one');
      beside.add('x/two/pic.png', 'two');
      return ['one/pic.png', 'two/pic.png', '../two/pic.png', 'x/one/pic.png'].map(ref => beside.find('a.md', ref));
    });
    assert.deepEqual(names, ['one', 'two', 'two', 'one']);
  });
  test('a picture that the text does not name stays in the list', async () => {
    assert.equal((await together('![a](banana.png), then a.png in a sentence.', 'a.png')).listed, 2);
  });
  test('the result says which pictures are not in it', async () => {
    const notes = await inPage(
      page,
      { name: 'a.md', data: '![a](one.png) ![b](https://example.org/two.png)' },
      async source => (await source.inspect(), (await convert(source, 'pdf', {})).notes),
    );
    assert.deepEqual(notes, ['2 pictures are not in the result: one.png and two.png.']);
  });
  test('a picture in a narrow cell is made to fit in OpenDocument', async () => {
    const wide = `data:image/png;base64,${picture.toString('base64')}`;
    const [made] = await convert(
      page,
      { name: 'a.md', data: `| A | B |\n| - | - |\n| ${'long words '.repeat(20)} | <img src="${wide}" width="600"> |` },
      'odt',
    );
    const xml = new TextDecoder().decode(unzipSync(made.bytes)['content.xml']);
    const column = Math.min(...[...xml.matchAll(/column-width="([\d.]+)cm"/g)].map(m => +m[1]));
    assert.ok(+/svg:width="([\d.]+)cm"/.exec(xml)[1] <= column);
  });
});

describe('more than plain Markdown', () => {
  const html = async (markdown, options) =>
    (await convertText(page, { name: 'a.md', data: markdown }, 'html', { htmlStyle: 'bare', ...options })).trim();
  const same = {
    'emoji names, but not in code': [':ship: and :no_such_thing: and `:ship:`', '<p>🚢 and :no_such_thing: and <code>:ship:</code></p>'],
    'page links of Obsidian': ['See [[Timetable|the times]] and [[Fares]].', '<p>See the times and Fares.</p>'],
    'a name for a heading': ['# One {#first}\n\n[Back](#first)', '<h1 id="one">One</h1>\n<p><a href="#one">Back</a></p>'],
    'code that holds braces': ['Use `{x}` and {y}.', '<p>Use <code>{x}</code> and {y}.</p>'],
  };
  for (const [name, [markdown, expected]] of Object.entries(same)) test(name, async () => assert.equal(await html(markdown), expected));

  test('a table of contents links to the headings', async () => {
    assert.equal(
      await html('# Title\n\n[TOC]\n\n## One\n\n### Inner\n\n## Two\n\n## Two'),
      '<h1 id="title">Title</h1>\n<ul>\n<li><a href="#one">One</a>\n<ul>\n<li><a href="#inner">Inner</a></li>\n</ul></li>\n<li><a href="#two">Two</a></li>\n<li><a href="#two-1">Two</a></li>\n</ul>\n<h2 id="one">One</h2>\n<h3 id="inner">Inner</h3>\n<h2 id="two">Two</h2>\n<h2 id="two-1">Two</h2>',
    );
  });
  for (const headings of ['### Deep\n\n# Top', 'No headings', '# Only'])
    test(`a table of contents for: ${headings.replace(/\s+/g, ' ')}`, async () =>
      assert.doesNotMatch(await html(`[[_TOC_]]\n\n${headings}`), /TOC/));
  test('definition lists, with and without blank lines', async () => {
    const made = await html('Pier\n: Where boats stop\n: A walk over water\n\nBuoy\n\n: A float\n\nAfter.');
    assert.match(made, /<strong>Pier<\/strong>: Where boats stop/);
    assert.match(made, /A walk over water/);
    assert.match(made, /<strong>Buoy<\/strong>: A float/);
    assert.match(made, /<p>After\.<\/p>$/);
  });
  const boxes = {
    GitHub: '> [!WARNING]\n> Mind the **gap**.',
    Obsidian: '> [!warning]- Warning\n> Mind the **gap**.',
    Docusaurus: ':::warning\nMind the **gap**.\n:::',
    MkDocs: '!!! warning\n    Mind the **gap**.',
  };
  for (const [name, markdown] of Object.entries(boxes))
    test(`call-outs as ${name} writes them`, async () => {
      assert.equal(
        await html(markdown),
        '<blockquote data-call="warning">\n<p><strong>Warning</strong></p>\n<p>Mind the <strong>gap</strong>.</p>\n</blockquote>',
      );
      assert.equal(await convertText(page, { name: 'a.md', data: markdown }, 'md'), '> [!WARNING]\n> Mind the **gap**.\n');
    });
  test('formulas in a math block', async () => {
    assert.match(await html('```math\nx^2\n```'), /^<math display="block"/);
    assert.match(await html('Inline $`x^2`$ here'), /<math[\s\S]*<\/math> here/);
  });
  test('page breaks', async () => {
    for (const mark of ['\\newpage', '<!-- pagebreak -->', '<div style="page-break-after: always"></div>'])
      assert.match(await html(`One\n\n${mark}\n\nTwo`), /One<\/p>\n<hr class="page">\n<p>Two/, mark);
  });
  test('code gets colours, and its text stays the same', async () => {
    const code = 'const a = `${b} <c>`; // why\n\n\treturn 1;';
    const made = await html(`\`\`\`js\n${code}\n\`\`\``, { htmlStyle: 'page' });
    assert.match(made, /<span style="color:#cf222e">const<\/span>/);
    const text = await page.evaluate(h => new DOMParser().parseFromString(h, 'text/html').querySelector('pre').textContent, made);
    assert.equal(text, code);
    assert.equal(await convertText(page, { name: 'a.md', data: `\`\`\`js\n${code}\n\`\`\`` }, 'md'), `\`\`\`js\n${code}\n\`\`\`\n`);
  });
  test('diagrams are drawn, and stay text in Markdown', async () => {
    const data = '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n';
    const made = await html(data);
    assert.match(made, /^<p[^>]*><img src="data:image\/svg\+xml[^"]+" alt="Diagram" width="\d+" height="\d+"><\/p>$/);
    assert.equal(await convertText(page, { name: 'a.md', data }, 'md'), data);
    // the boxes have their colours, and are not plain black
    const [dark, tinted] = await inPage(page, { name: 'a.md', data }, async source => {
      const { drawing } = (await source.doc()).blocks[0];
      const c = await toCanvas(drawing.bytes, drawing.mime, { background: '#fff' });
      const { data: px } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      const share = [0, 0];
      for (let i = 0; i < px.length; i += 4) {
        if (px[i] + px[i + 1] + px[i + 2] < 200) share[0]++;
        if (px[i + 2] > px[i] + 8) share[1]++;
      }
      return share.map(n => n / (px.length / 4));
    });
    assert.ok(dark < 0.15 && tinted > 0.15, `dark ${dark}, tinted ${tinted}`);
  });
  test('a diagram with a mistake stays text, with a note', async () => {
    const [text, notes] = await inPage(page, { name: 'a.md', data: '```mermaid\nflowchart LR\n  A[ -->\n```\n' }, async source => {
      await source.inspect();
      const made = await convert(source, 'html', { htmlStyle: 'bare' });
      return [made.files[0].text, made.notes];
    });
    assert.match(text, /<pre><code class="language-mermaid">/);
    assert.match(notes[0], /^1 diagram could not be drawn and stays as text\. /);
  });
  test('a heading cell that reaches into the body of a table keeps its height on a web page', async () => {
    const made = await html('<table><tr><th rowspan="2">R</th><th>A</th></tr><tr><td>B</td></tr></table>');
    assert.match(made, /<th scope="col" rowspan="2">R<\/th>/);
    assert.doesNotMatch(made, /<thead>/);
  });
});
