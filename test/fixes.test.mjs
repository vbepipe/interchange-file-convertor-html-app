/**
 * One small test for every mistake that was found and fixed, so that none comes back.
 * When you fix a bug, add its smallest example here first and watch it fail.
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { unzipSync, zipSync, strToU8 } from 'fflate';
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

const lines = (...list) => list.join('\r\n');
const toJson = async (name, data, options) => JSON.parse(await convertText(page, { name, data }, 'json', options));
/** Changes one part of a ZIP-based test file. */
const patch = (name, part, change) => {
  const parts = unzipSync(fs.readFileSync(fixture(name)));
  parts[part] = strToU8(change(Buffer.from(parts[part]).toString('utf8')));
  return { name, data: zipSync(parts) };
};
const docx = body => patch('report.docx', 'word/document.xml', xml => xml.replace(/<w:body>[\s\S]*<\/w:body>/, `<w:body>${body}</w:body>`));
const paragraph = text => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;

describe('contacts and calendars', () => {
  test('a phone number after an embedded photo is kept', async () => {
    const card = lines(
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Ana Ruiz',
      'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQ',
      ' AAAA',
      ' AA==',
      'TEL;TYPE=CELL:+34 600 111 222',
      'EMAIL:ana@example.com',
      'END:VCARD',
      '',
    );
    const [ana] = await toJson('ana.vcf', card);
    assert.equal(ana.Mobile, '+34 600 111 222');
    assert.equal(ana.Email, 'ana@example.com');
  });
  test('quoted-printable lines still continue', async () => {
    const card = lines(
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Jos=C3=A9=',
      ' Garc=C3=ADa',
      'TEL;CELL:123',
      'END:VCARD',
      '',
    );
    const [jose] = await toJson('jose.vcf', card);
    assert.match(jose.Name, /^José ?García$/);
    assert.equal(String(jose.Mobile), '123');
  });
  test('a calendar line that ends with "=" does not swallow the next one', async () => {
    const calendar = lines(
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Review',
      'DESCRIPTION:see https://example.org/?a=',
      'LOCATION:Room 4',
      'DTSTART:20260301T090000Z',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    );
    const [event] = await toJson('review.ics', calendar);
    assert.equal(event.Location, 'Room 4');
  });
});

describe('data', () => {
  test('long whole numbers keep every digit', async () => {
    const jsonl = '{"id": 1234567890123456789}\n{"id": 1234567890123456791}\n';
    assert.equal(
      await convertText(page, { name: 'ids.jsonl', data: jsonl }, 'csv'),
      'id\r\n1234567890123456789\r\n1234567890123456791\r\n',
    );
    assert.equal((await toJson('id.yaml', 'id: 1234567890123456789\n')).id, '1234567890123456789');
    assert.equal((await toJson('id.toml', 'id = 1234567890123456789\n')).id, '1234567890123456789');
  });
  test('YAML merges "<<" and keeps tabs inside text', async () => {
    const data = await toJson('merge.yaml', 'base: &b\n  x: 1\n  y: 2\nchild:\n  <<: *b\n  y: 3\nscript: |\n  all:\n  \tmake it\n');
    assert.deepEqual(data.child, { x: 1, y: 3 });
    assert.equal(data.script, 'all:\n\tmake it\n');
  });
  test('names that JavaScript itself uses are ordinary names', async () => {
    const xml = await toJson('race.xml', '<race><constructor>Ferrari</constructor><toString>x</toString></race>');
    assert.deepEqual(Object.values(xml)[0], { constructor: 'Ferrari', toString: 'x' });
    const csv = await toJson('names.csv', 'id,__proto__.x,a.b,constructor.name\n1,2,3,4\n5,6,7,8\n', { nested: true });
    assert.deepEqual(csv[0].a, { b: 3 });
    assert.equal(await page.evaluate(() => ({}).x), undefined, 'the prototype of all objects was changed');
  });
  test('dates after the year 9999 do not stop a conversion', async () => {
    const text = await page.evaluate(async () => {
      const book = mkBook([{ name: 'Far', rows: [['when'], [new Date(Date.UTC(12026, 0, 5))]], head: true }]);
      return (await writeXlsx(book)).length;
    });
    assert.ok(text > 1000);
  });
});

