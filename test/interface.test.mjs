/** The interface, used the way a person uses it: choosing files, clicking stops, changing settings, saving. */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { unzipSync } from 'fflate';
import { BROWSER, fixture, openPage } from './helpers.mjs';

let session;
let page;
before(async () => {
  session = await openPage();
  page = session.page;
  // Safari and Firefox decide about the clipboard by themselves
  if (BROWSER === 'chromium') await session.context.grantPermissions(['clipboard-read', 'clipboard-write']);
});
after(async () => {
  await session.browser.close();
  assert.deepEqual(session.mistakes, []);
});
const startOver = async () => {
  if (await page.locator('#desk').isVisible()) await page.click('#clear');
};
afterEach(startOver);

/** Waits until nothing is being read or converted. */
const settled = async () => {
  await page.waitForTimeout(60);
  await page.waitForFunction(
    () =>
      app.files.every(f => f.state !== 'reading' && !['run', 'wait'].includes(f.job?.state)) &&
      !['run', 'wait'].includes(app.joint?.job?.state),
    undefined,
    { timeout: 120_000 },
  );
  await page.waitForTimeout(60);
};
const pick = async (...files) => {
  const button = (await page.locator('#desk').isVisible()) ? '#add' : '#choose';
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]);
  await picker.setFiles(
    files.map(f => {
      const { name, data } = typeof f === 'string' ? { name: f, data: fs.readFileSync(fixture(f)) } : f;
      return { name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) };
    }),
  );
};
const choose = async (...files) => {
  await pick(...files);
  await settled();
};
const convertTo = async target => {
  await page.click(`#t-${target}`);
  await settled();
};
const save = async () => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  return { name: download.suggestedFilename(), data: fs.readFileSync(await download.path()) };
};
const openSettings = async () => {
  if (!(await page.evaluate(() => document.querySelector('#settings details').open))) await page.click('#settings summary');
};
const files = () =>
  page.evaluate(() => app.files.map(f => ({ name: f.name, state: f.state, job: f.job?.state, error: f.error || f.job?.error })));
const resultText = () => page.evaluate(() => app.files[0].job.result.files[0].text);
const words = selector => page.locator(selector).innerText();
/** Sends a paste or drop to the page with text, HTML or files in it. */
const send = async (event, { text, html, items = [] }) => {
  await page.evaluate(
    ({ event, text, html, items }) => {
      const data = new DataTransfer();
      if (text) data.setData('text/plain', text);
      if (html) data.setData('text/html', html);
      for (const i of items) data.items.add(new File([Uint8Array.from(atob(i.base64), c => c.charCodeAt(0))], i.name));
      const init = { bubbles: true, cancelable: true };
      const paste = event === 'paste';
      const e = paste ? new ClipboardEvent(event, { ...init, clipboardData: data }) : new DragEvent(event, { ...init, dataTransfer: data });
      // Firefox makes such an event with an empty clipboard
      if (paste && !e.clipboardData?.types.length) Object.defineProperty(e, 'clipboardData', { value: data });
      dispatchEvent(e);
    },
    { event, text, html, items: items.map(i => ({ name: i.name, base64: Buffer.from(i.data).toString('base64') })) },
  );
  await page.waitForTimeout(200);
  await settled();
};

/**
 * A PDF with as many pages as wanted. With endless: true, PDF.js never comes to the end of its last page: the font there has a width
 * for the number 2 to the power of 53, which cannot be counted up.
 */
