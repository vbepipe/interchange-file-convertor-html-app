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

/** The page without its engines. {{ENGINES}} marks where they go. */
function shell() {
  const files = fs
    .readdirSync(at('src'))
    .filter(name => /^\d\d-.*\.js$/.test(name))
    .sort()
    .map(name => [name, read(`src/${name}`).trim()]);
  checkNames(files);
  const code = files.map(([, text]) => text).join('\n\n');
  if (/<\/script/i.test(code)) throw new Error('The source contains </script, which would end the script early. Split the string.');
  const parts = {
    '{{VERSION}}': JSON.parse(read('package.json')).version,
    '{{CSS}}': read('src/style.css')
      .trim()
      .replace('FIGTREE_WOFF2', fs.readFileSync(at('assets/fonts/figtree.woff2')).toString('base64')),
    '{{JS}}': `<script>\n${bundle('fflate.js').toString().trim()}\n</script>\n<script>\n${code}\n</script>`,
  };
  // function replacements, because the code holds $& and other signs that replace() would act on
  return Object.entries(parts).reduce((html, [mark, text]) => html.replaceAll(mark, () => text), read('src/page.html'));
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