describe('spreadsheets', () => {
  const flat = (cells, styles = '') =>
    `<?xml version="1.0" encoding="UTF-8"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" office:mimetype="application/vnd.oasis.opendocument.spreadsheet"><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet><table:table table:name="One"><table:table-row>${cells}</table:table-row></table:table></office:spreadsheet></office:body></office:document>`;
  test('a number that is shown as a date is a date', async () => {
    const styles =
      '<number:date-style style:name="N1"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/></number:date-style><style:style style:name="ce1" style:family="table-cell" style:data-style-name="N1"/>';
    const cell =
      '<table:table-cell table:style-name="ce1" office:value-type="float" office:value="46027"><text:p>2026-01-05</text:p></table:table-cell>';
    const text = await convertText(page, { name: 'date.fods', data: flat(cell, styles) }, 'csv', { header: 'no' });
    assert.match(text, /2026-01-05/);
  });
  test('absurd repeats and spans do not freeze the page', { timeout: 30_000 }, async () => {
    const cell =
      '<table:table-cell office:value-type="string" table:number-columns-spanned="999999999" table:number-rows-spanned="999999999" table:number-columns-repeated="999999999"><text:p>x</text:p></table:table-cell>';
    assert.match(await convertText(page, { name: 'wide.fods', data: flat(cell) }, 'csv', { header: 'no' }), /x/);
  });
  test('decimal numbers from Apple Numbers have no rounding noise, and dates are right', async () => {
    const [first, , third] = JSON.parse(await convertText(page, 'orders.numbers', 'json', { sheet: '0' }));
    assert.equal(first.Date, '2026-01-05');
    assert.equal(third['Unit price'], 1250);
    assert.equal(JSON.parse(await convertText(page, 'orders.numbers', 'json', { sheet: '0' })).at(-1).Qty, 14);
  });
  test('long texts are kept whole, and cut only where Excel itself ends, with a note', async () => {
    const text = n => 'word '.repeat(n / 5);
    const csv = data => ({ name: 'long.csv', data: `a,b\n1,${data}\n` });
    for (const target of ['xlsx', 'xls', 'ods']) {
      const [made] = await convert(page, csv(text(1000)), target);
      const [record] = await toJson(made.name, made.bytes);
      assert.equal(record.b.trim(), text(1000).trim(), target);
    }
    const notes = await inPage(page, csv(text(40_000)), async source => {
      await source.inspect();
      return (await convert(source, 'xlsx')).notes;
    });
    assert.match(notes.join(), /1 cell held more than 32,767 characters/);
  });
  test('dates before 1900, which Excel cannot show, become text, and the first weeks of 1900 are right', async () => {
    const csv = 'name,born\nAda,1815-12-10\nErnst,1900-01-01\nGrace,1900-03-01\n';
    for (const target of ['xlsx', 'xls']) {
      const [made] = await convert(page, { name: 'born.csv', data: csv }, target);
      const { rows } = await inPage(page, { name: made.name, data: made.bytes }, async source => (await source.book()).sheets[0]);
      assert.equal(rows[1][1], '1815-12-10', target);
      assert.deepEqual(rows[2][1], new Date(Date.UTC(1900, 0, 1)), target);
    }
    const [{ bytes }] = await convert(page, { name: 'born.csv', data: csv }, 'xlsx');
    assert.match(Buffer.from(unzipSync(bytes)['xl/worksheets/sheet1.xml']).toString(), /<c r="B3"[^>]*><v>1<\/v><\/c>/); // as Excel counts
  });
  test('infinity stays visible in formats that have none', async () => {
    const data = 'a: .inf\nb: -.inf\n';
    assert.deepEqual(await toJson('limits.yaml', data), { a: 'Infinity', b: '-Infinity' });
    assert.equal(await convertText(page, { name: 'limits.yaml', data }, 'csv'), 'Key,Value\r\na,Infinity\r\nb,-Infinity\r\n');
  });
  test('more columns than SQLite can hold are refused with advice', async () => {
    const row = f => Array.from({ length: 2001 }, (_, i) => f(i)).join(',');
    await assert.rejects(
      convert(page, { name: 'wide.csv', data: `${row(i => `c${i}`)}\n${row(i => i)}\n` }, 'sqlite'),
      /2,001 columns.*can have 2,000/,
    );
  });
  test('more columns than a sheet can hold are refused with advice', async () => {
    const wide = Array.from({ length: 16_400 }, (_, i) => `c${i}`).join(',');
    await assert.rejects(convert(page, { name: 'wide.csv', data: `${wide}\n${wide}\n` }, 'xlsx'), /16,384 columns/);
  });
  test('more rows than a sheet can hold go on in a second sheet', async () => {
    const sheets = await page.evaluate(() =>
      withinLimits([{ name: 'Big', head: true, rows: [['n'], ...Array.from({ length: 25 }, (_, i) => [i])] }], 11).map(s => s.rows.length),
    );
    assert.deepEqual(sheets, [11, 11, 6]);
  });
});

