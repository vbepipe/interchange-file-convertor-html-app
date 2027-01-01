/**
 * @file The shared models
 *
 * The three shapes that carry every conversion, and the functions that clean them up and turn one into another.
 */

/*
 * doc    { kind: 'doc', meta, blocks, notes, page? }
 *          block   { t: 'h', level, c }                       heading
 *                  { t: 'p', c, align? }                      paragraph
 *                  { t: 'list', ordered, start, items: [{ blocks, checked? }] }
 *                  { t: 'table', head, rows: [[cell]], align?, widths?, caption? }
 *                  { t: 'code', lang, text, parts?, drawing? }
 *                  { t: 'quote', blocks, call? }
 *                  { t: 'math', tex }          { t: 'hr' }          { t: 'page' }
 *          cell    { blocks, span?, rspan?, align?, bg? }
 *          c       a list of inline pieces:
 *                  { t: 'text', v, b, i, u, s, code, sub, sup, hl, color, size, link }
 *                  { t: 'br' }                 { t: 'math', tex }   { t: 'note', id }
 *                  { t: 'img', bytes, mime, w, h, alt, url?, link? }
 *
 * book   { kind: 'book', meta, sheets: [{ name, rows, head, fmt?, disp?, fx?, merges?, widths?, textual? }] }
 *          rows hold string | number | boolean | Date | null. Dates are wall-clock times kept in UTC.
 *
 * data   { kind: 'data', value, meta }                        any JSON-like value
 *
 * docs/data-models.md explains every field.
 */

/** The formatting a run of text can carry. Two runs look the same when all of these agree. */
const MARKS = ['b', 'i', 'u', 's', 'code', 'sub', 'sup', 'hl', 'color', 'size', 'link'];
/** A piece of text with its formatting. */
const run = (v, marks) => ({ t: 'text', v, ...marks });
/** Only the formatting of a run, without its text. */
const marksOf = r => {
  const m = {};
  for (const k of MARKS) if (r[k]) m[k] = r[k];
  return m;
};
/** True when two runs look the same. */
const sameMarks = (a, b) => MARKS.every(k => (a[k] || false) === (b[k] || false));
/** A paragraph from a string or from inline content. */
const para = (c, extra) => ({ t: 'p', c: typeof c === 'string' ? [run(c)] : c, ...extra });
/** A heading from a string or from inline content. */
const head = (level, c, extra) => ({ t: 'h', level, c: typeof c === 'string' ? [run(c)] : c, ...extra });
/** A table cell from a string, inline content or blocks. */
const cellOf = (x, extra) => ({
  blocks: Array.isArray(x)
    ? x.length && x[0].t && !['text', 'br', 'img', 'math', 'note'].includes(x[0].t)
      ? x
      : [para(x)]
    : [para(String(x ?? ''))],
  ...extra,
});
/** A new document. */
const mkDoc = (blocks, meta = {}, extra) => ({ kind: 'doc', meta, blocks, notes: Object.create(null), ...extra });
/** A new workbook. */
const mkBook = (sheets, meta = {}) => ({ kind: 'book', meta, sheets });

/** Joins neighbouring runs that look the same, collapses white space and trims the ends. */
function tidyInlines(list, { pre = false } = {}) {
  const out = [];
  for (const n of list) {
    if (n.t === 'text') {
      let v = pre ? n.v : n.v.replace(/[ \t\r\n\f]+/g, ' ');
      if (!v) continue;
      const last = out[out.length - 1];
      if (!pre && v[0] === ' ' && (!last || last.t === 'br' || (last.t === 'text' && last.v.endsWith(' ')))) v = v.slice(1);
      if (!v) continue;
      // a lone space takes no formatting of its own, so it never ends up inside bold or a link by accident
      const bare = !pre && v === ' ' && !n.u && !n.hl && !n.s ? run(' ') : { ...n, v };
      if (last?.t === 'text' && sameMarks(last, bare)) last.v += v;
      else out.push(bare);
    } else {
      const last = out[out.length - 1];
      if (n.t === 'br' && !pre && last?.t === 'text') {
        last.v = last.v.replace(/ +$/, '');
        if (!last.v) out.pop();
      }
      out.push(n);
    }
  }
  // "*nested* *trees*" was one phrase: give the space between back its formatting
  if (!pre)
    for (let i = out.length - 2; i > 0; i--) {
      const [a, s, b] = [out[i - 1], out[i], out[i + 1]];
      if (s.t === 'text' && s.v === ' ' && a.t === 'text' && b?.t === 'text' && sameMarks(a, b)) {
        a.v += ' ' + b.v;
        out.splice(i, 2);
      }
    }
  if (!pre) {
    while (out.length) {
      const l = out[out.length - 1];
      if (l.t === 'br') out.pop();
      else if (l.t === 'text') {
        l.v = l.v.replace(/ +$/, '');
        if (l.v) break;
        out.pop();
      } else break;
    }
    while (out.length && out[0].t === 'br') out.shift();
  }
  return out;
}
/** Inline content as plain text. Pictures appear as their description in brackets. */
const plain = (c, brk = '\n') =>
  (c || [])
    .map(n => (n.t === 'text' ? n.v : n.t === 'br' ? brk : n.t === 'math' ? n.tex : n.t === 'img' ? (n.alt ? `[${n.alt}]` : '') : ''))
    .join('');
/** Chinese, Japanese, Thai, Lao, Khmer and Burmese are written without spaces. */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3001-\u303f\uff01-\uff65]/u;
/** What goes between two lines of one paragraph when they are joined: a space, or nothing in writing that has none. */
const lineGap = (a, b) => (UNSPACED.test(a.trimEnd().slice(-1)) && UNSPACED.test(b.trimStart().slice(0, 1)) ? '' : ' ');
/** True when inline content shows nothing. */
const isBlank = c => !c?.some(n => n.t === 'img' || n.t === 'math' || n.t === 'note' || (n.t === 'text' && n.v.trim()));

