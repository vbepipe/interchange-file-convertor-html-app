/** Single functions, without a browser. They take a second, so run them while you work: npm run test:unit */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fflateSync } from './unit.helpers.mjs';
import { runSource } from '../scripts/prerender.mjs';

const run = runSource();
run(`globalThis.fflate = null`);
fflateSync(run);
/** Calls a function of the source and gives the answer as plain data, since it lives in a world of its own. */
const call = (name, ...args) => {
  run('globalThis.given = null');
  run('globalThis').given = args;
  const answer = run(`(${name})(...given)`);
  return answer === undefined || typeof answer !== 'object' ? answer : JSON.parse(JSON.stringify(answer));
};
const bytes = text => `utf8(${JSON.stringify(text)})`;
/** [what is asked, what has to come out] */
const same = (title, name, cases) =>
  test(title, () => {
    for (const [args, expected] of cases) assert.deepEqual(call(name, ...args), expected, `${name}(${JSON.stringify(args).slice(1, -1)})`);
  });
const fails = (title, expression, message) => test(title, () => assert.throws(() => run(expression), e => e.name === 'UserError' && message.test(e.message))); // prettier-ignore

describe('names', () => {
  same('a name falls into base and ending', 'splitName', [
    [['a.b.pdf'], { base: 'a.b', ext: 'pdf' }],
    [['README'], { base: 'README', ext: '' }],
    [['x.PDF'], { base: 'x', ext: 'pdf' }],
    [['a.verylongending'], { base: 'a.verylongending', ext: '' }],
    [[''], { base: '', ext: '' }],
  ]);
  same('a file name that every system accepts', 'safeName', [
    [['report'], 'report'],
    [['../../etc/passwd'], 'etc passwd'],
    [['a:b*c?d"e<f>g|h'], 'a b c d e f g h'],
    [['a\u0000\n\tb'], 'a b'],
    [['invoice\u202Efdp'], 'invoicefdp'],
    [['...hidden'], 'hidden'],
    [['trailing. . '], 'trailing'],
    [['CON'], 'CON_'],
    [['console'], 'console'],
    [[''], 'file'],
    [['/'], 'file'],
    [['é'], 'é'],
    [['x'.repeat(500)], 'x'.repeat(120)],
  ]);
  same('an anchor for a heading', 'slug', [
    [['Costs & fees: Ünï'], 'costs-fees-uni'],
    [['日本 語'], '日本-語'],
  ]);
  test('names that exist get a number, whatever their capitals', () => {
    assert.deepEqual(JSON.parse(run(`JSON.stringify((n => [n('A', '.x'), n('a', '.x'), n('A', '.x')])(namer()))`)), [
      'A.x',
      'a 2.x',
      'A 3.x',
    ]);
  });
});

describe('words on the page', () => {
  same('numbers with their noun', 'plural', [
    [[0, 'page'], '0 pages'],
    [[1, 'page'], '1 page'],
    [[1234, 'page'], '1,234 pages'],
  ]);
  same('lists', 'listed', [
    [[['a']], 'a'],
    [[['a', 'b']], 'a and b'],
    [[['a', 'b', 'c']], 'a, b and c'],
  ]);
  same('sizes', 'fileSize', [
    [[999], '999 B'],
    [[9600], '9.6 KB'],
    [[12_345_678], '12 MB'],
  ]);
});

describe('pages', () => {
  same('what people type into "Pages"', 'parsePages', [
    [
      ['', 5],
      [1, 2, 3, 4, 5],
    ],
    [['2', 5], [2]],
    [
      ['1-3, 5', 10],
      [1, 2, 3, 5],
    ],
    [
      ['8-', 10],
      [8, 9, 10],
    ],
  ]);
  for (const odd of ['0', '11', 'x', '1-', '5-2', '-', '1--2', '1e9', '999999999999-9999999999999'])
    test(`"${odd}" gives pages that exist, or an explanation`, () => {
      let pages;
      try {
        pages = call('parsePages', odd, 10);
      } catch (error) {
        assert.equal(error.name, 'UserError');
        return;
      }
      assert.ok(pages.length && pages.every(p => Number.isInteger(p) && p >= 1 && p <= 10), JSON.stringify(pages));
    });
});

