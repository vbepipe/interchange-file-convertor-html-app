/** Hostile files: what somebody would try who wants to run code, freeze the page, smuggle something into a result, or break it. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import zlib from 'node:zlib';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { convert, convertText, fixture, fixtures, inPage, openPage } from './helpers.mjs';

let session;
let page;
let crashed = true;
const open = async () => {
  await session?.browser.close();
  session = await openPage();
  ({ page } = session);
  crashed = false;
  page.on('crash', () => {
    crashed = true;
  });
  await arm();
};
before(open);
after(() => session.browser.close());
beforeEach(async () => {
  if (crashed) await open(); // one crash must not hide what the next test would find
  session.mistakes.length = 0;
});

/** Puts a mark into the page that every attack tries to set. */
const arm = () =>
  page.evaluate(() => {
    window.ran = [];
    window.hit = what => window.ran.push(what);
    window.alert = window.confirm = window.prompt = what => window.ran.push(`dialog ${what}`);
  });
const unharmed = async () => {
  assert.deepEqual(await page.evaluate(() => window.ran), [], 'code from a file ran in the page');
  assert.deepEqual(
    await page.evaluate(() => {
      const extra = [];
      for (const key in {}) extra.push(key);
      return [...extra, ...Object.getOwnPropertyNames(Object.prototype).filter(k => /polluted/i.test(k))];
    }),
    [],
    'the prototype of all objects was changed',
  );
};
/** What a file ends in: the results, or the message that the person gets. Anything else fails the test. */
async function outcome(file, targets = ['html']) {
  const out = {};
  for (const target of targets)
    out[target] = await convert(page, file, target).then(
      files => files,
      error => {
        const message = String(error.message).replace(/^page\.evaluate: /, '');
        assert.match(
          message,
          /^UserError: |UserError@/,
          `${file.name} to ${target} failed without an explanation: ${message.slice(0, 300)}`,
        );
        return message;
      },
    );
  return out;
}
const textOf = files => (Array.isArray(files) ? files.map(f => f.text).join('\n') : '');
/** An Office file or e-book from a test file, with some of its parts changed. */
function rebuilt(name, change) {
  const parts = unzipSync(new Uint8Array(fs.readFileSync(fixture(name))));
  const files = Object.fromEntries(Object.entries(parts).map(([path, bytes]) => [path, Buffer.from(bytes).toString('utf8')]));
  const changed = change(files);
  assert.ok(changed && Object.keys(changed).length, 'nothing was changed');
  for (const [path, text] of Object.entries(changed)) parts[path] = typeof text === 'string' ? strToU8(text) : text;
  return { name, data: Buffer.from(zipSync(parts)) };
}

/* ---------- running code ---------- */