function makePdf(pages, { endless = false } = {}) {
  const each = make => Array.from({ length: pages }, (_, i) => make(i));
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Count ${pages}/Kids[${each(i => `${i + 8} 0 R`).join(' ')}]>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    '<</Type/Font/Subtype/Type0/BaseFont/Arial/Encoding/Identity-H/DescendantFonts[5 0 R]>>',
    `<</Type/Font/Subtype/CIDFontType2/BaseFont/Arial/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>
/DW 500/W[${2 ** 53} ${2 ** 53} 500]/FontDescriptor 6 0 R>>`,
    `<</Type/FontDescriptor/FontName/Arial/Flags 4/FontBBox[0 -200 1000 900]/ItalicAngle 0/Ascent 800/Descent -200/CapHeight 700/StemV 80>>`,
    '<</Length 40>>\nstream\nBT /F1 12 Tf 72 200 Td (Page text) Tj ET\nendstream',
    ...each(
      i =>
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 7 0 R/Resources<</Font<</F1 ${endless && i + 1 === pages ? 4 : 3} 0 R>>>>>>`,
    ),
  ];
  let pdf = '%PDF-1.7\n';
  const places = objects.map((object, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const size = objects.length + 1;
  return `${pdf}xref\n0 ${size}\n0000000000 65535 f \n${places.join('')}trailer\n<</Size ${size}/Root 1 0 R>>\nstartxref\n${pdf.length}\n%%EOF`;
}

describe('one file', () => {
  test('shows the original first, then the result', async () => {
    await choose('report.docx');
    assert.equal((await files())[0].state, 'ready');
    assert.equal(await page.locator('.view iframe').count(), 1);
    await convertTo('md');
    assert.equal((await files())[0].job, 'done');
    await page.click('#v-original');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.view iframe').count(), 1);
    await page.click('#v-result');
    assert.match(await words('.view'), /Harbour ferry service review/);
  });
  test('saves Markdown with pictures as a ZIP, or as one file when they are embedded', async () => {
    await choose('report.docx');
    await convertTo('md');
    const zip = await save();
    assert.equal(zip.name, 'report.zip');
    assert.deepEqual(Object.keys(unzipSync(zip.data)).sort(), ['images/image-01.png', 'report.md']);
    await openSettings();
    await page.selectOption('#o-images', 'embed');
    await settled();
    const one = await save();
    assert.equal(one.name, 'report.md');
    assert.match(one.data.toString(), /data:image\/png/);
  });
  test('saves a web page', async () => {
    await choose('report.docx');
    await convertTo('html');
    const { name, data } = await save();
    assert.equal(name, 'report.html');
    assert.match(data.toString(), /<h1/);
  });
  test('changes to another format while a long file is still being read', async () => {
    await choose({ name: 'long.pdf', data: makePdf(400) });
    await page.click('#t-docx');
    await page.waitForFunction(() => app.files[0].job.state === 'run' && app.files[0].job.p > 0);
    await page.click('#t-md');
    assert.match((await files())[0].job, /^(wait|run)$/, 'the file was read before the format changed. The test needs more pages');
    await settled();
    assert.equal((await files())[0].job, 'done');
    assert.match(await resultText(), /Page text/);
  });
  test('converts chosen pages, and explains a wrong page number', async () => {
    await choose('report.pdf');
    await convertTo('txt');
    await openSettings();
    await page.fill('#o-pages', '2');
    await page.waitForTimeout(700);
    await settled();
    assert.doesNotMatch(await resultText(), /Passenger numbers/);
    await page.fill('#o-pages', 'x');
    await page.waitForTimeout(200);
    assert.match(await words('.fields'), /is not a page number/);
  });
  test('converts one sheet of a workbook, and hidden sheets on request', async () => {
    await choose('orders.xlsx');
    await convertTo('json');
    await openSettings();
    await page.selectOption('#o-sheet', '1');
    await settled();
    assert.match(await resultText(), /Region/);
    assert.doesNotMatch(await resultText(), /Customer/);
    await page.selectOption('#o-sheet', 'all');
    await page.check('#o-hidden');
    await settled();
    assert.match(await resultText(), /secret/);
    await page.uncheck('#o-hidden');
    await settled();
  });
  test(
    'copies text, and documents with their formatting',
    { skip: BROWSER !== 'chromium' && 'only Chrome lets a test read the clipboard' },
    async () => {
      await choose('report.docx');
      await convertTo('md');
      await page.click('#copy');
      await page.waitForTimeout(200);
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^#/);
      await convertTo('odt');
      await page.click('#copy');
      await page.waitForTimeout(300);
      assert.ok((await page.evaluate(async () => (await navigator.clipboard.read())[0].types)).includes('text/html'));
    },
  );
});

describe('several files', () => {
  test('converts those that can become the format and says why others are left out', async () => {
    await choose('orders.xlsx', 'people.csv', 'report.pdf');
    assert.equal(await page.locator('#pick-all[aria-current=true]').count(), 1);
    await convertTo('xlsx');
    assert.equal((await files()).filter(f => f.job === 'done').length, 2);
    assert.match(await words('#head'), /already Excel, so it is left out/);
    await convertTo('csv');
    assert.equal((await save()).name, 'Converted files.zip');
  });
  test('joins them into one document', async () => {
    await choose('orders.xlsx', 'people.csv', 'report.pdf');
    await convertTo('docx');
    await page.check('#o-join');
    await settled();
    assert.match(await words('#save'), /^Download Word, [\d.]+ [KM]B$/);
    assert.match((await save()).name, /and 2 more\.docx$/);
    const preview = page.frameLocator('.view iframe').locator('body');
    assert.match(await preview.innerText(), /Smith, Ann[\s\S]*Harbour ferry service review/i, 'the preview shows every file');
  });
  test('joins tables into one workbook, and shows every sheet', async () => {
    await choose('people.csv', 'depths.tsv');
    await convertTo('xlsx');
    await page.check('#o-join');
    await settled();
    assert.match(await words('#save'), /^Download Excel, [\d.]+ KB$/);
    assert.deepEqual(await page.locator('.gridtabs button').allInnerTexts(), ['people', 'depths']);
  });
  test('files with footnotes can still be converted one by one after joining them', async () => {
    await choose({ name: 'one.md', data: 'One[^1]\n\n[^1]: First note.\n' }, { name: 'two.md', data: 'Two[^1]\n\n[^1]: Second note.\n' });
    await convertTo('txt');
    await page.check('#o-join');
    await settled();
    const joined = await page.evaluate(() => app.joint.job.result.files[0].text);
    assert.match(joined, /One\[1\][\s\S]*Two\[2\][\s\S]*\[1\] First note\.\s+\[2\] Second note\./);
    await page.uncheck('#o-join');
    await convertTo('html');
    for (const [i, note] of ['First note', 'Second note'].entries())
      assert.match(await page.evaluate(i => app.files[i].job.result.files[0].text, i), new RegExp(note));
  });
  test('opens one of them, and removes one', async () => {
    await choose('orders.xlsx', 'people.csv', 'report.pdf');
    await page.click(`#pick-${await page.evaluate(() => app.files[1].id)}`);
    assert.match(await words('.file.on'), /people\.csv/);
    assert.match(await words('.view'), /Smith, Ann/);
    await convertTo('json');
    assert.match(await words('#head .name'), /people/);
    await page.click('.file.on .x');
    assert.equal((await files()).length, 2);
  });
  test('a joined result follows the list of files', async () => {
    const joined = () => page.evaluate(() => app.joint.job.result.files[0].text);
    await choose({ name: 'a.md', data: 'Alpha' }, { name: 'b.md', data: 'Beta' }, { name: 'c.md', data: 'Gamma' });
    await convertTo('txt');
    await page.check('#o-join');
    await settled();
    assert.match(await joined(), /Alpha\s+Beta\s+Gamma/);
    await page.click('.file:nth-child(3) .x');
    await settled();
    assert.match(await joined(), /Alpha\s+Gamma/, 'without the removed file');
    await choose({ name: 'd.md', data: 'Delta' });
    await page.click('#pick-all');
    await settled();
    assert.match(await joined(), /Alpha\s+Gamma\s+Delta/, 'with the added file');
    await page.click('.file:nth-child(4) .x');
    await page.click('.file:nth-child(3) .x');
    await settled();
    assert.equal(await words('#head .name'), 'a.txt', 'the last file has its own result');
  });
  test('files that are added later get the format of the others', async () => {
    await choose('people.csv', 'depths.tsv');
    await convertTo('json');
    await choose('german.csv');
    await page.click('#pick-all');
    await settled();
    assert.match(await words('#head .name'), /3 files converted to JSON/);
  });
  test('settings for reading count in a joined result too', async () => {
    await choose('orders.xlsx', 'people.csv');
    await convertTo('txt');
    await page.check('#o-join');
    await settled();
    const joined = () => page.evaluate(() => app.joint.job.result.files[0].text);
    assert.doesNotMatch(await joined(), /secret/);
    await openSettings();
    await page.check('#o-hidden');
    await settled();
    assert.match(await joined(), /secret/);
  });
  test('a joined conversion that was stopped starts again with all files', async () => {
    await choose({ name: 'a.md', data: 'Alpha' }, { name: 'b.md', data: 'Beta' });
    await convertTo('txt');
    await page.check('#o-join');
    await settled();
    await page.evaluate(() => {
      app.joint.job.state = 'stopped';
      changed(app.joint);
    });
    await page.click('#again');
    await settled();
    assert.match(await page.evaluate(() => app.joint.job.result.files[0].text), /Alpha\s+Beta/);
  });
  test('starts over with the map, and forgets the format', async () => {
    await choose('people.csv', 'depths.tsv');
    await convertTo('json');
    await page.click('#clear');
    assert.ok(await page.locator('#start').isVisible());
    assert.ok(!(await page.locator('#desk').isVisible()));
    await choose('people.csv', 'depths.tsv');
    assert.equal(await page.locator('#targets [aria-pressed=true]').count(), 0);
  });
});