/** Visits every block, including those inside lists, quotes and table cells. */
function eachBlock(blocks, fn, depth = 0) {
  for (const b of blocks) {
    fn(b, depth);
    if (b.t === 'list') for (const it of b.items) eachBlock(it.blocks, fn, depth + 1);
    else if (b.t === 'quote') eachBlock(b.blocks, fn, depth + 1);
    else if (b.t === 'table') for (const r of b.rows) for (const c of r) eachBlock(c.blocks, fn, depth + 1);
  }
}
/** Visits every inline piece of a document, footnotes included. fn(node, block). */
const eachInline = (doc, fn) => {
  const visit = b => {
    if (b.c) b.c.forEach(n => fn(n, b));
  };
  eachBlock(doc.blocks, visit);
  for (const k in doc.notes || {}) eachBlock(doc.notes[k], visit);
};
/** Every picture in a document. */
const docImages = doc => {
  const a = [];
  eachInline(doc, n => {
    if (n.t === 'img') a.push(n);
  });
  return a;
};

/** The text of some blocks, with tabs between table cells. */
function blocksText(blocks, sep = '\n') {
  return blocks
    .map(b => {
      if (b.c) return plain(b.c);
      if (b.t === 'list') return b.items.map(it => blocksText(it.blocks, sep)).join(sep);
      if (b.t === 'quote') return blocksText(b.blocks, sep);
      if (b.t === 'table') return b.rows.map(r => r.map(c => blocksText(c.blocks, ' ')).join('\t')).join(sep);
      return b.t === 'code' ? b.text : b.t === 'math' ? b.tex : '';
    })
    .filter(s => s !== '')
    .join(sep);
}

/** Final clean-up every reader's document goes through. */
function tidyDoc(doc) {
  const clean = blocks => {
    const out = [];
    for (const b of blocks) {
      if (b.t === 'p' || b.t === 'h') {
        for (const n of b.c) if (n.link && unsafeLink(n.link)) delete n.link;
        b.c = tidyInlines(b.c);
        if (isBlank(b.c)) continue;
        if (b.t === 'p' && b.c.length === 1 && b.c[0].t === 'text' && /^([-_=*~–—])\1{2,}$/.test(b.c[0].v)) {
          if (out.length && out[out.length - 1].t !== 'hr') out.push({ t: 'hr' });
          continue;
        }
        if (b.t === 'h') b.level = clamp(Math.round(b.level) || 1, 1, 6);
      } else if (b.t === 'list') {
        for (const it of b.items) {
          it.blocks = clean(it.blocks);
          if (!it.blocks.length) it.blocks = [para('')];
          const first = it.blocks[0].c?.[0];
          const box = it.checked === undefined && first?.t === 'text' && /^\s*([☐☑☒□])\s*(?=\S|$)/.exec(first.v);
          if (box) {
            it.checked = '☑☒'.includes(box[1]);
            first.v = first.v.slice(box[0].length);
            it.blocks[0].c = tidyInlines(it.blocks[0].c);
          }
        }
        // an item that only holds a deeper list belongs under the item before it
        const kept = [];
        const prevList = out[out.length - 1];
        for (const it of b.items) {
          const only = it.blocks.length && it.blocks.every(x => x.t === 'list');
          const host = kept[kept.length - 1] || (only && prevList?.t === 'list' && prevList.items[prevList.items.length - 1]);
          if (only && host) {
            append(host.blocks, it.blocks);
            if (!kept.length) b.joined = true;
          } else kept.push(it);
        }
        b.items = kept.filter(
          it => it.checked !== undefined || !(it.blocks.length === 1 && it.blocks[0].t === 'p' && isBlank(it.blocks[0].c)),
        );
        if (!b.items.length) continue;
        const last = out[out.length - 1];
        // the same list, split by the source into pieces
        if (last?.t === 'list' && last.ordered === b.ordered && b.joined) {
          append(last.items, b.items);
          continue;
        }
      } else if (b.t === 'quote') {
        b.blocks = clean(b.blocks);
        if (!b.blocks.length) continue;
      } else if (b.t === 'table') {
        b.rows = b.rows.filter(r => r.length);
        for (const r of b.rows) for (const c of r) c.blocks = clean(c.blocks);
        if (!b.rows.length || !b.rows.some(r => r.some(c => c.blocks.length))) continue;
        b.head = clamp(b.head || 0, 0, b.rows.length);
        if (!b.head && !b.keyed && b.rows.length > 1) b.head = headFromContent(b);
      } else if (b.t === 'code') {
        b.text = b.text.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
        if (!b.text) continue;
      } else if (b.t === 'math') {
        if (!b.tex?.trim()) continue;
      } else if (b.t === 'page' || b.t === 'hr') {
        const last = out[out.length - 1];
        if (!last || last.t === b.t || last.t === 'page') continue;
      }
      out.push(b);
    }
    while (out.length && out[out.length - 1].t === 'page') out.pop();
    return out;
  };
  doc.blocks = clean(doc.blocks);
  doc.notes ||= {};
  doc.meta ||= {};
  if (doc.meta.lang && !/^[a-z]{2,3}([-_][a-z\d]{1,8})*$/i.test(doc.meta.lang)) delete doc.meta.lang;
  for (const k in doc.notes) {
    const f = doc.notes[k][0]?.c?.find(x => x.t === 'text' && x.v.trim());
    if (f) f.v = f.v.replace(/^[\s\u00a0]+/, '');
    doc.notes[k] = clean(doc.notes[k]);
  }
  if (!doc.meta.title) {
    const h = doc.blocks
      .slice(0, 12)
      .filter(b => b.t === 'h')
      .sort((a, b) => a.level - b.level)[0];
    if (h) doc.meta.title = plain(h.c, ' ').trim().slice(0, 200);
  }
  return doc;
}

