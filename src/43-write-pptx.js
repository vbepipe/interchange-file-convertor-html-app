/**
 * @file Writer: PowerPoint
 *
 * Cuts a document into slides and writes them as .pptx.
 */

/** Cuts a document into slides: a new one at each main heading, more when the text would not fit. */
function planSlides(doc, W, H) {
  const lv = [1, 2, 3].map(l => doc.blocks.filter(b => b.t === 'h' && b.level === l).length);
  const split = doc.slides ? 2 : lv[0] > 1 ? (lv[0] + lv[1] < 60 ? 2 : 1) : lv[1] ? 2 : lv[2] ? 3 : 1;
  const slides = [];
  let cur = null;
  const open = (title, extra) => {
    cur = { title: title || [], items: [], notes: [], ...extra };
    slides.push(cur);
    return cur;
  };
  for (const [i, b] of doc.blocks.entries()) {
    if (b.t === 'h' && b.level <= split) {
      if (doc.fromBook) {
        if (cur?.pending && !cur.items.length) {
          cur.title = b.c;
          cur.pending = false;
        } else open(b.c);
        continue;
      }
      const next = doc.blocks[i + 1];
      if (cur && cur.pending && !cur.items.length && !cur.cover) {
        cur.title = b.c;
        cur.pending = false;
      } else open(b.auto ? [] : b.c, { level: b.level, cover: !slides.length && (b.title || b.level === 1) && !!next });
      continue;
    }
    if (b.t === 'page' || b.t === 'hr') {
      if (cur && (cur.items.length || cur.title.length)) open([], { pending: true });
      continue;
    }
    if (!cur) open([]);
    if (b.t === 'quote' && b.notes) {
      cur.notes.push(...b.blocks.slice(1));
      continue;
    }
    cur.items.push(b);
  }
  // the first slide is a cover if only a line or two follows its title
  const c = slides[0];
  if (c?.cover && !(c.items.length <= 3 && c.items.every(b => b.t === 'p' && plain(b.c).length < 120 && !b.c.some(x => x.t === 'img')))) {
    if (c.items.length && slides.length > 0 && !doc.slides) {
      slides.splice(1, 0, { title: c.title, items: c.items, notes: c.notes });
      c.items = [];
      c.notes = [];
    } else c.cover = false;
  }
  const out = [];
  const bodyH = H - 1.95;
  const chars = (W - 1.3) * 11.2;
  const lines = (n, k = 1) => Math.max(1, Math.ceil(n / (chars * k)));
  for (const s of slides) {
    if (s.cover) {
      out.push(s);
      continue;
    }
    let page = null;
    let room = 0;
    let part = 0;
    const fresh = kind => {
      page = { title: s.title, part: part++, kind, text: [], notes: part === 1 ? s.notes : [] };
      out.push(page);
      room = bodyH;
      return page;
    };
    const text = () => (page?.kind === 'text' ? page : fresh('text'));
    const put = (row, h) => {
      text();
      row.h = h;
      if (h > room && page.text.length) {
        // carry a sub-heading over with its text rather than cutting its list in two
        const at = page.text.findLastIndex((t, i) => t.head && i > 1);
        const move = at > 0 && at > page.text.length * 0.3 && at > page.text.length - 14 ? page.text.splice(at) : [];
        if (move.length && move.length === page.text.length + move.length) page.text.push(...move.splice(0));
        fresh('text');
        for (const m of move) {
          page.text.push(m);
          room -= m.h;
        }
      }
      page.text.push(row);
      room -= h;
    };
    const flow = (b, depth = 0) => {
      if (b.t === 'h') put({ c: b.c, bold: true, head: true }, 0.42);
      else if (b.t === 'p') {
        const pics = b.c.filter(x => x.t === 'img' && x.bytes);
        const rest = tidyInlines(b.c.filter(x => x.t !== 'img'));
        if (!isBlank(rest)) {
          const n = plain(rest).length;
          put({ c: rest, align: b.align, sub: b.caption }, lines(n) * 0.3 + 0.1);
        }
        for (const p of pics) {
          if (
            page?.kind === 'text' &&
            !page.pic &&
            page.text.length &&
            bodyH - room < bodyH * 0.8 &&
            sum(page.text.map(t => plain(t.c).length)) < 420
          )
            page.pic = p;
          else {
            fresh('pic');
            page.pic = p;
            page = null;
          }
        }
      } else if (b.t === 'list')
        b.items.forEach((it, i) =>
          it.blocks.forEach((x, k) => {
            if (x.t === 'list') flow(x, depth + 1);
            else if (x.c)
              put(
                {
                  c: x.c,
                  bullet: k
                    ? null
                    : it.checked !== undefined
                      ? it.checked
                        ? '☑'
                        : '☐'
                      : b.ordered
                        ? { num: b.style || 'decimal', start: b.start || 1, i }
                        : '•',
                  depth,
                },
                lines(plain(x.c).length, 1 - depth * 0.06) * 0.3 + 0.06,
              );
            else flow(x, depth);
          }),
        );
      else if (b.t === 'quote')
        b.blocks.forEach(x => (x.c ? put({ c: x.c, quote: true }, lines(plain(x.c).length, 0.92) * 0.3 + 0.1) : flow(x, depth)));
      else if (b.t === 'math') put({ c: [run(texToText(b.tex), { i: true })], align: 'center' }, 0.4);
      else if (b.t === 'code') {
        const l = codeLines(b);
        for (let i = 0; i < l.length; i += 18) {
          fresh('code');
          page.code = l.slice(i, i + 18);
        }
        page = null;
      } else if (b.t === 'table') {
        const { grid, cols } = tableGrid(b);
        const W2 = columnWeights(b, cols, grid);
        const small = cols > 7 ? 10 : cols > 4 ? 12 : 14;
        const rh = r =>
          Math.max(
            ...grid[r].map((c, k) =>
              c.empty || !c.first
                ? 1
                : Math.ceil(
                    ((wide(blocksText(c.cell.blocks, ' ')) + 1) * small * 0.0072) /
                      ((W - 1.2) * sum(W2.slice(k, k + (c.cell.span || 1))) - 0.2),
                  ),
            ),
          ) *
            small *
            0.0185 +
          0.13;
        let r = b.head;
        const headH = sum(Array.from({ length: b.head }, (_, i) => rh(i)));
        do {
          fresh('table');
          let h = headH;
          const from = r;
          while (r < grid.length && (h + rh(r) <= bodyH || r === from)) h += rh(r++);
          page.table = {
            t: b,
            grid,
            cols,
            W: W2,
            small,
            rows: [...Array(b.head).keys(), ...Array.from({ length: r - from }, (_, i) => from + i)],
            heights: rh,
            head: b.head,
          };
        } while (r < grid.length);
        page = null;
        // cells on slides cannot hold pictures, so these follow the table
        for (const n of docImages(mkDoc([b]))) if (n.bytes) flow(para([n]), 0);
      }
    };
    if (!s.items.length) fresh('text');
    s.items.forEach(b => flow(b));
    if (s.notes.length && out[out.length - 1] && !out.slice(-part).some(p => p.notes?.length)) out[out.length - part].notes = s.notes;
  }
  return out;
}

