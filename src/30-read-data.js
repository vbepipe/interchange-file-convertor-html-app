/**
 * @file Readers: spreadsheets, data and special pictures
 *
 * Reads workbooks, CSV, JSON, YAML, TOML, XML, contacts, calendars, subtitles, SQLite, Parquet, HEIC and TIFF.
 */

/** Runs SheetJS off the page, so that a large workbook does not freeze it. */
const sheetWorker = makeWorker(['xlsx'], () => {
  const iso = ms => new Date(ms);
  return {
    /** Any workbook SheetJS knows, as plain rows plus sparse maps for number formats, shown text and formulas. */
    read(bytes, opts = {}) {
      let wb;
      try {
        wb = XLSX.read(bytes, {
          type: 'array',
          cellNF: true,
          cellText: true,
          dense: true,
          sheetStubs: true,
          xlfn: true,
          ...(opts.password ? { password: opts.password } : {}),
        });
      } catch (e) {
        const m = String(e.message || e);
        throw new Error(/password|encrypt/i.test(m) ? 'PASSWORD' : m);
      }
      const d1904 = !!wb.Workbook?.WBProps?.date1904;
      const apple = wb.bookType === 'numbers';
      const sheets = [];
      const hidden = [];
      let unsaved = 0;
      wb.SheetNames.forEach((name, si) => {
        const ws = wb.Sheets[name];
        if (!ws || ws['!type'] === 'chart') return;
        const state = wb.Workbook?.Sheets?.[si]?.Hidden || 0;
        // a damaged file can name a row or column far beyond what any spreadsheet has
        const data = (ws['!data'] || []).slice(0, 1048576);
        for (const r in data) if (data[r]?.length > 16384) data[r].length = 16384;
        const rows = [];
        const fmt = [];
        const disp = [];
        const fx = [];
        const raw = [];
        const links = {};
        const used = x => x && (x.f || (x.t !== 'z' && x.v !== undefined));
        let any = false;
        let top = 0;
        while (top < data.length && !data[top]?.some(used)) top++;
        let left = Infinity;
        for (let r = top; r < data.length; r++) {
          const row = data[r];
          if (row)
            for (let c = 0; c < Math.min(row.length, left); c++)
              if (used(row[c])) {
                left = c;
                break;
              }
        }
        if (left === Infinity) left = 0;
        for (let r = top; r < data.length; r++) {
          const src = data[r] || [];
          const out = new Array(Math.max(0, src.length - left)).fill(null);
          const R = r - top;
          for (let c = left; c < src.length; c++) {
            const x = src[c];
            if (!used(x)) continue;
            const C = c - left;
            // SheetJS reads the decimal numbers of Apple's files as 13.999999999999998 where the file says 14
            if (apple && x.t === 'n') x.v = +x.v.toPrecision(15);
            let v = x.v;
            any = true;
            if (x.t === 'z' || v === undefined) {
              v = null;
              unsaved++;
              if (x.z && x.z !== 'General') (fmt[R] ||= [])[C] = x.z;
            } else if (x.t === 'n') {
              let z = x.z && x.z !== 'General' ? x.z : null;
              if (z && /[dhms]"[dhms]"|"ms"/.test(z)) {
                // a length of time, such as "4d 2h 3m", is not a date. Numbers counts weeks and days in ways Excel's formats cannot.
                (raw[R] ||= [])[C] = x.v;
                v = x.w ?? String(x.v);
                if (apple) z = '[h]:mm:ss';
              } else if (z && XLSX.SSF.is_date(z)) {
                if (v >= 1 && !/\[h+\]|\[m+\]|\[s+\]/i.test(z)) {
                  const lag = d1904 ? 1462 : v < 60 ? 1 : 0; // the other calendar, and the 29 February 1900 that never was
                  v = iso(Math.round((v + lag - 25569) * 86400) * 1000);
                  if (isNaN(v)) v = x.w ?? null;
                } else {
                  (raw[R] ||= [])[C] = x.v;
                  v = x.w ?? String(x.v);
                }
              }
              if (z) (fmt[R] ||= [])[C] = z;
              if (x.w !== undefined && x.w !== String(x.v) && x.w !== v && !/^m\/d\/yy( h:mm)?$/.test(z || '')) (disp[R] ||= [])[C] = x.w;
            } else if (x.t === 'e') v = x.w || '#ERROR';
            else if (x.t === 's' && typeof v !== 'string') v = String(v);
            if (x.f && !/^_xlfn\.SINGLE|^(TRUE|FALSE)(\(\))?$/i.test(x.f)) (fx[R] ||= [])[C] = x.f;
            if (x.l?.Target && /^(https?|mailto):/i.test(x.l.Target)) links[`${R},${C}`] = x.l.Target;
            out[C] = v;
          }
          rows.push(out);
        }
        const sheet = {
          name,
          rows: any ? rows : [],
          fmt,
          disp,
          fx,
          raw,
          links,
          no: si,
          merges: (ws['!merges'] || [])
            .map(m => [m.s.r - top, m.s.c - left, m.e.r - top, m.e.c - left])
            .filter(m => m[0] >= 0 && m[1] >= 0),
          widths: (ws['!cols'] || []).slice(left).map(c => c?.wch || c?.width || null),
          offset: [top, left],
          auto: !!ws['!autofilter'],
        };
        if (state) hidden.push(sheet);
        else sheets.push(sheet);
      });
      const names = (wb.Workbook?.Names || [])
        .filter(n => n.Ref && !/^_xlnm\.|^_xlfn|#REF/.test(n.Name + n.Ref))
        .map(n => ({ name: n.Name, ref: n.Ref }));
      const p = wb.Props || {};
      return {
        sheets,
        hidden,
        names,
        unsaved,
        meta: {
          title: p.Title || '',
          author: p.Author || p.Creator || '',
          created: +p.CreatedDate ? new Date(p.CreatedDate).toISOString() : '',
        },
      };
    },
    /** For .xls, the one workbook format that this page does not write itself. */
    write(book, type) {
      const wb = XLSX.utils.book_new();
      for (const s of book.sheets) {
        const ws = { '!data': [] };
        let cols = 1;
        s.rows.forEach((row, r) => {
          const out = [];
          row.forEach((v, c) => {
            const f = s.fx?.[r]?.[c];
            const z = s.fmt?.[r]?.[c];
            let x = null;
            if (typeof v === 'string' && s.raw?.[r]?.[c] !== undefined) v = s.raw[r][c];
            if (v instanceof Date) {
              const day = v.getTime() / 864e5 + 25569;
              // Excel's calendar has a 29 February 1900 that never was, so days before March 1900 count one less
              x = { t: 'n', v: day < 61 ? day - 1 : day, z: z || (v.getTime() % 864e5 ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd') };
            } else if (Number.isFinite(v)) x = { t: 'n', v };
            else if (typeof v === 'boolean') x = { t: 'b', v };
            else if (v !== null && v !== undefined && v !== '' && !Number.isNaN(v)) x = { t: 's', v: String(v) };
            if (x) {
              if (z && x.t === 'n') x.z = z;
              if (f) x.f = f;
              out[c] = x;
              cols = Math.max(cols, c + 1);
            }
          });
          ws['!data'].push(out);
        });
        ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, s.rows.length - 1), c: cols - 1 } });
        if (s.merges?.length) ws['!merges'] = s.merges.map(m => ({ s: { r: m[0], c: m[1] }, e: { r: m[2], c: m[3] } }));
        if (s.colw) ws['!cols'] = s.colw.map(wch => ({ wch }));
        XLSX.utils.book_append_sheet(wb, ws, s.name);
      }
      wb.Workbook = {
        Sheets: book.sheets.map(s => ({ name: s.name, Hidden: s.hide ? 1 : 0 })),
        Names: (book.names || []).map(n => ({ Name: n.name, Ref: n.ref })),
      };
      if (book.meta?.title) wb.Props = { Title: book.meta.title, Author: book.meta.author || undefined };
      // without a table of shared texts (bookSST), SheetJS cuts every text after 255 characters
      const out = new Uint8Array(XLSX.write(wb, { bookType: type, type: 'array', bookSST: true }));
      return { __transfer: [out.buffer], value: out };
    },
  };
});

