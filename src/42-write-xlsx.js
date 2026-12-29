/**
 * @file Writers: Excel and OpenDocument sheets
 *
 * Writes .xlsx and .ods, and hands .xls to SheetJS.
 */

/** A column number as letters: 0 is A, 27 is AB. */
const colName = c => {
  let s = '';
  for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
};
/** Puts a sheet's cells back where they were in the original workbook, so formulas still point at the right ones. */
function restoreOffset(s) {
  const [top, left] = s.offset || [0, 0];
  if (!top && !left) return s;
  const shift = m => m && [...Array(top).fill(undefined), ...m.map(r => r && [...Array(left).fill(undefined), ...r])];
  return {
    ...s,
    offset: null,
    rows: [...Array.from({ length: top }, () => []), ...s.rows.map(r => [...Array(left).fill(null), ...r])],
    fmt: shift(s.fmt),
    disp: shift(s.disp),
    fx: shift(s.fx),
    raw: shift(s.raw),
    merges: s.merges?.map(m => [m[0] + top, m[1] + left, m[2] + top, m[3] + left]),
    links:
      s.links &&
      Object.fromEntries(
        Object.entries(s.links).map(([k, v]) => {
          const [r, c] = k.split(',').map(Number);
          return [`${r + top},${c + left}`, v];
        }),
      ),
    widths: s.widths?.length ? [...Array(left).fill(null), ...s.widths] : s.widths,
  };
}
/** Sheets ready for a spreadsheet file: typed cells, legal names, sensible column widths. */
function spreadsheetSheets(book, { types = true } = {}) {
  const name = sheetNamer();
  const all = [...book.sheets, ...(book.native ? (book.hiddenList || []).map(s => ({ ...s, hide: true })) : [])];
  return all.map(s => {
    let q = types ? typeSheet(s) : { ...s };
    const native = book.native;
    if (native) q = restoreOffset(q);
    const cols = most(q.rows, r => r.length);
    const step = Math.max(1, Math.ceil(q.rows.length / 500));
    const w = [];
    for (let c = 0; c < cols; c++) {
      let m = 0;
      for (let r = 0; r < q.rows.length; r += r < 50 ? 1 : step) {
        if (q.merges?.some(x => x[0] <= r && r <= x[2] && x[1] <= c && c <= x[3] && x[3] > x[1])) continue;
        const t = showCell(q, r, c);
        for (const l of t.split('\n')) m = Math.max(m, wide(l) * (r === 0 && q.head ? 1.12 : 1));
      }
      w[c] = q.widths?.[c] || clamp(m + 2.2, 7, 60);
    }
    return { ...q, name: native ? q.name : name(q.name), colw: w };
  });
}
/** A cell of an Excel file holds 32,767 characters. Longer texts are cut there, and the person is told. */
function cutLongCells(book, note) {
  const long = v => typeof v === 'string' && v.length > 32767;
  let count = 0;
  const cut = v => {
    if (!long(v)) return v;
    count++;
    return v.slice(0, 32767);
  };
  const sheets = book.sheets.map(s => (s.rows.some(row => row.some(long)) ? { ...s, rows: s.rows.map(row => row.map(cut)) } : s));
  if (!count) return book;
  note?.(
    `${plural(count, 'cell')} held more than 32,767 characters, which is the most Excel allows, so ${count === 1 ? 'its end was' : 'their ends were'} cut off. CSV keeps all of it.`,
  );
  return { ...book, sheets };
}
/** Excel and LibreOffice stop at 1,048,576 rows, so a longer sheet continues on the next one, with its header repeated. */
function withinLimits(sheets, max = 1048576) {
  const broad = sheets.find(s => s.rows.some(r => r.length > 16384));
  if (broad)
    throw new UserError(
      `“${broad.name}” has more than 16,384 columns, which is the most a spreadsheet can hold. Choose CSV or JSON instead.`,
    );
  return sheets.flatMap(s =>
    s.rows.length <= max
      ? [s]
      : Array.from({ length: Math.ceil((s.rows.length - 1) / (max - 1)) }, (_, i) => {
          const from = 1 + i * (max - 1);
          const part = list => list && [list[0], ...list.slice(from, from + max - 1)];
          return {
            ...s,
            name: `${s.name.slice(0, 26)} ${i + 1}`,
            merges: [],
            links: {},
            fx: null,
            raw: part(s.raw),
            disp: part(s.disp),
            fmt: part(s.fmt),
            rows: part(s.rows),
          };
        }),
  );
}
/** A date as Excel counts it, or null when Excel cannot show it: its calendar starts in 1900, with a 29 February that never was. */
const excelDay = d => {
  const n = serialFromDate(d);
  return n < 2 ? null : n < 61 ? n - 1 : n;
};
/** A workbook as .xlsx. Written here and not by SheetJS, whose free version cannot style cells or freeze the header row. */
async function writeXlsx(book, { types = true, style = true } = {}) {
  const sheets = withinLimits(spreadsheetSheets(book, { types }));
  const strings = new Map();
  const list = [];
  const sst = v => {
    let i = strings.get(v);
    if (i === undefined) {
      i = list.length;
      strings.set(v, i);
      list.push(v);
    }
    return i;
  };
  let refs = 0;
  const formats = new Map();
  const xfs = new Map([['0|0|0|0|0', 0]]);
  const fmtId = z => {
    if (!z) return 0;
    const std = {
      0: 1,
      '0.00': 2,
      '#,##0': 3,
      '#,##0.00': 4,
      '0%': 9,
      '0.00%': 10,
      '0.00E+00': 11,
      'm/d/yy': 14,
      'm/d/yy h:mm': 22,
      '@': 49,
    }[z];
    if (std) return std;
    if (!formats.has(z)) formats.set(z, 164 + formats.size);
    return formats.get(z);
  };
  const xf = (font, fill, border, num, align) => {
    const k = `${font}|${fill}|${border}|${num}|${align}`;
    if (!xfs.has(k)) xfs.set(k, xfs.size);
    return xfs.get(k);
  };
  const files = {};
  const parts = [];
  let hasFx = false;
  for (const [si, s] of sheets.entries()) {
    const out = [];
    const head = style && s.head && !book.native;
    const cols = most(s.rows, r => r.length);
    const rels = [];
    const links = [];
    let row0 = 0;
    for (let r = 0; r < s.rows.length; r++) {
      const src = s.rows[r];
      let cells = '';
      for (let c = 0; c < src.length; c++) {
        const f = s.fx?.[r]?.[c];
        let v = src[c];
        if (typeof v === 'string' && s.raw?.[r]?.[c] !== undefined) v = s.raw[r][c];
        if (v === Infinity || v === -Infinity) v = String(v);
        if ((v === null || v === undefined || v === '' || Number.isNaN(v)) && !f) continue;
        const ref = colName(c) + (r + 1);
        const z = s.fmt?.[r]?.[c];
        let num = 0;
        let t = '';
        let val = '';
        const day = v instanceof Date ? excelDay(v) : null;
        if (v instanceof Date && day === null) v = isoDate(v).replace('T', ' ');
        if (day !== null) {
          num = fmtId(z || (hasTime(v) ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd'));
          val = `<v>${+day.toFixed(8)}</v>`;
        } else if (typeof v === 'number') {
          num = fmtId(z);
          val = `<v>${v}</v>`;
        } else if (typeof v === 'boolean') {
          t = ' t="b"';
          val = `<v>${v ? 1 : 0}</v>`;
        } else if (f) {
          num = fmtId(z);
          if (v !== null && v !== undefined) {
            t = ' t="str"';
            val = `<v>${xesc(String(v))}</v>`;
          }
        } else {
          const str = xmlSafe(String(v));
          t = ' t="s"';
          val = `<v>${sst(str)}</v>`;
          refs++;
        }
        const address = s.links?.[`${r},${c}`];
        const link = address?.length <= 2079 ? address : null; // Excel refuses files with longer ones
        const isHead = head && r === 0;
        const multi = typeof v === 'string' && v.includes('\n');
        const st = isHead ? xf(1, 2, 1, 0, 1) : link ? xf(2, 0, 0, num, 0) : num || multi ? xf(0, 0, 0, num, multi ? 2 : 0) : 0;
        if (link) {
          rels.push(link);
          links.push(`<hyperlink ref="${ref}" r:id="rId${rels.length}"/>`);
        }
        if (f) hasFx = true;
        cells += `<c r="${ref}"${st ? ` s="${st}"` : ''}${t}>${f ? `<f>${xesc(f)}</f>` : ''}${val}</c>`;
      }
      if (cells) out.push(`<row r="${r + 1}">${cells}</row>`);
      if (r - row0 > 5000) {
        row0 = r;
        await maybeBreathe();
      }
    }
    const dim = s.rows.length && cols ? `A1:${colName(cols - 1)}${s.rows.length}` : 'A1';
    const freeze = head && s.rows.length > 2;
    const filter = head && s.rows.length > 3 && cols > 1;
    files[`xl/worksheets/sheet${si + 1}.xml`] =
      `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ''}>${freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${
        cols
          ? `<cols>${s.colw
              .slice(0, cols)
              .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(2)}" customWidth="1"/>`)
              .join('')}</cols>`
          : ''
      }<sheetData>${out.join('')}</sheetData>${filter ? `<autoFilter ref="${dim}"/>` : ''}${s.merges?.length ? `<mergeCells count="${s.merges.length}">${s.merges.map(m => `<mergeCell ref="${colName(m[1])}${m[0] + 1}:${colName(m[3])}${m[2] + 1}"/>`).join('')}</mergeCells>` : ''}${links.length ? `<hyperlinks>${links.join('')}</hyperlinks>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>${cols > 7 ? '<pageSetup orientation="landscape" fitToHeight="0"/>' : ''}</worksheet>`;
    if (rels.length)
      files[`xl/worksheets/_rels/sheet${si + 1}.xml.rels`] =
        `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map((l, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xesc(l)}" TargetMode="External"/>`).join('')}</Relationships>`;
    parts.push({ name: s.name, hide: s.hide, filter: filter ? dim : null });
    await maybeBreathe();
  }
  const n = parts.length;
  const names = [
    ...(book.names || []).map(d => `<definedName name="${xesc(d.name)}">${xesc(d.ref)}</definedName>`),
    ...parts.map((p, i) =>
      p.filter
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xesc(p.name.replace(/'/g, "''"))}'!${p.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`
        : '',
    ),
  ].join('');
  const sp = v => (/^\s|\s$|\n/.test(v) ? ' xml:space="preserve"' : '');
  Object.assign(files, {
    'xl/sharedStrings.xml': `${XML}<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${refs}" uniqueCount="${list.length}">${list.map(v => `<si><t${sp(v)}>${xesc(v)}</t></si>`).join('')}</sst>`,
    'xl/styles.xml': `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${formats.size ? `<numFmts count="${formats.size}">${[...formats].map(([z, id]) => `<numFmt numFmtId="${id}" formatCode="${xesc(z)}"/>`).join('')}</numFmts>` : ''}<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><u/><sz val="11"/><color rgb="FF0B57D0"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFB8BEC8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.size}">${[
      ...xfs.keys(),
    ]
      .map(k => {
        const [f, fi, b, z, a] = k.split('|');
        return `<xf numFmtId="${z}" fontId="${f}" fillId="${fi}" borderId="${b}" xfId="0"${+z ? ' applyNumberFormat="1"' : ''}${+f ? ' applyFont="1"' : ''}${+fi ? ' applyFill="1"' : ''}${+b ? ' applyBorder="1"' : ''}${+a ? ` applyAlignment="1"><alignment vertical="top"${a === '1' ? '' : ' wrapText="1"'}/></xf>` : '/>'}`;
      })
      .join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${parts.map((p, i) => `<sheet name="${xesc(p.name)}" sheetId="${i + 1}"${p.hide ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${names ? `<definedNames>${names}</definedNames>` : ''}${hasFx ? '<calcPr calcId="191029" fullCalcOnLoad="1"/>' : ''}</workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${parts.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': coreProps(book.meta || {}),
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${parts.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  });
  const order = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'];
  return zipFiles(Object.fromEntries([...order, ...Object.keys(files).filter(k => !order.includes(k))].map(k => [k, files[k]])));
}
/** The other two workbook formats: .ods, written below, and the old .xls, written by SheetJS. */
async function writeOtherSheet(book, type, { types = true } = {}) {
  if (type === 'ods') return writeOds(book, { types });
  const sheets = spreadsheetSheets(book, { types });
  const big = sheets.find(s => s.rows.length > 65536 || s.rows.some(r => r.length > 256));
  if (big)
    throw new UserError(`The old .xls format holds 65,536 rows and 256 columns at most, and “${big.name}” is larger. Use .xlsx instead.`);
  return sheetWorker.call('write', [
    {
      sheets: sheets.map(({ name, rows, fmt, fx, raw, merges, colw, hide }) => ({
        ...{ name, fmt, fx, raw, merges, colw, hide },
        rows: rows.map(row => row.map(v => (v instanceof Date && excelDay(v) === null ? isoDate(v).replace('T', ' ') : v))),
      })),
      names: book.names,
      meta: book.meta,
    },
    type,
  ]);
}

/* ---------- OpenDocument spreadsheets (.ods) ---------- */

/** An Excel formula as OpenFormula: =SUM(A1:B2, 'My sheet'!C3) becomes of:=SUM([.A1:.B2];[$'My sheet'.C3]). */
function odsFormula(f) {
  let out = '';
  let depth = 0;
  const re =
    /"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\$?[A-Z]{1,3}:\$?[A-Z]{1,3})(?![\w(.])|[A-Za-z_][\w.]*\(?|[{}(),;]|[^]/g;
  for (const m of f.matchAll(re)) {
    const t = m[0];
    if (m[2]) {
      const [a, b] = m[2].split(':');
      const sheet = m[1] ? '$' + m[1].slice(0, -1) : '';
      out += `[${sheet}.${a}${b ? `:.${b}` : ''}]`;
    } else if (t === '{') {
      depth++;
      out += t;
    } else if (t === '}') {
      depth--;
      out += t;
    } else if (t === ',') out += ';';
    else if (t === ';') out += depth ? '|' : ';';
    else out += t.replace(/^(_xlfn\.)?(_xlws\.|_xlpm\.)?/, '');
  }
  return 'of:=' + out;
}
/** An Excel number format as OpenDocument styles. Returns {xml, kind} where kind is number, percentage, date or time. */
function odsFormat(code, name) {
  const parts = code
    .replace(/\[(?:\$-[^\]]*|Black|Blue|Cyan|Green|Magenta|Red|White|Yellow|Color\d+)\]/gi, '')
    .replace(/\[\$([^\]-]*)[^\]]*\]/g, (m, cur) => (cur ? `"${cur}"` : ''))
    .split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const text = v => (v ? `<number:text>${xesc(v)}</number:text>` : '');
  const one = (src, id, volatile, map = '') => {
    const tokens =
      src.match(
        /"[^"]*"|\\.|_.|\*.|\[h+\]|\[m+\]|\[s+\]|AM\/PM|A\/P|y+|m+|d+|h+|s+(?:\.0+)?|[#0?][#0?,]*(?:\.[#0?]*)?(?:E[+-]0+)?|General|@|%|[^]/gi,
      ) || [];
    const isDate = tokens.some(t => /^(y+|d+|h+|s+(\.0+)?|\[[hms]+\]|AM\/PM|A\/P)$/i.test(t));
    const date = tokens.some(t => /^(y+|d+)$/i.test(t)) || (isDate && !tokens.some(t => /^(\[?h|\[?s)/i.test(t)));
    let body = '';
    let kind = isDate ? (date ? 'date' : 'time') : 'number';
    let lit = '';
    let extra = '';
    const flush = () => {
      body += text(lit);
      lit = '';
    };
    tokens.forEach((t, i) => {
      const l = t.toLowerCase();
      const long = ' number:style="long"';
      if (/^"/.test(t)) {
        lit += t.slice(1, -1);
        return;
      }
      if (/^\\/.test(t)) {
        lit += t[1];
        return;
      }
      if (/^_/.test(t)) {
        lit += ' ';
        return;
      }
      if (/^\*/.test(t)) return;
      if (isDate) {
        const near = d => {
          for (let k = i + d; k >= 0 && k < tokens.length; k += d) if (/^\[?[ymdhs]/i.test(tokens[k])) return tokens[k].toLowerCase();
          return '';
        };
        const tag = (n, x = '') => {
          flush();
          body += `<number:${n}${x}/>`;
        };
        if (/^y/.test(l)) return tag('year', l.length > 2 ? long : '');
        if (/^d/.test(l)) return l.length > 2 ? tag('day-of-week', l.length > 3 ? long : '') : tag('day', l.length === 2 ? long : '');
        if (/^\[?h/.test(l)) {
          if (l[0] === '[') extra = ' number:truncate-on-overflow="false"';
          return tag('hours', l.length === 2 || l[0] === '[' ? long : '');
        }
        if (/^\[?s/.test(l)) {
          const dec = (/\.(0+)/.exec(l) || ['', ''])[1].length;
          return tag('seconds', (/ss/.test(l) ? long : '') + (dec ? ` number:decimal-places="${dec}"` : ''));
        }
        if (/^\[?m/.test(l)) {
          if (/^\[?h/.test(near(-1)) || /^\[?s/.test(near(1))) return tag('minutes', l.length > 1 ? long : '');
          return tag('month', (l.length > 2 ? ' number:textual="true"' : '') + (l.length === 2 || l.length > 3 ? long : ''));
        }
        if (/^a/.test(l) && l.includes('/')) return tag('am-pm');
      } else {
        if (l === 'general') {
          flush();
          body += '<number:number number:min-integer-digits="1"/>';
          return;
        }
        if (t === '%') {
          kind = 'percentage';
          lit += '%';
          return;
        }
        if (t === '@') {
          flush();
          body += '<number:text-content/>';
          kind = 'text';
          return;
        }
        if (/^[#0?]/.test(t)) {
          flush();
          const [num, exp] = t.split(/e/i);
          const [int, dec = ''] = num.split('.');
          const lead = (int.match(/0/g) || []).length;
          const a = ` number:decimal-places="${dec.length}" number:min-decimal-places="${(dec.match(/0/g) || []).length}" number:min-integer-digits="${lead}"`;
          body += exp
            ? `<number:scientific-number${a} number:min-exponent-digits="${exp.replace(/\D/g, '').length}"/>`
            : `<number:number${a}${/[#0?],[#0?]/.test(int) ? ' number:grouping="true"' : ''}/>`;
          return;
        }
      }
      lit += t;
    });
    flush();
    const tag = { date: 'date-style', time: 'time-style', percentage: 'percentage-style', text: 'text-style', number: 'number-style' }[
      kind
    ];
    return {
      kind,
      xml: `<number:${tag} style:name="${id}"${volatile ? ' style:volatile="true"' : ''}${extra}>${body}${map}</number:${tag}>`,
    };
  };
  const [pos, neg, zero] = parts;
  if (!neg || /[ydh]/i.test(pos.replace(/"[^"]*"/g, ''))) return one(pos, name);
  const a = one(pos, name + 'P0', true);
  const map = (c, n) => `<style:map style:condition="value()${c}" style:apply-style-name="${n}"/>`;
  if (!zero) {
    const b = one(neg, name, false, map('&gt;=0', name + 'P0'));
    return { kind: a.kind, xml: a.xml + b.xml };
  }
  const b = one(neg, name + 'P1', true);
  const c = one(zero, name, false, map('&gt;0', name + 'P0') + map('&lt;0', name + 'P1'));
  return { kind: a.kind, xml: a.xml + b.xml + c.xml };
}
/** A workbook as .ods, with formulas, formats, merged cells, links and hidden sheets. */
async function writeOds(book, { types = true } = {}) {
  const sheets = withinLimits(spreadsheetSheets(book, { types }));
  const D = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const N = 'urn:oasis:names:tc:opendocument:xmlns:';
  const NS =
    ['office', 'table', 'text', 'style'].map(n => `xmlns:${n}="${N}${n}:1.0"`).join(' ') +
    ` xmlns:fo="${N}xsl-fo-compatible:1.0" xmlns:number="${N}datastyle:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:of="${N}of:1.2"`;
  const auto = [];
  const formats = new Map();
  const cells = new Map();
  const widths = new Map();
  const filters = [];
  const fmtOf = z => {
    if (!formats.has(z)) {
      const id = `N${formats.size + 1}`;
      let f;
      try {
        f = odsFormat(z, id);
      } catch {
        f = {
          kind: 'number',
          xml: `<number:number-style style:name="${id}"><number:number number:min-integer-digits="1"/></number:number-style>`,
        };
      }
      auto.push(f.xml);
      formats.set(z, { id, ...f });
    }
    return formats.get(z);
  };
  const cellStyle = (z, look) => {
    if (!z && !look) return '';
    const key = `${z || ''}|${look}`;
    if (!cells.has(key)) cells.set(key, `ce${cells.size + 1}`);
    return ` table:style-name="${cells.get(key)}"`;
  };
  const para = v =>
    String(v)
      .split('\n')
      .map(
        l =>
          `<text:p>${xesc(xmlSafe(l))
            .replace(/ {2,}/g, m => ` <text:s text:c="${m.length - 1}"/>`)
            .replace(/\t/g, '<text:tab/>')}</text:p>`,
      )
      .join('');
  const quoted = n => (/^[A-Za-z_]\w*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
  const body = [];
  for (const s of sheets) {
    const cols = most(s.rows, r => r.length, 1);
    const covered = new Set();
    const span = new Map();
    const head = s.head && !book.native;
    for (const [r0, c0, r1, c1] of s.merges || []) {
      span.set(`${r0},${c0}`, ` table:number-columns-spanned="${c1 - c0 + 1}" table:number-rows-spanned="${r1 - r0 + 1}"`);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) covered.add(`${r},${c}`);
    }
    const out = [];
    for (let c = 0; c < cols; c++) {
      const w = (s.colw[c] || 10).toFixed(1);
      if (!widths.has(w)) widths.set(w, `co${widths.size + 1}`);
      out.push(`<table:table-column table:style-name="${widths.get(w)}"/>`);
    }
    for (let r = 0; r < s.rows.length; r++) {
      const src = s.rows[r];
      let line = '';
      let gap = 0;
      const fill = () => {
        if (gap) line += `<table:table-cell${gap > 1 ? ` table:number-columns-repeated="${gap}"` : ''}/>`;
        gap = 0;
      };
      for (let c = 0; c < Math.max(src.length, 1); c++) {
        let v = src[c];
        if (typeof v === 'string' && s.raw?.[r]?.[c] !== undefined) v = dateFromSerial(s.raw[r][c]);
        const f = s.fx?.[r]?.[c];
        const at = `${r},${c}`;
        const sp = span.get(at) || '';
        if (covered.has(at)) {
          fill();
          line += '<table:covered-table-cell/>';
          continue;
        }
        if (v === Infinity || v === -Infinity) v = String(v);
        if ((v === null || v === undefined || v === '') && !f && !sp) {
          gap++;
          continue;
        }
        fill();
        const isHead = head && r === 0;
        const link = s.links?.[at];
        let z = s.fmt?.[r]?.[c];
        let val = '';
        if (z === 'General') z = null;
        if (/^m\/d\/yy/.test(z || '')) z = /h/.test(z) ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
        if (v instanceof Date) {
          z ||= hasTime(v) ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
          const k = fmtOf(z).kind;
          const days = serialFromDate(v);
          val =
            k === 'time'
              ? ` office:value-type="time" office:time-value="PT${String(Math.floor(days * 24 + 1e-7)).padStart(2, '0')}H${String(v.getUTCMinutes()).padStart(2, '0')}M${String(v.getUTCSeconds()).padStart(2, '0')}S"`
              : ` office:value-type="date" office:date-value="${v.toISOString().slice(0, hasTime(v) ? 19 : 10)}"`;
        } else if (typeof v === 'number') {
          if (Number.isNaN(v)) {
            line += '<table:table-cell/>';
            continue;
          }
          val =
            z && fmtOf(z).kind === 'percentage'
              ? ` office:value-type="percentage" office:value="${v}"`
              : ` office:value-type="float" office:value="${v}"`;
        } else if (typeof v === 'boolean') {
          val = ` office:value-type="boolean" office:boolean-value="${v}"`;
          z = null;
        } else if (v === null || v === undefined) {
          if (z) fmtOf(z);
        } else {
          val = ' office:value-type="string"';
          z = null;
        }
        const shown = v === null || v === undefined ? '' : para(showCell(s, r, c));
        line += `<table:table-cell${cellStyle(z, isHead ? 'h' : link ? 'l' : typeof v === 'string' && v.includes('\n') ? 'w' : '')}${f ? ` table:formula="${xesc(odsFormula(f))}"` : ''}${val}${sp}>${link ? shown.replace(/<text:p>([^]*?)<\/text:p>/, (m, t) => `<text:p><text:a xlink:type="simple" xlink:href="${xesc(link)}">${t}</text:a></text:p>`) : shown}</table:table-cell>`;
      }
      if (gap && !line) line = '<table:table-cell/>';
      out.push(`<table:table-row table:style-name="ro1">${line}</table:table-row>`);
      if (r % 2000 === 1999) await maybeBreathe();
    }
    if (!s.rows.length) out.push('<table:table-row><table:table-cell/></table:table-row>');
    if (head && s.rows.length > 3 && cols > 1)
      filters.push(
        `<table:database-range table:name="__Anonymous_Sheet_DB__${body.length}" table:target-range-address="${xesc(`${quoted(s.name)}.A1:${quoted(s.name)}.${colName(cols - 1)}${s.rows.length}`)}" table:display-filter-buttons="true"/>`,
      );
    body.push({
      s,
      head,
      xml: `<table:table table:name="${xesc(s.name)}" table:style-name="${s.hide ? 'ta2' : 'ta1'}">${out.join('')}</table:table>`,
    });
  }
  const look = {
    h: '<style:table-cell-properties fo:background-color="#e9edf3" fo:border-bottom="0.5pt solid #b8bec8"/><style:text-properties fo:font-weight="bold"/>',
    l: '<style:text-properties fo:color="#0b57d0" style:text-underline-style="solid"/>',
    w: '<style:table-cell-properties fo:wrap-option="wrap"/>',
    '': '',
  };
  const styles =
    [...widths]
      .map(
        ([w, id]) =>
          `<style:style style:name="${id}" style:family="table-column"><style:table-column-properties style:column-width="${(w * 0.19).toFixed(2)}cm"/></style:style>`,
      )
      .join('') +
    '<style:style style:name="ro1" style:family="table-row"><style:table-row-properties style:use-optimal-row-height="true"/></style:style><style:style style:name="ta1" style:family="table"><style:table-properties table:display="true"/></style:style><style:style style:name="ta2" style:family="table"><style:table-properties table:display="false"/></style:style>' +
    auto.join('') +
    [...cells]
      .map(([k, id]) => {
        const cut = k.lastIndexOf('|');
        const z = k.slice(0, cut);
        return `<style:style style:name="${id}" style:family="table-cell" style:parent-style-name="Default"${z ? ` style:data-style-name="${formats.get(z).id}"` : ''}>${look[k.slice(cut + 1)]}</style:style>`;
      })
      .join('');
  const names = (book.names || [])
    .filter(d => /!/.test(d.ref))
    .map(d => {
      const m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(d.ref);
      if (!m) return '';
      const sh = '$' + quoted((m[1] || m[2]).replace(/''/g, "'"));
      const [a, b] = m[3].split(':');
      return `<table:named-range table:name="${xesc(d.name)}" table:base-cell-address="${xesc(`${sh}.$A$1`)}" table:cell-range-address="${xesc(`${sh}.${a}${b ? `:.${b}` : ''}`)}"/>`;
    })
    .join('');
  const item = (n, t, v) => `<config:config-item config:name="${n}" config:type="${t}">${v}</config:config-item>`;
  const views = body
    .filter(b => b.head && b.s.rows.length > 2)
    .map(
      b =>
        `<config:config-item-map-entry config:name="${xesc(b.s.name)}">${item('VerticalSplitMode', 'short', 2)}${item('VerticalSplitPosition', 'int', 1)}${item('ActiveSplitRange', 'short', 2)}${item('PositionTop', 'int', 0)}${item('PositionBottom', 'int', 1)}</config:config-item-map-entry>`,
    )
    .join('');
  const m = book.meta || {};
  const parts = ['content.xml', 'styles.xml', 'meta.xml', 'settings.xml'];
  const type = 'application/vnd.oasis.opendocument.spreadsheet';
  return zipFiles(
    {
      mimetype: type,
      'META-INF/manifest.xml': `${D}<manifest:manifest xmlns:manifest="${N}manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${type}"/>${parts.map(f => `<manifest:file-entry manifest:full-path="${f}" manifest:media-type="text/xml"/>`).join('')}</manifest:manifest>`,
      'content.xml': `${D}<office:document-content ${NS} office:version="1.3"><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet>${body.map(b => b.xml).join('')}${names ? `<table:named-expressions>${names}</table:named-expressions>` : ''}${filters.length ? `<table:database-ranges>${filters.join('')}</table:database-ranges>` : ''}</office:spreadsheet></office:body></office:document-content>`,
      'styles.xml': `${D}<office:document-styles ${NS} office:version="1.3"><office:styles><style:default-style style:family="table-cell"><style:text-properties fo:font-family="Calibri, Carlito, Arial, sans-serif" fo:font-size="11pt"/></style:default-style><style:style style:name="Default" style:family="table-cell"/></office:styles></office:document-styles>`,
      'meta.xml': `${D}<office:document-meta xmlns:office="${N}office:1.0" xmlns:meta="${N}meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3"><office:meta><meta:generator>Interchange</meta:generator>${m.title ? `<dc:title>${xesc(m.title)}</dc:title>` : ''}${m.author ? `<dc:creator>${xesc(m.author)}</dc:creator>` : ''}</office:meta></office:document-meta>`,
      'settings.xml': `${D}<office:document-settings xmlns:office="${N}office:1.0" xmlns:config="${N}config:1.0" xmlns:ooo="http://openoffice.org/2004/office" office:version="1.3"><office:settings>${views ? `<config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry>${item('ViewId', 'string', 'view1')}<config:config-item-map-named config:name="Tables">${views}</config:config-item-map-named></config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set>` : ''}</office:settings></office:document-settings>`,
    },
    { storeFirst: 'mimetype' },
  );
}