/* ---------- tables ---------- */

/** Lays a table's cells on a full grid, so merged cells are easy to follow. slot: {cell, r, c, first} */
function tableGrid(t) {
  const grid = t.rows.map(() => []);
  t.rows.forEach((row, r) => {
    let c = 0;
    for (const cell of row) {
      while (grid[r][c]) c++;
      const w = clamp(cell.span || 1, 1, 1000);
      const h = Math.min(Math.max(1, cell.rspan || 1), t.rows.length - r); // 1000 columns is the browsers' own limit for one cell
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grid[r + y][c + x] ||= { cell, r, c, first: !x && !y };
      c += w;
    }
  });
  const cols = most(grid, g => g.length);
  for (const g of grid) for (let c = 0; c < cols; c++) g[c] ||= { cell: { blocks: [] }, r: -1, c, first: true, empty: true };
  return { grid, cols };
}
/** A table as rows of plain text. Cells hidden by a merge are empty. */
const tableRows = t => tableGrid(t).grid.map(g => g.map(s => (s.first && !s.empty ? blocksText(s.cell.blocks).trim() : '')));

/** An unmarked first row is a header when it is all short labels and there are numbers or dates beneath it. */
function headFromContent(t) {
  const rows = tableRows(t);
  const first = rows[0];
  if (first.length < 2 || first.some((v, i) => (!v ? i > 0 || first.length < 3 : v.length > 60 || classify(v).k !== 'text'))) return 0;
  const body = rows.slice(1);
  return first.some((_, c) => {
    const v = body.map(r => r[c]).filter(Boolean);
    return v.length && v.filter(x => ['num', 'date', 'dmy', 'dash', 'bool'].includes(classify(x).k)).length >= v.length * 0.6;
  })
    ? 1
    : 0;
}
/** Every table in a document with the best name for it: its caption, or the heading above it. */
function docTables(doc) {
  const found = [];
  let near = '';
  const visit = blocks => {
    for (const b of blocks) {
      if (b.t === 'h') near = plain(b.c, ' ').trim();
      else if (b.t === 'p') {
        const s = plain(b.c, ' ').trim();
        if (s && s.length <= 70 && /^(table|figure|exhibit|schedule)\b|:$/i.test(s)) near = s.replace(/:$/, '');
      } else if (b.t === 'table') found.push({ name: b.caption || near, table: b });
      else if (b.t === 'quote') visit(b.blocks);
      else if (b.t === 'list') b.items.forEach(i => visit(i.blocks));
    }
  };
  visit(doc.blocks);
  return found;
}