/** Reads .xlsx, .xls, .xlsb, .numbers, .dbf and .ods. Hidden sheets are left out unless asked for. */
async function bookFromSpreadsheet(bytes, { hidden = false, password, signal, fmt } = {}) {
  const apple = fmt === 'numbers';
  if (fmt === 'dbf' && bytes.length > 32) {
    // the header says how many records follow; a damaged one can claim billions
    const v = new DataView(bytes.buffer, bytes.byteOffset);
    const room = Math.floor((bytes.length - v.getUint16(8, true)) / (v.getUint16(10, true) || 1));
    if (v.getUint32(4, true) > Math.max(0, room)) {
      bytes = bytes.slice();
      new DataView(bytes.buffer).setUint32(4, Math.max(0, room), true);
    }
  }
  let r;
  if (
    fmt === 'ods' ||
    latin1(bytes, 0, 120).includes('opendocument.spreadsheet') ||
    (/^\s*<\?xml/.test(latin1(bytes, 0, 60)) && latin1(bytes, 0, 9000).includes('opendocument.spreadsheet'))
  )
    r = await readOds(bytes);
  else
    try {
      checkArchive(bytes);
      r = await sheetWorker.call('read', [bytes, { password }], { signal, patience: patienceFor(bytes) });
    } catch (e) {
      if (e.message === 'PASSWORD')
        throw new UserError(
          apple
            ? 'This spreadsheet is locked with a password. Open it in Numbers, remove the password, and try again.'
            : 'This workbook is locked with a password. Open it in Excel, remove the password (File, Info, Protect Workbook), save it, and try again.',
          'password',
        );
      if (e.name === 'AbortError' || e instanceof UserError) throw e;
      throw new UserError(
        /memory|allocation|Invalid (array|string) length/i.test(e.message)
          ? 'This spreadsheet is too large for the memory this browser has.'
          : apple
            ? 'This Numbers file is of a kind this page cannot read. In Numbers choose File, Export To, Excel, then convert that.'
            : 'This spreadsheet could not be read. It may be damaged. Opening it in Excel or LibreOffice and saving it again often helps.',
      );
    }
  const list = hidden ? [...r.sheets, ...r.hidden].sort((a, b) => a.no - b.no) : r.sheets.length ? r.sheets : r.hidden;
  const book = mkBook(
    list.map(s => ({ ...s, head: guessHeader(s.rows) })),
    r.meta,
  );
  book.names = r.names;
  book.native = true;
  book.unsaved = r.unsaved || 0;
  book.hiddenList = hidden || !r.sheets.length ? [] : r.hidden;
  return book;
}

/* ---------- OpenDocument spreadsheets, read directly so dates, formats, links and hidden sheets survive ---------- */