/** A document as PowerPoint slides, built on real layouts and placeholders so that the design can be changed in PowerPoint. */
async function writePptx(doc, { shape = '16:9' } = {}) {
  doc = await preparePictures(doc, { allow: ['image/png', 'image/jpeg', 'image/gif'] });
  const W = shape === '4:3' ? 10 : 13.333;
  const H = 7.5;
  const E = x => Math.round(x * 914400);
  const slides = planSlides(doc, W, H);
  const NS =
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files = {};
  const media = new Map();
  const notes = noteOrder(doc);
  let anyNotes = false;
  let mentioned = []; // footnotes on the slide that is being written
  const relXml = l =>
    `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map((r, i) => `<Relationship Id="rId${i + 1}" Type="${R}/${r[0]}" Target="${xesc(r[1])}"${r[2] ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  const xf = (x, y, w, h, t = 'a') => `<${t}:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></${t}:xfrm>`;
  const solid = c =>
    `<a:solidFill>${/^[a-z]/.test(c) && c.length < 8 && !/^[\da-f]{6}$/i.test(c) ? `<a:schemeClr val="${c}"/>` : `<a:srgbClr val="${c.replace('#', '').toUpperCase()}"/>`}</a:solidFill>`;
  const runs = (c, rels, o = {}) =>
    c
      .map(n => {
        if (n.t === 'br') return '<a:br/>';
        if (n.t === 'note') {
          if (!notes.no(n.id)) return '';
          if (!mentioned.includes(n.id)) mentioned.push(n.id);
          n = run(String(notes.no(n.id)), { sup: true });
        }
        const v =
          n.t === 'text'
            ? n.v.replace(/\u200b/g, '')
            : n.t === 'math'
              ? texToText(n.tex)
              : n.t === 'img'
                ? n.alt
                  ? `[${n.alt}]`
                  : ''
                : '';
        if (!v) return '';
        let h = '';
        if (n.link && /^(https?|mailto):/i.test(n.link)) {
          let i = rels.findIndex(r => r[0] === 'hyperlink' && r[1] === n.link);
          if (i < 0) {
            rels.push(['hyperlink', n.link.replace(/\s/g, '%20'), true]);
            i = rels.length - 1;
          }
          h = `<a:hlinkClick r:id="rId${i + 1}"/>`;
        }
        const at = [
          o.size ? `sz="${o.size * 100}"` : '',
          n.b || o.bold ? 'b="1"' : '',
          n.i || o.italic || n.t === 'math' ? 'i="1"' : '',
          n.u ? 'u="sng"' : '',
          n.s ? 'strike="sngStrike"' : '',
          n.sup ? 'baseline="30000"' : n.sub ? 'baseline="-25000"' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const fill = n.color && !h ? solid(n.color) : o.color ? solid(o.color) : '';
        return `<a:r><a:rPr lang="en-US"${at ? ' ' + at : ''} dirty="0">${fill}${n.code ? '<a:latin typeface="Consolas"/><a:cs typeface="Consolas"/>' : ''}${h}</a:rPr><a:t>${xesc(v)}</a:t></a:r>`;
      })
      .join('');
  const AL = { center: 'ctr', right: 'r', justify: 'just' };
  const NUM = {
    decimal: 'arabicPeriod',
    'lower-alpha': 'alphaLcPeriod',
    'upper-alpha': 'alphaUcPeriod',
    'lower-roman': 'romanLcPeriod',
    'upper-roman': 'romanUcPeriod',
  };
  const para2 = (t, rels) => {
    const d = Math.min(t.depth || 0, 4);
    const al = AL[t.align] ? ` algn="${AL[t.align]}"` : '';
    let pp;
    if (t.bullet) {
      const b =
        typeof t.bullet === 'object'
          ? `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="${NUM[t.bullet.num]}"${t.bullet.start > 1 ? ` startAt="${t.bullet.start}"` : ''}/>`
          : t.bullet !== '•'
            ? `<a:buFont typeface="Segoe UI Symbol"/><a:buChar char="${t.bullet}"/>`
            : '';
      pp = `<a:pPr lvl="${d}"${al}>${b}</a:pPr>`;
    } else pp = `<a:pPr marL="${t.quote ? 285750 : 0}" indent="0"${al}><a:buNone/></a:pPr>`;
    return `<a:p>${pp}${runs(t.c, rels, { bold: t.bold, italic: t.quote || t.sub, color: t.quote ? '454B55' : null })}</a:p>`;
  };
  const ph = (id, name, type, idx, body, sp = '') =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${type ? ` type="${type}"` : ''}${idx !== null ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr><p:spPr>${sp}</p:spPr><p:txBody><a:bodyPr>${type ? '' : '<a:normAutofit/>'}</a:bodyPr><a:lstStyle/>${body}</p:txBody></p:sp>`;
  const addMedia = b => {
    const k = hash32(b);
    const e = MIME_EXT[sniffImage(b)] === 'jpg' ? 'jpeg' : MIME_EXT[sniffImage(b)];
    if (!media.has(k)) {
      const p = `image${media.size + 1}.${e}`;
      media.set(k, p);
      files[`ppt/media/${p}`] = b;
    }
    return media.get(k);
  };
  const pic = (n, id, rels, x, y, w, h) => {
    const s = imageSize(n.bytes, n.mime) || { w: n.w || 4, h: n.h || 3 };
    const k = Math.min(w / s.w, h / s.h, 1 / 72);
    const pw = s.w * k;
    const p = s.h * k;
    rels.push(['image', `../media/${addMedia(n.bytes)}`]);
    return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="${xesc(n.alt || '')}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId${rels.length}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xf(x + (w - pw) / 2, y + (h - p) / 2, pw, p)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  };
  const X0 = 0.6;
  const BW = W - 1.2;
  const BY = 1.55;
  const BH = H - 2.05;
  slides.forEach((s, i) => {
    const rels = [];
    const n = i + 1;
    mentioned = [];
    let layout = 2;
    let shapes = '';
    const again = s.part ? ` (${s.part + 1})` : '';
    const title = s.title.length ? [...s.title, ...(again ? [run(again)] : [])] : null;
    const tt = title ? ph(2, 'Title 1', s.cover ? 'ctrTitle' : 'title', null, `<a:p>${runs(title, rels)}</a:p>`) : '';
    if (s.cover) {
      layout = 1;
      shapes = tt + (s.items.length ? ph(3, 'Subtitle 2', 'subTitle', 1, s.items.map(b => `<a:p>${runs(b.c, rels)}</a:p>`).join('')) : '');
    } else if (s.kind === 'text') {
      if (!s.text.length && !s.pic) {
        layout = title ? 3 : 4;
        shapes = tt;
      } else {
        const half = !!s.pic;
        shapes =
          tt +
          (s.text.length
            ? ph(
                3,
                'Content 2',
                null,
                1,
                s.text.map(t => para2(t, rels)).join(''),
                half ? xf(X0, BY, BW * 0.5, BH) : title ? '' : xf(X0, 0.7, BW, H - 1.4),
              )
            : '') +
          (half ? pic(s.pic, 4, rels, X0 + BW * 0.53, BY, BW * 0.47, BH) : '');
      }
    } else {
      layout = title ? 3 : 4;
      const y = title ? BY : 0.6;
      const h = title ? BH : H - 1.2;
      shapes = tt;
      if (s.kind === 'pic') shapes += pic(s.pic, 4, rels, X0, y, BW, h);
      else if (s.kind === 'code')
        shapes += `<p:sp><p:nvSpPr><p:cNvPr id="4" name="Code 3"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xf(X0, y, BW, Math.min(h, s.code.length * 0.245 + 0.3))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${solid('F1F3F6')}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="137160" tIns="91440" rIns="137160" bIns="91440"><a:normAutofit/></a:bodyPr><a:lstStyle/>${s.code
          .map(
            l =>
              `<a:p>${(l.length ? l : [run(' ')]).map(r => `<a:r><a:rPr lang="en-US" sz="1300" dirty="0">${r.color ? solid(r.color.slice(1)) : ''}<a:latin typeface="Consolas"/><a:cs typeface="Consolas"/></a:rPr><a:t>${xesc(r.v)}</a:t></a:r>`).join('')}</a:p>`,
          )
          .join('')}</p:txBody></p:sp>`;
      else if (s.kind === 'table') {
        const { t, grid, W: cw, small, rows, heights, head } = s.table;
        const ws = cw.map(x => E(x * BW));
        const edge =
          '<a:lnL w="6350"><a:solidFill><a:srgbClr val="C5CAD3"/></a:solidFill></a:lnL><a:lnR w="6350"><a:solidFill><a:srgbClr val="C5CAD3"/></a:solidFill></a:lnR><a:lnT w="6350"><a:solidFill><a:srgbClr val="C5CAD3"/></a:solidFill></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="C5CAD3"/></a:solidFill></a:lnB>';
        const body = rows
          .map(
            (r, ri) =>
              `<a:tr h="${E(heights(r))}">${grid[r]
                .map((q, c) => {
                  const own = q.first || q.empty;
                  const cell = q.cell;
                  const sp = Math.max(1, cell.span || 1);
                  const isH = r < head || (t.keyed && c === 0) || cell.th;
                  const bg = cell.bg || (r < head ? '#e9edf3' : null);
                  const al = AL[cell.align || t.align?.[c]];
                  const at = !q.empty && q.first && sp > 1 ? ` gridSpan="${sp}"` : !q.empty && !q.first && q.r === r ? ' hMerge="1"' : '';
                  const paras =
                    own && !q.empty
                      ? cell.blocks
                          .flatMap(b =>
                            b.c
                              ? [
                                  `<a:p>${al ? `<a:pPr algn="${al}"/>` : ''}${runs(b.c, rels, { size: small, bold: isH, color: bg && luminance(bg) < 0.35 ? 'FFFFFF' : '1B1D21' })}</a:p>`,
                                ]
                              : [`<a:p>${runs([run(blocksText([b], '\n').replace(/\n/g, '; '))], rels, { size: small })}</a:p>`],
                          )
                          .join('')
                      : '';
                  return `<a:tc${at}><a:txBody><a:bodyPr/><a:lstStyle/>${paras || `<a:p><a:endParaRPr lang="en-US" sz="${small * 100}"/></a:p>`}</a:txBody><a:tcPr marL="73152" marR="73152" marT="36576" marB="36576">${edge}${bg ? solid(bg) : '<a:noFill/>'}</a:tcPr></a:tc>`;
                })
                .join('')}</a:tr>`,
          )
          .join('');
        shapes += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table 3"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xf(X0, y, BW, sum(rows.map(heights)), 'p')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${head ? ' firstRow="1"' : ''}/><a:tblGrid>${ws.map(w => `<a:gridCol w="${w}"/>`).join('')}</a:tblGrid>${body}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
      }
    }
    rels.push(['slideLayout', `../slideLayouts/slideLayout${layout}.xml`]);
    // slides have no footnotes, so they go to the speaker notes
    const spoken = [
      ...(s.notes || []),
      ...mentioned.flatMap(id =>
        doc.notes[id].map((b, k) => (k ? b : { ...b, c: [run(`${notes.no(id)}. `), ...(b.c || [run(blocksText([b]))])] })),
      ),
    ];
    if (spoken.length) {
      anyNotes = true;
      rels.push(['notesSlide', `../notesSlides/notesSlide${n}.xml`]);
      const nr = [
        ['notesMaster', '../notesMasters/notesMaster1.xml'],
        ['slide', `../slides/slide${n}.xml`],
      ];
      files[`ppt/notesSlides/notesSlide${n}.xml`] =
        `${XML}<p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${spoken.map(b => `<a:p>${runs(b.c || [run(blocksText([b]))], nr)}</a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
      files[`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`] = relXml(nr);
    }
    files[`ppt/slides/slide${n}.xml`] =
      `${XML}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${n}.xml.rels`] = relXml(rels);
  });
  const grp =
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const lsp = (id, name, type, idx, x, y, w, h, text, body = '', lst = '') =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${type ? ` type="${type}"` : ''}${idx !== null ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr><p:spPr>${xf(x, y, w, h)}${type === 'title' || type === 'ctrTitle' || type === 'body' ? '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' : ''}</p:spPr><p:txBody><a:bodyPr${body}><a:normAutofit/></a:bodyPr><a:lstStyle>${lst}</a:lstStyle><a:p>${type === 'sldNum' ? '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld>' : `<a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r>`}</a:p></p:txBody></p:sp>`;
  const layoutXml = (name, type, sh) =>
    `${XML}<p:sldLayout ${NS} type="${type}" preserve="1"><p:cSld name="${name}"><p:spTree>${grp}${sh}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const no = id => lsp(id, 'Slide Number', 'sldNum', 12, W - 1.6, H - 0.5, 1, 0.3, '', ' anchor="ctr"');
  files['ppt/slideLayouts/slideLayout1.xml'] = layoutXml(
    'Title Slide',
    'title',
    lsp(
      2,
      'Title 1',
      'ctrTitle',
      null,
      X0 + 0.2,
      2.1,
      BW - 0.4,
      1.7,
      'Click to edit title',
      ' anchor="b"',
      '<a:lvl1pPr algn="l"><a:defRPr sz="4400" b="1"/></a:lvl1pPr>',
    ) +
      lsp(
        3,
        'Subtitle 2',
        'subTitle',
        1,
        X0 + 0.2,
        3.95,
        BW - 0.4,
        1.4,
        'Click to edit subtitle',
        '',
        '<a:lvl1pPr marL="0" indent="0" algn="l"><a:buNone/><a:defRPr sz="2000"><a:solidFill><a:srgbClr val="555B66"/></a:solidFill></a:defRPr></a:lvl1pPr>',
      ),
  );
  files['ppt/slideLayouts/slideLayout2.xml'] = layoutXml(
    'Title and Content',
    'obj',
    lsp(2, 'Title 1', 'title', null, X0, 0.45, BW, 0.95, 'Click to edit title') +
      lsp(3, 'Content 2', null, 1, X0, BY, BW, BH, 'Click to edit text') +
      no(4),
  );
  files['ppt/slideLayouts/slideLayout3.xml'] = layoutXml(
    'Title Only',
    'titleOnly',
    lsp(2, 'Title 1', 'title', null, X0, 0.45, BW, 0.95, 'Click to edit title') + no(3),
  );
  files['ppt/slideLayouts/slideLayout4.xml'] = layoutXml('Blank', 'blank', no(2));
  const lvl = (i, m) =>
    `<a:lvl${i + 1}pPr marL="${m}" indent="-228600" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="${i ? 300 : 700}"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="•"/><a:defRPr sz="${[1800, 1600, 1500, 1400, 1400][i]}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${i + 1}pPr>`;
  const master = `<p:txStyles><p:titleStyle><a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="95000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/><a:defRPr sz="3000" b="1" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${[285750, 571500, 857250, 1143000, 1428750].map((m, i) => lvl(i, m)).join('')}</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:otherStyle></p:txStyles>`;
  const MAP =
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const BG = '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>';
  files['ppt/slideMasters/slideMaster1.xml'] =
    `${XML}<p:sldMaster ${NS}><p:cSld>${BG}<p:spTree>${grp}${lsp(2, 'Title 1', 'title', null, X0, 0.45, BW, 0.95, 'Click to edit title', ' vert="horz" lIns="0" tIns="0" rIns="0" bIns="0" anchor="b"')}${lsp(3, 'Text 2', 'body', 1, X0, BY, BW, BH, 'Click to edit text', ' vert="horz" lIns="0" tIns="0" rIns="0" bIns="0"')}${lsp(4, 'Slide Number', 'sldNum', 12, W - 1.6, H - 0.5, 1, 0.3, '', ' vert="horz" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"', '<a:lvl1pPr algn="r"><a:defRPr sz="1000"><a:solidFill><a:srgbClr val="6B7280"/></a:solidFill></a:defRPr></a:lvl1pPr>')}</p:spTree></p:cSld>${MAP}<p:sldLayoutIdLst>${[1, 2, 3, 4].map(i => `<p:sldLayoutId id="${2147483648 + i}" r:id="rId${i}"/>`).join('')}</p:sldLayoutIdLst>${master}</p:sldMaster>`;
  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = relXml([
    ...[1, 2, 3, 4].map(i => ['slideLayout', `../slideLayouts/slideLayout${i}.xml`]),
    ['theme', '../theme/theme1.xml'],
  ]);
  for (const i of [1, 2, 3, 4])
    files[`ppt/slideLayouts/_rels/slideLayout${i}.xml.rels`] = relXml([['slideMaster', '../slideMasters/slideMaster1.xml']]);
  const f3 = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const ln =
    '<a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>';
  const cl = (k, v) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`;
  const theme = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Interchange"><a:themeElements><a:clrScheme name="Interchange">${cl('dk1', '1B1D21')}${cl('lt1', 'FFFFFF')}${cl('dk2', '2B3240')}${cl('lt2', 'EEF1F5')}${cl('accent1', '0A5CFF')}${cl('accent2', '00A05A')}${cl('accent3', 'FFB400')}${cl('accent4', 'E6261F')}${cl('accent5', '6B4EE6')}${cl('accent6', '5A6472')}${cl('hlink', '0B57D0')}${cl('folHlink', '6B4EE6')}</a:clrScheme><a:fontScheme name="Interchange"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${f3}${f3}${f3}</a:fillStyleLst><a:lnStyleLst>${ln}${ln}${ln}</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${f3}${f3}${f3}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  files['ppt/theme/theme1.xml'] = theme;
  if (anyNotes) {
    files['ppt/theme/theme2.xml'] = theme;
    files['ppt/notesMasters/notesMaster1.xml'] =
      `${XML}<p:notesMaster ${NS}><p:cSld>${BG}<p:spTree>${grp}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr>${xf(0.75, 1.2, 6, 3.4)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr>${xf(0.75, 4.8, 6, 4)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Notes</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>${MAP}<p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle></p:notesMaster>`;
    files['ppt/notesMasters/_rels/notesMaster1.xml.rels'] = relXml([['theme', '../theme/theme2.xml']]);
  }
  const pr = [
    ['slideMaster', 'slideMasters/slideMaster1.xml'],
    ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`]),
    ...(anyNotes ? [['notesMaster', 'notesMasters/notesMaster1.xml']] : []),
    ['presProps', 'presProps.xml'],
    ['viewProps', 'viewProps.xml'],
    ['theme', 'theme/theme1.xml'],
    ['tableStyles', 'tableStyles.xml'],
  ];
  files['ppt/_rels/presentation.xml.rels'] = relXml(pr);
  files['ppt/presentation.xml'] =
    `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${anyNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="rId${slides.length + 2}"/></p:notesMasterIdLst>` : ''}<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${E(W)}" cy="${E(H)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  files['ppt/presProps.xml'] = `${XML}<p:presentationPr ${NS}/>`;
  files['ppt/viewProps.xml'] = `${XML}<p:viewPr ${NS}/>`;
  files['ppt/tableStyles.xml'] =
    `${XML}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`;
  files['docProps/core.xml'] = coreProps(doc.meta || {});
  files['docProps/app.xml'] =
    `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Interchange</Application><Slides>${slides.length}</Slides></Properties>`;
  files['_rels/.rels'] =
    `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${R}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const CT = {
    slides: 'slide',
    slideLayouts: 'slideLayout',
    slideMasters: 'slideMaster',
    notesSlides: 'notesSlide',
    notesMasters: 'notesMaster',
  };
  files['[Content_Types].xml'] =
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>${Object.keys(
      files,
    )
      .filter(f => /^ppt\/[^_]*\.xml$/.test(f))
      .map(f => {
        const m = /^ppt\/(\w+)\//.exec(f);
        const t = m
          ? m[1] === 'theme'
            ? 'application/vnd.openxmlformats-officedocument.theme+xml'
            : `application/vnd.openxmlformats-officedocument.presentationml.${CT[m[1]]}+xml`
          : f === 'ppt/presentation.xml'
            ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'
            : `application/vnd.openxmlformats-officedocument.presentationml.${f.slice(4, -4)}+xml`;
        return `<Override PartName="/${f}" ContentType="${t}"/>`;
      })
      .join(
        '',
      )}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const ord = ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml'];
  return zipFiles(Object.fromEntries([...ord, ...Object.keys(files).filter(k => !ord.includes(k))].map(k => [k, files[k]])));
}