/** The blocks and footnotes of a document as they read without footnotes: each mark is written out as [1], and the notes are plain text. */
function spellNotes(doc) {
  const { order, no } = noteOrder(doc);
  if (!order.length) return { blocks: doc.blocks, notes: [] };
  const each = blocks =>
    blocks.map(b => ({
      ...b,
      ...(b.c && { c: b.c.map(n => (n.t === 'note' && no(n.id) ? run(`[${no(n.id)}]`) : n)) }),
      ...(b.blocks && { blocks: each(b.blocks) }),
      ...(b.items && { items: b.items.map(it => ({ ...it, blocks: each(it.blocks) })) }),
      ...(b.rows && { rows: b.rows.map(row => row.map(cell => ({ ...cell, blocks: each(cell.blocks) }))) }),
    }));
  return { blocks: each(doc.blocks), notes: order.map(id => blocksText(each(doc.notes[id])).trim()) };
}
/** The tables of a document as sheets. A document without tables becomes one sheet with a row for each paragraph. */
function bookFromDoc(doc, { scope = 'auto' } = {}) {
  const tables = docTables(doc);
  const name = sheetNamer();
  if (tables.length && scope !== 'all') {
    return mkBook(
      tables.map((t, i) => ({
        name: name(t.name || (tables.length > 1 ? `Table ${i + 1}` : 'Table')),
        rows: tableRows(t.table),
        head: t.table.head > 0,
        textual: true,
        merges: tableMerges(t.table),
      })),
      doc.meta,
    );
  }
  // No tables (or everything was asked for): one row per block, with its heading, so nothing is lost.
  const { blocks, notes } = spellNotes(doc);
  const rows = [['Section', 'Type', 'Text']];
  let section = '';
  const add = (type, text) => {
    if (text.trim()) rows.push([section, type, text.trim()]);
  };
  for (const b of blocks) {
    if (b.t === 'h') {
      section = plain(b.c, ' ').trim();
      add(`Heading ${b.level}`, section);
    } else if (b.t === 'list') {
      const walk = (l, d) =>
        l.items.forEach(it => {
          add('List item', '  '.repeat(d) + blocksText(it.blocks.filter(x => x.t !== 'list')));
          it.blocks.filter(x => x.t === 'list').forEach(x => walk(x, d + 1));
        });
      walk(b, 0);
    } else if (b.t === 'table') tableRows(b).forEach(r => add('Table row', r.join(' | ')));
    else if (b.t !== 'page' && b.t !== 'hr')
      add({ p: 'Paragraph', code: 'Code', quote: 'Quote', math: 'Formula' }[b.t] || 'Text', blocksText([b]));
  }
  section = '';
  notes.forEach((text, i) => add('Footnote', `[${i + 1}] ${text}`));
  return mkBook([{ name: 'Text', rows, head: true, textual: false }], doc.meta);
}
/** The merged areas of a table as [firstRow, firstColumn, lastRow, lastColumn]. */
function tableMerges(t) {
  const m = [];
  tableGrid(t).grid.forEach((g, r) =>
    g.forEach((s, c) => {
      if (s.first && !s.empty && ((s.cell.span || 1) > 1 || (s.cell.rspan || 1) > 1))
        m.push([r, c, r + (s.cell.rspan || 1) - 1, c + (s.cell.span || 1) - 1]);
    }),
  );
  return m;
}
/** Excel's rules for sheet names: 31 characters, none of []:*?/\ and no repeats. */
const sheetNamer = () => {
  const used = new Set();
  return s => {
    const base =
      String(s || 'Sheet')
        .replace(/[\[\]:*?/\\\x00-\x1f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^'+|'+$/g, '')
        .trim()
        .slice(0, 31)
        .trim() || 'Sheet';
    let n = base;
    let i = 2;
    while (used.has(n.toLowerCase())) {
      const tail = ` ${i++}`;
      n = base.slice(0, 31 - tail.length) + tail;
    }
    used.add(n.toLowerCase());
    return n;
  };
};

/* ---------- dates, numbers and types found in text ---------- */

/** A date from its parts, or null when there is no such day. Dates are wall-clock times kept in UTC. */
const utcDate = (y, m, d, h = 0, mi = 0, s = 0, ms = 0) => {
  const t = new Date(Date.UTC(y, m - 1, d, h, mi, s, ms));
  if (y < 100) t.setUTCFullYear(y);
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t : null;
};
/** True when a date also carries a time of day. */
const hasTime = d => d.getUTCHours() + d.getUTCMinutes() + d.getUTCSeconds() + d.getUTCMilliseconds() > 0;
/** 2026-03-01, or 2026-03-01T09:30:00 when there is a time. */
const isoDate = d => (isNaN(d) ? '' : hasTime(d) ? d.toISOString().replace(/\.000Z$|Z$/, '') : d.toISOString().split('T')[0]);
/** A date as Excel counts it: days since the end of 1899. */
const serialFromDate = d => d.getTime() / 864e5 + 25569;
/** Excel's day count as a date. */
const dateFromSerial = n => new Date(Math.round((n - 25569) * 864e5));
/** English month names, by their first three letters. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** What a piece of text looks like. k: empty dash bool num date dmy text */
function classify(raw) {
  const s = raw.replace(/[\u00a0\u202f\u2009]/g, ' ').trim();
  if (!s) return { k: 'empty', v: null };
  if (/^(-|–|—|n\/?a|nil|null)$/i.test(s)) return { k: 'dash' };
  if (/^(true|false)$/i.test(s)) return { k: 'bool', v: s.toLowerCase() === 'true' };
  if (/^\d{4}-\d\d-\d\d/.test(s)) {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(\.\d+)?)?(Z)?)?$/.exec(s);
    const d = m && utcDate(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), Math.round(+(m[7] || 0) * 1000));
    return d ? { k: 'date', v: d, z: m[4] ? (m[6] ? 'yyyy-mm-dd hh:mm:ss' : 'yyyy-mm-dd hh:mm') : 'yyyy-mm-dd' } : { k: 'text' };
  }
  let m = /^(\d{1,2})([/.])(\d{1,2})\2(\d{4})$/.exec(s);
  if (m) return { k: 'dmy', a: +m[1], b: +m[3], y: +m[4], sep: m[2] };
  m =
    /^(\d{1,2})[ -]([A-Za-z]{3,9})\.?,?[ -](\d{4})$/.exec(s) ||
    (/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(s) || []).map((x, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : x));
  if (m.length && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) {
    const d = utcDate(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
    if (d) return { k: 'date', v: d, z: 'd mmm yyyy' };
  }
  // numbers, with signs, brackets, currency, thousands marks and percent
  let t = s;
  let neg = false;
  let sym = '';
  let after = false;
  let pct = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1).trim();
  }
  if (/^[-−+]/.test(t)) {
    neg = neg !== (t[0] !== '+');
    if (t[0] === '+' && /^\+\d{7,}/.test(t)) return { k: 'text' };
    t = t.slice(1).trim();
  }
  if (/%$/.test(t)) {
    pct = true;
    t = t.slice(0, -1).trim();
  }
  m = /^([$€£¥₹₩₽₺₪฿₫₴₦]|[A-Z]{3}(?= ?\d)|(?:US|CA|AU|NZ|HK|SG|R)\$|Rs\.?)\s?(.+)$/.exec(t);
  if (m) {
    sym = m[1];
    t = m[2];
  } else {
    m = /^(.+?)\s?([$€£¥₹₩₽₺₪฿₫₴₦]|zł|kr|Kč)$/.exec(t);
    if (m) {
      sym = m[2];
      t = m[1];
      after = true;
    }
  }
  if (/^[-−]/.test(t)) {
    neg = !neg;
    t = t.slice(1).trim();
  }
  if (
    sym &&
    /^[A-Z]{3}$/.test(sym) &&
    !/^(USD|EUR|GBP|INR|JPY|CNY|AUD|CAD|CHF|SEK|NOK|DKK|NZD|SGD|HKD|ZAR|AED|SAR|BRL|MXN|PLN|TRY|THB|IDR|MYR|PHP|KRW|TWD|NGN|KES|PKR|BDT|LKR|CZK|HUF|ILS)$/.test(
      sym,
    )
  )
    return { k: 'text' };
  let digits = null;
  let dec = 0;
  let group = false;
  if (/^\d+(\.\d+)?$/.test(t)) digits = t;
  else if (/^\.\d+$/.test(t)) digits = '0' + t;
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) || /^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(t)) {
    digits = t.replace(/,/g, '');
    group = true;
  } else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) {
    digits = t.replace(/\./g, '').replace(',', '.');
    group = true;
  } else if (/^\d{1,3}( \d{3})+(,\d+)?$/.test(t)) {
    digits = t.replace(/ /g, '').replace(',', '.');
    group = true;
  } else if (/^\d{1,3}('\d{3})+(\.\d+)?$/.test(t) || /^\d{1,3}(’\d{3})+(\.\d+)?$/.test(t)) {
    digits = t.replace(/['’]/g, '');
    group = true;
  } else if (sym && /^\d+,\d{2}$/.test(t)) digits = t.replace(',', '.');
  else if (/^\d(\.\d+)?[eE][-+]\d{1,3}$/.test(t)) return { k: 'num', v: (neg ? -1 : 1) * Number(t), z: '0.00E+00' };
  if (digits === null) return { k: 'text' };
  // codes such as 00123, and numbers too long for a spreadsheet to hold exactly, stay as text
  if (/^0\d/.test(digits) || digits.replace('.', '').replace(/^0+/, '').length > 15) return { k: 'text' };
  dec = (digits.split('.')[1] || '').length;
  let z = (group || sym ? '#,##0' : '0') + (dec ? '.' + '0'.repeat(dec) : '');
  if (pct) z += '%';
  if (sym) z = after ? `${z}" ${sym}"` : `"${sym}${sym.length > 1 ? ' ' : ''}"${z}`;
  if (!group && !sym && !pct) z = undefined;
  let v = Number(digits) * (neg ? -1 : 1);
  if (pct) v = Number((v / 100).toPrecision(15));
  return { k: 'num', v, z, plain: !group && !sym && !pct && !/^\(/.test(s) };
}

/** Swaps commas and points, to read 1.234,56 as 1,234.56. */
const swapMarks = s => s.replace(/[.,]/g, m => (m === '.' ? ',' : '.'));
/** True when a sheet writes 1.234,56 rather than 1,234.56. Only numbers that can be read one way count. */
function commaDecimals(sheet) {
  let comma = 0;
  let point = 0;
  let strong = false;
  let cents = true;
  for (const row of sheet.rows.slice(sheet.head ? 1 : 0, 3000))
    for (const v of row) {
      if (typeof v !== 'string' || v.length > 30) continue;
      const m = /^[-−+(]?\s*(?:[$€£¥₽₺]|[A-Z]{3}(?= ))?\s*[-−]?(\d[\d.,]*)\s*(?:[$€£¥₽₺%]|zł|kr|Kč|[A-Z]{3})?\)?$/.exec(
        v.replace(/[\u00a0\u202f\u2009]/g, ' ').trim(),
      );
      if (!m) continue;
      const t = m[1];
      if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) {
        comma++;
        strong = true;
      } else if (/^\d+,(\d{1,2}|\d{4,})$/.test(t)) {
        comma++;
        if (!/,\d\d$/.test(t)) cents = false;
      } else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t) || /^\d+\.(\d{1,2}|\d{4,})$/.test(t)) point++;
    }
  return comma > 0 && !point && (strong || cents || (!!sheet.delim && sheet.delim !== ','));
}

