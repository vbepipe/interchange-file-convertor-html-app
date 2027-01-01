/**
 * @file Formats and conversions
 *
 * What can be opened, what can be saved, the route between, the settings, the guidance, and the functions for scripts.
 */

/** The five groups of formats, drawn as the five lines of the map. */
const LINES = { doc: 'Documents', text: 'Text', table: 'Tables', data: 'Data', image: 'Pictures' };

/* id: [name, line, extensions, opens, saves, good for, watch for] */
/** Every format by its id. This table feeds the map, the format list, the file picker and the detection by file name. */
const FORMATS = Object.fromEntries(
  Object.entries({
    pdf: [
      'PDF',
      'doc',
      'pdf',
      1,
      1,
      'Sharing and printing. It looks the same everywhere.',
      'Hard to edit. Convert to Word or Markdown to change the text.',
    ],
    docx: [
      'Word',
      'doc',
      'docx docm dotx dotm',
      1,
      1,
      'Editing together, with comments and tracked changes.',
      'Layout can shift between Word, Google Docs and LibreOffice.',
    ],
    doc: [
      'Word 97–2003',
      'doc',
      'doc dot',
      1,
      0,
      'Nothing new. Convert it to .docx to keep using it.',
      'Pictures inside old files are not read.',
    ],
    odt: [
      'OpenDocument',
      'doc',
      'odt ott',
      1,
      1,
      'LibreOffice, and offices that require open standards.',
      'Word opens it, but may adjust styles.',
    ],
    rtf: ['Rich Text', 'doc', 'rtf', 1, 1, 'Moving formatted text between very different programs.', 'Files with pictures grow large.'],
    epub: ['EPUB', 'doc', 'epub', 1, 1, 'E-readers and phones, where text should reflow.', 'Books locked with DRM cannot be opened.'],
    pptx: [
      'PowerPoint',
      'doc',
      'pptx pptm ppsx potx',
      1,
      1,
      'Slides. Headings become slides, lists become bullets.',
      'Animations and slide design are not read.',
    ],
    ppt: ['PowerPoint 97–2003', 'doc', 'ppt pps', 1, 0, 'Nothing new. Convert it to .pptx.', 'Only the text of each slide is read.'],
    odp: ['OpenDocument slides', 'doc', 'odp', 1, 0, 'LibreOffice Impress.', 'Slide design is not read.'],
    eml: ['Email', 'doc', 'eml', 1, 0, 'Archiving a message as PDF or text.', 'Attachments are listed, not included.'],
    msg: ['Outlook email', 'doc', 'msg', 1, 0, 'Reading Outlook messages without Outlook.', 'Attachments are listed, not included.'],
    md: [
      'Markdown',
      'text',
      'md markdown mdown mkd',
      1,
      1,
      'Notes, documentation, and text for AI tools.',
      'No fonts, colours or page layout.',
    ],
    html: [
      'Web page',
      'text',
      'html htm xhtml',
      1,
      1,
      'Publishing on the web, or pasting into a site editor.',
      'Pictures on other websites stay as links, unless you load them.',
    ],
    txt: ['Plain text', 'text', 'txt text log', 1, 1, 'Anything, anywhere. Just the words.', 'All formatting and pictures are dropped.'],
    tex: ['LaTeX', 'text', 'tex', 0, 1, 'Papers and theses with formulas.', 'Needs a LaTeX program to become a PDF.'],
    mht: ['Saved web page', 'text', 'mht mhtml', 1, 0, 'Pages saved from Chrome or Edge with their pictures.', ''],
    ipynb: ['Jupyter notebook', 'text', 'ipynb', 1, 0, 'Turning an analysis into a report.', 'Interactive outputs are not kept.'],
    srt: ['SRT subtitles', 'text', 'srt', 1, 1, 'Video players and editors.', ''],
    vtt: ['WebVTT subtitles', 'text', 'vtt', 1, 1, 'Subtitles for video on websites.', ''],
    xlsx: [
      'Excel',
      'table',
      'xlsx xlsm xltx xltm',
      1,
      1,
      'Sorting, formulas and charts.',
      'Cell colours, charts and macros are not carried over.',
    ],
    xls: ['Excel 97–2003', 'table', 'xls xlt', 1, 1, 'Old systems that insist on .xls.', 'Holds 65,536 rows at most.'],
    xlsb: ['Excel binary', 'table', 'xlsb', 1, 0, 'Very large workbooks in Excel.', ''],
    ods: ['OpenDocument sheet', 'table', 'ods fods', 1, 1, 'LibreOffice Calc.', ''],
    numbers: ['Apple Numbers', 'table', 'numbers', 1, 0, 'Opening a Mac spreadsheet on any computer.', 'Charts are not read.'],
    csv: ['CSV', 'table', 'csv', 1, 1, 'Moving one table between any two programs.', 'One sheet, no formatting, no formulas.'],
    tsv: ['TSV', 'table', 'tsv tab', 1, 1, 'Like CSV, for text full of commas.', ''],
    sqlite: ['SQLite', 'table', 'sqlite sqlite3 db db3', 1, 1, 'A whole database in one file.', ''],
    parquet: ['Parquet', 'table', 'parquet pq', 1, 1, 'Large tables for pandas, DuckDB or Spark.', 'Not for opening in Excel.'],
    dbf: ['dBase', 'table', 'dbf', 1, 0, 'Old databases and map data.', ''],
    json: ['JSON', 'data', 'json geojson webmanifest', 1, 1, 'Web apps, APIs and scripts.', 'Dates become text.'],
    jsonl: ['JSON Lines', 'data', 'jsonl ndjson', 1, 1, 'Logs, big exports and AI training sets.', 'One record per line.'],
    yaml: ['YAML', 'data', 'yaml yml', 1, 1, 'Settings files people edit by hand.', 'Comments are lost when converting.'],
    xml: ['XML', 'data', 'xml rss atom kml gpx plist xsd opml', 1, 1, 'Older business systems, feeds and GPS files.', ''],
    toml: ['TOML', 'data', 'toml', 1, 1, 'Settings for developer tools.', 'Has no empty values, so blanks are left out.'],
    sql: ['SQL', 'data', 'sql', 0, 1, 'Loading a table into a database.', 'Check the column types before running it.'],
    vcf: ['Contacts', 'data', 'vcf vcard', 1, 1, 'Phone and email address books.', 'Photos are not kept.'],
    ics: ['Calendar', 'data', 'ics ical', 1, 0, 'Listing events in a spreadsheet.', 'Repeating events appear once.'],
    jpg: ['JPG', 'image', 'jpg jpeg jfif', 1, 1, 'Photos to send or upload.', 'Slightly blurs text and sharp edges.'],
    png: ['PNG', 'image', 'png', 1, 1, 'Screenshots, logos and see-through pictures.', 'Large files for photos.'],
    webp: ['WebP', 'image', 'webp', 1, 1, 'Small pictures for websites.', 'Some older programs cannot open it.'],
    heic: ['HEIC', 'image', 'heic heif', 1, 0, 'iPhone photos. Convert to JPG to share them.', ''],
    avif: ['AVIF', 'image', 'avif', 1, 0, 'Very small web pictures.', ''],
    gif: ['GIF', 'image', 'gif', 1, 0, 'Simple animations.', 'Only the first frame is kept.'],
    svg: ['SVG', 'image', 'svg', 1, 0, 'Logos and drawings that scale to any size.', 'Converts to pixels.'],
    tiff: ['TIFF', 'image', 'tif tiff', 1, 1, 'Print shops, scanners and archives.', 'Very large files.'],
    bmp: ['BMP', 'image', 'bmp dib', 1, 1, 'Old Windows programs.', 'Very large files.'],
    ico: ['Icon', 'image', 'ico', 1, 1, 'Website and app icons, in all the usual sizes.', ''],
  }).map(([id, [name, line, exts, opens, saves, good, watch]]) => [
    id,
    { id, name, line, exts: exts.split(' '), ext: exts.split(' ')[0], opens: !!opens, saves: !!saves, good, watch },
  ]),
);
/** File extension to format id. */
const EXT_FORMAT = Object.create(null);
for (const f of Object.values(FORMATS)) for (const e of f.exts) EXT_FORMAT[e] ||= f.id;
/** How each format is read: as a document, a workbook, data or a PDF. Formats that are not listed are pictures. */
const KIND = {
  pdf: 'pdf',
  docx: 'doc',
  doc: 'doc',
  odt: 'doc',
  rtf: 'doc',
  epub: 'doc',
  pptx: 'doc',
  ppt: 'doc',
  odp: 'doc',
  eml: 'doc',
  msg: 'doc',
  html: 'doc',
  md: 'doc',
  txt: 'doc',
  mht: 'doc',
  ipynb: 'doc',
  srt: 'book',
  vtt: 'book',
  xlsx: 'book',
  xls: 'book',
  xlsb: 'book',
  ods: 'book',
  numbers: 'book',
  csv: 'book',
  tsv: 'book',
  sqlite: 'book',
  parquet: 'book',
  dbf: 'book',
  vcf: 'book',
  ics: 'book',
  json: 'data',
  jsonl: 'data',
  yaml: 'data',
  xml: 'data',
  toml: 'data',
};
/** The kind of a format id. */
const kindOf = fmt => KIND[fmt] || 'image';
/** The file types offered in the file picker. */
const ACCEPT = [
  ...new Set(
    Object.values(FORMATS)
      .filter(f => f.opens)
      .flatMap(f => f.exts),
  ),
  'zip',
  'gz',
  'traineddata',
]
  .map(e => '.' + e)
  .join(',');