describe('recognising files by their contents', () => {
  for (const [what, source, name, expected] of [
    ['a PDF with a wrong name', bytes('%PDF-1.4'), 'x.txt', 'pdf'],
    ['JSON without a name', bytes('{"a":1}'), 'x', 'json'],
    ['CSV without a name', bytes('a,b\n1,2\n'), 'x', 'csv'],
    ['a web page without a name', bytes('<!DOCTYPE html><p>'), 'x', 'html'],
    ['plain text', bytes('hello'), 'note.txt', 'txt'],
    ['a PNG named .jpg', 'new Uint8Array([0x89,0x50,0x4e,0x47,13,10,26,10,0,0,0,0])', 'x.jpg', 'png'],
  ])
    test(what, () => assert.equal(run(`detectFormat(${source}, ${JSON.stringify(name)})`), expected));
  test('an empty file is refused or is text, and never stops the program', () => {
    for (const name of ['x', 'x.pdf', 'x.docx', 'x.json', 'x.txt'])
      try {
        assert.equal(typeof run(`detectFormat(new Uint8Array(), ${JSON.stringify(name)})`), 'string');
      } catch (error) {
        assert.equal(error.name, 'UserError', name);
      }
  });
  test('text in other encodings', () => {
    assert.equal(run('decodeText(new Uint8Array([0xff, 0xfe, 65, 0])).text'), 'A');
    assert.equal(run('decodeText(new Uint8Array([0xfe, 0xff, 0, 65])).text'), 'A');
    assert.equal(run('decodeText(new Uint8Array([0xe9])).text'), 'é');
    assert.equal(run('decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 65])).text').replace('\ufeff', ''), 'A');
  });
});

describe('data', () => {
  same('JSON, also with commas and comments that do not belong there', 'parseJson', [
    [['{"a":1,}'], { a: 1 }],
    [['// x\n{"a":/* y */[1,2,],}'], { a: [1, 2] }],
    [['{"a":"// no comment, ]"}'], { a: '// no comment, ]' }],
    [['\ufeff[1]'], [1]],
    [['{"id":12345678901234567890}'], { id: '12345678901234567890' }],
  ]);
  fails('a mistake in JSON is reported with its line', String.raw`parseJson('{\n"a": 1\n"b": 2}')`, /line 3/);
  fails('a mistake in JSON Lines too', String.raw`parseJsonLines('{"a":1}\nnope\n')`, /Line 2/);
  test('CSV goes there and back, whatever is in the cells', () => {
    const odd = [
      'plain',
      'with, comma',
      'with "quotes"',
      'two\nlines',
      ' spaces ',
      "it's",
      'a;b',
      '|',
      'ü 日本 🚢',
      '-5',
      '1e5',
      '00123',
      '#',
      "'x",
    ];
    const rows = [['name', 'value'], ...odd.map((a, i) => [a, odd[(i * 5 + 3) % odd.length]])];
    for (const delim of [',', ';', '\t', '|']) {
      const text = run(`((rows, delim) => writeCsv({ name: 'x', rows, head: true }, { delim, bom: false }).text)`)(rows, delim);
      assert.deepEqual(call('parseCsv', text, delim), rows, JSON.stringify(delim));
    }
  });
  test('texts that Excel would run are counted, and made harmless when asked', () => {
    const write = harmless =>
      JSON.parse(
        run(
          `JSON.stringify(writeCsv({ name: 'x', rows: [['a'], ['=1+1'], ['@x'], ['+SUM(1)'], ['-5'], ['+49 30'], ['- item'], [' =1']], head: true }, { harmless: ${harmless} }))`,
        ),
      );
    assert.equal(write(false).formulas, 4);
    assert.equal(write(true).formulas, 0);
    assert.equal(write(true).text, "a\r\n'=1+1\r\n'@x\r\n'+SUM(1)\r\n-5\r\n+49 30\r\n- item\r\n' =1\r\n");
  });
  test('YAML values that refer to themselves or multiply are refused', () => {
    const limit = body => `(() => { ${body} })()`;
    assert.throws(() => run(limit('const a = {}; a.b = a; return countValues(a)')), /refers to itself/);
    assert.throws(() => run(limit('let a = [1]; for (let i = 0; i < 40; i++) a = [a, a]; return countValues(a)')), /20 million/);
    assert.equal(run(limit('const a = [1]; return countValues({ x: a, y: a })')), 5);
  });
  same('OpenDocument formulas become Excel formulas', 'excelFormula', [
    [['of:=SUM([.A1:.B2];1)'], 'SUM(A1:B2,1)'],
    [['of:=[.A1]*2'], 'A1*2'],
  ]);
});