/**
 * Turns a sheet that came from text (CSV, a PDF table...) into typed cells.
 * Works column by column: a column becomes numeric or a date only if its values agree.
 */
function typeSheet(sheet, { dates = true } = {}) {
  if (!sheet.textual) return sheet;
  const from = sheet.head ? 1 : 0;
  const cols = most(sheet.rows, r => r.length);
  const rows = sheet.rows.map(r => r.slice());
  const fmt = [];
  const euro = commaDecimals(sheet);
  const read = v => {
    const k = classify(v);
    return euro && (k.k === 'num' || k.k === 'text') ? classify(swapMarks(v)) : k;
  };
  for (let c = 0; c < cols; c++) {
    const seen = [];
    const n = { num: 0, date: 0, dmy: 0, bool: 0, text: 0, dash: 0 };
    let order = '';
    let bad = false;
    let lead0 = false;
    for (let r = from; r < rows.length; r++) {
      const v = rows[r][c];
      if (typeof v !== 'string') {
        seen[r] = null;
        continue;
      }
      const k = (seen[r] = read(v));
      if (k.k !== 'empty') n[k.k]++;
      if (k.k === 'text' && /^0\d+$/.test(v.trim())) lead0 = true;
      if (k.k === 'dmy') {
        if (k.a > 12 && k.b > 12) bad = true;
        else if (k.a > 12) {
          if (order === 'mdy') bad = true;
          order = 'dmy';
        } else if (k.b > 12) {
          if (order === 'dmy') bad = true;
          order = 'mdy';
        }
        if (k.sep === '.' && !order) order = 'dmy';
      }
    }
    const total = n.num + n.date + n.dmy + n.bool + n.text + n.dash;
    if (!total) continue;
    const agree = k => n[k] > 0 && n[k] + n.dash >= total * 0.999;
    const mostly = n.num > 0 && !lead0 && n.num >= total * 0.8; // totals and notes mixed into a numeric column
    for (let r = from; r < rows.length; r++) {
      const k = seen[r];
      if (!k) continue;
      let v;
      let z;
      if (k.k === 'empty') v = null;
      else if (k.k === 'num' && !lead0 && (agree('num') || mostly || (k.plain && n.text === 0))) {
        v = k.v;
        z = k.z;
      } else if (k.k === 'date' && dates && agree('date')) {
        v = k.v;
        z = k.z;
      } else if (k.k === 'dmy' && dates && agree('dmy') && order && !bad) {
        v = order === 'dmy' ? utcDate(k.y, k.b, k.a) : utcDate(k.y, k.a, k.b);
        z = order === 'dmy' ? `dd${k.sep === '.' ? '.' : '/'}mm${k.sep === '.' ? '.' : '/'}yyyy` : 'mm/dd/yyyy';
      } else if (k.k === 'bool' && agree('bool')) v = k.v;
      if (v === undefined) continue;
      if (v instanceof Date && isNaN(v)) continue;
      rows[r][c] = v;
      if (z) (fmt[r] ||= [])[c] = z;
    }
  }
  return { ...sheet, rows, fmt, euro, textual: false, typed: true };
}
/** Text a person would expect to see in a cell. */
function showCell(sheet, r, c) {
  const d = sheet.disp?.[r]?.[c];
  if (d !== undefined && d !== null) return d;
  const v = sheet.rows[r]?.[c];
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isoDate(v).replace('T', ' ');
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15)));
  return String(v);
}
/** Text for data files: plain numbers and ISO dates. */
function rawCell(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isoDate(v);
  if (typeof v === 'number') return Number.isNaN(v) ? '' : String(Number.isInteger(v) ? v : Number(v.toPrecision(15)));
  return typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
}
/** Trims empty rows and columns from the outside of a sheet. */
function trimSheet(sheet) {
  const full = v => v !== null && v !== undefined && v !== '';
  let rows = sheet.rows;
  let last = rows.length;
  while (last && !rows[last - 1]?.some(full)) last--;
  let width = 0;
  for (let r = 0; r < last; r++) {
    const row = rows[r];
    for (let c = row.length; c > width; c--)
      if (full(row[c - 1])) {
        width = c;
        break;
      }
  }
  rows = rows.slice(0, last).map(r => {
    const x = r.slice(0, width);
    while (x.length < width) x.push(null);
    return x;
  });
  return { ...sheet, rows };
}
/** Is the first row a header? All text, no blanks or repeats, and something below that differs in kind. */
function guessHeader(rows) {
  if (rows.length < 2) return false;
  const h = rows[0];
  const filled = h.filter(v => v !== null && v !== '');
  if (!filled.length || filled.length < h.length * 0.6) return false;
  if (filled.some(v => typeof v !== 'string' || !['text', 'bool'].includes(classify(v).k))) return false;
  if (uniq(filled.map(String)).length < filled.length) return false;
  if (filled.some(v => v.length > 80)) return false;
  return true;
}