/** Functions that came after Excel 2007. Excel files store them with a prefix, _xlfn. */
const NEWER_FN =
  /\b(?:COM\.MICROSOFT\.)?(IFS|SWITCH|MAXIFS|MINIFS|CONCAT|TEXTJOIN|XLOOKUP|XMATCH|FILTER|SORT|SORTBY|UNIQUE|SEQUENCE|RANDARRAY|LET|STDEV\.[SP]|VAR\.[SP]|COVARIANCE\.[SP]|PERCENTILE\.(?:INC|EXC)|QUARTILE\.(?:INC|EXC)|PERCENTRANK\.(?:INC|EXC)|RANK\.(?:EQ|AVG)|MODE\.(?:SNGL|MULT)|NORM\.(?:S\.)?(?:DIST|INV)|T\.(?:DIST|INV|TEST)(?:\.(?:RT|2T))?|F\.(?:DIST|INV|TEST)(?:\.RT)?|CHISQ\.(?:DIST|INV|TEST)(?:\.RT)?|CONFIDENCE\.(?:NORM|T)|BINOM\.(?:DIST|INV)|POISSON\.DIST|EXPON\.DIST|GAMMA\.(?:DIST|INV)|BETA\.(?:DIST|INV)|LOGNORM\.(?:DIST|INV)|WEIBULL\.DIST|Z\.TEST|DAYS|ISOWEEKNUM|NUMBERVALUE|IFNA|XOR|FORMULATEXT|UNICHAR|UNICODE|BASE|DECIMAL|CEILING\.MATH|FLOOR\.MATH|ARABIC|RRI|PDURATION|FORECAST\.LINEAR|SHEETS?)\(/g;
/** OpenFormula to Excel: of:=SUM([.A1:.B2];1) becomes SUM(A1:B2,1). */
function excelFormula(f) {
  if (/^msoxl:/.test(f)) return f.replace(/^msoxl:=?/, '');
  let deep = 0;
  return f
    .replace(/^[a-z]+:=|^=/i, '')
    .replace(/"(?:[^"]|"")*"|\[([^\]]*)\]|[;|{}]/g, (m, ref) => {
      if (m === '{') {
        deep++;
        return m;
      }
      if (m === '}') {
        deep--;
        return m;
      }
      if (m === ';') return ',';
      if (m === '|') return deep ? ';' : m;
      if (m[0] === '"') return m;
      const side = [...ref.matchAll(/(\$?(?:'(?:[^']|'')+'|[^.':]*))\.([^:]+)/g)];
      if (!side.length) return ref;
      const [, sh, a] = side[0];
      const n = sh.replace(/^\$/, '');
      return `${n ? `${/^'|^\w+$/.test(n) ? n : `'${n}'`}!` : ''}${a}${side[1] ? `:${side[1][2]}` : ''}`;
    })
    .replace(NEWER_FN, (m, n) => `_xlfn.${/^(FILTER|SORT)$/.test(n) ? '_xlws.' : ''}${n}(`);
}
/** An OpenDocument number, date or currency style as an Excel format code. */
function excelFormat(style, all, depth = 0) {
  const date = /^(date|time)-style$/.test(style.localName);
  const lit = t => (!t || (date ? /^[-/.:, ]+$/ : /^[-()% ]+$/).test(t) ? t : `"${t.replace(/"/g, '')}"`);
  const maps = [];
  let s = '';
  for (const n of style.children) {
    const a = k => attr(n, k);
    const long = a('style') === 'long';
    // no number has more digits than that, whatever a damaged file says
    const digits = (k, or = 0) => clamp(Math.trunc(+(a(k) ?? or)) || 0, 0, 30);
    const dec = digits('decimal-places');
    switch (n.localName) {
      case 'number': {
        const min = digits('min-integer-digits', 1);
        const md = Math.min(dec, digits('min-decimal-places', dec));
        const g = a('grouping') === 'true';
        s +=
          a('decimal-places') === null && !g && min <= 1
            ? 'General'
            : (g ? (min > 1 ? '0'.repeat(min).replace(/\B(?=(\d{3})+$)/g, ',') : min ? '#,##0' : '#,###') : min ? '0'.repeat(min) : '#') +
              (dec ? '.' + '0'.repeat(md) + '#'.repeat(dec - md) : '');
        break;
      }
      case 'scientific-number':
        s += `0${dec ? '.' + '0'.repeat(dec) : ''}E+${'0'.repeat(digits('min-exponent-digits', 2) || 2)}`;
        break;
      case 'fraction':
        s += '# ?/?';
        break;
      case 'currency-symbol':
      case 'text':
        s += lit(n.textContent);
        break;
      case 'text-content':
        s += '@';
        break;
      case 'boolean':
        return null;
      case 'year':
        s += long ? 'yyyy' : 'yy';
        break;
      case 'month':
        s += a('textual') === 'true' ? (long ? 'mmmm' : 'mmm') : long ? 'mm' : 'm';
        break;
      case 'day':
        s += long ? 'dd' : 'd';
        break;
      case 'day-of-week':
        s += long ? 'dddd' : 'ddd';
        break;
      case 'hours': {
        const h = long ? 'hh' : 'h';
        s += attr(style, 'truncate-on-overflow') === 'false' ? `[${h}]` : h;
        break;
      }
      case 'minutes':
        s += long ? 'mm' : 'm';
        break;
      case 'seconds':
        s += (long ? 'ss' : 's') + (dec ? '.' + '0'.repeat(dec) : '');
        break;
      case 'am-pm':
        s += 'AM/PM';
        break;
      case 'map':
        maps.push([(a('condition') || '').replace(/\s/g, ''), a('apply-style-name')]);
        break;
    }
  }
  const part = re => {
    const m = maps.find(x => re.test(x[0]));
    const t = m && all.get(m[1]);
    return t && depth < 2 ? excelFormat(t, all, depth + 1) : null;
  };
  const pos = part(/>=?0$/);
  const neg = part(/<0$/);
  return pos && neg ? `${pos};${neg};${s}` : pos ? `${pos};${s}` : s || null;
}
/** Reads .ods and .fods directly from their XML. */
async function readOds(bytes) {
  let root;
  let sheetStyles = null;
  let metaXml = null;
  if (bytes[0] === 0x50) {
    const f = unzip(bytes);
    if (f['META-INF/manifest.xml'] && latin1(f['META-INF/manifest.xml']).includes('encryption-data'))
      throw new UserError(
        'This spreadsheet is locked with a password. Open it in LibreOffice, save it without the password, and try again.',
        'password',
      );
    if (!f['content.xml']) throw new UserError('This spreadsheet is damaged: its contents are missing.');
    root = parseXml(f['content.xml']).documentElement;
    try {
      sheetStyles = f['styles.xml'] && parseXml(f['styles.xml']).documentElement;
      metaXml = f['meta.xml'] && parseXml(f['meta.xml']).documentElement;
    } catch {
      /* styles only refine the look */
    }
  } else root = parseXml(bytes).documentElement;
  const numbers = new Map();
  const styles = new Map();
  const codes = new Map();
  for (const doc of [sheetStyles, root])
    for (const sec of [kid(doc, 'styles'), kid(doc, 'automatic-styles')])
      for (const st of sec?.children || []) {
        const n = attr(st, 'name');
        if (st.localName === 'style') styles.set(n, st);
        else if (/-style$/.test(st.localName)) numbers.set(n, st);
      }
  const codeOf = name => {
    if (!name) return null;
    if (codes.has(name)) return codes.get(name);
    let st = styles.get(name);
    let ds = null;
    for (let i = 0; st && !ds && i < 6; i++) {
      ds = attr(st, 'data-style-name');
      if (!ds) st = styles.get(attr(st, 'parent-style-name'));
    }
    const n = ds && numbers.get(ds);
    let z = n ? excelFormat(n, numbers) : null;
    if (z === 'General' || z === '@') z = null;
    codes.set(name, z);
    return z;
  };
  const prop = (name, el, key) => attr(kid(styles.get(name), el), key);
  const lines = c =>
    kids(c, 'p')
      .map(p => {
        let t = '';
        const w = n => {
          for (const x of n.childNodes) {
            if (x.nodeType === 3) t += x.data;
            else if (x.localName === 's') t += ' '.repeat(clamp(+attr(x, 'c') || 1, 1, 1000));
            else if (x.localName === 'tab') t += '\t';
            else if (x.localName === 'line-break') t += '\n';
            else if (x.localName !== 'annotation') w(x);
          }
        };
        w(p);
        return t;
      })
      .join('\n');
  const body = kid(kid(root, 'body'), 'spreadsheet');
  const sheets = [];
  const hidden = [];
  let unsaved = 0;
  let no = 0;
  if (!body) throw new UserError('This file has no spreadsheet inside.');
  for (const t of kids(body, 'table')) {
    const rows = [];
    const fmt = [];
    const disp = [];
    const fx = [];
    const raw = [];
    const links = {};
    const merges = [];
    const widths = [];
    const colStyle = [];
    let R = 0;
    let pending = 0;
    let any = false;
    const columns = n => {
      for (const x of n.children) {
        if (x.localName === 'table-column') {
          const k = Math.min(+(attr(x, 'number-columns-repeated') || 1), 1024 - widths.length);
          const w = /^([\d.]+)(cm|mm|in|pt)$/.exec(prop(attr(x, 'style-name'), 'table-column-properties', 'column-width') || '');
          const cm = w && +w[1] * { cm: 1, mm: 0.1, in: 2.54, pt: 0.03528 }[w[2]];
          for (let i = 0; i < k; i++) {
            widths.push(cm ? Math.max(3, cm / 0.19) : null);
            colStyle.push(attr(x, 'default-cell-style-name'));
          }
        } else if (/^table-(header-columns|columns|column-group)$/.test(x.localName)) columns(x);
      }
    };
    columns(t);
    const row = el => {
      const times = +(attr(el, 'number-rows-repeated') || 1);
      const rowStyle = attr(el, 'default-cell-style-name');
      const cells = [];
      let C = 0;
      for (const c of el.children) {
        const a = {};
        for (const x of c.attributes) {
          if (x.prefix === 'calcext') {
            if (x.value === 'error') a.err = true;
            continue;
          }
          a[x.localName] = x.value;
        }
        if (C >= 16384) break;
        const n = clamp(+a['number-columns-repeated'] || 1, 1, 16384);
        if (c.localName !== 'table-cell') {
          C += n;
          continue;
        }
        const kind = a['value-type'];
        const f = a.formula;
        if (!kind && !f && !c.firstElementChild) {
          C += n;
          continue;
        }
        const text = lines(c);
        let v = null;
        let z = codeOf(a['style-name'] || rowStyle || colStyle[C]);
        let d = null;
        let r = null;
        if (kind === 'float' || kind === 'percentage' || kind === 'currency') {
          v = +a.value;
          if (z && text && text !== String(v)) d = text;
          // some programs save a date as a number that is only shown as a date
          if (z && /[yd]/i.test(z.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''))) v = new Date(Math.round((v - 25569) * 86400) * 1000);
        } else if (kind === 'boolean') {
          v = a['boolean-value'] === 'true';
          z = null;
        } else if (kind === 'date') {
          const m = /^(-?\d{4,})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?/.exec(a['date-value'] || '');
          v = m ? utcDate(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : text;
          z ||= m?.[4] ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
          if (text) d = text;
        } else if (kind === 'time') {
          const m = /^(-)?P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(a['time-value'] || '');
          if (m) r = (m[1] ? -1 : 1) * (+(m[2] || 0) + +(m[3] || 0) / 24 + +(m[4] || 0) / 1440 + +(m[5] || 0) / 86400);
          v = text || String(r);
          z ||= 'hh:mm:ss';
        } else if (a.err && !text) v = '#ERROR';
        else v = text || a['string-value'] || null;
        if (f && !kind && v === null) unsaved += n;
        if (v === null && !f && !a['number-columns-spanned']) {
          C += n;
          continue;
        }
        const link = c.querySelector
          ? [...c.getElementsByTagNameNS('*', 'a')].map(x => attr(x, 'href')).find(h => /^(https?|mailto):/i.test(h || ''))
          : null;
        const formula = f && !/^of:=(TRUE|FALSE)\(\)$/.test(f) ? excelFormula(f) : null;
        const cs = +(a['number-columns-spanned'] || 1);
        const rs = +(a['number-rows-spanned'] || 1);
        for (let i = 0; i < Math.min(n, 2000); i++) cells.push({ c: C + i, v, z, d, r, f: formula, link, cs, rs });
        C += n;
      }
      if (!cells.length) {
        pending += times;
        return;
      }
      any = true;
      R += pending;
      while (rows.length < Math.min(R, 1048576)) rows.push([]);
      pending = 0;
      for (let i = 0; i < times && R < 1048576 && (i < 1 || cells.length * i < 2e6); i++, R++) {
        const out = [];
        for (const x of cells) {
          while (out.length < x.c) out.push(null);
          out[x.c] = x.v;
          if (x.z) (fmt[R] ||= [])[x.c] = x.z;
          if (x.d !== null) (disp[R] ||= [])[x.c] = x.d;
          if (x.f) (fx[R] ||= [])[x.c] = x.f;
          if (x.r !== null) (raw[R] ||= [])[x.c] = x.r;
          if (x.link) links[`${R},${x.c}`] = x.link;
          if (x.cs > 1 || x.rs > 1) merges.push([R, x.c, R + x.rs - 1, x.c + x.cs - 1]);
        }
        rows.push(out);
      }
    };
    const walk = n => {
      for (const x of n.children) {
        if (x.localName === 'table-row') row(x);
        else if (/^table-(header-rows|rows|row-group)$/.test(x.localName)) walk(x);
      }
    };
    walk(t);
    await maybeBreathe();
    const sheet = cropSheet({
      name: attr(t, 'name') || `Sheet${no + 1}`,
      rows: any ? rows : [],
      fmt,
      disp,
      fx,
      raw,
      links,
      merges,
      widths,
      no: no++,
    });
    (prop(attr(t, 'style-name'), 'table-properties', 'display') === 'false' ? hidden : sheets).push(sheet);
  }
  const names = [...body.getElementsByTagNameNS('*', 'named-range')]
    .map(n => ({ name: attr(n, 'name'), ref: excelFormula(`of:=[${attr(n, 'cell-range-address') || ''}]`) }))
    .filter(n => n.name && /!/.test(n.ref) && !/#REF/.test(n.ref));
  const m = kid(metaXml || root, 'meta');
  return {
    sheets,
    hidden,
    names,
    unsaved,
    meta: {
      title: kid(m, 'title')?.textContent || '',
      author: kid(m, 'initial-creator')?.textContent || kid(m, 'creator')?.textContent || '',
    },
  };
}
/** Drops blank rows above and blank columns left of the data, and remembers how many there were. */
function cropSheet(s) {
  const has = (r, c) => {
    const v = s.rows[r][c];
    return (v !== null && v !== undefined && v !== '') || !!s.fx[r]?.[c];
  };
  let top = 0;
  while (top < s.rows.length && !s.rows[top].some((_, c) => has(top, c))) top++;
  let left = Infinity;
  for (let r = top; r < s.rows.length && left; r++)
    for (let c = 0; c < Math.min(s.rows[r].length, left); c++)
      if (has(r, c)) {
        left = c;
        break;
      }
  if (left === Infinity) left = 0;
  if (!top && !left) return { ...s, offset: [0, 0] };
  const cut = m => {
    const out = [];
    m.forEach((r, i) => {
      if (i >= top) out[i - top] = r?.slice(left);
    });
    return out;
  };
  return {
    ...s,
    offset: [top, left],
    rows: cut(s.rows),
    fmt: cut(s.fmt),
    disp: cut(s.disp),
    fx: cut(s.fx),
    raw: cut(s.raw),
    widths: s.widths.slice(left),
    merges: s.merges.map(m => [m[0] - top, m[1] - left, m[2] - top, m[3] - left]).filter(m => m[0] >= 0 && m[1] >= 0),
    links: Object.fromEntries(
      Object.entries(s.links).map(([k, v]) => {
        const [r, c] = k.split(',').map(Number);
        return [`${r - top},${c - left}`, v];
      }),
    ),
  };
}

/* ---------- CSV ---------- */

/** Works out which character separates the values, and whether the text looks like a table at all. */
function sniffDelimiter(text) {
  const sep = /^sep=(.)\r?\n/i.exec(text);
  if (sep) return { delim: sep[1], skip: sep[0].length };
  const lines = [];
  let q = false;
  let start = 0;
  for (let i = 0; i < text.length && lines.length < 60 && i < 200000; i++) {
    const c = text[i];
    if (c === '"') q = !q;
    else if (c === '\n' && !q) {
      if (text.slice(start, i).trim()) lines.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (start < text.length && lines.length < 60) lines.push(text.slice(start, start + 5000));
  let best = ',';
  let top = -1;
  for (const d of [',', ';', '\t', '|']) {
    const n = lines.map(l => {
      let k = 0;
      let inq = false;
      for (const c of l) {
        if (c === '"') inq = !inq;
        else if (c === d && !inq) k++;
      }
      return k;
    });
    const avg = sum(n) / (n.length || 1);
    if (!avg) continue;
    const mode = median(n);
    const same = n.filter(x => x === mode).length / n.length;
    const score = mode > 0 ? same * 10 + Math.min(mode, 12) * 0.1 + (d === '\t' ? 0.3 : 0) : avg * 0.1;
    if (score > top) {
      top = score;
      best = d;
    }
  }
  return { delim: best, skip: 0, sure: top >= 6 };
}
/** CSV to rows. Handles quotes, doubled quotes and line breaks inside quotes. */
function parseCsv(text, delim) {
  const rows = [];
  const n = text.length;
  if (!text.includes('"')) {
    for (const l of text.split(/\r\n|\n|\r/)) rows.push(l.split(delim));
    if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
    return rows;
  }
  let row = [];
  let i = 0;
  while (i <= n) {
    if (text[i] === '"') {
      let v = '';
      let j = i + 1;
      for (;;) {
        const k = text.indexOf('"', j);
        if (k < 0) {
          v += text.slice(j);
          j = n;
          break;
        }
        if (text[k + 1] === '"') {
          v += text.slice(j, k + 1);
          j = k + 2;
          continue;
        }
        v += text.slice(j, k);
        j = k + 1;
        break;
      }
      while (j < n && text[j] !== delim && text[j] !== '\n' && text[j] !== '\r') v += text[j++];
      row.push(v);
      i = j;
    } else {
      let j = i;
      while (j < n && text[j] !== delim && text[j] !== '\n' && text[j] !== '\r') j++;
      row.push(text.slice(i, j));
      i = j;
    }
    if (i >= n) {
      if (row.length > 1 || row[0] !== '') rows.push(row);
      break;
    }
    if (text[i] === delim) {
      i++;
      if (i >= n) {
        row.push('');
        rows.push(row);
        break;
      }
      continue;
    }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    rows.push(row);
    row = [];
    if (i >= n) break;
  }
  return rows;
}
/** A CSV or TSV file as a workbook of one sheet. */
function bookFromCsv(text, { delim, name = 'Sheet1' } = {}) {
  text = text.replace(/^\ufeff/, '');
  const s = sniffDelimiter(text);
  const d = delim && delim !== 'auto' ? delim : s.delim;
  let rows = parseCsv(text.slice(s.skip), d);
  rows = rows.filter(r => r.length > 1 || r[0].trim() !== '');
  const cols = most(rows, r => r.length);
  for (const r of rows) while (r.length < cols) r.push('');
  const book = mkBook([{ name, rows, head: guessHeader(rows), textual: true, delim: d }]);
  book.delim = d;
  return book;
}

/* ---------- JSON, JSON Lines, YAML, TOML, XML ---------- */

/** For JSON.parse: whole numbers too long for JavaScript to hold exactly, such as some IDs, stay as text instead of being rounded. */
const exactNumbers = text =>
  /[:[,\s]-?\d{16,}[\s,}\]]/.test(text)
    ? (k, v, c) => (typeof v === 'number' && c && !Number.isSafeInteger(v) && /^-?\d+$/.test(c.source || '') ? c.source : v)
    : undefined;
/** Reads JSON, and also JSON with comments and trailing commas. A mistake is reported with its line. */
function parseJson(text) {
  text = text.replace(/^\ufeff/, '').trim();
  const big = exactNumbers(text);
  try {
    return JSON.parse(text, big);
  } catch (e) {
    // comments and trailing commas are common in settings files
    let out = '';
    let i = 0;
    let inStr = false;
    while (i < text.length) {
      const c = text[i];
      if (inStr) {
        out += c;
        if (c === '\\') out += text[++i] ?? '';
        else if (c === '"') inStr = false;
        i++;
        continue;
      }
      if (c === '"') {
        inStr = true;
        out += c;
        i++;
        continue;
      }
      if (c === '/' && text[i + 1] === '/') {
        while (i < text.length && text[i] !== '\n') i++;
        continue;
      }
      if (c === '/' && text[i + 1] === '*') {
        i = text.indexOf('*/', i + 2) + 2 || text.length;
        if (i < 2) i = text.length;
        continue;
      }
      out += c;
      i++;
    }
    try {
      return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'), big);
    } catch {
      /* report the first problem */
    }
    const at = /position (\d+)/.exec(e.message)?.[1];
    const lc = /line (\d+) column (\d+)/.exec(e.message);
    const line = lc ? +lc[1] : at ? text.slice(0, +at).split('\n').length : null;
    throw new UserError(
      `This JSON has a mistake${line ? ` on line ${line}` : ''}: ${e.message
        .replace(/^JSON\.parse: |^Unexpected /, m => (m === 'JSON.parse: ' ? '' : 'unexpected '))
        .replace(/ in JSON at position.*$| at line \d+ column.*$|\(line.*$/, '')
        .slice(0, 140)}.`,
    );
  }
}
/** Reads one JSON value per line. */
function parseJsonLines(text) {
  const out = [];
  const big = exactNumbers(text);
  text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .forEach((l, i) => {
      if (!l.trim()) return;
      try {
        out.push(JSON.parse(l, big));
      } catch {
        throw new UserError(`Line ${i + 1} of this file is not valid JSON.`);
      }
    });
  return out;
}
/** Turns the date and big-number objects that YAML and TOML give into plain text and numbers. */
const plainDates = v =>
  v instanceof Date
    ? typeof v.toISOString === 'function' && !isNaN(v)
      ? v.constructor.name === 'Date'
        ? isoDate(v)
        : v.toISOString()
      : String(v)
    : Array.isArray(v)
      ? v.map(plainDates)
      : isObj(v)
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainDates(x)]))
        : typeof v === 'bigint'
          ? Number.isSafeInteger(Number(v))
            ? Number(v)
            : String(v)
          : v === Infinity || v === -Infinity
            ? String(v) // YAML and TOML have an infinity, the other formats do not
            : v;
