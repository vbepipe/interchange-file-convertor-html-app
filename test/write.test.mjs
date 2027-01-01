/**
 * Writing: every test file into every format it can become.
 * Each result is checked for its own rules, with other software where Node has some, then opened again and searched for lost words.
 *
 *   KEEP=folder    also saves every result there, for test/verify.py and for looking at them
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import XLSX from '@e965/xlsx';
import { unzipSync } from 'fflate';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { loadAll } from 'js-yaml';
import { parse as parseToml } from 'smol-toml';
import initSql from 'sql.js';
import { fixtures, inPage, openPage } from './helpers.mjs';

let session;
let SQL;
before(async () => {
  session = await openPage();
  SQL = await initSql({ locateFile: file => createRequire(import.meta.url).resolve(`sql.js/dist/${file}`) });
});
after(async () => {
  await session.browser.close();
  assert.deepEqual(session.mistakes, []);
});

/** Runs in the page: converts to every target and opens the results again. */
async function everything(source) {
  await source.inspect();
  const DOCUMENTS = ['docx', 'odt', 'rtf', 'epub', 'pptx', 'md', 'html', 'txt', 'pdf'];
  const WORKBOOKS = ['xlsx', 'xls', 'ods'];
  const UNTYPED = ['csv', 'tsv', 'vcf'];
  const bytesOf = f => f.bytes || utf8(f.text);
  const wordsIn = text => text.normalize('NFKC').match(/[\p{L}\p{N}]{3,}/gu) || [];
  /** The words of a document. Formulas, diagrams and descriptions of pictures are left out, since each format writes them its own way. */
  const documentWords = doc => {
    const texts = [];
    const visit = b => {
      if (b.c) texts.push(b.c.map(n => (n.t === 'text' ? n.v : ' ')).join(''));
      else if (b.t === 'code' && !b.drawing) texts.push(b.text);
    };
    eachBlock(doc.blocks, visit);
    for (const id in doc.notes) eachBlock(doc.notes[id], visit);
    return wordsIn(texts.join('\n'));
  };
  /** The cells of a workbook, without the empty ones at the end of rows and sheets. */
  const cells = async (s, untyped) => {
    const { sheets } = await s.book({ sheet: 'all' });
    const filled = list => list.slice(0, list.findLastIndex(x => x !== null && x !== undefined && x !== '' && x?.length !== 0) + 1);
    return JSON.stringify(
      sheets.map(sheet => filled((untyped ? typeSheet(sheet) : sheet).rows.map(row => filled([...row].map(x => x ?? null))))),
    );
  };
  const results = [];
  for (const target of targetsFor(source).all) {
    const result = { target };
    results.push(result);
    try {
      guidance(source, target);
      const { files } = await convert(source, target);
      result.files = files.map(f => ({ name: f.name, base64: bytesToB64(bytesOf(f)) }));
      const workbook = source.kind === 'book' && WORKBOOKS.includes(target);
      const document = (source.kind === 'doc' || source.kind === 'pdf') && DOCUMENTS.includes(target) && !/^scan/.test(source.name);
      if (!workbook && !document) continue;
      const [again] = await openFiles(
        files.map(f => ({ name: f.name, bytes: bytesOf(f) })),
        {
          onError: (name, error) => {
            throw error;
          },
        },
      );
      if (workbook) {
        const before = await cells(source, UNTYPED.includes(source.fmt));
        const now = await cells(again);
        result.sameCells = before === now;
        if (before !== now) result.difference = [...before].findIndex((c, i) => c !== now[i]);
        if (before !== now)
          result.difference = `${before.slice(Math.max(0, result.difference - 40), result.difference + 80)} → ${now.slice(Math.max(0, result.difference - 40), result.difference + 80)}`;
      } else {
        const have = new Map();
        const want = documentWords(await source.doc());
        const lost = [];
        for (const w of documentWords(await again.doc())) have.set(w, (have.get(w) || 0) + 1);
        for (const w of want) {
          if (have.get(w)) have.set(w, have.get(w) - 1);
          else lost.push(w);
        }
        result.lost = [...new Set(lost)].slice(0, 12);
        result.share = want.length ? lost.length / want.length : 0;
      }
      again.close();
    } catch (error) {
      result.error = `${error.name}: ${error.message}`;
      result.expected = error instanceof UserError;
    }
  }
  return results;
}

const text = bytes => Buffer.from(bytes).toString('utf8');
/** Asks the browser whether these are well-formed XML. Returns the names of those that are not. */
const brokenXml = parts =>
  session.page.evaluate(
    list =>
      list
        .filter(([, xml]) => new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('parsererror').length)
        .map(([name]) => name),
    parts,
  );
/** ZIP-based formats: every part is well-formed, every relationship leads somewhere, every part has a type. */
async function checkPackage(bytes) {
  const parts = unzipSync(bytes);
  const names = Object.keys(parts);
  const xml = names.filter(n => /\.(xml|rels|xhtml|opf|ncx)$/.test(n)).map(n => [n, text(parts[n])]);
  assert.deepEqual(await brokenXml(xml), [], 'parts that are not well-formed');
  if (parts['[Content_Types].xml']) {
    const types = text(parts['[Content_Types].xml']);
    for (const name of names)
      if (name !== '[Content_Types].xml')
        assert.ok(
          types.includes(`PartName="/${name}"`) || types.includes(`Extension="${name.split('.').pop()}"`),
          `${name} has no content type`,
        );
    for (const [name, body] of xml.filter(([n]) => n.endsWith('.rels')))
      for (const [relationship, target] of body.matchAll(/<Relationship [^>]*Target="([^"]+)"[^>]*>/g)) {
        if (/TargetMode="External"/.test(relationship)) continue;
        const from = path.posix.dirname(path.posix.dirname(name));
        const full = target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(from, target));
        assert.ok(parts[full], `${name} points to ${full}, which is missing`);
      }
  } else {
    const first = Buffer.from(bytes);
    assert.equal(first.readUInt16LE(8), 0, 'the mimetype is stored without compression');
    assert.equal(first.subarray(30, 38).toString(), 'mimetype', 'the mimetype comes first');
  }
}
const starts =
  (...heads) =>
  bytes =>
    assert.ok(
      heads.some(h => Buffer.from(bytes).subarray(0, h.length).equals(Buffer.from(h, 'latin1'))),
      'the file starts wrongly',
    );
