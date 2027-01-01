/**
 * @file Writers: data and tables
 *
 * Writes CSV, JSON, YAML, XML, TOML, SQL, SQLite, Parquet, contacts and subtitles.
 */

/** Text that Excel takes for a formula when it opens a CSV file. Numbers and phone numbers such as -5 and +49 30 1234 are not meant. */
const FORMULA = /^\s*(?:[=@]|[+-].*[(!|])/;
/** A sheet as CSV or TSV. values: 'clean' gives plain numbers and ISO dates, 'shown' gives what the sheet shows. Returns {text, bom}. */
function writeCsv(sheet, { delim = ',', values = 'clean', bom = 'auto', header = true, harmless = false } = {}) {
  let s = trimSheet(sheet);
  const shown = values === 'shown';
  const comma = delim === ';';
  const bad = new RegExp(`["\\r\\n${delim === '\t' ? '\\t' : delim === '|' ? '\\|' : delim}]|^\\s|\\s$`);
  // numbers written 1.234,56 become 1234.56; with semicolons they get a decimal comma, which is what Excel expects there
  if (!shown && s.textual) {
    const t = typeSheet(s);
    if (t.euro || comma)
      s = {
        ...s,
        rows: s.rows.map((row, r) =>
          row.map((v, c) => {
            if (typeof v !== 'string' || typeof t.rows[r][c] !== 'number' || !/^\s*[-+]?[\d.,'’\s]+$/.test(v)) return v;
            const n = (t.euro ? swapMarks(v) : v).replace(/[^\d.+-]/g, '');
            return comma ? n.replace('.', ',') : n;
          }),
        ),
      };
  }
  const plain = v => (comma && typeof v === 'number' ? rawCell(v).replace('.', ',') : rawCell(v));
  const q = v => (bad.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  let formulas = 0;
  const guard = v => {
    if (!FORMULA.test(v)) return v;
    formulas++;
    return harmless ? `'${v}` : v;
  };
  const lines = [];
  for (let r = !header && s.head ? 1 : 0; r < s.rows.length; r++)
    lines.push(
      s.rows[r].map((v, c) => q(typeof v === 'string' ? guard(showCell(s, r, c)) : shown ? showCell(s, r, c) : plain(v))).join(delim),
    );
  const text = lines.join('\r\n') + (lines.length ? '\r\n' : '');
  const mark = bom === true || (bom === 'auto' && /[^\x00-\x7f]/.test(text));
  return { text: (mark ? '\ufeff' : '') + text, bom: mark, formulas: harmless ? 0 : formulas };
}
/** Any value as JSON, indented as asked. */
const jsonText = (value, { indent = '2' } = {}) =>
  JSON.stringify(
    value,
    (k, v) => (v instanceof Date ? isoDate(v) : typeof v === 'bigint' || v === Infinity || v === -Infinity ? String(v) : v),
    indent === 'none' ? 0 : indent === 'tab' ? '\t' : +indent,
  ) + '\n';
/** One JSON value per line. */
const jsonLines = list => (Array.isArray(list) ? list : [list]).map(v => JSON.stringify(v)).join('\n') + '\n';
/** Any value as YAML. */
async function yamlText(value) {
  await Packs.script('yaml');
  return YAML.dump(JSON.parse(JSON.stringify(value)), { lineWidth: 100, noRefs: true });
}
/** Any value as TOML, which has no empty values. Returns {text, dropped}, where dropped counts the ones left out. */
async function tomlText(value) {
  await Packs.script('toml');
  let dropped = 0;
  const clean = v => {
    if (Array.isArray(v)) {
      const a = v.filter(x => x !== null && x !== undefined);
      dropped += v.length - a.length;
      return a.map(clean);
    }
    if (isObj(v)) {
      const o = {};
      for (const [k, x] of Object.entries(v)) {
        if (x === null || x === undefined) dropped++;
        else setOwn(o, k, clean(x));
      }
      return o;
    }
    return typeof v === 'bigint' ? Number(v) : v;
  };
  let v = clean(JSON.parse(JSON.stringify(value)));
  if (!isObj(v)) v = { items: Array.isArray(v) ? v : [v] };
  return { text: TOML.stringify(v).trim() + '\n', dropped };
}
/** The reverse of xmlToData. "@name" becomes an attribute, "#text" the text, and lists repeat their tag. */
function xmlText(value, { root = 'data', item = 'item' } = {}) {
  const tag = k => {
    const t = String(k)
      .trim()
      .replace(/[^\p{L}\p{N}_.:-]+/gu, '_')
      .replace(/^[^\p{L}_]+/u, m => '_' + m.replace(/[^\p{N}]/gu, ''));
    return /^xml/i.test(t) ? '_' + t : t || '_';
  };
  const str = v => (v === null || v === undefined ? '' : v instanceof Date ? isoDate(v) : String(v));
  const node = (k, v, pad) => {
    if (Array.isArray(v))
      return v.length ? v.map(x => (Array.isArray(x) ? node(k, { [item]: x }, pad) : node(k, x, pad))).join('') : `${pad}<${k}/>\n`;
    if (!isObj(v)) {
      const s = str(v);
      return s === '' ? `${pad}<${k}/>\n` : `${pad}<${k}>${xesc(s)}</${k}>\n`;
    }
    const attrs = Object.entries(v)
      .filter(([a, x]) => a[0] === '@' && !isObj(x) && !Array.isArray(x))
      .map(([a, x]) => ` ${tag(a.slice(1))}="${xesc(str(x)).replace(/\n/g, '&#10;')}"`)
      .join('');
    const kids2 = Object.entries(v).filter(([a, x]) => !(a[0] === '@' && !isObj(x) && !Array.isArray(x)) && a !== '#text');
    const t = v['#text'];
    if (!kids2.length) return t === undefined ? `${pad}<${k}${attrs}/>\n` : `${pad}<${k}${attrs}>${xesc(str(t))}</${k}>\n`;
    return `${pad}<${k}${attrs}>${t !== undefined ? xesc(str(t)) : ''}\n${kids2.map(([a, x]) => node(tag(a), x, pad + '  ')).join('')}${pad}</${k}>\n`;
  };
  let r = tag(root);
  let v = value;
  if (isObj(value) && Object.keys(value).length === 1 && !Array.isArray(Object.values(value)[0]) && isObj(Object.values(value)[0])) {
    r = tag(Object.keys(value)[0]);
    v = Object.values(value)[0];
  } else if (Array.isArray(value)) v = { [item]: value };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${node(r, v, '')}`;
}

/** A column name that every database accepts: "Unit price" becomes unit_price. */
const cleanColumn = s => slug(s).replace(/-/g, '_') || 'column';
/** Column names, one type per column, and values that fit the type. */
function typedColumns(sheet, { tidy = true } = {}) {
  const s = trimSheet(typeSheet(sheet));
  const cols = s.rows[0]?.length || 0;
  const names = headerNames(s, cols);
  const used = namer();
  const body = s.rows.slice(s.head ? 1 : 0);
  return names.map((n, c) => {
    const v = body.map(r => (r[c] === '' || r[c] === undefined ? null : r[c]));
    const k = new Set(
      v
        .filter(x => x !== null)
        .map(x =>
          x instanceof Date
            ? hasTime(x)
              ? 'datetime'
              : 'date'
            : typeof x === 'number'
              ? Number.isInteger(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER
                ? 'int'
                : 'num'
              : typeof x === 'boolean'
                ? 'bool'
                : 'text',
        ),
    );
    const kind =
      k.size === 1
        ? [...k][0]
        : k.size === 0
          ? 'text'
          : [...k].every(x => x === 'int' || x === 'num')
            ? 'num'
            : [...k].every(x => x === 'date' || x === 'datetime')
              ? 'datetime'
              : 'text';
    const name = used(tidy ? (/^\d/.test(cleanColumn(n)) ? 'c_' : '') + cleanColumn(n) : n);
    return { name, kind, values: kind === 'text' ? v.map(x => (x === null ? null : rawCell(x))) : v };
  });
}
/** A workbook as CREATE TABLE and INSERT statements for one of four databases. */
function writeSql(book, { dialect = 'postgres', tidy = true } = {}) {
  const T = {
    postgres: { int: 'BIGINT', num: 'DOUBLE PRECISION', bool: 'BOOLEAN', date: 'DATE', datetime: 'TIMESTAMP', text: 'TEXT' },
    mysql: { int: 'BIGINT', num: 'DOUBLE', bool: 'BOOLEAN', date: 'DATE', datetime: 'DATETIME', text: 'TEXT' },
    sqlite: { int: 'INTEGER', num: 'REAL', bool: 'INTEGER', date: 'TEXT', datetime: 'TEXT', text: 'TEXT' },
    mssql: { int: 'BIGINT', num: 'FLOAT', bool: 'BIT', date: 'DATE', datetime: 'DATETIME2', text: 'NVARCHAR(MAX)' },
  }[dialect];
  const id = n =>
    dialect === 'mysql'
      ? `\`${n.replace(/`/g, '``')}\``
      : dialect === 'mssql'
        ? `[${n.replace(/]/g, ']]')}]`
        : `"${n.replace(/"/g, '""')}"`;
  const lit = (v, k) =>
    v === null
      ? 'NULL'
      : k === 'int' || k === 'num'
        ? String(v)
        : k === 'bool'
          ? dialect === 'postgres' || dialect === 'mysql'
            ? v
              ? 'TRUE'
              : 'FALSE'
            : v
              ? '1'
              : '0'
          : `${dialect === 'mssql' && k === 'text' ? 'N' : ''}'${(v instanceof Date ? isoDate(v).replace('T', ' ') : String(v)).replace(/'/g, "''").replace(/\\/g, dialect === 'mysql' ? '\\\\' : '\\')}'`;
  const used = namer();
  const out = [];
  for (const s of book.sheets) {
    const cols = typedColumns(s, { tidy });
    if (!cols.length) continue;
    const t = id(used(tidy ? cleanColumn(s.name) : s.name));
    const n = cols[0].values.length;
    out.push(`CREATE TABLE ${t} (\n${cols.map(c => `  ${id(c.name)} ${T[c.kind]}`).join(',\n')}\n);`);
    for (let i = 0; i < n; i += 500) {
      const rows = [];
      for (let r = i; r < Math.min(n, i + 500); r++) rows.push(`  (${cols.map(c => lit(c.values[r], c.kind)).join(', ')})`);
      out.push(`INSERT INTO ${t} (${cols.map(c => id(c.name)).join(', ')}) VALUES\n${rows.join(',\n')};`);
    }
  }
  return out.join('\n\n') + '\n';
}
/** A workbook as an SQLite database, with one table for each sheet. */
async function writeSqlite(book, { tidy = true } = {}) {
  const used = namer();
  const sheets = book.sheets
    .map(s => {
      const cols = typedColumns(s, { tidy });
      const T = { int: 'INTEGER', num: 'REAL', bool: 'INTEGER', date: 'TEXT', datetime: 'TEXT', text: 'TEXT' };
      const n = cols[0]?.values.length || 0;
      return {
        name: used(tidy ? cleanColumn(s.name) : s.name),
        cols: cols.map(c => ({ name: c.name, type: T[c.kind] })),
        rows: Array.from({ length: n }, (_, r) =>
          cols.map(c => {
            const v = c.values[r];
            return v instanceof Date ? isoDate(v).replace('T', ' ') : typeof v === 'boolean' ? +v : v;
          }),
        ),
      };
    })
    .filter(s => s.cols.length);
  if (!sheets.length) throw new UserError('There is no table here to put in a database.');
  const broad = sheets.find(s => s.cols.length > 2000);
  if (broad)
    throw new UserError(
      `“${broad.name}” has ${plural(broad.cols.length, 'column')}, and a table in SQLite can have 2,000. Choose CSV, Parquet or Excel instead.`,
    );
  return sqlWorker.call('write', [sheets]);
}
/** A sheet as Parquet. */
async function writeParquet(sheet, { tidy = false } = {}) {
  const cols = typedColumns(sheet, { tidy });
  if (!cols.length) throw new UserError('This sheet is empty, so there is nothing to save as Parquet.');
  return parquetWorker.call('write', [
    cols.map(c => ({
      name: c.name,
      type: { int: 'INT64', num: 'DOUBLE', bool: 'BOOLEAN', date: 'TIMESTAMP', datetime: 'TIMESTAMP', text: 'STRING' }[c.kind],
      data: c.values,
    })),
  ]);
}

/* ---------- subtitles, contacts ---------- */

/** A cell as a subtitle time in milliseconds, or NaN. It can hold a time stamp, a number of seconds, or a time the way spreadsheets keep it. */
const cellTime = (sheet, r, c) => {
  const day = sheet.raw?.[r]?.[c];
  if (day !== undefined && day !== null) return day * 864e5; // Excel counts times as parts of a day
  const v = sheet.rows[r]?.[c];
  if (typeof v === 'number') return v * 1000;
  if (typeof v !== 'string') return NaN;
  return /^\s*\d+([.,]\d+)?\s*$/.test(v) ? parseFloat(v.replace(',', '.')) * 1000 : cueTime(v);
};
/** Which columns of a sheet hold subtitles: {from, to, text}, or null. Names such as From and To can mean anything, so most of the first cells must hold times too. */
const cueColumns = sheet => {
  const names = sheet.head ? headerNames(sheet, sheet.rows[0]?.length || 0) : [];
  const at = re => names.findIndex(x => re.test(x));
  const m = {
    from: at(/^(start|begin|from|in)\b/i),
    to: at(/^(end|stop|to|out)\b/i),
    text: at(/\b(text|captions?|subtitles?|translation)\b/i),
  };
  if (m.from < 0 || m.to < 0 || m.text < 0) return null;
  const first = sheet.rows
    .slice(0, 20)
    .flatMap((row, r) => (r && row[m.text] ? [cellTime(sheet, r, m.from), cellTime(sheet, r, m.to)] : []));
  return first.length && first.filter(ms => ms >= 0).length > first.length / 2 ? m : null;
};
/** Subtitles as SRT or WebVTT, from the original ones or from a table with the columns Start, End and Text. */
function writeSubtitles(book, kind) {
  let cues = book.cues;
  if (!cues) {
    const s = book.sheets.find(cueColumns);
    if (!s) throw new UserError('Subtitles need columns named Start, End and Text, with times such as 00:01:02.500.');
    const m = cueColumns(s);
    cues = [];
    for (let r = 1; r < s.rows.length; r++) {
      const text = showCell(s, r, m.text).trim();
      if (!text) continue;
      const [from, to] = [m.from, m.to].map(c => {
        const ms = cellTime(s, r, c);
        if (ms >= 0) return ms;
        throw new UserError(`Row ${r + 1} has “${showCell(s, r, c)}” where a time should be. Write it like 00:01:02.500.`);
      });
      cues.push({ from, to, text });
    }
  }
  return (
    (kind === 'vtt' ? 'WEBVTT\n\n' : '') +
    cues
      .map(
        (c, i) =>
          `${kind === 'srt' ? `${i + 1}\n` : ''}${cueStamp(c.from, kind === 'srt' ? ',' : '.')} --> ${cueStamp(c.to, kind === 'srt' ? ',' : '.')}\n${kind === 'srt' ? c.text.replace(/<\/?(c|v|lang)[^>]*>/g, '') : c.text.replace(/\{\\[^}]*\}/g, '')}\n`,
      )
      .join('\n')
  );
}
/** What is said in subtitles, as paragraphs. A pause of 2.5 seconds starts a new one. */
const transcript = book => {
  const out = [];
  let last = null;
  for (const c of book.cues) {
    const t = c.text
      .replace(/<[^>]+>|\{\\[^}]*\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t) continue;
    if (last !== null && c.from - last > 2500) out.push('\n\n');
    else if (out.length) out.push(' ');
    out.push(t);
    last = c.to;
  }
  return out.join('').replace(/ \n/g, '\n') + '\n';
};
/** Column names that are recognised as parts of a contact. */
const CONTACT = {
  name: /^(full |display )?name$/i,
  first: /^(first|given)[ _-]?name$|^first$/i,
  last: /^(last|family|sur)[ _-]?name$|^last$/i,
  org: /^(company|organi[sz]ation|org|employer)$/i,
  title: /^(job )?(title|role|position)$/i,
  cell: /^(mobile|cell|phone|telephone|tel)( ?(phone|number|no\.?))?$/i,
  work: /^(work|office|business)[ _-]?(phone|tel|number)/i,
  home: /^home[ _-]?(phone|tel|number)/i,
  email: /^e-?mail( ?1| address)?$/i,
  email2: /^e-?mail ?2$/i,
  street: /^(street|address)( ?(1|line 1))?$/i,
  city: /^(city|town)$/i,
  state: /^(state|province|region|county)$/i,
  zip: /^(zip|post(al)?)[ _-]?(code)?$/i,
  country: /^country$/i,
  bday: /^(birthday|birth ?date|date of birth|dob)$/i,
  url: /^(website|web|url)$/i,
  note: /^(notes?|comments?)$/i,
};
/** Which columns of a sheet hold contact details, or null when it does not look like an address book. */
const contactColumns = sheet => {
  const h = sheet.head ? headerNames(sheet, sheet.rows[0]?.length || 0) : [];
  const m = {};
  for (const [k, re] of Object.entries(CONTACT)) {
    const i = h.findIndex(x => re.test(x.trim()));
    if (i >= 0) m[k] = i;
  }
  return (m.name !== undefined || m.first !== undefined || m.last !== undefined) &&
    (m.cell !== undefined || m.email !== undefined || m.work !== undefined || m.home !== undefined)
    ? m
    : null;
};
/** A sheet of people as contacts (vCard 3.0). */
function writeVcf(book) {
  const out = [];
  const e = s =>
    String(s)
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/([,;])/g, '\\$1');
  const fold = l => {
    const o = [];
    let s = l;
    while (utf8(s).length > 74) {
      let k = Math.min(s.length, 73);
      while (utf8(s.slice(0, k)).length > 73) k--;
      if (/[\ud800-\udbff]/.test(s[k - 1])) k--;
      o.push(s.slice(0, k));
      s = ' ' + s.slice(k);
    }
    o.push(s);
    return o.join('\r\n');
  };
  for (const s of book.sheets) {
    const m = contactColumns(s);
    if (!m) continue;
    for (let r = 1; r < s.rows.length; r++) {
      const g = k => (m[k] === undefined ? '' : showCell(s, r, m[k]).trim());
      let name = g('name');
      let f = g('first');
      let l = g('last');
      if (!name) name = [f, l].filter(Boolean).join(' ');
      const swap = !f && !l && /^([^,]+),\s*([^,]+)$/.exec(name);
      if (swap) {
        [, l, f] = swap;
        name = `${f} ${l}`;
      }
      if (!f && !l && name) {
        const p = name.split(/\s+/);
        l = p.length > 1 ? p.pop() : '';
        f = p.join(' ');
      }
      if (!name && !g('org') && !g('email')) continue;
      const x = ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(l)};${e(f)};;;`, `FN:${e(name || g('org') || g('email'))}`];
      const put = (k, v) => {
        if (v) x.push(`${k}:${e(v)}`);
      };
      put('ORG', g('org'));
      put('TITLE', g('title'));
      put('TEL;TYPE=CELL', g('cell'));
      put('TEL;TYPE=WORK', g('work'));
      put('TEL;TYPE=HOME', g('home'));
      put('EMAIL;TYPE=INTERNET', g('email'));
      put('EMAIL;TYPE=INTERNET', g('email2'));
      if (g('street') || g('city') || g('zip') || g('country'))
        x.push(`ADR;TYPE=HOME:;;${e(g('street'))};${e(g('city'))};${e(g('state'))};${e(g('zip'))};${e(g('country'))}`);
      put('BDAY', g('bday'));
      put('URL', g('url'));
      put('NOTE', g('note'));
      x.push('END:VCARD');
      out.push(x.map(fold).join('\r\n'));
    }
  }
  if (!out.length) throw new UserError('Contacts need a column for names, and one for phone numbers or email addresses.');
  return out.join('\r\n') + '\r\n';
}
