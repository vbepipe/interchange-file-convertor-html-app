/**
 * What the tests share: a browser with the built page in it, the test files, and shortcuts for converting.
 *
 *   BROWSER=chromium|firefox|webkit    which browser to use (chromium unless set)
 *   BROWSER_PATH=/path/to/browser      an installed browser instead of the one Playwright downloads
 *   EDITION=site                       the website from dist/site instead of the page in one file
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as playwright from 'playwright';
import { serve } from './server.mjs';

export const root = path.resolve(import.meta.dirname, '..');
export const BROWSER = process.env.BROWSER || 'chromium';
const FIXTURES = path.join(root, 'test/fixtures');
export const PAGE = path.join(root, 'dist/interchange.html');
/** The website, as it is uploaded. */
export const SITE = path.join(root, 'dist/site/public');
const onSite = process.env.EDITION === 'site';
let website;

export const fixture = name => path.join(FIXTURES, name);
/** Every test file, without the scripts and notes that go with them. */
export const fixtures = fs
  .readdirSync(FIXTURES, { withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name !== 'README.md')
  .map(entry => entry.name)
  .sort();

/**
 * Opens the page in a new browser. It is opened from disk on purpose: browsers allow such a page the least,
 * so what works there works everywhere. Mistakes in the page's own code are collected in `mistakes`.
 */
export async function openPage({ url, ...options } = {}) {
  if (!fs.existsSync(onSite ? SITE : PAGE)) throw new Error('The page is not built. Run "npm run site" first.');
  if (onSite && !url) {
    website ||= await serve(SITE);
    url = website.url;
    options = { serviceWorkers: 'block', ...options };
  }
  url ||= pathToFileURL(PAGE).href;
  const browser = await playwright[BROWSER].launch({ executablePath: process.env.BROWSER_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...options });
  const page = await context.newPage();
  const mistakes = [];
  page.on('pageerror', error => mistakes.push(error.message));
  await page.goto(url);
  return { browser, context, page, mistakes };
}

const pack = (name, data) => ({ name, base64: Buffer.from(data).toString('base64') });
/** A file for convert(): the name of a test file, or {name, data} with text or bytes. */
const load = file => (typeof file === 'string' ? pack(path.basename(file), fs.readFileSync(fixture(file))) : pack(file.name, file.data));

/** Converts with the page's own script interface. Returns the files as [{name, bytes, text}]. */
export async function convert(page, files, target, options = {}) {
  const made = await page.evaluate(
    async ({ files, target, options }) => {
      const list = files.map(f => new File([Uint8Array.from(atob(f.base64), c => c.charCodeAt(0))], f.name));
      const result = await Interchange.convert(list, target, options);
      return Promise.all([result].flat().map(async f => ({ name: f.name, base64: bytesToB64(new Uint8Array(await f.arrayBuffer())) })));
    },
    { files: [files].flat().map(load), target, options },
  );
  return made.map(f => {
    const bytes = Buffer.from(f.base64, 'base64');
    return { name: f.name, bytes, text: bytes.toString('utf8') };
  });
}
/** The text of the one file that a conversion makes. */
export const convertText = async (page, files, target, options) => (await convert(page, files, target, options))[0].text;

/** Runs a function in the page with the source of one file: inPage(page, 'report.docx', async source => …). */
export async function inPage(page, file, body, argument) {
  return page.evaluate(
    `(async (file, argument) => {
      const [source] = await openFiles([{ name: file.name, bytes: b64ToBytes(file.base64) }], { onError: (name, error) => { throw error; } });
      try { return await (${body})(source, argument); } finally { source.close(); }
    })(${JSON.stringify(load(file))}, ${JSON.stringify(argument) ?? 'undefined'})`,
  );
}