describe('subtitles', () => {
  test('a table of subtitles becomes subtitles again', async () => {
    const plain = fs.readFileSync(fixture('subtitles.srt'), 'utf8').replace(/<\/?i>/g, '');
    for (const target of ['xlsx', 'csv', 'ods', 'json']) {
      const [table] = await convert(page, 'subtitles.srt', target);
      assert.equal(await convertText(page, { name: table.name, data: table.bytes }, 'srt'), plain, target);
    }
  });
  test('times can be seconds, and a wrong time is reported with its row', async () => {
    const table = rows => ({ name: 'lines.csv', data: `Start,End,Text\n${rows}\n` });
    assert.equal(
      await convertText(page, table('1.5,3,Hello\n4,5.25,Bye'), 'vtt'),
      'WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nHello\n\n00:00:04.000 --> 00:00:05.250\nBye\n',
    );
    await assert.rejects(convertText(page, table('1.5,3,Hello\n4,later,Bye'), 'srt'), /Row 3 has “later” where a time should be/);
  });
  test('other tables are not offered as subtitles', async () => {
    const targets = text => page.evaluate(text => Interchange.targets(new File([text], 'table.csv')), text);
    assert.ok((await targets('Start,End,Text\n00:00:01.000,00:00:02.000,Hi\n')).includes('srt'));
    assert.ok(!(await targets('From,To,Text\nAnn,Bob,Hi\n')).includes('srt'));
  });
});