/** Reads YAML. Several documents in one file become a list. */
async function parseYaml(text) {
  await Packs.script('yaml');
  text = text.replace(/^\ufeff/, '');
  let docs;
  try {
    docs = YAML.loadAll(text);
  } catch (first) {
    // YAML does not allow tabs as indentation, but some files have them
    let e = first;
    if (/^ *\t/m.test(text))
      try {
        docs = YAML.loadAll(text.replace(/^[ \t]+/gm, m => m.replace(/\t/g, '  ')));
        e = null;
      } catch {
        /* report the first problem */
      }
    if (e) throw new UserError(`This YAML has a mistake${e.mark ? ` on line ${e.mark.line + 1}` : ''}: ${e.reason || e.message}.`);
  }
  docs = docs.filter(d => d !== undefined && d !== null);
  countValues(docs);
  return plainDates(docs.length === 1 ? docs[0] : docs);
}
/**
 * In YAML one value can stand in many places. Twelve lines can so become a billion values, and a value can even contain itself.
 * Counts what would come out, without building it, and refuses too much.
 */
function countValues(value, sizes = new Map()) {
  if (!value || typeof value !== 'object' || value instanceof Date) return 1;
  const known = sizes.get(value);
  if (known === 0) throw new UserError('This YAML contains a value that refers to itself, so it has no end.');
  if (known) return known;
  sizes.set(value, 0);
  let n = 1;
  for (const v of Object.values(value)) n += countValues(v, sizes);
  if (n > 2e7)
    throw new UserError(
      'This YAML repeats its values so often that more than 20 million would come out, which is more than a browser can hold.',
    );
  sizes.set(value, n);
  return n;
}
/** Reads TOML. */
async function parseToml(text) {
  await Packs.script('toml');
  try {
    return plainDates(TOML.parse(text.replace(/^\ufeff/, ''), { integersAsBigInt: 'asNeeded' }));
  } catch (e) {
    throw new UserError(
      `This TOML has a mistake${e.line ? ` on line ${e.line}` : ''}: ${String(e.message)
        .split('\n')[0]
        .replace(/^Invalid TOML document: /, '')}.`,
    );
  }
}