/* ---------- bridges between the shapes ---------- */

/** One name for each column, unique and never empty. */
function headerNames(sheet, cols) {
  const used = namer();
  return Array.from({ length: cols }, (_, c) =>
    used(
      String(sheet.head ? showCell(sheet, 0, c) || '' : '')
        .trim()
        .replace(/\s+/g, ' ') || `column ${c + 1}`,
    ),
  );
}
/** A sheet as a list of objects, one per row, for JSON, YAML and the like. */
function sheetRecords(sheet, { nested = false, blank = null } = {}) {
  const s = trimSheet(typeSheet(sheet, { dates: false }));
  const cols = s.rows[0]?.length || 0;
  const names = headerNames(s, cols);
  const out = [];
  for (let r = s.head ? 1 : 0; r < s.rows.length; r++) {
    const o = {};
    let any = false;
    names.forEach((k, c) => {
      let v = s.rows[r][c];
      if (v === undefined || v === null || v === '') v = blank;
      else any = true;
      if (v instanceof Date) v = isoDate(v);
      if (nested && k.includes('.')) setPath(o, k, v);
      else setOwn(o, k, v);
    });
    if (any) out.push(o);
  }
  return out;
}
/** Writes to a nested place given by a dotted name: "address.city" or "lines.0.price". */
function setPath(o, path, v) {
  const p = path.split('.');
  let at = o;
  for (let i = 0; i < p.length - 1; i++) {
    const k = p[i];
    let next = Object.hasOwn(at, k) ? at[k] : null;
    if (!isObj(next) && !Array.isArray(next)) setOwn(at, k, (next = /^\d{1,4}$/.test(p[i + 1]) ? [] : {}));
    at = next;
  }
  setOwn(at, p[p.length - 1], v);
}
/** A workbook as JSON-like data: one list, or one list for each sheet name. */
function dataFromBook(book, opts = {}) {
  const parts = book.sheets.map(s => [s.name, sheetRecords(s, opts)]);
  return { kind: 'data', meta: book.meta, value: parts.length === 1 ? parts[0][1] : Object.fromEntries(parts) };
}