describe('pictures that a text names', () => {
  const circle = { name: 'circle.png', data: fs.readFileSync(fixture('circle.png')) };
  const chart = { name: 'chart.png', data: fs.readFileSync(fixture('chart.png')) };
  const report = { name: 'trip.md', data: '# Trip\n\n![A circle](images/circle.png)\n\n![A chart](images/chart.png)\n' };
  const inPdf = () =>
    page.evaluate(() => new Set(latin1(app.files[0].job.result.files[0].bytes).match(/\/Subtype ?\/Image\/Width \d+/g) || []).size);
  /** Chooses files with a button of the page. */
  const give = async (button, chosen) => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]);
    await picker.setFiles(
      typeof chosen === 'string' ? chosen : chosen.map(f => ({ name: f.name, mimeType: '', buffer: Buffer.from(f.data) })),
    );
    await page.waitForTimeout(300);
    await settled();
  };
  test('are asked for, and the PDF is made again when they arrive', async () => {
    await choose(report);
    assert.match(await words('#missing'), /2 pictures missing: circle\.png and chart\.png/);
    await convertTo('pdf');
    assert.equal(await inPdf(), 0);
    assert.match(await words('.out'), /2 pictures are not in the result: circle\.png and chart\.png/);
    assert.match(await words('#expect'), /Not kept\s*The pictures that are missing\./);
    await give('#add-pictures', [circle]);
    assert.match(await words('#missing'), /1 picture missing: chart\.png/);
    assert.ok((await inPdf()) > 0);
    await give('#add-pictures', [chart]);
    assert.equal(await page.locator('#missing').count(), 0);
    assert.deepEqual(
      (await files()).map(f => [f.name, f.job]),
      [['trip.md', 'done']],
    );
    assert.doesNotMatch(await words('.out'), /not in the result/);
    assert.match(await words('#expect'), /Nothing is lost/);
  });
  test('can simply be dropped afterwards, or come before the text', async () => {
    await choose(report);
    await send('drop', { items: [circle, chart] });
    assert.equal((await files()).length, 1);
    assert.equal(await page.locator('#missing').count(), 0);
    await startOver();
    await choose(circle, chart);
    await choose(report);
    assert.deepEqual(
      (await files()).map(f => f.name),
      ['trip.md'],
    );
    assert.equal(await page.locator('#missing').count(), 0);
  });
  test('are found in a folder, and its other files are left alone', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pictures-'));
    fs.mkdirSync(path.join(folder, 'images'));
    for (const f of [circle, chart]) fs.writeFileSync(path.join(folder, 'images', f.name), f.data);
    fs.writeFileSync(path.join(folder, 'notes.txt'), 'circle.png');
    await choose(report);
    await give('#add-folder', folder);
    fs.rmSync(folder, { recursive: true });
    assert.deepEqual(
      (await files()).map(f => f.name),
      ['trip.md'],
    );
    assert.equal(await page.locator('#missing').count(), 0);
  });
  test('may have a new name when only one is missing', async () => {
    await choose({ name: 'one.md', data: '![a](images/boat.jpg)' });
    await give('#add-pictures', [{ name: 'IMG_4711.PNG', data: circle.data }]);
    assert.equal(await page.locator('#missing').count(), 0);
  });
  test('are not confused with others', async () => {
    await choose(report);
    await give('#add-pictures', [{ name: 'other.png', data: circle.data }]);
    assert.match(await words('#targets'), /None of the missing pictures was among the chosen files/);
    assert.match(await words('#missing'), /2 pictures missing/);
  });
  test('are asked for once for several texts', async () => {
    await choose(report, { name: 'second.md', data: '![b](circle.png)' });
    await page.click('#t-pdf');
    await settled();
    assert.match(await words('#missing'), /2 pictures missing/);
    await give('#add-pictures', [circle, chart]);
    assert.equal(await page.locator('#missing').count(), 0);
    assert.deepEqual(
      (await files()).map(f => f.job),
      ['done', 'done'],
    );
  });
  test('on websites are loaded when the person wants it, from those sites only', async () => {
    const asked = [];
    await session.context.route(/^https:/, route => {
      const url = route.request().url();
      asked.push(url);
      const headers = { 'access-control-allow-origin': '*' };
      return route.fulfill({ status: url.includes('closed') ? 404 : 200, contentType: 'image/png', headers, body: circle.data });
    });
    const data =
      '# Web\n\n![a](https://open.example/a.png) ![b](https://closed.example/b.png) ![c](https://github.com/u/r/blob/main/c.png)\n\n![d](circle.png)';
    await choose({ name: 'web.md', data }, circle);
    await convertTo('pdf');
    assert.match(await words('#remote'), /3 pictures on the web: open\.example, closed\.example and raw\.githubusercontent\.com/);
    assert.deepEqual(asked, [], 'nothing is loaded before');
    await Promise.all([page.waitForEvent('load'), page.click('#load-web')]);
    await page.waitForSelector('#failed', { timeout: 30_000 });
    await settled();
    assert.deepEqual(asked.toSorted(), [
      'https://closed.example/b.png',
      'https://open.example/a.png',
      'https://raw.githubusercontent.com/u/r/main/c.png',
    ]);
    assert.deepEqual(
      (await files()).map(f => [f.name, f.job]),
      [['web.md', 'done']],
    );
    assert.deepEqual(
      await page.evaluate(() => [app.files[0].src.info.pictures, app.files[0].src.info.missing, app.files[0].src.info.remote]),
      [3, [], ['https://closed.example/b.png']],
    );
    assert.match(await words('#failed'), /1 picture could not be loaded/);
    // the permission is gone again, and so are the files in the browser's storage
    const after = await page.evaluate(async () => [
      await fetch('https://open.example/again.png').then(
        () => 'reached',
        () => 'blocked',
      ),
      await parcel.take(),
      sessionStorage.getItem('interchange.sites'),
    ]);
    assert.deepEqual(after, ['blocked', undefined, null]);
    assert.equal(asked.length, 3);
    await give('#add-failed', [{ name: 'b.png', data: circle.data }]);
    assert.equal(await page.locator('.needs').count(), 0);
    await session.context.unroute(/^https:/);
  });
  test('leave no permission behind when the files are lost during the reload', async () => {
    const asked = [];
    await session.context.route(/^https:/, route => {
      asked.push(route.request().url());
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: 'x' });
    });
    await page.evaluate(() => sessionStorage.setItem('interchange.sites', '["https://open.example"]'));
    await page.reload();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]')].at(-1).content.startsWith('connect-src'),
    );
    assert.deepEqual(await page.evaluate(() => window.allowedSites), ['https://open.example']);
    assert.match(await words('#news'), /did not keep your files/);
    const answer = await page.evaluate(() =>
      fetch('https://open.example/a.png').then(
        () => 'reached',
        () => 'blocked',
      ),
    );
    assert.equal(answer, 'blocked');
    assert.deepEqual(asked, []);
    await session.context.unroute(/^https:/);
  });
});

