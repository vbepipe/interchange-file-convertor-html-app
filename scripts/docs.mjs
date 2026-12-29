/**
 * Writes the parts of the documentation that repeat what the source already says, so that they cannot go out of date.
 *
 *   node scripts/docs.mjs            writes docs/formats.md, docs/conversions.md, docs/reference.md and the tables in docs/engines.md
 *   node scripts/docs.mjs --check    writes nothing, and fails when one of them does not match the source,
 *                                    or when a text names a wrong number of formats
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { parse } from 'acorn';
import prettier from 'prettier';
import { ENGINES, LICENCES, root, versionOf } from './engines.mjs';

const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = fs
  .readdirSync(path.join(root, 'src'))
  .filter(name => /^\d\d-.*\.js$/.test(name))
  .sort();
const MADE = 'This page is made from the source by `npm run docs`. Change the source, not this page.';

/** The tables in the source that describe formats and settings, taken from the running code. */
function describe() {
  // everything except the interface runs without a page, as long as nothing is converted
  const element = { dataset: {}, style: {}, append() {}, getContext: () => ({}) };
  const context = vm.createContext({
    ...{ TextDecoder, TextEncoder, URL, Blob, AbortController, DOMException, console, setTimeout, structuredClone, Intl },
    document: { documentElement: element, head: element, createElement: () => element, addEventListener() {}, readyState: 'complete' },
    navigator: { language: 'en-GB', languages: ['en-GB'], hardwareConcurrency: 4 },
    location: { href: 'about:blank' },
    MessageChannel: class {
      port1 = {};
      port2 = {};
    },
    addEventListener() {},
  });
  const code = sources.filter(name => name < '70').map(name => read(`src/${name}`));
  vm.runInContext(code.join('\n'), context);
  return vm.runInContext('({ LINES, FORMATS, KIND, OPTIONS, TARGETS, targetsFor, optionDefault })', context);
}
const { LINES, FORMATS, KIND, OPTIONS, TARGETS, targetsFor, optionDefault } = describe();

const cell = text => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(row => `| ${row.map(x => cell(x)).join(' | ')} |`).join('\n');
const nameOf = id => TARGETS[id]?.name || FORMATS[id]?.name || id;

/** Stands in for a file that has everything a format can have, so that every target and setting shows up. */
const example = (fmt, info = {}) => ({
  fmt,
  kind: KIND[fmt] || 'image',
  text: '',
  bytes: new Uint8Array(),
  opts: {},
  info: { tables: 1, sheets: 2, pages: 2, hidden: 1, pictures: 1, ...info },
});

function formatsPage() {
  const all = Object.values(FORMATS);
  const opens = all.filter(f => f.opens);
  const saves = all.filter(f => f.saves);
  const groups = Object.entries(LINES).map(([line, title]) => {
    const rows = all
      .filter(f => f.line === line)
      .map(f => [f.name, f.exts.map(e => `.${e}`).join(' '), f.opens ? 'yes' : '', f.saves ? 'yes' : '', f.good, f.watch]);
    return `## ${title}\n\n${table(['Format', 'File names', 'Opens', 'Saves', 'Good for', 'Watch for'], rows)}`;
  });
  const choices = (id, fmt = 'pdf') => {
    const o = OPTIONS[id];
    if (o.type === 'toggle') return 'on or off';
    if (o.type === 'text') return o.hint;
    const values = typeof o.values === 'function' ? o.values({ info: { names: [] } }) : o.values;
    return values.map(([value, label]) => `\`${value === '\t' ? '\\t' : value}\` ${label}`).join('<br>') || fmt;
  };
  const start = id => {
    const { def, type } = OPTIONS[id];
    if (typeof def === 'function') return 'depends on the file';
    if (def === 'auto' && type === 'toggle') return 'decided by the content';
    if (def === '') return 'empty';
    return type === 'toggle' ? (def ? 'on' : 'off') : `\`${def}\``;
  };
  const settings = Object.entries(OPTIONS);
  const reading = settings.filter(([, o]) => o.on === 'source').map(([id, o]) => [`\`${id}\``, o.label, choices(id), start(id)]);
  const writing = settings
    .filter(([, o]) => o.on !== 'source')
    .map(([id, o]) => {
      const users = Object.keys(TARGETS).filter(t => TARGETS[t].opts.includes(id));
      // three settings appear by the kind of file, not only by the target
      const where = users.map(nameOf);
      if (id === 'imgPage') where.push('PDF from pictures');
      if (id === 'layout') where.push('Plain text from PDF');
      if (id === 'split') where.push('tables and databases from JSON, YAML, TOML and XML');
      if (['page', 'size'].includes(id)) where.push('pictures of a document');
      return [`\`${id}\``, o.label, choices(id), start(id), where.join(', ')];
    });
  return `# Formats and settings

${MADE}

Interchange opens ${opens.length} formats and saves ${saves.length}. “Watch for” says what gets lost, whichever way you convert.
[Conversions](conversions.md) lists what each format can become.

${groups.join('\n\n')}

A PDF that is only a scan can also be saved as a **searchable PDF** (\`spdf\`): the same pages with their text underneath, so that it can be found and copied.

## Settings for reading a file

These belong to one file. The page shows a setting only where it changes something. The first column is its name for [scripts](scripting.md).

${table(['Name', 'Setting', 'Choices', 'Starts as'], reading)}

\`how\` starts as \`${optionDefault('how', example('jpg'), 'pdf')}\` for PDF, and as \`${optionDefault('how', example('jpg'), 'docx')}\` for everything else.

## Settings for writing the result

The page remembers these for the next time.

${table(['Name', 'Setting', 'Choices', 'Starts as', 'Used for'], writing)}
`;
}

