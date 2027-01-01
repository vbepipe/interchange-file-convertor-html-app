/**
 * @file Writer: Word
 *
 * Writes .docx with real styles, lists, footnotes and formulas. Also prepares pictures, column widths and page sizes for the other
 * writers.
 */

/**
 * Makes sure each picture is in a format the target can hold, cropped as the
 * source showed it, and no larger than needed. Works on a copy of the nodes.
 */
async function preparePictures(
  doc,
  { allow = ['image/png', 'image/jpeg'], max = 2200, jpegOnly = false, links = false, diagrams = true } = {},
) {
  if (diagrams) doc = withDrawings(doc);
  const swap = new Map();
  const list = docImages(doc);
  let lost = 0;
  for (const n of list) {
    if (!n.bytes || swap.has(n)) continue;
    const okType = allow.includes(n.mime) && !jpegOnly;
    const s = imageSize(n.bytes, n.mime);
    const huge = s && Math.max(s.w, s.h) > max * 1.4;
    if (okType && !n.crop && !huge && !(n.mime === 'image/jpeg' && (jpegInfo(n.bytes)?.orientation || 1) > 1)) {
      swap.set(n, n);
      continue;
    }
    try {
      let c = await toCanvas(
        n.bytes,
        n.mime,
        n.mime === 'image/svg+xml' ? { scale: clamp((2.5 * (n.w || 300)) / (s?.w || 300), 1, 6), max } : {},
      );
      if (n.crop) {
        const { l, t, r, b } = n.crop;
        const w = c.width * (1 - l - r);
        const h = c.height * (1 - t - b);
        const d = makeCanvas(w, h);
        d.getContext('2d').drawImage(c, c.width * l, c.height * t, w, h, 0, 0, w, h);
        c = d;
      }
      const e = await encodePicture(c, max);
      swap.set(n, { ...n, ...e, crop: undefined });
    } catch {
      swap.set(n, null);
      lost++;
    }
    await maybeBreathe();
  }
  // a picture that is only an address becomes a line of text that leads to it, except where the format can point to pictures itself
  const absent = n =>
    links && !n.broken
      ? n
      : /^https?:/i.test(n.url || '')
        ? run(`Picture: ${n.alt || /^https?:\/*([^/?#]*)/i.exec(n.url)[1] || n.url}`, { i: true, link: n.url })
        : run(`[Picture: ${n.alt || 'not found'}]`, { i: true });
  const fix = blocks =>
    blocks.map(b => {
      if (b.c) {
        if (!b.c.some(n => n.t === 'img')) return b;
        return {
          ...b,
          c: b.c.map(n =>
            n.t !== 'img' ? n : !n.bytes ? absent(n) : swap.get(n) || run(`[Picture: ${n.alt || 'could not be converted'}]`, { i: true }),
          ),
        };
      }
      if (b.t === 'list') return { ...b, items: b.items.map(i => ({ ...i, blocks: fix(i.blocks) })) };
      if (b.t === 'quote') return { ...b, blocks: fix(b.blocks) };
      if (b.t === 'table') return { ...b, rows: b.rows.map(r => r.map(c => ({ ...c, blocks: fix(c.blocks) }))) };
      return b;
    });
  const out = { ...doc, blocks: fix(doc.blocks), notes: Object.fromEntries(Object.entries(doc.notes || {}).map(([k, b]) => [k, fix(b)])) };
  out.lostPictures = lost;
  return out;
}
/** True when a text runs from right to left, judged by its first letter. */
const isRtl = s => {
  const m = /[\u0591-\u07ff\ufb1d-\ufdfd\ufe70-\ufefc]|[A-Za-z\u00c0-\u024f\u0370-\u052f\u0900-\u0dff\u3040-\u9fff\uac00-\ud7a3]/.exec(s);
  return !!m && /[\u0591-\u07ff\ufb1d-\ufdfd\ufe70-\ufefc]/.test(m[0]);
};
/** Relative column widths from what the cells hold: long text gets more room, numbers just enough. */
function columnWeights(t, cols, grid) {
  if (t.widths?.length === cols && t.widths.every(w => w > 0)) return t.widths.map(w => w / sum(t.widths));
  const w = Array(cols).fill(3);
  const rows = grid.length > 400 ? grid.filter((_, i) => i < 200 || i % Math.ceil(grid.length / 200) === 0) : grid;
  for (const g of rows)
    g.forEach((s, c) => {
      if (!s.first || s.empty || (s.cell.span || 1) > 1) return;
      const text = blocksText(s.cell.blocks, '\n');
      const longest = Math.max(0, ...text.split('\n').map(l => wide(l)));
      const word = Math.max(0, ...text.split(/\s+/).map(q => wide(q)));
      w[c] = Math.max(w[c], Math.min(longest, 46) + 1.5, Math.min(word, 28) + 1.5);
    });
  const total = sum(w);
  return w.map(x => x / total);
}
/**
 * Cuts tables with more than `max` columns into several, each starting with the first column again. Word cannot even open a file with
 * a table of more than 63 columns.
 */
