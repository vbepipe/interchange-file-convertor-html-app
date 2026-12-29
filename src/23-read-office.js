/**
 * @file Readers: OpenDocument, PowerPoint and EPUB
 *
 * Reads .odt, .odp, .pptx and .epub.
 */

/** Reads OpenDocument text (.odt) and slides (.odp). */
class OdfReader {
  constructor(files, env = {}) {
    this.files = files;
    this.env = env;
    this.notes = {};
    this.n = 0;
    this.lists = new Map();
    this.styles = new Map();
    const get = p => {
      try {
        return files[p] ? parseXml(files[p]).documentElement : null;
      } catch {
        return null;
      }
    };
    this.content = get('content.xml');
    this.stylesXml = get('styles.xml');
    this.metaXml = get('meta.xml');
    if (!this.content) throw new UserError('This OpenDocument file has no readable content. It may be damaged or password-protected.');
    for (const root of [this.stylesXml, this.content])
      for (const sec of [kid(root, 'styles'), kid(root, 'automatic-styles')]) for (const s of sec?.children || []) this.addStyle(s);
  }
  /** Remembers what a style asks for. */
  addStyle(s) {
    const name = attr(s, 'name');
    if (s.localName === 'list-style') {
      const lv = {};
      for (const l of s.children)
        lv[+attr(l, 'level')] = {
          ordered: l.localName === 'list-level-style-number',
          fmt: attr(l, 'num-format'),
          glyph: attr(l, 'bullet-char'),
          start: +(attr(l, 'start-value') || 1),
        };
      this.lists.set(name, lv);
      return;
    }
    if (s.localName !== 'style' && s.localName !== 'default-style') return;
    const t = kid(s, 'text-properties');
    const p = kid(s, 'paragraph-properties');
    const c = kid(s, 'table-cell-properties');
    const o = {
      parent: attr(s, 'parent-style-name'),
      list: attr(s, 'list-style-name'),
      outline: attr(s, 'default-outline-level'),
      display: attr(s, 'display-name') || name,
    };
    if (t) {
      const w = attr(t, 'font-weight');
      if (w) o.b = /bold|[6-9]00/.test(w);
      const i = attr(t, 'font-style');
      if (i) o.i = i !== 'normal';
      const u = attr(t, 'text-underline-style');
      if (u) o.u = u !== 'none';
      const st = attr(t, 'text-line-through-style') || attr(t, 'text-line-through-type');
      if (st) o.s = st !== 'none';
      const pos = attr(t, 'text-position');
      if (pos) o.pos = /^(super|\d)/.test(pos) && !/^0/.test(pos) ? 'sup' : /^(sub|-)/.test(pos) ? 'sub' : null;
      const col = attr(t, 'color');
      if (col) o.color = col;
      const bg = attr(t, 'background-color');
      if (bg) o.bg = bg;
      const f = attr(t, 'font-name') || attr(t, 'font-family');
      if (f) o.font = f;
      const sz = attr(t, 'font-size');
      if (/pt$/.test(sz || '')) o.size = parseFloat(sz);
      if (attr(t, 'display') === 'none') o.hidden = true;
    }
    if (p) {
      const a = attr(p, 'text-align');
      if (a) o.align = { center: 'center', end: 'right', right: 'right', justify: 'justify' }[a];
      if (attr(p, 'break-before') === 'page') o.pageBefore = true;
      if (attr(p, 'border-bottom') && attr(p, 'border-bottom') !== 'none') o.rule = true;
    }
    if (c) {
      const bg = attr(c, 'background-color');
      if (bg && bg !== 'transparent') o.cellBg = bg;
    }
    this.styles.set(s.localName === 'default-style' ? '*' + attr(s, 'family') : name, o);
  }
  /** A style with everything it inherits. */
  style(name) {
    const chain = [];
    let s = this.styles.get(name);
    let n = 0;
    while (s && n++ < 12) {
      chain.unshift(s);
      s = this.styles.get(s.parent);
    }
    return Object.assign(
      { names: uniq([name || '', ...chain.map(x => x.display || '')].map(x => x.replace(/_20_/g, ' ').toLowerCase())) },
      ...chain.map(({ parent, display, ...x }) => x),
    );
  }
  /** The formatting of a stretch of text, from its style. */
  marks(st, cx) {
    const m = {};
    if (st.b && !cx.heading) m.b = true;
    if (st.i && !cx.heading) m.i = true;
    if (st.s) m.s = true;
    if (st.pos) m[st.pos] = true;
    if (cx.link) m.link = cx.link;
    else {
      if (st.u) m.u = true;
      const c = cx.heading ? null : inkColor(colorHex(st.color));
      if (c) m.color = c;
    }
    const bg = colorHex(st.bg);
    if (bg && luminance(bg) > 0.35 && luminance(bg) < 0.96) m.hl = bg;
    if (MONO_FONT.test(st.font || '')) m.code = true;
    if (st.size && this.body && !cx.heading && Math.abs(st.size - this.body) >= 1) m.size = st.size;
    return m;
  }
  /** The inline content of a paragraph. */
  inlines(node, st, cx, emit) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        if (n.data && !st.hidden) emit(run(n.data, this.marks(st, cx)));
        continue;
      }
      if (n.nodeType !== 1) continue;
      switch (n.localName) {
        case 'span':
          this.inlines(n, { ...st, ...this.style(attr(n, 'style-name')) }, cx, emit);
          break;
        case 'a':
          this.inlines(n, st, { ...cx, link: attr(n, 'href') }, emit);
          break;
        case 's':
          emit(run('\u00a0'.repeat(clamp(+(attr(n, 'c') || 1) - 1, 1, 200)) + ' ', this.marks(st, cx)));
          break;
        case 'tab':
          emit(run(' ', this.marks(st, cx)));
          break;
        case 'line-break':
          emit({ t: 'br' });
          break;
        case 'note': {
          const id = `n${++this.n}`;
          this.notes[id] = this.blocks(kid(n, 'note-body'));
          emit({ t: 'note', id });
          break;
        }
        case 'frame':
        case 'g':
        case 'custom-shape':
        case 'rect':
          this.frame(n, cx, emit);
          break;
        case 'bookmark':
        case 'bookmark-start': {
          const id = attr(n, 'name');
          if (id) emit({ t: 'text', v: '', anchor: id });
          break;
        }
        case 'annotation':
        case 'annotation-end':
        case 'tracked-changes':
        case 'change':
        case 'change-start':
        case 'change-end':
          break;
        case 'ruby':
          this.inlines(kid(n, 'ruby-base') || n, st, cx, emit);
          break;
        default:
          this.inlines(n, st, cx, emit);
      }
    }
  }
  /** A frame: a picture, a text box or an embedded formula. */
  frame(n, cx, emit) {
    const len = v => {
      const m = /^([\d.]+)(cm|mm|in|pt|px)?$/.exec(v || '');
      return m ? +m[1] * { cm: 37.795, mm: 3.7795, in: 96, pt: 4 / 3, px: 1 }[m[2] || 'px'] : 0;
    };
    const w = len(attr(n, 'width'));
    const h = len(attr(n, 'height'));
    const alt = kid(n, 'desc')?.textContent.trim() || kid(n, 'title')?.textContent.trim() || '';
    let done = false;
    for (const c of n.children) {
      if (c.localName === 'image' && !done) {
        const href = attr(c, 'href') || '';
        let bytes = this.files[href.replace(/^\.\//, '')];
        const b = kid(c, 'binary-data');
        if (b) bytes = b64ToBytes(b.textContent);
        const mime = bytes && (sniffImage(bytes) || IMG_MIME[splitName(href).ext]);
        if (bytes && mime && !/emf|wmf|svm/.test(mime)) {
          emit(fitImage({ t: 'img', bytes, mime, alt, ...(w ? { w } : {}), ...(h ? { h } : {}), ...(cx.link ? { link: cx.link } : {}) }));
          done = true;
        }
      } else if (c.localName === 'text-box') this.extra.push(...this.blocks(c));
      else if (c.localName === 'object' && !done) {
        const m =
          kid(c, 'math') ||
          (() => {
            try {
              const f = this.files[`${(attr(c, 'href') || '').replace(/^\.\/|\/$/g, '')}/content.xml`];
              const d = f && parseXml(f).documentElement;
              return d?.localName === 'math' ? d : null;
            } catch {
              return null;
            }
          })();
        if (m) {
          emit({ t: 'math', tex: mathmlToTex(m) });
          done = true;
        }
      } else if (c.localName === 'table') this.extra.push(...this.table(c));
      else if (c.localName === 'p' && n.localName !== 'frame') this.extra.push(...this.para(c));
      else if (/^(frame|g|custom-shape)$/.test(c.localName)) this.frame(c, cx, emit);
    }
  }
  /** One paragraph or heading. */
  para(n, extra = {}) {
    const st = this.style(attr(n, 'style-name'));
    const names = st.names || [];
    const level = n.localName === 'h' ? +(attr(n, 'outline-level') || 1) : 0;
    if (names.some(x => /^contents( \d+| heading)$|^table of contents/.test(x))) return [];
    const title = names.includes('title');
    const c = [];
    const keep = this.extra;
    this.extra = [];
    this.inlines(n, level || title ? {} : st, { heading: level > 0 || title }, x => c.push(x));
    const more = this.extra;
    this.extra = keep;
    const ids = c.filter(x => x.anchor).map(x => x.anchor);
    const body = c.filter(x => !x.anchor);
    const out = [];
    if (st.pageBefore && !level) out.push({ t: 'page' });
    const only = body.filter(x => x.t !== 'text' || x.v.trim());
    if (level || title)
      out.push(
        head(title ? 1 : level, body, {
          ...(title ? { title: true } : {}),
          ...(st.align ? { align: st.align } : {}),
          ...(ids.length ? { ids } : {}),
        }),
      );
    else if (only.length === 1 && only[0].t === 'math') out.push({ t: 'math', tex: only[0].tex });
    else if (isBlank(tidyInlines(body)) && (st.rule || names.includes('horizontal line'))) out.push({ t: 'hr' });
    else {
      const p = para(body, extra);
      if (st.align) p.align = st.align;
      if (ids.length) p.ids = ids;
      const last = this.out?.[this.out.length - 1];
      if (names.some(x => /^preformatted text$|source|code/.test(x))) {
        const t = plain(body).replace(/\u00a0/g, ' ');
        if (last?.t === 'code' && last.odf) last.text += '\n' + t;
        else out.push({ t: 'code', lang: '', odf: true, text: t || ' ' });
      } else if (names.some(x => /^(quotations|quote|block quotation|intense quote|block text)$/.test(x))) {
        if (last?.t === 'quote' && last.odf) last.blocks.push(p);
        else out.push({ t: 'quote', odf: true, blocks: [p] });
      } else out.push(p);
    }
    out.push(...more);
    return out;
  }
  /** The blocks inside an element. */
  blocks(node) {
    const out = [];
    const keep = this.out;
    this.out = out;
    if (!node) return out;
    for (const n of node.children) {
      switch (n.localName) {
        case 'p':
        case 'h':
          out.push(...this.para(n));
          break;
        case 'list': {
          const l = this.list(n, 1);
          if (l) out.push(l);
          break;
        }
        case 'table':
          out.push(...this.table(n));
          break;
        case 'section':
        case 'index-body':
          append(out, this.blocks(n));
          this.out = out;
          break;
        case 'frame':
        case 'g':
        case 'custom-shape': {
          const c = [];
          const k = this.extra;
          this.extra = [];
          this.frame(n, {}, x => c.push(x));
          if (c.length) out.push(para(c));
          out.push(...this.extra);
          this.extra = k;
          break;
        }
        case 'table-of-content':
        case 'tracked-changes':
        case 'sequence-decls':
        case 'forms':
          break;
      }
    }
    this.out = keep;
    return out;
  }
  /** A list, with the lists inside its items. */
  list(n, depth, inherited) {
    const name = attr(n, 'style-name') || inherited;
    const def = this.lists.get(name)?.[depth] || {};
    const items = [];
    for (const it of n.children) {
      if (it.localName !== 'list-item' && it.localName !== 'list-header') continue;
      const blocks = [];
      const keep = this.out;
      this.out = blocks;
      for (const c of it.children) {
        if (c.localName === 'list') {
          const l = this.list(c, depth + 1, name);
          if (l) blocks.push(l);
        } else if (c.localName === 'p' || c.localName === 'h') blocks.push(...this.para(c));
        else if (c.localName === 'table') blocks.push(...this.table(c));
      }
      this.out = keep;
      items.push({ blocks });
    }
    if (!items.length) return null;
    return {
      t: 'list',
      ordered: !!def.ordered,
      ...(def.ordered
        ? {
            start: +(attr(n.children[0], 'start-value') || def.start || 1),
            ...({ a: { style: 'lower-alpha' }, A: { style: 'upper-alpha' }, i: { style: 'lower-roman' }, I: { style: 'upper-roman' } }[
              def.fmt
            ] || {}),
          }
        : {}),
      items,
    };
  }
  /** A table, with merged and repeated cells. */
  table(n) {
    const rows = [];
    let headRows = 0;
    const take = (p, isHead) => {
      for (const r of p.children) {
        if (r.localName === 'table-header-rows') take(r, true);
        else if (/^table-(rows|row-group)$/.test(r.localName)) take(r, isHead);
        else if (r.localName === 'table-row') {
          const row = [];
          for (const c of r.children) {
            if (c.localName !== 'table-cell') continue;
            const rep = Math.min(+(attr(c, 'number-columns-repeated') || 1), 60);
            const st = this.style(attr(c, 'style-name'));
            const cell = { blocks: this.blocks(c) };
            const sp = clamp(+attr(c, 'number-columns-spanned') || 1, 1, 1000);
            const rs = clamp(+attr(c, 'number-rows-spanned') || 1, 1, 5000);
            if (sp > 1) cell.span = sp;
            if (rs > 1) cell.rspan = rs;
            const bg = colorHex(st.cellBg);
            if (bg && luminance(bg) < 0.97) cell.bg = bg;
            const al = uniq(cell.blocks.map(b => b.align || ''));
            if (al.length === 1 && (al[0] === 'right' || al[0] === 'center')) {
              cell.align = al[0];
              cell.blocks.forEach(b => {
                delete b.align;
              });
            }
            for (let i = 0; i < rep; i++) row.push(i ? { ...cell } : cell);
          }
          if (row.length) {
            rows.push(row);
            if (isHead) headRows++;
          }
        }
      }
    };
    take(n, false);
    if (!rows.length) return [];
    if (rows.length === 1 && rows[0].length === 1) return rows[0][0].blocks;
    if (!headRows && rows.length > 1) {
      const bold = r =>
        r.some(c => c.blocks.length) && r.every(c => c.blocks.every(b => b.c && b.c.every(x => x.t !== 'text' || !x.v.trim() || x.b)));
      if (bold(rows[0]) && !bold(rows[1])) headRows = 1;
    }
    if (headRows)
      rows
        .slice(0, headRows)
        .flat()
        .forEach(c =>
          eachBlock(c.blocks, b =>
            b.c?.forEach(x => {
              if (x.t === 'text') delete x.b;
            }),
          ),
        );
    return [{ t: 'table', head: headRows, rows, align: [] }];
  }
  /** The whole file as a document. */
  read() {
    const body = kid(this.content, 'body');
    const text = kid(body, 'text');
    const pres = kid(body, 'presentation');
    this.extra = [];
    const dp = this.style('Standard');
    const base = this.styles.get('*paragraph') || {};
    this.body = dp.size || base.size || 12;
    const m = kid(this.metaXml, 'meta');
    const g = n => kid(m, n)?.textContent.trim() || '';
    const meta = { title: g('title'), author: g('initial-creator') || g('creator'), subject: g('subject'), created: g('creation-date') };
    let blocks;
    if (pres) {
      blocks = [];
      kids(pres, 'page').forEach((pg, i) => {
        if (i) blocks.push({ t: 'page', soft: true });
        const fr = kids(pg, 'frame');
        const ti = fr.find(f => attr(f, 'class') === 'title');
        const title = ti ? blocksText(this.blocks(kid(ti, 'text-box')), ' ').trim() : '';
        blocks.push(head(i ? 2 : 1, title || `Slide ${i + 1}`, { slide: true }));
        for (const f of pg.children) {
          if (f === ti || f.localName === 'notes' || /date-time|footer|page-number/.test(attr(f, 'class') || '')) continue;
          const w = { children: [f] };
          append(blocks, this.blocks(w));
        }
      });
    } else blocks = this.blocks(text || body);
    const doc = mkDoc(blocks, meta);
    doc.notes = this.notes;
    if (pres) {
      doc.slides = true;
      eachInline(doc, n => {
        delete n.size;
      });
    } else {
      const pl = this.stylesXml && [...this.stylesXml.getElementsByTagName('*')].find(x => x.localName === 'page-layout-properties');
      const cm = v => {
        const q = /^([\d.]+)(cm|mm|in|pt)$/.exec(v || '');
        return q ? +q[1] * { cm: 28.346, mm: 2.8346, in: 72, pt: 1 }[q[2]] : 0;
      };
      const w = cm(attr(pl, 'page-width'));
      const h = cm(attr(pl, 'page-height'));
      if (w && h) doc.page = { w, h };
    }
    if (!doc.blocks.some(b => b.t === 'h')) promoteHeadings(doc.blocks, this.body);
    doc.typo = { serif: SERIF_FONT.test(dp.font || base.font || '') && !/sans/i.test(dp.font || base.font || ''), size: this.body };
    return tidyDoc(doc);
  }
}

/* ---------- PowerPoint (.pptx) ---------- */

/** Reads PowerPoint slides: titles, text in reading order, tables, pictures, chart numbers and speaker notes. */
class PptxReader {
  constructor(files, env = {}) {
    this.pk = new OfficePackage(files);
    this.env = env;
    this.losses = new Set();
    this.path = this.pk.byType('', 'officeDocument') || 'ppt/presentation.xml';
    this.root = this.pk.part(this.path);
    if (!this.root) throw new UserError('This PowerPoint file has no readable slides inside. It may be damaged.');
  }
  /** The whole file as a document, one heading for each slide. */
  read() {
    const rels = this.pk.rels(this.path);
    const sz = kid(this.root, 'sldSz');
    const blocks = [];
    let n = 0;
    for (const s of kids(kid(this.root, 'sldIdLst'), 'sldId')) {
      const path = rels.get([...s.attributes].find(a => a.localName === 'id' && a.name.includes(':'))?.value)?.target;
      const root = this.pk.part(path);
      if (!root) continue;
      if (attr(root, 'show') === '0') {
        this.losses.add('hidden');
        continue;
      }
      if (n++) blocks.push({ t: 'page', soft: true });
      blocks.push(...this.slide(root, path, n));
    }
    const doc = mkDoc(blocks, this.pk.props(), { slides: true, losses: [...this.losses] });
    const w = (+attr(sz, 'cx') || 12192000) / 12700;
    const h = (+attr(sz, 'cy') || 6858000) / 12700;
    doc.page = { w, h, slide: true };
    return tidyDoc(doc);
  }
  /** One slide as blocks, in reading order. */
  slide(root, path, n) {
    this.at = path;
    const layout = this.pk.byType(path, 'slideLayout');
    const master = layout && this.pk.byType(layout, 'slideMaster');
    this.lay = { layout: this.pk.part(layout), master: this.pk.part(master) };
    const items = [];
    let title = null;
    let order = 0;
    const visit = (tree, place = b => b) => {
      for (const s of tree.children) {
        if (s.localName === 'AlternateContent') {
          const c = kid(s, 'Choice');
          const f = kid(s, 'Fallback');
          visit((c && [...c.getElementsByTagName('*')].some(x => /^(txBody|blip|tbl)$/.test(x.localName)) ? c : f) || s, place);
          continue;
        }
        if (!/^(sp|pic|graphicFrame|grpSp|cxnSp)$/.test(s.localName)) continue;
        const nv = [...s.children].find(x => /^nv/.test(x.localName));
        const pr = kid(nv, 'cNvPr');
        const ph = kid(kid(nv, 'nvPr'), 'ph');
        const type = ph ? attr(ph, 'type') || 'body' : null;
        if (attr(pr, 'hidden') === '1' || /^(dt|ftr|sldNum|hdr)$/.test(type || '')) continue;
        const own = this.box(s, ph);
        const box = own && place(own);
        const y = box ? box.y : order * 10;
        const x = box ? box.x : 0;
        order++;
        if (s.localName === 'grpSp') {
          const inner = this.group(s);
          visit(s, inner ? b => place(inner(b)) : place);
          continue;
        }
        if (s.localName === 'sp') {
          const tb = kid(s, 'txBody');
          if (!tb) continue;
          const b = this.text(tb, type, ph, s);
          if (/^(title|ctrTitle)$/.test(type || '') && !title) {
            const c = [];
            b.forEach((p, i) => {
              if (i) c.push(run(' '));
              if (p.c) c.push(...p.c.filter(q => q.t !== 'br'));
            });
            if (!isBlank(c)) title = { c, main: type === 'ctrTitle' };
            continue;
          }
          if (b.length) items.push({ y, x, h: box?.h || 0, b, sub: type === 'subTitle' });
        } else if (s.localName === 'pic') {
          const blip = [...s.getElementsByTagName('*')].find(q => q.localName === 'blip');
          const img = this.pk.picture(
            this.pk.rels(path).get(attr(blip, 'embed') || attr(blip, 'link')),
            (box?.w || 0) / 9525,
            (box?.h || 0) / 9525,
            attr(pr, 'descr') || '',
          );
          const src = kid(kid(s, 'blipFill'), 'srcRect');
          if (img && src) {
            const f = k => (+attr(src, k) || 0) / 1e5;
            const c = { l: f('l'), t: f('t'), r: f('r'), b: f('b') };
            if (Math.max(c.l, c.t, c.r, c.b) > 0.005) img.crop = c;
          }
          if (img) items.push({ y, x, h: box?.h || 0, b: [para([img])] });
        } else if (s.localName === 'graphicFrame') {
          const all = [...s.getElementsByTagName('*')];
          const tbl = all.find(q => q.localName === 'tbl');
          const chart = all.find(q => q.localName === 'chart' && attr(q, 'id'));
          const dgm = all.find(q => q.localName === 'relIds');
          if (tbl) items.push({ y, x, h: 0, b: this.table(tbl) });
          else if (chart) {
            const t = this.pk.chart(this.pk.rels(path).get(attr(chart, 'id'))?.target);
            if (t) {
              this.losses.add('chart');
              items.push({ y, x, h: 0, b: [t] });
            }
          } else if (dgm) {
            const list = this.pk.smartArt(this.pk.rels(path).get(attr(dgm, 'dm'))?.target);
            if (list) items.push({ y, x, h: 0, b: [list] });
          }
        }
      }
    };
    const tree = kid(kid(root, 'cSld'), 'spTree');
    if (tree) visit(tree);
    // reading order: rows from top to bottom, left to right inside a row
    items.sort((a, b) => {
      const same = Math.abs(a.y - b.y) < Math.max(228600, Math.min(a.h, b.h) * 0.3);
      return same ? a.x - b.x || a.y - b.y : a.y - b.y;
    });
    const out = [head(n === 1 ? 1 : 2, title ? title.c : `Slide ${n}`, { slide: true, ...(title ? {} : { auto: true }) })];
    for (const it of items) out.push(...it.b);
    const np = this.pk.byType(path, 'notesSlide');
    const nr = np && this.env.notes !== false && this.pk.part(np);
    if (nr) {
      const body = [...nr.getElementsByTagName('*')]
        .filter(q => q.localName === 'sp')
        .find(
          q =>
            attr(
              [...q.getElementsByTagName('*')].find(z => z.localName === 'ph'),
              'type',
            ) === 'body',
        );
      const keep = this.at;
      this.at = np;
      const b = body && kid(body, 'txBody') ? this.text(kid(body, 'txBody'), 'notes') : [];
      this.at = keep;
      if (b.some(p => p.t !== 'p' || !isBlank(tidyInlines(p.c))))
        out.push({ t: 'quote', notes: true, blocks: [para([run('Speaker notes', { b: true })]), ...b] });
    }
    return out;
  }
  /** Where a shape sits, from itself, its layout or its master. */
  box(s, ph) {
    const read = n => {
      const x = kid(kid(n, 'spPr') || kid(n, 'grpSpPr') || n, 'xfrm');
      const o = kid(x, 'off');
      const e = kid(x, 'ext');
      return o && e ? { x: +attr(o, 'x'), y: +attr(o, 'y'), w: +attr(e, 'cx'), h: +attr(e, 'cy') } : null;
    };
    let b = read(s);
    if (b || !ph) return b;
    for (const r of [this.lay.layout, this.lay.master]) {
      const m = this.match(r, ph);
      b = m && read(m);
      if (b) return b;
    }
    return null;
  }
  /** Shapes in a group are placed in the group's own coordinates. Returns a function that moves a box to the slide's. */
  group(s) {
    const x = kid(kid(s, 'grpSpPr'), 'xfrm');
    const part = (name, a, b) => {
      const e = kid(x, name);
      return e && [+attr(e, a) || 0, +attr(e, b) || 0];
    };
    const off = part('off', 'x', 'y');
    const ext = part('ext', 'cx', 'cy');
    const from = part('chOff', 'x', 'y');
    const size = part('chExt', 'cx', 'cy');
    if (!off || !ext || !from || !size?.[0] || !size[1]) return null;
    const kx = ext[0] / size[0];
    const ky = ext[1] / size[1];
    return b => ({ x: off[0] + (b.x - from[0]) * kx, y: off[1] + (b.y - from[1]) * ky, w: b.w * kx, h: b.h * ky });
  }
  /** The placeholder of a layout or master that belongs to one on a slide. */
  match(root, ph) {
    if (!root || !ph) return null;
    const t = attr(ph, 'type') || 'body';
    const i = attr(ph, 'idx');
    const all = [...root.getElementsByTagName('*')].filter(q => q.localName === 'ph');
    const hit =
      all.find(q => i && attr(q, 'idx') === i) ||
      all.find(q => (attr(q, 'type') || 'body') === t) ||
      (t === 'ctrTitle' ? all.find(q => attr(q, 'type') === 'title') : null);
    let p = hit;
    while (p && p.localName !== 'sp' && p.localName !== 'pic') p = p.parentElement;
    return p;
  }
  /** Whether a paragraph shows a bullet: its own setting, then the shape, layout and master. */
  bullet(pPr, lvl, type, ph, shape) {
    const see = n => {
      if (!n) return null;
      if (kid(n, 'buNone')) return { none: true };
      const a = kid(n, 'buAutoNum');
      if (a) return { auto: attr(a, 'type') || 'arabicPeriod', start: +(attr(a, 'startAt') || 1) };
      if (kid(n, 'buChar') || kid(n, 'buBlip')) return { char: attr(kid(n, 'buChar'), 'char') || '•' };
      return null;
    };
    const lv = n => kid(n, `lvl${lvl + 1}pPr`);
    const body = r => kid(kid(r, 'txBody'), 'lstStyle');
    let b = see(pPr) || see(lv(body(shape)));
    if (b) return b;
    if (!ph && !type) return { none: true };
    if (/^(title|ctrTitle|notes)$/.test(type || '')) return { none: true };
    for (const r of [this.lay.layout, this.lay.master]) {
      b = see(lv(body(this.match(r, ph))));
      if (b) return b;
    }
    return see(lv(kid(kid(this.lay.master, 'txStyles'), 'bodyStyle'))) || { none: true };
  }
  /** The paragraphs of a shape, with nested lists. */
  text(tb, type, ph, shape) {
    const flat = [];
    const rels = this.pk.rels(this.at);
    for (const p of kids(tb, 'p')) {
      const pp = kid(p, 'pPr');
      const lvl = +(attr(pp, 'lvl') || 0);
      const c = [];
      for (const r of p.children) {
        if (r.localName === 'br') c.push({ t: 'br' });
        else if (r.localName === 'r' || r.localName === 'fld') {
          const rp = kid(r, 'rPr');
          const m = {};
          if (attr(rp, 'b') === '1' && !/itle/.test(type || '')) m.b = true;
          if (attr(rp, 'i') === '1') m.i = true;
          if (/^(sng|dbl)/.test(attr(rp, 'u') || '')) m.u = true;
          if (/Strike$/.test(attr(rp, 'strike') || '') && attr(rp, 'strike') !== 'noStrike') m.s = true;
          const bl = +(attr(rp, 'baseline') || 0);
          if (bl > 0) m.sup = true;
          else if (bl < 0) m.sub = true;
          if (MONO_FONT.test(attr(kid(rp, 'latin'), 'typeface') || '')) m.code = true;
          const l = rels.get(attr(kid(rp, 'hlinkClick'), 'id'));
          if (l?.external) {
            m.link = l.target;
            delete m.u;
          }
          c.push(run(kid(r, 't')?.textContent || '', m));
        } else if (/^(m|oMath|oMathPara|AlternateContent)$/.test(r.localName))
          for (const f of [r, ...r.getElementsByTagName('*')].filter(q => q.localName === 'oMath'))
            c.push({ t: 'math', tex: ommlToTex(f) });
      }
      if (isBlank(tidyInlines(c))) continue;
      const b = this.bullet(pp, lvl, type, ph, shape);
      const al = { ctr: 'center', r: 'right', just: 'justify' }[attr(pp, 'algn')];
      const block = para(c, al ? { align: al } : undefined);
      if (b.none) flat.push(block);
      else
        flat.push({
          li: {
            lvl,
            fmt: b.auto ? 'num' : 'bullet',
            value: b.start || 1,
            abs: b.auto || 'b',
            glyph: '',
            style: /alphaLc/.test(b.auto || '')
              ? 'lower-alpha'
              : /alphaUc/.test(b.auto || '')
                ? 'upper-alpha'
                : /romanLc/.test(b.auto || '')
                  ? 'lower-roman'
                  : /romanUc/.test(b.auto || '')
                    ? 'upper-roman'
                    : undefined,
          },
          block,
        });
    }
    return nestLevels(flat);
  }
  /** A table on a slide. */
  table(tbl) {
    const rows = kids(tbl, 'tr').map(tr => {
      const row = [];
      for (const tc of kids(tr, 'tc')) {
        if (attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1') continue;
        const cell = { blocks: this.text(kid(tc, 'txBody') || tc, 'cell') };
        const s = +(attr(tc, 'gridSpan') || 1);
        const r = +(attr(tc, 'rowSpan') || 1);
        if (s > 1) cell.span = s;
        if (r > 1) cell.rspan = r;
        row.push(cell);
      }
      return row;
    });
    const hd = attr(kid(tbl, 'tblPr'), 'firstRow') === '1' && rows.length > 1 ? 1 : 0;
    if (hd)
      rows[0].forEach(c =>
        eachBlock(c.blocks, b =>
          b.c?.forEach(x => {
            if (x.t === 'text') delete x.b;
          }),
        ),
      );
    return [{ t: 'table', head: hd, rows, align: [] }];
  }
}
/** Turns a flat run of levelled items into nested lists. */
function nestLevels(flat) {
  const out = [];
  let stack = [];
  for (const e of flat) {
    if (!e.li) {
      stack = [];
      out.push(e);
      continue;
    }
    const { lvl, fmt, style, value } = e.li;
    const ordered = fmt !== 'bullet';
    while (stack.length && stack[stack.length - 1].lvl > lvl) stack.pop();
    let top = stack[stack.length - 1];
    if (!top || top.lvl < lvl || top.list.ordered !== ordered) {
      if (top && top.lvl === lvl) {
        stack.pop();
        top = stack[stack.length - 1];
      }
      const list = { t: 'list', ordered, items: [], ...(ordered ? { start: value || 1, ...(style ? { style } : {}) } : {}) };
      (top ? top.item.blocks : out).push(list);
      stack.push((top = { lvl, list }));
    }
    top.item = { blocks: [e.block], ...(e.li.checked !== undefined ? { checked: e.li.checked } : {}) };
    top.list.items.push(top.item);
  }
  return out;
}

/* ---------- EPUB ---------- */

/** Reads an e-book: its chapters in order, each through the HTML reader. */
async function docFromEpub(files, env = {}) {
  const opfPath =
    (files['META-INF/container.xml'] &&
      attr(
        [...parseXml(files['META-INF/container.xml']).getElementsByTagName('*')].find(n => n.localName === 'rootfile'),
        'full-path',
      )) ||
    Object.keys(files).find(f => /\.opf$/i.test(f));
  if (!opfPath || !files[opfPath]) throw new UserError('This EPUB has no table of contents file inside, so its chapters cannot be found.');
  if (
    files['META-INF/encryption.xml'] &&
    /EncryptedData/.test(decodeText(files['META-INF/encryption.xml']).text) &&
    files['META-INF/rights.xml']
  )
    throw new UserError('This e-book is locked with DRM by its seller, so it can’t be converted.');
  const opf = parseXml(files[opfPath]).documentElement;
  const md = kid(opf, 'metadata');
  const g = n => [...(md?.getElementsByTagName('*') || [])].find(x => x.localName === n)?.textContent.trim() || '';
  const meta = {
    title: g('title'),
    author: kids(md, 'creator')
      .map(x => x.textContent.trim())
      .join(', '),
    lang: g('language'),
    publisher: g('publisher'),
    description: g('description').replace(/<[^>]+>/g, ''),
  };
  const man = new Map();
  for (const i of kids(kid(opf, 'manifest'), 'item'))
    man.set(attr(i, 'id'), {
      path: joinPath(opfPath, decodeUri(attr(i, 'href') || '')),
      type: attr(i, 'media-type'),
      props: attr(i, 'properties') || '',
    });
  const pages = kids(kid(opf, 'spine'), 'itemref')
    .map(r => ({ id: attr(r, 'idref'), linear: attr(r, 'linear') !== 'no', ...man.get(attr(r, 'idref')) }))
    .filter(s => s.path && files[s.path] && !/\bnav\b/.test(s.props));
  // pages outside the reading order, often notes, follow at the end when the text links to them
  const spine = pages.filter(s => s.linear);
  const aside = new Map(pages.filter(s => !s.linear).map(s => [s.path, s]));
  const blocks = [];
  const notes = {};
  const idOf = new Map(pages.map(s => [s.path, 'ch-' + slug(s.id)]));
  let remote = 0;
  for (const s of spine) {
    const text = decodeText(files[s.path]).text;
    let d = new DOMParser().parseFromString(text, 'application/xhtml+xml');
    if (d.getElementsByTagName('parsererror').length) d = new DOMParser().parseFromString(text, 'text/html');
    else
      d = new DOMParser().parseFromString(
        new XMLSerializer()
          .serializeToString(d.documentElement)
          .replace(/<([a-z][\w:]*)([^>]*)\/>/gi, (m, t, a) =>
            /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i.test(t) ? m : `<${t}${a}></${t}>`,
          ),
        'text/html',
      );
    for (const a of d.querySelectorAll('a[href]')) {
      const h = a.getAttribute('href');
      if (/^[a-z]+:/i.test(h) || h[0] === '#') continue;
      const [p, f] = h.split('#');
      const to = joinPath(s.path, decodeUri(p));
      if (!idOf.has(to)) continue;
      a.setAttribute('href', '#' + (f || idOf.get(to)));
      if (aside.has(to)) {
        spine.push(aside.get(to));
        aside.delete(to);
      }
    }
    const part = docFromHtml(d, { ...env, mainOnly: false, resolve: src => files[joinPath(s.path, decodeUri(src.split(/[?#]/)[0]))] });
    remote += part.remoteImages || 0;
    if (!part.blocks.length) continue;
    if (blocks.length) blocks.push({ t: 'page', soft: true });
    (part.blocks[0].ids ||= []).push(idOf.get(s.path));
    {
      const tag = slug(s.id) + '-';
      eachInline(part, n => {
        if (n.t === 'note') n.id = tag + n.id;
      });
      for (const k in part.notes) notes[tag + k] = part.notes[k];
    }
    append(blocks, part.blocks);
    await maybeBreathe();
  }
  const doc = mkDoc(blocks, meta);
  doc.notes = notes;
  doc.remoteImages = remote;
  doc.typo = { serif: true, size: 11 };
  doc.book = true;
  return tidyDoc(doc);
}
