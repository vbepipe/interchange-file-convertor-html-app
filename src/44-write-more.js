/**
 * @file Writers: OpenDocument, EPUB, Rich Text and LaTeX
 *
 * Writes .odt, .epub, .rtf and .tex.
 */

/** A document as OpenDocument text. */
async function writeOdt(doc, { page = 'auto', font = 'auto' } = {}) {
  doc = await preparePictures(doc, { allow: ['image/png', 'image/jpeg', 'image/gif'] });
  const serif = font === 'serif' || (font === 'auto' && doc.typo?.serif);
  const face = serif ? 'Liberation Serif' : 'Liberation Sans';
  const at = anchorsOf(doc);
  const notes = noteOrder(doc);
  const [pw, ph] =
    pageSizes[page] ||
    (doc.page && !doc.page.slide && doc.page.w > 280 && doc.page.w < 1300 ? [doc.page.w, doc.page.h] : pageSizes[localPage()]);
  const full = pw - 144;
  const cm = pt => `${(pt / 28.3465).toFixed(3)}cm`;
  const auto = [];
  const keys = new Map();
  const pics = {};
  const seen = new Map();
  let nT = 0;
  let nP = 0;
  let nTab = 0;
  let nImg = 0;
  let pending = false;
  const textStyle = r => {
    const p = [];
    if (r.b) p.push('fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"');
    if (r.i) p.push('fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"');
    if (r.u) p.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
    if (r.s) p.push('style:text-line-through-style="solid"');
    if (r.sup) p.push('style:text-position="super 58%"');
    if (r.sub) p.push('style:text-position="sub 58%"');
    if (r.code) p.push('style:font-name="Liberation Mono" fo:background-color="#f1f3f6"');
    if (r.color) p.push(`fo:color="${r.color}"`);
    if (r.hl) p.push(`fo:background-color="${typeof r.hl === 'string' ? r.hl : '#fff2a8'}"`);
    if (r.size) p.push(`fo:font-size="${r.size}pt"`);
    if (!p.length) return null;
    const k = 'T' + p.join();
    if (!keys.has(k)) {
      const n = `T${++nT}`;
      keys.set(k, n);
      auto.push(`<style:style style:name="${n}" style:family="text"><style:text-properties ${p.join(' ')}/></style:style>`);
    }
    return keys.get(k);
  };
  const paraStyle = (parent, al, brk) => {
    if (!al && !brk) return parent;
    const k = `P${parent}|${al}|${brk}`;
    if (!keys.has(k)) {
      const n = `P${++nP}`;
      keys.set(k, n);
      auto.push(
        `<style:style style:name="${n}" style:family="paragraph" style:parent-style-name="${parent}"><style:paragraph-properties${al ? ` fo:text-align="${{ right: 'end', center: 'center', justify: 'justify' }[al] || 'start'}"` : ''}${brk ? ' fo:break-before="page"' : ''}/></style:style>`,
      );
    }
    return keys.get(k);
  };
  const plainX = s =>
    xesc(s.replace(/\u200b/g, ''))
      .replace(/ {2,}/g, m => ` <text:s text:c="${m.length - 1}"/>`)
      .replace(/^ /, '<text:s/>')
      .replace(/\t/g, '<text:tab/>')
      .replace(/\n/g, '<text:line-break/>');
  const picture = (n, width) => {
    if (!n.bytes) return `[Picture: ${xesc(n.alt || n.url || '')}]`;
    const k = hash32(n.bytes);
    if (!seen.has(k)) {
      const p = `Pictures/${k}.${MIME_EXT[n.mime]}`;
      pics[p] = n.bytes;
      seen.set(k, p);
    }
    const w = (n.w || 300) * 0.75;
    const h = (n.h || 200) * 0.75;
    const f = Math.min(1, width / w, ((ph - 144) * 0.92) / h);
    return `<draw:frame draw:name="Image${++nImg}" text:anchor-type="as-char" svg:width="${cm(w * f)}" svg:height="${cm(h * f)}" draw:z-index="0"><draw:image xlink:href="${seen.get(k)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${n.alt ? `<svg:desc>${xesc(n.alt)}</svg:desc>` : ''}</draw:frame>`;
  };
  const inl = (c, width = full) => {
    let out = '';
    let i = 0;
    const one = r => {
      if (r.t === 'br') return '<text:line-break/>';
      if (r.t === 'img') return picture(r, width);
      if (r.t === 'math') return `<text:span text:style-name="${textStyle({ i: true })}">${plainX(texToText(r.tex))}</text:span>`;
      if (r.t === 'note') {
        const k = notes.no(r.id);
        return k
          ? `<text:note text:id="ftn${k}" text:note-class="footnote"><text:note-citation>${k}</text:note-citation><text:note-body>${blocks(doc.notes[r.id], { style: 'Footnote', note: true }) || '<text:p text:style-name="Footnote"/>'}</text:note-body></text:note>`
          : '';
      }
      if (r.t !== 'text') return '';
      const st = textStyle(marksOf({ ...r, link: null }));
      return st ? `<text:span text:style-name="${st}">${plainX(r.v)}</text:span>` : plainX(r.v);
    };
    while (i < c.length) {
      const l = c[i].t === 'text' && c[i].link;
      if (l) {
        let s = '';
        const from = i;
        while (i < c.length && c[i].link === l) s += one(c[i++]);
        const k = at.find(l);
        out +=
          k || /^(https?|mailto|ftp):/i.test(l) ? `<text:a xlink:type="simple" xlink:href="${xesc(k ? '#' + k : l)}">${s}</text:a>` : s;
        if (i === from) i++;
      } else out += one(c[i++]);
    }
    return out;
  };
  const list = (l, depth, cx) => {
    const st = l.ordered ? `L_${(l.style || ['decimal', 'lower-alpha', 'lower-roman'][depth % 3]).replace('-', '_')}` : 'L_bullet';
    return `<text:list text:style-name="${st}">${l.items
      .map((it, i) => {
        const [f, ...rest] = it.blocks;
        const box = it.checked === undefined ? '' : it.checked ? '☑ ' : '☐ ';
        return `<text:list-item${l.ordered && i === 0 && l.start > 1 ? ` text:start-value="${l.start}"` : ''}>${blocks(box && f?.c ? [{ ...f, c: [run(box), ...f.c] }, ...rest] : it.blocks, { ...cx, style: 'List', depth: depth + 1, inList: true })}</text:list-item>`;
      })
      .join('')}</text:list>`;
  };
  const table = (t, cx) => {
    const { grid, cols } = tableGrid(t);
    const name = `Table${++nTab}`;
    const W = columnWeights(t, cols, grid);
    auto.push(
      `<style:style style:name="${name}" style:family="table"><style:table-properties style:width="${cm(full)}" table:align="margins" fo:margin-bottom="0.3cm"/></style:style>`,
      ...W.map(
        (w, i) =>
          `<style:style style:name="${name}.${colName(i)}" style:family="table-column"><style:table-column-properties style:column-width="${cm(full * w)}"/></style:style>`,
      ),
    );
    const cellStyle = bg => {
      const k = 'C' + bg;
      if (!keys.has(k)) {
        const n = `Cell${keys.size}`;
        keys.set(k, n);
        auto.push(
          `<style:style style:name="${n}" style:family="table-cell"><style:table-cell-properties fo:padding="0.12cm" fo:border="0.5pt solid #c5cad3"${bg ? ` fo:background-color="${bg}"` : ''}/></style:style>`,
        );
      }
      return keys.get(k);
    };
    const row = (g, r) =>
      `<table:table-row>${g
        .map((s, c) => {
          if (!s.empty && !s.first) return '<table:covered-table-cell/>';
          const q = s.cell;
          const h = r < t.head || (t.keyed && c === 0) || q.th;
          const al = q.align || t.align?.[c];
          const inner = blocks(
            q.blocks.map(b => (b.t === 'p' && al && !b.align ? { ...b, align: al } : b)),
            {
              ...cx,
              style: h ? 'Table_20_Heading' : 'Table_20_Contents',
              cell: true,
              depth: 0,
              width: full * sum(W.slice(c, c + (q.span || 1))) - 8, // less the space inside the cell
            },
          );
          return `<table:table-cell table:style-name="${cellStyle(q.bg || (r < t.head ? '#e9edf3' : ''))}" office:value-type="string"${q.span > 1 ? ` table:number-columns-spanned="${q.span}"` : ''}${q.rspan > 1 ? ` table:number-rows-spanned="${q.rspan}"` : ''}>${inner || '<text:p text:style-name="Table_20_Contents"/>'}</table:table-cell>`;
        })
        .join('')}</table:table-row>`;
    const h = grid.slice(0, t.head).map(row).join('');
    const b = grid
      .slice(t.head)
      .map((g, i) => row(g, i + t.head))
      .join('');
    const brk = pending ? ((pending = false), `<text:p text:style-name="${paraStyle('Standard', null, true)}"/>`) : '';
    return `${brk}${t.caption ? `<text:p text:style-name="Caption">${xesc(t.caption)}</text:p>` : ''}<table:table table:name="${name}" table:style-name="${name}">${W.map((_, i) => `<table:table-column table:style-name="${name}.${colName(i)}"/>`).join('')}${h ? `<table:table-header-rows>${h}</table:table-header-rows>` : ''}${b}</table:table>`;
  };
  const blocks = (l, cx = {}) =>
    l
      .map(b => {
        const brk =
          pending && !cx.cell && !cx.note && b.t !== 'table' && b.t !== 'page' && b.t !== 'list' ? ((pending = false), true) : false;
        const mark = b.slug && (b.t === 'h' || b.ids) ? `<text:bookmark text:name="${xesc(b.slug)}"/>` : '';
        switch (b.t) {
          case 'h':
            return `<text:h text:style-name="${paraStyle(b.title ? 'Title' : `Heading_20_${b.level}`, b.align, brk)}" text:outline-level="${b.level}">${mark}${inl(b.c)}</text:h>`;
          case 'p':
            return `<text:p text:style-name="${paraStyle(cx.quote ? 'Quotations' : b.caption ? 'Caption' : b.subtitle ? 'Subtitle' : cx.style || 'Text_20_body', b.align, brk)}">${mark}${inl(b.c, cx.width)}</text:p>`;
          case 'list':
            return list(b, cx.depth || 0, cx);
          case 'table':
            return table(b, cx);
          case 'quote':
            return blocks(b.blocks, { ...cx, quote: true });
          case 'code':
            return (
              codeLines(b)
                .map(
                  (l, i) =>
                    `<text:p text:style-name="${paraStyle('Preformatted_20_Text', null, brk && !i)}">${l.map(r => (r.color ? `<text:span text:style-name="${textStyle({ color: r.color })}">${plainX(r.v)}</text:span>` : plainX(r.v))).join('')}</text:p>`,
                )
                .join('') + '<text:p text:style-name="Text_20_body"/>'
            );
          case 'hr':
            return `<text:p text:style-name="${paraStyle('Horizontal_20_Line', null, brk)}"/>`;
          case 'page':
            if (doc.fromBook || doc.slides || doc.book || !b.soft) pending = true;
            return '';
          case 'math':
            return `<text:p text:style-name="${paraStyle('Text_20_body', 'center', brk)}"><text:span text:style-name="${textStyle({ i: true })}">${plainX(texToText(b.tex))}</text:span></text:p>`;
          default:
            return '';
        }
      })
      .join('');
  const body = blocks(doc.blocks);
  const NS =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"';
  const DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const faces = `<office:font-face-decls><style:font-face style:name="${face}" svg:font-family="'${face}'" style:font-family-generic="${serif ? 'roman' : 'swiss'}" style:font-pitch="variable"/><style:font-face style:name="Liberation Mono" svg:font-family="'Liberation Mono'" style:font-family-generic="modern" style:font-pitch="fixed"/></office:font-face-decls>`;
  const ps = (name, parent, pp, tp = '', extra = '') =>
    `<style:style style:name="${name}" style:display-name="${name.replace(/_20_/g, ' ')}" style:family="paragraph"${parent ? ` style:parent-style-name="${parent}"` : ''}${extra} style:class="text"><style:paragraph-properties ${pp}/>${tp ? `<style:text-properties ${tp}/>` : ''}</style:style>`;
  const lv = (i, s) =>
    `${s}<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(1.27 + i * 0.635).toFixed(2)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(1.27 + i * 0.635).toFixed(2)}cm"/></style:list-level-properties>`;
  const tenLevels = f => Array.from({ length: 9 }, (_, i) => f(i)).join('');
  const listStyles = `<text:list-style style:name="L_bullet">${tenLevels(i => lv(i, `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="${'•◦▪'[i % 3]}">`) + '</text:list-level-style-bullet>')}</text:list-style>${[
    ['decimal', '1'],
    ['lower_alpha', 'a'],
    ['upper_alpha', 'A'],
    ['lower_roman', 'i'],
    ['upper_roman', 'I'],
  ]
    .map(
      ([n, f]) =>
        `<text:list-style style:name="L_${n}">${tenLevels(i => lv(i, `<text:list-level-style-number text:level="${i + 1}" style:num-suffix="." style:num-format="${f}">`) + '</text:list-level-style-number>')}</text:list-style>`,
    )
    .join('')}`;
  const styles = `${DECL}<office:document-styles ${NS} office:version="1.3">${faces}<office:styles><style:default-style style:family="paragraph"><style:paragraph-properties fo:orphans="2" fo:widows="2"/><style:text-properties style:font-name="${face}" fo:font-size="11pt" fo:language="${(doc.meta?.lang || 'en').slice(0, 2)}" fo:country="none"/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/>${ps('Text_20_body', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0.25cm" fo:line-height="125%"')}${[20, 16, 13.5, 12, 11, 11].map((s, i) => ps(`Heading_20_${i + 1}`, 'Standard', `fo:margin-top="${[0.7, 0.6, 0.5, 0.4, 0.4, 0.4][i]}cm" fo:margin-bottom="0.2cm" fo:keep-with-next="always"`, `fo:font-size="${s}pt" fo:font-weight="bold"${i > 3 ? ' fo:font-style="italic"' : ''}`, ` style:default-outline-level="${i + 1}" style:next-style-name="Text_20_body"`)).join('')}${ps('Title', 'Standard', 'fo:margin-bottom="0.3cm" fo:keep-with-next="always"', 'fo:font-size="24pt" fo:font-weight="bold"')}${ps('Subtitle', 'Standard', 'fo:margin-bottom="0.4cm"', 'fo:font-size="14pt" fo:color="#555b66"')}${ps('Quotations', 'Text_20_body', 'fo:margin-left="0.8cm" fo:margin-right="0.8cm" fo:border-left="2pt solid #c5cad3" fo:padding-left="0.3cm"', 'fo:color="#454b55"')}${ps('Preformatted_20_Text', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0cm" fo:background-color="#f1f3f6"', 'style:font-name="Liberation Mono" fo:font-size="9.5pt"')}${ps('List', 'Text_20_body', 'fo:margin-bottom="0.08cm"')}${ps('Table_20_Contents', 'Standard', 'fo:margin-top="0cm" fo:margin-bottom="0cm"')}${ps('Table_20_Heading', 'Table_20_Contents', 'fo:margin-top="0cm"', 'fo:font-weight="bold"')}${ps('Caption', 'Standard', 'fo:margin-top="0.1cm" fo:margin-bottom="0.3cm"', 'fo:font-size="9.5pt" fo:font-style="italic" fo:color="#454b55"')}${ps('Footnote', 'Standard', 'fo:margin-left="0.6cm" fo:text-indent="-0.6cm"', 'fo:font-size="9.5pt"')}${ps('Horizontal_20_Line', 'Standard', 'fo:margin-top="0.3cm" fo:margin-bottom="0.5cm" fo:border-bottom="0.6pt solid #b8bec8"')}<text:notes-configuration text:note-class="footnote" style:num-format="1" text:start-value="0" text:footnotes-position="page"/></office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${cm(pw)}" fo:page-height="${cm(ph)}" style:print-orientation="${pw > ph ? 'landscape' : 'portrait'}" fo:margin-top="2.54cm" fo:margin-bottom="2.54cm" fo:margin-left="2.54cm" fo:margin-right="2.54cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>`;
  const m = doc.meta || {};
  const files = {
    mimetype: 'application/vnd.oasis.opendocument.text',
    'META-INF/manifest.xml': `${DECL}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>${['content.xml', 'styles.xml', 'meta.xml'].map(f => `<manifest:file-entry manifest:full-path="${f}" manifest:media-type="text/xml"/>`).join('')}${Object.keys(
      pics,
    )
      .map(p => `<manifest:file-entry manifest:full-path="${p}" manifest:media-type="${sniffImage(pics[p])}"/>`)
      .join('')}</manifest:manifest>`,
    'content.xml': `${DECL}<office:document-content ${NS} office:version="1.3">${faces}<office:automatic-styles>${auto.join('')}${listStyles}</office:automatic-styles><office:body><office:text>${body || '<text:p/>'}</office:text></office:body></office:document-content>`,
    'styles.xml': styles,
    'meta.xml': `${DECL}<office:document-meta ${NS} office:version="1.3"><office:meta><meta:generator>Interchange</meta:generator>${m.title ? `<dc:title>${xesc(m.title)}</dc:title>` : ''}${m.author ? `<meta:initial-creator>${xesc(m.author)}</meta:initial-creator><dc:creator>${xesc(m.author)}</dc:creator>` : ''}<meta:creation-date>${nowIso().slice(0, 19)}</meta:creation-date></office:meta></office:document-meta>`,
    ...pics,
  };
  return zipFiles(files, { storeFirst: 'mimetype' });
}