function splitWideTables(doc, max, app, note) {
  let count = 0;
  const cut = t => {
    const { grid, cols } = tableGrid(t);
    if (cols <= max) return [t];
    count++;
    const out = [];
    for (let from = 1; from < cols; from += max - 1) {
      const to = Math.min(cols, from + max - 1);
      const pick = [0, ...Array.from({ length: to - from }, (_, i) => from + i)];
      if (out.length) out.push(para([run(`Columns ${from + 1} to ${to}`, { i: true })]));
      const rows = grid.map(row => pick.map(c => (row[c].first && !row[c].empty ? { ...row[c].cell, span: 1, rspan: 1 } : { blocks: [] })));
      out.push({ ...t, rows, align: t.align && pick.map(c => t.align[c]), widths: undefined, caption: out.length ? undefined : t.caption });
    }
    return out;
  };
  const each = blocks =>
    blocks.flatMap(b => {
      if (b.t === 'quote') return [{ ...b, blocks: each(b.blocks) }];
      if (b.t === 'list') return [{ ...b, items: b.items.map(it => ({ ...it, blocks: each(it.blocks) })) }];
      if (b.t !== 'table') return [b];
      return cut({ ...b, rows: b.rows.map(row => row.map(cell => ({ ...cell, blocks: each(cell.blocks) }))) });
    });
  const split = { ...doc, blocks: each(doc.blocks) };
  if (!count) return doc;
  note?.(
    `${plural(count, 'table')} had more than ${max} columns, which is the most ${app} allows. The other columns follow in a table below.`,
  );
  return split;
}
/** Paper sizes in points. */
const pageSizes = { A4: [595.28, 841.89], Letter: [612, 792], Legal: [612, 1008], A3: [841.89, 1190.55], A5: [419.53, 595.28] };
/** The first line of every XML part. */
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** The current time, as Office files store it. */
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
/** Title, author and dates, as every Office file stores them. */
const coreProps = meta =>
  `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xesc(meta.title || '')}</dc:title><dc:subject>${xesc(meta.subject || '')}</dc:subject><dc:creator>${xesc(meta.author || '')}</dc:creator><cp:keywords>${xesc(meta.keywords || '')}</cp:keywords><dc:description>${xesc(meta.description || '')}</dc:description><dcterms:created xsi:type="dcterms:W3CDTF">${nowIso()}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso()}</dcterms:modified></cp:coreProperties>`;

/* ---------- Word (.docx) ---------- */

