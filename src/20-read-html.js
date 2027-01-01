/**
 * @file Reader: web pages
 *
 * Reads HTML into a document. Markdown, e-books, mail, saved pages, notebooks and pasted text go through it too.
 */

/** Any CSS colour as #rrggbb, or null when it is absent or see-through. */
const colorHex = (() => {
  let x;
  const cache = new Map();
  /** Any CSS colour as #rrggbb, or null when absent or see-through. */
  return css => {
    if (!css) return null;
    if (cache.has(css)) return cache.get(css);
    x ||= makeCanvas(1, 1).getContext('2d');
    x.fillStyle = '#010203';
    x.fillStyle = css;
    const v = x.fillStyle;
    let out = null;
    if (v[0] === '#') out = v === '#010203' && !/^#010203$/i.test(css.trim()) ? null : v;
    else {
      const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(v);
      if (m && +(m[4] ?? 1) > 0.25) out = '#' + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, '0')).join('');
    }
    cache.set(css, out);
    return out;
  };
})();
/** How bright a colour looks, from 0 (black) to 1 (white), as WCAG defines it. */
const luminance = hex => {
  const n = parseInt(hex.slice(1), 16);
  const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};

/** A text colour worth keeping: not black, not the dark greys sites use for body text, not too pale for white paper. */
const inkColor = (hex, onDark) => {
  if (!hex) return null;
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255];
  const l = luminance(hex);
  return l < 0.012 || (l < 0.2 && Math.max(...ch) - Math.min(...ch) < 24) || (l > 0.62 && !onDark) ? null : hex;
};

/** Elements that hold nothing to read. */
const HTML_SKIP = new Set(
  'script style template noscript head meta link title object embed applet param source track datalist colgroup col area map canvas'.split(
    ' ',
  ),
);
/** Menus, banners, share buttons and the like, left out when only the main article is wanted. */
const HTML_CHROME =
  'nav,aside,footer,form,dialog,button,select,[role=navigation],[role=banner],[role=contentinfo],[role=complementary],[role=search],[role=dialog],[aria-modal=true],[class*="cookie"],[id*="cookie"],[class*="share-"],[class*="social"],[class*="breadcrumb"],[class*="newsletter"],.sidebar,.advert,.ads,.ad,.noprint,.no-print,.sr-only,.visually-hidden,.skip-link';
/** Elements that start a new block of text. */
const HTML_BLOCK = new Set(
  'address article aside blockquote body center dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main menu nav ol p pre section summary table ul'.split(
    ' ',
  ),
);

/** Collects the few CSS rules that change meaning: weight, slant, alignment, hidden parts. */
function cssLookup(doc) {
  const wanted = [
    'font-weight',
    'font-style',
    'text-decoration',
    'text-decoration-line',
    'text-align',
    'vertical-align',
    'display',
    'visibility',
    'color',
    'background-color',
    'white-space',
    'break-before',
    'page-break-before',
    'break-after',
    'page-break-after',
    'font-family',
    'list-style-type',
  ];
  const map = new Map();
  let count = 0;
  for (const node of doc.querySelectorAll('style')) {
    if (node.media && (/print/.test(node.media) || !matchMedia(node.media).matches)) continue;
    let rules;
    try {
      if (deepest(node.textContent) > 30) continue; // thousands of blocks inside each other crash the browser
      const s = new CSSStyleSheet();
      s.replaceSync(node.textContent.replace(/@import[^;]+;/g, ''));
      rules = s.cssRules;
    } catch {
      continue;
    }
    const take = list => {
      for (const r of list) {
        if (r.media && !/print/.test(r.media.mediaText) && r.cssRules && matchMedia(r.media.mediaText).matches) {
          take(r.cssRules);
          continue;
        }
        if (!r.selectorText || count > 4000 || /:(hover|focus|active|before|after)|::/.test(r.selectorText)) continue;
        const set = wanted.filter(k => r.style.getPropertyValue(k));
        if (!set.length) continue;
        let hits;
        try {
          hits = doc.querySelectorAll(r.selectorText);
        } catch {
          continue;
        }
        count++;
        for (const el of hits) {
          const o = map.get(el) || {};
          for (const k of set) o[k] = r.style.getPropertyValue(k);
          map.set(el, o);
        }
      }
    };
    take(rules);
  }
  return el => {
    const o = map.get(el);
    const own = el.style;
    const get = k => own?.getPropertyValue(k) || o?.[k] || '';
    return get;
  };
}

