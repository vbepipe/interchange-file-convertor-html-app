/**
 * @file The guide on the page
 *
 * Builds the map, the trip planner, the advice and the list of formats. Nothing here waits for a click or looks at the page, so the build
 * runs the same functions and puts their markup into the page (see scripts/prerender.mjs). Search engines and people without JavaScript
 * can read it there, and nothing jumps when the page starts.
 */

/** Builds an element: h('button.go', { onclick }, 'Text', child). Strings are always text, never markup. */
function h(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props !== undefined && (props === null || props instanceof Node || Array.isArray(props) || typeof props !== 'object')) {
    children.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}
/** Text with a capital first letter. */
const upper = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** The coloured label of a format, such as DOCX. */
const badge = id =>
  h('span.bul', { 'data-line': (TARGETS[id] || FORMATS[id]).line }, (id === 'spdf' ? 'pdf' : FORMATS[id].ext).toUpperCase());

/** A small train seen from the side, with three windows, drawn around 0,0. */
const TRAIN = ['M-19-10h26q13 0 13 13v3q0 4-4 4h-35q-3 0-3-3v-14q0-3 3-3z', 'M-17-6v6h7v-6zM-7-6v6h7v-6zM3-6v6h11q-2-6-8-6z'];

/** The advice under "Which format should you choose?": the goal, a usual start, the format, and the reason. */
const GOALS = [
  ['Change the text of a PDF', 'pdf', 'docx', 'Text, lists and tables come back as normal, editable content.'],
  ['Give a document to an AI tool', 'pdf', 'md', 'Small and clean, and it keeps headings, links and tables.'],
  ['Send something that looks the same for everyone', 'docx', 'pdf', 'The fonts are built in, so nothing moves.'],
  ['Put a document on a website', 'docx', 'html', 'Choose “Clean code only” to paste it into a site editor.'],
  ['Read on a phone or e-reader', 'docx', 'epub', 'The text reflows to the size you like.'],
  ['Turn notes into slides', 'md', 'pptx', 'Each heading becomes a slide, and lists become bullets.'],
  ['Work with numbers from a PDF or web page', 'pdf', 'xlsx', 'Numbers and dates become real values you can add up.'],
  ['Move a table between two programs', 'xlsx', 'csv', 'Almost everything can read it.'],
  ['Use a table in code', 'xlsx', 'json', 'You get one record per row, named by column.'],
  ['Load a table into a database', 'csv', 'sql', 'Choose SQLite for one ready-made file, or Parquet for analysis.'],
  ['Search or copy from a scan', 'jpg', 'spdf', 'The pages look the same, with the words added underneath.'],
  ['Share photos from an iPhone', 'heic', 'jpg', 'HEIC opens on Apple devices; JPG opens everywhere.'],
];
/** Shorter names for the map. */
const STOP = {
  doc: 'Word .doc',
  odt: 'ODT',
  ppt: 'PPT slides',
  odp: 'ODP slides',
  msg: 'Outlook',
  mht: 'Saved page',
  ipynb: 'Notebook',
  srt: 'SRT',
  vtt: 'WebVTT',
  xls: 'Excel .xls',
  xlsb: 'Excel .xlsb',
  ods: 'ODS',
  numbers: 'Numbers',
};

/** The libraries and typefaces inside the page. */
const CREDITS = [
  ['PDF.js', 'reads and draws PDFs', 'Apache 2.0', 'https://github.com/mozilla/pdf.js'],
  ['SheetJS', 'reads Excel, Numbers and dBase files', 'Apache 2.0', 'https://sheetjs.com'],
  ['Tesseract', 'reads text in scans', 'Apache 2.0', 'https://github.com/tesseract-ocr/tesseract'],
  ['SQLite and sql.js', 'databases', 'Public domain and MIT', 'https://github.com/sql-js/sql.js'],
  ['hyparquet', 'Parquet files', 'MIT', 'https://github.com/hyparam/hyparquet'],
  ['libheif', 'iPhone photos', 'LGPL 3.0, used unchanged', 'https://github.com/strukturag/libheif'],
  ['UTIF2', 'TIFF pictures', 'MIT', 'https://github.com/photopea/UTIF.js'],
  ['marked', 'Markdown', 'MIT', 'https://github.com/markedjs/marked'],
  ['Mermaid', 'diagrams', 'MIT', 'https://github.com/mermaid-js/mermaid'],
  ['highlight.js', 'colours for code', 'BSD 3-clause', 'https://highlightjs.org'],
  ['gemoji', 'emoji names', 'MIT', 'https://github.com/wooorm/gemoji'],
  ['Temml', 'formulas', 'MIT', 'https://temml.org'],
  ['js-yaml', 'YAML', 'MIT', 'https://github.com/nodeca/js-yaml'],
  ['smol-toml', 'TOML', 'BSD 3-clause', 'https://github.com/squirrelchat/smol-toml'],
  ['fflate', 'ZIP archives', 'MIT', 'https://github.com/101arrowz/fflate'],
  ['Figtree and Source Sans, Serif and Code', 'typefaces', 'SIL Open Font Licence', 'https://openfontlicense.org'],
  ['DejaVu Sans', 'symbols in PDFs', 'Bitstream Vera licence', 'https://dejavu-fonts.github.io'],
];