/** A document as Word: real styles, numbering, tables, footnotes, links and editable formulas. */
async function writeDocx(doc, { page = 'auto', orientation = 'auto', font = 'auto', numbers = false } = {}) {
  doc = await preparePictures(doc, { allow: ['image/png', 'image/jpeg', 'image/gif'] });
  const mathml = hasMath(doc) ? await mathEngine() : null;
  const serif = font === 'serif' || (font === 'auto' && doc.typo?.serif);
  const body = serif ? 'Cambria' : 'Calibri';
  // page: the source's own size when it is an ordinary sheet, otherwise the chosen one
  let [pw, ph] =
    pageSizes[page] ||
    (doc.page && !doc.page.slide && doc.page.w > 280 && doc.page.w < 1300 ? [doc.page.w, doc.page.h] : pageSizes[localPage()]);
  let mg = page === 'auto' && doc.page?.margin ? doc.page.margin : { t: 72, r: 72, b: 72, l: 72 };
  mg = { t: clamp(mg.t, 28, 144), r: clamp(mg.r, 28, 144), b: clamp(mg.b, 28, 144), l: clamp(mg.l, 28, 144) };
  const wideTable = doc.fromBook && doc.blocks.some(b => b.t === 'table' && tableGrid(b).cols > 6);
  if (orientation === 'landscape' || (orientation === 'auto' && wideTable)) {
    if (pw < ph) [pw, ph] = [ph, pw];
    if (wideTable) mg = { t: 48, r: 48, b: 48, l: 48 };
  } else if (orientation === 'portrait' && pw > ph) [pw, ph] = [ph, pw];
  const full = Math.round((pw - mg.l - mg.r) * 20);
  const maxH = (ph - mg.t - mg.b) * 0.92;

  const rels = [];
  const media = {};
  const seen = new Map();
  const relOf = new Map();
  const noteRels = [];
  let ids = 0;
  let marks = 0;
  let inNote = false;
  const addRel = (list, type, target, external) => {
    const key = type + target + (list === noteRels ? 'n' : '');
    if (relOf.has(key)) return relOf.get(key);
    const id = `rId${list.length + 1}`;
    list.push(
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${xesc(target)}"${external ? ' TargetMode="External"' : ''}/>`,
    );
    relOf.set(key, id);
    return id;
  };
  for (const t of ['styles', 'numbering', 'settings', 'fontTable']) addRel(rels, t, `${t}.xml`);
  const at = anchorsOf(doc);
  const notes = noteOrder(doc);
  const bookmark = new Map();
  const markName = s => {
    if (!bookmark.has(s)) bookmark.set(s, `_${s.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 32)}_${bookmark.size + 1}`);
    return bookmark.get(s);
  };

  // numbering: one definition per numbering style, one instance per list so each starts where it should
  const styles = ['decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'];
  const FMT = {
    decimal: 'decimal',
    'lower-alpha': 'lowerLetter',
    'upper-alpha': 'upperLetter',
    'lower-roman': 'lowerRoman',
    'upper-roman': 'upperRoman',
  };
  const nums = ['<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'];
  const lvl = (i, fmt, text, font2) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + i * 360}" w:hanging="360"/></w:pPr>${font2 ? `<w:rPr><w:rFonts w:ascii="${font2}" w:hAnsi="${font2}" w:cs="${font2}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`;
  const bullets = [
    ['\uf0b7', 'Symbol'],
    ['o', 'Courier New'],
    ['\uf0a7', 'Wingdings'],
  ];
  const abstracts = [
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => lvl(i, 'bullet', bullets[i % 3][0], bullets[i % 3][1])).join('')}</w:abstractNum>`,
    ...styles.map(
      (s, k) =>
        `<w:abstractNum w:abstractNumId="${k + 1}"><w:multiLevelType w:val="multilevel"/>${Array.from({ length: 9 }, (_, i) => lvl(i, FMT[s], `%${i + 1}.`)).join('')}</w:abstractNum>`,
    ),
  ];
  const numFor = (l, depth) => {
    if (!l.ordered) return 1;
    const style = l.style || ['decimal', 'lower-alpha', 'lower-roman'][depth % 3];
    const id = nums.length + 1;
    nums.push(
      `<w:num w:numId="${id}"><w:abstractNumId w:val="${styles.indexOf(style) + 1 || 1}"/><w:lvlOverride w:ilvl="${depth}"><w:startOverride w:val="${l.start || 1}"/></w:lvlOverride></w:num>`,
    );
    return id;
  };

  const rpr = (r, extra = '') => {
    const o = [];
    if (r.link) o.push('<w:rStyle w:val="Hyperlink"/>');
    else if (r.code) o.push('<w:rStyle w:val="CodeChar"/>');
    if (extra.includes('mono')) o.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
    if (r.b) o.push('<w:b/><w:bCs/>');
    if (r.i) o.push('<w:i/><w:iCs/>');
    if (r.s) o.push('<w:strike/>');
    if (r.color && !r.link) o.push(`<w:color w:val="${r.color.slice(1)}"/>`);
    if (r.size) o.push(`<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>`);
    if (r.u) o.push('<w:u w:val="single"/>');
    if (r.hl) o.push(`<w:shd w:val="clear" w:color="auto" w:fill="${(typeof r.hl === 'string' ? r.hl : '#fff2a8').slice(1)}"/>`);
    if (r.sup || r.sub) o.push(`<w:vertAlign w:val="${r.sup ? 'superscript' : 'subscript'}"/>`);
    if (extra.includes('rtl')) o.push('<w:rtl/>');
    return o.length ? `<w:rPr>${o.join('')}</w:rPr>` : '';
  };
  const textRun = (r, extra) => {
    const v = r.v.replace(/\u200b/g, '');
    if (!v) return '';
    const parts = v.split(/([\t\u2011])/).filter(Boolean);
    return `<w:r>${rpr(r, extra)}${parts.map(p => (p === '\t' ? '<w:tab/>' : p === '\u2011' ? '<w:noBreakHyphen/>' : `<w:t xml:space="preserve">${xesc(p)}</w:t>`)).join('')}</w:r>`;
  };
  const picture = (n, width) => {
    if (!n.bytes) return `<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">[Picture: ${xesc(n.alt || n.url || '')}]</w:t></w:r>`;
    const key = hash32(n.bytes);
    if (!seen.has(key)) {
      const name = `media/image${seen.size + 1}.${MIME_EXT[n.mime] === 'jpg' ? 'jpeg' : MIME_EXT[n.mime]}`;
      media['word/' + name] = n.bytes;
      seen.set(key, name);
    }
    let w = (n.w || 300) * 0.75;
    let h = (n.h || 200) * 0.75;
    const k = Math.min(1, width / 20 / w, maxH / h);
    w *= k;
    h *= k;
    const cx = Math.max(1, Math.round(w * 12700));
    const cy = Math.max(1, Math.round(h * 12700));
    const rid = addRel(inNote ? noteRels : rels, 'image', seen.get(key));
    const id = ++ids;
    const link =
      n.link && /^(https?|mailto):/i.test(n.link)
        ? `<a:hlinkClick xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" r:id="${addRel(inNote ? noteRels : rels, 'hyperlink', n.link, true)}"/>`
        : '';
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Picture ${id}" descr="${xesc(n.alt || '')}">${link}</wp:docPr><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const formula = (tex, display) => {
    const m = mathml?.(tex, display);
    const o = m && mathmlToOmml(m);
    return o || textRun(run(texToText(tex), { i: true }), '');
  };
  const inlines = (c, { width = full, extra = '' } = {}) => {
    let out = '';
    let i = 0;
    const one = n =>
      n.t === 'text'
        ? textRun(n, extra)
        : n.t === 'br'
          ? '<w:r><w:br/></w:r>'
          : n.t === 'img'
            ? picture(n, width)
            : n.t === 'math'
              ? formula(n.tex, false)
              : n.t === 'note' && notes.no(n.id)
                ? `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${notes.no(n.id)}"/></w:r>`
                : '';
    while (i < c.length) {
      const n = c[i];
      if (n.t === 'text' && n.link) {
        let j = i;
        let s = '';
        while (j < c.length && c[j].link === n.link && c[j].t === 'text') s += one(c[j++]);
        const to = at.find(n.link);
        if (to) out += `<w:hyperlink w:anchor="${xesc(markName(to))}" w:history="1">${s}</w:hyperlink>`;
        else if (/^(https?|mailto|tel|ftp|file):/i.test(n.link))
          out += `<w:hyperlink r:id="${addRel(inNote ? noteRels : rels, 'hyperlink', n.link.replace(/\s/g, '%20'), true)}" w:history="1">${s}</w:hyperlink>`;
        else out += s.replace(/<w:rStyle w:val="Hyperlink"\/>/g, '');
        i = j;
      } else {
        out += one(n);
        i++;
      }
    }
    return out;
  };
  let pending = false;
  const P = (c, o = {}) => {
    const text = plain(c);
    const rtl = isRtl(text);
    const p = [];
    if (o.style) p.push(`<w:pStyle w:val="${o.style}"/>`);
    if (o.keepNext) p.push('<w:keepNext/>');
    if (pending && !o.cell) {
      p.push('<w:pageBreakBefore/>');
      pending = false;
    }
    if (o.num) p.push(`<w:numPr><w:ilvl w:val="${o.num[1]}"/><w:numId w:val="${o.num[0]}"/></w:numPr>`);
    if (o.border) p.push(o.border);
    if (rtl) p.push('<w:bidi/>');
    if (o.spacing) p.push(o.spacing);
    if (o.ind) p.push(`<w:ind w:left="${o.ind[0]}"${o.ind[1] ? ` w:hanging="${o.ind[1]}"` : ''}/>`);
    if (o.tight) p.push('<w:contextualSpacing/>');
    const al = { center: 'center', right: rtl ? 'left' : 'right', justify: 'both' }[o.align];
    if (al) p.push(`<w:jc w:val="${al}"/>`);
    const id = o.slug ? `<w:bookmarkStart w:id="${++marks}" w:name="${xesc(markName(o.slug))}"/>` : '';
    const end = o.slug ? `<w:bookmarkEnd w:id="${marks}"/>` : '';
    return `<w:p>${p.length ? `<w:pPr>${p.join('')}</w:pPr>` : ''}${id}${o.lead || ''}${inlines(c, { width: o.width || full, extra: rtl ? 'rtl' : '' })}${end}</w:p>`;
  };
  const checkbox = on =>
    `<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="${on ? 1 : 0}"/><w14:checkedState w14:val="2612" w14:font="MS Gothic"/><w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:rPr><w:rFonts w:ascii="MS Gothic" w:eastAsia="MS Gothic" w:hAnsi="MS Gothic" w:hint="eastAsia"/></w:rPr><w:t>${on ? '☒' : '☐'}</w:t></w:r></w:sdtContent></w:sdt><w:r><w:tab/></w:r>`;
  const list = (l, depth, cx) => {
    const d = Math.min(depth, 8);
    const num = numFor(l, d);
    const left = 720 + d * 360;
    return l.items
      .map(it =>
        it.blocks
          .map((b, i) => {
            if (b.t === 'list') return list(b, depth + 1, cx);
            if (i === 0 && b.c)
              return it.checked !== undefined
                ? P(b.c, { ...cx, style: 'ListParagraph', ind: [left, 360], lead: checkbox(it.checked), tight: true })
                : P(b.c, { ...cx, style: 'ListParagraph', num: [num, d], tight: true });
            return blocks([b], { ...cx, left, style: b.t === 'p' ? 'ListParagraph' : undefined });
          })
          .join(''),
      )
      .join('');
  };
  const table = (t, cx) => {
    const { grid, cols } = tableGrid(t);
    const width = (cx.width || full) - (cx.left || 0);
    const w = columnWeights(t, cols, grid).map(x => Math.max(200, Math.round(x * width)));
    w[w.length - 1] = Math.max(200, w[w.length - 1] + width - sum(w)); // many columns can take more room than the page has
    const small = cols > 8 ? 16 : cols > 6 ? 18 : 0;
    const head2 = pending ? P([], { spacing: '<w:spacing w:after="0" w:line="20" w:lineRule="exact"/>' }) : '';
    const rows = grid
      .map((g, r) => {
        let cells = '';
        for (let c = 0; c < cols; c++) {
          const s = g[c];
          const cell = s.cell;
          const span = Math.max(1, cell.span || 1);
          if (!s.empty && s.c !== c) continue;
          const tw = sum(w.slice(c, c + (s.empty ? 1 : span)));
          const isHead = r < t.head || (t.keyed && c === 0) || cell.th;
          const bg = cell.bg || (r < t.head ? '#e9edf3' : null);
          const cont = !s.empty && s.r !== r;
          const inner =
            cont || s.empty
              ? '<w:p><w:pPr><w:pStyle w:val="TableText"/></w:pPr></w:p>'
              : (() => {
                  const x = blocks(
                    cell.blocks
                      .map(b => (isHead && b.c ? { ...b, c: b.c.map(n => (n.t === 'text' ? { ...n, b: true } : n)) } : b))
                      .map(b =>
                        small && b.c ? { ...b, c: b.c.map(n => (n.t === 'text' && !n.size ? { ...n, size: small / 2 } : n)) } : b,
                      ),
                    { cell: true, width: tw - 216, align: cell.align || t.align?.[c] },
                  );
                  return x && !/<\/w:tbl>$/.test(x) ? x : x + '<w:p><w:pPr><w:pStyle w:val="TableText"/></w:pPr></w:p>';
                })();
          cells += `<w:tc><w:tcPr><w:tcW w:w="${tw}" w:type="dxa"/>${span > 1 && !s.empty ? `<w:gridSpan w:val="${span}"/>` : ''}${!s.empty && (cell.rspan || 1) > 1 ? `<w:vMerge${cont ? '' : ' w:val="restart"'}/>` : ''}${bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${bg.slice(1)}"/>` : ''}</w:tcPr>${inner}</w:tc>`;
        }
        return `<w:tr><w:trPr><w:cantSplit/>${r < t.head ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
      })
      .join('');
    const cap = t.caption ? P([run(t.caption)], { ...cx, style: 'Caption', keepNext: true }) : '';
    return `${head2}${cap}<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${sum(w)}" w:type="dxa"/>${cx.left ? `<w:tblInd w:w="${cx.left}" w:type="dxa"/>` : ''}<w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="${t.head ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>${cx.cell ? '' : '<w:p><w:pPr><w:spacing w:after="60" w:line="120" w:lineRule="exact"/></w:pPr></w:p>'}`;
  };
  const blocks = (l, cx = {}) =>
    l
      .map((b, i) => {
        const ind = cx.left ? { ind: [cx.left] } : {};
        const width = (cx.width || full) - (cx.left || 0);
        switch (b.t) {
          case 'h':
            return P(b.c, {
              ...cx,
              ...ind,
              width,
              style: b.title && !cx.cell ? 'Title' : `Heading${b.level}`,
              align: b.align,
              slug: b.slug,
            });
          case 'p': {
            const next = l[i + 1];
            return P(b.c, {
              ...cx,
              ...ind,
              width,
              style: cx.cell ? 'TableText' : cx.quote ? 'Quote' : b.caption ? 'Caption' : b.subtitle ? 'Subtitle' : cx.style,
              align: b.align || cx.align,
              slug: b.ids ? b.slug : null,
              keepNext: b.c.length === 1 && b.c[0].t === 'img' && next?.caption,
            });
          }
          case 'list':
            return list(b, cx.depth || 0, { ...cx, width });
          case 'table':
            return table(b, cx);
          case 'code':
            return `<w:p><w:pPr><w:pStyle w:val="Code"/>${pending && !cx.cell ? ((pending = false), '<w:pageBreakBefore/>') : ''}${cx.left ? `<w:ind w:left="${cx.left}"/>` : ''}</w:pPr>${codeLines(
              b,
            )
              .map(
                (l, k) =>
                  (k ? '<w:r><w:br/></w:r>' : '') +
                  l
                    .map(
                      r =>
                        `<w:r>${r.color ? `<w:rPr><w:color w:val="${r.color.slice(1)}"/></w:rPr>` : ''}<w:t xml:space="preserve">${xesc(r.v)}</w:t></w:r>`,
                    )
                    .join(''),
              )
              .join('')}</w:p>`;
          case 'quote':
            return blocks(b.blocks, {
              ...cx,
              quote: true,
              left: b.blocks.some(x => x.t !== 'p') ? (cx.left || 0) + 360 : cx.left,
              ...(CALLS[b.call]
                ? { border: `<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="${CALLS[b.call].color.slice(1)}"/></w:pBdr>` }
                : {}),
            });
          case 'hr':
            return P([], {
              border: '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="B8BEC8"/></w:pBdr>',
              spacing: '<w:spacing w:before="120" w:after="240"/>',
            });
          case 'page':
            if (doc.fromBook || doc.slides || !b.soft || doc.book) pending = true;
            return '';
          case 'math': {
            const m = mathml?.(b.tex, true);
            const o = m && mathmlToOmml(m);
            return o ? `<w:p><m:oMathPara>${o}</m:oMathPara></w:p>` : P([run(texToText(b.tex), { i: true })], { align: 'center' });
          }
          default:
            return '';
        }
      })
      .join('');
  const main = blocks(doc.blocks);
  inNote = true;
  const foot = notes.order
    .map((id, i) => {
      const b = doc.notes[id];
      const mark =
        '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>';
      let x = blocks(b.length ? b : [para('')], { style: 'FootnoteText' });
      x = /^<w:p>(<w:pPr>.*?<\/w:pPr>)?/.test(x) ? x.replace(/^<w:p>(<w:pPr>.*?<\/w:pPr>)?/, m => m + mark) : `<w:p>${mark}</w:p>${x}`;
      return `<w:footnote w:id="${i + 1}">${x}</w:footnote>`;
    })
    .join('');
  inNote = false;
  if (foot) addRel(rels, 'footnotes', 'footnotes.xml');
  const footer = numbers ? addRel(rels, 'footer', 'footer1.xml') : null;
  const NS =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14"';
  const sect = `<w:sectPr>${footer ? `<w:footerReference w:type="default" r:id="${footer}"/>` : ''}<w:pgSz w:w="${Math.round(pw * 20)}" w:h="${Math.round(ph * 20)}"${pw > ph ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${Math.round(mg.t * 20)}" w:right="${Math.round(mg.r * 20)}" w:bottom="${Math.round(mg.b * 20)}" w:left="${Math.round(mg.l * 20)}" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>`;
  const lang =
    {
      en: 'en-US',
      de: 'de-DE',
      fr: 'fr-FR',
      es: 'es-ES',
      it: 'it-IT',
      pt: 'pt-BR',
      nl: 'nl-NL',
      pl: 'pl-PL',
      ru: 'ru-RU',
      ja: 'ja-JP',
      zh: 'zh-CN',
      ko: 'ko-KR',
      ar: 'ar-SA',
      he: 'he-IL',
      hi: 'hi-IN',
      tr: 'tr-TR',
      sv: 'sv-SE',
    }[(doc.meta?.lang || 'en').slice(0, 2)] || 'en-US';
  const st = (id, name, type, inner, more = '') =>
    `<w:style w:type="${type}" w:styleId="${id}"${more}><w:name w:val="${name}"/>${inner}</w:style>`;
  const fonts = f => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`;
  const base = Math.round(clamp(doc.typo?.size && !doc.slides ? Math.round(doc.typo.size * 2) / 2 : 11, 9, 13) * 2);
  const hs = [
    [36, 360, 120],
    [28, 320, 100],
    [24, 280, 80],
    [22, 240, 60],
    [22, 220, 60],
    [22, 200, 60],
  ]
    .map(([s, a, b], i) =>
      st(
        `Heading${i + 1}`,
        `heading ${i + 1}`,
        'paragraph',
        `<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${a}" w:after="${b}" w:line="252" w:lineRule="auto"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/><w:bCs/>${i > 3 ? '<w:i/><w:iCs/>' : ''}<w:sz w:val="${Math.max(s, base)}"/><w:szCs w:val="${Math.max(s, base)}"/></w:rPr>`,
      ),
    )
    .join('');
  const stylesXml =
    `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${fonts(body)}<w:sz w:val="${base}"/><w:szCs w:val="${base}"/><w:lang w:val="${lang}" w:eastAsia="${/^(ja|zh|ko)/.test(lang) ? lang : 'ja-JP'}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="271" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    st('Normal', 'Normal', 'paragraph', '<w:qFormat/>', ' w:default="1"') +
    st('DefaultParagraphFont', 'Default Paragraph Font', 'character', '<w:uiPriority w:val="1"/><w:semiHidden/>', ' w:default="1"') +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    hs +
    st(
      'Title',
      'Title',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="10"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="160" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="48"/><w:szCs w:val="48"/></w:rPr>',
    ) +
    st(
      'Subtitle',
      'Subtitle',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="11"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:color w:val="555B66"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>',
    ) +
    st(
      'ListParagraph',
      'List Paragraph',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:ind w:left="720"/><w:contextualSpacing/></w:pPr>',
    ) +
    st(
      'Quote',
      'Quote',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:uiPriority w:val="29"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="C5CAD3"/></w:pBdr><w:ind w:left="360" w:right="360"/></w:pPr><w:rPr><w:color w:val="454B55"/></w:rPr>',
    ) +
    st(
      'Code',
      'Code',
      'paragraph',
      `<w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="F1F3F6"/><w:left w:val="single" w:sz="4" w:space="4" w:color="F1F3F6"/><w:bottom w:val="single" w:sz="4" w:space="4" w:color="F1F3F6"/><w:right w:val="single" w:sz="4" w:space="4" w:color="F1F3F6"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F1F3F6"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:noProof/>${''}<w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>`.replace(
        '<w:rPr><w:noProof/>',
        `<w:rPr>${fonts('Consolas')}<w:noProof/>`,
      ),
    ) +
    st(
      'CodeChar',
      'Code Char',
      'character',
      `<w:uiPriority w:val="1"/><w:qFormat/><w:rPr>${fonts('Consolas')}<w:sz w:val="${base - 2}"/><w:szCs w:val="${base - 2}"/><w:shd w:val="clear" w:color="auto" w:fill="F1F3F6"/></w:rPr>`,
      ' w:customStyle="1"',
    ) +
    st(
      'Hyperlink',
      'Hyperlink',
      'character',
      '<w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="0B57D0"/><w:u w:val="single"/></w:rPr>',
    ) +
    st(
      'Caption',
      'caption',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="35"/><w:qFormat/><w:pPr><w:spacing w:before="60" w:after="160" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:i/><w:iCs/><w:color w:val="454B55"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>',
    ) +
    st(
      'TableText',
      'Table Text',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="30" w:after="30" w:line="240" w:lineRule="auto"/></w:pPr>',
      ' w:customStyle="1"',
    ) +
    st(
      'FootnoteText',
      'footnote text',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:pPr><w:spacing w:after="40" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>',
    ) +
    st(
      'FootnoteReference',
      'footnote reference',
      'character',
      '<w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr>',
    ) +
    st(
      'Footer',
      'footer',
      'paragraph',
      '<w:basedOn w:val="Normal"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:color w:val="6B7280"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>',
    ) +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map(e => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="C5CAD3"/>`)
      .join('') +
    '</w:tblBorders></w:tblPr></w:style></w:styles>';
  const files = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>${[
      'document.main:document',
      'styles:styles',
      'numbering:numbering',
      'settings:settings',
      'fontTable:fontTable',
      ...(foot ? ['footnotes:footnotes'] : []),
      ...(footer ? ['footer:footer1'] : []),
    ]
      .map(x => {
        const [t, f] = x.split(':');
        return `<Override PartName="/word/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`;
      })
      .join(
        '',
      )}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
    'docProps/core.xml': coreProps(doc.meta || {}),
    'docProps/app.xml': `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Interchange</Application></Properties>`,
    'word/document.xml': `${XML}<w:document ${NS}><w:body>${main || '<w:p/>'}${sect}</w:body></w:document>`,
    'word/styles.xml': stylesXml,
    'word/numbering.xml': `${XML}<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abstracts.join('')}${nums.join('')}</w:numbering>`,
    'word/settings.xml': `${XML}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:zoom w:percent="100"/><w:defaultTabStop w:val="360"/><w:characterSpacingControl w:val="doNotCompress"/>${foot ? '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr>' : ''}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
    'word/fontTable.xml': `${XML}<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:font w:name="${body}"><w:family w:val="${serif ? 'roman' : 'swiss'}"/><w:pitch w:val="variable"/></w:font><w:font w:name="Consolas"><w:family w:val="modern"/><w:pitch w:val="fixed"/></w:font></w:fonts>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`,
    ...media,
  };
  if (foot) {
    files['word/footnotes.xml'] =
      `${XML}<w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${foot}</w:footnotes>`;
    if (noteRels.length)
      files['word/_rels/footnotes.xml.rels'] =
        `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${noteRels.join('')}</Relationships>`;
  }
  if (footer)
    files['word/footer1.xml'] =
      `${XML}<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  return zipFiles(files);
}
/** Letter in the countries that use it, A4 everywhere else. */
const localPage = () => {
  try {
    const r = new Intl.Locale(navigator.language).maximize().region;
    return ['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'GT', 'CR', 'PA', 'DO', 'PR'].includes(r) ? 'Letter' : 'A4';
  } catch {
    return 'A4';
  }
};