describe('a PDF that keeps the engine busy without end', () => {
  let workers;
  before(() => {
    workers = page.workers().length;
  });
  afterEach(async () => {
    await startOver();
    for (let i = 0; i < 50 && page.workers().length > workers; i++) await page.waitForTimeout(100);
    assert.equal(page.workers().length, workers, 'its worker still runs');
  });
  test('can be taken off the list, and the file after it opens', async () => {
    await pick({ name: 'endless.pdf', data: makePdf(1, { endless: true }) }, { name: 'a.csv', data: 'a,b\n1,2\n' });
    await page.waitForTimeout(1500);
    assert.deepEqual(
      (await files()).map(f => f.state),
      ['reading', 'reading'],
      'PDF.js can read this file now. The tests need another one',
    );
    await page.click('.file:nth-child(2) .x');
    await settled();
    assert.deepEqual(
      (await files()).map(f => [f.name, f.state]),
      [['a.csv', 'ready']],
    );
  });
  test('is given up after a while, with advice', async () => {
    await page.evaluate(() => {
      Source.patience = 2;
    });
    await choose({ name: 'endless.pdf', data: makePdf(1, { endless: true }) });
    await page.evaluate(() => {
      Source.patience = 30;
    });
    assert.match((await files())[0].error, /probably damaged\. Open it in a PDF program/);
  });
  test('stops, and its other pages can still be converted', async () => {
    await choose({ name: 'endless.pdf', data: makePdf(4, { endless: true }) });
    await page.click('#t-md');
    await page.waitForFunction(() => app.files[0].job.state === 'run');
    await page.waitForTimeout(500);
    await page.click('#stop');
    assert.equal((await files())[0].job, 'stopped');
    await openSettings();
    await page.fill('#o-pages', '1-3');
    await page.waitForTimeout(700);
    await settled();
    assert.equal((await resultText()).match(/Page text/g).length, 3);
  });
});