const ATTACKS = [
  '<script>hit("script")</script>',
  '<img src=x onerror=hit("onerror")>',
  '<svg onload=hit("svg")><animate onbegin=hit("begin") attributeName=x dur=1s></svg>',
  '<svg><script>hit("svg script")</script></svg>',
  '<iframe src="javascript:parent.hit(1)"></iframe>',
  '<iframe srcdoc="<script>parent.hit(2)</script>"></iframe>',
  '<details open ontoggle=hit("toggle")>x</details>',
  '<a href="javascript:hit(3)">one</a>',
  '<a href="java&#x09;script:hit(4)">two</a>',
  '<a href=" &#14; javascript:hit(5)">three</a>',
  '<a href="vbscript:hit(6)">four</a>',
  '<a href="data:text/html,<script>opener.hit(7)</script>">five</a>',
  '<form action="javascript:hit(8)"><button autofocus onfocus=hit("focus")>x</button></form>',
  '<math><mtext></p><style><!--</style><img title="--&gt;&lt;img src=1 onerror=hit(9)&gt;"></mtext></math>',
  '<noscript><p title="</noscript><img src=x onerror=hit(10)>"></noscript>',
  '<template><img src=x onerror=hit(11)></template>',
  '<object data="javascript:hit(12)"></object><embed src="javascript:hit(13)">',
  '<meta http-equiv="refresh" content="0;url=javascript:hit(14)">',
  '<link rel=stylesheet href="javascript:hit(15)"><base href="https://evil.example/">',
  '<p style="background:url(javascript:hit(16));behavior:url(x)">styled</p>',
  '"><img src=x onerror=hit(17)>',
  `'-hit(18)-'`,
  '${hit(19)}',
  '{{constructor.constructor("hit(20)")()}}',
].join('\n\n');
const cell = ATTACKS.replace(/\n+/g, ' ');
const quoted = `"${cell.replace(/"/g, '""')}"`;
const xml = cell.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const HOSTILE = [
  ['web page', { name: 'a.html', data: `<!DOCTYPE html><title>${xml}</title><body>${ATTACKS}<h1>After</h1>` }],
  [
    'Markdown',
    {
      name: 'a.md',
      data: `# ${ATTACKS}\n\n[x](javascript:hit(30)) [y](<java\tscript:hit(31)>) ![z](javascript:hit(32)) <javascript:hit(33)>\n\n[ref]\n\n[ref]: javascript:hit(34)\n\n\`\`\`"><img src=x onerror=hit(35)>\n${ATTACKS}\n\`\`\`\n\n> [!NOTE] ${cell}\n\n$\\href{javascript:hit(36)}{x}$ $\\unicode{<img src=x onerror=hit(37)>}$\n`,
    },
  ],
  [
    'diagram',
    {
      name: 'b.md',
      data: '```mermaid\nflowchart LR\n A["<img src=x onerror=hit(40)>"] --> B["<script>hit(41)</script>"]\n click A "javascript:hit(42)"\n click B call hit(43)\n```\n\n```mermaid\n%%{init: {"securityLevel":"loose","htmlLabels":true,"themeCSS":"</style><img src=x onerror=hit(44)>"}}%%\nflowchart LR\n C["<b onclick=hit(45)>x</b>"] --> D\n```\n',
    },
  ],
  ['plain text', { name: 'a.txt', data: ATTACKS }],
  ['CSV', { name: 'a.csv', data: `${quoted},b\n${quoted},2\n${quoted},3\n` }],
  ['JSON', { name: 'a.json', data: JSON.stringify([{ [cell]: cell, b: { [cell]: [cell] } }, { [cell]: 1 }]) }],
  ['YAML', { name: 'a.yaml', data: `a: !!js/function 'function(){hit(50)}'\n` }],
  ['YAML text', { name: 'b.yaml', data: `${JSON.stringify(cell)}: ${JSON.stringify(cell)}\n` }],
  ['XML', { name: 'a.xml', data: `<r><i n="${xml.replace(/"/g, '&quot;')}">${xml}</i><i>2</i></r>` }],
  [
    'XML with a style sheet',
    {
      name: 'b.xml',
      data: '<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="data:text/xml,%3Cx/%3E"?><r xmlns:h="http://www.w3.org/1999/xhtml"><h:script>hit(51)</h:script><h:img src="x" onerror="hit(52)"/></r>',
    },
  ],
  [
    'SVG',
    {
      name: 'a.svg',
      data: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="90" height="60" onload="hit(53)"><script>hit(54);parent.hit(55)</script><foreignObject width="50" height="50"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="parent.hit(56)"/></body></foreignObject><a xlink:href="javascript:hit(57)"><rect width="50" height="50"/></a><image href="https://evil.example/track.png" width="9" height="9"/></svg>`,
    },
  ],
  [
    'email',
    {
      name: 'a.eml',
      data: `From: "${cell.replace(/"/g, "'")}" <a@example.org>\nSubject: ${cell}\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\n\n<body>${ATTACKS}</body>`,
    },
  ],
  ['contacts', { name: 'a.vcf', data: `BEGIN:VCARD\nVERSION:3.0\nFN:${cell}\nURL:javascript:hit(58)\nEND:VCARD\n` }],
  [
    'calendar',
    { name: 'a.ics', data: `BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:${cell}\nDTSTART:20270101T100000Z\nEND:VEVENT\nEND:VCALENDAR\n` },
  ],
  ['subtitles', { name: 'a.srt', data: `1\n00:00:01,000 --> 00:00:02,000\n${cell}\n` }],
  [
    'notebook',
    {
      name: 'a.ipynb',
      data: JSON.stringify({
        cells: [
          { cell_type: 'markdown', source: [ATTACKS] },
          {
            cell_type: 'code',
            source: ATTACKS,
            outputs: [{ output_type: 'display_data', data: { 'text/html': ATTACKS, 'image/svg+xml': '<svg onload="hit(59)"/>' } }],
          },
        ],
        metadata: { language_info: { name: cell } },
        nbformat: 4,
      }),
    },
  ],
  [
    'Rich Text',
    {
      name: 'a.rtf',
      data: `{\\rtf1 {\\field{\\*\\fldinst HYPERLINK "javascript:hit(60)"}{\\fldrslt link}} ${cell.replace(/[\\{}]/g, '')}\\par}`,
    },
  ],
  [
    'Word',
    rebuilt('report.docx', files => ({
      'word/document.xml': files['word/document.xml'].replace(/<w:t( [^>]*)?>/, m => `${m}${xml}`),
      'word/_rels/document.xml.rels': files['word/_rels/document.xml.rels'].replace(
        /Target="https?:[^"]*"/g,
        'Target="javascript:hit(61)"',
      ),
    })),
  ],
  [
    'e-book',
    rebuilt('report.epub', files =>
      Object.fromEntries(
        Object.entries(files)
          .filter(([path]) => /\.x?html$/.test(path))
          .map(([path, text]) => [
            path,
            text.replace(/<\/body>/, '<script>hit(62)</script><img src="x" onerror="hit(63)"/><a href="javascript:hit(64)">x</a></body>'),
          ]),
      ),
    ),
  ],
  [
    'PowerPoint',
    rebuilt('report.pptx', files => ({ 'ppt/slides/slide1.xml': files['ppt/slides/slide1.xml'].replace(/<a:t>/, `<a:t>${xml}`) })),
  ],
  [
    'Excel',
    rebuilt('orders.xlsx', files => ({
      'xl/sharedStrings.xml': files['xl/sharedStrings.xml'].replace(/<t( [^>]*)?>/g, m => `${m}${xml}`),
    })),
  ],
  [
    'PDF',
    {
      name: 'a.pdf',
      data: '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R/OpenAction<</S/JavaScript/JS(app.alert\\(1\\);hit\\(65\\))>>/AA<</O<</S/URI/URI(https://evil.example)>>>>>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>/Annots[<</Type/Annot/Subtype/Link/Rect[0 0 300 200]/A<</S/JavaScript/JS(hit\\(66\\))>>>>]>>endobj\n4 0 obj<</Length 74>>stream\nBT /F 12 Tf 20 100 Td (<img src=x onerror=hit\\(67\\)> Ordinary words) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica/FontMatrix[1 0 0 1 \\(hit\\(68\\)\\) 0]>>endobj\ntrailer<</Root 1 0 R>>\n',
    },
  ],
];