function conversionsPage() {
  const list = ids => ids.map(nameOf).join(', ');
  const groups = Object.entries(LINES).map(([line, title]) => {
    const rows = Object.values(FORMATS)
      .filter(f => f.line === line && f.opens)
      .map(f => {
        const { best, all } = targetsFor(
          example(f.id, f.id === 'srt' || f.id === 'vtt' ? { cues: true } : f.id === 'vcf' ? { contacts: true } : {}),
        );
        return [f.name, list(best), list(all.filter(t => !best.includes(t)))];
      });
    return `## ${title}\n\n${table(['From', 'Best', 'Also'], rows)}`;
  });
  const scan = targetsFor(example('pdf', { scan: true }));
  const ids = Object.keys(TARGETS).map(id => [nameOf(id), `\`${id}\``]);
  return `# Conversions

${MADE}

“Best” is what the page suggests first. Some targets depend on what is in the file:

- Documents become Excel, CSV or OpenDocument sheets only when they contain a table.
- A scanned PDF can also become a searchable PDF. Its best targets are ${list(scan.best)}.
- Tables with columns for times and text can also become SRT or WebVTT subtitles.
- Tables with columns for names and phone numbers or emails can also become contacts.

${groups.join('\n\n')}

## Names of the targets

[Scripts](scripting.md) use these names: \`await Interchange.convert(file, 'docx')\`.

${table(['Target', 'Name'], ids)}
`;
}

/** Turns the inside of a comment into text. */
const comment = text =>
  text
    .replace(/^\/\*\*?/, '')
    .replace(/\*\/$/, '')
    .split('\n')
    .map(line => line.replace(/^\s*\* ?/, ''))
    .join('\n')
    .trim();
