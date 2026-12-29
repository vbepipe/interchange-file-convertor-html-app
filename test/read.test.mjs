/**
 * Reading: what every reader understands of every test file, compared with test/snapshots.
 * After a change that is meant to alter the result, run "npm run test:snapshots" and look at the difference in git.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { convertText, fixtures, inPage, openPage, root } from './helpers.mjs';
import { outline } from './outline.mjs';

const SNAPSHOTS = path.join(root, 'test/snapshots');
const UPDATE = process.argv.includes('--update');
/** Text recognition differs a little between browsers, so scans are tested below by what they must contain. */
const SCANS = ['scan.jpg', 'scan.pdf'];

let session;
before(async () => {
  session = await openPage();
});
after(async () => {
  await session.browser.close();
  assert.deepEqual(session.mistakes, []);
});

for (const name of fixtures.filter(f => !SCANS.includes(f)))
  test(`reads ${name}`, async () => {
    const seen = await inPage(
      session.page,
      name,
      `async source => {
        await source.inspect();
        if (source.kind === 'image') {
          const { frames, vector } = await source.picture();
          return source.fmt + (vector ? ' drawing' : ' picture') + ', ' + frames.map(f => f.w + ' x ' + f.h).join(', ') + '\\n';
        }
        const model = source.kind === 'book' ? await source.book() : source.kind === 'data' ? await source.data() : await source.doc();
        return source.fmt + '\\n' + (${outline})(model);
      }`,
    );
    const file = path.join(SNAPSHOTS, `${name}.txt`);
    if (UPDATE) fs.writeFileSync(file, seen);
    assert.ok(fs.existsSync(file), `There is no snapshot of ${name} yet. Run "npm run test:snapshots".`);
    assert.equal(seen, fs.readFileSync(file, 'utf8'));
  });

test('every snapshot belongs to a test file', () => {
  assert.deepEqual(
    fs.readdirSync(SNAPSHOTS).sort(),
    fixtures.filter(f => !SCANS.includes(f)).map(f => `${f}.txt`),
  );
});

test('every format that can be opened has a test file', async () => {
  const missing = await session.page.evaluate(names => {
    const seen = new Set(names.map(n => EXT_FORMAT[n.split('.').pop()]));
    return Object.values(FORMATS)
      .filter(f => f.opens && !seen.has(f.id))
      .map(f => f.id);
  }, fixtures);
  assert.deepEqual(missing, []);
});

test('reads the text of a scan', { timeout: 180_000 }, async () => {
  const text = await convertText(session.page, 'scan.jpg', 'txt');
  for (const words of ['Harbour ferry service review', 'Longer turnaround at Pier 4', 'Survey the pier', 'Fuel is the largest single cost'])
    assert.ok(text.includes(words), `"${words}" is missing from:\n${text}`);
  assert.match(text, /North loop\s+1,204\s+\$85\.50\s+\$102,942\.00/);
});

test('reads a scanned PDF, page by page', { timeout: 180_000 }, async () => {
  const text = await convertText(session.page, 'scan.pdf', 'md', { pages: '2' });
  assert.match(text, /Water is H/);
  assert.doesNotMatch(text, /Passenger numbers rose/);
});

/** The order-*.pdf files hold numbered sentences: Item1 …, Item2 …, and so on. */
for (const [name, count] of Object.entries({
  'order-columns.pdf': 116,
  'order-lists.pdf': 143,
  'order-lines.pdf': 51,
  'order-picture.pdf': 96,
  'order-slides.pdf': 40,
}))
  test(`reads ${name} in the right order`, async () => {
    const text = await convertText(session.page, name, 'md', { images: 'none' });
    const numbers = [...text.matchAll(/Item(\d+)/g)].map(m => +m[1]);
    assert.deepEqual(
      numbers,
      Array.from({ length: count }, (_, i) => i + 1),
    );
    const cut = text.split(/\n+/).filter(line => /Item\d/.test(line) && !/[.)]$/.test(line.replace(/\[\^\d+\]$/, '')));
    assert.deepEqual(cut, [], 'these paragraphs stop in the middle of a sentence');
  });