describe('archives', () => {
  test('pack and unpack', () => {
    assert.equal(run(`decodeText(unzip(zipFiles({ 'a/b.txt': 'hello' }))['a/b.txt']).text`), 'hello');
  });
  fails('a damaged one is explained', `unzip(utf8('PK\\u0003\\u0004 nothing'))`, /damaged/);
  fails('one that claims an impossible size is refused before anything is unpacked', `(() => { const z = zipFiles({ a: 'x' }); const v = new DataView(z.buffer, z.byteOffset); for (let i = 0; i + 4 < z.length; i++) if (v.getUint32(i, true) === 0x02014b50) v.setUint32(i + 24, 0x90000000, true); return unzip(z); })()`, /damaged|2 GB/); // prettier-ignore
});

describe('pictures that a text names', () => {
  const find = (names, wanted) =>
    run(`((names, wanted) => { const b = new Beside(); for (const n of names) b.add(n, n); return b.find('text.md', wanted) || null; })`)(
      names,
      wanted,
    );
  for (const [names, wanted, expected] of [
    [['pics/a.png'], 'pics/a.png', 'pics/a.png'],
    [['a.png'], './img/a.png', 'a.png'],
    [['A B.PNG'], 'a%20b.png', 'A B.PNG'],
    [['x/a.png', 'y/a.png'], 'y/a.png', 'y/a.png'],
    [['x/a.png'], 'x\\a.png', 'x/a.png'],
    [['banana.png'], 'a.png', null],
    [['a.png'], '../../a.png', 'a.png'],
  ])
    test(`${wanted} among ${names.join(', ')}`, () => assert.equal(find(names, wanted), expected));
});

describe('errors', () => {
  for (const [what, message, expected] of [
    ['Chrome runs out of stack', 'Maximum call stack size exceeded', /levels deep/],
    ['Firefox runs out of stack', 'too much recursion', /levels deep/],
    ['out of memory', 'Array buffer allocation failed', /too large/],
    ['a text that is too long', 'Invalid string length', /too large/],
  ])
    test(what, () => assert.match(run(`explained(new RangeError(${JSON.stringify(message)}))`).message, expected));
  test('other errors stay as they are', () => assert.equal(run(`explained(new TypeError('x'))`).name, 'TypeError'));
});

describe('the guide', () => {
  test('only real conversions have an address', () => {
    assert.deepEqual(call('tripOf', '#pdf-to-docx'), { from: 'pdf', to: 'docx' });
    for (const odd of [
      '',
      '#',
      '#pdf',
      '#pdf-to-',
      '#pdf-to-pdf',
      '#sql-to-csv',
      '#__proto__-to-pdf',
      '#constructor-to-pdf',
      '#pdf-to-docx-to-md',
      'pdf-to-docx',
      null,
    ])
      assert.equal(call('tripOf', odd), null, String(odd));
  });
  test('every format that is offered as a result can be written, and the other way round', () => {
    const { formats, targets } = JSON.parse(run('JSON.stringify({ formats: FORMATS, targets: Object.keys(TARGETS) })'));
    for (const f of Object.values(formats)) if (f.saves) assert.ok(targets.includes(f.id), f.id);
    for (const t of targets) assert.ok(t === 'spdf' || formats[t]?.saves, t);
  });
  test('the advice and the links to what is often needed are possible conversions', () => {
    const pairs = JSON.parse(run('JSON.stringify([...GOALS.map(g => [g[1], g[2]]), ...POPULAR])'));
    for (const [from, to] of pairs) assert.ok(call('goesTo', from).includes(to), `${from} to ${to}`);
  });
  test('markup in a search is shown as text', () => {
    const html = run('tableParts').call(null, '<img src=x onerror=alert(1)>').join('');
    assert.match(html, /&lt;img/);
    assert.doesNotMatch(html, /<img/);
  });
});