/** Everything in a page or drawing that would run, load or send something, pictures inside it included. A real parser decides, not a pattern. */
const active = (text, type) =>
  page.evaluate(
    ([text, type]) => {
      const found = [];
      const look = (text, type) => {
        const doc = new DOMParser().parseFromString(text, type);
        if (type !== 'text/html' && doc.querySelector('parsererror')) found.push('not valid XML');
        for (const e of doc.querySelectorAll('*')) {
          if (/^(script|iframe|object|embed|base|form|handler)$/i.test(e.localName)) found.push(`<${e.localName}>`);
          if (e.getAttribute('http-equiv')?.toLowerCase() === 'refresh') found.push('refresh');
          for (const a of e.attributes) {
            const value = a.value.replace(/[\0-\x20]+/g, '');
            if (/^on/i.test(a.localName)) found.push(`${e.localName} ${a.name}`);
            if (/^(href|src|action|data|to|values)$/i.test(a.localName) && /^(javascript|vbscript|data:text\/html)/i.test(value))
              found.push(`${e.localName} ${a.name}=${value.slice(0, 40)}`);
            if (type === 'image/svg+xml' && e.localName !== 'a' && /^(src|href)$/i.test(a.localName) && /^(https?:)?\/\//i.test(value))
              found.push(`loads ${value.slice(0, 40)}`);
            const inner = /^data:image\/svg\+xml;base64,(.+)$/.exec(value);
            if (inner) look(new TextDecoder().decode(b64ToBytes(inner[1])), 'image/svg+xml');
          }
        }
      };
      look(text, type);
      return found;
    },
    [text, type],
  );

describe('code inside a file never runs', () => {
  for (const [what, file] of HOSTILE)
    test(what, { timeout: 90_000 }, async () => {
      // through the interface, with every preview that a person would see
      const state = await page.evaluate(
        async ({ name, base64 }) => {
          startOver();
          await addFiles([new File([b64ToBytes(base64)], name)]);
          const f = app.files[0];
          if (!f || f.state !== 'ready') return f?.error || 'not opened';
          const box = document.getElementById('preview');
          const wait = ms => new Promise(done => setTimeout(done, ms));
          app.view = 'original';
          renderAll();
          await wait(250);
          app.view = 'result';
          for (const t of targetsFor(f.src).all.filter(t =>
            ['html', 'pdf', 'docx', 'md', 'pptx', 'csv', 'json', 'png', 'epub'].includes(t),
          )) {
            choose(t);
            for (let i = 0; i < 200 && f.job && !['done', 'error'].includes(f.job.state); i++) await wait(50);
            await wait(120);
            for (const frame of box.querySelectorAll('iframe'))
              if (!frame.hasAttribute('sandbox') || /allow-scripts|allow-same-origin.*allow-scripts/.test(frame.getAttribute('sandbox')))
                window.hit('a frame without a cage');
            for (const e of document.querySelectorAll('#desk *'))
              for (const a of e.attributes)
                if (/^on/i.test(a.name) || (/^(href|src|action|data)$/.test(a.localName) && /^\s*(javascript|vbscript):/i.test(a.value)))
                  window.hit(`${e.localName} ${a.name}=${a.value.slice(0, 40)}`);
          }
          return 'ok';
        },
        { name: file.name, base64: Buffer.from(file.data).toString('base64') },
      );
      assert.equal(typeof state, 'string');
      await page.waitForTimeout(150);
      await unharmed();
      assert.deepEqual(session.mistakes, []);
    });

  test('the results carry nothing that could run elsewhere', { timeout: 120_000 }, async () => {
    for (const [what, file] of HOSTILE) {
      const { html, epub } = await outcome(file, ['html', 'epub'].slice(0, /csv|json|yaml|xml|xlsx|vcf|ics|srt/.test(file.name) ? 1 : 2));
      assert.deepEqual(await active(textOf(html), 'text/html'), [], `${what} as a web page`);
      if (!Array.isArray(epub)) continue;
      for (const [path, bytes] of Object.entries(unzipSync(new Uint8Array(epub[0].bytes))))
        if (/\.(xhtml|svg|opf)$/.test(path))
          assert.deepEqual(await active(Buffer.from(bytes).toString(), 'application/xml'), [], `${what} as an e-book: ${path}`);
    }
  });
});

/* ---------- freezing the page ---------- */

describe('files that are made to freeze or fill the browser', () => {
  const MB = 1024 * 1024;
  const many = (text, n) => text.repeat(n);
  const deflated = bytes => zlib.deflateRawSync(bytes, { level: 9 });
  /** A ZIP with one entry whose header may lie about its size. */
  function zip(name, data, { claims = data.length } = {}) {
    const body = deflated(data);
    const path = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(body.length, 14);
    common.writeUInt32LE(claims, 18);
    common.writeUInt16LE(path.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, path, body]);
    const central = Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), common, Buffer.alloc(14), path]);
    const end = Buffer.alloc(22);
    end.write('PK\x05\x06', 0, 'latin1');
    end.writeUInt16LE(1, 8);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(local.length, 16);
    return Buffer.concat([local, central, end]);
  }
  const CASES = [
    ['Markdown: quotes in quotes', 'a.md', many('>', 20_000) + ' x'],
    ['Markdown: lists in lists', 'a.md', Array.from({ length: 600 }, (_, i) => `${' '.repeat(i * 2)}- x`).join('\n')],
    ['Markdown: open brackets', 'a.md', many('[', 60_000)],
    ['Markdown: pictures never closed', 'a.md', many('![a](', 30_000)],
    ['Markdown: emphasis', 'a.md', many('*a_ ', 30_000)],
    ['Markdown: backticks', 'a.md', Array.from({ length: 1500 }, (_, i) => '`'.repeat(i)).join(' ')],
    ['Markdown: table with a huge row', 'a.md', `|a|\n|-|\n${many('|', 100_000)}`],
    ['Markdown: dollars', 'a.md', many('$a ', 50_000)],
    ['Markdown: emoji colons', 'a.md', many(':a', 80_000)],
    ['Markdown: spaces', 'a.md', `a${many(' ', 200_000)}b`],
    ['Markdown: definitions', 'a.md', many('a\n: b\n', 8000)],
    ['Markdown: braces', 'a.md', many('# a {#b ', 20_000)],
    ['Markdown: call-outs', 'a.md', many('> [!NOTE]\n', 10_000)],
    ['Markdown: a formula in braces', 'a.md', `$$${many('{', 20_000)}${many('}', 20_000)}$$`],
    ['Markdown: TeX macros that grow', 'a.md', '$$\\def\\a{xx}' + many('\\def\\a{\\a\\a}', 40) + '\\a$$'],
    ['web page: 50,000 elements deep', 'a.html', many('<div><b>', 25_000) + 'x'],
    ['web page: tables in tables', 'a.html', many('<table><tr><td>', 400) + 'x'],
    ['web page: tags never closed', 'a.html', many('<a href="', 40_000)],
    ['web page: styles', 'a.html', `<style>${many('a{', 40_000)}</style>${many('<p class=a>x', 3000)}`],
    ['web page: a span of a billion', 'a.html', '<table><tr><td colspan=999999999 rowspan=999999999>x<tr><td>y</table>'],
    ['text: one line of 5 MB', 'a.txt', many('a', 5 * MB)],
    ['text: looks like everything', 'a.txt', many('- | # > 1. ', 50_000)],
    ['CSV: quotes', 'a.csv', many('"', 200_001)],
    ['CSV: 16,000 columns', 'a.csv', `${many('a,', 16_000)}a\n${many('1,', 16_000)}1`],
    ['JSON: 100,000 arrays deep', 'a.json', many('[', 100_000) + many(']', 100_000)],
    ['JSON: objects in objects', 'a.json', many('{"a":', 5000) + '1' + many('}', 5000)],
    ['JSON: comment never closed', 'a.json', `{"a":1 /*${many('*', 200_000)}`],
    ['XML: 100,000 elements deep', 'a.xml', many('<a>', 100_000) + many('</a>', 100_000)],
    [
      'XML: entities that multiply',
      'a.xml',
      `<!DOCTYPE r [<!ENTITY a "ha">${Array.from({ length: 30 }, (_, i) => `<!ENTITY ${'b'.repeat(i + 1)} "${`&${i ? 'b'.repeat(i) : 'a'};`.repeat(10)}">`).join('')}]><r>&${'b'.repeat(30)};</r>`,
    ],
    [
      'YAML: references that multiply',
      'a.yaml',
      'a: &a [x,x,x,x,x,x,x,x,x]\n' +
        Array.from({ length: 12 }, (_, i) => {
          const [k, v] = [String.fromCharCode(98 + i), String.fromCharCode(97 + i)];
          return `${k}: &${k} [${Array(9).fill(`*${v}`).join(',')}]`;
        }).join('\n'),
    ],
    ['YAML: a reference to itself', 'a.yaml', 'a: &a\n  b: *a\n'],
    ['YAML: 20,000 deep', 'a.yaml', many('[', 20_000) + many(']', 20_000)],
    ['TOML: dots', 'a.toml', `${many('a.', 20_000)}a = 1`],
    ['Rich Text: 100,000 groups deep', 'a.rtf', `{\\rtf1 ${many('{\\b ', 100_000)}x`],
    ['Rich Text: binary of any length', 'a.rtf', '{\\rtf1 {\\pict\\bin2147483647 x}y}'],
    ['email: parts in parts', 'a.eml', `${many('Content-Type: multipart/mixed; boundary="a"\n\n--a\n', 4000)}x`],
    ['email: headers', 'a.eml', `From: a\nSubject: ${many('=?utf-8?q?a?= ', 20_000)}\n\nx`],
    ['subtitles: arrows', 'a.srt', many('00:00:01,000 --> ', 30_000)],
    ['contacts: folded lines', 'a.vcf', `BEGIN:VCARD\nFN:a${many('\n a', 50_000)}\nEND:VCARD`],
    ['calendar: nested events', 'a.ics', many('BEGIN:VEVENT\n', 20_000)],
    [
      'SVG: a drawing of a billion pixels',
      'a.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="999999999" height="999999999"><rect width="9" height="9"/></svg>',
    ],
    [
      'SVG: shapes that multiply',
      'a.svg',
      `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><g id="a0"><rect width="1" height="1"/></g>${Array.from({ length: 9 }, (_, i) => `<g id="a${i + 1}">${`<use href="#a${i}"/>`.repeat(8)}</g>`).join('')}</svg>`,
    ],
    ['ZIP: 300 MB of zeros that claim to be 10 bytes', 'a.zip', zip('a.txt', Buffer.alloc(300 * MB), { claims: 10 })],
    ['ZIP: a file that claims 4 GB', 'a.zip', zip('a.txt', Buffer.from('x'), { claims: 0xfffffffe })],
    ['Excel: 300 MB of spaces', 'a.xlsx', zip('xl/worksheets/sheet1.xml', Buffer.alloc(300 * MB, 32))],
    ['Word: 300 MB of spaces', 'a.docx', zip('word/document.xml', Buffer.alloc(300 * MB, 32))],
    ['gzip: 300 MB of zeros', 'a.txt.gz', zlib.gzipSync(Buffer.alloc(300 * MB))],
    [
      'gzip: zeros whose length is a lie',
      'a.txt.gz',
      Buffer.concat([zlib.gzipSync(Buffer.alloc(100 * MB)).subarray(0, -4), Buffer.from([1, 0, 0, 0])]),
    ],
    [
      'PDF: pages in a circle',
      'a.pdf',
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[2 0 R 2 0 R]/Count 999999999>>endobj\ntrailer<</Root 1 0 R>>',
    ],
  ];
  for (const [what, name, data] of CASES)
    test(what, { timeout: 75_000 }, async () => {
      const t0 = Date.now();
      await outcome({ name, data }, name.endsWith('csv') ? ['html', 'xlsx'] : ['html', 'pdf']);
      const seconds = (Date.now() - t0) / 1000;
      assert.ok(seconds < 40, `it took ${seconds.toFixed(0)} seconds`);
      assert.equal(await page.evaluate(() => 1 + 1), 2, 'the page no longer answers');
      assert.deepEqual(session.mistakes, []);
    });
});