/** <a x="1"><b>2</b></a> becomes {a: {"@x": 1, b: 2}}; repeated tags become lists. */
function xmlToData(text) {
  const d = parseXml(text);
  const typed = s => {
    const t = s.trim();
    if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(t) && String(Number(t)) === t) return Number(t);
    if (t === 'true' || t === 'false') return t === 'true';
    return t;
  };
  const go = n => {
    const o = Object.create(null);
    let text = '';
    for (const a of n.attributes) if (!/^xmlns(:|$)/.test(a.name)) o['@' + a.name] = typed(a.value); // an XML name can equal a built-in one, such as constructor
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 || c.nodeType === 4) text += c.data;
      else if (c.nodeType === 1) {
        const v = go(c);
        const k = c.nodeName;
        if (Object.hasOwn(o, k)) {
          if (!Array.isArray(o[k]) || !o[k].many) {
            o[k] = [o[k]];
            Object.defineProperty(o[k], 'many', { value: true });
          }
          o[k].push(v);
        } else setOwn(o, k, v);
      }
    }
    const keys = Object.keys(o);
    if (!keys.length) return text.trim() ? typed(text) : '';
    if (text.trim()) o['#text'] = typed(text.replace(/\s+/g, ' '));
    return o;
  };
  return { [d.documentElement.nodeName]: go(d.documentElement) };
}