/** Walks a parsed web page and turns it into blocks. Also the last step for Markdown, EPUB, e-mail and Word's paste format, which all arrive as HTML. */
class HtmlReader {
  constructor(doc, env = {}) {
    this.doc = doc;
    this.env = env;
    this.css = cssLookup(doc);
    this.notes = Object.create(null);
    this.remote = 0;
  }

  /** Finds footnote markers that point at a note elsewhere on the page, so both become a real note. */
  findNotes() {
    this.noteRefs = new Map();
    this.noteBodies = new Set();
    const seen = new Map();
    for (const a of this.doc.querySelectorAll('a[href*="#"]')) {
      const role = `${a.getAttribute('role') || ''} ${a.getAttribute('epub:type') || ''} ${a.className} ${a.id}`;
      const id = decodeUri(a.getAttribute('href').split('#')[1] || '');
      const looks =
        /noteref|footnote-ref|footnote-anchor/i.test(role) ||
        (/^(user-content-)?(fn|footnote|note|cite_note|endnote|sdfootnote|_ftn|_edn)[-_:.]?\w*/i.test(id) &&
          !/ref|anc|back/i.test(id) &&
          /^[\[(]?[\w*†‡]{1,4}[\])]?$/.test(a.textContent.trim()) &&
          (a.querySelector('sup') || a.closest('sup')));
      if (!id || !looks || /backlink|back/i.test(role)) continue;
      let body = this.doc.getElementById(id) || this.doc.getElementsByName(id)[0];
      if (!body || body.contains(a)) continue;
      if (/^(a|span|sup)$/.test(body.localName)) body = body.closest('li,p,aside,dd,div') || body;
      if (body.textContent.length > 4000 || /^(h\d|body|section|main)$/.test(body.localName)) continue;
      if (!seen.has(body)) seen.set(body, `h${seen.size + 1}`);
      this.noteRefs.set(a, seen.get(body));
      this.noteBodies.add(body);
    }
    for (const [body, id] of seen) {
      const c = body.cloneNode(true);
      for (const a of c.querySelectorAll('a'))
        if (
          /backlink|footnote-back|reversefootnote/i.test(`${a.getAttribute('role')} ${a.className}`) ||
          (/#.*(ref|anc|back)/i.test(a.getAttribute('href') || '') && a.textContent.trim().length < 5) ||
          a.getAttribute('name')
        )
          (a.closest('sup') && a.closest('sup').textContent.trim() === a.textContent.trim() ? a.closest('sup') : a).remove();
      this.notes[id] = this.children(c);
      const f = this.notes[id][0]?.c?.[0];
      if (f?.t === 'text') f.v = f.v.replace(/^\s*[\[(]?\d{1,3}[\]).:]+\s*/, '').replace(/^[.\s]+/, '');
    }
  }

  /** Reads an element's children into blocks. */
  children(node, marks = {}, ctx = {}) {
    const out = [];
    let line = [];
    const flush = () => {
      if (line.length) {
        const c = ctx.pre ? line : tidyInlines(line);
        if (!isBlank(c)) out.push(para(c, ctx.align ? { align: ctx.align } : undefined));
        line = [];
      }
    };
    const push = n => {
      if (n.t === 'br' && line.length && line[line.length - 1].t === 'br') {
        line.pop();
        flush();
        return;
      }
      line.push(n);
    };
    const text = (s, m) => {
      if (ctx.pre)
        s.split('\n').forEach((l, i) => {
          if (i) line.push({ t: 'br' });
          if (l) line.push(run(l.replace(/ {2}/g, ' \u00a0'), m));
        });
      else line.push(run(s, m));
    };

    const walk = (parent, m, cx) => {
      for (let n = parent.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) {
          if (n.data) text(n.data, m);
          continue;
        }
        if (n.nodeType !== 1) continue;
        const tag = n.localName;
        if (HTML_SKIP.has(tag) && !(tag === 'script' && /math\/tex/.test(n.type))) continue;
        if (this.noteRefs?.has(n) || (tag === 'sup' && n.children.length === 1 && this.noteRefs?.has(n.firstElementChild))) {
          line.push({ t: 'note', id: this.noteRefs.get(n) || this.noteRefs.get(n.firstElementChild) });
          continue;
        }
        if (
          this.noteBodies?.has(n) ||
          (this.noteBodies?.size &&
            /footnotes|endnotes/i.test(`${n.className} ${n.getAttribute('role') || ''} ${n.getAttribute('epub:type') || ''}`) &&
            [...n.querySelectorAll('li')].every(l => this.noteBodies.has(l)))
        )
          continue;
        const css = this.css(n);
        const display = css('display');
        if (n.hidden || display === 'none' || css('visibility') === 'hidden') continue;
        if (this.env.mainOnly && n.matches(HTML_CHROME) && !n.querySelector('h1')) continue;
        const breakBefore = /page/.test(css('break-before')) || /always|page/.test(css('page-break-before'));
        // an empty element that only ends the page
        const breakAfter = /page/.test(css('break-after')) || /always|page/.test(css('page-break-after'));
        if (breakBefore || (breakAfter && !n.textContent.trim() && !n.querySelector('img'))) {
          flush();
          out.push({ t: 'page' });
        }
        const mm = this.marks(n, tag, css, m, cx);
        const align =
          /^(center|right|justify)$/.exec(css('text-align') || n.getAttribute('align') || '')?.[1] ||
          (/^(left|start)$/.test(css('text-align')) ? undefined : tag === 'center' ? 'center' : cx.align);
        const inner = { ...cx, align, pre: /^pre/.test(css('white-space')) || cx.pre };

        // formulas, however the page wrote them
        const formula = (tex, block) => {
          if (!block) return push({ t: 'math', tex });
          flush();
          return out.push({ t: 'math', tex });
        };
        if (n.dataset?.tex !== undefined) {
          formula(n.dataset.tex, n.dataset.display);
          continue;
        }
        if (tag === 'script') {
          formula(n.textContent.trim(), /mode=display/.test(n.type));
          continue;
        }
        if (n.classList.contains('katex-html') || n.classList.contains('MJX_Assistive_MathML')) continue;
        if (n.classList.contains('math')) {
          const tex = /^\s*(\$\$?|\\\(|\\\[)([\s\S]+?)(?:\$\$?|\\\)|\\\])\s*$/.exec(n.textContent);
          if (tex) {
            formula(tex[2].trim(), tex[1] === '$$' || tex[1] === '\\[');
            continue;
          }
        }
        if (tag === 'math') {
          formula(mathmlToTex(n), n.getAttribute('display') === 'block' || n.closest('.katex-display'));
          continue;
        }
        if (tag === 'mjx-container') {
          const math = n.querySelector('math');
          if (math) formula(mathmlToTex(math), n.getAttribute('display') === 'true');
          continue;
        }
        if (n.dataset?.toc !== undefined) {
          flush();
          out.push({ t: 'toc' });
          continue;
        }
        if (n.dataset?.note !== undefined) {
          push({ t: 'note', id: n.dataset.note });
          continue;
        }

        switch (tag) {
          case 'br':
            push({ t: 'br' });
            break;
          case 'wbr':
            line.push(run('\u200b', m));
            break;
          case 'hr':
            flush();
            out.push({ t: 'hr' });
            break;
          case 'h1':
          case 'h2':
          case 'h3':
          case 'h4':
          case 'h5':
          case 'h6': {
            flush();
            const c = this.inlineOnly(n, { ...mm, b: undefined, size: undefined }, inner);
            if (!isBlank(c)) {
              const h = head(+tag[1], c);
              if (align) h.align = align;
              if (n.id) h.id = n.id;
              out.push(h);
            }
            break;
          }
          case 'ul':
          case 'ol':
          case 'menu':
          case 'dir':
            flush();
            {
              const l = this.list(n, mm, inner, css);
              if (l) out.push(l);
            }
            break;
          case 'dl':
            flush();
            out.push(...this.definitions(n, mm, inner));
            break;
          case 'table':
            flush();
            out.push(...this.table(n, mm, inner));
            break;
          case 'pre':
          case 'listing':
          case 'xmp':
            flush();
            {
              const b = this.code(n);
              if (b) out.push(b);
            }
            break;
          case 'blockquote': {
            flush();
            const b = this.children(n, mm, inner);
            if (b.length) out.push({ t: 'quote', blocks: b, ...(CALLS[n.dataset.call] ? { call: n.dataset.call } : {}) });
            break;
          }
          case 'img':
          case 'svg':
          case 'image': {
            const p = this.image(n, tag, css);
            if (p) {
              if (m.link) p.link = m.link;
              push(p);
            }
            break;
          }
          case 'figure': {
            flush();
            const b = this.children(n, mm, inner);
            append(out, b);
            break;
          }
          case 'figcaption': {
            flush();
            const b = this.children(n, mm, inner);
            for (const x of b)
              if (x.c)
                x.c.forEach(r => {
                  if (r.t === 'text') r.i = true;
                });
            append(out, b);
            break;
          }
          case 'summary': {
            flush();
            append(out, this.children(n, { ...mm, b: true }, inner));
            break;
          }
          case 'video':
          case 'audio':
          case 'iframe': {
            const src = n.getAttribute('src') || n.querySelector('source')?.getAttribute('src');
            if (/^https?:/.test(src || '')) push(run(n.title || src, { link: src }));
            break;
          }
          case 'input':
            if (/^(checkbox|radio)$/.test(n.type)) {
              if (!n.closest('li')) line.push(run(n.hasAttribute('checked') ? '☑ ' : '☐ ', m));
            } else if (!/^(hidden|submit|button|password)$/.test(n.type) && n.value) line.push(run(n.value, m));
            break;
          case 'textarea':
            if (n.value) line.push(run(n.value, m));
            break;
          case 'select': {
            const o = n.querySelector('option[selected]') || n.querySelector('option');
            if (o) line.push(run(o.textContent.trim(), m));
            break;
          }
          case 'q':
            line.push(run('“', m));
            walk(n, mm, inner);
            line.push(run('”', m));
            break;
          case 'ruby':
            line.push(
              run(
                [...n.childNodes]
                  .filter(x => !/^(rt|rp)$/.test(x.localName || ''))
                  .map(x => x.textContent)
                  .join(''),
                m,
              ),
            );
            break;
          default: {
            const mso = /mso-list:\s*l\d+ level(\d+)/.exec(n.getAttribute('style') || '');
            if (tag === 'p' && mso) {
              flush();
              this.wordListItem(n, +mso[1], mm, inner, out);
              break;
            }
            const block = HTML_BLOCK.has(tag) || /^(block|flex|grid|table|list-item|flow-root)$/.test(display);
            if (!block || display === 'inline') {
              const keep = [ctx.pre, ctx.align];
              ctx.pre = inner.pre;
              walk(n, mm, inner);
              [ctx.pre, ctx.align] = keep;
              break;
            }
            flush();
            append(out, this.children(n, mm, inner));
            break;
          }
        }
      }
    };
    ctx = { ...ctx };
    walk(node, marks, ctx);
    flush();
    return out;
  }