describe('text and dropped files', () => {
  test('recognises pasted CSV', async () => {
    await send('paste', { text: 'name,qty\nrope,3\nbuoy,5\nfender,9' });
    assert.equal((await files())[0].name, 'Pasted text.csv');
  });
  test('keeps the table of pasted formatted text', async () => {
    await send('paste', {
      text: 'Title A B',
      html: '<meta charset="utf-8"><h2>Title</h2><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>',
    });
    await convertTo('md');
    assert.match(await resultText(), /\| A/);
  });
  test('recognises typed JSON', async () => {
    await page.click('#paste');
    await page.fill('#typed', '{"a":1,"b":[1,2]}');
    await page.click('#use-typed');
    await settled();
    assert.equal((await files())[0].name, 'Pasted text.json');
  });
  test('shows where to drop files', async () => {
    await send('dragenter', { items: [{ name: 'note.md', data: '# Hi' }] });
    assert.ok(await page.locator('#drop').isVisible());
    await send('drop', { items: [{ name: 'note.md', data: '# Hi' }] });
    assert.ok(!(await page.locator('#drop').isVisible()));
    assert.equal((await files())[0].name, 'note.md');
  });
  test('gives a picture to the text that it was dropped with', async () => {
    await send('drop', {
      items: [
        { name: 'note.md', data: '# Hi\n\n![p](chart.png)\n' },
        { name: 'chart.png', data: fs.readFileSync(fixture('chart.png')) },
      ],
    });
    assert.deepEqual(
      (await files()).map(f => f.name),
      ['note.md'],
    );
    assert.equal(await page.evaluate(() => app.files[0].src.info.pictures), 1);
  });
  test('adds a language for reading scans', async () => {
    await choose('scan.jpg', { name: 'deu.traineddata', data: fs.readFileSync(new URL('../assets/ocr/eng.traineddata', import.meta.url)) });
    assert.ok(await page.evaluate(() => Ocr.langs.has('deu')));
    await convertTo('txt');
    await openSettings();
    assert.equal(await page.locator('#o-ocrLang option').count(), 3);
  });
  test('says so when a language is added before any file is open', async () => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose')]);
    await picker.setFiles([{ name: 'swe.traineddata', mimeType: 'application/octet-stream', buffer: Buffer.from('x') }]);
    await page.waitForTimeout(200);
    assert.match(await words('#news'), /^Swedish can now be read in scans/);
    await page.evaluate(() => Ocr.langs.delete('swe'));
  });
  test('explains files that it cannot use', async () => {
    await choose(
      { name: 'empty.pdf', data: '' },
      { name: 'broken.docx', data: 'PK\x03\x04garbage' },
      { name: 'thing.xyz', data: [0, 1, 2, 3, 0, 0, 0, 9, 0, 0, 200, 0, 0] },
    );
    const list = await files();
    assert.equal(list.length, 3);
    for (const f of list) {
      assert.equal(f.state, 'bad');
      assert.match(f.error, /^[“A-Z].*\.$/s);
      assert.doesNotMatch(f.error, /undefined|Cannot read/);
    }
  });
});

