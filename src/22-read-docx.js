/**
 * @file Reader: Word
 *
 * Reads .docx: styles, numbering, fields, notes, pictures, text boxes and tables.
 */

/** Letters typed in the old Symbol font, and the real characters they show. */
const SYMBOL_FONT = (() => {
  const m = {};
  const put = (from, chars) =>
    [...chars].forEach((c, i) => {
      m[from + i] = c;
    });
  put(0x41, 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ');
  put(0x61, 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ');
  Object.assign(m, {
    0x22: '∀',
    0x24: '∃',
    0x27: '∋',
    0x2d: '−',
    0x40: '≅',
    0x5e: '⊥',
    0xa3: '≤',
    0xa5: '∞',
    0xab: '↔',
    0xac: '←',
    0xad: '↑',
    0xae: '→',
    0xaf: '↓',
    0xb0: '°',
    0xb1: '±',
    0xb2: '″',
    0xb3: '≥',
    0xb4: '×',
    0xb5: '∝',
    0xb6: '∂',
    0xb7: '•',
    0xb8: '÷',
    0xb9: '≠',
    0xba: '≡',
    0xbb: '≈',
    0xbc: '…',
    0xc4: '⊗',
    0xc5: '⊕',
    0xc6: '∅',
    0xc7: '∩',
    0xc8: '∪',
    0xcc: '⊂',
    0xcd: '⊆',
    0xce: '∈',
    0xcf: '∉',
    0xd0: '∠',
    0xd1: '∇',
    0xd2: '®',
    0xd3: '©',
    0xd4: '™',
    0xd5: '∏',
    0xd6: '√',
    0xd7: '⋅',
    0xd8: '¬',
    0xd9: '∧',
    0xda: '∨',
    0xdb: '⇔',
    0xdc: '⇐',
    0xde: '⇒',
    0xe5: '∑',
    0xf2: '∫',
  });
  return m;
})();
/** The same for Wingdings, for the signs that people use most. */
const WINGDINGS = {
  0x28: '☎',
  0x2a: '✉',
  0x46: '☞',
  0x4a: '☺',
  0x4c: '☹',
  0x6c: '●',
  0x6e: '■',
  0x6f: '☐',
  0x71: '❑',
  0x72: '❒',
  0x73: '⬧',
  0x75: '◆',
  0x76: '❖',
  0x77: '◆',
  0x9f: '•',
  0xa7: '▪',
  0xa8: '☐',
  0xd8: '➢',
  0xdf: '←',
  0xe0: '→',
  0xe1: '↑',
  0xe2: '↓',
  0xe8: '➔',
  0xf0: '⇨',
  0xfb: '✗',
  0xfc: '✓',
  0xfd: '☒',
  0xfe: '☑',
};
/** The real character behind a letter set in a symbol font. */
const symbolChar = (font, code) => {
  const c = code & 0xff;
  if (/wingdings/i.test(font || '')) return WINGDINGS[c] || '•';
  if (/symbol/i.test(font || '')) return SYMBOL_FONT[c] || String.fromCharCode(c);
  return code >= 0xf000 && code < 0xf100 ? WINGDINGS[c] || '•' : String.fromCharCode(code);
};
/** Typeface names that mean code. */
const MONO_FONT =
  /courier|consolas|\bmono\b|mono$|menlo|monaco|lucida console|source code|fira code|cascadia|jetbrains|inconsolata|typewriter|lettergothic|andale/i;
/** Typeface names with serifs, so that the result can use a similar face. */
const SERIF_FONT =
  /times|georgia|garamond|cambria|palatino|bookman|book antiqua|century|baskerville|didot|minion|serif(?!.*sans)|roman|tiempos|caslon|charter|cmr\d|lmroman|nimbusrom|libertin/i;
/** Word's named highlight colours. */
const WORD_HIGHLIGHT = {
  yellow: '#ffff00',
  green: '#00ff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  blue: '#0000ff',
  red: '#ff0000',
  darkBlue: '#00008b',
  darkCyan: '#008b8b',
  darkGreen: '#006400',
  darkMagenta: '#8b008b',
  darkRed: '#8b0000',
  darkYellow: '#808000',
  darkGray: '#a9a9a9',
  lightGray: '#d3d3d3',
  black: '#000000',
};

/** 12 becomes xii. Numbers that Roman numerals cannot show stay as they are. */
const toRoman = n => {
  if (!(n >= 1 && n < 4000)) return String(n);
  let s = '';
  for (const [v, r] of [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ])
    while (n >= v) {
      s += r;
      n -= v;
    }
  return s;
};
/** 27 becomes aa, as in Word's lists. */
const toLetters = n => {
  let s = '';
  while (n > 0) {
    n--;
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
};
/** The label of a list item in a given style. */
const listNumber = (n, style) => {
  switch (style) {
    case 'lower-alpha':
      return toLetters(n);
    case 'upper-alpha':
      return toLetters(n).toUpperCase();
    case 'lower-roman':
      return toRoman(n);
    case 'upper-roman':
      return toRoman(n).toUpperCase();
    default:
      return String(n);
  }
};
/** Word's numbering styles by the names this program uses. */
const WORD_NUMFMT = { lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' };

/** Resolves a relative path inside a package, such as ../media/image1.png. */
const joinPath = (base, target) => {
  if (target[0] === '/') return target.slice(1);
  const p = base.split('/').slice(0, -1);
  for (const s of target.split('/')) {
    if (s === '..') p.pop();
    else if (s && s !== '.') p.push(s);
  }
  return p.join('/');
};

/** Shared by .docx and .pptx: parts, relationships and media of an Office package. */
class OfficePackage {
  constructor(files) {
    this.files = files;
    this.xml = new Map();
    this.relCache = new Map();
    this.lower = null;
  }
  /** The bytes of one part, whichever way its name is written. */
  file(path) {
    if (this.files[path]) return this.files[path];
    this.lower ||= Object.fromEntries(Object.keys(this.files).map(k => [k.toLowerCase(), k]));
    const k = this.lower[decodeUri(path).toLowerCase()];
    return k ? this.files[k] : null;
  }
  /** One part as XML, or null. */
  part(path) {
    if (!this.xml.has(path)) {
      const b = path && this.file(path);
      let d = null;
      if (b)
        try {
          d = parseXml(b).documentElement;
        } catch {
          d = null;
        }
      this.xml.set(path, d);
    }
    return this.xml.get(path);
  }
  /** The relationships of a part: id to {target, type, external}. */
  rels(path) {
    if (!this.relCache.has(path)) {
      const i = path.lastIndexOf('/');
      const d = this.part(`${path.slice(0, i + 1)}_rels/${path.slice(i + 1)}.rels`);
      const m = new Map();
      for (const r of kids(d, 'Relationship'))
        m.set(attr(r, 'Id'), {
          type: (attr(r, 'Type') || '').split('/').pop(),
          external: attr(r, 'TargetMode') === 'External',
          target: attr(r, 'TargetMode') === 'External' ? attr(r, 'Target') : joinPath(path, attr(r, 'Target') || ''),
        });
      this.relCache.set(path, m);
    }
    return this.relCache.get(path);
  }
  /** The part that a relationship type leads to. */
  byType(path, type) {
    for (const r of this.rels(path).values()) if (r.type === type) return r.target;
    return null;
  }
  /** Title, author and the other details of the file. */
  props() {
    const c = this.part('docProps/core.xml');
    const m = {};
    if (!c) return m;
    const g = n => kid(c, n)?.textContent.trim() || '';
    m.title = g('title');
    m.author = g('creator');
    m.subject = g('subject');
    m.keywords = g('keywords');
    m.description = g('description');
    m.created = g('created');
    if (/^(word document|document|microsoft word.*|untitled|title|powerpoint presentation|presentation|slide 1)$/i.test(m.title))
      m.title = '';
    if (/^(python-docx|user|admin|microsoft office user)$/i.test(m.author)) m.author = '';
    return m;
  }
  /** The picture that a relationship leads to, as an inline piece. */
  picture(rel, w, h, alt) {
    if (!rel) return null;
    const img = { t: 'img', alt: alt || '' };
    if (w > 0) img.w = w;
    if (h > 0) img.h = h;
    if (rel.external) {
      if (!/^https?:/.test(rel.target)) return null;
      img.url = rel.target;
      return img;
    }
    const bytes = this.file(rel.target);
    if (!bytes) return null;
    img.bytes = bytes;
    img.mime = sniffImage(bytes) || IMG_MIME[splitName(rel.target).ext];
    return img.mime ? fitImage(img) : null;
  }
  /** The texts of a SmartArt drawing, as a list, or null. */
  smartArt(path) {
    const all = (n, name) => [...n.getElementsByTagName('*')].filter(x => x.localName === name);
    const d = this.part(path);
    if (!d) return null;
    const texts = all(d, 'pt')
      .filter(p => !/^(pres|parTrans|sibTrans)$/.test(attr(p, 'type') || ''))
      .map(p =>
        all(p, 't')
          .map(t => t.textContent)
          .join(''),
      )
      .filter(Boolean);
    return texts.length ? { t: 'list', ordered: false, items: texts.map(t => ({ blocks: [para(t)] })) } : null;
  }
  /** The numbers behind a chart, as a table: charts themselves are drawn by Office, not stored as pictures. */
  chart(path) {
    const d = this.part(path);
    if (!d) return null;
    const all = (n, name) => [...n.getElementsByTagName('*')].filter(x => x.localName === name);
    const pts = n => {
      const o = [];
      if (n)
        for (const p of all(n, 'pt')) {
          const i = +attr(p, 'idx');
          if (i < 50000) o[i] = kid(p, 'v')?.textContent ?? '';
        }
      return o;
    };
    const ser = all(d, 'ser');
    if (!ser.length) return null;
    const cats = pts(kid(ser[0], 'cat') || kid(ser[0], 'xVal'));
    const cols = ser.map((s, i) => ({ name: pts(kid(s, 'tx'))[0] || `Series ${i + 1}`, v: pts(kid(s, 'val') || kid(s, 'yVal')) }));
    const n = Math.max(cats.length, ...cols.map(c => c.v.length));
    if (!n) return null;
    const t = all(d, 'title')[0];
    const title = t
      ? all(t, 't')
          .map(x => x.textContent)
          .join('')
      : '';
    return {
      t: 'table',
      head: 1,
      caption: title ? `Chart: ${title}` : 'Chart data',
      rows: [
        [cellOf(''), ...cols.map(c => cellOf(c.name))],
        ...Array.from({ length: n }, (_, i) => [
          cellOf(cats[i] ?? String(i + 1)),
          ...cols.map(c => cellOf(c.v[i] === undefined ? '' : String(+Number(c.v[i]).toPrecision(12) || c.v[i]))),
        ]),
      ],
    };
  }
}

/** Reads a Word document. Works out styles, numbering and fields, then turns paragraphs and tables into blocks. */
class DocxReader {
  constructor(files, env = {}) {
    this.pk = new OfficePackage(files);
    this.env = env;
    this.notes = Object.create(null);
    this.fields = [];
    this.losses = new Set();
    this.path = this.pk.byType('', 'officeDocument') || 'word/document.xml';
    this.root = this.pk.part(this.path);
    if (!this.root) throw new UserError('This Word file has no readable document inside. It may be damaged.');
    this.readStyles();
    this.readNumbering();
  }
  /** The value of a setting such as <w:b w:val="0"/>. */
  val(n, name) {
    return attr(kid(n, name), 'val');
  }

  /** Reads the style sheet. */
  readStyles() {
    this.styles = new Map();
    this.cache = new Map();
    const d = this.pk.part(this.pk.byType(this.path, 'styles') || 'word/styles.xml');
    const def = kid(d, 'docDefaults');
    this.defRpr = this.rpr(kid(kid(def, 'rPrDefault'), 'rPr'));
    for (const s of kids(d, 'style')) {
      const id = attr(s, 'styleId');
      const type = attr(s, 'type');
      this.styles.set(id, {
        id,
        type,
        name: (this.val(s, 'name') || id || '').trim(),
        base: this.val(s, 'basedOn'),
        rpr: this.rpr(kid(s, 'rPr')),
        ppr: this.ppr(kid(s, 'pPr')),
        tbl: kids(s, 'tblStylePr').map(x => attr(x, 'type')),
      });
      if (type === 'paragraph' && /^(1|true)$/.test(attr(s, 'default') || '')) this.normal = id;
    }
    const theme = this.pk.part(this.pk.byType(this.path, 'theme') || 'word/theme/theme1.xml');
    const minor = theme && [...theme.getElementsByTagName('*')].find(n => n.localName === 'minorFont');
    this.themeFont = attr(kid(minor, 'latin'), 'typeface') || '';
    const n = this.style(this.normal);
    this.body = n.rpr.sz || this.defRpr.sz || 10;
    this.fontName = n.rpr.font || this.defRpr.font || this.themeFont;
  }
  /** A style by its id, with everything it inherits. */
  style(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const chain = [];
    for (let s = this.styles.get(id), n = 0; s && n < 12; s = this.styles.get(s.base), n++) chain.unshift(s);
    const out = {
      id,
      name: chain[chain.length - 1]?.name || '',
      names: chain.map(s => s.name),
      rpr: Object.assign({}, ...chain.map(s => s.rpr)),
      ppr: Object.assign({}, ...chain.map(s => s.ppr)),
    };
    this.cache.set(id, out);
    return out;
  }
  /** The formatting that run properties ask for. */
  rpr(n) {
    const o = {};
    if (!n) return o;
    const flag = (e, k) => {
      const x = kid(n, e);
      if (x) o[k] = !/^(0|false|off)$/i.test(attr(x, 'val') ?? '1');
    };
    flag('b', 'b');
    flag('i', 'i');
    flag('strike', 's');
    flag('dstrike', 's');
    flag('caps', 'caps');
    flag('vanish', 'vanish');
    const u = kid(n, 'u');
    if (u) o.u = (attr(u, 'val') || 'single') !== 'none';
    const v = this.val(n, 'vertAlign');
    if (v) o.vert = v;
    const h = this.val(n, 'highlight');
    if (h) o.hl = WORD_HIGHLIGHT[h] || null;
    const sh = kid(n, 'shd');
    const fill = attr(sh, 'fill');
    if (fill && /^[\da-f]{6}$/i.test(fill) && !/^f{6}$/i.test(fill)) o.shade = '#' + fill.toLowerCase();
    const c = this.val(n, 'color');
    if (c) o.color = /^[\da-f]{6}$/i.test(c) ? '#' + c.toLowerCase() : null;
    const sz = parseFloat(this.val(n, 'sz'));
    if (sz) o.sz = sz / 2;
    const f = kid(n, 'rFonts');
    if (f) {
      const a = attr(f, 'ascii') || attr(f, 'hAnsi');
      if (a) o.font = a;
      else if (attr(f, 'asciiTheme')) o.font = undefined;
    }
    const st = this.val(n, 'rStyle');
    if (st) o.style = st;
    return o;
  }
  /** What paragraph properties say: style, level, list, alignment, indents. */
  ppr(n) {
    const o = {};
    if (!n) return o;
    const ol = this.val(n, 'outlineLvl');
    if (ol !== null) o.outline = +ol;
    const jc = this.val(n, 'jc');
    if (jc) o.jc = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[jc] || null;
    const np = kid(n, 'numPr');
    if (np) o.num = { id: this.val(np, 'numId'), lvl: this.val(np, 'ilvl') };
    const ind = kid(n, 'ind');
    if (ind) o.left = +(attr(ind, 'left') || attr(ind, 'start') || 0);
    const pb = kid(n, 'pageBreakBefore');
    if (pb) o.pageBefore = !/^(0|false)$/.test(attr(pb, 'val') ?? '1');
    const bd = kid(n, 'pBdr');
    if (bd) o.rule = !!(kid(bd, 'bottom') || kid(bd, 'top')) && !kid(bd, 'left');
    return o;
  }

  /** Reads how each list counts and which bullet it uses. */
  readNumbering() {
    const d = this.pk.part(this.pk.byType(this.path, 'numbering') || 'word/numbering.xml');
    this.abs = new Map();
    this.nums = new Map();
    this.count = new Map();
    this.started = new Set();
    const level = l => ({
      i: +attr(l, 'ilvl'),
      fmt: this.val(l, 'numFmt') || 'decimal',
      text: this.val(l, 'lvlText') ?? '',
      start: +(this.val(l, 'start') ?? 1),
      pStyle: this.val(l, 'pStyle'),
      left: +(attr(kid(kid(l, 'pPr'), 'ind'), 'left') || attr(kid(kid(l, 'pPr'), 'ind'), 'start') || 0),
      font: attr(kid(kid(l, 'rPr'), 'rFonts'), 'ascii') || '',
      legal: !!kid(l, 'isLgl'),
    });
    for (const a of kids(d, 'abstractNum')) {
      const lv = [];
      for (const l of kids(a, 'lvl')) {
        const x = level(l);
        lv[x.i] = x;
      }
      this.abs.set(attr(a, 'abstractNumId'), { levels: lv, link: this.val(a, 'numStyleLink') });
    }
    for (const n of kids(d, 'num')) {
      const over = {};
      for (const o of kids(n, 'lvlOverride')) {
        const i = +attr(o, 'ilvl');
        over[i] = { start: this.val(o, 'startOverride'), lvl: kid(o, 'lvl') ? level(kid(o, 'lvl')) : null };
      }
      this.nums.set(attr(n, 'numId'), { abs: this.val(n, 'abstractNumId'), over });
    }
  }
  /** Advances a numbered paragraph's counter and returns its label. */
  number(id, lvl) {
    const num = this.nums.get(id);
    if (!num) return null;
    let abs = this.abs.get(num.abs);
    if (abs && !abs.levels.length && abs.link) {
      const via = this.style(abs.link).ppr.num?.id;
      const n2 = via && this.nums.get(via);
      if (n2) abs = this.abs.get(n2.abs) || abs;
    }
    const def = i => num.over[i]?.lvl || abs?.levels[i];
    const L = def(lvl);
    if (!L) return null;
    const c = this.count.get(num.abs) || [];
    this.count.set(num.abs, c);
    if (!this.started.has(id)) {
      this.started.add(id);
      for (const i in num.over)
        if (num.over[i].start !== null && num.over[i].start !== undefined) {
          c[i] = +num.over[i].start - 1;
          c.length = Math.max(+i + 1, lvl);
        }
    }
    for (let i = 0; i < lvl; i++) if (c[i] === undefined) c[i] = def(i)?.start ?? 1;
    c[lvl] = c[lvl] === undefined ? L.start : c[lvl] + 1;
    c.length = lvl + 1;
    const fmt = (n, f) => (f === 'bullet' || f === 'none' ? '' : f === 'decimalZero' ? pad2(n) : listNumber(n, WORD_NUMFMT[f]));
    const label =
      L.fmt === 'bullet' ? '' : L.text.replace(/%(\d)/g, (m, i) => fmt(c[i - 1] ?? 1, L.legal ? 'decimal' : def(i - 1)?.fmt)).trim();
    const glyph = L.fmt === 'bullet' ? (L.text ? symbolChar(L.font, L.text.codePointAt(0)) : '•') : '';
    return {
      value: c[lvl],
      label,
      fmt: L.fmt,
      glyph,
      left: L.left,
      abs: num.abs,
      empty: L.fmt === 'none' || (L.fmt !== 'bullet' && !label),
    };
  }

  /** The whole file as a document. */
  read() {
    const body = kid(this.root, 'body') || this.root;
    const blocks = this.blocks(body);
    const doc = mkDoc(blocks, this.pk.props());
    doc.notes = this.notes;
    doc.losses = [...this.losses];
    const sect = kid(body, 'sectPr');
    const sz = kid(sect, 'pgSz');
    const mg = kid(sect, 'pgMar');
    const t = (n, k) => (parseFloat(attr(n, k)) || 0) / 20;
    if (sz && t(sz, 'w') > 100)
      doc.page = {
        w: t(sz, 'w'),
        h: t(sz, 'h'),
        margin: mg ? { t: Math.abs(t(mg, 'top')), r: t(mg, 'right'), b: Math.abs(t(mg, 'bottom')), l: t(mg, 'left') } : null,
      };
    doc.typo = { serif: SERIF_FONT.test(this.fontName) && !/sans/i.test(this.fontName), size: this.body };
    if (!doc.blocks.some(b => b.t === 'h')) promoteHeadings(doc.blocks, this.body);
    return tidyDoc(doc);
  }

  /** Reads everything block-level inside a node, then nests list paragraphs. */
  blocks(node) {
    const flat = [];
    const visit = parent => {
      for (const n of parent.children) {
        switch (n.localName) {
          case 'p':
            flat.push(...this.paragraph(n));
            break;
          case 'tbl':
            flat.push(...this.table(n));
            break;
          case 'sdt': {
            const c = kid(n, 'sdtContent');
            if (c) visit(c);
            break;
          }
          case 'ins':
          case 'moveTo':
          case 'customXml':
          case 'smartTag':
            visit(n);
            break;
          case 'AlternateContent':
            visit(kid(n, 'Choice') || kid(n, 'Fallback') || n);
            break;
          case 'altChunk': {
            const r = this.pk.rels(this.path).get(attr(n, 'id'));
            const b = r && this.pk.file(r.target);
            if (b) {
              const t = decodeText(b).text;
              const html = /^(mime-version|content-type):/im.test(t.slice(0, 400)) ? parseMime(b).html : t;
              if (html) append(flat, docFromHtml(html).blocks);
            }
            break;
          }
          case 'oMathPara':
          case 'oMath':
            flat.push({ t: 'math', tex: ommlToTex(n) });
            break;
        }
      }
    };
    visit(node);
    return this.nest(flat);
  }

  /** Turns paragraphs with list levels into nested lists, and neighbouring lines of code into one block. */
  nest(flat) {
    const out = [];
    let stack = [];
    let code = null;
    for (const e of flat) {
      if (e.li) {
        code = null;
        const { lvl } = e.li;
        const ordered = e.li.fmt !== 'bullet';
        while (stack.length && stack[stack.length - 1].lvl > lvl) stack.pop();
        let top = stack[stack.length - 1];
        const fits = top && top.lvl === lvl && top.list.ordered === ordered && (top.abs === e.li.abs || !ordered);
        if (!fits) {
          if (top && top.lvl === lvl) {
            stack.pop();
            top = stack[stack.length - 1];
          }
          const list = {
            t: 'list',
            ordered,
            items: [],
            ...(ordered ? { start: e.li.value, ...(WORD_NUMFMT[e.li.fmt] ? { style: WORD_NUMFMT[e.li.fmt] } : {}) } : {}),
          };
          (top ? top.item.blocks : out).push(list);
          top = { lvl, list, abs: e.li.abs };
          stack.push(top);
        }
        top.item = { blocks: [e.block] };
        top.left = e.li.left;
        if ('☐❑❒'.includes(e.li.glyph) && e.li.glyph) top.item.checked = false;
        else if ('☑☒✓✔'.includes(e.li.glyph) && e.li.glyph) top.item.checked = true;
        top.list.items.push(top.item);
        continue;
      }
      if (e.t === 'p' && isBlank(e.c)) {
        code = null;
        if (e.rule) {
          stack = [];
          out.push({ t: 'hr' });
        }
        continue;
      }
      if (stack.length && e.t === 'p' && e.left && e.left >= (stack[0].left || 360) && !e.kind) {
        let i = stack.length - 1;
        while (i && e.left < (stack[i].left || 0)) i--;
        stack[i].item.blocks.push(e);
        continue;
      }
      stack = [];
      if (e.kind === 'code') {
        const t = plain(e.c);
        if (code) code.text += '\n' + t;
        else out.push((code = { t: 'code', lang: '', text: t }));
        continue;
      }
      code = null;
      if (e.kind === 'quote') {
        const last = out[out.length - 1];
        if (last?.t === 'quote' && last.word) last.blocks.push(e);
        else out.push({ t: 'quote', word: true, blocks: [e] });
        continue;
      }
      out.push(e);
    }
    return out;
  }

  /** One paragraph as blocks: usually one, more when it holds text boxes or page breaks. */
  paragraph(p) {
    const pp = kid(p, 'pPr');
    const own = this.ppr(pp);
    const st = this.style(this.val(pp, 'pStyle') || this.normal);
    const ppr = { ...st.ppr, ...own };
    if (kid(kid(pp, 'rPr'), 'del') && !kids(p, 'r').length) return [];
    const name = st.name.toLowerCase();
    if (/^toc( heading|\s?\d)/.test(name) || /^table of (figures|contents)/.test(name)) {
      this.losses.add('toc');
      this.scanFields(p);
      return [];
    }
    let level = 0;
    const hm = /^heading (\d)/i.exec(st.names.find(n => /^heading \d/i.test(n)) || '');
    if (hm) level = +hm[1];
    else if (ppr.outline >= 0 && ppr.outline < 9) level = ppr.outline + 1;
    const title = name === 'title';
    const baseRpr = { ...this.defRpr, ...st.rpr };
    const parts = [[]];
    const extra = [];
    this.extra = extra;
    this.inlines(p, baseRpr, { heading: level > 0 || title, base: baseRpr }, x => {
      if (x.t === '_page') parts.push([]);
      else parts[parts.length - 1].push(x);
    });
    // numbering
    let li = null;
    const num = ppr.num;
    if (num?.id && num.id !== '0') {
      let lvl = num.lvl === null || num.lvl === undefined ? null : +num.lvl;
      if (lvl === null) {
        const ab = this.abs.get(this.nums.get(num.id)?.abs);
        lvl = Math.max(0, ab?.levels.findIndex(l => l?.pStyle === st.id) ?? 0);
      }
      if (parts.some(c => !isBlank(tidyInlines(c)))) {
        const n = this.number(num.id, lvl);
        if (n && !n.empty) li = { ...n, lvl, left: ppr.left || n.left };
      }
    }
    const out = [];
    if (own.pageBefore || (ppr.pageBefore && !level)) out.push({ t: 'page' });
    const ids = parts
      .flat()
      .filter(x => x.anchor)
      .map(x => x.anchor);
    parts.forEach((c, i) => {
      parts[i] = c.filter(x => !x.anchor);
    });
    parts.forEach((c, i) => {
      if (i) out.push({ t: 'page' });
      const only = c.filter(x => x.t !== 'text' || x.v.trim());
      if (only.length === 1 && only[0].t === 'math' && only[0].display) {
        out.push({ t: 'math', tex: only[0].tex });
        return;
      }
      if (level || title) {
        if (isBlank(c)) {
          return;
        }
        if (li?.label && !title) c.unshift(run(li.label + ' '));
        out.push(
          head(title ? 1 : level, c, {
            ...(title ? { title: true } : {}),
            ...(ppr.jc ? { align: ppr.jc } : {}),
            ...(ids.length ? { ids } : {}),
          }),
        );
        return;
      }
      const b = para(c);
      if (ppr.jc) b.align = ppr.jc;
      if (ppr.left > 0) b.left = ppr.left;
      if (ppr.rule) b.rule = true;
      if (ids.length) b.ids = ids;
      if (/^(intense )?quote$|^block text/.test(name)) b.kind = 'quote';
      else if (/code|preformatted|macro text|source|listing/.test(name) && !/^footnote/.test(name)) b.kind = 'code';
      else if (name === 'caption') b.caption = true;
      else if (name === 'subtitle') b.subtitle = true;
      if (!b.kind && !li && c.length && c.every(x => x.t === 'br' || (x.t === 'text' && (x.code || !x.v.trim()))) && c.some(x => x.code))
        b.kind = 'code';
      if (li && !isBlank(tidyInlines(c))) out.push({ li, block: b });
      else out.push(b);
    });
    for (const b of extra) out.push(...(Array.isArray(b) ? b : [b]));
    return out;
  }

  /** The formatting of one run, with its styles taken into account. */
  marks(r, cx) {
    const m = {};
    const h = cx.heading;
    const B = cx.base;
    if (r.b && !(h && B.b)) m.b = true;
    if (r.i && !(h && B.i)) m.i = true;
    if (r.s) m.s = true;
    if (r.vert === 'superscript') m.sup = true;
    else if (r.vert === 'subscript') m.sub = true;
    const link = this.fields.find(f => f.link)?.link || cx.link;
    if (link) m.link = link;
    else {
      if (r.u) m.u = true;
      const c = h && r.color === B.color ? null : inkColor(r.color);
      if (c) m.color = c;
    }
    if (r.hl) m.hl = r.hl;
    else if (r.shade && luminance(r.shade) > 0.35 && luminance(r.shade) < 0.96) m.hl = r.shade;
    if (r.font && MONO_FONT.test(r.font)) m.code = true;
    if (!h && !m.code && r.sz && Math.abs(r.sz - this.body) >= 1 && !m.sup && !m.sub) m.size = r.sz;
    return m;
  }

  /** Follows the fields in a paragraph that is itself skipped, so that one which began there also ends. */
  scanFields(p) {
    for (const n of p.getElementsByTagName('*')) if (n.localName === 'fldChar') this.fieldChar(n);
  }
  /** Moves through the parts of a field: its code, then its result. */
  fieldChar(n) {
    const t = attr(n, 'fldCharType');
    if (t === 'begin') this.fields.push({ code: '', on: true });
    else if (t === 'separate') {
      const f = this.fields[this.fields.length - 1];
      if (f) {
        f.on = false;
        const m = /^\s*HYPERLINK\s+(?:"([^"]*)")?(?:.*?\\l\s+"([^"]*)")?/i.exec(f.code);
        if (m && (m[1] || m[2])) f.link = (m[1] || '') + (m[2] ? '#' + m[2] : '');
      }
    } else if (t === 'end') this.fields.pop();
  }

  /** The inline content of a paragraph. */
  inlines(node, rpr, cx, emit) {
    for (const n of node.children) {
      switch (n.localName) {
        case 'r':
          this.run(n, rpr, cx, emit);
          break;
        case 'hyperlink': {
          const r = this.pk.rels(this.at || this.path).get(attr(n, 'id'));
          const anchor = attr(n, 'anchor');
          const link = r ? r.target + (anchor ? '#' + anchor : '') : anchor ? '#' + anchor : null;
          this.inlines(n, rpr, { ...cx, link: link || cx.link }, emit);
          break;
        }
        case 'fldSimple': {
          const m = /^\s*HYPERLINK\s+"([^"]+)"/i.exec(attr(n, 'instr') || '');
          this.inlines(n, rpr, m ? { ...cx, link: m[1] } : cx, emit);
          break;
        }
        case 'ins':
        case 'moveTo':
        case 'smartTag':
        case 'customXml':
        case 'dir':
        case 'bdo':
          this.inlines(n, rpr, cx, emit);
          break;
        case 'del':
        case 'moveFrom':
          this.losses.add('tracked');
          break;
        case 'sdt': {
          const c = kid(n, 'sdtContent');
          if (c) this.inlines(c, rpr, cx, emit);
          break;
        }
        case 'AlternateContent':
          this.inlines(kid(n, 'Choice') || kid(n, 'Fallback') || n, rpr, cx, emit);
          break;
        case 'oMath':
          emit({ t: 'math', tex: ommlToTex(n) });
          break;
        case 'oMathPara':
          for (const m of kids(n, 'oMath')) emit({ t: 'math', tex: ommlToTex(m), display: true });
          break;
        case 'bookmarkStart': {
          const id = attr(n, 'name');
          if (id && !/^_(GoBack|Hlk)/.test(id)) emit({ t: 'text', v: '', anchor: id });
          break;
        }
      }
    }
  }

  /** One run: text, breaks, notes, pictures, symbols. */
  run(r, base, cx, emit) {
    const own = this.rpr(kid(r, 'rPr'));
    const cs = own.style ? this.style(own.style) : null;
    const rpr = { ...base, ...(cs?.rpr || {}), ...own };
    if (rpr.vanish) return;
    const inCode = () => this.fields.some(f => f.on);
    const m = this.marks(rpr, cx);
    if (cs && /code|verbatim|teletype/i.test(cs.name)) m.code = true;
    const text = v => {
      if (v && !inCode()) {
        if (rpr.caps) v = v.toUpperCase();
        emit(run(v, m));
      }
    };
    for (const n of r.children) {
      switch (n.localName) {
        case 't': {
          let v = n.textContent;
          if (/symbol|wingdings/i.test(rpr.font || '') && /[\uf000-\uf0ff]/.test(v))
            v = v.replace(/[\uf000-\uf0ff]/g, c => symbolChar(rpr.font, c.charCodeAt(0)));
          text(v);
          break;
        }
        case 'instrText': {
          const f = this.fields[this.fields.length - 1];
          if (f?.on) f.code += n.textContent;
          break;
        }
        case 'fldChar':
          this.fieldChar(n);
          break;
        case 'tab':
        case 'ptab':
          text(' ');
          break;
        case 'br':
          if (inCode()) break;
          if (attr(n, 'type') === 'page') emit({ t: '_page' });
          else if (attr(n, 'type') !== 'column') emit({ t: 'br' });
          break;
        case 'cr':
          emit({ t: 'br' });
          break;
        case 'noBreakHyphen':
          text('\u2011');
          break;
        case 'sym':
          text(symbolChar(attr(n, 'font'), parseInt(attr(n, 'char') || '2022', 16)));
          break;
        case 'footnoteReference':
        case 'endnoteReference': {
          const kind = n.localName.slice(0, -9);
          const id = attr(n, 'id');
          if (this.note(kind, id)) emit({ t: 'note', id: (kind === 'endnote' ? 'e' : '') + id });
          break;
        }
        case 'drawing':
        case 'pict':
        case 'object':
          this.drawing(n, cx, emit);
          break;
        case 'AlternateContent': {
          const c = kid(n, 'Choice');
          const f = kid(n, 'Fallback');
          const pick = [c, f].find(
            x => x && [...x.getElementsByTagName('*')].some(y => /^(blip|imagedata|txbxContent|chart|relIds)$/.test(y.localName)),
          );
          if (pick) for (const x of pick.children) this.drawing(x, cx, emit);
          break;
        }
        case 'ruby': {
          const b = kid(n, 'rubyBase');
          if (b) for (const x of kids(b, 'r')) this.run(x, base, cx, emit);
          break;
        }
      }
    }
  }

  /** Reads a footnote or endnote by its id. Returns false when there is none. */
  note(kind, id) {
    const key = (kind === 'endnote' ? 'e' : '') + id;
    if (this.notes[key]) return true;
    const path = this.pk.byType(this.path, kind + 's');
    const d = path && this.pk.part(path);
    const n = kids(d, kind).find(x => attr(x, 'id') === id);
    if (!n) return false;
    const keep = [this.at, this.extra, this.fields];
    this.at = path;
    this.fields = [];
    this.notes[key] = [];
    this.notes[key] = this.blocks(n);
    [this.at, this.extra, this.fields] = keep;
    return true;
  }

  /** A picture, text box, chart or shape. */
  drawing(n, cx, emit) {
    const all = [...n.getElementsByTagName('*')];
    const rels = this.pk.rels(this.at || this.path);
    const inBox = x => {
      for (let p = x.parentElement; p && p !== n; p = p.parentElement) if (p.localName === 'txbxContent') return true;
      return false;
    };
    const pr = all.find(x => x.localName === 'docPr');
    const alt =
      attr(pr, 'descr') || (/^(picture|image|grafik|рисунок|图片)\s*\d*$/i.test(attr(pr, 'name') || '') ? '' : attr(pr, 'title')) || '';
    const link = rels.get(
      attr(
        all.find(x => x.localName === 'hlinkClick'),
        'id',
      ),
    )?.target;
    const ext = all.find(x => x.localName === 'extent');
    const blips = all.filter(x => x.localName === 'blip' && !inBox(x));
    for (const b of blips) {
      let w = (+attr(ext, 'cx') || 0) / 9525;
      let h = (+attr(ext, 'cy') || 0) / 9525;
      if (blips.length > 1) {
        let p = b.parentElement;
        while (p && p.localName !== 'pic') p = p.parentElement;
        const e = p && [...p.getElementsByTagName('*')].find(x => x.localName === 'ext' && attr(x, 'cx'));
        w = (+attr(e, 'cx') || 0) / 9525;
        h = (+attr(e, 'cy') || 0) / 9525;
      }
      const img = this.pk.picture(rels.get(attr(b, 'embed') || attr(b, 'link')), w, h, alt);
      if (!img) continue;
      if (link) img.link = link;
      const src = b.parentElement && kid(b.parentElement, 'srcRect');
      if (src) {
        const f = k => (+attr(src, k) || 0) / 1e5;
        const c = { l: f('l'), t: f('t'), r: f('r'), b: f('b') };
        if (c.l > 0.005 || c.t > 0.005 || c.r > 0.005 || c.b > 0.005) img.crop = c;
      }
      emit(img);
    }
    for (const v of all)
      if (v.localName === 'imagedata' && !inBox(v)) {
        const shape = v.parentElement;
        const css = shape?.getAttribute('style') || '';
        const pt = k => {
          const m = new RegExp(`(?:^|;)\\s*${k}:\\s*([\\d.]+)(pt|in|px|mm|cm)?`).exec(css);
          return m ? +m[1] * { pt: 4 / 3, in: 96, px: 1, mm: 3.78, cm: 37.8 }[m[2] || 'px'] : 0;
        };
        const img = this.pk.picture(rels.get(attr(v, 'id')), pt('width'), pt('height'), attr(v, 'title') || attr(shape, 'alt'));
        if (img) emit(img);
      }
    if (all.some(x => attr(x, 'hr') === 't')) (this.extra ||= []).push({ t: 'hr' });
    for (const c of all)
      if (c.localName === 'chart' && attr(c, 'id')) {
        const t = this.pk.chart(rels.get(attr(c, 'id'))?.target);
        if (t) {
          this.losses.add('chart');
          (this.extra ||= []).push(t);
        }
      }
    for (const t of all)
      if (t.localName === 'txbxContent' && !inBox(t)) {
        const keep = this.extra;
        const b = this.blocks(t);
        this.extra = keep;
        (this.extra ||= []).push(b);
      }
    for (const s of all)
      if (s.localName === 'relIds') {
        const list = this.pk.smartArt(rels.get(attr(s, 'dm'))?.target);
        if (list) (this.extra ||= []).push(list);
      }
  }

  /** A table, with merged cells. */
  table(tbl) {
    const pr = kid(tbl, 'tblPr');
    const rows = [];
    const open = [];
    let headRows = 0;
    const trs = [];
    const gather = p => {
      for (const n of p.children)
        if (n.localName === 'tr') trs.push(n);
        else if (/^(sdt|sdtContent|ins|customXml)$/.test(n.localName)) gather(n);
    };
    gather(tbl);
    const look = kid(pr, 'tblLook');
    const style = this.styles.get(this.val(pr, 'tblStyle'));
    const firstRow =
      look && (attr(look, 'firstRow') === '1' || (attr(look, 'firstRow') === null && parseInt(attr(look, 'val') || '0', 16) & 0x20));
    trs.forEach((tr, ri) => {
      const trp = kid(tr, 'trPr');
      if (kid(trp, 'del')) return;
      const row = [];
      let col = clamp(+this.val(trp, 'gridBefore') || 0, 0, 1000);
      if (col) row.push({ blocks: [], span: col });
      const tcs = [];
      const g = p => {
        for (const n of p.children)
          if (n.localName === 'tc') tcs.push(n);
          else if (/^(sdt|sdtContent|ins|customXml)$/.test(n.localName)) g(n);
      };
      g(tr);
      for (const tc of tcs) {
        const tp = kid(tc, 'tcPr');
        const span = clamp(+this.val(tp, 'gridSpan') || 1, 1, 1000);
        const vm = kid(tp, 'vMerge');
        if (vm && (attr(vm, 'val') || 'continue') === 'continue' && open[col]) {
          open[col].rspan = (open[col].rspan || 1) + 1;
          col += span;
          continue;
        }
        const cell = { blocks: this.blocks(tc) };
        if (span > 1) cell.span = span;
        const fill = attr(kid(tp, 'shd'), 'fill');
        if (fill && /^[\da-f]{6}$/i.test(fill) && !/^f{6}$/i.test(fill)) cell.bg = '#' + fill.toLowerCase();
        const al = uniq(cell.blocks.filter(b => b.t === 'p' && !isBlank(b.c)).map(b => b.align || ''));
        if (al.length === 1 && (al[0] === 'center' || al[0] === 'right')) {
          cell.align = al[0];
          cell.blocks.forEach(b => {
            delete b.align;
          });
        }
        for (let k = 0; k < span; k++) open[col + k] = k ? null : vm ? cell : null;
        row.push(cell);
        col += span;
      }
      if (row.length) {
        rows.push(row);
        const th = kid(trp, 'tblHeader');
        if (th && !/^(0|false)$/.test(attr(th, 'val') ?? '1') && headRows === rows.length - 1) headRows++;
      }
    });
    if (!rows.length) return [];
    if ((rows.length === 1 && rows[0].length === 1) || (rows.every(r => r.length === 1) && rows.length < 3))
      return rows.flatMap(r => r[0].blocks);
    if (!headRows && rows.length > 1) {
      const bold = r =>
        r.some(c => c.blocks.length) && r.every(c => c.blocks.every(b => b.c && b.c.every(x => x.t !== 'text' || !x.v.trim() || x.b)));
      const shaded = r => r.every(c => c.bg);
      if (
        (bold(rows[0]) && !bold(rows[1])) ||
        (shaded(rows[0]) && !(shaded(rows[1]) && rows[1][0].bg === rows[0][0].bg)) ||
        (firstRow && style?.tbl.includes('firstRow'))
      )
        headRows = 1;
    }
    const widths = kids(kid(tbl, 'tblGrid'), 'gridCol').map(g => +attr(g, 'w') || 0);
    const t = { t: 'table', head: headRows, rows, align: [] };
    if (widths.length > 1 && widths.every(w => w > 0)) t.widths = widths;
    if (headRows)
      rows
        .slice(0, headRows)
        .flat()
        .forEach(c =>
          eachBlock(c.blocks, b =>
            b.c?.forEach(x => {
              if (x.t === 'text') {
                delete x.b;
                if (x.color && c.bg && luminance(c.bg) < 0.4) delete x.color;
              }
            }),
          ),
        );
    return [t];
  }
}

/** For documents that fake their headings with big or bold text. Mutates the list. */
function promoteHeadings(blocks, body) {
  const cand = [];
  blocks.forEach((b, i) => {
    if (b.t !== 'p' || b.li || b.caption) return;
    const t = plain(b.c, ' ').trim();
    if (!t || t.length > 120 || /[.;,]$/.test(t) || b.c.some(x => x.t === 'img' || x.t === 'br')) return;
    const runs = b.c.filter(x => x.t === 'text' && x.v.trim());
    const size = Math.min(...runs.map(r => r.size || body));
    const bold = runs.every(r => r.b);
    const next = blocks[i + 1];
    if (size >= body * 1.12 || (bold && next && next.t !== 'h' && !(next.t === 'p' && next.c.every(x => x.t !== 'text' || x.b))))
      cand.push({ b, key: Math.round(size * 2) * 2 + (bold ? 1 : 0) });
  });
  if (!cand.length || cand.length > blocks.length * 0.5) return;
  const keys = uniq(cand.map(c => c.key))
    .sort((a, b) => b - a)
    .slice(0, 6);
  for (const { b, key } of cand) {
    const l = keys.indexOf(key);
    if (l < 0) continue;
    b.t = 'h';
    b.level = l + 1;
    b.c.forEach(x => {
      if (x.t === 'text') {
        delete x.b;
        delete x.size;
        delete x.color;
      }
    });
  }
}