  /** The formatting an element adds to the text inside it, from its tag and its styles. */
  marks(n, tag, css, m, cx) {
    const x = { ...m };
    switch (tag) {
      case 'b':
      case 'strong':
        x.b = true;
        break;
      case 'i':
      case 'em':
      case 'cite':
      case 'var':
      case 'dfn':
        x.i = true;
        break;
      case 'u':
      case 'ins':
        x.u = true;
        break;
      case 's':
      case 'strike':
      case 'del':
        x.s = true;
        break;
      case 'code':
      case 'kbd':
      case 'samp':
      case 'tt':
        x.code = true;
        break;
      case 'sub':
        x.sub = true;
        delete x.sup;
        break;
      case 'sup':
        x.sup = true;
        delete x.sub;
        break;
      case 'mark':
        x.hl = '#fff2a8';
        break;
      case 'font': {
        const c = colorHex(n.getAttribute('color'));
        if (c) x.color = c;
        break;
      }
      case 'a': {
        const h = (n.getAttribute('href') || '').trim();
        if (h && !unsafeLink(h)) x.link = this.url(h);
        break;
      }
    }
    const w = css('font-weight');
    if (w) {
      if (w === 'normal' || w === '400' || +w < 550) delete x.b;
      else if (/bold/.test(w) || +w >= 600) x.b = true;
    }
    const st = css('font-style');
    if (st) {
      if (st === 'normal') delete x.i;
      else x.i = true;
    }
    const d = css('text-decoration') || css('text-decoration-line');
    if (d) {
      if (/none/.test(d)) {
        delete x.u;
        delete x.s;
      }
      if (/underline/.test(d) && !x.link) x.u = true;
      if (/line-through/.test(d)) x.s = true;
    }
    const va = css('vertical-align');
    if (va === 'super') x.sup = true;
    else if (va === 'sub') x.sub = true;
    else if (va === 'baseline' && tag !== 'sup' && tag !== 'sub') {
      delete x.sup;
      delete x.sub;
    }
    if (tag !== 'a' && !x.link) {
      const c = colorHex(css('color'));
      if (c) {
        const k = inkColor(c, cx.dark);
        if (k) x.color = k;
        else delete x.color;
      }
    }
    if (/^(span|font|em|strong|b|i|u|a|code|mark)$/.test(tag)) {
      const bg = colorHex(css('background-color'));
      if (bg && tag !== 'code') {
        const l = luminance(bg);
        if (l > 0.35 && l < 0.95) x.hl = bg;
        else if (tag === 'mark' && l >= 0.95) delete x.hl;
      }
    }
    if (/mono|courier|consolas/i.test(css('font-family')) && tag === 'span') x.code = true;
    return x;
  }

