/**
 * Everything third-party that goes into the page.
 *
 * The build, THIRD-PARTY-NOTICES.txt and docs/engines.md are all made from these lists,
 * so this is the only place to change when an engine is added, updated or removed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

export const root = path.resolve(import.meta.dirname, '..');
const lib = file => path.join(root, 'node_modules', file);
const asset = file => path.join(root, 'assets', file);

/** A ready-made script, without the line that points to its source map. */
const script = file => Buffer.from(fs.readFileSync(file, 'utf8').replace(/\n?\/\/# sourceMappingURL=.*$/m, ''));

/** An entry file from src/engines, together with the library it imports, made compact. */
export const bundle = name =>
  Buffer.from(
    buildSync({
      entryPoints: [path.join(root, 'src/engines', name)],
      bundle: true,
      minify: true,
      format: 'iife',
      target: 'es2022',
      legalComments: 'none', // the full licence texts travel in the "notices" block
      write: false,
      logLevel: 'error',
    }).outputFiles[0].contents,
  );

/** Several files as one block: a length, a JSON index, then the bytes. openBundle() in src/00-base.js reads it. */
const files = list => {
  const index = {};
  const parts = [];
  let at = 0;
  for (const [name, file] of list) {
    const bytes = fs.readFileSync(file);
    index[name] = [at, bytes.length];
    parts.push(bytes);
    at += bytes.length;
  }
  const head = Buffer.from(JSON.stringify(index));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(head.length);
  return Buffer.concat([length, head, ...parts]);
};
const folder = (dir, pattern) =>
  fs
    .readdirSync(dir)
    .filter(name => pattern.test(name))
    .sort()
    .map(name => [name, path.join(dir, name)]);

/** The version of an installed library. */
export const versionOf = name => JSON.parse(fs.readFileSync(lib(`${name}/package.json`), 'utf8')).version;

const PDFJS = 'pdfjs-dist';

/**
 * The packed blocks, in the order they appear in the page.
 *   id    the block is <script type="text/plain" id="pk-ID"> and is loaded with Packs in src/00-base.js
 *   from  the npm packages inside, or the asset
 *   does  what it is for
 *   runs  where: 'page', 'worker', or 'data' for blocks that hold no code
 *   used  the source file that loads it
 *   make  returns the bytes
 */
export const ENGINES = [
  { id: 'marked', from: ['marked'], does: 'Markdown to HTML', runs: 'page', used: '21-read-text.js', make: () => bundle('marked.js') },
  {
    id: 'emoji',
    from: ['gemoji'],
    does: 'Emoji names such as :ship: in Markdown',
    runs: 'page',
    used: '21-read-text.js',
    make: () => bundle('emoji.js'),
  },
  {
    id: 'highlight',
    from: ['highlight.js'],
    does: 'Colours for code',
    runs: 'page',
    used: '16-code.js',
    make: () => bundle('highlight.js'),
  },
  {
    id: 'mermaid',
    from: ['mermaid'],
    does: 'Mermaid diagrams to drawings',
    runs: 'page',
    used: '16-code.js',
    make: () => script(lib('mermaid/dist/mermaid.min.js')),
  },
  {
    id: 'yaml',
    from: ['js-yaml'],
    does: 'YAML, reading and writing',
    runs: 'page',
    used: '30-read-data.js',
    make: () => bundle('yaml.js'),
  },
  {
    id: 'toml',
    from: ['smol-toml'],
    does: 'TOML, reading and writing',
    runs: 'page',
    used: '30-read-data.js',
    make: () => bundle('toml.js'),
  },
  {
    id: 'temml',
    from: ['temml'],
    does: 'TeX formulas to MathML',
    runs: 'page',
    used: '15-math.js',
    make: () => script(lib('temml/dist/temml.min.js')),
  },
  {
    id: 'pdf',
    from: [PDFJS],
    does: 'Reads and draws PDFs: the part that runs in the page',
    runs: 'page',
    used: '33-read-pdf.js',
    make: () => script(lib(`${PDFJS}/legacy/build/pdf.min.mjs`)),
  },
  {
    id: 'pdf-worker',
    from: [PDFJS],
    does: 'Reads and draws PDFs: the part that does the work',
    runs: 'worker',
    used: '33-read-pdf.js',
    make: () => script(lib(`${PDFJS}/legacy/build/pdf.worker.min.mjs`)),
  },
  {
    id: 'pdf-data',
    from: [PDFJS],
    does: 'Character maps, two symbol fonts, and the JPEG 2000 and JBIG2 decoders for PDFs',
    runs: 'worker',
    used: '33-read-pdf.js',
    make: () =>
      files([
        ...folder(lib(`${PDFJS}/cmaps`), /\.bcmap$/),
        ...['openjpeg.wasm', 'jbig2.wasm'].map(name => [name, lib(`${PDFJS}/wasm/${name}`)]),
        ...['FoxitSymbol.pfb', 'FoxitDingbats.pfb'].map(name => [name, lib(`${PDFJS}/standard_fonts/${name}`)]),
      ]),
  },
  {
    id: 'fonts',
    from: ['assets/fonts'],
    does: 'The typefaces that the PDF writer embeds',
    runs: 'data',
    used: '45-write-pdf.js',
    make: () => files(folder(asset('fonts'), /\.ttf$/)),
  },
  {
    id: 'xlsx',
    from: ['@e965/xlsx'],
    does: 'Reads Excel, Numbers and dBase files, and writes .xls',
    runs: 'worker',
    used: '30-read-data.js',
    make: () => script(lib('@e965/xlsx/dist/xlsx.full.min.js')),
  },
  {
    id: 'parquet',
    from: ['hyparquet', 'hyparquet-compressors', 'hyparquet-writer'],
    does: 'Parquet, reading and writing',
    runs: 'worker',
    used: '30-read-data.js',
    make: () => bundle('parquet.js'),
  },
  {
    id: 'sql',
    from: ['sql.js'],
    does: 'SQLite databases',
    runs: 'worker',
    used: '30-read-data.js',
    make: () => script(lib('sql.js/dist/sql-wasm.js')),
  },
  {
    id: 'sql-wasm',
    from: ['sql.js'],
    does: 'SQLite itself, as WebAssembly',
    runs: 'worker',
    used: '30-read-data.js',
    make: () => fs.readFileSync(lib('sql.js/dist/sql-wasm.wasm')),
  },
  { id: 'utif', from: ['utif2'], does: 'TIFF pictures', runs: 'worker', used: '30-read-data.js', make: () => bundle('tiff.js') },
  {
    id: 'heif',
    from: ['libheif-js'],
    does: 'HEIC pictures from iPhones',
    runs: 'worker',
    used: '30-read-data.js',
    make: () => script(lib('libheif-js/libheif-wasm/libheif.js')),
  },
  {
    id: 'heif-wasm',
    from: ['libheif-js'],
    does: 'libheif and libde265, as WebAssembly',
    runs: 'worker',
    used: '30-read-data.js',
    make: () => fs.readFileSync(lib('libheif-js/libheif-wasm/libheif.wasm')),
  },
  {
    id: 'ocr',
    from: ['tesseract.js-core'],
    does: 'Reads text in pictures',
    runs: 'worker',
    used: '34-ocr.js',
    make: () => script(lib('tesseract.js-core/tesseract-core-simd-lstm.js')),
  },
  {
    id: 'ocr-wasm',
    from: ['tesseract.js-core'],
    does: 'Tesseract itself, as WebAssembly',
    runs: 'worker',
    used: '34-ocr.js',
    make: () => fs.readFileSync(lib('tesseract.js-core/tesseract-core-simd-lstm.wasm')),
  },
  {
    id: 'ocr-eng',
    from: ['assets/ocr'],
    does: 'What Tesseract knows about printed English',
    runs: 'data',
    used: '34-ocr.js',
    make: () => fs.readFileSync(asset('ocr/eng.traineddata')),
  },
  {
    id: 'notices',
    from: ['the list below'],
    does: 'The licence texts behind “Show the full licence texts”',
    runs: 'data',
    used: '70-app.js',
    make: () => Buffer.from(noticesText()),
  },
];

/** What is inside the page and under which licence. The texts themselves follow each heading in the notices. */
export const LICENCES = [
  { name: 'PDF.js', licence: 'Apache 2.0', text: lib(`${PDFJS}/LICENSE`) },
  { name: 'Adobe character maps, in PDF.js', licence: 'BSD 3-clause', text: lib(`${PDFJS}/cmaps/LICENSE`) },
  { name: 'OpenJPEG, in PDF.js', licence: 'BSD 2-clause', text: lib(`${PDFJS}/wasm/LICENSE_OPENJPEG`) },
  { name: 'OpenJPEG build for PDF.js', licence: 'BSD 2-clause', text: lib(`${PDFJS}/wasm/LICENSE_PDFJS_OPENJPEG`) },
  { name: 'JBIG2 decoder from PDFium, in PDF.js', licence: 'BSD 3-clause', text: lib(`${PDFJS}/wasm/LICENSE_JBIG2`) },
  { name: 'JBIG2 build for PDF.js', licence: 'Apache 2.0', text: lib(`${PDFJS}/wasm/LICENSE_PDFJS_JBIG2`) },
  { name: 'Foxit fonts from PDFium, in PDF.js', licence: 'BSD 3-clause', text: lib(`${PDFJS}/standard_fonts/LICENSE_FOXIT`) },
  { name: 'SheetJS Community Edition', licence: 'Apache 2.0', text: lib('@e965/xlsx/LICENSE') },
  {
    name: 'Tesseract, tesseract.js-core and the English data from tessdata_fast',
    licence: 'Apache 2.0',
    text: lib('tesseract.js-core/LICENSE'),
  },
  { name: 'Leptonica, in Tesseract', licence: 'BSD 2-clause', text: asset('licences/Leptonica.txt') },
  { name: 'sql.js (SQLite itself is in the public domain)', licence: 'MIT', text: lib('sql.js/LICENSE') },
  { name: 'hyparquet', licence: 'MIT', text: lib('hyparquet/LICENSE') },
  { name: 'hyparquet-writer', licence: 'MIT', text: lib('hyparquet-writer/LICENSE') },
  { name: 'hyparquet-compressors', licence: 'MIT', text: lib('hyparquet-compressors/LICENSE') },
  { name: 'hysnappy', licence: 'MIT', text: lib('hysnappy/LICENSE') },
  { name: 'fzstd', licence: 'MIT', text: lib('fzstd/LICENSE') },
  { name: 'libheif and libde265', licence: 'LGPL 3.0', text: lib('libheif-js/LICENSE') },
  { name: 'GNU General Public License 3, which the LGPL refers to', licence: 'GPL 3.0', text: asset('licences/GPL-3.0.txt') },
  { name: 'UTIF2', licence: 'MIT', text: lib('utif2/LICENSE') },
  { name: 'pako', licence: 'MIT and Zlib', text: lib('pako/LICENSE') },
  { name: 'marked', licence: 'MIT', text: lib('marked/LICENSE') },
  { name: 'Mermaid', licence: 'MIT', text: lib('mermaid/LICENSE') },
  { name: 'Libraries inside Mermaid', licence: 'MIT, ISC, BSD and others', text: lib('mermaid/THIRD_PARTY_NOTICES') },
  { name: 'highlight.js', licence: 'BSD 3-clause', text: lib('highlight.js/LICENSE') },
  { name: 'gemoji', licence: 'MIT', text: lib(`gemoji/${fs.existsSync(lib('gemoji/license')) ? 'license' : 'LICENSE'}`) },
  { name: 'Temml', licence: 'MIT', text: lib('temml/LICENSE') },
  { name: 'js-yaml', licence: 'MIT', text: lib('js-yaml/LICENSE') },
  { name: 'smol-toml', licence: 'BSD 3-clause', text: lib('smol-toml/LICENSE') },
  { name: 'fflate', licence: 'MIT', text: lib('fflate/LICENSE') },
  { name: 'Figtree', licence: 'SIL Open Font License 1.1', text: asset('licences/Figtree-OFL.txt') },
  { name: 'Source Sans 3', licence: 'SIL Open Font License 1.1', text: asset('licences/SourceSans3-OFL.txt') },
  { name: 'Source Serif 4', licence: 'SIL Open Font License 1.1', text: asset('licences/SourceSerif4-OFL.txt') },
  { name: 'Source Code Pro', licence: 'SIL Open Font License 1.1', text: asset('licences/SourceCodePro-OFL.txt') },
  { name: 'DejaVu Sans', licence: 'Bitstream Vera and Arev licences', text: asset('licences/DejaVu.txt') },
];

/** The contents of THIRD-PARTY-NOTICES.txt, which is also packed into the page. */
export function noticesText() {
  const rule = '='.repeat(78);
  const intro = `Interchange includes the software and typefaces below. Each keeps its own licence.\n\n${LICENCES.map(l => `  ${l.name}: ${l.licence}`).join('\n')}\n`;
  const tidy = file =>
    fs
      .readFileSync(file, 'utf8')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+$/gm, '')
      .trim();
  return [intro, ...LICENCES.map(l => `${rule}\n${l.name}\n${rule}\n\n${tidy(l.text)}\n`)].join('\n\n');
}