/** Escapes what Markdown would read as HTML, except inside code. */
const plain = text =>
  text.replace(/`[^`]*`|[<>]|\*+(?=\w)|\b__\w+__\b/g, m =>
    m === '<' ? '&lt;' : m === '>' ? '&gt;' : /^[*_]/.test(m) ? m.replace(/[*_]/g, '\\$&') : m,
  );

/** Everything a source file declares at the top level, with the comment above it. Classes and objects come with their commented members. */
function declarations(code) {
  const comments = [];
  const tree = parse(code, { ecmaVersion: 'latest', onComment: (block, text, start, end) => comments.push({ block, text, end }) });
  /** The comment that ends right before this place. */
  const above = node => {
    const c = comments.findLast(q => q.block && q.text.startsWith('*') && q.end < node.start && !code.slice(q.end, node.start).trim());
    return c && comment(`/*${c.text}*/`);
  };
  const isFunction = node => /^(Arrow)?Function/.test(node?.type || '');
  /** A call as it is written, without default values: name(a, { b, c }). */
  const call = (name, { params }) => {
    const text = q => {
      if (q.type === 'AssignmentPattern') return text(q.left);
      if (q.type === 'RestElement') return `...${text(q.argument)}`;
      if (q.type === 'ObjectPattern')
        return q.properties.length ? `{ ${q.properties.map(p => (p.key ? p.key.name : text(p))).join(', ')} }` : '{}';
      return code.slice(q.start, q.end).replace(/\s+/g, ' ');
    };
    return `${name}(${params.map(text).join(', ')})`;
  };
  const members = list =>
    list
      .filter(m => m.key?.name)
      .map(m => ({ label: isFunction(m.value) && m.kind !== 'get' ? call(m.key.name, m.value) : m.key.name, doc: above(m) }))
      .filter(m => m.doc);
  return tree.body.flatMap(node => {
    const doc = above(node);
    if (node.type === 'FunctionDeclaration') return [{ label: call(node.id.name, node), doc }];
    if (node.type === 'ClassDeclaration') return [{ label: `class ${node.id.name}`, doc, methods: members(node.body.body) }];
    if (node.type !== 'VariableDeclaration') return [];
    return node.declarations.map(d => ({
      label: isFunction(d.init) ? call(d.id.name, d.init) : d.id.name,
      doc,
      methods: d.init?.type === 'ObjectExpression' ? members(d.init.properties) : [],
    }));
  });
}

function referencePage() {
  const parts = sources.map(name => {
    const code = read(`src/${name}`);
    const [, title, about] = /\/\*\*\n \* @file ([^\n]+)\n([\s\S]*?) \*\//.exec(code);
    const oneLine = text => plain(text.replace(/\s*\n\s*/g, ' '));
    const entries = declarations(code).map(({ label, doc, methods = [] }) => {
      if (!doc) throw new Error(`${name}: ${label} has no comment that says what it is for.`);
      return [`- \`${label}\`: ${oneLine(doc)}`, ...methods.map(m => `  - \`${m.label}\`: ${oneLine(m.doc)}`)].join('\n');
    });
    return { name, title, about: comment(about), entries };
  });
  return `# Reference

${MADE}

Everything that the source files share with each other, in the order of the files. [Modules](modules.md) explains how they work together.

${parts.map(p => `- [${p.name}](#${p.name.replace(/\./g, '').toLowerCase()}): ${p.title}`).join('\n')}

${parts.map(p => `## ${p.name}\n\n**${p.title}.** ${plain(p.about.replace(/\n/g, ' '))} [Open the file](../src/${p.name})\n\n${p.entries.join('\n')}`).join('\n\n')}
`;
}

/** Fills the tables in docs/engines.md, between their marks. The text around them is written by hand. */
function enginesPage() {
  const from = list =>
    list
      .map(name =>
        name.startsWith('assets/')
          ? `[${name}](../${name})`
          : name === 'the list below'
            ? 'the licence texts'
            : `[${name}](https://www.npmjs.com/package/${name}) ${versionOf(name)}`,
      )
      .join('<br>');
  const where = { page: 'in the page', worker: 'in a worker', data: 'holds data' };
  const tables = {
    engines: table(
      ['Block', 'What it does', 'Made from', 'Runs', 'Loaded by', 'Size unpacked'],
      ENGINES.map(e => [
        `\`${e.id}\``,
        e.does,
        from(e.from),
        where[e.runs],
        `\`${e.used}\``,
        e.id === 'notices' ? '' : `${Math.round(e.make().length / 1024)} KB`,
      ]),
    ),
    licences: table(
      ['Part', 'Licence'],
      LICENCES.map(l => [l.name, l.licence]),
    ),
  };
  return Object.entries(tables).reduce(
    (page, [name, text]) =>
      page.replace(new RegExp(`(<!-- ${name}: start[^>]*-->)[\\s\\S]*?(<!-- ${name}: end -->)`), (_, a, b) => `${a}\n\n${text}\n\n${b}`),
    read('docs/engines.md'),
  );
}

const pages = {
  'docs/formats.md': formatsPage,
  'docs/conversions.md': conversionsPage,
  'docs/reference.md': referencePage,
  'docs/engines.md': enginesPage,
};
const settings = await prettier.resolveConfig(path.join(root, 'docs/formats.md'));
const wrong = [];
for (const [file, make] of Object.entries(pages)) {
  const text = await prettier.format(make(), { ...settings, parser: 'markdown' });
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(path.join(root, file)) || read(file) !== text) wrong.push(file);
  } else {
    fs.writeFileSync(path.join(root, file), text);
    console.log(file);
  }
}
/** Texts written by hand say how many formats there are. Finds those that no longer count right. */
function wrongCounts() {
  const all = Object.values(FORMATS);
  const opens = all.filter(f => f.opens).length;
  const saves = all.filter(f => f.saves).length;
  const texts = [
    'README.md',
    'package.json',
    'src/page.html',
    ...fs
      .readdirSync(path.join(root, 'docs'))
      .filter(f => f.endsWith('.md'))
      .map(f => `docs/${f}`),
  ];
  return texts
    .filter(file => !pages[file])
    .flatMap(file => {
      const found = (pattern, right) =>
        [...read(file).matchAll(pattern)].filter(m => +m[1] !== right).map(m => `${file} says “${m[0]}”, but it is ${right}`);
      return [...found(/(\d+) formats/g, opens), ...found(/saves (\d+)/g, saves), ...found(/(\d+) to save/g, saves)];
    });
}
if (process.argv.includes('--check')) {
  const counts = wrongCounts();
  if (counts.length) {
    console.error(`These texts count the formats wrongly. Correct them by hand.\n  ${counts.join('\n  ')}`);
    process.exitCode = 1;
  }
}
if (wrong.length) {
  console.error(`These do not match the source. Run "npm run docs".\n  ${wrong.join('\n  ')}`);
  process.exit(1);
}
if (process.argv.includes('--check') && !process.exitCode) console.log('The generated pages match the source.');
