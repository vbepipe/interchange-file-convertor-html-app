/**
 * Builds the page: one HTML file with the source, the style sheet and the packed engines inside.
 *
 *   node scripts/build.mjs            writes dist/interchange.html and THIRD-PARTY-NOTICES.txt
 *   node scripts/build.mjs --sizes    the same, and lists the size of every engine
 *   node scripts/build.mjs --check    writes nothing, and fails when either file does not match the source
 *
 * The files in src/ are joined in the order of their numbers and share one scope. docs/architecture.md explains why.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ENGINES, bundle, noticesText, root } from './engines.mjs';
import { prerender } from './prerender.mjs';

const at = file => path.join(root, file);
const read = file => fs.readFileSync(at(file), 'utf8');
const PAGE = 'dist/interchange.html';
const NOTICES = 'THIRD-PARTY-NOTICES.txt';
/** Claude's artifact viewer accepts pages up to this size. */
const LIMIT = 16 * 1024 * 1024;

/** Stops when two files declare the same name. The page would not start, or one function would quietly replace the other. */
function checkNames(files) {
  const places = new Map();
  for (const [file, code] of files)
    for (const [, name] of code.matchAll(/^(?:async )?(?:function\*?|class|const|let) (\w+)/gm)) {
      if (places.has(name)) throw new Error(`"${name}" is declared twice: in src/${places.get(name)} and in src/${file}. Rename one.`);
      places.set(name, file);
    }
}

/** All code of the page, in the order of the numbers of its files. */
export function pageCode() {
  const files = fs
    .readdirSync(at('src'))
    .filter(name => /^\d\d-.*\.js$/.test(name))
    .sort()
    .map(name => [name, read(`src/${name}`).trim()]);
  checkNames(files);
  const code = files.map(([, text]) => text).join('\n\n');
  if (/<\/script/i.test(code)) throw new Error('The source contains </script, which would end the script early. Split the string.');
  return { fflate: bundle('fflate.js').toString().trim(), code };
}
export const version = JSON.parse(read('package.json')).version;
/** Fills the marks in src/page.html. Both editions of the page are made with it: the one in a single file, and the one for web servers. */
export function fillPage(parts) {
  const all = { ...prerender(), '{{VERSION}}': version, ...parts };
  // function replacements, because the code holds $& and other signs that replace() would act on
  const html = Object.entries(all).reduce((page, [mark, text]) => page.replaceAll(mark, () => text), read('src/page.html'));
  const left = /\{\{[A-Z_]+\}\}/.exec(html.replace('{{ENGINES}}', ''));
  if (left) throw new Error(`src/page.html has the mark ${left[0]}, which the build does not fill.`);
  return html;
}
/** What the page may do. {{OWN}} and connect-src are added by the first script in src/page.html. */
const POLICY =
  "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; form-action 'none'; base-uri 'none'";

/** The page in one file, without its engines. {{ENGINES}} marks where they go. */
function shell() {
  const { fflate, code } = pageCode();
  return fillPage({
    '{{EDITION}}': 'file',
    '{{POLICY}}': POLICY,
    '{{OWN}}': '[]',
    '{{HEAD}}': read('src/head.html').trim(),
    '{{CSS}}': read('src/style.css')
      .trim()
      .replace('FIGTREE_WOFF2', `data:font/woff2;base64,${fs.readFileSync(at('assets/fonts/figtree.woff2')).toString('base64')}`),
    '{{OFFLINE}}':
      '<p>Yes. This page is one file with everything inside. Once it is open, it needs no connection, and a saved copy works anywhere.</p>',
    '{{SERVER}}': '',
    '{{JS}}': `<script>\n${fflate}\n</script>\n<script>\n${code}\n</script>`,
  });
}

const block = (id, raw) =>
  `<script type="text/plain" id="pk-${id}" data-size="${raw.length}">${zlib.deflateRawSync(raw, { level: 9 }).toString('base64')}</script>`;

/** Splits a built page into its shell and its engines, unpacked. Compressed bytes can differ between machines; these cannot. */
function takeApart(html) {
  const engines = new Map();
  const rest = html.replace(/<script type="text\/plain" id="pk-([\w-]+)" data-size="\d+">([^<]*)<\/script>\n?/g, (_, id, data) => {
    engines.set(id, zlib.inflateRawSync(Buffer.from(data, 'base64')));
    return '';
  });
  return { rest, engines };
}

/** The build itself. Nothing happens when another script only uses the functions above. */
const main = () => {
  const packs = ENGINES.map(({ id, make }) => ({ id, raw: make() }));
  if (process.argv.includes('--check')) {
    const wrong = [];
    const built = fs.existsSync(at(PAGE)) ? takeApart(read(PAGE)) : { rest: '', engines: new Map() };
    if (built.rest !== shell().replace('{{ENGINES}}\n', '')) wrong.push(`${PAGE}: the code, style or text`);
    for (const { id, raw } of packs) if (!built.engines.get(id)?.equals(raw)) wrong.push(`${PAGE}: the engine "${id}"`);
    if (built.engines.size !== packs.length) wrong.push(`${PAGE}: the number of engines`);
    if (!fs.existsSync(at(NOTICES)) || read(NOTICES) !== noticesText()) wrong.push(NOTICES);
    if (wrong.length) {
      console.error(`These do not match the source. Run "npm run build".\n  ${wrong.join('\n  ')}`);
      process.exit(1);
    }
    console.log(`${PAGE} and ${NOTICES} match the source.`);
  } else {
    const blocks = packs.map(({ id, raw }) => [id, raw.length, block(id, raw)]);
    const html = shell().replace('{{ENGINES}}', () => blocks.map(b => b[2]).join('\n'));
    const size = Buffer.byteLength(html);
    if (size > LIMIT) throw new Error(`The page is ${(size / 1048576).toFixed(1)} MiB. Claude's viewer takes 16 MiB at most.`);
    fs.mkdirSync(at('dist'), { recursive: true });
    fs.writeFileSync(at(PAGE), html);
    fs.writeFileSync(at(NOTICES), noticesText());
    if (process.argv.includes('--sizes'))
      for (const [id, raw, packed] of blocks)
        console.log(
          `${id.padEnd(12)}${(raw / 1024).toFixed(0).padStart(6)} KiB, packed ${(packed.length / 1024).toFixed(0).padStart(6)} KiB`,
        );
    console.log(`${PAGE}: ${(size / 1048576).toFixed(2)} MiB`);
  }
};
if (import.meta.filename === process.argv[1]) main();