/** Works out what a file really is from its contents; the name only breaks ties. */
function detectFormat(b, name = '') {
  const ext = splitName(name).ext;
  const byExt = EXT_FORMAT[ext];
  const h = latin1(b, 0, Math.min(b.length, 1100));
  if (!b.length) throw new UserError('This file is empty.');
  // a PDF may have a few bytes in front of its mark; a text that only mentions the mark is no PDF
  const mark = h.indexOf('%PDF-');
  if (!mark || (mark > 0 && (!byExt || byExt === 'pdf'))) return 'pdf';
  if (h.startsWith('{\\rtf')) return 'rtf';
  if (h.startsWith('SQLite format 3')) return 'sqlite';
  if (h.startsWith('PAR1')) return 'parquet';
  if (h.startsWith('\x1f\x8b')) return 'gz';
  if (h.startsWith('PK\x03\x04') || h.startsWith('PK\x05\x06')) {
    const names = [];
    try {
      fflate.unzipSync(b, {
        filter: f => {
          names.push(f.name);
          return false;
        },
      });
    } catch {
      throw new UserError('This file is damaged or incomplete, so it could not be opened.');
    }
    const has = re => names.some(n => re.test(n));
    if (has(/^word\/document/i)) return 'docx';
    if (has(/^xl\/workbook\.bin$/i)) return 'xlsb';
    if (has(/^xl\/workbook/i)) return 'xlsx';
    if (has(/^ppt\/presentation/i)) return 'pptx';
    if (has(/^META-INF\/container\.xml$/i)) return 'epub';
    if (names.includes('mimetype')) {
      const m = latin1(fflate.unzipSync(b, { filter: f => f.name === 'mimetype' }).mimetype || new Uint8Array());
      if (/opendocument\.text/.test(m)) return 'odt';
      if (/spreadsheet/.test(m)) return 'ods';
      if (/presentation/.test(m)) return 'odp';
      if (/epub/.test(m)) return 'epub';
    }
    if (ext === 'numbers' || has(/^Index\/CalculationEngine/)) return 'numbers';
    if (has(/^Index\/.*\.iwa$/) || ext === 'pages' || ext === 'key')
      throw new UserError(
        ext === 'key'
          ? 'Keynote files cannot be read outside Apple’s apps. In Keynote choose File, Export To, PowerPoint, then convert that.'
          : 'Pages files cannot be read outside Apple’s apps. In Pages choose File, Export To, Word, then convert that.',
      );
    return 'zip';
  }
  if (h.startsWith('\xd0\xcf\x11\xe0')) {
    const o = new OleFile(b);
    if (o.has('EncryptedPackage'))
      throw new UserError(
        'This Office file is locked with a password. Open it in Office, remove the password (File, Info, Protect), and try again.',
        'password',
      );
    if (o.has('WordDocument')) return 'doc';
    if (o.has('Workbook') || o.has('Book')) return 'xls';
    if (o.has('PowerPoint Document')) return 'ppt';
    if (o.children().some(e => /^__(properties|nameid|substg)/.test(e.name))) return 'msg';
    throw new UserError('This is an Office file of a kind this page cannot read.');
  }
  const img = sniffImage(b);
  if (img && img !== 'image/svg+xml' && !/emf|wmf/.test(img))
    return {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/gif': 'gif',
      'image/webp': 'webp',
      'image/bmp': 'bmp',
      'image/tiff': 'tiff',
      'image/x-icon': 'ico',
      'image/heic': 'heic',
      'image/avif': 'avif',
    }[img];
  if (img && /emf|wmf/.test(img))
    throw new UserError('Windows metafiles (.emf, .wmf) cannot be opened in a browser. Save the picture as PNG first.');
  if (byExt === 'xls' && /^\x09[\x00\x02\x04\x08]/.test(h)) return 'xls';
  if (byExt === 'dbf' || (/^[\x03\x30\x31\x43\x63\x83\x8b\xcb\xf5]/.test(h) && ext === 'dbf')) return 'dbf';
  // text of some kind: the contents decide when they are unmistakable
  const { text } = decodeText(b.length > 65536 ? b.subarray(0, 65536) : b);
  const t = text.replace(/^\ufeff/, '').trimStart();
  const nul = (h.match(/\x00/g) || []).length;
  if (nul > h.length * 0.1 && !/^(utf-16)/.test(decodeText(b.subarray(0, 4096)).encoding))
    throw new UserError(
      ['doc', 'xls', 'ppt'].includes(byExt)
        ? 'This file is damaged, or from a version of Office before 1997. Open it in LibreOffice, save it in a current format, and try again.'
        : ext && !byExt
          ? `“.${ext}” files are not something this page can read.`
          : byExt
            ? `This does not look like a real .${ext} file. It may be damaged, or have the wrong ending.`
            : 'This file is not in a format this page can read.',
    );
  if (/^BEGIN:VCARD/i.test(t)) return 'vcf';
  if (/^BEGIN:VCALENDAR/i.test(t)) return 'ics';
  if (/^WEBVTT/.test(t)) return 'vtt';
  if (/^(\d+\s*\n)?\d{1,2}:\d\d:\d\d[,.]\d{3}\s*-->/.test(t)) return 'srt';
  if (byExt && !['txt', 'xml'].includes(byExt) && byExt !== 'svg') {
    if (byExt === 'json' && /^\s*[{[]/.test(t) && !/^\s*\[/.test(t) && looksLikeLines(t)) return 'jsonl';
    return byExt;
  }
  if (/^<svg[\s>]|^<\?xml[^>]*\?>\s*(<!--[\s\S]*?-->\s*)?(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(t)) return 'svg';
  if (/^<!DOCTYPE html|^<html[\s>]|^<(head|body|div|p|h1|table|article|section|ul)[\s>]/i.test(t)) return 'html';
  if (/^<\?xml|^<[A-Za-z_][\w.:-]*[\s>/]/.test(t) && byExt !== 'txt') {
    return /<html[\s>]/i.test(t.slice(0, 600)) ? 'html' : 'xml';
  }
  if (
    /^(From |Received:|Return-Path:|MIME-Version:|Delivered-To:|Message-ID:|Subject:.*\n[\w-]+:)/im.test(t.slice(0, 400)) &&
    /^(from|to|subject|date):/im.test(t.slice(0, 4000)) &&
    ext !== 'txt'
  )
    return 'eml';
  if (byExt) return byExt;
  if (/^[{[]/.test(t)) {
    try {
      JSON.parse(b.length > 65536 ? decodeText(b).text : text);
      return 'json';
    } catch {
      if (looksLikeLines(t)) return 'jsonl';
    }
  }
  if (/^---\s*\n[\w"'-]+\s*:/.test(t) && !/\n---\s*\n[\s\S]*\S/.test(t.slice(4))) return 'yaml';
  if (looksLikeMarkdown(t)) return 'md';
  const s = sniffDelimiter(t);
  if (s.sure && t.split('\n').length > 2) return s.delim === '\t' ? 'tsv' : 'csv';
  return 'txt';
}
/** True when a text starts with one JSON object per line. */
const looksLikeLines = t => {
  const l = t
    .split('\n')
    .filter(x => x.trim())
    .slice(0, 3);
  if (l.length < 2) return false;
  try {
    l.slice(0, 2).forEach(x => {
      const v = JSON.parse(x);
      if (typeof v !== 'object') throw 0;
    });
    return true;
  } catch {
    return false;
  }
};

/* ---------- opening ---------- */

/** The number given to the last opened file. */
let sourceSeq = 0;
/* ---------- pictures and style sheets that belong to a text ---------- */

/** A path in a form that can be compared: / between folders, no drive letter, no difference between capitals or between ways to write é. */
const pathKey = path =>
  path
    .replace(/\\/g, '/')
    .replace(/^file:\/+/i, '')
    .replace(/^[a-z]:\//i, '')
    .normalize('NFC')
    .toLowerCase();
/** The last part of a path. */
const fileName = path => path.slice(path.lastIndexOf('/') + 1);
/** Formats whose text can name pictures beside it. */
const namesPictures = fmt => ['md', 'html', 'ipynb', 'txt'].includes(fmt);

/** Files that came along with a text. Finds the one that the text means, even when folders, capitals or separators differ. */
class Beside {
  constructor() {
    this.files = new Map(); // by path
    this.names = new Map(); // by file name, because people often drop the pictures without their folders
  }
  add(path, bytes) {
    const key = pathKey(path);
    this.files.set(key, bytes);
    const name = fileName(key);
    this.names.set(name, [...(this.names.get(name) || []).filter(x => x.key !== key), { key, bytes }]);
  }
  /** The bytes of the file that the text at `from` calls `ref`, or null. */
  find(from, ref) {
    const forms = uniq([ref, ref.split(/[?#]/)[0]]).flatMap(r => uniq([pathKey(decodeUri(r)), pathKey(r)]));
    for (const want of forms) {
      const exact = this.files.get(joinPath(pathKey(from), want)) || this.files.get(want.replace(/^(\.{0,2}\/)+/, ''));
      if (exact) return exact;
    }
    for (const want of forms) {
      const same = this.names.get(fileName(want));
      if (!same) continue;
      // several files with this name: the one whose folders agree the most
      const folders = want.split('/').reverse();
      const agree = key => {
        const k = key.split('/').reverse();
        let n = 0;
        while (n < k.length && k[n] === folders[n]) n++;
        return n;
      };
      return same.toSorted((a, b) => agree(b.key) - agree(a.key))[0].bytes;
    }
    return null;
  }
}

/** One chosen file. Parsing happens on first use and is remembered per set of reading options. */
class Source {
  /** How long the first look at a PDF may take, in seconds. More than a thousand real ones took two at most. */
  static patience = 30;
  constructor(name, bytes, fmt) {
    this.id = ++sourceSeq;
    this.name = name;
    this.base = safeName(splitName(name).base);
    this.bytes = bytes;
    this.size = bytes.length;
    this.fmt = fmt;
    this.kind = kindOf(fmt);
    this.opts = {};
    this.memo = new Map();
    this.info = {};
    this.path = name;
    this.beside = new Beside(); // pictures and style sheets that came along with it
    this.web = new Map(); // pictures loaded from websites, by address
    this.life = new AbortController(); // ends the PDF engines of this file
  }
  /**
   * Does something once and remembers the result. When it is under way for another conversion, this one waits for it too. If that
   * one is stopped, the work begins again for this one.
   */
  async once(key, make) {
    const busy = this.memo.get(key);
    if (busy) {
      try {
        return await busy;
      } catch (e) {
        if (e?.name !== 'AbortError') throw e;
      }
      return this.once(key, make);
    }
    const work = make();
    this.memo.set(key, work);
    try {
      return await work;
    } catch (e) {
      if (this.memo.get(key) === work) this.memo.delete(key);
      throw e;
    }
  }
  /** The file as text, in the encoding that was found or chosen. */
  get text() {
    return decodeText(this.bytes, this.opts.encoding).text;
  }
  /** The bytes of a picture or style sheet that the text of this file names, or null. */
  resolve(ref) {
    return this.web.get(ref) || this.beside.find(this.path, ref);
  }
  /** Whether the text of this file names a file, whatever folder it gives. */
  mentions(name) {
    this.names ??= decodeText(this.bytes)
      .text.replace(/(?:%[\da-f]{2})+/gi, decodeUri)
      .replaceAll('&amp;', '&')
      .normalize('NFC')
      .toLowerCase();
    const want = name.normalize('NFC').toLowerCase();
    for (let i = this.names.indexOf(want); i >= 0; i = this.names.indexOf(want, i + 1))
      if (/(?:^|[/\\(<"'=[,]|\]:|[(=,[:]\s+)$/.test(this.names.slice(Math.max(0, i - 4), i))) return true;
    return false;
  }
  /** Looks at the first pages of a PDF: is there text, or is it a scan? */
  async inspectPdf() {
    const p = await this.pdf();
    this.info.pages = p.pages;
    const n = Math.min(3, p.pages);
    let scans = 0;
    for (let i = 1; i <= n; i++)
      try {
        if ((await readPdfPage(p, i, { pictures: false })).scan) scans++;
      } catch {
        /* reported when converting */
      }
    this.info.scan = scans === n;
    return true;
  }
  /** A quick look, so the page can describe the file and suggest what to do. */
  inspect(cx = {}) {
    return this.look(cx).catch(e => {
      throw explained(e);
    });
  }
  /** The work of inspect(). */
  async look(cx) {
    if (this.kind === 'pdf') {
      // a damaged page can keep the engine busy without end, and fill the memory
      if (await Promise.race([this.inspectPdf(), sleep(Source.patience * 1000)])) return this;
      this.close();
      throw new UserError(
        `The first pages of this PDF could not be read within ${Source.patience} seconds, so it is probably damaged. Open it in a PDF program, print it to a new PDF, and convert that one.`,
      );
    } else if (this.kind === 'image') {
      const p = await this.picture();
      this.info.w = Math.round(p.frames[0].w);
      this.info.h = Math.round(p.frames[0].h);
      this.info.frames = p.frames.length;
    } else if (this.kind === 'book') {
      const b = await this.book({}, cx);
      this.info.sheets = b.sheets.length;
      this.info.names = b.sheets.map(s => s.name);
      this.info.rows = Math.max(0, (b.sheets[0]?.rows.length || 0) - (b.sheets[0]?.head ? 1 : 0));
      this.info.hidden = b.hiddenList?.length || 0;
      this.info.unsaved = b.unsaved || 0;
      this.info.contacts = b.sheets.some(s => contactColumns(s));
      this.info.cues = !!b.cues;
      this.info.timed = !b.cues && b.sheets.some(s => cueColumns(s));
      this.info.cols = b.sheets[0]?.rows[0]?.length || 0;
    } else if (this.kind === 'data') {
      const d = await this.data({}, cx);
      this.info.records = Array.isArray(d.value) ? d.value.length : null;
    } else {
      const d = await this.doc({}, cx);
      this.info.words = (blocksText(d.blocks).match(/[\p{L}\p{N}]+/gu) || []).length;
      this.info.tables = docTables(d).length;
      this.info.pictures = docImages(d).filter(i => i.bytes).length;
      const away = docImages(d).filter(i => !i.bytes && !i.broken);
      this.info.remote = uniq(away.map(i => i.url || '').filter(u => /^(https?:)?\/\//i.test(u)));
      this.info.undrawn = d.undrawn || [];
      this.info.broken = d.broken || [];
      this.info.missing = uniq(
        away
          .filter(i => !/^(https?:)?\/\//i.test(i.url || ''))
          .map(i => decodeUri((i.url || '').split(/[?#]/)[0].split(/[/\\]/).pop()))
          .filter(Boolean),
      );
      this.info.slides = d.slides ? d.blocks.filter(b => b.slide).length : 0;
      this.info.title = d.meta?.title;
      this.info.formulas = hasMath(d);
      this.info.losses = d.losses || [];
      this.info.footnotes = Object.keys(d.notes || {}).length;
    }
    return this;
  }
  /** The PDF, opened. */
  pdf() {
    return this.once('pdf', () => openPdf(this.bytes, { password: this.opts.password, signal: this.life.signal }));
  }
  /** The picture, decoded: one frame, or several for TIFF. */
  picture() {
    return this.once('picture', () => openPicture(this.bytes, sniffImage(this.bytes) || IMG_MIME[this.fmt] || 'image/png'));
  }

  /** The file as a document. */
  async doc(o = {}, cx = {}) {
    if (this.kind === 'pdf') {
      const p = await this.pdf();
      const pages = parsePages(o.pages, p.pages);
      const key = `doc|${pages.join()}|${o.keepHeaders ? 1 : 0}|${o.ocr || 'auto'}|${o.lang || 'eng'}|${o.pictures === false ? 0 : 1}`;
      return this.once(key, async () => {
        const d = await docFromPdf(p, {
          pages,
          headers: !!o.keepHeaders,
          pictures: o.pictures !== false,
          ocr: o.ocr === 'off' ? null : pdfOcr(p, { lang: o.lang || 'eng', ...cx }),
          ...cx,
        });
        this.info.lostPages = d.lostPages;
        return d;
      });
    }
    if (this.kind === 'book') {
      const b = await this.book(o, cx);
      return docFromBook(b);
    }
    if (this.kind === 'data') {
      const d = await this.data(o, cx);
      const v = d.value;
      const flat = Array.isArray(v) && v.length && v.every(isObj);
      return flat ? docFromBook(bookFromData(v, { split: false, name: this.base })) : docFromData(v, { title: words1(this.base) });
    }
    if (this.kind === 'image')
      return this.once(`ocr|${o.lang || 'eng'}`, async () => {
        const p = await this.picture();
        const d = await docFromPictures(p.frames, { lang: o.lang || 'eng', ...cx });
        if (!d.words)
          throw new UserError('No text was found in this picture. To keep the picture itself, choose PDF, Word, PNG or JPG.', 'no-text');
        return d;
      });
    const env = {
      resolve: p => this.resolve(p),
      mainOnly: this.fmt === 'html' && o.mainOnly !== false,
      breaks: !!o.breaks,
      notes: o.notes !== false,
    };
    const key = `doc|${env.mainOnly}|${env.breaks}|${env.notes}|${o.asMarkdown}|${this.opts.encoding || ''}`;
    return this.once(key, async () => {
      const d = await this.readDoc(o, env);
      fillContents(d);
      await checkPictures(d);
      await colourCode(d);
      await drawDiagrams(d);
      return d;
    });
  }
  /** Reads the document out of a file, whatever its format. */
  async readDoc(o, env) {
    switch (this.fmt) {
      case 'docx':
        return new DocxReader(unzip(this.bytes), env).read();
      case 'doc':
        return docFromDoc(this.bytes);
      case 'odt':
      case 'odp':
        return new OdfReader(unzip(this.bytes), env).read();
      case 'rtf':
        return docFromRtf(this.bytes);
      case 'epub':
        return docFromEpub(unzip(this.bytes), env);
      case 'pptx':
        return new PptxReader(unzip(this.bytes), env).read();
      case 'ppt':
        return docFromPpt(this.bytes);
      case 'eml':
        return docFromEml(this.bytes);
      case 'mht':
        return docFromEml(this.bytes, { web: true });
      case 'msg':
        return docFromMsg(this.bytes);
      case 'html':
        return tidyDoc(docFromHtml(this.text, env));
      case 'md':
        return docFromMarkdown(this.text, env);
      case 'ipynb':
        return docFromNotebook(this.text, env);
      case 'txt':
        return o.asMarkdown === true || (o.asMarkdown === undefined && looksLikeMarkdown(this.text))
          ? docFromMarkdown(this.text, env)
          : docFromText(this.text);
      default:
        throw new UserError('This file cannot be read as a document.');
    }
  }
  /** The file as a workbook. Documents give their tables. */
  async book(o = {}, cx = {}) {
    if (this.kind === 'pdf' || this.kind === 'doc' || this.kind === 'image')
      return bookFromDoc(await this.doc(o, cx), { scope: o.scope || 'auto' });
    if (this.kind === 'data') {
      const d = await this.data(o, cx);
      let v = d.value;
      let name = words1(this.base);
      while (isObj(v) && Object.keys(v).length === 1 && typeof Object.values(v)[0] === 'object' && Object.values(v)[0]) {
        name = Object.keys(v)[0];
        v = Object.values(v)[0];
      }
      const b = bookFromData(v, { name: name || 'Data', split: o.split !== false });
      if (this.fmt === 'xml')
        b.sheets.forEach(s => {
          s.textual = true;
        });
      return b;
    }
    const all = await this.once(`book|${o.delim || ''}|${o.hidden ? 1 : 0}|${this.opts.encoding || ''}`, async () => {
      switch (this.fmt) {
        case 'csv':
        case 'tsv':
          return bookFromCsv(this.text, { delim: o.delim, name: this.base.slice(0, 31) });
        case 'vcf':
          return bookFromVcf(this.text);
        case 'ics':
          return bookFromIcs(this.text);
        case 'srt':
        case 'vtt':
          return bookFromSubtitles(this.text);
        case 'sqlite':
          return bookFromSqlite(this.bytes, cx);
        case 'parquet':
          return bookFromParquet(this.bytes, { name: this.base.slice(0, 31), ...cx });
        default: {
          const book = await bookFromSpreadsheet(this.bytes, { fmt: this.fmt, hidden: o.hidden, password: this.opts.password, ...cx });
          if (this.fmt === 'dbf' && book.sheets.length) book.sheets[0].name = this.base.slice(0, 31); // the one format here whose table has no name
          return book;
        }
      }
    });
    if (!all.sheets.some(s => s.rows.length)) throw new UserError('This file has no data in it.');
    let sheets = all.sheets;
    if (o.sheet !== undefined && o.sheet !== 'all' && sheets[+o.sheet]) sheets = [sheets[+o.sheet]];
    if (o.header === 'yes' || o.header === 'no') sheets = sheets.map(s => ({ ...s, head: o.header === 'yes' && s.rows.length > 0 }));
    return { ...all, sheets };
  }
  /** The file as data. */
  async data(o = {}, cx = {}) {
    if (this.kind === 'data')
      return this.once('data', async () => {
        const t = this.text;
        const value =
          this.fmt === 'json'
            ? parseJson(t)
            : this.fmt === 'jsonl'
              ? parseJsonLines(t)
              : this.fmt === 'yaml'
                ? await parseYaml(t)
                : this.fmt === 'toml'
                  ? await parseToml(t)
                  : xmlToData(t);
        return { kind: 'data', value, meta: {} };
      });
    if (this.kind === 'book') return dataFromBook(await this.book(o, cx), { nested: !!o.nested });
    return { kind: 'data', value: dataFromDoc(await this.doc(o, cx)), meta: {} };
  }
  /** Pages or pictures as canvases, one at a time to keep memory low. */
  async *canvases(o = {}, cx = {}) {
    if (this.kind === 'image') {
      const p = await this.picture();
      for (const [i, f] of p.frames.entries()) {
        let c = f.canvas;
        if (p.vector && o.max && o.max > Math.max(c.width, c.height))
          c = await toCanvas(f.bytes, f.mime, { scale: o.max / Math.max(f.w, f.h), max: 8000 });
        yield { canvas: c, no: i + 1, of: p.frames.length, frame: f };
      }
      return;
    }
    let p;
    if (this.kind === 'pdf') p = await this.pdf();
    else {
      const layout = { page: o.page, orientation: o.orientation, font: o.font, size: o.size };
      const reading = Object.keys(OPTIONS)
        .filter(id => OPTIONS[id].on === 'source')
        .map(id => o[id]);
      const { signal } = this.life;
      p = await this.once(`asPdf|${JSON.stringify([layout, reading])}`, async () => {
        const d = await this.doc(o, cx);
        checkLength(d, 50, 'page');
        return openPdf(await writePdf(d, layout), { signal });
      });
    }
    const pages = parsePages(this.kind === 'pdf' ? o.pages : '', p.pages);
    const scale = (+o.dpi || 150) / 72;
    if (this.kind !== 'pdf' && pages.length > 200)
      throw new UserError(
        `This would make ${plural(pages.length, 'picture')}. Convert it to PDF first, then turn only the pages you need into pictures.`,
      );
    for (const [i, n] of pages.entries()) {
      cx.signal?.throwIfAborted();
      cx.progress?.('Drawing pages', i / pages.length);
      yield { canvas: await renderPdfPage(p, n, scale, { max: 9000 }), no: n, of: p.pages, w: 0 };
    }
  }
  /** Forgets everything read so far and frees the memory of open PDFs. The source can still be used: it then reads the file again. */
  close() {
    this.life.abort();
    this.life = new AbortController();
    this.memo.clear();
  }
  /** After a stop: closes a PDF whose engine is stuck, so that the next conversion opens it anew. */
  async recover() {
    const pdf = await this.memo.get('pdf')?.catch(() => null);
    if (pdf && !(await pdf.answers().catch(() => true))) this.close();
  }
}
/** A file name as words: "annual_report" becomes "annual report". */
const words1 = s => s.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
/** "1-3, 7" to [1,2,3,7]; empty means every page. */
function parsePages(text, total) {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  if (!text?.trim()) return all;
  const out = new Set();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)?(?:([-–])(\d+)?)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new UserError(`“${part}” is not a page number. Try something like 1-3, 7.`);
    const a = +(m[1] || 1);
    const z = m[2] ? +(m[3] || total) : a;
    for (let i = Math.max(1, Math.min(a, z)); i <= Math.min(total, Math.max(a, z)); i++) out.add(i);
  }
  if (!out.size) throw new UserError(`This file has ${plural(total, 'page')}, so “${text}” matches none of them.`);
  return [...out].sort((a, b) => a - b);
}

/* ---------- options a person can change ---------- */

/** The paper size used when the source has none of its own. */
const pageDefault = () => (localPage() === 'A4' ? 'A4' : 'US Letter');
/** Every setting a person can change. Settings with on: 'source' change how a file is read and belong to that file; the others are remembered as preferences. docs/formats.md lists them. */
const OPTIONS = {
  // how the source is read
  pages: { label: 'Pages', type: 'text', def: '', hint: 'All pages, or 1-3, 7', on: 'source' },
  ocrLang: {
    label: 'Language of the scan',
    short: 'language',
    type: 'select',
    def: 'eng',
    on: 'source',
    values: () => [
      ...[...Ocr.langs].map(([c, l]) => [c, l.name]),
      ...(Ocr.langs.size > 1 ? [[[...Ocr.langs.keys()].join('+'), 'All of these']] : []),
    ],
  },
  keepHeaders: { label: 'Keep repeated page headers and footers', short: 'page headers', type: 'toggle', def: false, on: 'source' },
  mainOnly: { label: 'Main text only, without menus and footers', short: 'main text', type: 'toggle', def: true, on: 'source' },
  breaks: { label: 'Keep every line break', short: 'line breaks', type: 'toggle', def: false, on: 'source' },
  asMarkdown: {
    label: 'Read # and ** as formatting',
    short: 'formatting marks',
    type: 'toggle',
    def: s => looksLikeMarkdown(s.text),
    on: 'source',
  },
  notes: { label: 'Include speaker notes', short: 'speaker notes', type: 'toggle', def: true, on: 'source' },
  sheet: {
    label: 'Sheets',
    type: 'select',
    def: 'all',
    on: 'source',
    values: s => [['all', 'All sheets'], ...(s.info.names || []).map((n, i) => [String(i), n])],
  },
  hidden: { label: 'Include hidden sheets', short: 'hidden sheets', type: 'toggle', def: false, on: 'source' },
  header: {
    label: 'First row',
    short: 'column names',
    type: 'select',
    def: 'auto',
    on: 'source',
    values: [
      ['auto', 'Decide for me'],
      ['yes', 'Column names'],
      ['no', 'Data'],
    ],
  },
  delim: {
    label: 'Values are separated by',
    short: 'separator read',
    type: 'select',
    def: 'auto',
    on: 'source',
    values: [
      ['auto', 'Decide for me'],
      [',', 'Commas'],
      [';', 'Semicolons'],
      ['\t', 'Tabs'],
      ['|', 'Pipes |'],
    ],
  },
  encoding: {
    label: 'Text encoding',
    type: 'select',
    def: 'auto',
    on: 'source',
    values: [
      ['auto', 'Decide for me'],
      ['utf-8', 'UTF-8'],
      ['windows-1252', 'Western (Windows)'],
      ['windows-1250', 'Central European'],
      ['windows-1251', 'Cyrillic'],
      ['shift_jis', 'Japanese (Shift-JIS)'],
      ['gbk', 'Chinese (GBK)'],
      ['big5', 'Chinese (Big5)'],
      ['euc-kr', 'Korean'],
    ],
  },
  how: {
    label: 'Picture',
    short: 'picture or text',
    type: 'select',
    def: 'text',
    on: 'source',
    values: [
      ['text', 'Read the text in it'],
      ['picture', 'Place the picture itself'],
      ['both', 'Both'],
    ],
  },
  scope: {
    label: 'What to take',
    short: 'what to take',
    type: 'select',
    def: 'auto',
    on: 'source',
    values: [
      ['auto', 'Tables only'],
      ['all', 'Tables and all other text'],
    ],
  },
  // how the result is written
  page: {
    label: 'Page size',
    type: 'select',
    def: 'auto',
    values: () => [
      ['auto', `Automatic (${pageDefault()} if unsure)`],
      ['A4', 'A4'],
      ['Letter', 'US Letter'],
      ['Legal', 'US Legal'],
      ['A3', 'A3'],
      ['A5', 'A5'],
    ],
  },
  orientation: {
    label: 'Direction',
    type: 'select',
    def: 'auto',
    values: [
      ['auto', 'Automatic'],
      ['portrait', 'Upright'],
      ['landscape', 'Sideways'],
    ],
  },
  font: {
    label: 'Typeface',
    type: 'select',
    def: 'auto',
    values: [
      ['auto', 'Like the original'],
      ['sans', 'Sans-serif'],
      ['serif', 'Serif'],
    ],
  },
  size: {
    label: 'Text size',
    type: 'select',
    def: 'normal',
    values: [
      ['small', 'Small'],
      ['normal', 'Normal'],
      ['large', 'Large'],
    ],
  },
  margins: {
    label: 'Margins',
    type: 'select',
    def: 'normal',
    values: [
      ['narrow', 'Narrow'],
      ['normal', 'Normal'],
      ['wide', 'Wide'],
    ],
  },
  numbers: { label: 'Page numbers', type: 'toggle', def: true },
  docNumbers: { label: 'Page numbers', type: 'toggle', def: false },
  imgPage: {
    label: 'Page size',
    type: 'select',
    def: 'fit',
    values: [
      ['fit', 'Fit the picture'],
      ['A4', 'A4'],
      ['Letter', 'US Letter'],
    ],
  },
  images: {
    label: 'Pictures',
    type: 'select',
    def: 'files',
    values: [
      ['files', 'In an images folder (ZIP)'],
      ['embed', 'Inside the file'],
      ['none', 'Leave out'],
    ],
  },
  htmlImages: {
    label: 'Pictures',
    type: 'select',
    def: 'embed',
    values: [
      ['embed', 'Inside the file'],
      ['files', 'In an images folder (ZIP)'],
      ['none', 'Leave out'],
    ],
  },
  htmlStyle: {
    label: 'Style',
    short: 'style',
    type: 'select',
    def: 'page',
    values: [
      ['page', 'A finished page'],
      ['bare', 'Clean code only, no styling'],
    ],
  },
  front: { label: 'Title and author at the top (front matter)', short: 'front matter', type: 'toggle', def: false },
  links: { label: 'Show link addresses', short: 'link addresses', type: 'toggle', def: true },
  layout: {
    label: 'Arrange the text',
    short: 'spacing',
    type: 'select',
    def: 'flow',
    values: [
      ['flow', 'In reading order'],
      ['layout', 'Spaced like the page'],
    ],
  },
  csvDelim: {
    label: 'Separate values with',
    short: 'separator',
    type: 'select',
    def: ',',
    values: [
      [',', 'Commas'],
      [';', 'Semicolons (Excel in Europe)'],
      ['|', 'Pipes |'],
    ],
  },
  csvValues: {
    label: 'Numbers and dates',
    short: 'number style',
    type: 'select',
    def: 'clean',
    values: [
      ['clean', 'Plain, for other programs'],
      ['shown', 'As shown in the sheet'],
    ],
  },
  bom: { label: 'Mark as UTF-8 so Excel shows accents', short: 'accents in Excel', type: 'toggle', def: 'auto' },
  noFormulas: { label: 'Stop texts from running as formulas', short: 'safe formulas', type: 'toggle', def: false },
  types: { label: 'Turn numbers and dates into real values', short: 'real numbers and dates', type: 'toggle', def: true },
  split: { label: 'Give nested lists a sheet of their own', short: 'nested lists', type: 'toggle', def: true },
  indent: {
    label: 'Indentation',
    type: 'select',
    def: '2',
    values: [
      ['2', 'Indented, 2 spaces'],
      ['4', 'Indented, 4 spaces'],
      ['tab', 'Indented, tabs'],
      ['none', 'Compact'],
    ],
  },
  nested: { label: 'Turn “a.b” columns into nested objects', short: 'nested objects', type: 'toggle', def: false },
  dialect: {
    label: 'Database',
    type: 'select',
    def: 'postgres',
    values: [
      ['postgres', 'PostgreSQL'],
      ['mysql', 'MySQL or MariaDB'],
      ['sqlite', 'SQLite'],
      ['mssql', 'SQL Server'],
    ],
  },
  tidy: { label: 'Tidy column names (unit_price)', short: 'column names', type: 'toggle', def: true },
  shape: {
    label: 'Slide shape',
    type: 'select',
    def: '16:9',
    values: [
      ['16:9', 'Widescreen 16:9'],
      ['4:3', 'Standard 4:3'],
    ],
  },
  dpi: {
    label: 'Sharpness',
    type: 'select',
    def: '150',
    values: [
      ['96', 'Screen, 96 dpi'],
      ['150', 'Good, 150 dpi'],
      ['200', 'High, 200 dpi'],
      ['300', 'Print, 300 dpi'],
    ],
  },
  max: {
    label: 'Longest side',
    short: 'size',
    type: 'select',
    def: '0',
    values: [
      ['0', 'Keep the size'],
      ['4000', '4000 px'],
      ['2560', '2560 px'],
      ['1920', '1920 px'],
      ['1280', '1280 px'],
      ['800', '800 px'],
      ['400', '400 px'],
    ],
  },
  quality: {
    label: 'Quality',
    type: 'select',
    def: '0.88',
    values: [
      ['0.95', 'Best'],
      ['0.88', 'High'],
      ['0.75', 'Medium, smaller file'],
      ['0.55', 'Low, smallest file'],
    ],
  },
};

/* ---------- saving ---------- */

/** The media type of each result. */
const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
  epub: 'application/epub+zip',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  html: 'text/html',
  md: 'text/markdown',
  txt: 'text/plain',
  tex: 'application/x-tex',
  srt: 'application/x-subrip',
  vtt: 'text/vtt',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  jsonl: 'application/x-ndjson',
  yaml: 'application/yaml',
  xml: 'application/xml',
  toml: 'application/toml',
  sql: 'application/sql',
  sqlite: 'application/vnd.sqlite3',
  parquet: 'application/vnd.apache.parquet',
  vcf: 'text/vcard',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  zip: 'application/zip',
};

/** Pictures placed in a document, for when the picture itself is wanted. */
async function pictureDoc(src) {
  const p = await src.picture();
  const blocks = [];
  for (const f of p.frames) {
    let bytes = f.bytes;
    let mime = f.mime;
    if (!bytes || !['image/png', 'image/jpeg'].includes(mime)) ({ bytes, mime } = await encodePicture(f.canvas, 3000));
    blocks.push(
      para([{ t: 'img', bytes, mime, w: Math.min(f.w, 760), h: f.h * Math.min(1, 760 / f.w), alt: words1(src.base) }], { align: 'center' }),
    );
  }
  return mkDoc(blocks, { title: words1(src.base) });
}
/** The document behind any source. For a picture, option `how` decides between its text, the picture itself, or both. */
async function sourceDoc(src, o, cx) {
  if (src.kind !== 'image') return src.doc(o, cx);
  if (o.how === 'picture') return pictureDoc(src);
  const t = await src.doc(o, cx);
  if (o.how !== 'both') return t;
  const p = await pictureDoc(src);
  return { ...t, blocks: [...p.blocks, ...t.blocks] };
}
/** For formats that can hold a picture: when there is nothing to read in it, the picture itself goes in. */
const sourceOrPicture = (src, o, cx) =>
  sourceDoc(src, o, cx).catch(e => {
    if (e.code !== 'no-text') throw e;
    cx.note?.('No text was found in this picture, so the picture itself was placed in the file.');
    return pictureDoc(src);
  });
/** Refuses tables so long that nobody could use their pages or slides. The largest would also take all of the browser's memory. */
function checkLength(doc, rowsEach, noun) {
  const rows = sum(docTables(doc).map(t => t.table.rows.length));
  if (rows > 60000)
    throw new UserError(
      `This has ${plural(rows, 'row')}, which would make more than ${plural(Math.floor(rows / rowsEach / 100) * 100, noun)}. Choose Excel, CSV or a database instead, or convert one sheet at a time.`,
    );
}
/** Gives a document without a title the name of its file. */
const withTitle = (doc, src) => (doc.meta?.title ? doc : { ...doc, meta: { ...doc.meta, title: words1(src.base) } });

/** A text result together with the pictures saved beside it. */
const textDoc = (src, r, ext) => {
  const files = Object.entries(r.files || {});
  return [{ name: `${src.base}.${ext}`, text: r.text }, ...files.map(([name, bytes]) => ({ name, bytes, extra: true }))];
};
/** One file for each sheet, for formats that hold a single table. */
const perSheet = async (src, o, cx, ext, make) => {
  const b = await src.book(o, cx);
  const name = namer();
  const list = b.sheets.filter(s => s.rows.length);
  if (!list.length) throw new UserError('There is no table here to save.');
  return Promise.all(
    list.map(async s => {
      const r = await make(s, b);
      return {
        name: list.length === 1 ? `${src.base}.${ext}` : name(safeName(`${src.base} - ${s.name}`), `.${ext}`),
        ...(r instanceof Uint8Array ? { bytes: r } : { text: r }),
      };
    }),
  );
};
/** One CSV or TSV file per sheet, with a warning when a spreadsheet would run some of its texts as formulas. */
const csvFiles = async (src, o, cx, ext, options) => {
  let formulas = 0;
  const files = await perSheet(src, o, cx, ext, sheet => {
    const made = writeCsv(sheet, { ...options, values: o.csvValues, harmless: !!o.noFormulas });
    formulas += made.formulas;
    return made.text;
  });
  if (formulas)
    cx.note?.(
      `${plural(formulas, 'text')} here ${formulas === 1 ? 'starts' : 'start'} like a formula, and Excel would run ${formulas === 1 ? 'it' : 'them'}. If the file comes from a stranger, turn on “${OPTIONS.noFormulas.label}” in the settings.`,
    );
  return files;
};
/** Says so when a picture had to be made smaller, because it is more than this browser can draw. */
const tellSmaller = ({ full, width, height }, o, cx) => {
  if (!full || (+o.max && +o.max <= Math.max(width, height))) return;
  const size = (w, h) => `${w.toLocaleString('en')} × ${h.toLocaleString('en')}`;
  cx.note?.(
    `This browser cannot draw a picture of ${size(...full)} pixels, so it was made smaller: ${size(width, height)}. A computer keeps the full size.`,
  );
};
/** One picture for each page or frame. */
const pageFiles = async (src, o, cx, kind) => {
  const out = [];
  for await (const p of src.canvases({ ...o, max: +o.max || 0 }, cx)) {
    const f = p.frame;
    const same = f?.bytes && f.mime === MIME[kind] && !+o.max && !o.recode;
    if (!same) tellSmaller(p.canvas, o, cx);
    const bytes = same ? f.bytes : await encodeImage(p.canvas, kind, { quality: +o.quality || 0.9, max: +o.max || 0 });
    out.push({
      name:
        p.of > 1
          ? `${src.base} - page ${String(p.no).padStart(String(p.of).length, '0')}.${kind === 'tiff' ? 'tif' : kind}`
          : `${src.base}.${kind === 'tiff' ? 'tif' : kind}`,
      bytes,
    });
    await maybeBreathe();
  }
  return out;
};

/** Settings shared by the word-processor formats. */
const DOC_OPTS = ['page', 'orientation', 'font'];
/** Settings shared by the picture formats. */
const IMG_OPTS = ['dpi', 'max'];
/** Every format that can be saved: its settings, and run(source, options, context), which returns the files made. */
const TARGETS = {
  pdf: {
    opts: ['page', 'orientation', 'font', 'size', 'margins', 'numbers'],
    run: async (s, o, cx) => {
      if (s.kind === 'image' && o.how !== 'text' && o.how !== 'both') {
        const p = await s.picture();
        return [
          {
            name: `${s.base}.pdf`,
            bytes: await picturesToPdf(p.frames, { page: o.imgPage, margin: o.imgPage === 'fit' ? 0 : 28, title: words1(s.base) }),
          },
        ];
      }
      const d = withTitle(await sourceDoc(s, o, cx), s);
      checkLength(d, 50, 'page');
      return [{ name: `${s.base}.pdf`, bytes: await writePdf(d, o, cx.progress) }];
    },
  },
  spdf: {
    name: 'Searchable PDF',
    line: 'doc',
    ext: 'pdf',
    opts: [],
    good: 'The same pages, with text you can search and copy.',
    run: async (s, o, cx) => {
      const pages = [];
      const reading = sideBySide(Ocr.size);
      const read = (canvas, scale, progress) => Ocr.read(canvas, { lang: o.lang, unit: 1 / scale, signal: cx.signal, progress });
      if (s.kind === 'image') {
        const { frames } = await s.picture();
        const share = pageProgress(cx.progress, 'Reading text from the picture', frames.length);
        for (const [i, f] of frames.entries())
          await reading.add(async () => {
            const { canvas, scale } = ocrCanvas(f.canvas);
            pages[i] = { ...f, words: await read(canvas, scale, share(i)), space: { w: f.canvas.width, h: f.canvas.height } };
          });
      } else {
        const p = await s.pdf();
        const list = parsePages(o.pages, p.pages);
        const share = pageProgress(cx.progress, 'Reading text from the scan', list.length);
        for (const [i, n] of list.entries())
          await reading.add(async () => {
            const { width: w, height: h } = (await p.pdf.getPage(n)).getViewport({ scale: 1 });
            const scale = Math.min(200 / 72, 3400 / Math.max(w, h));
            const canvas = await renderPdfPage(p, n, scale);
            const words = await read(canvas, scale, share(i));
            // only the packed picture is kept: hundreds of drawn pages would not fit into memory
            pages[i] = { bytes: await canvasBytes(canvas, 'image/jpeg', 0.86), mime: 'image/jpeg', w, h, words, space: { w, h } };
          });
      }
      await reading.end();
      if (!pages.some(p => p.words.length)) throw new UserError('No text was found on these pages.');
      return [{ name: `${s.base} (searchable).pdf`, bytes: await picturesToPdf(pages, { title: words1(s.base) }) }];
    },
  },
  docx: {
    opts: [...DOC_OPTS, 'docNumbers'],
    run: async (s, o, cx) => [
      {
        name: `${s.base}.docx`,
        bytes: await writeDocx(splitWideTables(withTitle(await sourceOrPicture(s, o, cx), s), 63, 'Word', cx.note), {
          ...o,
          numbers: o.docNumbers,
        }),
      },
    ],
  },
  odt: {
    opts: ['page', 'font'],
    run: async (s, o, cx) => [{ name: `${s.base}.odt`, bytes: await writeOdt(withTitle(await sourceOrPicture(s, o, cx), s), o) }],
  },
  rtf: {
    opts: ['page', 'font'],
    run: async (s, o, cx) => [
      {
        name: `${s.base}.rtf`,
        bytes: await writeRtf(splitWideTables(withTitle(await sourceOrPicture(s, o, cx), s), 63, 'Word', cx.note), o),
      },
    ],
  },
  epub: {
    opts: [],
    run: async (s, o, cx) => [{ name: `${s.base}.epub`, bytes: await writeEpub(withTitle(await sourceOrPicture(s, o, cx), s)) }],
  },
  pptx: {
    opts: ['shape'],
    run: async (s, o, cx) => {
      const d = withTitle(await sourceDoc(s, o, cx), s);
      checkLength(d, 13, 'slide');
      return [{ name: `${s.base}.pptx`, bytes: await writePptx(splitWideTables(d, 75, 'PowerPoint', cx.note), o) }];
    },
  },
  html: {
    opts: ['htmlStyle', 'htmlImages'],
    run: async (s, o, cx) => {
      const d = await preparePictures(withTitle(await sourceOrPicture(s, o, cx), s), {
        links: true,
        allow: ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/avif'],
      });
      return textDoc(s, await writeHtml(d, { style: o.htmlStyle, images: o.htmlImages }), 'html');
    },
  },
  md: {
    opts: ['images', 'front'],
    run: async (s, o, cx) => {
      const d = await preparePictures(withTitle(await sourceOrPicture(s, o, cx), s), {
        links: true,
        diagrams: false,
        allow: ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'],
      });
      return textDoc(s, writeMarkdown(d, o), 'md');
    },
  },
  txt: {
    opts: ['links'],
    run: async (s, o, cx) => {
      if (s.info.cues) return [{ name: `${s.base}.txt`, text: transcript(await s.book(o, cx)) }];
      if (s.kind === 'pdf' && o.layout === 'layout') {
        const p = await s.pdf();
        const out = [];
        for (const n of parsePages(o.pages, p.pages)) out.push(pageAsText(await readPdfPage(p, n, { pictures: false })));
        return [{ name: `${s.base}.txt`, text: out.join('\n\f') }];
      }
      return [{ name: `${s.base}.txt`, text: writeText(await sourceDoc(s, o, cx), o) }];
    },
  },
  tex: { opts: [], run: async (s, o, cx) => textDoc(s, writeLatex(await preparePictures(withTitle(await sourceDoc(s, o, cx), s))), 'tex') },
  srt: { opts: [], run: async (s, o, cx) => [{ name: `${s.base}.srt`, text: writeSubtitles(await s.book(o, cx), 'srt') }] },
  vtt: { opts: [], run: async (s, o, cx) => [{ name: `${s.base}.vtt`, text: writeSubtitles(await s.book(o, cx), 'vtt') }] },
  xlsx: {
    opts: ['types'],
    run: async (s, o, cx) => [{ name: `${s.base}.xlsx`, bytes: await writeXlsx(cutLongCells(await s.book(o, cx), cx.note), o) }],
  },
  ods: {
    opts: ['types'],
    run: async (s, o, cx) => [{ name: `${s.base}.ods`, bytes: await writeOtherSheet(await s.book(o, cx), 'ods', o) }],
  },
  xls: {
    opts: ['types'],
    run: async (s, o, cx) => [
      { name: `${s.base}.xls`, bytes: await writeOtherSheet(cutLongCells(await s.book(o, cx), cx.note), 'biff8', o) },
    ],
  },
  csv: {
    opts: ['csvDelim', 'csvValues', 'bom', 'noFormulas'],
    run: (s, o, cx) => csvFiles(s, o, cx, 'csv', { delim: o.csvDelim, bom: o.bom }),
  },
  tsv: { opts: ['csvValues', 'noFormulas'], run: (s, o, cx) => csvFiles(s, o, cx, 'tsv', { delim: '\t', bom: false }) },
  json: {
    opts: ['indent', 'nested'],
    run: async (s, o, cx) => [{ name: `${s.base}.json`, text: jsonText((await s.data(o, cx)).value, o) }],
  },
  jsonl: {
    opts: ['nested'],
    run: async (s, o, cx) => {
      if (s.kind === 'data') {
        let v = (await s.data(o, cx)).value;
        while (isObj(v) && Object.keys(v).length === 1 && typeof Object.values(v)[0] === 'object' && Object.values(v)[0])
          v = Object.values(v)[0];
        return [{ name: `${s.base}.jsonl`, text: jsonLines(v) }];
      }
      return perSheet(s, o, cx, 'jsonl', t => jsonLines(sheetRecords(t, { nested: o.nested })));
    },
  },
  yaml: { opts: ['nested'], run: async (s, o, cx) => [{ name: `${s.base}.yaml`, text: await yamlText((await s.data(o, cx)).value) }] },
  xml: {
    opts: [],
    run: async (s, o, cx) => {
      const v = (await s.data(o, cx)).value;
      return [
        {
          name: `${s.base}.xml`,
          text:
            s.kind === 'book' && isObj(v)
              ? xmlText(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { row: x }])), { root: 'workbook' })
              : xmlText(v, {
                  root: s.kind === 'doc' || s.kind === 'pdf' || s.kind === 'image' ? 'document' : s.kind === 'book' ? 'rows' : 'data',
                  item: s.kind === 'book' ? 'row' : 'item',
                }),
        },
      ];
    },
  },
  toml: {
    opts: ['nested'],
    run: async (s, o, cx) => {
      const r = await tomlText((await s.data(o, cx)).value);
      if (r.dropped) cx.note?.(`${plural(r.dropped, 'empty value')} left out, because TOML has no way to write them.`);
      return [{ name: `${s.base}.toml`, text: r.text }];
    },
  },
  sql: { opts: ['dialect', 'tidy'], run: async (s, o, cx) => [{ name: `${s.base}.sql`, text: writeSql(await s.book(o, cx), o) }] },
  sqlite: { opts: ['tidy'], run: async (s, o, cx) => [{ name: `${s.base}.sqlite`, bytes: await writeSqlite(await s.book(o, cx), o) }] },
  parquet: { opts: [], run: (s, o, cx) => perSheet(s, o, cx, 'parquet', t => writeParquet(t)) },
  vcf: { opts: [], run: async (s, o, cx) => [{ name: `${s.base}.vcf`, text: writeVcf(await s.book(o, cx)) }] },
  png: { opts: IMG_OPTS, run: (s, o, cx) => pageFiles(s, o, cx, 'png') },
  jpg: { opts: [...IMG_OPTS, 'quality'], run: (s, o, cx) => pageFiles(s, { ...o, recode: s.fmt === 'jpg' }, cx, 'jpg') },
  webp: { opts: [...IMG_OPTS, 'quality'], run: (s, o, cx) => pageFiles(s, { ...o, recode: s.fmt === 'webp' }, cx, 'webp') },
  bmp: { opts: ['max'], run: (s, o, cx) => pageFiles(s, o, cx, 'bmp') },
  ico: { opts: [], run: (s, o, cx) => pageFiles(s, o, cx, 'ico') },
  tiff: {
    opts: IMG_OPTS,
    run: async (s, o, cx) => {
      const pictures = async function* () {
        for await (const p of s.canvases(o, cx)) {
          tellSmaller(p.canvas, o, cx);
          yield resized(p.canvas, +o.max || 0);
        }
      };
      return [{ name: `${s.base}.tif`, bytes: await tiffBytes(pictures(), +o.dpi || 150) }];
    },
  },
};
for (const [id, t] of Object.entries(TARGETS)) {
  t.id = id;
  t.name ||= FORMATS[id].name;
  t.line ||= FORMATS[id].line;
  t.ext ||= id === 'tiff' ? 'tif' : FORMATS[id].ext;
  t.good ||= FORMATS[id].good;
}

/** A page of a PDF as text on a grid, keeping its columns where they were. */
function pageAsText(pg) {
  const lay = new PageLayout(pg, { body: 10, words: new Set() });
  const rows = lay.rows(lay.chunks(pg.frags));
  if (!rows.length) return '';
  const cw = median(pg.frags.flatMap(f => Array(Math.min(8, f.s.length)).fill(f.w / Math.max(1, f.s.length)))) || 5;
  const x0 = Math.min(...rows.map(r => r.x0));
  const out = [];
  let last = null;
  for (const r of rows) {
    if (last !== null) for (let k = Math.min(2, Math.round((r.y - last) / (r.size * 1.3)) - 1); k > 0; k--) out.push('');
    let s = '';
    for (const c of r.cells) {
      const at = Math.round((c.x0 - x0) / cw);
      const n = wide(s);
      s += ' '.repeat(Math.max(s ? 1 : 0, at - n)) + c.text;
    }
    out.push(s.replace(/\s+$/, ''));
    last = r.y;
  }
  return out.join('\n') + '\n';
}

/* ---------- which targets suit which source, best first ---------- */

/** The targets that suit each kind of source, best first. */
const ROUTES = {
  pdf: {
    best: ['docx', 'md', 'xlsx', 'jpg'],
    also: ['txt', 'html', 'csv', 'png', 'spdf', 'epub', 'pptx', 'odt', 'rtf', 'json', 'webp', 'tiff', 'tex', 'xml', 'ods', 'yaml'],
  },
  doc: {
    best: ['pdf', 'docx', 'md', 'html'],
    also: ['txt', 'odt', 'rtf', 'epub', 'pptx', 'tex', 'png', 'jpg', 'xlsx', 'csv', 'json', 'xml', 'yaml', 'webp', 'tiff', 'ods'],
  },
  book: {
    best: ['xlsx', 'csv', 'json', 'pdf'],
    also: [
      'html',
      'md',
      'docx',
      'tsv',
      'jsonl',
      'ods',
      'xls',
      'sql',
      'sqlite',
      'parquet',
      'xml',
      'yaml',
      'txt',
      'odt',
      'rtf',
      'pptx',
      'toml',
      'tex',
      'png',
      'jpg',
    ],
  },
  data: {
    best: ['xlsx', 'csv', 'json', 'yaml'],
    also: ['xml', 'toml', 'jsonl', 'tsv', 'html', 'md', 'pdf', 'docx', 'ods', 'sql', 'sqlite', 'parquet', 'txt', 'xls'],
  },
  image: {
    best: ['jpg', 'pdf', 'docx', 'txt'],
    also: ['png', 'webp', 'spdf', 'md', 'xlsx', 'csv', 'html', 'tiff', 'bmp', 'ico', 'odt', 'rtf', 'json'],
  },
};
/** A better order for particular formats. The first four are shown as "Best for this file". */
const FIRST = {
  docx: ['pdf', 'md', 'html', 'txt'],
  odt: ['docx', 'pdf', 'md', 'html'],
  rtf: ['docx', 'pdf', 'md', 'html'],
  mht: ['pdf', 'md', 'docx', 'html'],
  xlsx: ['csv', 'pdf', 'json', 'md'],
  xls: ['xlsx', 'csv', 'pdf', 'json'],
  xlsb: ['xlsx', 'csv', 'pdf', 'json'],
  ods: ['xlsx', 'csv', 'pdf', 'json'],
  numbers: ['xlsx', 'csv', 'pdf', 'json'],
  dbf: ['xlsx', 'csv', 'json', 'sqlite'],
  ics: ['xlsx', 'csv', 'pdf', 'json'],
  jpg: ['pdf', 'docx', 'txt', 'webp'],
  tiff: ['jpg', 'pdf', 'docx', 'png'],
  gif: ['png', 'jpg', 'pdf', 'webp'],
  avif: ['jpg', 'png', 'pdf', 'webp'],
  bmp: ['png', 'jpg', 'pdf', 'webp'],
  ico: ['png', 'jpg', 'webp', 'pdf'],
  md: ['docx', 'pdf', 'html', 'txt'],
  txt: ['docx', 'pdf', 'md', 'html'],
  html: ['md', 'docx', 'pdf', 'txt'],
  ipynb: ['pdf', 'html', 'md', 'docx'],
  pptx: ['pdf', 'docx', 'md', 'jpg'],
  ppt: ['pptx', 'pdf', 'docx', 'md'],
  odp: ['pptx', 'pdf', 'docx', 'md'],
  epub: ['pdf', 'docx', 'md', 'txt'],
  eml: ['pdf', 'docx', 'md', 'txt'],
  msg: ['pdf', 'docx', 'md', 'txt'],
  doc: ['docx', 'pdf', 'md', 'odt'],
  vcf: ['xlsx', 'csv', 'json', 'pdf'],
  srt: ['vtt', 'txt', 'xlsx', 'csv'],
  vtt: ['srt', 'txt', 'xlsx', 'csv'],
  csv: ['xlsx', 'json', 'pdf', 'md'],
  tsv: ['xlsx', 'csv', 'json', 'md'],
  sqlite: ['xlsx', 'csv', 'json', 'sql'],
  parquet: ['csv', 'xlsx', 'json', 'sqlite'],
  heic: ['jpg', 'png', 'pdf', 'webp'],
  png: ['jpg', 'pdf', 'webp', 'docx'],
  svg: ['png', 'jpg', 'pdf', 'ico'],
  webp: ['jpg', 'png', 'pdf', 'txt'],
  xml: ['xlsx', 'json', 'csv', 'yaml'],
  yaml: ['json', 'xlsx', 'toml', 'csv'],
  toml: ['json', 'yaml', 'xlsx', 'csv'],
  json: ['xlsx', 'csv', 'yaml', 'md'],
  jsonl: ['xlsx', 'csv', 'json', 'parquet'],
};
/** Formats that are worth saving again in the same format, because the settings change something. */
const SAME_OK = new Set(['csv', 'json', 'jpg', 'png', 'webp']);
/** Everything this file can become: {best, all}. */
function targetsFor(src) {
  const r = ROUTES[src.kind];
  const own = src.fmt === 'xlsb' ? '' : src.fmt;
  let best = FIRST[src.fmt] || r.best;
  let all = uniq([...best, ...r.best, ...r.also]).filter(t => t !== own || SAME_OK.has(t));
  if (src.kind === 'pdf' && src.info.scan) best = ['docx', 'spdf', 'md', 'txt'];
  if (src.info.cues || src.info.timed) all.push('srt', 'vtt');
  if (src.info.contacts) {
    all.push('vcf');
    if (src.fmt !== 'vcf') best = [...best.slice(0, 3), 'vcf'];
  }
  if (src.kind === 'doc' && !src.info.tables) all = all.filter(t => !['xlsx', 'csv', 'ods'].includes(t));
  if (src.kind === 'pdf' && !src.info.scan) all = all.filter(t => t !== 'spdf');
  all = uniq(all).filter(t => t !== own || SAME_OK.has(t));
  return { best: best.filter(t => all.includes(t)).slice(0, 4), all };
}
/** The options worth showing for one source and target. */
function optionsFor(src, target) {
  const t = TARGETS[target];
  const out = [];
  const isText = ['csv', 'tsv', 'txt', 'md', 'html', 'srt'].includes(src.fmt);
  const img = t.line === 'image';
  if (src.kind === 'pdf') {
    if (src.info.pages > 1) out.push('pages');
    if (src.info.scan && !img) out.push('ocrLang');
    if (!img && target !== 'spdf' && !src.info.scan) out.push('keepHeaders');
    if (['xlsx', 'csv', 'ods'].includes(target)) out.push('scope');
    if (target === 'txt') out.push('layout');
  }
  if (src.kind === 'image' && !img) {
    if (['docx', 'odt', 'rtf', 'html', 'md', 'pdf'].includes(target)) out.push('how');
    out.push('ocrLang');
  }
  if (src.fmt === 'html') out.push('mainOnly');
  if (src.fmt === 'md') out.push('breaks');
  if (src.fmt === 'txt') out.push('asMarkdown');
  if (src.fmt === 'pptx') out.push('notes');
  if (src.kind === 'book') {
    if (src.info.sheets > 1) out.push('sheet');
    if (src.info.hidden) out.push('hidden');
    if (!['vcf', 'ics', 'srt', 'vtt', 'sqlite', 'parquet'].includes(src.fmt)) out.push('header');
    if (['csv', 'tsv'].includes(src.fmt)) out.push('delim');
  }
  if (isText && /[^\x00-\x7f]/.test(latin1(src.bytes, 0, 20000))) out.push('encoding');
  if (src.kind === 'data' && ['xlsx', 'csv', 'ods', 'tsv', 'xls', 'sql', 'sqlite'].includes(target)) out.push('split');
  let own = [...t.opts];
  if (src.kind === 'image' && target === 'pdf') own = ['imgPage'];
  if (img && src.kind === 'image') own = own.filter(x => x !== 'dpi');
  if (img && !['image', 'pdf'].includes(src.kind)) own.push('page', 'size');
  if (['md', 'html'].includes(target) && !src.info.pictures && !['pdf', 'image'].includes(src.kind))
    own = own.filter(x => !['images', 'htmlImages'].includes(x));
  if (target === 'txt' && src.kind !== 'doc') own = [];
  if (['json', 'jsonl', 'yaml', 'toml'].includes(target) && src.kind !== 'book') own = own.filter(x => x !== 'nested');
  if (['xlsx', 'ods', 'xls'].includes(target) && !['csv', 'tsv', 'xml'].includes(src.fmt) && !['pdf', 'doc', 'image'].includes(src.kind))
    own = own.filter(x => x !== 'types');
  if (target === 'csv' && !['xlsx', 'xls', 'xlsb', 'ods', 'numbers'].includes(src.fmt)) own = own.filter(x => x !== 'csvValues');
  return uniq([...out, ...own]);
}
/** The starting value of a setting for one source and target. */
const optionDefault = (id, src, target) => {
  if (id === 'how') return target === 'pdf' ? 'picture' : 'text';
  const d = OPTIONS[id].def;
  return typeof d === 'function' ? d(src) : d;
};
/** Fills in defaults and maps option names to what the readers and writers expect. */
function settle(src, target, chosen = {}) {
  const o = {};
  for (const id of optionsFor(src, target)) o[id] = chosen[id] ?? optionDefault(id, src, target);
  o.lang = o.ocrLang || 'eng';
  if (o.links === undefined) o.links = true;
  if (src.kind === 'image' && target === 'pdf') o.how = 'picture';
  if (src.kind === 'image' && o.how === undefined) o.how = 'text';
  return o;
}

/** Whether the pictures of a document are part of what this format shows. */
const showsPictures = target => ['doc', 'image'].includes(TARGETS[target].line) || ['html', 'tex'].includes(target);
/** What could not be read from a file, in sentences, so that nothing is left out silently. */
function missingParts(src, target) {
  const { lostPages = [], unsaved = 0, missing = [], remote = [], undrawn = [], broken = [] } = src.info;
  const out = [];
  const shows = showsPictures(target);
  if (shows && missing.length + remote.length) {
    const n = missing.length + remote.length;
    const names = listed([...missing, ...remote.map(u => fileName(u.split(/[?#]/)[0]) || u)].slice(0, 4));
    out.push(
      target === 'html'
        ? `${plural(n, 'picture')} ${n === 1 ? 'is' : 'are'} only linked, not inside the file: ${names}${n > 4 ? ' and more' : ''}.`
        : `${plural(n, 'picture')} ${n === 1 ? 'is' : 'are'} not in the result: ${names}${n > 4 ? ' and more' : ''}.`,
    );
  }
  if (shows && broken.length) {
    const [are, they] = broken.length === 1 ? ['is', 'it is'] : ['are', 'they are'];
    out.push(
      `${plural(broken.length, 'picture')} ${are} not in the result, because ${they} damaged or of a kind that browsers cannot show: ${listed(broken.slice(0, 4))}${broken.length > 4 ? ' and more' : ''}.`,
    );
  }
  if (shows && undrawn.length)
    out.push(
      `${plural(undrawn.length, 'diagram')} could not be drawn and ${undrawn.length === 1 ? 'stays' : 'stay'} as text. ${undrawn[0]}`,
    );
  if (lostPages.length && TARGETS[target].line !== 'image') {
    const [noun, verb] = lostPages.length === 1 ? ['Page', 'is'] : ['Pages', 'are'];
    const more = lostPages.length > 12 ? ` and ${lostPages.length - 12} more` : '';
    out.push(`${noun} ${lostPages.slice(0, 12).join(', ')}${more} could not be read and ${verb} left out.`);
  }
  if (unsaved && !['xlsx', 'ods'].includes(target)) {
    const [verb, cells] = unsaved === 1 ? ['has', 'that cell is'] : ['have', 'those cells are'];
    out.push(
      `${plural(unsaved, 'formula')} in this file ${verb} no saved result, so ${cells} blank. Open the file in Excel or LibreOffice, save it, and convert it again.`,
    );
  }
  return out;
}
/** Adds the media type and the size to the files that a conversion made. */
function describeFiles(files, target) {
  for (const f of files) {
    f.mime = f.extra ? sniffImage(f.bytes) || 'application/octet-stream' : MIME[target === 'spdf' ? 'pdf' : target];
    f.size = f.bytes ? f.bytes.length : utf8(f.text).length;
  }
  return files;
}
/** Runs one conversion. Returns the files made, plus notes worth telling the person. */
async function convert(src, target, chosen = {}, { progress, signal } = {}) {
  const t = TARGETS[target];
  if (!t) throw new UserError('That format cannot be saved here.');
  const o = settle(src, target, chosen);
  const notes = [];
  if ((o.encoding || 'auto') !== (src.opts.encoding || 'auto')) {
    src.opts.encoding = o.encoding;
    src.close();
  }
  const files = describeFiles(
    await t.run(src, o, { progress, signal, note: s => notes.push(s) }).catch(e => {
      throw explained(e);
    }),
    target,
  );
  signal?.throwIfAborted();
  notes.push(...missingParts(src, target));
  const extra = files.filter(f => f.extra).length;
  if (extra) notes.push(`${plural(extra, 'picture')} saved beside the text, in an images folder.`);
  return { files, notes, target, options: o };
}

/* ---------- guidance: what to expect from a conversion ---------- */

/** What a conversion keeps and leaves out, and one tip: {kept, lost, tip}. Shown before the person relies on the result. */
function guidance(src, target) {
  const k = src.kind;
  const f = src.fmt;
  const i = src.info;
  const G = (kept, lost, tip) => ({ kept: kept.filter(Boolean), lost: lost.filter(x => x && x !== 'nothing'), tip: tip || null });
  const T = TARGETS[target];
  const pic = i.pictures || k === 'pdf';
  const srcLost =
    {
      pdf: ['exact page layout'],
      docx: ['headers', 'footers', 'comments'],
      odt: ['headers', 'footers', 'comments'],
      rtf: ['headers', 'footers'],
      doc: ['pictures', 'headers', 'footers'],
      pptx: ['slide design', 'animations'],
      ppt: ['pictures', 'slide design'],
      odp: ['slide design'],
      html: ['the site’s styling'],
      mht: ['the site’s styling'],
      epub: ['the book’s own styling'],
      eml: ['attachments (they are listed)'],
      msg: ['attachments (they are listed)'],
    }[f] || [];
  if ((i.missing?.length || i.remote?.length) && showsPictures(target) && target !== 'html') srcLost.push('the pictures that are missing');
  if (i.broken?.length && showsPictures(target)) srcLost.push('damaged pictures');
  for (const x of i.losses || [])
    srcLost.push(
      {
        toc: 'the table of contents',
        tracked: 'text marked as deleted',
        chart: 'charts (their numbers become tables)',
        hidden: 'hidden slides',
        body: 'the text of the message, which could not be read',
      }[x],
    );
  if (k === 'image' && T.line === 'image')
    return G(
      [['ico', 'bmp'].includes(target) ? 'the picture' : 'the picture at full size'],
      [
        ...(['jpg', 'bmp'].includes(target) ? ['see-through areas (they turn white)'] : []),
        ...(f === 'gif' ? ['animation'] : []),
        'camera details such as location',
      ],
      target === 'webp'
        ? 'About a third smaller than JPG at the same quality.'
        : target === 'png' && ['jpg', 'heic'].includes(f)
          ? 'PNG makes photos much larger. JPG suits them better.'
          : f === 'heic'
            ? 'JPG opens on every phone, computer and website.'
            : null,
    );
  if (k === 'image' && target === 'pdf')
    return G(['the picture exactly as it is'], ['nothing'], 'To make the words in it searchable, choose Searchable PDF.');
  if (target === 'spdf')
    return G(
      ['how the pages look', 'the words, for search and copying'],
      ['sharp vector text (pages become pictures)'],
      'The words are read by OCR, so check names and figures before relying on them.',
    );
  if (k === 'image')
    return G(
      [
        'the words in reading order',
        ...(['xlsx', 'csv', 'ods'].includes(target) ? ['tables it can recognise'] : ['simple headings, lists and tables']),
      ],
      ['fonts, colours and the picture itself'],
      'Reads printed English well and handwriting poorly. Check names and figures.',
    );
  if (k === 'pdf' && T.line === 'image')
    return G(['exactly how each page looks'], ['selectable text'], i.pages > 1 ? 'You get one picture per page, together in a ZIP.' : null);
  if (i.scan)
    return G(
      [
        'the words in reading order',
        ...(['xlsx', 'csv', 'ods'].includes(target) ? ['tables it can recognise'] : ['simple headings', 'lists', 'tables']),
      ],
      ['page layout', 'bold and italic text', 'pictures'],
      ['xlsx', 'csv', 'ods'].includes(target)
        ? 'Check every figure against the scan.'
        : 'To keep the look of the pages and still search the words, choose Searchable PDF.',
    );
  if (['doc', 'pdf'].includes(k)) {
    const full = [
      'headings',
      'bold and italic text',
      'lists',
      'tables',
      'links',
      ...(pic ? ['pictures'] : []),
      ...(i.formulas ? ['formulas'] : []),
      ...(i.footnotes ? ['footnotes'] : []),
    ];
    switch (target) {
      case 'docx':
        return G(
          full,
          [...srcLost, k === 'pdf' ? 'fonts' : null],
          k === 'pdf'
            ? 'Rebuilt as text that flows and can be edited, not a copy of each page.'
            : f === 'md'
              ? 'Headings use Word’s own styles, so a table of contents works.'
              : null,
        );
      case 'odt':
      case 'rtf':
        return G(
          full.filter(x => x !== 'formulas'),
          [...srcLost, i.formulas ? 'formula layout' : null],
        );
      case 'pdf':
        return G(
          [...full, 'bookmarks from headings'],
          [...srcLost, ['docx', 'odt', 'doc', 'rtf'].includes(f) ? 'the original fonts' : null],
          ['docx', 'doc'].includes(f)
            ? 'Set in a clean layout of its own. For an exact copy of Word’s pages, use Save as PDF in Word.'
            : f === 'html'
              ? 'Keeps the content, not the design. For an exact look, print the page to PDF from your browser.'
              : null,
        );
      case 'html':
        return G(full, srcLost);
      case 'md':
        return G(
          full,
          [...srcLost, 'colours', 'alignment'],
          k === 'pdf' ? 'The best choice for AI tools: small, clean, and it keeps headings and tables.' : null,
        );
      case 'txt':
        return G(
          ['every word, in reading order', 'tables lined up with spaces'],
          ['formatting', 'pictures'],
          'Markdown is nearly as simple and keeps headings, links and tables.',
        );
      case 'epub':
        return G(full, srcLost, 'Each main heading starts a chapter.');
      case 'pptx':
        return G(
          [
            'headings as slide titles',
            'lists as bullets',
            'tables',
            ...(pic ? ['pictures'] : []),
            ...(i.footnotes ? ['footnotes, in the speaker notes'] : []),
          ],
          srcLost,
          'Each main heading starts a slide. Long paragraphs may need trimming.',
        );
      case 'tex':
        return G(full, srcLost, 'Open it in Overleaf or any LaTeX editor to make a PDF.');
      case 'xlsx':
      case 'csv':
      case 'ods':
        return G(
          [k === 'pdf' ? 'tables it can find' : plural(i.tables || 0, 'table'), 'numbers as real numbers'],
          ['text outside the tables'],
          k === 'pdf' ? 'If the tables come out wrong, try Word: it keeps them in place with the text around them.' : null,
        );
      case 'json':
      case 'xml':
      case 'yaml':
        return G(
          ['every block with its type', 'headings, lists, tables and links', i.footnotes ? 'footnotes' : null],
          ['formatting inside sentences', 'pictures'],
          'Made for scripts. For reading or AI tools, Markdown is better.',
        );
      default:
        return G(['how the text and tables read'], srcLost, 'Each page becomes one picture.');
    }
  }
  const native = ['xlsx', 'xls', 'xlsb', 'ods', 'numbers'].includes(f);
  const many = i.sheets > 1;
  const again = 'Correct or translate the text in the table, then turn the table back into subtitles here.';
  switch (target) {
    case 'xlsx':
    case 'ods':
    case 'xls':
      return native
        ? G(
            ['values, formulas and number formats', 'merged cells', many ? 'all sheets' : null],
            ['cell colours', 'charts', 'comments', 'macros'],
          )
        : k === 'data'
          ? G(['every value', 'nested objects as dotted columns', 'nested lists as extra sheets'], ['the original nesting'])
          : G(
              ['every row', 'numbers and dates as real values'],
              ['nothing'],
              i.cues
                ? again
                : ['csv', 'tsv'].includes(f)
                  ? 'Codes such as 00123 and long card or ID numbers stay as text, so no digits are lost.'
                  : null,
            );
    case 'csv':
    case 'tsv':
      return k === 'data'
        ? G(['every value', 'nested objects as dotted columns'], ['the original nesting'], 'Nested lists are saved as a second file.')
        : G(
            ['every row'],
            [native ? 'formulas (you get their results)' : null, native ? 'formatting' : null],
            i.cues ? again : many ? 'Each sheet becomes its own file, together in a ZIP.' : null,
          );
    case 'json':
    case 'jsonl':
    case 'yaml':
      return k === 'data'
        ? G(['every value and all nesting'], [f === 'xml' || f === 'yaml' || f === 'toml' ? 'comments' : null])
        : G(['one record per row, named by column', 'numbers as numbers'], [native ? 'formulas and formatting' : null]);
    case 'toml':
      return G(['every value and all nesting'], ['empty values']);
    case 'xml':
      return G(['every value'], ['comments']);
    case 'sql':
    case 'sqlite':
      return G(
        ['every row', 'a sensible type for each column'],
        [native ? 'formulas and formatting' : null],
        'Dates are stored as text in SQLite.',
      );
    case 'parquet':
      return G(['every row', 'a type for each column'], [native ? 'formulas and formatting' : null]);
    case 'vcf':
      return G(
        ['names, phones, emails, addresses'],
        ['columns it does not recognise'],
        'Import it in Contacts on a phone, Gmail or Outlook.',
      );
    case 'srt':
    case 'vtt':
      return G(['all timings and text'], [f === 'vtt' ? 'positions and colours' : null]);
    case 'txt':
      return i.cues ? G(['what is said, as paragraphs'], ['timings']) : G(['tables lined up with spaces'], ['formatting']);
    default:
      return G(
        [k === 'data' ? 'tables where the data has rows' : 'values as they appear in the sheet', many ? 'a section per sheet' : null],
        [native ? 'cell colours and charts' : null],
        target === 'pdf' && i.cols > 8 ? 'Wide tables turn sideways and use smaller type so every column fits.' : null,
      );
  }
}

/** Gives every footnote of a document a number of its own, so that documents can be joined. The text and the notes change together. */
function renumberNotes(doc, tag) {
  const renamed = id => (String(id).startsWith(tag) ? id : tag + id);
  eachInline(doc, n => {
    if (n.t === 'note') n.id = renamed(n.id);
  });
  doc.notes = Object.fromEntries(Object.entries(doc.notes || {}).map(([id, blocks]) => [renamed(id), blocks]));
}
/**
 * Several files as one: pages in turn, or one sheet per file. `chosen` holds the settings, or is a function that gives them for each source.
 * The result also carries what the preview shows, as `src` or `book`.
 */
const combine = (...args) =>
  combined(...args).catch(e => {
    throw explained(e);
  });
/** The work of combine(). */
async function combined(sources, target, chosen = {}, cx = {}) {
  const base = `${sources[0].base} and ${sources.length - 1} more`;
  const own = src => (typeof chosen === 'function' ? chosen(src) : chosen);
  const o = settle(sources[0], target, own(sources[0]));
  const notes = [];
  const missing = () => [...sources.flatMap(s => missingParts(s, target).map(note => `${s.name}: ${note}`)), ...notes];
  const single = (bytes, more) => ({
    files: describeFiles([{ name: `${base}.${TARGETS[target].ext}`, bytes }], target),
    notes: missing(),
    target,
    options: o,
    ...more,
  });
  if (target === 'pdf' && sources.every(s => s.kind === 'image')) {
    const frames = [];
    for (const s of sources) frames.push(...(await s.picture()).frames);
    return single(await picturesToPdf(frames, { page: o.imgPage, margin: o.imgPage === 'fit' ? 0 : 28, title: base }));
  }
  if (target === 'xlsx' || target === 'ods') {
    const name = sheetNamer();
    const sheets = [];
    for (const s of sources) {
      const b = await s.book(settle(s, target, own(s)), cx);
      for (const q of b.sheets)
        sheets.push({ ...q, fx: null, offset: null, name: name(b.sheets.length > 1 ? `${s.base} ${q.name}` : s.base) });
    }
    const book = mkBook(sheets);
    const bytes =
      target === 'xlsx'
        ? await writeXlsx(
            cutLongCells(book, note => notes.push(note)),
            o,
          )
        : await writeOtherSheet(book, 'ods', o);
    return single(bytes, { book });
  }
  const blocks = [];
  const footnotes = Object.create(null);
  let typo = null;
  for (const [i, s] of sources.entries()) {
    cx.progress?.(`Reading ${s.name}`, i / sources.length);
    const d = await sourceDoc(s, { ...settle(s, target, own(s)), how: s.kind === 'image' ? 'picture' : undefined }, cx);
    typo ||= d.typo;
    renumberNotes(d, `s${s.id}-`);
    if (blocks.length) blocks.push({ t: 'page' });
    append(blocks, d.blocks);
    Object.assign(footnotes, d.notes);
  }
  const joined = new Source(`${base}.txt`, new Uint8Array(1), 'txt');
  joined.doc = async () => ({ ...mkDoc(blocks, { title: base }), notes: footnotes, typo });
  joined.base = base;
  joined.info = { pictures: 1 };
  const made = await convert(joined, target, own(sources[0]), cx);
  return { ...made, notes: [...missing(), ...made.notes], src: joined };
}
/** Whether these files can be joined into one result. */
const canCombine = (sources, target) =>
  sources.length > 1 &&
  ['pdf', 'docx', 'odt', 'rtf', 'epub', 'md', 'html', 'txt', 'pptx', 'xlsx', 'ods', 'tex'].includes(target) &&
  (!['xlsx', 'ods'].includes(target) || sources.every(s => s.kind !== 'image'));

/** Style sheets and scripts. When the web page that uses them is opened with them, they are part of it and not files to convert. */
const servesPage = name => /\.(css|m?js)(\.download)?$/i.test(name);

/**
 * Gives pictures and style sheets to the texts that name them. Returns the texts that got something, and the pictures that are now
 * part of a text.
 */
function pairFiles(texts, others) {
  const given = new Set();
  const used = new Set();
  const parts = others.filter(s => s.kind === 'image' || servesPage(s.name));
  for (const text of texts)
    if (namesPictures(text.fmt) && !servesPage(text.name))
      for (const part of parts)
        if (text.mentions(part.name)) {
          text.beside.add(part.path, part.bytes);
          given.add(text);
          used.add(part);
        }
  return { given: [...given], used: [...used] };
}

/** Turns dropped files into sources: unpacks archives, and pairs pictures and style sheets with the text that uses them. */
async function openFiles(list, { onError } = {}) {
  const loose = [];
  const out = [];
  for (const f of list)
    try {
      loose.push({
        name: f.name || 'file',
        path: f.path || f.webkitRelativePath || f.name || 'file',
        bytes: f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(await f.arrayBuffer()),
      });
    } catch (e) {
      onError?.(f.name || 'file', e);
    }
  const ready = [];
  for (let i = 0; i < loose.length; i++) {
    const f = loose[i];
    try {
      if (/\.traineddata$/i.test(f.name)) {
        const code = f.name.replace(/\.traineddata$/i, '');
        let name = code;
        try {
          name = new Intl.DisplayNames(['en'], { type: 'language' }).of(code.slice(0, 3)) || code;
        } catch {
          /* keep code */
        }
        Ocr.langs.set(code, { name: name[0].toUpperCase() + name.slice(1), data: async () => f.bytes });
        out.languages = [...(out.languages || []), name];
        continue;
      }
      const fmt = detectFormat(f.bytes, f.name);
      if (fmt === 'gz') {
        const n = f.name.replace(/\.gz$/i, '').replace(/\.tgz$/i, '.tar');
        loose.push({ name: n, path: n, bytes: gunzip(f.bytes) });
        continue;
      }
      if (fmt === 'zip') {
        const files = unzip(f.bytes);
        for (const [p, b] of Object.entries(files))
          if (b.length && !/(^|\/)(__MACOSX|\.)/.test(p) && !p.endsWith('/'))
            loose.push({ name: p.split(/[/\\]/).pop(), path: p, bytes: b, packed: true });
        continue;
      }
      ready.push({ ...f, fmt });
    } catch (e) {
      if (!(f.packed && !(e instanceof UserError))) onError?.(f.name, e);
    }
  }
  for (const f of ready) {
    const s = new Source(f.name, f.bytes, f.fmt);
    s.path = f.path;
    out.push(s);
  }
  const { used } = pairFiles(out, out);
  for (const s of used) out.splice(out.indexOf(s), 1);
  return out;
}

/** Opens one file or several for a script. The first one that cannot be read stops everything. */
async function openForScript(files) {
  const sources = await openFiles(files?.[Symbol.iterator] ? [...files] : [files], {
    onError: (name, e) => {
      throw e;
    },
  });
  if (!sources.length) throw new UserError('There is nothing to convert in this file.');
  for (const s of sources) await s.inspect();
  return sources;
}
/** For scripts: `await Interchange.convert(file, 'docx')`. docs/scripting.md describes it. */
globalThis.Interchange = {
  version: document.documentElement.dataset.version,
  /** Every format: {id, name, extensions, opens, saves}. */
  formats: () => Object.values(FORMATS).map(({ id, name, exts, opens, saves }) => ({ id, name, extensions: exts, opens, saves })),
  /** What a file can become: the names of the targets, the most useful first. */
  async targets(file) {
    const sources = await openForScript(file);
    try {
      return targetsFor(sources[0]).all;
    } finally {
      for (const s of sources) s.close();
    }
  },
  /** Converts one file or a list. Returns a File, or a list when there is more than one. With join: true, a list becomes one file. */
  async convert(files, target, { join = false, ...options } = {}) {
    if (!TARGETS[target]) throw new UserError(`“${target}” is not a format that can be saved here.`);
    const sources = await openForScript(files);
    try {
      const results = [];
      if (join && sources.length > 1) {
        if (!canCombine(sources, target)) throw new UserError('These files cannot be joined into one file of this format.');
        results.push(await combine(sources, target, options));
      } else for (const s of sources) results.push(await convert(s, target, options));
      const made = results.flatMap(r => r.files).map(f => new File([f.bytes || f.text], f.name, { type: f.mime }));
      return made.length === 1 ? made[0] : made;
    } finally {
      for (const s of sources) s.close();
    }
  },
};
