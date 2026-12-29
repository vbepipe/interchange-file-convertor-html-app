/** Accessibility: axe looks at every state of the page, light and dark, wide and narrow. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fixture, openPage } from './helpers.mjs';

const axe = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

for (const colorScheme of ['light', 'dark'])
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ])
    test(`has no accessibility problems, ${colorScheme}, ${width} pixels wide`, async t => {
      const { browser, page } = await openPage({ viewport: { width, height }, colorScheme });
      try {
        await page.evaluate(axe);
        const look = state =>
          t.test(state, async () => {
            await page.waitForTimeout(1200); // colours fade in, and axe measures what it sees
            const problems = await page.evaluate(async () => {
              const { violations } = await globalThis.axe.run(document, {
                runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
              });
              return violations.map(
                v =>
                  `${v.id}: ${v.help} (${v.nodes
                    .map(n => n.target.join(' '))
                    .slice(0, 4)
                    .join(', ')})`,
              );
            });
            assert.deepEqual(problems, []);
          });
        await look('the start');
        await page.evaluate(
          async base64 => {
            await addFiles([
              { name: 'report.docx', bytes: b64ToBytes(base64) },
              { name: 'people.csv', bytes: utf8('a,b\n1,2\n3,4\n') },
            ]);
            choose('pdf');
          },
          fs.readFileSync(fixture('report.docx')).toString('base64'),
        );
        await page.waitForFunction(() => app.files.every(f => f.job?.state === 'done'));
        await look('several files');
        await page.evaluate(() => {
          app.sel = app.files[1].id;
          renderAll();
          choose('xlsx');
        });
        await page.waitForFunction(() => app.files[1].job?.state === 'done');
        await page.click('#settings summary');
        await look('one file with its settings');
        await page.evaluate(() => aboutFormat('pdf'));
        await look('the advice about a format');
      } finally {
        await browser.close();
      }
    });