/* ---------- EPUB ---------- */

/** A document as an e-book (EPUB 3), with a chapter for each main heading and a table of contents. */
async function writeEpub(doc) {
  doc = await preparePictures(doc, { allow: ['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml'], max: 1600 });
  const mathml = hasMath(doc) ? await mathEngine() : null;
  const bin = imageBin();
  const heads = [1, 2].map(l => doc.blocks.filter(b => b.t === 'h' && b.level === l).length);
  const split = heads[0] > 1 ? 1 : heads[1] > 1 ? 2 : 0;
  const parts = [];
  let cur = [];
  for (const b of doc.blocks) {
    if ((b.t === 'h' && split && b.level <= split && cur.some(x => x.t !== 'h' || x.level >= b.level)) || (b.t === 'page' && doc.book)) {
      if (cur.length) parts.push(cur);
      cur = [];
    }
    if (b.t !== 'page') cur.push(b);
  }
  if (cur.length || !parts.length) parts.push(cur);
  anchorsOf(doc);
  const home = new Map();
  parts.forEach((p, i) =>
    eachBlock(p, b => {
      if (b.slug) home.set(b.slug, i);
    }),
  );
  const file = i => `chapter-${pad2(i + 1)}.xhtml`;
  const all = anchorsOf(doc);
  const lang = doc.meta?.lang || 'en';
  const title = doc.meta?.title || 'Untitled';
  const X = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const files = {};
  const items = [];
  const toc = [];
  parts.forEach((p, i) => {
    let hasM = false;
    const d = { ...doc, blocks: p.map(b => b), notes: doc.notes };
    const part = { ...d }; // anchors are global, so links can cross chapters
    const safe = blocks =>
      blocks.map(b =>
        b.c
          ? {
              ...b,
              c: b.c.map(n => {
                if (n.t === 'img' && !n.bytes)
                  return run(n.alt ? `[${n.alt}]` : '[picture]', { i: true, ...(n.url && /^https?:/.test(n.url) ? { link: n.url } : {}) });
                if (n.link) {
                  const k = all.find(n.link);
                  if (k) return { ...n, link: home.get(k) === i ? '#' + k : `${file(home.get(k) ?? i)}#${k}` };
                  if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(n.link)) {
                    const r = { ...n };
                    delete r.link;
                    return r;
                  }
                }
                return n;
              }),
            }
          : b.t === 'list'
            ? { ...b, items: b.items.map(q => ({ ...q, blocks: safe(q.blocks) })) }
            : b.t === 'quote'
              ? { ...b, blocks: safe(b.blocks) }
              : b.t === 'table'
                ? { ...b, rows: b.rows.map(r => r.map(c => ({ ...c, blocks: safe(c.blocks) }))) }
                : b,
      );
    part.blocks = safe(p);
    part.notes = Object.fromEntries(Object.entries(doc.notes || {}).map(([k, b]) => [k, safe(b)]));
    const slugs = new Map();
    eachBlock(p, b => {
      if (b.slug) slugs.set(b.slug, 1);
    });
    eachBlock(part.blocks, b => {
      if (b.slug) b.ids = [b.slug];
    });
    const html = htmlBody(part, {
      xml: true,
      images: 'files',
      addImage: bin.add,
      link: k => '#' + k,
      mathml: (t, disp) => {
        const m = mathml?.(t, disp);
        if (!m) return null;
        hasM = true;
        return new XMLSerializer()
          .serializeToString(new DOMParser().parseFromString(m, 'text/html').querySelector('math'))
          .replace(/ class="[^"]*"/g, '');
      },
    });
    const h = p.find(b => b.t === 'h');
    const name = h ? plain(h.c, ' ').trim() : i ? `Part ${i + 1}` : title;
    files[`OEBPS/${file(i)}`] =
      `${X}<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}">\n<head>\n<title>${xesc(name)}</title>\n<link rel="stylesheet" type="text/css" href="style.css"/>\n</head>\n<body>\n${html}\n</body>\n</html>`;
    items.push(`<item id="c${i + 1}" href="${file(i)}" media-type="application/xhtml+xml"${hasM ? ' properties="mathml"' : ''}/>`);
    const hs = p.filter(b => b.t === 'h' && b.level <= Math.max(2, split + 1));
    toc.push({
      name,
      href: file(i),
      kids: hs.filter(b => b !== h).map(b => ({ name: plain(b.c, ' ').trim(), href: `${file(i)}#${b.slug}` })),
    });
  });
  const uid = 'urn:uuid:' + (crypto.randomUUID?.() || hex16().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'));
  const mod = nowIso();
  let n = 0;
  const ncx = t =>
    `<navPoint id="n${++n}" playOrder="${n}"><navLabel><text>${xesc(t.name)}</text></navLabel><content src="${xesc(t.href)}"/>${(t.kids || []).map(ncx).join('')}</navPoint>`;
  const li = t => `<li><a href="${xesc(t.href)}">${xesc(t.name)}</a>${t.kids?.length ? `<ol>${t.kids.map(li).join('')}</ol>` : ''}</li>`;
  Object.entries(bin.files).forEach(([p, b], i) => {
    files[`OEBPS/${p}`] = b;
    items.push(`<item id="i${i + 1}" href="${p}" media-type="${sniffImage(b)}"/>`);
  });
  const author = doc.meta?.author;
  return zipFiles(
    {
      mimetype: 'application/epub+zip',
      'META-INF/container.xml': `${X}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
      'OEBPS/content.opf': `${X}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${lang}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${uid}</dc:identifier><dc:title>${xesc(title)}</dc:title><dc:language>${lang}</dc:language>${author ? `<dc:creator>${xesc(author)}</dc:creator>` : ''}${doc.meta?.description ? `<dc:description>${xesc(doc.meta.description)}</dc:description>` : ''}<meta property="dcterms:modified">${mod}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${items.join('')}</manifest><spine toc="ncx">${parts.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine></package>`,
      'OEBPS/nav.xhtml': `${X}<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}"><head><title>Contents</title></head><body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${toc.map(li).join('')}</ol></nav></body></html>`,
      'OEBPS/toc.ncx': `${X}<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="2"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>${xesc(title)}</text></docTitle><navMap>${toc.map(ncx).join('')}</navMap></ncx>`,
      'OEBPS/style.css':
        'body{margin:0 5%;line-height:1.5}h1,h2,h3,h4{line-height:1.25;margin:1.6em 0 .6em;page-break-after:avoid}p{margin:0 0 .8em}img{max-width:100%;height:auto}table{border-collapse:collapse;margin:0 0 1em}th,td{border:1px solid #bbb;padding:.3em .5em;text-align:left;vertical-align:top}thead th{background:#eee}code,pre{font-family:monospace;font-size:.9em}pre{background:#f3f3f3;padding:.8em;white-space:pre-wrap}blockquote{margin:0 0 1em;padding-left:1em;border-left:3px solid #ccc}li.task{list-style:none}caption{font-weight:bold;text-align:left}.notes{font-size:.9em;border-top:1px solid #ccc;margin-top:2em}hr{border:0;border-top:1px solid #ccc}',
      ...files,
    },
    { storeFirst: 'mimetype' },
  );
}