/* ---------- contacts, calendars, subtitles ---------- */

/** Joins the lines that contact and calendar files split. */
const unfold = t =>
  t
    .replace(/^\ufeff/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^[^:\n]*QUOTED-PRINTABLE[^:\n]*:.*(?:(?<==)\n.*)*/gim, m => m.replace(/=\n/g, ''))
    .replace(/\n[ \t]/g, '');
/** One line of a contact or calendar file as {name, parameters, value}. */
const vLine = l => {
  const m = /^([^:;]+)((?:;(?:[^":]|"[^"]*")*)?):(.*)$/s.exec(l);
  if (!m) return null;
  const p = Object.create(null);
  for (const x of m[2].split(';').filter(Boolean)) {
    const [k, v = ''] = x.split('=');
    const key = v ? k.toUpperCase() : 'TYPE';
    p[key] = p[key] ? `${p[key]},${v || k}` : v || k;
  }
  let v = m[3];
  if (/QUOTED-PRINTABLE/i.test(p.ENCODING || p.TYPE || ''))
    try {
      v = decodeURIComponent(v.replace(/%/g, '%25').replace(/=([\dA-F]{2})/gi, '%$1'));
    } catch {
      /* keep */
    }
  return { name: m[1].split('.').pop().toUpperCase(), p, v };
};
/** Undoes the escaping inside contact and calendar values. */
const vText = s =>
  s
    .replace(/\\n/gi, '\n')
    .replace(/\\([,;\\:])/g, '$1')
    .trim();
/** Contacts as one row for each person. */
function bookFromVcf(text) {
  const cols = [
    'Name',
    'First name',
    'Last name',
    'Company',
    'Job title',
    'Mobile',
    'Work phone',
    'Home phone',
    'Other phone',
    'Email',
    'Email 2',
    'Street',
    'City',
    'State',
    'Postcode',
    'Country',
    'Birthday',
    'Website',
    'Notes',
  ];
  const rows = [];
  for (const card of unfold(text)
    .split(/BEGIN:VCARD/i)
    .slice(1)) {
    const o = Object.create(null);
    const put = (k, v) => {
      if (v) o[k] = o[k] ? `${o[k]}; ${v}` : v;
    };
    for (const l of card.split('\n')) {
      const x = vLine(l);
      if (!x) continue;
      const ty = (x.p.TYPE || '').toLowerCase();
      const parts = x.v.split(/(?<!\\);/).map(vText);
      switch (x.name) {
        case 'FN':
          o.Name = vText(x.v);
          break;
        case 'N':
          o['Last name'] = parts[0];
          o['First name'] = [parts[1], parts[2]].filter(Boolean).join(' ');
          break;
        case 'ORG':
          o.Company = parts.filter(Boolean).join(', ');
          break;
        case 'TITLE':
          o['Job title'] = vText(x.v);
          break;
        case 'TEL':
          put(
            /cell|mobile/.test(ty)
              ? 'Mobile'
              : /work/.test(ty)
                ? 'Work phone'
                : /home/.test(ty)
                  ? 'Home phone'
                  : o.Mobile
                    ? 'Other phone'
                    : 'Mobile',
            vText(x.v).replace(/^tel:/, ''),
          );
          break;
        case 'EMAIL':
          if (o.Email) put('Email 2', vText(x.v));
          else o.Email = vText(x.v);
          break;
        case 'ADR':
          if (!o.Street && !o.City) {
            o.Street = [parts[2], parts[1]].filter(Boolean).join(', ');
            o.City = parts[3];
            o.State = parts[4];
            o.Postcode = parts[5];
            o.Country = parts[6];
          }
          break;
        case 'BDAY':
          o.Birthday = vText(x.v)
            .replace(/^(\d{4})(\d\d)(\d\d).*$/, '$1-$2-$3')
            .slice(0, 10);
          break;
        case 'URL':
          put('Website', vText(x.v));
          break;
        case 'NOTE':
          put('Notes', vText(x.v));
          break;
      }
    }
    if (!o.Name) o.Name = [o['First name'], o['Last name']].filter(Boolean).join(' ') || o.Company || '';
    if (Object.keys(o).some(k => o[k])) rows.push(o);
  }
  if (!rows.length) throw new UserError('No contacts were found in this file.');
  const used = cols.filter(c => rows.some(r => r[c]));
  return mkBook([{ name: 'Contacts', rows: [used, ...rows.map(r => used.map(c => r[c] || null))], head: true }]);
}
/** Calendar events and tasks as rows, sorted by start. */
function bookFromIcs(text) {
  const cols = [
    'Title',
    'Start',
    'End',
    'All day',
    'Location',
    'Description',
    'Organizer',
    'Guests',
    'Repeats',
    'Status',
    'Time zone',
    'UID',
  ];
  const rows = [];
  let o = null;
  let depth = 0;
  const when = x => {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(x.v.trim());
    return m ? utcDate(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : x.v;
  };
  for (const l of unfold(text).split('\n')) {
    if (/^BEGIN:(VEVENT|VTODO)/i.test(l)) {
      o = Object.create(null);
      depth = 0;
      continue;
    }
    if (/^BEGIN:/i.test(l)) {
      depth++;
      continue;
    }
    if (/^END:(VEVENT|VTODO)/i.test(l)) {
      if (o) rows.push(o);
      o = null;
      continue;
    }
    if (/^END:/i.test(l)) {
      depth--;
      continue;
    }
    if (!o || depth > 0) continue;
    const x = vLine(l);
    if (!x) continue;
    const who = `${x.p.CN ? x.p.CN.replace(/"/g, '') + ' ' : ''}<${x.v.replace(/^mailto:/i, '')}>`;
    switch (x.name) {
      case 'SUMMARY':
        o.Title = vText(x.v);
        break;
      case 'DTSTART':
        o.Start = when(x);
        if (/^\d{8}$/.test(x.v.trim())) o['All day'] = true;
        o['Time zone'] = /Z$/.test(x.v) ? 'UTC' : x.p.TZID?.replace(/"/g, '');
        break;
      case 'DTEND':
      case 'DUE':
        o.End = when(x);
        break;
      case 'LOCATION':
        o.Location = vText(x.v);
        break;
      case 'DESCRIPTION':
        o.Description = vText(x.v);
        break;
      case 'ORGANIZER':
        o.Organizer = who;
        break;
      case 'ATTENDEE':
        o.Guests = o.Guests ? `${o.Guests}; ${who}` : who;
        break;
      case 'RRULE':
        o.Repeats = x.v;
        break;
      case 'STATUS':
        o.Status = x.v.toLowerCase();
        break;
      case 'UID':
        o.UID = x.v;
        break;
    }
  }
  if (!rows.length) throw new UserError('No events were found in this calendar file.');
  rows.sort((a, b) => (a.Start || 0) - (b.Start || 0));
  const used = cols.filter(c => rows.some(r => r[c]));
  const fmt = [[]];
  for (const r of rows) fmt.push(used.map(c => (r[c] instanceof Date ? (r['All day'] ? 'yyyy-mm-dd' : 'yyyy-mm-dd hh:mm') : undefined)));
  return mkBook([{ name: 'Events', rows: [used, ...rows.map(r => used.map(c => r[c] ?? null))], fmt, head: true }]);
}
/** A subtitle time stamp such as 00:01:02,500 in milliseconds, or NaN. */
const cueTime = s => {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/.exec(s);
  return m ? (+(m[1] || 0) * 3600 + +m[2] * 60 + +m[3]) * 1000 + +(m[4] || '').padEnd(3, '0') : NaN;
};
/** Milliseconds as a subtitle time stamp. */
const cueStamp = (ms, sep) => {
  const t = Math.max(0, Math.round(ms));
  return `${pad2(Math.floor(t / 36e5))}:${pad2(Math.floor(t / 6e4) % 60)}:${pad2(Math.floor(t / 1000) % 60)}${sep}${String(t % 1000).padStart(3, '0')}`;
};
/** SRT or WebVTT as rows. The original cues are kept too, for writing subtitles again. */
function bookFromSubtitles(text) {
  const cues = [];
  for (const b of text
    .replace(/^\ufeff/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)) {
    const l = b.split('\n');
    const i = l.findIndex(x => /-->/.test(x));
    if (i < 0) continue;
    const [a, z] = l[i].split('-->');
    cues.push({
      from: cueTime(a) || 0,
      to: cueTime(z) || 0,
      text: l
        .slice(i + 1)
        .join('\n')
        .trim(),
    });
  }
  if (!cues.length) throw new UserError('No subtitles were found in this file.');
  const clean = t => t.replace(/<[^>]+>|\{\\[^}]*\}/g, '');
  const book = mkBook([
    {
      name: 'Subtitles',
      head: true,
      rows: [['No.', 'Start', 'End', 'Text'], ...cues.map((c, i) => [i + 1, cueStamp(c.from, '.'), cueStamp(c.to, '.'), clean(c.text)])],
    },
  ]);
  book.cues = cues;
  return book;
}

/* ---------- databases ---------- */

/** Runs SQLite, compiled to WebAssembly, off the page. */
const sqlWorker = makeWorker(
  ['sql'],
  wasm => {
    let SQL;
    const start = async () => (SQL ||= await initSqlJs({ wasmBinary: wasm['sql-wasm'] }));
    const q = n => `"${String(n).replace(/"/g, '""')}"`;
    return {
      async read(bytes) {
        await start();
        const db = new SQL.Database(bytes);
        const names =
          db.exec("select name,type from sqlite_master where type in ('table','view') and name not like 'sqlite_%' order by type,rowid")[0]
            ?.values || [];
        const sheets = [];
        for (const [name] of names) {
          let st;
          try {
            st = db.prepare(`select * from ${q(name)}`);
          } catch {
            continue;
          }
          const cols = st.getColumnNames();
          const rows = [cols];
          try {
            while (st.step())
              rows.push(
                st
                  .get(null, { useBigInt: true })
                  .map(v =>
                    typeof v === 'bigint'
                      ? v >= -9007199254740991n && v <= 9007199254740991n
                        ? Number(v)
                        : String(v)
                      : v instanceof Uint8Array
                        ? `[${v.length} bytes]`
                        : v,
                  ),
              );
          } catch {
            /* unreadable view */
          }
          st.free();
          sheets.push({ name, rows, head: true });
        }
        db.close();
        return { sheets };
      },
      async write(sheets) {
        await start();
        const db = new SQL.Database();
        db.run('begin');
        for (const s of sheets) {
          db.run(`create table ${q(s.name)} (${s.cols.map(c => `${q(c.name)} ${c.type}`).join(', ')})`);
          const st = db.prepare(`insert into ${q(s.name)} values (${s.cols.map(() => '?').join(',')})`);
          for (const r of s.rows) st.run(r);
          st.free();
        }
        db.run('commit');
        const out = db.export();
        db.close();
        return { __transfer: [out.buffer], value: out };
      },
    };
  },
  ['sql-wasm'],
);

/** Reads and writes Parquet off the page. */
const parquetWorker = makeWorker(['parquet'], () => ({
  async read(bytes) {
    const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const meta = PQ.parquetMetadata(file);
    const cols = PQ.parquetSchema(meta).children.map(c => c.element.name);
    const rows = [cols];
    const data = await PQ.parquetReadObjects({ file, metadata: meta, compressors: PQ.compressors });
    const plain = v =>
      v === undefined
        ? null
        : typeof v === 'bigint'
          ? v >= -9007199254740991n && v <= 9007199254740991n
            ? Number(v)
            : String(v)
          : v instanceof Uint8Array
            ? `[${v.length} bytes]`
            : v && typeof v === 'object' && !(v instanceof Date)
              ? JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? Number(x) : x))
              : v;
    for (const o of data) rows.push(cols.map(c => plain(o[c])));
    return { rows };
  },
  write(columns) {
    const ints = v => v.map(x => (x === null ? null : BigInt(x)));
    const out = new Uint8Array(
      PQ.parquetWriteBuffer({
        columnData: columns.map(c => ({ name: c.name, type: c.type, data: c.type === 'INT64' ? ints(c.data) : c.data, nullable: true })),
        createdBy: 'Interchange',
      }),
    );
    return { __transfer: [out.buffer], value: out };
  },
}));
/** Every table and view of a database as a sheet. */
async function bookFromSqlite(bytes, { signal } = {}) {
  let r;
  try {
    r = await sqlWorker.call('read', [bytes], { signal, patience: patienceFor(bytes) });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new UserError(
      /not a database|malformed|encrypted/i.test(e.message)
        ? 'This database is damaged or encrypted, so it could not be opened.'
        : 'This database could not be opened. It may be damaged.',
    );
  }
  if (!r.sheets.length) throw new UserError('This database has no tables.');
  return mkBook(r.sheets);
}
/** A Parquet file as one sheet. */
async function bookFromParquet(bytes, { name = 'Data', signal } = {}) {
  try {
    const r = await parquetWorker.call('read', [bytes], { signal, patience: patienceFor(bytes) });
    return mkBook([{ name, rows: r.rows, head: true }]);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new UserError('This Parquet file could not be read. It may be damaged or encrypted.');
  }
}

/* ---------- pictures ---------- */

/** Decodes HEIC and TIFF, which most browsers cannot show by themselves. */
const pictureWorker = makeWorker(
  ['heif', 'utif'],
  wasm => {
    let H;
    const heif = () =>
      (H ||= (async () => {
        const wasmBinary = wasm['heif-wasm'];
        let up;
        const started = new Promise(ok => {
          up = ok;
        });
        const m = libheif({ wasmBinary, onRuntimeInitialized: () => up() });
        await started;
        return m;
      })());
    return {
      async heic(bytes) {
        const lib = await heif();
        const dec = new lib.HeifDecoder();
        const images = dec.decode(bytes);
        if (!images.length) throw new Error('no picture inside');
        const im = images[0];
        const w = im.get_width();
        const h = im.get_height();
        const px = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
        await new Promise((ok, fail) => im.display(px, r => (r ? ok() : fail(new Error('the picture data is damaged')))));
        for (const x of images) x.free();
        return { __transfer: [px.data.buffer], value: [{ w, h, data: px.data }] };
      },
      tiff(bytes) {
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const ifds = UTIF.decode(buf);
        const out = [];
        for (const i of ifds) {
          if (!i.t256 || (i.t254 && i.t254[0] === 1 && ifds.length > 1)) continue;
          UTIF.decodeImage(buf, i, ifds);
          const d = UTIF.toRGBA8(i);
          out.push({ w: i.width, h: i.height, data: new Uint8ClampedArray(d.buffer, d.byteOffset, d.length) });
        }
        if (!out.length) throw new Error('no picture inside');
        return out;
      },
    };
  },
  ['heif-wasm'],
);

/** A picture file as one or more frames. Frames the browser can decode itself keep their original bytes. */
async function openPicture(bytes, mime, { signal } = {}) {
  if (mime === 'image/heic' || mime === 'image/tiff') {
    if (mime === 'image/heic') {
      try {
        const c = await toCanvas(bytes, mime);
        return { kind: 'image', frames: [{ canvas: c, w: c.width, h: c.height }] };
      } catch {
        /* only Safari opens these by itself */
      }
    }
    let r;
    try {
      r = await pictureWorker.call(mime === 'image/heic' ? 'heic' : 'tiff', [bytes], { signal, patience: patienceFor(bytes) });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new UserError('This picture could not be opened. It may be damaged, or use a variant this page does not know.');
    }
    const frames = [];
    for (const f of r) {
      const c = roomyCanvas(f.w, f.h);
      const x = c.getContext('2d');
      const pixels = new ImageData(f.data, f.w, f.h);
      if (c.full) x.drawImage(await createImageBitmap(pixels), 0, 0, c.width, c.height);
      else x.putImageData(pixels, 0, 0);
      frames.push({ canvas: c, w: f.w, h: f.h });
    }
    return { kind: 'image', frames };
  }
  if (mime === 'image/svg+xml') {
    bytes = safeSvg(bytes);
    if (!bytes) throw new UserError('This drawing is damaged, or it repeats its shapes far more often than a browser can draw.');
  }
  let c;
  try {
    c = await toCanvas(bytes, mime, mime === 'image/svg+xml' ? { scale: 2, max: 6000 } : {});
  } catch {
    throw new UserError('This picture is damaged, or in a variant this browser cannot open.');
  }
  const k = mime === 'image/svg+xml' ? 0.5 : 1;
  return { kind: 'image', frames: [{ canvas: c, w: c.width * k, h: c.height * k, bytes, mime }], vector: mime === 'image/svg+xml' };
}