/** JSON-like values to sheets. Nested objects become dotted columns; lists of objects inside rows get a sheet of their own. */
function bookFromData(value, { split = true, name = 'Data' } = {}) {
  const sheets = [];
  const nameFor = sheetNamer();
  const scalar = v => v === null || typeof v !== 'object' || v instanceof Date;
  const put = v =>
    v === undefined
      ? null
      : v === null || typeof v === 'number' || typeof v === 'boolean' || v instanceof Date
        ? v
        : typeof v === 'bigint'
          ? String(v)
          : typeof v === 'string'
            ? v
            : JSON.stringify(v);
  const addTable = (label, list) => {
    const cols = [];
    const at = new Map();
    const rows = [];
    const children = new Map();
    const col = k => {
      if (!at.has(k)) {
        at.set(k, cols.length);
        cols.push(k);
      }
      return at.get(k);
    };
    const idKey = ['id', 'ID', 'Id', '_id', 'key', 'name'].find(k =>
      list.every(o => isObj(o) && scalar(o[k]) && o[k] !== undefined && o[k] !== null),
    );
    list.forEach((item, i) => {
      const row = [];
      const walk = (o, path, depth) => {
        for (const [k, v] of Object.entries(o)) {
          const p = path ? `${path}.${k}` : k;
          if (isObj(v) && depth < 6 && Object.keys(v).length) walk(v, p, depth + 1);
          else if (split && Array.isArray(v) && v.length && v.every(isObj)) {
            if (!children.has(p)) children.set(p, []);
            for (const x of v)
              children
                .get(p)
                .push({ [idKey ? `${label === 'Data' ? 'parent' : label}.${idKey}` : 'parent row']: idKey ? item[idKey] : i + 1, ...x });
          } else if (Array.isArray(v) && v.every(scalar))
            row[col(p)] = v.length ? v.map(x => (x === null ? '' : x instanceof Date ? isoDate(x) : String(x))).join('; ') : null;
          else row[col(p)] = put(v);
        }
      };
      if (isObj(item)) walk(item, '', 0);
      else row[col('value')] = put(item);
      rows.push(row);
    });
    sheets.push({ name: nameFor(label), rows: [cols, ...rows.map(r => cols.map((_, c) => r[c] ?? null))], head: true });
    for (const [p, l] of children) addTable(p, l);
  };
  const addPairs = (label, o) => {
    const rows = [['Key', 'Value']];
    const walk = (x, path) => {
      for (const [k, v] of Object.entries(x)) {
        const p = path ? `${path}.${k}` : k;
        if (isObj(v) && Object.keys(v).length) walk(v, p);
        else rows.push([p, Array.isArray(v) && v.every(scalar) ? v.map(q => (q === null ? '' : String(q))).join('; ') : put(v)]);
      }
    };
    walk(o, '');
    sheets.push({ name: nameFor(label), rows, head: true });
  };

  if (Array.isArray(value)) {
    if (value.length && value.every(Array.isArray)) {
      const rows = value.map(r => r.map(put));
      sheets.push({ name: nameFor(name), rows, head: guessHeader(rows) });
    } else addTable(name, value);
  } else if (isObj(value)) {
    const entries = Object.entries(value);
    const lists = entries.filter(([, v]) => Array.isArray(v) && v.length && v.every(isObj));
    const grids = entries.filter(([, v]) => Array.isArray(v) && v.length && v.every(Array.isArray));
    const rest = Object.fromEntries(entries.filter(e => !lists.includes(e) && !grids.includes(e)));
    const dict = Object.values(rest);
    if (!lists.length && !grids.length && dict.length > 1 && dict.every(v => isObj(v) && Object.keys(v).length))
      addTable(
        name,
        Object.entries(value).map(([k, v]) => ({ key: k, ...v })),
      );
    else {
      if (Object.keys(rest).length) addPairs(lists.length || grids.length ? 'Details' : name, rest);
      for (const [k, v] of lists) addTable(k, v);
      for (const [k, v] of grids) {
        const rows = v.map(r => r.map(put));
        sheets.push({ name: nameFor(k), rows, head: guessHeader(rows) });
      }
      if (sheets.length > 1 && lists.length === 1 && sheets[0].name === 'Details') sheets.push(sheets.shift());
    }
  } else sheets.push({ name: nameFor(name), rows: [['value'], [put(value)]], head: true });
  if (!sheets.length) sheets.push({ name: nameFor(name), rows: [], head: false });
  return mkBook(sheets);
}

/** A sheet as a document table, with merged cells, links and right-aligned numbers. */
function tableFromSheet(sheet) {
  const s = trimSheet(sheet);
  const cols = s.rows[0]?.length || 0;
  const numeric = Array.from({ length: cols }, (_, c) => {
    let n = 0;
    let t = 0;
    for (let r = s.head ? 1 : 0; r < Math.min(s.rows.length, 400); r++) {
      const v = s.rows[r][c];
      if (v === null || v === '' || v === undefined) continue;
      t++;
      if (typeof v === 'number' || (typeof v === 'string' && ['num', 'dash'].includes(classify(v).k))) n++;
    }
    return t > 0 && n >= t * 0.9;
  });
  const covered = new Set();
  const spans = new Map();
  for (const [r1, c1, r2, c2] of s.merges || []) {
    if (r1 >= s.rows.length || c1 >= cols) continue;
    spans.set(`${r1},${c1}`, [Math.min(r2, s.rows.length - 1) - r1 + 1, Math.min(c2, cols - 1) - c1 + 1]);
    for (let r = r1; r <= Math.min(r2, s.rows.length - 1); r++)
      for (let c = c1; c <= Math.min(c2, cols - 1); c++) if (r !== r1 || c !== c1) covered.add(`${r},${c}`);
  }
  const rows = s.rows.map((row, r) => {
    const out = [];
    for (let c = 0; c < cols; c++) {
      const key = `${r},${c}`;
      if (covered.has(key)) continue;
      const text = showCell(s, r, c);
      const link = s.links?.[key];
      const cell = cellOf(
        text.includes('\n')
          ? text.split('\n').flatMap((l, i) => (i ? [{ t: 'br' }, run(l)] : [run(l)]))
          : link
            ? [run(text, { link })]
            : text,
      );
      const sp = spans.get(key);
      if (sp) {
        if (sp[1] > 1) cell.span = sp[1];
        if (sp[0] > 1) cell.rspan = sp[0];
      }
      out.push(cell);
    }
    return out;
  });
  return { t: 'table', head: s.head && s.rows.length > 1 ? 1 : 0, rows, align: numeric.map(n => (n ? 'right' : null)), fromSheet: true };
}
/** A workbook as a document: one table for each sheet, each under its name. */
function docFromBook(book, { title } = {}) {
  const blocks = [];
  const many = book.sheets.length > 1;
  book.sheets.forEach((s, i) => {
    if (many) blocks.push(head(many && title ? 2 : 1, s.name, { sheet: true }));
    const t = tableFromSheet(s);
    if (t.rows.length) blocks.push(t);
    else blocks.push(para('This sheet is empty.'));
    if (many && i < book.sheets.length - 1) blocks.push({ t: 'page', soft: true });
  });
  return mkDoc(blocks, { title, ...book.meta }, { fromBook: true });
}