/* ---------- other tricks ---------- */

describe('other tricks', () => {
  test('names that JavaScript itself uses change nothing outside the file', async () => {
    const evil = '{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}},"a":1}';
    const files = [
      { name: 'a.json', data: `[${evil},${evil}]` },
      { name: 'b.json', data: evil },
      { name: 'a.jsonl', data: `${evil}\n${evil}\n` },
      { name: 'a.yaml', data: '__proto__:\n  polluted: 1\nconstructor:\n  prototype:\n    polluted: 2\n<<: {__proto__: {polluted: 3}}\n' },
      { name: 'a.toml', data: '[__proto__]\npolluted = 1\n[constructor.prototype]\npolluted = 2\n' },
      {
        name: 'a.xml',
        data: '<__proto__><polluted>1</polluted><constructor><prototype><polluted>2</polluted></prototype></constructor></__proto__>',
      },
      { name: 'a.csv', data: '__proto__,constructor,hasOwnProperty,toString\npolluted,1,2,3\n4,5,6,7\n' },
      {
        name: 'a.md',
        data: '---\n__proto__:\n  polluted: 1\n---\n[__proto__]: x\n[^__proto__]\n\n[^__proto__]: note\n\n[a][constructor]\n\n:__proto__: :constructor:\n',
      },
      { name: 'a.ics', data: 'BEGIN:VCALENDAR\nBEGIN:VEVENT\n__PROTO__:x\nCONSTRUCTOR:y\nEND:VEVENT\nEND:VCALENDAR\n' },
      { name: 'a.vcf', data: 'BEGIN:VCARD\n__PROTO__:x\nCONSTRUCTOR;TYPE=toString:y\nFN:z\nEND:VCARD\n' },
      {
        name: 'a.html',
        data: '<p class="__proto__ constructor" id="__proto__">x</p><a href="#__proto__">y</a><style>.__proto__{color:red}</style>',
      },
    ];
    for (const file of files) {
      await outcome(file, ['html', /json|yaml|toml|xml/.test(file.name) ? 'xml' : 'pdf']);
      await unharmed();
    }
    const back = JSON.parse(
      await convertText(page, { name: 'b.json', data: '{"a":{"__proto__":5,"constructor":6}}' }, 'yaml').then(() => '1'),
    );
    assert.equal(back, 1);
  });

  test('file names cannot leave the folder, hide their type or carry markup', async () => {
    const names = [
      '../../../etc/passwd.md',
      '..\\..\\windows\\system.ini.md',
      '/absolute.md',
      'C:\\Users\\x.md',
      'invoice\u202Efdp.md',
      'a\u0000b.md',
      'line\nbreak.md',
      '<img src=x onerror=hit(70)>.md',
      `${'long'.repeat(200)}.md`,
      '.md',
      '....md',
      'CON.md',
      'a:b*c?d"e|f.md',
    ];
    for (const name of names) {
      const [made] = await convert(page, { name, data: '# x\n\n![a](data:image/png;base64,iVBORw0KGgo=)\n' }, 'html');
      assert.doesNotMatch(
        made.name,
        /[/\\\u0000-\u001f\u202a-\u202e\u2066-\u2069<>:"|?*]/,
        `${JSON.stringify(name)} gave ${JSON.stringify(made.name)}`,
      );
      assert.ok(made.name.length <= 200 && /^[^.].*\.html$/.test(made.name), JSON.stringify(made.name));
    }
    // and inside a ZIP, in both directions
    const evil = Object.fromEntries(names.slice(0, 4).map(name => [name, strToU8(`# ${name}`)]));
    const packed = await page.evaluate(
      async base64 => {
        startOver();
        await addFiles([new File([b64ToBytes(base64)], 'evil.zip')]);
        const names = app.files.map(f => f.name);
        startOver();
        return names;
      },
      Buffer.from(zipSync(evil)).toString('base64'),
    );
    assert.ok(packed.length >= 2);
    for (const name of packed) assert.doesNotMatch(name, /[/\\]|^\.\./, name);
    await unharmed();
  });

  test('a file that pretends to be another kind is recognised or refused', { timeout: 300_000 }, async () => {
    const disguises = ['pdf', 'docx', 'xlsx', 'csv', 'json', 'html', 'png', 'rtf', 'sqlite', 'eml'];
    let i = 0;
    for (const name of fixtures) {
      const data = fs.readFileSync(fixture(name));
      if (data.length > 1e6) continue;
      await outcome({ name: `disguised.${disguises[i++ % disguises.length]}`, data });
    }
    assert.deepEqual(session.mistakes, []);
  });

  test('XML cannot read other files or websites', async () => {
    for (const address of ['file:///etc/passwd', 'https://evil.example/x'])
      for (const [name, data] of [
        ['a.xml', `<!DOCTYPE r [<!ENTITY x SYSTEM "${address}">]><r><i>before &x; after</i></r>`],
        [
          'a.svg',
          `<!DOCTYPE svg [<!ENTITY x SYSTEM "${address}">]><svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><text>&x;</text></svg>`,
        ],
        [
          'b.xml',
          `<!DOCTYPE r SYSTEM "${address}"><r xmlns:xi="http://www.w3.org/2001/XInclude"><xi:include href="${address}" parse="text"/></r>`,
        ],
      ]) {
        const { html } = await outcome({ name, data });
        assert.doesNotMatch(textOf(html), /root:.*:0:0/);
      }
  });

  test('the list of websites that may be reached cannot be used to change the policy', async () => {
    const attempts = [
      "'self' https:",
      'https://a.example; script-src *',
      'https:',
      '*',
      'http://a.example',
      'https://a.example/x',
      'data:',
      "https://a.example 'unsafe-eval'",
    ];
    await page.evaluate(list => sessionStorage.setItem('interchange.sites', JSON.stringify(list)), attempts);
    await page.reload();
    await arm();
    assert.deepEqual(await page.evaluate(() => window.allowedSites), []);
    const policy = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
    assert.doesNotMatch(policy, /a\.example|script-src \*/);
    assert.match(policy, /; connect-src '(none|self)'$/, 'nothing but this page itself may be reached');
    for (const junk of ['{"length":5}', '"x"', '[null,{},[]]', '{', '7'])
      assert.equal(
        await page.evaluate(async text => {
          sessionStorage.setItem('interchange.sites', text);
          return text.length > 0;
        }, junk),
        true,
      );
    await page.reload();
    await arm();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.ready), 'yes');
  });

  test('damaged settings in the browser do not stop the page', async () => {
    for (const junk of ['{', 'null', '[]', '"x"', '{"page":{"a":1},"dpi":"NaN","font":"<b>"}']) {
      await page.evaluate(text => localStorage.setItem('interchange.settings', text), junk);
      await page.reload();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.ready), 'yes', junk);
      await outcome({ name: 'a.md', data: '# x' }, ['pdf', 'html']);
    }
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await arm();
  });

  test('CSV with cells that Excel would run as formulas comes with a warning, and can be made harmless', async () => {
    const data = 'name,value\n=HYPERLINK("https://evil.example"),1\n"=cmd|\' /C calc\'!A0",2\n@SUM(1),3\n-5,+49 30 1234\n\t=1+1,x\n';
    const run = options =>
      inPage(
        page,
        {
          name: 'a.json',
          data: JSON.stringify(
            data
              .trim()
              .split('\n')
              .slice(1)
              .map(l => ({ name: l.slice(0, l.lastIndexOf(',')).replace(/^"|"$/g, ''), value: 1 })),
          ),
        },
        `async (source, options) => { await source.inspect(); const r = await convert(source, 'csv', options); return [r.files[0].text ?? new TextDecoder().decode(r.files[0].bytes), r.notes]; }`,
        options,
      );
    const [plain, notes] = await run({});
    assert.match(plain, /^"?=HYPERLINK/m);
    assert.match(notes.join(' '), /4 texts here start like a formula/);
    const [safe, quiet] = await run({ noFormulas: true });
    assert.doesNotMatch(safe, /^"?\s*[=@]/m);
    assert.match(safe, /^-5,/m, 'a negative number is not a formula');
    assert.deepEqual(quiet, []);
  });
});