/* ---------- RTF ---------- */

/** A document as Rich Text. */
async function writeRtf(doc, { page = 'auto', font = 'auto' } = {}) {
  doc = await preparePictures(doc, { allow: ['image/png', 'image/jpeg'] });
  const serif = font === 'serif' || (font === 'auto' && doc.typo?.serif);
  const notes = noteOrder(doc);
  const at = anchorsOf(doc);
  const [pw, ph] =
    pageSizes[page] ||
    (doc.page && !doc.page.slide && doc.page.w > 280 && doc.page.w < 1300 ? [doc.page.w, doc.page.h] : pageSizes[localPage()]);
  const full = Math.round((pw - 144) * 20);
  const colors = ['#0b57d0', '#454b55', '#e9edf3', '#f1f3f6', '#c5cad3'];
  const col = h => {
    let i = colors.indexOf(h);
    if (i < 0) {
      colors.push(h);
      i = colors.length - 1;
    }
    return i + 1;
  };
  const T = s => {
    let o = '';
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 0x5c || c === 0x7b || c === 0x7d) o += '\\' + s[i];
      else if (c === 9) o += '\\tab ';
      else if (c === 10) o += '\\line ';
      else if (c === 0xa0) o += '\\~';
      else if (c < 32 || c === 0x200b) continue;
      else if (c < 128) o += s[i];
      else o += `\\u${c > 32767 ? c - 65536 : c}?`;
    }
    return o;
  };
  const lists = [];
  const lid = (l, depth) => {
    const style = l.ordered ? l.style || ['decimal', 'lower-alpha', 'lower-roman'][depth % 3] : 'bullet';
    lists.push({ style, start: l.start || 1, depth });
    return lists.length;
  };
  const picture = (n, w0) => {
    if (!n.bytes) return `{\\i ${T(`[Picture: ${n.alt || n.url || ''}]`)}}`;
    let w = (n.w || 300) * 0.75;
    let h = (n.h || 200) * 0.75;
    const k = Math.min(1, w0 / 20 / w, ((ph - 144) * 0.9) / h);
    const s = imageSize(n.bytes, n.mime) || { w, h };
    w *= k;
    h *= k;
    const hex = [];
    const H = '0123456789abcdef';
    let line = '';
    for (const b of n.bytes) {
      line += H[b >> 4] + H[b & 15];
      if (line.length > 240) {
        hex.push(line);
        line = '';
      }
    }
    hex.push(line);
    return `{\\pict${n.mime === 'image/png' ? '\\pngblip' : '\\jpegblip'}\\picw${s.w}\\pich${s.h}\\picwgoal${Math.round(w * 20)}\\pichgoal${Math.round(h * 20)}\n${hex.join('\n')}}`;
  };
  const one = (r, w0) => {
    if (r.t === 'br') return '\\line ';
    if (r.t === 'img') return picture(r, w0);
    if (r.t === 'math') return `{\\i ${T(texToText(r.tex))}}`;
    if (r.t === 'note')
      return notes.no(r.id)
        ? `{\\super\\chftn}{\\footnote\\pard\\plain\\s20\\fs19 {\\super\\chftn} ${doc.notes[r.id].map(b => (b.c ? inl(b.c, w0) : T(blocksText([b])))).join('\\par ')}}`
        : '';
    const f = [
      r.b ? '\\b' : '',
      r.i ? '\\i' : '',
      r.u && !r.link ? '\\ul' : '',
      r.s ? '\\strike' : '',
      r.sup ? '\\super' : '',
      r.sub ? '\\sub' : '',
      r.code ? '\\f1\\fs19' : '',
      r.size ? `\\fs${Math.round(r.size * 2)}` : '',
      r.color && !r.link ? `\\cf${col(r.color)}` : '',
      r.hl ? `\\chshdng0\\chcbpat${col(typeof r.hl === 'string' ? r.hl : '#fff2a8')}` : '',
    ].join('');
    return f ? `{${f} ${T(r.v)}}` : T(r.v);
  };
  const inl = (c, w0 = full) => {
    let o = '';
    let i = 0;
    while (i < c.length) {
      const l = c[i].t === 'text' && c[i].link;
      if (l) {
        let s = '';
        while (i < c.length && c[i].t === 'text' && c[i].link === l) s += one(c[i++], w0);
        const k = at.find(l);
        o +=
          k || /^(https?|mailto|ftp):/i.test(l)
            ? `{\\field{\\*\\fldinst{HYPERLINK ${k ? `\\\\l "${T(k)}"` : `"${T(l)}"`}}}{\\fldrslt{\\ul\\cf1 ${s}}}}`
            : s;
      } else o += one(c[i++], w0);
    }
    return o;
  };
  const AL = { center: '\\qc', right: '\\qr', justify: '\\qj' };
  let pending = false;
  const start = () => (pending ? ((pending = false), '\\pagebb') : '');
  const list = (l, depth, cx) => {
    const id = lid(l, depth);
    const left = 720 + depth * 360;
    return l.items
      .map((it, n) =>
        it.blocks
          .map((b, i) => {
            if (b.t === 'list') return list(b, depth + 1, cx);
            const lab =
              it.checked !== undefined
                ? it.checked
                  ? '☑'
                  : '☐'
                : l.ordered
                  ? `${listNumber((l.start || 1) + n, lists[id - 1].style)}.`
                  : '•';
            if (i === 0 && b.c)
              return `{\\pard${start()}\\li${left}\\fi-360\\sa60${it.checked === undefined ? `\\ls${id}\\ilvl${Math.min(depth, 8)}{\\listtext\\pard\\plain ${T(lab)}\\tab}` : `\\tx${left} ${T(lab)}\\tab `} ${inl(b.c)}\\par}\n`;
            return blocks([b], { ...cx, left });
          })
          .join(''),
      )
      .join('');
  };
  const table = (t, cx) => {
    const { grid, cols } = tableGrid(t);
    const W = columnWeights(t, cols, grid);
    let x = 0;
    const edge = W.map(w => (x += Math.round(w * full)));
    const br = pending ? `{\\pard${start()}\\par}` : '';
    return (
      br +
      (t.caption ? `{\\pard\\b ${T(t.caption)}\\par}\n` : '') +
      grid
        .map((g, r) => {
          let defs = '';
          let body = '';
          for (let c = 0; c < cols; c++) {
            const s = g[c];
            const q = s.cell;
            const span = s.empty ? 1 : q.span || 1;
            if (!s.empty && s.c !== c) continue;
            const bg = q.bg || (r < t.head ? '#e9edf3' : null);
            const head2 = r < t.head || (t.keyed && c === 0) || q.th;
            const cont = !s.empty && s.r !== r;
            defs += `${(q.rspan || 1) > 1 ? (cont ? '\\clvmrg' : '\\clvmgf') : ''}\\clbrdrt\\brdrs\\brdrw10\\brdrcf5\\clbrdrl\\brdrs\\brdrw10\\brdrcf5\\clbrdrb\\brdrs\\brdrw10\\brdrcf5\\clbrdrr\\brdrs\\brdrw10\\brdrcf5${bg ? `\\clcbpat${col(bg)}` : ''}\\cellx${edge[Math.min(cols - 1, c + span - 1)]}`;
            const al = AL[q.align || t.align?.[c]] || '';
            const inner = cont || s.empty ? [] : q.blocks;
            body += `{\\pard\\intbl\\sa0${al}${head2 ? '\\b' : ''} ${inner.map(b => (b.c ? inl(b.c, Math.max(300, edge[Math.min(cols - 1, c + span - 1)] - (edge[c - 1] || 0) - 220)) : b.t === 'list' ? b.items.map((i2, n) => T(b.ordered ? `${n + 1}. ` : '• ') + i2.blocks.map(z => (z.c ? inl(z.c) : T(blocksText([z], ' ')))).join(' ')).join('\\line ') : T(blocksText([b], '\n')))).join('\\par ')}\\cell}`;
          }
          return `{\\trowd\\trgaph108\\trpaddl100\\trpaddr100\\trpaddt40\\trpaddb40\\trpaddfl3\\trpaddfr3\\trpaddft3\\trpaddfb3${r < t.head ? '\\trhdr' : ''}${defs}\n${body}\\row}\n`;
        })
        .join('') +
      (cx.cell ? '' : '{\\pard\\sa120\\fs8\\par}\n')
    );
  };
  const blocks = (l, cx = {}) =>
    l
      .map(b => {
        const ind = cx.left ? `\\li${cx.left}` : '';
        const bm = b.slug && (b.t === 'h' || b.ids) ? `{\\*\\bkmkstart ${T(b.slug)}}{\\*\\bkmkend ${T(b.slug)}}` : '';
        switch (b.t) {
          case 'h': {
            const s = b.title ? 7 : b.level;
            const fs = b.title ? 48 : [36, 28, 24, 22, 22, 22][b.level - 1];
            return `{\\pard${start()}\\s${s}${b.title ? '' : `\\outlinelevel${b.level - 1}`}\\sb${b.title ? 0 : 320}\\sa120\\keepn${AL[b.align] || ''}${ind}\\b\\fs${fs} ${bm}${inl(b.c)}\\par}\n`;
          }
          case 'p':
            return `{\\pard${start()}${cx.quote ? '\\s8\\li500\\ri500\\cf2' : ''}\\sa140\\sl271\\slmult1${AL[b.align] || ''}${ind}${b.caption ? '\\i\\fs19\\cf2' : ''}${b.subtitle ? '\\fs28\\cf2' : ''} ${bm}${inl(b.c)}\\par}\n`;
          case 'list':
            return list(b, cx.depth || 0, cx) + '{\\pard\\sa60\\fs8\\par}\n';
          case 'table':
            return table(b, cx);
          case 'quote':
            return blocks(b.blocks, { ...cx, quote: true });
          case 'code':
            return `{\\pard${start()}\\s9\\sa140\\cbpat4${ind}\\f1\\fs19 ${codeLines(b)
              .map(l => l.map(r => (r.color ? `{\\cf${col(r.color)} ${T(r.v)}}` : T(r.v))).join(''))
              .join('\\line ')}\\par}\n`;
          case 'hr':
            return `{\\pard${start()}\\brdrb\\brdrs\\brdrw10\\brdrcf5\\sa200\\par}\n`;
          case 'page':
            if (doc.fromBook || doc.slides || doc.book || !b.soft) pending = true;
            return '';
          case 'math':
            return `{\\pard${start()}\\qc\\sa140\\i ${T(texToText(b.tex))}\\par}\n`;
          default:
            return '';
        }
      })
      .join('');
  const body = blocks(doc.blocks);
  const NF = { decimal: 0, 'upper-roman': 1, 'lower-roman': 2, 'upper-alpha': 3, 'lower-alpha': 4, bullet: 23 };
  const lv = (s, i, start2) =>
    `{\\listlevel\\levelnfc${NF[s]}\\levelnfcn${NF[s]}\\leveljc0\\levelfollow0\\levelstartat${start2}${s === 'bullet' ? "{\\leveltext\\'01\\u8226 ?;}{\\levelnumbers;}\\f0" : `{\\leveltext\\'02\\'0${i}.;}{\\levelnumbers\\'01;}`}\\fi-360\\li${720 + i * 360}}`;
  const m = doc.meta || {};
  const table1 = lists.length
    ? `{\\*\\listtable${lists.map((l, i) => `{\\list\\listtemplateid${i + 1}${Array.from({ length: 9 }, (_, k) => lv(l.style, k, k === l.depth ? l.start : 1)).join('')}\\listid${i + 1}}`).join('\n')}}\n{\\*\\listoverridetable${lists.map((_, i) => `{\\listoverride\\listid${i + 1}\\listoverridecount0\\ls${i + 1}}`).join('')}}\n`
    : '';
  return utf8(
    `{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0\\f${serif ? 'roman' : 'swiss'}\\fcharset0 ${serif ? 'Cambria' : 'Calibri'};}{\\f1\\fmodern\\fcharset0 Consolas;}}\n{\\colortbl;${colors
      .map(c => {
        const n = parseInt(c.slice(1), 16);
        return `\\red${n >> 16}\\green${(n >> 8) & 255}\\blue${n & 255};`;
      })
      .join(
        '',
      )}}\n{\\stylesheet{\\s0 Normal;}${[1, 2, 3, 4, 5, 6].map(i => `{\\s${i}\\outlinelevel${i - 1} heading ${i};}`).join('')}{\\s7 Title;}{\\s8 Quote;}{\\s9 Code;}{\\s20 footnote text;}}\n${table1}{\\info${m.title ? `{\\title ${T(m.title)}}` : ''}${m.author ? `{\\author ${T(m.author)}}` : ''}}\n\\paperw${Math.round(pw * 20)}\\paperh${Math.round(ph * 20)}\\margl1440\\margr1440\\margt1440\\margb1440${pw > ph ? '\\landscape' : ''}\\widowctrl\\f0\\fs22\n${body}}`,
  );
}