/** A readable report from nested data: tables where the data is tabular, headings and key/value rows elsewhere. */
function docFromData(value, { title } = {}) {
  const words = k =>
    String(k)
      .replace(/_/g, ' ')
      .replace(/([a-z\d])([A-Z])/g, '$1 $2')
      .replace(/^./, c => c.toUpperCase());
  const scalar = v => v === null || v === undefined || typeof v !== 'object' || v instanceof Date;
  const show = v => (v === null || v === undefined ? '' : v instanceof Date ? isoDate(v) : String(v));
  const flatRows = list =>
    list.every(
      o =>
        isObj(o) &&
        Object.values(o).every(v => scalar(v) || (Array.isArray(v) && v.every(scalar)) || (isObj(v) && Object.values(v).every(scalar))),
    );
  const table = list => {
    const b = bookFromData(list, { split: false });
    return tableFromSheet(b.sheets[0]);
  };
  const out = [];
  const walk = (v, level, into) => {
    if (scalar(v)) {
      into.push(para(show(v)));
      return;
    }
    if (Array.isArray(v)) {
      if (!v.length) {
        into.push(para([run('Empty list', { i: true })]));
        return;
      }
      if (v.every(scalar)) {
        into.push({ t: 'list', ordered: false, items: v.map(x => ({ blocks: [para(show(x))] })) });
        return;
      }
      if (flatRows(v) || v.every(Array.isArray)) {
        into.push(table(v));
        return;
      }
      v.forEach((x, i) => {
        const label = isObj(x) && [x.title, x.name, x.label, x.id].find(q => q !== undefined && scalar(q));
        into.push(head(Math.min(level, 6), label ? show(label) : `Item ${i + 1}`));
        walk(x, level + 1, into);
      });
      return;
    }
    const flat = Object.entries(v).filter(([, x]) => scalar(x) || (Array.isArray(x) && x.length && x.every(scalar) && x.length <= 12));
    if (flat.length)
      into.push({
        t: 'table',
        head: 0,
        keyed: true,
        rows: flat.map(([k, x]) => [cellOf([run(words(k), { b: true })]), cellOf(Array.isArray(x) ? x.map(show).join(', ') : show(x))]),
      });
    for (const [k, x] of Object.entries(v)) {
      if (flat.some(f => f[0] === k)) continue;
      into.push(head(Math.min(level, 6), words(k)));
      walk(x, level + 1, into);
    }
  };
  walk(value, title ? 2 : 1, out);
  if (title) out.unshift(head(1, title));
  return tidyDoc(mkDoc(out, { title }));
}

/** A plain description of a document's content, for JSON, YAML and XML. */
function dataFromDoc(doc) {
  const inline = c => {
    const o = { text: plain(c, '\n').trim() };
    const links = c.filter(n => n.t === 'text' && n.link).map(n => ({ text: n.v.trim(), url: n.link }));
    if (links.length) o.links = links;
    const pics = c.filter(n => n.t === 'img');
    if (pics.length)
      o.images = pics.map(p => ({
        alt: p.alt || '',
        ...(p.url ? { url: p.url } : {}),
        ...(p.w ? { width: Math.round(p.w), height: Math.round(p.h) } : {}),
      }));
    return o;
  };
  const one = b => {
    switch (b.t) {
      case 'h':
        return { type: 'heading', level: b.level, ...inline(b.c) };
      case 'p':
        return { type: 'paragraph', ...inline(b.c) };
      case 'list':
        return {
          type: 'list',
          ordered: !!b.ordered,
          items: b.items.map(it => {
            const own = it.blocks.filter(x => x.t !== 'list');
            const sub = it.blocks.filter(x => x.t === 'list');
            const text = blocksText(own);
            if (!sub.length && it.checked === undefined) return text;
            return {
              text,
              ...(it.checked !== undefined ? { done: it.checked } : {}),
              ...(sub.length ? { items: sub.flatMap(s => one(s).items) } : {}),
            };
          }),
        };
      case 'table': {
        const rows = tableRows(b);
        return {
          type: 'table',
          ...(b.caption ? { caption: b.caption } : {}),
          ...(b.head ? { columns: rows[0] } : {}),
          rows: rows.slice(b.head ? 1 : 0),
        };
      }
      case 'code':
        return { type: 'code', ...(b.lang ? { language: b.lang } : {}), text: b.text };
      case 'quote':
        return { type: 'quote', content: b.blocks.map(one).filter(Boolean) };
      case 'math':
        return { type: 'formula', tex: b.tex };
      default:
        return null;
    }
  };
  const { blocks, notes } = spellNotes(doc);
  const meta = {};
  for (const [k, v] of Object.entries(doc.meta || {})) if (v && k !== 'title') meta[k] = v instanceof Date ? v.toISOString() : v;
  return {
    ...(doc.meta?.title ? { title: doc.meta.title } : {}),
    ...(Object.keys(meta).length ? { metadata: meta } : {}),
    content: blocks.map(one).filter(Boolean),
    ...(notes.length ? { footnotes: notes.map((text, i) => ({ number: i + 1, text })) } : {}),
  };
}