describe('documents', () => {
  test('a wrong percent sign in a link does not stop a page', async () => {
    const text = await convertText(
      page,
      { name: 'sale.html', data: '<p>Now <a href="#100%">100%</a> off, <a href="https://example.org/%zz">here</a></p>' },
      'md',
    );
    assert.match(text, /100%/);
  });
  test('links that would run code are dropped', async () => {
    const text = await convertText(
      page,
      { name: 'bad.html', data: '<p><a href=" java\nscript:alert(1)">one</a> <a href="https://example.org">two</a></p>' },
      'html',
    );
    assert.doesNotMatch(text, /script:alert/i);
    assert.match(text, /https:\/\/example\.org/);
  });
  test('a language tag cannot break the markup of a book', async () => {
    const [book] = await convert(page, { name: 'odd.html', data: '<html lang="en&quot;<x>"><h1>One</h1><p>Text</p></html>' }, 'epub');
    const opf = Buffer.from(unzipSync(book.bytes)['OEBPS/content.opf']).toString();
    assert.match(opf, /<dc:language>en<\/dc:language>/);
  });
  test('a picture with a broken address does not stop Word or PDF', async () => {
    const data = '# Hi\n\n![a](http://[bad) ![b](https://exa mple/%.png)\n\ntext\n';
    for (const target of ['docx', 'pdf']) assert.equal((await convert(page, { name: 'pic.md', data }, target)).length, 1);
  });
  test('broken formulas are kept as text', async () => {
    const data = '<p>a <math><mfrac><mn>1</mn></mfrac><msup/></math> b</p>';
    assert.match(await convertText(page, { name: 'math.html', data }, 'md'), /a .* b/);
    assert.match(await convertText(page, { name: 'math.md', data: 'Root $\\sqrt[3$ end\n' }, 'html'), /end/);
  });
  test('tracked deletions are reported', async () => {
    const file = docx(
      `${paragraph('kept')}<w:p><w:del w:id="1" w:author="a"><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:t>stays</w:t></w:r></w:p>`,
    );
    const lost = await inPage(page, file, `async source => { await source.inspect(); return guidance(source, 'md').lost; }`);
    assert.ok(lost.includes('text marked as deleted'), lost.join());
  });
  test('absurd spans in a Word table do not freeze the page', { timeout: 30_000 }, async () => {
    const cell = `<w:tc><w:tcPr><w:gridSpan w:val="999999999"/></w:tcPr>${paragraph('x')}</w:tc>`;
    assert.match(
      await convertText(
        page,
        docx(`<w:tbl><w:tr><w:trPr><w:gridBefore w:val="999999999"/></w:trPr>${cell}</w:tr></w:tbl>${paragraph('end')}`),
        'md',
      ),
      /end/,
    );
  });
  test('merged cells in Rich Text do not move the cells after them', async () => {
    const rtf = String.raw`{\rtf1\ansi
\trowd\cellx1000\cellx2000\cellx3000 \pard\intbl a\cell b\cell c\cell\row
\trowd\cellx2000\cellx3000 \pard\intbl total\cell 6\cell\row
\trowd\clvmgf\cellx1000\cellx2000\cellx3000 \pard\intbl tall\cell d\cell e\cell\row
\trowd\clvmrg\cellx1000\cellx2000\cellx3000 \pard\intbl\cell f\cell g\cell\row
\pard after\par}`;
    const rows = await inPage(page, { name: 'table.rtf', data: rtf }, async source => tableRows((await source.doc()).blocks[0]));
    assert.deepEqual(rows, [
      ['a', 'b', 'c'],
      ['total', '', '6'],
      ['tall', 'd', 'e'],
      ['', 'f', 'g'],
    ]);
  });
  test('footnotes of old Word files and of saved web pages are kept', async () => {
    for (const name of ['report.doc', 'report.mht'])
      assert.match(await convertText(page, name, 'md'), /\[\^\d+\]: The \*Solvei\*, delivered 12 March\./, name);
  });
  test('links within a saved web page stay within the page', async () => {
    assert.match(await convertText(page, 'report.mht', 'md'), /\[Costs\]\(#costs-by-route\)/);
  });
  const sheet = '.menu{display:none}.strong{font-weight:700}';
  const news = '<nav class="menu">Menu</nav><p>The <span class="strong">north pier</span> opens.</p>';
  test('a saved web page follows its style sheets', async () => {
    const data = lines(
      'Snapshot-Content-Location: https://example.org/news.html',
      'Content-Type: multipart/related; type="text/html"; boundary="b"',
      '',
      '--b',
      'Content-Type: text/html',
      'Content-Location: https://example.org/news.html',
      '',
      `<link rel="stylesheet" href="cid:css-1@mhtml.blink">${news}`,
      '--b',
      'Content-Type: text/css',
      'Content-Location: cid:css-1@mhtml.blink',
      '',
      sheet,
      '--b--',
    );
    assert.equal(await convertText(page, { name: 'news.mht', data }, 'md'), 'The **north pier** opens.\n');
  });
  test('a web page is read with the style sheets beside it, except those for printing', async () => {
    const files = [
      {
        name: 'news.html',
        data: `<link rel="stylesheet" href="files/look.css"><link rel="stylesheet" media="print" href="files/print.css">${news}`,
      },
      { name: 'look.css', data: sheet },
      { name: 'print.css', data: 'p{display:none}' },
    ];
    const made = await convert(page, files, 'md');
    assert.deepEqual(
      made.map(f => [f.name, f.text]),
      [['news.md', 'The **north pier** opens.\n']],
    );
  });
  test('tables with more columns than Word can open are cut into several', async () => {
    const row = f => Array.from({ length: 150 }, (_, i) => f(i)).join(',');
    const { widest, texts, notes } = await inPage(
      page,
      { name: 'wide.csv', data: `${row(i => `c${i + 1}`)}\n${row(i => `v${i + 1}`)}\n` },
      async source => {
        await source.inspect();
        const { files, notes } = await convert(source, 'docx');
        const xml = parseXml(unzip(files[0].bytes)['word/document.xml']);
        const all = name => [...xml.getElementsByTagName('*')].filter(n => n.localName === name);
        return { widest: Math.max(...all('tr').map(tr => kids(tr, 'tc').length)), texts: all('t').map(t => t.textContent), notes };
      },
    );
    assert.equal(widest, 63);
    for (let i = 1; i <= 150; i++) assert.ok(texts.includes(`c${i}`) && texts.includes(`v${i}`), `column ${i}`);
    assert.match(notes.join(), /more than 63 columns/);
  });
  test('footnotes are kept in data and in sheets of text', async () => {
    const note = {
      name: 'note.md',
      data: '# Title\n\nFares rise[^a].\n\n- Except on Sundays[^b]\n\n[^a]: By 4%.\n[^b]: And on holidays.\n',
    };
    const { content, footnotes } = JSON.parse(await convertText(page, note, 'json'));
    assert.equal(content[1].text, 'Fares rise[1].');
    assert.deepEqual(content[2].items, ['Except on Sundays[2]']);
    assert.deepEqual(footnotes, [
      { number: 1, text: 'By 4%.' },
      { number: 2, text: 'And on holidays.' },
    ]);
    const rows = await inPage(page, note, async source => (await source.book({ scope: 'all' })).sheets[0].rows);
    assert.deepEqual(rows.at(-1), ['', 'Footnote', '[2] And on holidays.']);
  });
  test('footnotes on slides go to the speaker notes', async () => {
    const [slides] = await convert(page, 'report.md', 'pptx');
    const notes = Object.entries(unzipSync(slides.bytes)).filter(([name]) => /notesSlide\d+\.xml$/.test(name));
    assert.ok(notes.some(([, xml]) => /Solvei/.test(Buffer.from(xml).toString())));
  });
  test('TeX between dollar signs in an e-book is a formula', async () => {
    assert.match(await convertText(page, 'report.epub', 'html'), /<math[^>]*>[\s\S]*<mfrac>/);
  });
});

describe('PDF', () => {
  test('a page number between two columns does not mix them', async () => {
    const text = await convertText(page, 'article.pdf', 'md');
    assert.match(
      text,
      /so halving the shortfall removes three quarters of the delay\. Passengers seem to notice the variation more than the average/,
    );
    assert.match(text, /\*d\* = 1\.6 \*h\*<sup>2<\/sup> \+ 0\.4/);
  });
  test('merged cells of a tagged table are found', async () => {
    const html = await convertText(page, 'leaflet.pdf', 'html');
    assert.match(html, /<th[^>]*rowspan="2"[^>]*>Place/);
    assert.match(html, /<th[^>]*colspan="2"[^>]*>Hours/);
  });
  test('lines of Chinese, Japanese and Thai are joined without spaces', async () => {
    const [pdf] = await convert(page, 'languages.md', 'pdf');
    const text = await convertText(page, { name: 'languages.pdf', data: pdf.bytes }, 'txt');
    for (const words of ['确保每一行都能正确断开而不会超出页面边界', '「かぎ括弧」も使います', 'ในย่อหน้าที่ยาวกว่าความกว้างของหน้า'])
      assert.ok(text.includes(words), words);
  });
  test('coloured code on a shaded ground is text, not a drawing', async () => {
    const code = Array.from({ length: 12 }, (_, i) => `const berth${i} = [${i}, "two"]; // free`).join('\n');
    const [pdf] = await convert(page, { name: 'code.md', data: `\`\`\`js\n${code}\n\`\`\`\n` }, 'pdf');
    const text = await convertText(page, { name: 'code.pdf', data: pdf.bytes }, 'txt');
    assert.ok(text.includes('const berth11 = [11, "two"]; // free'), text);
  });
  test('a title that is repeated at the top of the next page is not taken for a page header', async () => {
    const [pdf] = await convert(
      page,
      {
        name: 'twice.md',
        data: '# Harbour review\n\nMara\n\n<div style="page-break-before: always"></div>\n\n# Harbour review\n\nText of the second page.\n',
      },
      'pdf',
    );
    const text = await convertText(page, { name: 'twice.pdf', data: pdf.bytes }, 'txt');
    assert.equal(text.match(/Harbour review/gi).length, 2, text);
  });
});

describe('long files', () => {
  const lines = n => 'A line that ends here.\n\n'.repeat(n);
  // this took more than a minute when every paragraph searched the whole rest of the text for formulas
  test('long Markdown opens in seconds', { timeout: 20_000 }, async () => {
    const text = await convertText(page, { name: 'long.md', data: lines(100_000) }, 'txt');
    assert.equal(text.split('A line').length - 1, 100_000);
  });
  test('a web page and a message with a very long body can be read', async () => {
    const html = `<html><body><div><div>${'<p>Row</p>'.repeat(150_000)}</div></div></body></html>`;
    assert.equal((await convertText(page, { name: 'long.html', data: html }, 'txt')).split('Row').length - 1, 150_000);
    const mail = `From: a@example.com\nTo: b@example.com\nSubject: Long\nContent-Type: text/plain\n\n${lines(150_000)}`;
    assert.equal((await convertText(page, { name: 'long.eml', data: mail }, 'txt')).split('A line').length - 1, 150_000);
  });
  test('tables that would make thousands of pages or slides are refused with advice', async () => {
    const csv = `a,b\n${'1,2\n'.repeat(70_000)}`;
    for (const target of ['pdf', 'pptx', 'png'])
      await assert.rejects(
        convert(page, { name: 'rows.csv', data: csv }, target),
        /This has 70,001 rows, which would make more than [\d,]+ (pages|slides)\. Choose Excel/,
        target,
      );
  });
});

describe('pictures', () => {
  test('a picture that is too large for the browser is made smaller, and the page says so', async () => {
    const other = await openPage();
    try {
      const result = await other.page.evaluate(async () => {
        const big = makeCanvas(5000, 4000);
        const x = big.getContext('2d');
        x.fillStyle = '#cc3333';
        x.fillRect(0, 0, 5000, 4000);
        const bytes = await canvasBytes(big, 'image/jpeg', 0.7);
        // from here on this browser behaves like Safari on an older iPhone, which draws nothing on large canvases
        const real = HTMLCanvasElement.prototype.getContext;
        const nothing = { get: (_, name) => (name === 'getImageData' ? (_x, _y, w, h) => new ImageData(w, h) : () => {}), set: () => true };
        HTMLCanvasElement.prototype.getContext = function (...kind) {
          return this.width * this.height > 2 ** 24 ? new Proxy({}, nothing) : real.apply(this, kind);
        };
        const [source] = await openFiles([{ name: 'photo.jpg', bytes }]);
        await source.inspect();
        const { files, notes } = await convert(source, 'png');
        const [red] = (await toCanvas(files[0].bytes, 'image/png')).getContext('2d').getImageData(10, 10, 1, 1).data;
        return { size: imageSize(files[0].bytes), red, notes };
      });
      assert.ok(result.red > 190, 'the picture is not blank');
      assert.ok(result.size.w * result.size.h <= 2 ** 24 && result.size.w > 4500, JSON.stringify(result.size));
      assert.match(result.notes.join(), /5,000 × 4,000 pixels, so it was made smaller/);
    } finally {
      await other.browser.close();
    }
  });
});

describe('the page itself', () => {
  test('pictures of a workbook follow the chosen sheet', async () => {
    const pages = await inPage(page, 'orders.xlsx', async source => {
      await source.inspect();
      const all = await convert(source, 'png', {});
      const one = await convert(source, 'png', { sheet: '1' });
      return [all.files.length, one.files.length];
    });
    assert.ok(pages[0] > pages[1] && pages[1] >= 1, pages.join());
  });
  test('a text that mentions the mark of PDF files is still a text', async () => {
    assert.match(
      await convertText(page, { name: 'notes.md', data: '# Notes\n\nA PDF starts with %PDF-1.7.\n' }, 'txt'),
      /starts with %PDF-1\.7/,
    );
  });
  test('an engine can be stopped and used again', { timeout: 120_000 }, async () => {
    const base64 = fs.readFileSync(fixture('scan.jpg')).toString('base64');
    const said = await page.evaluate(async base64 => {
      const said = [];
      for (const wait of [300, 1500, 0]) {
        const stop = new AbortController();
        const [source] = await openFiles([{ name: 'scan.jpg', bytes: b64ToBytes(base64) }]);
        await source.inspect();
        if (wait) setTimeout(() => stop.abort(), wait);
        try {
          said.push((await convert(source, 'txt', {}, { signal: stop.signal })).files[0].text.includes('Harbour ferry') ? 'read' : 'wrong');
        } catch (error) {
          said.push(error.name);
        }
      }
      return said;
    }, base64);
    assert.equal(said.at(-1), 'read', said.join());
    assert.ok(
      said.every(x => x === 'read' || x === 'AbortError'),
      said.join(),
    );
  });
  test('one unreadable file does not stop the others', async () => {
    const names = await page.evaluate(async () => {
      const errors = [];
      const sources = await openFiles(
        [
          { name: 'broken.docx', bytes: utf8('PK\x03\x04 nothing') },
          { name: 'fine.csv', bytes: utf8('a,b\n1,2\n') },
        ],
        { onError: name => errors.push(name) },
      );
      return { read: sources.map(s => s.name), errors };
    });
    assert.ok(names.read.includes('fine.csv'), JSON.stringify(names));
  });
  test('an archive that unpacks to more than 2 GB is refused before it fills the memory', { timeout: 30_000 }, async () => {
    const zip = Buffer.from(zipSync({ 'big.txt': new Uint8Array(1000) }));
    const at = zip.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1'));
    zip.writeUInt32LE(0xf0000000, at + 24); // the size that the archive claims
    await assert.rejects(convert(page, { name: 'bomb.zip', data: zip }, 'txt'), /2 GB|too large|damaged|could not/i);
  });
});
