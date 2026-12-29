/**
 * Takes the pictures of the page that the documentation shows.
 *
 *   node scripts/screenshots.mjs      writes docs/images/*.png
 *
 * Run it after a change to the look of the page.
 */
import path from 'node:path';
import { fixture, openPage, root } from '../test/helpers.mjs';

const { browser, page } = await openPage({ viewport: { width: 1280, height: 800 }, locale: 'en-GB' });
const shot = async name => {
  await page.waitForTimeout(1200); // the train stops, and buttons finish changing colour
  await page.screenshot({ path: path.join(root, 'docs/images', `${name}.png`) });
};
const choose = async (...names) => {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose')]);
  await picker.setFiles(names.map(fixture));
  await page.waitForFunction(() => app.files.every(f => f.state === 'ready'));
};
const convertTo = async target => {
  await page.click(`#t-${target}`);
  await page.waitForFunction(() => app.files.every(f => !f.job || f.job.state === 'done'));
};

await shot('start');
await choose('report.pdf');
await convertTo('docx');
await shot('result');
await page.click('#clear');
await choose('orders.xlsx', 'people.csv', 'report.docx');
await convertTo('pdf');
await shot('several-files');
await page.click('#clear');
await page.setViewportSize({ width: 390, height: 844 });
await choose('report.pdf');
await convertTo('md');
await shot('phone');
await browser.close();