/** The address of a trip within the page, such as #pdf-to-docx. */
const tripLink = (from, to) => `#${from}-to-${to}`;
/** Reads such an address. Gives null for everything that is not a conversion this page can do. */
function tripOf(hash) {
  const m = /^#([a-z\d]{2,8})-to-([a-z\d]{2,8})$/.exec(hash || '');
  return m && Object.hasOwn(FORMATS, m[1]) && FORMATS[m[1]].opens && goesTo(m[1]).includes(m[2]) ? { from: m[1], to: m[2] } : null;
}
/** Stands in for a file of a format, to ask what such a file can become and what is kept. */
const typical = fmt => ({ kind: kindOf(fmt), fmt, text: '', info: { tables: 1, sheets: 1, pages: 2, pictures: 1, frames: 1, records: 1 } });
/** Everything a format can become here. */
const goesTo = fmt => targetsFor(typical(fmt)).all;
/** "a PDF", "an Excel": the right article in front of the name of a format. */
const aFile = id => `${/^([AEIO]|S[QRV]|X)/.test(FORMATS[id].name) ? 'an' : 'a'} ${FORMATS[id].name}`;
/** What people ask for most, as links into the planner. */
const POPULAR = [
  ['pdf', 'docx'],
  ['pdf', 'md'],
  ['md', 'pdf'],
  ['md', 'docx'],
  ['docx', 'pdf'],
  ['docx', 'md'],
  ['html', 'md'],
  ['pdf', 'xlsx'],
  ['xlsx', 'csv'],
  ['csv', 'json'],
  ['json', 'xlsx'],
  ['heic', 'jpg'],
];

/** The five lines of the map with their stops. */
const mapParts = () =>
  Object.entries(LINES).map(([line, name]) =>
    h(
      'div',
      { 'data-line': line },
      h('h2', name),
      h(
        'ul',
        Object.values(FORMATS)
          .filter(f => f.line === line)
          .map(f =>
            h(
              'li',
              h(
                `button.stop${f.opens && f.saves ? '' : f.opens ? '.tick' : '.square'}`,
                { type: 'button', 'data-format': f.id },
                STOP[f.id] || f.name,
              ),
            ),
          ),
      ),
    ),
  );
/** The advice, each entry a link into the planner. */
const goalParts = () =>
  GOALS.map(([goal, from, to, text]) =>
    h('li', h('a', { href: tripLink(from, to) }, goal), h('span.bul', TARGETS[to].name), h('span', text)),
  );
/** The links to what people ask for most. */
const popularParts = () =>
  POPULAR.map(([from, to]) => h('li', h('a', { href: tripLink(from, to) }, `${FORMATS[from].name} to ${TARGETS[to].name}`)));
/** The choices of one list of the planner, grouped like the map. */
function tripChoices(ids, chosen) {
  const lineOf = id => (TARGETS[id] || FORMATS[id]).line;
  return Object.entries(LINES)
    .map(([line, name]) => [name, ids.filter(id => lineOf(id) === line)])
    .filter(([, list]) => list.length)
    .map(([name, list]) =>
      h(
        'optgroup',
        { label: name },
        list.map(id =>
          h('option', { value: id, selected: id === chosen }, TARGETS[id] && !FORMATS[id] ? TARGETS[id].name : FORMATS[id].name),
        ),
      ),
    );
}
/** What to expect of a trip: what is kept, what is not, and a tip. */
function tripParts({ from, to }) {
  const g = guidance(typical(from), to);
  const list = (title, items) =>
    h(
      'div',
      h('h4', title),
      h(
        'ul',
        items.map(x => h('li', upper(x))),
      ),
    );
  return [
    h('h3', `${FORMATS[from].name} to ${TARGETS[to].name}`),
    h('div.sides', list('Kept', g.kept), list('Not kept', g.lost.length ? g.lost : ['Nothing is lost'])),
    g.tip && h('p.tip', g.tip),
  ];
}
/** The list of formats, all or those that contain the words looked for. */
function tableParts(words = '', open = true) {
  const q = words.trim().toLowerCase().replace(/^\./, '');
  const groups = Object.entries(LINES)
    .map(([line, name]) => [
      line,
      name,
      Object.values(FORMATS).filter(
        f => f.line === line && (!q || [f.name, f.id, ...f.exts, f.good, f.watch, name].join(' ').toLowerCase().includes(q)),
      ),
    ])
    .filter(g => g[2].length);
  const lab = t => h('span.lab', t + ' ');
  if (!groups.length) return [h('p', `No format matches “${words}”. Try an extension such as docx, or a program such as Excel.`)];
  return groups.map(([line, name, list]) =>
    h(
      'details',
      { 'data-line': line, open: !!q || open },
      h('summary', name, h('span', plural(list.length, 'format'))),
      h(
        'table',
        h(
          'tbody',
          list.map(f =>
            h(
              'tr',
              h('th', { scope: 'row' }, h('div', h('span.bul', f.ext.toUpperCase()), h('span', f.name))),
              h('td.ext', f.exts.map(e => '.' + e).join(' ')),
              h('td.yn', f.opens && f.saves ? 'Opens and saves' : f.opens ? 'Opens' : 'Saves'),
              h('td', lab('Good for:'), f.good),
              h('td', f.watch && [lab('Watch for:'), f.watch]),
            ),
          ),
        ),
      ),
    ),
  );
}
/** The libraries and their licences. */
const creditParts = () => CREDITS.map(([name, use, licence, url]) => h('li', h('a', { href: url }, name), `, ${use}. ${licence}.`));