/* ---------- LaTeX ---------- */

/** A document as LaTeX source that compiles as it is. Returns {text, files}. */
function writeLatex(doc) {
  let depth = 0;
  const bin = imageBin();
  const at = anchorsOf(doc);
  const MAP = {
    '\\': '\\textbackslash{}',
    '{': '\\{',
    '}': '\\}',
    $: '\\$',
    '&': '\\&',
    '#': '\\#',
    '%': '\\%',
    _: '\\_',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}',
    '\u00a0': '~',
    '“': '``',
    '”': "''",
    '‘': '`',
    '’': "'",
    '–': '--',
    '—': '---',
    '…': '\\ldots{}',
    '•': '\\textbullet{}',
    '→': '$\\rightarrow$',
    '←': '$\\leftarrow$',
    '≤': '$\\leq$',
    '≥': '$\\geq$',
    '×': '$\\times$',
    '≠': '$\\neq$',
    '≈': '$\\approx$',
    '±': '$\\pm$',
    '✓': '\\checkmark{}',
    '☐': '$\\square$',
    '☑': '$\\boxtimes$',
    '€': '\\texteuro{}',
    '\u200b': '',
    '\u2011': '-',
    '<': '\\textless{}',
    '>': '\\textgreater{}',
    '|': '\\textbar{}',
  };
  const T = s => s.replace(/"([^"]*)"/g, "``$1''").replace(/[\\{}$&#%_~^\u00a0“”‘’–—…•→←≤≥×≠≈±✓☐☑€\u200b\u2011<>|]/g, c => MAP[c]);
  const U = s => s.replace(/[\\{}]/g, encodeURIComponent).replace(/([%#&])/g, '\\$1');
  const leaf = (r, done) => {
    if (r.t === 'text') return done.has('code') ? T(r.v).replace(/``|''/g, '"') : T(r.v);
    if (r.t === 'br') return '\\\\\n';
    if (r.t === 'math') return `\\(${r.tex}\\)`;
    if (r.t === 'note')
      return doc.notes?.[r.id] ? `\\footnote{${doc.notes[r.id].map(b => (b.c ? inl(b.c) : T(blocksText([b])))).join('\n\n')}}` : '';
    if (r.t === 'img') {
      if (!r.bytes) return T(`[${r.alt || 'picture'}]`);
      if (!['image/png', 'image/jpeg'].includes(r.mime)) return T(`[${r.alt || 'picture'}]`);
      const w = Math.min(1, ((r.w || 400) * 0.75) / 440);
      return `\\includegraphics[width=${w.toFixed(2)}\\linewidth]{${bin.add(r)}}`;
    }
    return '';
  };
  const inl = c =>
    nestMarks(c, ['link', 'b', 'i', 'u', 's', 'hl', 'color', 'sub', 'sup', 'code'], leaf, (k, v, x) => {
      const [, a, m, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(x);
      if (!m) return x;
      if (k === 'link') {
        const t = at.find(v);
        return a + (t ? `\\hyperref[${t}]{${m}}` : `\\href{${U(v)}}{${m}}`) + z;
      }
      if (k === 'hl') return `${a}\\hl{${m}}${z}`;
      if (k === 'color') return `${a}\\textcolor[HTML]{${v.slice(1).toUpperCase()}}{${m}}${z}`;
      return `${a}\\${{ b: 'textbf', i: 'emph', u: 'underline', s: 'sout', sub: 'textsubscript', sup: 'textsuperscript', code: 'texttt' }[k]}{${m}}${z}`;
    });
  const cell = c => c.blocks.map(b => (b.c ? inl(b.c).replace(/\\\\\n/g, ' ') : T(blocksText([b], '; ')))).join(' ');
  const cmds = ['section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph', 'subparagraph'];
  const table = t => {
    const { grid, cols } = tableGrid(t);
    const W = columnWeights(t, cols, grid);
    const long = grid.some(g => g.some(s => !s.empty && blocksText(s.cell.blocks).length > 34)) || cols > 6;
    const spec = Array.from({ length: cols }, (_, c) => {
      const a = t.align?.[c] || uniq(grid.slice(t.head).map(g => g[c].cell.align || '')).join();
      return long
        ? `>{\\${a === 'right' ? 'raggedleft' : a === 'center' ? 'centering' : 'raggedright'}\\arraybackslash}p{${(W[c] * 0.96).toFixed(3)}\\linewidth}`
        : a === 'right'
          ? 'r'
          : a === 'center'
            ? 'c'
            : 'l';
    }).join('');
    const row = (g, h) => {
      const o = [];
      for (let c = 0; c < cols; c++) {
        const s = g[c];
        if (!s.first && s.c !== c) continue;
        const x = s.first && !s.empty ? cell(s.cell) : '';
        const y = h && x ? `\\textbf{${x}}` : x;
        const n = s.empty ? 1 : s.cell.span || 1;
        o.push(n > 1 ? `\\multicolumn{${n}}{l}{${y}}` : y);
      }
      return o.join(' & ') + ' \\\\';
    };
    return `\\begin{longtable}{${spec}}\n${t.caption ? `\\caption{${T(t.caption)}}\\\\\n` : ''}\\toprule\n${grid
      .slice(0, t.head)
      .map(g => row(g, true))
      .join('\n')}${t.head ? '\n\\midrule\n\\endhead\n' : ''}${grid
      .slice(t.head)
      .map(g => row(g, false))
      .join('\n')}\n\\bottomrule\n\\end{longtable}`;
  };
  const blocks = l =>
    l
      .map(b => {
        switch (b.t) {
          case 'h':
            return `\\${cmds[b.level - 1]}{${inl(b.c).replace(/\\\\\n/g, ' ')}}\\label{${b.slug}}`;
          case 'p': {
            const s = inl(b.c);
            return b.align === 'center'
              ? `\\begin{center}\n${s}\n\\end{center}`
              : b.align === 'right'
                ? `\\begin{flushright}\n${s}\n\\end{flushright}`
                : s;
          }
          case 'list': {
            const e = b.ordered ? 'enumerate' : 'itemize';
            if (b.ordered) depth++;
            const c = `enum${['i', 'ii', 'iii', 'iv'][Math.min(3, depth - 1)]}`;
            const opt = !b.ordered
              ? ''
              : (b.style
                  ? `\n\\renewcommand{\\label${c}}{\\${{ 'lower-alpha': 'alph', 'upper-alpha': 'Alph', 'lower-roman': 'roman', 'upper-roman': 'Roman', decimal: 'arabic' }[b.style]}{${c}}.}`
                  : '') + (b.start > 1 ? `\n\\setcounter{${c}}{${b.start - 1}}` : '');
            const x = `\\begin{${e}}${opt}\n${b.items.map(i => `\\item${i.checked !== undefined ? `[$${i.checked ? '\\boxtimes' : '\\square'}$]` : ''} ${blocks(i.blocks)}`).join('\n')}\n\\end{${e}}`;
            if (b.ordered) depth--;
            return x;
          }
          case 'table':
            return table(b);
          case 'code':
            return `\\begin{verbatim}\n${b.text.replace(/\t/g, '    ')}\n\\end{verbatim}`;
          case 'quote':
            return `\\begin{quote}\n${blocks(b.blocks)}\n\\end{quote}`;
          case 'hr':
            return '\\noindent\\rule{\\linewidth}{0.4pt}';
          case 'page':
            return b.soft && !doc.slides ? '' : '\\clearpage';
          case 'math':
            return `\\[\n${b.tex}\n\\]`;
          default:
            return '';
        }
      })
      .filter(Boolean)
      .join('\n\n');
  const list = doc.blocks.slice();
  const t = list.findIndex(b => b.t === 'h' && b.title);
  const ti = t >= 0 && t < 2 ? list.splice(t, 1)[0] : null;
  const title = ti ? inl(ti.c) : '';
  const body = blocks(list);
  const beyond = /[^\x00-\u024f\u1e00-\u1eff\u2000-\u206f\u20ac\u2100-\u22ff]/.test(body);
  const text = `% ${beyond ? 'This text uses letters pdfLaTeX cannot set: compile with XeLaTeX or LuaLaTeX' : 'Compile with pdfLaTeX, XeLaTeX or LuaLaTeX'}\n\\documentclass[11pt]{article}\n\\usepackage{iftex}\n\\ifPDFTeX\n  \\usepackage[utf8]{inputenc}\n  \\usepackage[T1]{fontenc}\n  \\usepackage{textcomp}\n  \\usepackage{lmodern}\n\\else\n  \\usepackage{fontspec}\n\\fi\n\\usepackage[margin=1in]{geometry}\n\\usepackage{amsmath,amssymb}\n\\usepackage{graphicx,xcolor,array,longtable,booktabs}\n\\IfFileExists{ulem.sty}{\\usepackage[normalem]{ulem}}{}\n\\providecommand{\\sout}[1]{#1}\n\\providecommand{\\hl}[1]{\\colorbox{yellow!40}{#1}}\n\\usepackage[hidelinks]{hyperref}\n\\setlength{\\parindent}{0pt}\n\\setlength{\\parskip}{6pt plus 2pt}\n${title ? `\\title{${title}}\n\\author{${T(doc.meta?.author || '')}}\n\\date{${T(doc.meta?.date || '')}}\n` : ''}\\begin{document}\n${title ? '\\maketitle\n\n' : ''}${body}\n\n\\end{document}\n`;
  return { text, files: bin.files };
}