  /** An address as the document should keep it: anchors within the page stay as they are, the rest is made complete. */
  url(h) {
    if (this.env.base && !/^([a-z][a-z\d+.-]*:|#)/i.test(h))
      try {
        return new URL(h, this.env.base).href;
      } catch {
        /* keep */
      }
    return h;
  }

  /** Headings and list labels: everything inside as one line of inline content. */
  inlineOnly(node, marks, ctx) {
    const b = this.children(node, marks, { ...ctx, align: undefined });
    const c = [];
    const add = list =>
      list.forEach(x => {
        if (x.c) {
          if (c.length) c.push({ t: 'br' });
          c.push(...x.c);
        } else if (x.t === 'math') c.push(x);
        else if (x.t === 'quote') add(x.blocks);
        else if (x.t === 'list') x.items.forEach(i => add(i.blocks));
      });
    add(b);
    return tidyInlines(c);
  }

  /** A list element, with the lists inside its items. */
  list(node, marks, ctx, css) {
    const ordered = node.localName === 'ol';
    const items = [];
    const inner = { ...ctx, align: undefined };
    for (const li of node.children) {
      if (HTML_SKIP.has(li.localName) || li.hidden || this.css(li)('display') === 'none') continue;
      if (/^(ul|ol|menu)$/.test(li.localName)) {
        const sub = this.list(li, marks, inner, this.css(li));
        if (sub) (items[items.length - 1] || (items.push({ blocks: [] }), items[0])).blocks.push(sub);
        continue;
      }
      const blocks = this.children(li, this.marks(li, 'li', this.css(li), marks, inner), inner);
      const item = { blocks };
      const box = li.querySelector('input[type=checkbox]');
      if (box && box.closest('li') === li) item.checked = box.hasAttribute('checked') || box.checked;
      if (blocks.length || item.checked !== undefined) items.push(item);
    }
    if (!items.length) return null;
    const type = node.getAttribute('type');
    const ls = css?.('list-style-type') || '';
    const style =
      { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' }[type] ||
      (/alpha|latin|roman/.test(ls) ? ls.replace('latin', 'alpha') : undefined);
    return {
      t: 'list',
      ordered,
      start: ordered ? parseInt(node.getAttribute('start') || '1', 10) || 1 : undefined,
      ...(style && ordered ? { style } : {}),
      items,
    };
  }

  /** Paragraphs that Word marks as list items when text is pasted from it. */
  wordListItem(p, level, marks, ctx, out) {
    let label = '';
    for (const s of p.querySelectorAll('span'))
      if (/mso-list:\s*Ignore/i.test(s.getAttribute('style') || '')) {
        label = s.textContent.trim();
        s.remove();
        break;
      }
    const ordered = /^[(]?[\da-zA-Z]{1,4}[.)]/.test(label);
    const item = { blocks: this.children(p, marks, ctx) };
    let list = out[out.length - 1];
    if (list?.t !== 'list' || !list.word) {
      list = { t: 'list', ordered, start: 1, items: [], word: true };
      out.push(list);
    }
    for (let d = 1; d < level && list.items.length; d++) {
      const last = list.items[list.items.length - 1];
      let sub = last.blocks[last.blocks.length - 1];
      if (sub?.t !== 'list') {
        sub = { t: 'list', ordered, start: 1, items: [] };
        last.blocks.push(sub);
      }
      list = sub;
    }
    list.items.push(item);
  }

  /** A definition list: terms in bold, explanations indented below them. */
  definitions(node, marks, ctx) {
    const items = [];
    let cur = null;
    const read = parent => {
      for (const n of parent.children) {
        if (n.localName === 'dt') {
          cur = { blocks: [para(this.inlineOnly(n, { ...marks, b: true }, ctx))] };
          items.push(cur);
        } else if (n.localName === 'dd') {
          const b = this.children(n, marks, ctx);
          if (!cur) items.push((cur = { blocks: [] }));
          const f = cur.blocks[0];
          if (cur.blocks.length === 1 && f?.t === 'p' && b[0]?.t === 'p' && !cur.open) {
            f.c.push(run(': '), ...b.shift().c);
            cur.open = true;
          }
          cur.blocks.push(...b);
        } else if (n.localName === 'div') read(n);
      }
    };
    read(node);
    return items.length ? [{ t: 'list', ordered: false, items: items.map(({ blocks }) => ({ blocks })) }] : [];
  }

  /** A table element. Tables that only arrange a page become plain blocks. */
  table(node, marks, ctx) {
    const trs = [...node.rows];
    const role = node.getAttribute('role');
    const cells = trs.flatMap(r => [...r.cells]);
    const nested = !!node.querySelector('table');
    const single = trs.every(r => r.cells.length <= 1);
    if (role === 'presentation' || role === 'none' || nested || (single && !cells.some(c => c.localName === 'th')) || cells.length < 2) {
      const cap = node.caption ? this.children(node.caption, marks, ctx) : [];
      return [
        ...cap,
        ...cells.flatMap(c => this.children(c, this.marks(c, c.localName, this.css(c), marks, ctx), { ...ctx, align: undefined })),
      ];
    }
    const rows = [];
    const align = [];
    let headRows = 0;
    let open = true;
    for (const tr of trs) {
      if (tr.hidden || this.css(tr)('display') === 'none') continue;
      const row = [];
      const inHead = tr.parentElement?.localName === 'thead';
      const allTh = tr.cells.length > 0 && [...tr.cells].every(c => c.localName === 'th');
      const rowBg = colorHex(this.css(tr)('background-color') || tr.getAttribute('bgcolor'));
      for (const td of tr.cells) {
        const css = this.css(td);
        if (css('display') === 'none') continue;
        const bg = colorHex(css('background-color') || td.getAttribute('bgcolor')) || rowBg;
        const dark = bg && luminance(bg) < 0.3;
        const cell = {
          blocks: this.children(td, this.marks(td, td.localName, css, marks, { ...ctx, dark }), { ...ctx, align: undefined, dark }),
        };
        const al = /^(center|right|left)$/.exec(css('text-align') || td.getAttribute('align') || '')?.[1];
        if (al && al !== 'left') cell.align = al;
        if (td.colSpan > 1) cell.span = Math.min(td.colSpan, 200);
        if (td.rowSpan > 1) cell.rspan = Math.min(td.rowSpan, 5000);
        if (bg && luminance(bg) < 0.97) cell.bg = bg;
        if (td.localName === 'th' && !(inHead || allTh)) cell.th = true;
        row.push(cell);
      }
      if (!row.length) continue;
      rows.push(row);
      if (open && (inHead || allTh)) headRows++;
      else open = false;
    }
    if (!rows.length) return [];
    const t = { t: 'table', head: headRows < rows.length ? headRows : 0, rows, align };
    // one alignment for a whole column is stored once
    const body = rows.slice(t.head);
    if (body.length && rows.every(r => r.length === rows[0].length))
      rows[0].forEach((_, c) => {
        const a = uniq(body.map(r => r[c].align));
        if (a.length === 1 && a[0]) align[c] = a[0];
      });
    if (node.caption) t.caption = node.caption.textContent.replace(/\s+/g, ' ').trim();
    return [t];
  }

  /** A code block with its language, if a class names it. */
  code(node) {
    const c = node.cloneNode(true);
    for (const br of c.querySelectorAll('br')) br.replaceWith('\n');
    for (const x of c.querySelectorAll('.lineno,.line-number,.ln,button')) x.remove();
    const cls = `${node.className} ${node.querySelector('code')?.className || ''} ${node.parentElement?.className || ''}`;
    const lang = /(?:language|lang|highlight-source|brush:\s*)-?([\w+#-]+)/i.exec(cls)?.[1] || node.dataset?.lang || '';
    const text = c.textContent;
    return text.trim() ? { t: 'code', lang: lang === 'none' || lang === 'plaintext' ? '' : lang, text } : null;
  }

  /** A picture element, from inside the file, from beside it, or as a link. */
  image(n, tag, css) {
    const px = v => {
      const k = parseFloat(v);
      return k > 0 && !/%/.test(v) ? k : undefined;
    };
    // a share of the page is taken from the width of a usual text column; in a cell there is no telling
    const share = /^(\d+(?:\.\d+)?)%$/.exec(n.getAttribute('width') || n.style?.width || '')?.[1];
    const w =
      share && share < 100 && !n.closest('td,th') ? share * 6.6 : px(n.getAttribute('width') || css('width') || n.style?.width || '');
    const h = px(n.getAttribute('height') || css('height') || n.style?.height || '');
    if (tag === 'svg') {
      if ((w && w <= 32) || n.getAttribute('aria-hidden') === 'true') return null;
      const c = n.cloneNode(true);
      c.querySelectorAll('script,foreignObject').forEach(x => x.remove());
      c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const text = new XMLSerializer().serializeToString(c);
      const s = svgSize(text);
      return {
        t: 'img',
        bytes: utf8(text),
        mime: 'image/svg+xml',
        w: w || s.w,
        h: h || s.h,
        alt: n.querySelector('title')?.textContent.trim() || n.getAttribute('aria-label') || '',
      };
    }
    const alt = (n.getAttribute('alt') || n.getAttribute('title') || '').trim();
    const src = (n.getAttribute('src') || n.getAttribute('data-src') || attr(n, 'href') || '').trim();
    if (!src || /^[\s\0-\x1f]*(javascript|vbscript):/i.test(src)) return null;
    if (w && h && w <= 2 && h <= 2) return null;
    const img = { t: 'img', alt };
    if (w) img.w = w;
    if (h) img.h = h;
    const m = /^data:(image\/[\w.+-]+)?((?:;[\w=-]+)*),/i.exec(src);
    if (m) {
      try {
        const body = src.slice(m[0].length);
        img.bytes = /;base64/i.test(m[2]) ? b64ToBytes(decodeUri(body)) : utf8(decodeUri(body));
        img.mime = sniffImage(img.bytes) || m[1];
      } catch {
        return null;
      }
    } else {
      const got = this.env.resolve?.(src);
      if (got) {
        img.bytes = got;
        img.mime = sniffImage(got);
        img.name = fileName(decodeUri(src.split(/[?#]/)[0]).replace(/\\/g, '/'));
      } else {
        img.url = this.url(src);
        this.remote++;
      }
    }
    if (img.bytes) fitImage(img);
    return img.bytes && !img.mime && !img.name ? null : img;
  }
}
/** Fills in the display size of a picture (CSS pixels) from whatever is known. */
function fitImage(img) {
  const s = img.bytes && imageSize(img.bytes, img.mime);
  if (!s || !s.w || !s.h) {
    img.w ||= 200;
    img.h ||= 150;
    return img;
  }
  if (img.w && !img.h) img.h = (img.w * s.h) / s.w;
  else if (img.h && !img.w) img.w = (img.h * s.w) / s.h;
  else if (!img.w) {
    img.w = s.w;
    img.h = s.h;
  }
  return img;
}

/**
 * Reads a web page. env: { mainOnly, base, resolve(path) } where resolve returns the bytes of a picture or style sheet that the page
 * names, when they came along with it.
 */
function docFromHtml(html, env = {}) {
  const d = typeof html === 'string' ? parseMarkup(html, 'text/html') : html;
  for (const link of env.resolve ? d.querySelectorAll('link[rel~=stylesheet i][href]:not([rel~=alternate i])') : []) {
    const css = env.resolve(link.getAttribute('href'));
    if (!css) continue;
    const style = d.createElement('style');
    if (link.media) style.media = link.media;
    style.textContent = decodeText(css).text;
    link.replaceWith(style);
  }
  const meta = {};
  const m = n => d.querySelector(`meta[name="${n}" i],meta[property="${n}" i]`)?.content?.trim();
  meta.title = d.title?.trim() || m('og:title') || '';
  meta.author = m('author') || m('article:author') || '';
  meta.description = m('description') || '';
  if (d.documentElement.lang) meta.lang = d.documentElement.lang;
  const base = d.querySelector('base[href]')?.getAttribute('href') || d.querySelector('link[rel=canonical]')?.getAttribute('href');
  if (/^https?:/.test(base || '')) env.base ||= base;
  let root = d.body || d.documentElement;
  if (env.mainOnly) {
    const pick = [...d.querySelectorAll('main,[role=main],article')].filter(x => x.textContent.trim().length > 200);
    const best = pick.sort((a, b) => b.textContent.length - a.textContent.length)[0];
    if (best && best.textContent.length > root.textContent.length * 0.25) root = best;
  }
  const reader = new HtmlReader(d, env);
  reader.findNotes();
  const doc = mkDoc(reader.children(root, {}, {}), meta);
  doc.notes = reader.notes;
  doc.remoteImages = reader.remote;
  doc.reader = reader;
  return doc;
}