describe('the rest of the page', () => {
  test('finds formats', async () => {
    await page.fill('#find', 'iphone');
    assert.match(await words('#table'), /HEIC/);
    await page.fill('#find', 'zzz');
    assert.match(await words('#table'), /No format matches/);
    await page.fill('#find', '');
  });
  test('opens the advice about a format, and Escape closes it', async () => {
    await page.locator('.stop').first().click();
    assert.ok(await page.locator('#about').isVisible());
    await page.keyboard.press('Escape');
    assert.ok(!(await page.locator('#about').isVisible()));
  });
  test('shows the licence texts of everything inside', async () => {
    await page.click('#credits summary');
    await page.click('#show-licences');
    await page.waitForTimeout(500);
    assert.equal(
      (await page.locator('#licences').textContent()).trimEnd(),
      fs.readFileSync(new URL('../THIRD-PARTY-NOTICES.txt', import.meta.url), 'utf8').trimEnd(),
    );
  });
  test('says which version it is', async () => {
    const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(await page.evaluate(() => Interchange.version), version);
    assert.ok((await words('footer')).includes(`Interchange ${version}.`));
  });
});

describe('for scripts', () => {
  test('converts one file', async () => {
    const [name, text] = await page.evaluate(async () => {
      const file = await Interchange.convert(new File(['a,b\n1,2\n'], 'x.csv'), 'json');
      return [file.name, await file.text()];
    });
    assert.equal(name, 'x.json');
    assert.deepEqual(JSON.parse(text), [{ a: 1, b: 2 }]);
  });
  test('converts several, or joins them', async () => {
    const names = await page.evaluate(async () => {
      const files = [new File(['a,b\n1,2\n'], 'x.csv'), new File(['c,d\n3,4\n'], 'y.csv')];
      const each = await Interchange.convert(files, 'json');
      const one = await Interchange.convert(files, 'xlsx', { join: true });
      return [...each.map(f => f.name), one.name];
    });
    assert.deepEqual(names, ['x.json', 'y.json', 'x and 1 more.xlsx']);
  });
  test('says what a file can become, and refuses what it cannot', async () => {
    assert.deepEqual((await page.evaluate(() => Interchange.targets(new File(['# Hi'], 'note.md')))).slice(0, 4), [
      'docx',
      'pdf',
      'html',
      'txt',
    ]);
    const refused = page.evaluate(() => Interchange.convert(new File(['# Hi'], 'note.md'), 'mp3'));
    await assert.rejects(refused, /“mp3” is not a format that can be saved here/);
  });
});