/** What each kind of file must fulfil. */
const CHECKS = {
  docx: checkPackage,
  pptx: checkPackage,
  odt: checkPackage,
  epub: checkPackage,
  xlsx: async bytes => {
    await checkPackage(bytes);
    assert.ok(XLSX.read(bytes).SheetNames.length);
  },
  ods: async bytes => {
    await checkPackage(bytes);
    assert.ok(XLSX.read(bytes).SheetNames.length);
  },
  xls: bytes => assert.ok(XLSX.read(bytes).SheetNames.length),
  pdf: bytes => {
    const body = Buffer.from(bytes).toString('latin1');
    assert.match(body, /^%PDF-1\.7/);
    const at = +/startxref\s+(\d+)\s+%%EOF\s*$/.exec(body)[1];
    assert.match(body.slice(at, at + 30), /^\d+ 0 obj/, 'the cross-reference table is where the file says');
  },
  json: bytes => JSON.parse(text(bytes)),
  jsonl: bytes =>
    text(bytes)
      .split('\n')
      .filter(Boolean)
      .forEach(line => JSON.parse(line)),
  yaml: bytes => assert.ok(loadAll(text(bytes)).length),
  toml: bytes => parseToml(text(bytes)),
  xml: async bytes => assert.deepEqual(await brokenXml([['file', text(bytes)]]), []),
  html: bytes => assert.match(text(bytes), /^<!DOCTYPE html>[\s\S]*<\/html>\s*$/i),
  csv: bytes => assert.ok(XLSX.read(text(bytes), { type: 'string' }).SheetNames.length),
  tsv: bytes => assert.ok(text(bytes).length),
  sql: bytes => {
    const db = new SQL.Database();
    db.run(text(bytes));
    assert.ok(db.exec("SELECT count(*) FROM sqlite_master WHERE type = 'table'")[0].values[0][0] > 0);
    db.close();
  },
  sqlite: bytes => {
    const db = new SQL.Database(bytes);
    assert.equal(db.exec('PRAGMA integrity_check')[0].values[0][0], 'ok');
    db.close();
  },
  parquet: async bytes => {
    const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    assert.ok(Array.isArray(await parquetReadObjects({ file, compressors })));
  },
  rtf: bytes => {
    const body = text(bytes).replace(/\\[\\{}]/g, '');
    assert.match(body, /^\{\\rtf1/);
    assert.equal(body.split('{').length, body.split('}').length, 'the braces do not match');
  },
  tex: bytes => assert.match(text(bytes), /\\documentclass[\s\S]*\\begin\{document\}[\s\S]*\\end\{document\}\s*$/),
  md: bytes => assert.ok(text(bytes).trim()),
  txt: bytes => assert.ok(text(bytes).trim()),
  srt: bytes => assert.match(text(bytes), /^1\r?\n\d\d:\d\d:\d\d,\d{3} --> /),
  vtt: bytes => assert.match(text(bytes), /^WEBVTT\r?\n/),
  vcf: bytes => assert.equal(text(bytes).split('BEGIN:VCARD').length, text(bytes).split('END:VCARD').length),
  png: starts('\x89PNG\r\n\x1a\n'),
  jpg: starts('\xff\xd8\xff'),
  webp: starts('RIFF'),
  bmp: starts('BM'),
  tif: starts('II*\0'),
  tiff: starts('II*\0'),
  ico: starts('\0\0\x01\0'),
  svg: async bytes => assert.deepEqual(await brokenXml([['file', text(bytes)]]), []),
};

/** Pictures with no text in them cannot become a text document, and say so. The one word in the logo is too small for some browsers. */
const NO_TEXT = ['circle.png', 'circle.ico', 'logo.svg'];

for (const name of fixtures)
  test(`writes ${name} in every format`, { timeout: 600_000 }, async t => {
    const results = await inPage(session.page, name, everything.toString());
    assert.ok(results.length, 'there is nothing it can become');
    for (const { target, files, error, expected, lost, share, sameCells, difference } of results)
      await t.test(`${name} to ${target}`, async () => {
        if (error) {
          assert.ok(expected && NO_TEXT.includes(name) && /No text was found/.test(error), error);
          return;
        }
        assert.ok(files.length, 'no file was made');
        for (const file of files) {
          if (process.env.KEEP) {
            const place = path.join(process.env.KEEP, name, target, file.name);
            fs.mkdirSync(path.dirname(place), { recursive: true });
            fs.writeFileSync(place, Buffer.from(file.base64, 'base64'));
          }
          const extension = file.name.split('.').pop();
          assert.ok(CHECKS[extension], `there is no check for .${extension}`);
          await CHECKS[extension](new Uint8Array(Buffer.from(file.base64, 'base64')));
        }
        if (sameCells !== undefined) assert.ok(sameCells, `the cells are not the same when the file is opened again: ${difference}`);
        if (share !== undefined) assert.ok(share <= 0.02, `${(share * 100).toFixed(1)}% of the words are lost, such as ${lost.join(', ')}`);
      });
  });