/* ---------- damaged files ---------- */

describe('damaged files', () => {
  const png = fs.readFileSync(fixture('chart.png'));
  const jpg = fs.readFileSync(fixture('chart.jpg'));
  const noise = bytes => bytes.map((b, i) => (i > 100 && i % 7 === 0 ? (i * 31) & 255 : b));
  const huge = Buffer.from(png);
  huge.writeUInt32BE(60_000, 16);
  huge.writeUInt32BE(60_000, 20);
  for (const [name, data] of [
    ['only-a-header.png', png.subarray(0, 24)],
    ['cut.jpg', jpg.subarray(0, 200)],
    ['noise.jpg', noise(jpg)],
    ['not-a-picture.png', Buffer.from('hello')],
    ['sixty-thousand-wide.png', huge],
    ['cut.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect')],
    ['cut.heic', fs.readFileSync(fixture('chart.heic')).subarray(0, 500)],
  ])
    test(`a damaged picture never stops a document, and is named: ${name}`, { timeout: 90_000 }, async () => {
      const text = { name: 'a.md', data: `# Title\n\nbefore\n\n![A picture](${name})\n\nafter` };
      for (const target of ['pdf', 'docx', 'html', 'pptx', 'odt', 'rtf', 'epub']) {
        const notes = await page.evaluate(
          async ([files, target]) => {
            const [source] = await openFiles(files.map(f => ({ name: f.name, bytes: b64ToBytes(f.base64) })));
            await source.inspect();
            const made = await convert(source, target);
            return made.files[0].size > 0 ? made.notes.join(' ') : 'empty';
          },
          [[text, { name, data }].map(f => ({ name: f.name, base64: Buffer.from(f.data).toString('base64') })), target],
        );
        assert.match(notes, /1 picture is not in the result, because it is damaged/, target);
        assert.ok(notes.includes(name), target);
      }
    });
  for (const name of ['chart.heic', 'chart.tiff'])
    test(`a picture of another kind beside a text is converted: ${name}`, { timeout: 90_000 }, async () => {
      const html = await convertText(
        page,
        [
          { name: 'a.md', data: `![A](${name})` },
          { name, data: fs.readFileSync(fixture(name)) },
        ],
        'html',
      );
      assert.match(html, /<img[^>]+src="data:image\/(png|jpeg);base64,/);
    });
  test('a drawing with text boxes, as draw.io makes them, can be converted', async () => {
    const data =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#06c"/><foreignObject width="200" height="100"><div xmlns="http://www.w3.org/1999/xhtml">Pier</div></foreignObject></svg>';
    const [made] = await convert(page, { name: 'a.svg', data }, 'png');
    assert.ok(made.bytes.length > 300);
  });
  test('numbers in a file do not decide how much memory is used', { timeout: 90_000 }, async () => {
    const sheet = rebuilt('orders.xlsx', files => ({
      'xl/worksheets/sheet1.xml': files['xl/worksheets/sheet1.xml'].replace(
        /<\/sheetData>/,
        '<row r="999999999"><c r="ZZZ999999999" t="n"><v>1</v></c></row></sheetData>',
      ),
    }));
    const digits = rebuilt('orders.ods', files => ({
      'content.xml': files['content.xml'].replace(/number:(min-integer-digits|decimal-places)="\d+"/g, 'number:$1="999999999"'),
    }));
    const dbf = Buffer.from(fs.readFileSync(fixture('stock.dbf')));
    dbf.writeUInt32LE(0xffffffff, 4);
    for (const file of [sheet, digits, { name: 'stock.dbf', data: dbf }]) {
      const t0 = Date.now();
      const { html } = await outcome(file, ['html']);
      assert.ok(Array.isArray(html), `${file.name}: ${html}`);
      assert.ok(Date.now() - t0 < 20_000, file.name);
    }
  });
  test('a library that never answers is stopped', { timeout: 30_000 }, async () => {
    const message = await page.evaluate(async () => {
      const worker = makeWorker([], () => ({ forever: () => { for (;;); }, fine: () => 7 })); // prettier-ignore
      const error = await worker.call('forever', [], { patience: 500 }).catch(e => e);
      return [error.name, error.message, await worker.call('fine', [], { patience: 5000 })];
    });
    assert.equal(message[0], 'UserError');
    assert.match(message[1], /far longer/);
    assert.equal(message[2], 7);
  });

  test('every test file, damaged at random, gives a result or an explanation', { timeout: 600_000 }, async () => {
    // FUZZ=20 npm run test:attack    tries more. SEED=5 tries others. The same numbers always damage the files in the same way.
    const rounds = +(process.env.FUZZ || 1);
    let state = +(process.env.SEED || 7);
    const random = n => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return state % n;
    };
    const pieces = [
      '<',
      '>',
      '"',
      '&',
      '&#x0;',
      '<![CDATA[',
      ']]>',
      '\0',
      '-1',
      '1e309',
      '999999999999',
      '{{',
      '[[',
      '](',
      '```',
      '|',
      '%zz',
      '<table>',
      '</w:p>',
      '__proto__',
      '$$',
      '\\frac{',
    ];
    const damageText = text => {
      for (let i = random(5) + 1; i > 0; i--) {
        const from = random(text.length + 1);
        const to = Math.min(text.length, from + random(60));
        const part = text.slice(from, to);
        text =
          text.slice(0, from) +
          ['', pieces[random(pieces.length)] + part, part.repeat(random(40) + 1), part.replace(/\d+/g, '999999999')][random(4)] +
          text.slice(to);
      }
      return text;
    };
    const damage = (name, bytes) => {
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        const parts = unzipSync(new Uint8Array(bytes));
        const names = Object.keys(parts).filter(path => /\.(xml|rels|xhtml|opf|html)$/.test(path) && !path.includes('Content_Types'));
        if (names.length) {
          const path = names[random(names.length)];
          parts[path] = strToU8(damageText(Buffer.from(parts[path]).toString('utf8')));
          return Buffer.from(zipSync(parts, { level: 1 }));
        }
      }
      if (/\.(md|html|txt|csv|tsv|jsonl?|ya?ml|xml|toml|svg|srt|vtt|vcf|ics|eml|mht|ipynb|rtf|fods)$/.test(name))
        return Buffer.from(damageText(bytes.toString('utf8')));
      const copy = Buffer.from(bytes);
      if (random(3) === 0) return copy.subarray(0, random(copy.length));
      for (let i = random(20); i >= 0; i--) copy[random(copy.length)] = random(256);
      return copy;
    };
    const failures = [];
    for (let round = 0; round < rounds; round++)
      for (const name of fixtures) {
        const bytes = fs.readFileSync(fixture(name));
        if (bytes.length > 1.5e6 || name.startsWith('scan')) continue;
        const data = damage(name, bytes);
        const t0 = Date.now();
        await outcome({ name, data }).catch(error => failures.push(`${name}, round ${round}: ${error.message.slice(0, 300)}`));
        if (Date.now() - t0 > 40_000) failures.push(`${name}, round ${round}: ${Date.now() - t0} ms`);
        if (crashed) await open();
      }
    assert.deepEqual(failures, []);
    await unharmed();
  });
});
