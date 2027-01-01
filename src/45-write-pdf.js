/**
 * @file Writer: PDF
 *
 * Sets type itself: embedded fonts with only the letters used, real text, links, bookmarks, repeated table headings, and tags for
 * screen readers. Scripts that the built-in fonts lack are drawn with the fonts of the device and stay searchable.
 */

/** Reads one of the built-in fonts, measures text with it, and cuts it down to the letters used. */
class TrueType {
  constructor(name, bytes) {
    this.name = name;
    this.b = bytes;
    const v = (this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    this.t = {};
    const n = v.getUint16(4);
    for (let i = 0; i < n; i++) {
      const o = 12 + i * 16;
      this.t[latin1(bytes, o, o + 4)] = { o: v.getUint32(o + 8), l: v.getUint32(o + 12) };
    }
    const H = this.t.head.o;
    const hh = this.t.hhea.o;
    this.upm = v.getUint16(H + 18);
    this.longLoca = v.getInt16(H + 50) === 1;
    this.box = [0, 1, 2, 3].map(i => v.getInt16(H + 36 + i * 2));
    this.asc = v.getInt16(hh + 4) / this.upm;
    this.desc = -v.getInt16(hh + 6) / this.upm;
    this.nh = v.getUint16(hh + 34);
    this.count = v.getUint16(this.t.maxp.o + 4);
    const os = this.t['OS/2'];
    this.cap = os && os.l > 90 ? v.getInt16(os.o + 88) / this.upm : 0.66;
    this.angle = this.t.post ? v.getInt32(this.t.post.o + 4) / 65536 : 0;
    this.map = this.readCmap();
    this.kern = this.readKern();
    this.used = new Map();
    this.memo = new Map();
  }
  /** Reads which character is which glyph. */
  readCmap() {
    const v = this.v;
    const c = this.t.cmap.o;
    const m = new Map();
    const n = v.getUint16(c + 2);
    let best = 0;
    let kind = 0;
    for (let i = 0; i < n; i++) {
      const o = c + v.getUint32(c + 4 + i * 8 + 4);
      const f = v.getUint16(o);
      if (f === 12 || (f === 4 && kind !== 12)) {
        best = o;
        kind = f;
      }
    }
    if (kind === 12) {
      const g = v.getUint32(best + 12);
      for (let i = 0; i < g; i++) {
        const o = best + 16 + i * 12;
        const a = v.getUint32(o);
        const z = v.getUint32(o + 4);
        const s = v.getUint32(o + 8);
        for (let k = a; k <= z; k++) m.set(k, s + k - a);
      }
    } else if (kind === 4) {
      const sc = v.getUint16(best + 6) / 2;
      const E = best + 14;
      const S = E + sc * 2 + 2;
      const D = S + sc * 2;
      const R = D + sc * 2;
      for (let i = 0; i < sc; i++) {
        const e = v.getUint16(E + i * 2);
        const s = v.getUint16(S + i * 2);
        const d = v.getInt16(D + i * 2);
        const r = v.getUint16(R + i * 2);
        for (let k = s; k <= e && k < 0xffff; k++) {
          let g = r ? v.getUint16(R + i * 2 + r + (k - s) * 2) : k;
          if (g) g = (g + d) & 0xffff;
          if (g) m.set(k, g);
        }
      }
    }
    return m;
  }
  /** Reads how much closer together, or further apart, pairs of glyphs stand. */
  readKern() {
    const k = this.t.kern;
    const m = new Map();
    if (!k) return m;
    const v = this.v;
    const o = k.o + 4;
    const n = v.getUint16(o + 6);
    for (let i = 0; i < n; i++) {
      const p = o + 14 + i * 6;
      m.set(v.getUint16(p) * 65536 + v.getUint16(p + 2), v.getInt16(p + 4));
    }
    return m;
  }
  /** How wide a glyph is, in the font's own units. */
  adv(g) {
    const i = Math.min(g, this.nh - 1);
    return this.v.getUint16(this.t.hmtx.o + i * 4);
  }
  /** Whether the font has this character. */
  has(cp) {
    return this.map.has(cp);
  }
  /** Glyphs with kerning, in thousandths of the type size. */
  shape(text) {
    let r = this.memo.get(text);
    if (r) return r;
    const g = [];
    const k = [];
    let w = 0;
    let prev = 0;
    for (const ch of text) {
      const id = this.map.get(ch.codePointAt(0)) || 0;
      const adj = prev ? this.kern.get(prev * 65536 + id) || 0 : 0;
      if (adj) k[g.length] = (adj * 1000) / this.upm;
      g.push([id, ch]);
      w += ((this.adv(id) + adj) * 1000) / this.upm;
      prev = id;
    }
    r = { g, k, w };
    if (this.memo.size < 60000) this.memo.set(text, r);
    return r;
  }
  /** How wide a text is at a type size, with its kerning. */
  width(text, size) {
    return (this.shape(text).w * size) / 1000;
  }
  /** The outline of a glyph as stored in the font. */
  glyph(g) {
    const v = this.v;
    const l = this.t.loca.o;
    const G = this.t.glyf.o;
    const a = this.longLoca ? v.getUint32(l + g * 4) : v.getUint16(l + g * 2) * 2;
    const z = this.longLoca ? v.getUint32(l + g * 4 + 4) : v.getUint16(l + g * 2 + 2) * 2;
    return this.b.subarray(G + a, G + z);
  }
  /** A font file holding only the glyphs in use; numbering stays the same. */
  subset(keep) {
    const all = new Set([0, ...keep]);
    for (const g of all) {
      const d = this.glyph(g);
      if (d.length < 10) continue;
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
      if (v.getInt16(0) >= 0) continue;
      let o = 10;
      let f;
      do {
        f = v.getUint16(o);
        all.add(v.getUint16(o + 2));
        o += 4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0);
      } while (f & 0x20);
    }
    const n = Math.max(...all) + 1;
    const loca = new Uint8Array((n + 1) * 4);
    const lv = new DataView(loca.buffer);
    const parts = [];
    let at = 0;
    for (let g = 0; g < n; g++) {
      lv.setUint32(g * 4, at);
      if (all.has(g)) {
        const d = this.glyph(g);
        const pad = (4 - (d.length % 4)) % 4;
        parts.push(d);
        if (pad) parts.push(new Uint8Array(pad));
        at += d.length + pad;
      }
    }
    lv.setUint32(n * 4, at);
    const hm = new Uint8Array(n * 4);
    const hv = new DataView(hm.buffer);
    for (const g of all) {
      hv.setUint16(g * 4, this.adv(g));
      hv.setInt16(g * 4 + 2, g < this.nh ? this.v.getInt16(this.t.hmtx.o + g * 4 + 2) : 0);
    }
    const copy = t => this.b.slice(this.t[t].o, this.t[t].o + this.t[t].l);
    const head2 = copy('head');
    const hhea = copy('hhea');
    const maxp = copy('maxp');
    new DataView(head2.buffer).setInt16(50, 1);
    new DataView(head2.buffer).setUint32(8, 0);
    new DataView(hhea.buffer).setUint16(34, n);
    new DataView(maxp.buffer).setUint16(4, n);
    const tables = { glyf: concatBytes(parts), head: head2, hhea, hmtx: hm, loca, maxp };
    const names = Object.keys(tables).sort();
    const sumOf = b => {
      let s = 0;
      for (let i = 0; i < b.length; i += 4)
        s = (s + (((b[i] << 24) | ((b[i + 1] || 0) << 16) | ((b[i + 2] || 0) << 8) | (b[i + 3] || 0)) >>> 0)) >>> 0;
      return s;
    };
    const hd = new Uint8Array(12 + names.length * 16);
    const dv = new DataView(hd.buffer);
    dv.setUint32(0, 0x10000);
    dv.setUint16(4, names.length);
    const e = Math.floor(Math.log2(names.length));
    dv.setUint16(6, 16 << e);
    dv.setUint16(8, e);
    dv.setUint16(10, names.length * 16 - (16 << e));
    let off = hd.length;
    const body = [];
    names.forEach((t, i) => {
      const b = tables[t];
      const p = 12 + i * 16;
      for (let k = 0; k < 4; k++) hd[p + k] = t.charCodeAt(k);
      dv.setUint32(p + 4, sumOf(b));
      dv.setUint32(p + 8, off);
      dv.setUint32(p + 12, b.length);
      body.push(b);
      const pad = (4 - (b.length % 4)) % 4;
      if (pad) body.push(new Uint8Array(pad));
      off += b.length + pad;
    });
    const file = concatBytes([hd, ...body]);
    new DataView(file.buffer).setUint32(dv.getUint32(12 + names.indexOf('head') * 16 + 8) + 8, (0xb1b0afba - sumOf(file)) >>> 0);
    return file;
  }
}

/** The file format itself: numbered objects, packed into compressed object streams. */
class PdfFile {
  constructor() {
    this.objs = [null];
  }
  /** Reserves a number for an object that is written later. */
  ref() {
    this.objs.push(null);
    return this.objs.length - 1;
  }
  /** Writes the object with this number. */
  set(id, body, stream) {
    this.objs[id] = { body, stream };
    return id;
  }
  /** Adds an object and returns its number. */
  add(body, stream) {
    return this.set(this.ref(), body, stream);
  }
  /** A compressed stream with its dictionary. */
  flate(dict, bytes) {
    return this.add(`${dict}/Filter/FlateDecode`, fflate.zlibSync(typeof bytes === 'string' ? utf8(bytes) : bytes, { level: 6 }));
  }
  /** Adds the cross-reference table and returns the file. */
  finish(root, info) {
    const plainIds = [];
    this.objs.forEach((o, i) => {
      if (o && !o.stream) plainIds.push(i);
    });
    const where = new Map();
    for (let i = 0; i < plainIds.length; i += 180) {
      const group = plainIds.slice(i, i + 180);
      const idx = [];
      const body = [];
      let at = 0;
      group.forEach((id, k) => {
        const s = this.objs[id].body + '\n';
        idx.push(`${id} ${at}`);
        body.push(s);
        at += s.length;
        where.set(id, k);
      });
      const h = idx.join(' ') + '\n';
      const sid = this.flate(`/Type/ObjStm/N ${group.length}/First ${h.length}`, h + body.join(''));
      group.forEach(id => where.set(id, [sid, where.get(id)]));
    }
    const chunks = [Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 10, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 10])];
    let pos = chunks[0].length;
    const offs = new Map();
    const put = b => {
      chunks.push(b);
      pos += b.length;
    };
    this.objs.forEach((o, i) => {
      if (!o?.stream) return;
      offs.set(i, pos);
      put(utf8(`${i} 0 obj\n<<${o.body}/Length ${o.stream.length}>>\nstream\n`));
      put(o.stream);
      put(utf8('\nendstream\nendobj\n'));
    });
    const xid = this.objs.length;
    const size = xid + 1;
    const x = new Uint8Array(size * 7);
    const v = new DataView(x.buffer);
    x[0] = 0;
    v.setUint16(5, 65535);
    for (let i = 1; i < size; i++) {
      const o = i * 7;
      if (i === xid) {
        x[o] = 1;
        v.setUint32(o + 1, pos);
      } else if (offs.has(i)) {
        x[o] = 1;
        v.setUint32(o + 1, offs.get(i));
      } else if (where.has(i)) {
        const [s, k] = where.get(i);
        x[o] = 2;
        v.setUint32(o + 1, s);
        v.setUint16(o + 5, k);
      }
    }
    const z = fflate.zlibSync(x);
    const at = pos;
    put(
      utf8(
        `${xid} 0 obj\n<</Type/XRef/Size ${size}/W[1 4 2]/Root ${root} 0 R/Info ${info} 0 R/ID[<${hex16()}><${hex16()}>]/Filter/FlateDecode/Length ${z.length}>>\nstream\n`,
      ),
    );
    put(z);
    put(utf8(`\nendstream\nendobj\nstartxref\n${at}\n%%EOF\n`));
    return concatBytes(chunks);
  }
}
/** A font with no visible letters, for the searchable text behind pictures of words. */
function ghostFont(P, F, chars) {
  const s = F.subset([]);
  const file = P.flate(`/Length1 ${s.length}`, s);
  const desc = P.add(
    `<</Type/FontDescriptor/FontName/GHOSTS+Unseen/Flags 4/FontBBox[0 0 1000 1000]/ItalicAngle 0/Ascent 800/Descent -200/CapHeight 700/StemV 80/FontFile2 ${file} 0 R>>`,
  );
  const map = P.flate('', new Uint8Array(131072));
  return P.add(
    `<</Type/Font/Subtype/Type0/BaseFont/GHOSTS+Unseen/Encoding/Identity-H/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/GHOSTS+Unseen/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${desc} 0 R/DW 1000/CIDToGIDMap ${map} 0 R>>]/ToUnicode ${P.flate('', toUnicode([...chars]))} 0 R>>`,
  );
}
/** Sixteen random bytes as hexadecimal, for file identifiers. */
const hex16 = () =>
  Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0'),
  ).join('');
/** Text as a PDF string. */
const pdfStr = s =>
  /^[\x20-\x7e]*$/.test(s)
    ? `(${s.replace(/[\\()]/g, '\\$&')})`
    : `<feff${[...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;
/** A number the way PDF writes it: short, with no exponent. */
const num = n => (Math.round(n * 1000) / 1000).toString();
/** A #rrggbb colour as PDF operands. */
const rgb = hex => {
  const n = parseInt(hex.slice(1), 16);
  return `${num((n >> 16) / 255)} ${num(((n >> 8) & 255) / 255)} ${num((n & 255) / 255)}`;
};

/** Device fonts for scripts that the built-in sans-serif lacks. */
const SANS_STACK =
  '"Noto Sans","Segoe UI","Hiragino Sans","PingFang SC","Microsoft YaHei","Yu Gothic","Malgun Gothic","Noto Sans CJK SC",system-ui,sans-serif';
/** The same for the serif face. */
const SERIF_STACK = '"Noto Serif",Georgia,"Hiragino Mincho ProN","Songti SC",SimSun,"Yu Mincho",Batang,"Noto Serif CJK SC",serif';
/** Characters that may break a line on either side: Chinese, Japanese and Korean. */
const CJK =
  /[\u1100-\u11ff\u2e80-\u303f\u3041-\u30ff\u3100-\u31ff\u3200-\u4dbf\u4e00-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\ud840-\ud87f][\udc00-\udfff]/;
/** Characters that must not begin a line. */
const NO_START = /^[、。，．・：；？！゛゜ヽヾゝゞ々ー’”）〕］｝〉》」』】°′″℃¢％‰,.!?:;)\]}%»›…]/;
/** Characters that must not end a line. */
const NO_END = /[‘“（〔［｛〈《「『【£¥＄([{«‹]$/;
/** Scripts written without spaces, where the browser finds the word breaks. */
const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/;

/** Lays out a document on pages: line breaking, tables that continue with their header repeated, lists, notes, and the tags that screen readers follow. */
class PdfWriter {
  constructor(fonts, { family = 'sans', base = 10.5, W, H, margin }) {
    this.fonts = fonts;
    this.family = family;
    this.base = base;
    this.W = W;
    this.H = H;
    this.m = margin;
    this.pdf = new PdfFile();
    this.pages = [];
    this.images = new Map();
    this.outline = [];
    this.dests = new Map();
    this.tree = { type: 'Document', kids: [] };
    this.annots = [];
    this.ghost = new Map();
    this.astral = new Map();
    this.scale = 1;
    this.measure = makeCanvas(8, 8).getContext('2d');
    this.sysMemo = new Map();
  }
  /** Opens an element in the tag tree, which screen readers use. */
  el(type, parent = this.cur || this.tree, extra) {
    const e = { type, kids: [], parent, ...extra };
    parent.kids.push(e);
    return e;
  }

  /* --- text --- */
  /** The built-in font for a run: sans, serif or mono, with its weight and slant. */
  faceName(r) {
    const f = r.code ? 'mono' : this.family;
    const b = r.b ? 'b' : '';
    const i = r.i && f !== 'mono' ? 'i' : '';
    return f + (b || i ? '-' + b + i : '');
  }
  /** The device's own font, for text that the built-in fonts cannot show. */
  sysFont(r, px) {
    return `${r.i ? 'italic ' : ''}${r.b ? '700 ' : ''}${px}px ${this.family === 'serif' && !r.code ? SERIF_STACK : SANS_STACK}`;
  }
  /** How wide a text is in the device's own font. */
  sysWidth(text, r, size) {
    const k = `${text}|${r.b ? 1 : 0}${r.i ? 1 : 0}`;
    let w = this.sysMemo.get(k);
    if (w === undefined) {
      this.measure.font = this.sysFont(r, 100);
      w = this.measure.measureText(text).width / 100;
      this.sysMemo.set(k, w);
    }
    return w * size;
  }
  /** Splits text by which font can draw it. */
  segments(text, r, size, sys) {
    const out = [];
    const main = this.faceName(r);
    const F = this.fonts[main];
    const S = this.fonts.symbols;
    let cur = null;
    const chars = [...text];
    for (const [i, ch] of chars.entries()) {
      const cp = ch.codePointAt(0);
      if (cp === 0xfe0f && cur?.face === 'sys') cur.v += ch; // asks for the coloured form of a sign
      if (cp === 0xfe0f || cp === 0xfe0e || (cp === 0x200d && !cur)) continue;
      const joiner = cp === 0x200d || (cp >= 0x1f3fb && cp <= 0x1f3ff) || (/\p{M}/u.test(ch) && cur?.face === 'sys');
      const face =
        sys || joiner || chars[i + 1] === '\ufe0f' ? 'sys' : F.has(cp) ? main : S.has(cp) ? 'symbols' : ch === '\u00a0' ? main : 'sys';
      if (cur && cur.face === face) cur.v += ch;
      else out.push((cur = { face, v: ch }));
    }
    for (const s of out) {
      s.r = r;
      s.size = size;
      if (s.face === 'sys') s.w = this.sysWidth(s.v, r, size);
      else {
        s.v = s.v.replace(/\u00a0/g, this.fonts[s.face].has(160) ? '\u00a0' : ' ');
        s.w = this.fonts[s.face].width(s.v, size);
      }
    }
    return out;
  }
  /** Breaks inline content into lines no wider than `width`. */
  lines(c, width, st) {
    const base = st.size;
    const text = plain(c);
    const rtl = isRtl(text);
    const sys = /[\u0591-\u07ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(text);
    const words = [];
    let word = null;
    let space = 0;
    let glue = false;
    const push = p => {
      if (word && glue && !space) {
        word.parts.push(p);
        word.w += p.w;
      } else {
        word = { parts: [p], w: p.w, space, rs: st.space };
        words.push(word);
      }
      space = 0;
      glue = true;
    };
    for (const n of c) {
      if (n.t === 'text') {
        const r = { ...st.marks, ...marksOf(n) };
        const size = (n.size && !st.head ? n.size * (st.k || 1) : base) * (r.sup || r.sub ? 0.68 : r.code ? 0.92 : 1);
        const rise = r.sup ? base * 0.34 : r.sub ? -base * 0.13 : 0;
        const v = n.v.normalize('NFC').replace(/\t/g, '    ');
        for (const piece of v.split(/( +|\u200b|\n)/)) {
          if (!piece) continue;
          if (piece === '\u200b') {
            glue = false;
            continue;
          }
          if (piece === '\n') {
            words.push({ br: true });
            word = null;
            space = 0;
            glue = false;
            continue;
          }
          if (/^ +$/.test(piece)) {
            const prev = word?.parts[word.parts.length - 1];
            const sw = sys || prev?.face === 'sys' ? this.sysWidth(' ', r, size) : this.fonts[this.faceName(r)].width(' ', size);
            space += sw * piece.length;
            if (word) word.after = { r, size, w: sw * piece.length, v: piece };
            continue;
          }
          // places a long piece may break: after dashes and slashes, between ideographs, at Thai word ends
          let bits;
          if (NO_SPACES.test(piece) && Intl.Segmenter)
            bits = [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(piece)].map(x => x.segment);
          else if (CJK.test(piece)) {
            bits = [];
            for (const ch of piece) {
              const l = bits[bits.length - 1];
              if (l !== undefined && ((!CJK.test(ch) && !CJK.test(l.slice(-1))) || NO_START.test(ch) || NO_END.test(l)))
                bits[bits.length - 1] += ch;
              else bits.push(ch);
            }
          } else bits = piece.split(/(?<=[\p{L}\p{N}][-–—/])(?=[\p{L}\p{N}])|(?<=[—])|(?<=[/_.?&=#])(?=[^\s/_.?&=#]{4})/u);
          bits.forEach((b, i) => {
            if (i) glue = false;
            for (const s of this.segments(b, r, size, sys)) {
              s.rise = rise;
              push(s);
            }
          });
        }
      } else if (n.t === 'br') {
        words.push({ br: true });
        word = null;
        space = 0;
        glue = false;
      } else if (n.t === 'note') {
        const k = this.notes.no(n.id);
        if (k)
          for (const s of this.segments(String(k), { ...st.marks, link: `#fn-${k}` }, base * 0.68)) {
            s.rise = base * 0.34;
            push(s);
          }
      } else if (n.t === 'img') {
        const p = this.imageBox(n, width, st.maxH || (this.H - this.m.t - this.m.b) * 0.82);
        if (p) push(p);
      } else if (n.t === 'math') {
        const m = this.math?.get(n.tex + '|0');
        if (m) push({ pic: m, w: m.w * base, h: m.h * base, drop: m.d * base, alt: n.tex });
        else
          for (const w of texToText(n.tex).split(/( )/)) {
            if (w === ' ') {
              space += base * 0.25;
              glue = false;
              continue;
            }
            for (const s of this.segments(w, { ...st.marks, i: true }, base)) push(s);
          }
      }
    }
    const out = [];
    let line = { items: [], w: 0 };
    const end = last => {
      line.last = last;
      out.push(line);
      line = { items: [], w: 0 };
    };
    for (const w of words) {
      if (w.br) {
        end(true);
        continue;
      }
      const gap = line.items.length ? w.space : 0;
      if (line.w + gap + w.w <= width + 0.01 || (!line.items.length && w.w <= width)) {
        line.items.push({ gap, parts: w.parts });
        line.w += gap + w.w;
        continue;
      }
      if (w.w <= width || !w.parts.some(p => p.v)) {
        if (line.items.length) end(false);
        line.items.push({ gap: 0, parts: w.parts });
        line.w = w.w;
        continue;
      }
      // longer than a whole line: break inside the word
      let room = width - line.w - gap;
      if (room < width * 0.25 && line.items.length) {
        end(false);
        room = width;
      }
      let cur = { gap: line.items.length ? gap : 0, parts: [] };
      for (const p of w.parts) {
        if (!p.v) {
          cur.parts.push(p);
          room -= p.w;
          continue;
        }
        let buf = '';
        const flush = () => {
          if (!buf) return;
          const s = { ...p, v: buf, w: p.face === 'sys' ? this.sysWidth(buf, p.r, p.size) : this.fonts[p.face].width(buf, p.size) };
          cur.parts.push(s);
          line.w += s.w;
          buf = '';
        };
        for (const ch of p.v) {
          const cw = p.face === 'sys' ? this.sysWidth(ch, p.r, p.size) : this.fonts[p.face].width(ch, p.size);
          if (cw > room && (buf || cur.parts.length || line.items.length)) {
            flush();
            if (cur.parts.length) {
              line.items.push(cur);
              line.w += cur.gap;
            }
            end(false);
            cur = { gap: 0, parts: [] };
            room = width;
          }
          buf += ch;
          room -= cw;
        }
        flush();
      }
      if (cur.parts.length) {
        line.items.push(cur);
        line.w += cur.gap;
      }
    }
    if (line.items.length || !out.length) end(true);
    else if (out.length) out[out.length - 1].last = true;
    const F = this.fonts[this.family];
    for (const l of out) {
      let up = 0;
      let down = 0;
      for (const it of l.items)
        for (const p of it.parts)
          if (p.h) {
            up = Math.max(up, p.h - (p.drop || 0));
            down = Math.max(down, p.drop || 0);
          } else if (p.size > base * 1.02) {
            const air = (p.size * (st.lead - F.asc - F.desc)) / 2 - 1;
            up = Math.max(up, p.size * F.asc + air);
            down = Math.max(down, p.size * F.desc + air);
          }
      const lh = base * st.lead;
      const a = (lh - base * (F.asc + F.desc)) / 2 + base * F.asc;
      l.base = Math.max(a, up + 1);
      l.h = l.base + Math.max(lh - a, down + 1);
      l.rtl = rtl;
    }
    return out;
  }
  /** The size of a picture on the page, made smaller when it does not fit. */
  imageBox(n, maxW, maxH) {
    if (!n.bytes) return null;
    let w = (n.w || 200) * 0.75;
    let h = (n.h || 150) * 0.75;
    const k = Math.min(1, maxW / w, maxH / h);
    w *= k;
    h *= k;
    return { img: n, w, h, alt: n.alt || '' };
  }

  /** One laid-out line as something the page builder can place. */
  lineFrag(l, width, st, el) {
    const align = st.align || (l.rtl ? 'right' : 'left');
    const gaps = l.items.length - 1;
    let extra = 0;
    const x0 = align === 'center' ? (width - l.w) / 2 : align === 'right' ? width - l.w : 0;
    if (st.align === 'justify' && !l.last && gaps > 0 && width - l.w < width * 0.35) extra = (width - l.w) / gaps;
    return {
      h: l.h,
      draw: (pg, x, y) => {
        const by = y + l.base;
        let cx = x + x0;
        const run2 = [];
        const items = l.rtl ? [...l.items].reverse() : l.items;
        items.forEach((it, i) => {
          const gap = l.rtl ? (i ? items[i - 1].gap : 0) : it.gap;
          if (i) cx += gap + extra;
          (l.rtl ? [...it.parts].reverse() : it.parts).forEach((p, k) => {
            run2.push({ p, x: cx, gap: i && !k ? gap + extra : 0 });
            cx += p.w;
          });
        });
        // backgrounds, underlines and strikes are decoration; they go in before the words
        const spans = test => {
          const o = [];
          let cur = null;
          for (const q of run2) {
            const key = q.p.r && test(q.p.r);
            if (key && cur && cur.key === key && q.x - cur.x1 < st.size) cur.x1 = q.x + q.p.w;
            else if (key) o.push((cur = { key, x0: q.x, x1: q.x + q.p.w, p: q.p }));
            else cur = null;
          }
          return o;
        };
        for (const s of spans(r => r.hl))
          pg.rect(s.x0 - 1, by - st.size * 0.78, s.x1 - s.x0 + 2, st.size * 1.02, typeof s.key === 'string' ? s.key : '#fff2a8');
        for (const s of spans(r => r.code && !st.codeBlock && 'c'))
          pg.rect(s.x0 - 1.5, by - st.size * 0.8, s.x1 - s.x0 + 3, st.size * 1.06, '#f1f3f6');
        for (const s of spans(r => r.u && !r.link && (r.color || '#1b1d21')))
          pg.rect(s.x0, by + st.size * 0.11, s.x1 - s.x0, st.size * 0.05, s.key);
        for (const s of spans(r => r.s && (r.color || '#1b1d21'))) pg.rect(s.x0, by - st.size * 0.26, s.x1 - s.x0, st.size * 0.05, s.key);
        const links = spans(r => r.link);
        for (const s of links) if (!/^#fn-/.test(s.key)) pg.rect(s.x0, by + st.size * 0.12, s.x1 - s.x0, st.size * 0.035, '#0b57d0');
        // consecutive pieces that share a link are tagged together
        let i = 0;
        while (i < run2.length) {
          const link = run2[i].p.r?.link || null;
          let j = i;
          while (j < run2.length && (run2[j].p.r?.link || null) === link && !run2[j].p.h) j++;
          if (j === i) {
            const { p, x: px } = run2[i];
            if (p.pic) {
              const fe = this.el('Formula', el, { alt: p.alt });
              pg.mark(fe, () => pg.picture(p.pic, px, by - p.h + p.drop, p.w, p.h));
            } else {
              const fe = this.el('Figure', el, { alt: p.alt || 'Picture' });
              pg.mark(fe, () => pg.picture(p.img, px, by - p.h, p.w, p.h));
              if (p.img.link && /^(https?|mailto):/i.test(p.img.link)) pg.link(px, by - p.h, p.w, p.h, p.img.link, fe);
            }
            i++;
            continue;
          }
          const part = run2.slice(i, j);
          const le = link ? this.el('Link', el) : el;
          pg.mark(le, () => pg.text(part, by, st, l.rtl));
          if (link) {
            const a = part[0].x;
            const z = part[part.length - 1];
            pg.link(a, by - st.size * 0.85, z.x + z.p.w - a, st.size * 1.15, link, le);
          }
          i = j;
        }
      },
    };
  }
  /** Breaks inline content into lines, each ready to be placed. */
  text(c, width, st, el) {
    const l = this.lines(c, width, st);
    return l.map((x, i) => {
      const f = this.lineFrag(x, width, st, el);
      if (l.length > 2 && (i === 0 || i === l.length - 2)) f.keep = true;
      if (st.head) f.keep = true;
      return f;
    });
  }

  /* --- blocks to stackable pieces --- */
  /** Empty space between two blocks. */
  gap(h) {
    return { gap: h, h };
  }
  /** Moves pieces to the right, and can draw something beside each, such as the bar of a quotation. */
  shift(list, dx, decor) {
    return list.map(f =>
      f.brk
        ? f
        : {
            ...f,
            draw:
              f.draw || decor
                ? (pg, x, y, o) => {
                    decor?.(pg, x, y, o?.h ?? f.h ?? f.gap);
                    f.draw?.(pg, x + dx, y, o);
                  }
                : undefined,
            ...(f.row
              ? {
                  place: (pg, x, y, o) => {
                    decor?.(pg, x, y, o.h);
                    f.place(pg, x + dx, y, o);
                  },
                }
              : {}),
          },
    );
  }
  /** The basic type size and line spacing, larger or smaller by a factor. */
  style(k = this.k || 1) {
    return { size: this.base * k, lead: this.family === 'serif' ? 1.46 : 1.42, marks: {}, k };
  }
  /** Turns blocks into pieces that can be placed one below the other. */
  blocks(list, width, el, cx = {}) {
    const out = [];
    const K = cx.k || 1;
    const st = { ...this.style(K), ...(cx.st || {}) };
    const S = st.size;
    list.forEach((b, i) => {
      const next = list[i + 1];
      const after = cx.tight ? S * 0.28 : S * 0.72;
      this.cur = el;
      switch (b.t) {
        case 'h': {
          const sizes = this.slides ? [2.1, 1.75, 1.3, 1.1, 1, 1] : [1.95, 1.5, 1.22, 1.06, 1, 1];
          const size = S * sizes[b.level - 1] * (b.title && !this.slides ? 1.12 : 1);
          const e = this.el(`H${b.level}`, el);
          const before = i || out.length ? S * [2.1, 1.9, 1.5, 1.2, 1.1, 1][b.level - 1] : 0;
          if (before && list[i - 1]?.t !== 'page') out.push(this.gap(before));
          const fr = this.text(
            b.c,
            width,
            { ...st, size, lead: 1.2, marks: { b: true, ...(b.level === 6 ? { i: true } : {}) }, align: b.align, head: true },
            e,
          );
          const f0 = fr[0];
          const d = f0.draw;
          f0.draw = (pg, x, y, o) => {
            if (!cx.cell) this.outline.push({ level: b.level, title: plain(b.c, ' ').replace(/\s+/g, ' ').trim(), page: pg, y: y - 4 });
            if (b.slug) this.dests.set(b.slug, { page: pg, y: y - 4 });
            d(pg, x, y, o);
          };
          out.push(...fr, { ...this.gap(S * [0.75, 0.6, 0.45, 0.35, 0.3, 0.3][b.level - 1]), keep: true });
          break;
        }
        case 'p': {
          const only = b.c.filter(x => x.t !== 'text' || x.v.trim());
          const e = this.el('P', el);
          const sub = b.subtitle
            ? { size: S * 1.25, marks: { color: '#555b66' } }
            : b.caption
              ? { size: S * 0.92, marks: { i: true, color: '#454b55' } }
              : {};
          const fr = this.text(
            b.c,
            width,
            { ...st, ...sub, marks: { ...st.marks, ...sub.marks }, align: b.align || cx.align, maxH: cx.maxH },
            e,
          );
          if (b.slug && b.ids) {
            const f0 = fr[0];
            const d = f0.draw;
            f0.draw = (pg, x, y, o) => {
              this.dests.set(b.slug, { page: pg, y: y - 4 });
              d(pg, x, y, o);
            };
          }
          if (only.length === 1 && only[0].t === 'img' && next?.t === 'p' && next.caption) fr[fr.length - 1].keep = true;
          out.push(...fr, this.gap(after));
          break;
        }
        case 'list': {
          const e = this.el('L', el);
          const pad = S * (b.ordered ? 1.75 : 1.45);
          const depth = cx.depth || 0;
          b.items.forEach((it, k) => {
            const li = this.el('LI', e);
            const lbl = this.el('Lbl', li);
            const bd = this.el('LBody', li);
            const mark =
              it.checked !== undefined
                ? null
                : b.ordered
                  ? `${listNumber((b.start || 1) + k, b.style || ['decimal', 'lower-alpha', 'lower-roman'][depth % 3])}.`
                  : ['•', '–', '▪'][depth % 3];
            const fr = this.blocks(it.blocks, width - pad, bd, { ...cx, depth: depth + 1, tight: true });
            while (fr.length && fr[fr.length - 1].gap) fr.pop();
            const f0 = fr.find(f => !f.gap);
            if (f0) {
              const d = f0.draw;
              const bl = f0.h;
              const pl = f0.place;
              const label = (pg, x, y) => {
                const base = y + Math.min(bl, S * st.lead) * 0.5 + S * 0.335;
                if (mark === null) {
                  pg.box(x - pad + S * 0.1, base - S * 0.72, S * 0.78, it.checked, lbl);
                  return;
                }
                const segs = this.segments(mark, { ...st.marks }, S);
                const w = sum(segs.map(s => s.w));
                let cx2 = x - S * 0.5 - w;
                pg.mark(lbl, () =>
                  pg.text(
                    segs.map(p => {
                      const q = { p, x: cx2, gap: 0 };
                      cx2 += p.w;
                      return q;
                    }),
                    base,
                    { size: S },
                    false,
                  ),
                );
              };
              if (pl)
                f0.place = (pg, x, y, o) => {
                  label(pg, x, y);
                  pl(pg, x, y, o);
                };
              else
                f0.draw = (pg, x, y, o) => {
                  label(pg, x, y);
                  d?.(pg, x, y, o);
                };
            }
            out.push(...this.shift(fr, pad));
            if (k < b.items.length - 1) out.push(this.gap(S * 0.26));
          });
          out.push(this.gap(after));
          break;
        }
        case 'quote': {
          const e = this.el('BlockQuote', el);
          const fr = this.blocks(b.blocks, width - S * 1.4, e, {
            ...cx,
            st: { ...(cx.st || {}), marks: { ...(st.marks || {}), color: '#454b55' } },
          });
          while (fr.length && fr[fr.length - 1].gap) fr.pop();
          out.push(
            ...this.shift(fr, S * 1.4, (pg, x, y, h) => pg.rect(x + 1, y, 2.2, h, CALLS[b.call]?.color || '#c5cad3')),
            this.gap(after),
          );
          break;
        }
        case 'code': {
          const e = this.el('Code', el);
          const size = S * 0.86;
          const cs = { size, lead: 1.38, marks: { code: true }, codeBlock: true };
          const pad = S * 0.7;
          const bg = (pg, x, y, h) => pg.rect(x, y, width, h, '#f1f3f6');
          const F = this.fonts.mono;
          const cw = F.width('0', size * 0.92);
          const per = Math.max(8, Math.floor((width - pad * 2) / cw));
          // each row is a list of text pieces; a long line goes on in the next row, a little further in
          const rows = codeLines(b).flatMap(line => {
            const chars = line.flatMap(r => [...r.v].map(v => ({ v, r })));
            const join = part => {
              const out = [];
              for (const { v, r } of part)
                if (out.length && out[out.length - 1].from === r) out[out.length - 1].v += v;
                else out.push({ ...r, v, from: r });
              return out.map(({ from, ...r }) => r);
            };
            if (chars.length <= per || /[^\x00-\u024f\u2500-\u257f]/.test(plain(line))) return [line];
            const o = [];
            const ind = /^ */.exec(plain(line))[0].length;
            let s = chars;
            while (s.length > per) {
              let k = per;
              for (let q = per; q > per * 0.6; q--)
                if (/[\s,;(){}[\]=+&|]/.test(s[q - 1].v)) {
                  k = q;
                  break;
                }
              o.push(join(s.slice(0, k)));
              const space = run(' ');
              s = [...Array.from({ length: Math.min(ind + 2, 12) }, () => ({ v: ' ', r: space })), ...s.slice(k)];
            }
            o.push(join(s));
            return o;
          });
          out.push(...this.shift([{ ...this.gap(pad * 0.8), solid: true, draw: () => {} }], pad, bg));
          rows.forEach((l, k) => {
            const line = this.lines(l.length ? l.map(r => ({ ...r, v: r.v.replace(/ /g, '\u00a0') })) : [run('\u00a0')], 1e6, cs)[0];
            const f = this.lineFrag(line, width - pad * 2, cs, e);
            if (k === 0 || k === rows.length - 2) f.keep = true;
            out.push(...this.shift([f], pad, bg));
          });
          out.push(...this.shift([{ ...this.gap(pad * 0.8), solid: true, draw: () => {} }], pad, bg), this.gap(after));
          break;
        }
        case 'math': {
          const m = this.math?.get(b.tex + '|1');
          const e = this.el('Formula', el, { alt: b.tex });
          if (m) {
            let w = m.w * S;
            let h = m.h * S;
            const k = Math.min(1, width / w);
            w *= k;
            h *= k;
            out.push({ h: h + 4, draw: (pg, x, y) => pg.mark(e, () => pg.picture(m, x + (width - w) / 2, y + 2, w, h)) }, this.gap(after));
          } else out.push(...this.text([run(texToText(b.tex), { i: true })], width, { ...st, align: 'center' }, e), this.gap(after));
          break;
        }
        case 'hr':
          out.push(this.gap(S * 0.5), { h: 1, draw: (pg, x, y) => pg.rect(x, y, width, 0.6, '#c5cad3') }, this.gap(S * 1.2));
          break;
        case 'page':
          if (this.fromBook || this.slides || this.bookish || !b.soft) out.push({ brk: true });
          break;
        case 'table':
          append(out, this.table(b, width, el, cx));
          out.push(this.gap(cx.tight ? after : S * 1.15));
          break;
      }
    });
    return out;
  }

  /* --- tables --- */
  /** Sets a table, over several pages if needed, with its heading rows repeated. */
  table(t, width, el, cx = {}) {
    const { grid, cols } = tableGrid(t);
    const rowsN = grid.length;
    if (!cols) return [];
    const K0 = (cx.k || 1) * (t.fromSheet && rowsN > 30 ? 0.9 : 0.95);
    const sample = rowsN > 600 ? grid.filter((_, i) => i < 300 || i % Math.ceil(rowsN / 300) === 0) : grid;
    const cellSt = (r, c, s) => ({ b: r < t.head || (t.keyed && c === 0) || s.cell.th });
    const size0 = this.base * K0;
    const pad = Math.min(5, size0 * 0.5);
    const mins = Array(cols).fill(0);
    const maxs = Array(cols).fill(0);
    const wOf = (text, r, z) => sum(this.segments(text, r, z).map(s => s.w));
    sample.forEach(g => {
      const r = grid.indexOf(g);
      g.forEach((s, c) => {
        if (s.empty || !s.first) return;
        const span = s.cell.span || 1;
        const m = cellSt(r, c, s);
        let mn = 0;
        let mx = 0;
        eachBlock(s.cell.blocks, b => {
          if (b.c) {
            let line = 0;
            for (const n of b.c) {
              if (n.t === 'text') {
                const mk = { ...marksOf(n), ...(m.b ? { b: true } : {}) };
                for (const w of n.v.split(/\s+/)) if (w) mn = Math.max(mn, wOf(w.length > 40 ? w.slice(0, 40) : w, mk, size0));
                line += wOf(n.v, mk, size0);
              } else if (n.t === 'br') {
                mx = Math.max(mx, line);
                line = 0;
              } else if (n.t === 'img') {
                const w = (n.w || 100) * 0.75;
                line += w;
                mn = Math.max(mn, Math.min(w, 60));
              } else line += size0 * 2;
            }
            mx = Math.max(mx, line);
          } else if (b.t === 'code') {
            mx = Math.max(mx, ...b.text.split('\n').map(l => l.length * size0 * 0.55));
            mn = Math.max(mn, 40);
          }
        });
        if (span === 1) {
          mins[c] = Math.max(mins[c], mn);
          maxs[c] = Math.max(maxs[c], mx);
        } else
          for (let k = 0; k < span; k++) {
            mins[c + k] = Math.max(mins[c + k] || 0, (mn / span) * 0.6);
            maxs[c + k] = Math.max(maxs[c + k] || 0, (mx / span) * 0.8);
          }
      });
    });
    for (let c = 0; c < cols; c++) {
      maxs[c] = Math.max(maxs[c], mins[c], size0) + pad * 2 + 1;
      mins[c] = Math.max(mins[c], size0 * 0.8) + pad * 2 + 1;
    }
    // shrink the type of a wide table, but never below a readable size
    let k = 1;
    const need = sum(mins);
    if (need > width) k = Math.max(width / need, Math.min(1, 6.2 / size0));
    const w = Array(cols).fill(0);
    const mi = mins.map(x => x * k);
    const ma = maxs.map(x => x * k);
    const sMi = sum(mi);
    const sMa = sum(ma);
    if (sMa <= width) {
      const full = sMa > width * 0.55 || (t.keyed === true && false);
      for (let c = 0; c < cols; c++) w[c] = full ? ma[c] + ((width - sMa) * ma[c]) / sMa : ma[c];
    } else if (sMi <= width) {
      const room = ma.map((x, c) => Math.sqrt(Math.max(0, x - mi[c])));
      const sr = sum(room) || 1;
      for (let c = 0; c < cols; c++) w[c] = mi[c] + ((width - sMi) * room[c]) / sr;
      for (let q = 0; q < 3; q++) {
        let spare = 0;
        const open = [];
        for (let c = 0; c < cols; c++)
          if (w[c] > ma[c]) {
            spare += w[c] - ma[c];
            w[c] = ma[c];
          } else if (w[c] < ma[c]) open.push(c);
        if (spare < 1 || !open.length) break;
        for (const c of open) w[c] += spare / open.length;
      }
    } else for (let c = 0; c < cols; c++) w[c] = (width * mi[c]) / sMi;
    const X = [0];
    for (const x of w) X.push(X[X.length - 1] + x);
    const p = pad * k;
    const kk = K0 * k;
    const te = this.el('Table', el);
    const LINE = '#c5cad3';
    const headEl = t.head ? this.el('THead', te) : null;
    const bodyEl = t.head < rowsN ? this.el('TBody', te) : null;
    const cellsOf = r => {
      const out = [];
      for (let c = 0; c < cols;) {
        const s = grid[r][c];
        const span = s.empty ? 1 : s.cell.span || 1;
        if (!s.empty && s.first) out.push({ s, c, span, rs: Math.min(s.cell.rspan || 1, rowsN - r) });
        else if (s.empty) out.push({ s, c, span: 1, rs: 1, blank: true });
        c = s.first || s.empty ? c + span : c + 1;
      }
      return out;
    };
    const make = r => {
      const tr = this.el('TR', r < t.head ? headEl : bodyEl);
      return cellsOf(r).map(q => {
        const m = cellSt(r, q.c, q.s);
        const e = this.el(m.b ? 'TH' : 'TD', tr, { span: q.span, rspan: q.rs, scope: r < t.head ? 'Column' : m.b ? 'Row' : null });
        const cw = X[Math.min(cols, q.c + q.span)] - X[q.c];
        const dark = q.s.cell.bg && luminance(q.s.cell.bg) < 0.35;
        const st = { marks: { ...(m.b ? { b: true } : {}), ...(dark ? { color: '#ffffff' } : {}) } };
        const fr = q.blank
          ? []
          : this.blocks(q.s.cell.blocks, Math.max(8, cw - p * 2), e, {
              ...cx,
              cell: true,
              k: kk,
              tight: true,
              depth: 0,
              align: q.s.cell.align || t.align?.[q.c],
              st,
              maxH: 260,
            });
        while (fr.length && fr[fr.length - 1].gap) fr.pop();
        return { ...q, w: cw, fr, h: sum(fr.map(f => f.h)) + p * 1.7, bg: q.s.cell.bg || (r < t.head ? '#eef1f5' : null) };
      });
    };
    const paint = (pg, x, y, cells, h, part) => {
      for (const q of cells) if (q.bg) pg.rect(x + X[q.c], y, q.w, q.hh ?? h, q.bg);
      for (const q of cells) {
        const hh = q.hh ?? h;
        pg.rect(x + X[q.c], y, q.w + 0.5, 0.5, LINE);
        pg.rect(x + X[q.c], y, 0.5, hh, LINE);
        pg.rect(x + X[q.c] + q.w, y, 0.5, hh + 0.5, LINE);
        pg.rect(x + X[q.c], y + hh, q.w + 0.5, 0.5, LINE);
      }
      for (const q of cells) {
        let cy = y + p * 0.85;
        for (const f of part ? part.get(q) || [] : q.fr) {
          f.draw?.(pg, x + X[q.c] + p, cy, { h: f.h });
          if (f.place) f.place(pg, x + X[q.c] + p, cy, { h: f.h });
          cy += f.h;
        }
      }
    };
    const out = [];
    const id = {};
    const minH = this.base * kk * 1.35 + p * 1.7;
    const headFr = [];
    let r = 0;
    while (r < rowsN) {
      // rows tied together by a cell that spans them move as one piece
      let end = r + 1;
      for (let q = r; q < end; q++) for (const c of cellsOf(q)) end = Math.max(end, Math.min(rowsN, q + c.rs));
      const rows = [];
      for (let q = r; q < end; q++) rows.push(make(q));
      const hs = rows.map(cs => Math.max(minH, ...cs.filter(c => c.rs === 1).map(c => c.h)));
      rows.forEach((cs, i) =>
        cs.forEach(c => {
          if (c.rs > 1) {
            const have = sum(hs.slice(i, i + c.rs));
            if (c.h > have) hs[Math.min(hs.length - 1, i + c.rs - 1)] += c.h - have;
          }
        }),
      );
      rows.forEach((cs, i) =>
        cs.forEach(c => {
          if (c.rs > 1) c.hh = sum(hs.slice(i, i + c.rs));
        }),
      );
      const h = sum(hs);
      const isHead = r < t.head;
      const f = {
        h,
        row: true,
        table: id,
        head: isHead,
        keep: isHead,
        place: (pg, x, y, o) => {
          if (o.part) {
            paint(pg, x, y, rows[0], o.h, o.part);
            return;
          }
          let yy = y;
          rows.forEach((cs, i) => {
            paint(pg, x, yy, cs, hs[i]);
            yy += hs[i];
          });
        },
        single: rows.length === 1 ? rows[0] : null,
        pad: p * 1.7,
      };
      if (isHead) headFr.push(f);
      f.headRows = headFr;
      out.push(f);
      r = end;
    }
    // a short table stays on one page; a long one never strands its first or last row
    const bodyRows = out.filter(f => !f.head);
    if (bodyRows.length <= 7)
      bodyRows.slice(0, -1).forEach(f => {
        f.keep = true;
      });
    else {
      bodyRows[0].keep = true;
      bodyRows[bodyRows.length - 2].keep = true;
    }
    if (t.caption) {
      const ce = this.el('Caption', te);
      const cap = this.text([run(t.caption, { b: true })], width, { ...this.style(cx.k || 1) }, ce);
      cap.forEach(f => {
        f.keep = true;
      });
      return [...cap, { ...this.gap(4), keep: true }, ...out];
    }
    return out;
  }

  /* --- pages --- */
  /** Starts a page. */
  newPage() {
    const pg = new PdfPage(this, this.W, this.H);
    this.pages.push(pg);
    this.pg = pg;
    this.y = this.m.t;
    return pg;
  }
  /** Places the pieces on pages, and decides where each page ends. */
  async flow(list) {
    const x = this.m.l;
    const top = this.m.t;
    const bottom = () => this.H - this.m.b;
    if (!this.pg) this.newPage();
    let done = 0;
    const heads = f => {
      if (f?.row && !f.head && f.headRows.length && sum(f.headRows.map(h => h.h)) < (bottom() - top) * 0.4)
        for (const h of f.headRows) {
          this.pg.artifact = true;
          h.place(this.pg, x, this.y, { h: h.h });
          this.pg.artifact = false;
          this.y += h.h;
        }
    };
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (++done % 200 === 0) await maybeBreathe();
      if (f.brk) {
        if (this.y > top || this.pg.used) this.newPage();
        continue;
      }
      if (f.gap && !f.solid) {
        if (this.y > top) {
          if (this.y + f.h < bottom()) f.draw?.(this.pg, x, this.y, { h: f.h });
          this.y += f.h;
        }
        continue;
      }
      let need = f.h;
      let j = i;
      while (list[j]?.keep && list[j + 1] && !list[j + 1].brk && need < (bottom() - top) * 0.6) {
        j++;
        const g = list[j];
        need += g.h;
        if (!g.keep && !g.gap) break;
      }
      if (this.y + need > bottom() + 0.5 && this.y > top + 1) {
        const tall = f.row && f.single && f.h > (bottom() - top) * 0.55 && bottom() - this.y > 90;
        if (!tall) {
          this.newPage();
          heads(f);
        }
      }
      if (f.row) {
        if (this.y + f.h <= bottom() + 0.5 || !f.single) {
          f.place(this.pg, x, this.y, { h: f.h });
          this.y += f.h;
          this.pg.used = true;
          continue;
        }
        // a row taller than what is left: print what fits, carry on overleaf
        const rest = new Map(f.single.map(q => [q, [...q.fr]]));
        let guard = 0;
        while ([...rest.values()].some(l => l.length) && guard++ < 400) {
          const room = bottom() - this.y - f.pad;
          const part = new Map();
          let h = 0;
          for (const [q, l] of rest) {
            const take = [];
            let u = 0;
            while (l.length && (u + l[0].h <= room || (!take.length && this.y <= top + 60))) {
              u += l[0].h;
              take.push(l.shift());
            }
            while (l.length && l[0].gap && !l[0].solid) l.shift();
            part.set(q, take);
            h = Math.max(h, u);
          }
          if (h > 0) {
            f.place(this.pg, x, this.y, { h: h + f.pad, part });
            this.y += h + f.pad;
            this.pg.used = true;
          }
          if ([...rest.values()].some(l => l.length)) {
            this.newPage();
            heads(f);
          }
        }
        continue;
      }
      f.draw?.(this.pg, x, this.y, { h: f.h });
      this.y += f.h;
      this.pg.used = true;
    }
  }

  /* --- finishing --- */
  /** Writes page numbers, links, bookmarks and tags, and returns the file. */
  async finish(meta, { numbers = true } = {}) {
    const P = this.pdf;
    const pagesId = P.ref();
    const rootId = P.ref();
    const structId = P.ref();
    const pageIds = this.pages.map(() => P.ref());
    const N = this.pages.length;
    this.pages.forEach((p, i) => {
      p.id = pageIds[i];
      p.no = i;
    });
    if (numbers && N > 1)
      this.pages.forEach((p, i) => {
        const s = this.segments(`${i + 1} / ${N}`, { color: '#6b7280' }, 8.5);
        const w = sum(s.map(q => q.w));
        let cx = (p.W - w) / 2;
        p.artifact = true;
        p.text(
          s.map(q => {
            const o = { p: q, x: cx, gap: 0 };
            cx += q.w;
            return o;
          }),
          p.H - Math.min(26, this.m.b * 0.5),
          { size: 8.5 },
          false,
        );
        p.artifact = false;
      });
    // structure tree: ids first, then the elements, dropping empty ones
    const live = e => {
      e.kids = e.kids.filter(k => k.mcid !== undefined || k.objr || live(k));
      return e.kids.length > 0;
    };
    live(this.tree);
    const all = [];
    const number = e => {
      e.id = P.ref();
      all.push(e);
      e.kids.forEach(k => {
        if (k.type) number(k);
      });
    };
    number(this.tree);
    const parents = this.pages.map(() => []);
    const annotParents = [];
    for (const e of all) for (const k of e.kids) if (k.mcid !== undefined) parents[k.page.no][k.mcid] = e.id;
    // annotations
    const byPage = this.pages.map(() => []);
    for (const a of this.annots) {
      let act;
      if (a.url[0] === '#') {
        const d = this.dests.get(a.url.slice(1));
        if (!d) continue;
        act = `/Dest[${d.page.id} 0 R/XYZ 0 ${num(d.page.H - Math.max(0, d.y))} null]`;
      } else act = `/A<</S/URI/URI${pdfStr(encodeURI(a.url).replace(/%25([\da-f]{2})/gi, '%$1'))}>>`;
      const key = this.pages.length + annotParents.length;
      const id = P.add(
        `<</Type/Annot/Subtype/Link/Rect[${num(a.x)} ${num(a.page.H - a.y - a.h)} ${num(a.x + a.w)} ${num(a.page.H - a.y)}]/Border[0 0 0]/F 4${act}/P ${a.page.id} 0 R/StructParent ${key}${a.url[0] === '#' ? '' : `/Contents${pdfStr(a.url.slice(0, 200))}`}>>`,
      );
      byPage[a.page.no].push(id);
      if (a.el.id) {
        annotParents.push(a.el.id);
        a.el.kids.push({ objr: id, page: a.page });
      } else annotParents.push(all[0].id);
    }
    for (const e of all) {
      const kd = e.kids
        .map(k =>
          k.type
            ? `${k.id} 0 R`
            : k.objr
              ? `<</Type/OBJR/Obj ${k.objr} 0 R/Pg ${k.page.id} 0 R>>`
              : `<</Type/MCR/Pg ${k.page.id} 0 R/MCID ${k.mcid}>>`,
        )
        .join(' ');
      const attrs =
        e.type === 'TH' || e.type === 'TD'
          ? [
              e.span > 1 ? `/ColSpan ${e.span}` : '',
              e.rspan > 1 ? `/RowSpan ${e.rspan}` : '',
              e.type === 'TH' && e.scope ? `/Scope/${e.scope}` : '',
            ].join('')
          : '';
      P.set(
        e.id,
        `<</Type/StructElem/S/${e.type}/P ${e === this.tree ? structId : e.parent.id} 0 R/K[${kd}]${e.alt ? `/Alt${pdfStr(e.alt.slice(0, 500))}` : ''}${attrs ? `/A<</O/Table${attrs}>>` : ''}>>`,
      );
    }
    const nums = [
      ...parents.map((p, i) => `${i}[${Array.from(p, x => (x ? `${x} 0 R` : 'null')).join(' ')}]`),
      ...annotParents.map((id, i) => `${N + i} ${id} 0 R`),
    ];
    P.set(
      structId,
      `<</Type/StructTreeRoot/K ${this.tree.id} 0 R/ParentTree<</Nums[${nums.join(' ')}]>>/ParentTreeNextKey ${nums.length}>>`,
    );
    // fonts
    const fontRefs = {};
    for (const [k, F] of Object.entries(this.fonts)) {
      if (!F.used.size) continue;
      const tag = [
        ...hash32(utf8(k + F.used.size))
          .toUpperCase()
          .replace(/[^A-Z]/g, ''),
        ...'ABCDEF',
      ]
        .slice(0, 6)
        .join('');
      const name = `${tag}+${{ sans: 'SourceSans3', serif: 'SourceSerif4', mono: 'SourceCodePro', symbols: 'DejaVuSans' }[k.split('-')[0]]}${{ b: '-Bold', i: '-Italic', bi: '-BoldItalic' }[k.split('-')[1]] || '-Regular'}`;
      const gids = [...F.used.keys()].sort((a, b) => a - b);
      const s = F.subset(gids);
      const file = P.flate(`/Length1 ${s.length}`, s);
      const e = v => Math.round((v * 1000) / F.upm);
      const desc = P.add(
        `<</Type/FontDescriptor/FontName/${name}/Flags ${(k.startsWith('mono') ? 1 : 0) + (k.startsWith('serif') ? 2 : 0) + 4 + (F.angle ? 64 : 0)}/FontBBox[${F.box.map(e).join(' ')}]/ItalicAngle ${num(F.angle)}/Ascent ${Math.round(F.asc * 1000)}/Descent ${-Math.round(F.desc * 1000)}/CapHeight ${Math.round(F.cap * 1000)}/StemV ${/b/.test(k.split('-')[1] || '') ? 140 : 80}/FontFile2 ${file} 0 R>>`,
      );
      const W = [];
      let i = 0;
      while (i < gids.length) {
        let j = i;
        const ws = [];
        while (j < gids.length && gids[j] === gids[i] + j - i) ws.push(num((F.adv(gids[j++]) * 1000) / F.upm));
        W.push(`${gids[i]}[${ws.join(' ')}]`);
        i = j;
      }
      fontRefs[k] = P.add(
        `<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H/DescendantFonts[<</Type/Font/Subtype/CIDFontType2/BaseFont/${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${desc} 0 R/DW 1000/W[${W.join('')}]/CIDToGIDMap/Identity>>]/ToUnicode ${P.flate('', toUnicode([...F.used]))} 0 R>>`,
      );
    }
    if (this.ghost.size) fontRefs.ghost = ghostFont(P, this.fonts.sans, this.ghost);
    const res = P.add(
      `<</Font<<${Object.entries(fontRefs)
        .map(([k, id]) => `/${k.replace('-', '')} ${id} 0 R`)
        .join('')}>>/XObject<<${[...this.images.values()].map(i => `/${i.name} ${i.id} 0 R`).join('')}>>>>`,
    );
    for (const [i, p] of this.pages.entries()) {
      const c = P.flate('', p.out.join('\n'));
      P.set(
        pageIds[i],
        `<</Type/Page/Parent ${pagesId} 0 R/MediaBox[0 0 ${num(p.W)} ${num(p.H)}]/Resources ${res} 0 R/Contents ${c} 0 R/StructParents ${i}/Tabs/S${byPage[i].length ? `/Annots[${byPage[i].map(a => `${a} 0 R`).join(' ')}]` : ''}>>`,
      );
      if (i % 50 === 0) await maybeBreathe();
    }
    P.set(pagesId, `<</Type/Pages/Count ${N}/Kids[${pageIds.map(i => `${i} 0 R`).join(' ')}]>>`);
    // bookmarks
    let ol = null;
    if (this.outline.length > 1) {
      ol = P.ref();
      const root = { level: 0, kids: [] };
      const stack = [root];
      for (const o of this.outline) {
        const n = { ...o, kids: [], id: P.ref() };
        while (stack[stack.length - 1].level >= n.level) stack.pop();
        n.up = stack[stack.length - 1];
        n.up.kids.push(n);
        stack.push(n);
      }
      root.id = ol;
      const total = n => n.kids.length + sum(n.kids.map(total));
      const emit = n =>
        n.kids.forEach((k, i) => {
          P.set(
            k.id,
            `<</Title${pdfStr(k.title.slice(0, 300) || ' ')}/Parent ${n.id} 0 R/Dest[${k.page.id} 0 R/XYZ 0 ${num(k.page.H - Math.max(0, k.y))} null]${i ? `/Prev ${n.kids[i - 1].id} 0 R` : ''}${n.kids[i + 1] ? `/Next ${n.kids[i + 1].id} 0 R` : ''}${k.kids.length ? `/First ${k.kids[0].id} 0 R/Last ${k.kids[k.kids.length - 1].id} 0 R/Count ${k.level < 2 ? total(k) : -total(k)}` : ''}>>`,
          );
          emit(k);
        });
      emit(root);
      P.set(ol, `<</Type/Outlines/First ${root.kids[0].id} 0 R/Last ${root.kids[root.kids.length - 1].id} 0 R/Count ${root.kids.length}>>`);
    }
    const d = new Date();
    const z = d.getTimezoneOffset();
    const stamp = `D:${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}${z > 0 ? '-' : '+'}${pad2(Math.floor(Math.abs(z) / 60))}'${pad2(Math.abs(z) % 60)}'`;
    P.set(
      rootId,
      `<</Type/Catalog/Pages ${pagesId} 0 R/StructTreeRoot ${structId} 0 R/MarkInfo<</Marked true>>/Lang${pdfStr(meta.lang || 'en')}/ViewerPreferences<</DisplayDocTitle true>>${ol ? `/Outlines ${ol} 0 R` : ''}>>`,
    );
    const info = P.add(
      `<<${[
        ['Title', meta.title],
        ['Author', meta.author],
        ['Subject', meta.subject],
        ['Keywords', meta.keywords],
      ]
        .map(([k, v]) => (v ? `/${k}${pdfStr(String(v).slice(0, 500))}` : ''))
        .join('')}/Creator(Interchange)/Producer(Interchange)/CreationDate(${stamp})/ModDate(${stamp})>>`,
    );
    return P.finish(rootId, info);
  }
  /** Stores a picture once and returns its name. Runs before any page is drawn. */
  async addImage(n) {
    const key = n.key || hash32(n.bytes);
    if (this.images.has(key)) return;
    const P = this.pdf;
    const name = `I${this.images.size + 1}`;
    let id = null;
    const j = n.mime === 'image/jpeg' && jpegInfo(n.bytes);
    if (j && j.orientation === 1 && (j.comps === 3 || j.comps === 1) && j.bits === 8)
      id = P.add(
        `/Type/XObject/Subtype/Image/Width ${j.w}/Height ${j.h}/ColorSpace/${j.comps === 1 ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode`,
        n.bytes,
      );
    else {
      const c = await toCanvas(n.bytes, n.mime);
      id = this.canvasImage(c);
    }
    this.images.set(key, { name, id });
  }
  /** One colour seen through a mask: how formulas are stored. */
  maskImage(m) {
    const P = this.pdf;
    const k = P.add(
      `/Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode`,
      m.data,
    );
    return P.add(
      `/Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceRGB/BitsPerComponent 8/SMask ${k} 0 R`,
      new Uint8Array([27, 29, 33]),
    );
  }
  /** Stores a canvas as a picture in the file. */
  canvasImage(c) {
    const P = this.pdf;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const n = c.width * c.height;
    const px = new Uint8Array(n * 3);
    const al = new Uint8Array(n);
    let clear = false;
    let grey = true;
    for (let i = 0, a = 0, b = 0; i < n; i++, a += 4, b += 3) {
      px[b] = d[a];
      px[b + 1] = d[a + 1];
      px[b + 2] = d[a + 2];
      al[i] = d[a + 3];
      if (d[a + 3] !== 255) clear = true;
      if (d[a] !== d[a + 1] || d[a] !== d[a + 2]) grey = false;
    }
    const mask = clear
      ? P.flate(`/Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceGray/BitsPerComponent 8`, al)
      : null;
    let data = px;
    if (grey) {
      data = new Uint8Array(n);
      for (let i = 0; i < n; i++) data[i] = px[i * 3];
    }
    return P.flate(
      `/Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/${grey ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8${mask ? `/SMask ${mask} 0 R` : ''}`,
      data,
    );
  }
  /** A code for one character of the unseen text layer; characters beyond 16 bits get a spare code of their own. */
  ghostCode(ch) {
    let c = ch.codePointAt(0);
    if (c > 0xffff) {
      if (!this.astral.has(ch)) this.astral.set(ch, 0xe000 + this.astral.size);
      c = this.astral.get(ch);
    }
    this.ghost.set(c, ch);
    return c;
  }
  /** Text in a script the built-in fonts lack, drawn with the device's fonts. */
  sysImage(text, r, size, color) {
    const key = `s|${text}|${r.b ? 1 : 0}${r.i ? 1 : 0}|${size.toFixed(2)}|${color}`;
    if (this.images.has(key)) return this.images.get(key);
    const S = 4.2;
    const w = this.sysWidth(text, r, size);
    const pad = size * 0.25;
    const c = makeCanvas(Math.ceil((w + pad * 2) * S), Math.ceil(size * 1.7 * S));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.font = this.sysFont(r, size * S);
    x.fillStyle = color;
    x.textBaseline = 'alphabetic';
    x.direction = isRtl(text) ? 'rtl' : 'ltr';
    x.textAlign = 'left';
    x.fillText(text, pad * S, size * 1.2 * S);
    const P = this.pdf;
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const n = c.width * c.height;
    let flat = true;
    const cr = parseInt(color.slice(1), 16);
    const R = cr >> 16;
    const G = (cr >> 8) & 255;
    const B = cr & 255;
    for (let i = 0; i < d.length && flat; i += 4)
      if (d[i + 3] > 200 && (Math.abs(d[i] - R) > 12 || Math.abs(d[i + 1] - G) > 12 || Math.abs(d[i + 2] - B) > 12)) flat = false;
    let id;
    if (flat) {
      const al = new Uint8Array(n);
      for (let i = 0; i < n; i++) al[i] = d[i * 4 + 3];
      const m = P.flate(`/Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceGray/BitsPerComponent 8`, al);
      id = P.add(
        `/Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceRGB/BitsPerComponent 8/SMask ${m} 0 R`,
        Uint8Array.from([R, G, B]),
      );
    } else id = this.canvasImage(c);
    const o = { name: `I${this.images.size + 1}`, id, w: c.width / S, h: c.height / S, dx: pad, up: size * 1.2 };
    this.images.set(key, o);
    return o;
  }
}
/** Right-to-left text is stored the way it appears, which is what PDF readers expect when copying. */
function visualOrder(s) {
  if (!/[\u0591-\u07ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(s)) return s;
  const runs = s.match(
    /[\u0591-\u07ff\ufb1d-\ufdff\ufe70-\ufeff]+(?:[^\p{L}\p{N}]*[\u0591-\u07ff\ufb1d-\ufdff\ufe70-\ufeff]+)*|[^\u0591-\u07ff\ufb1d-\ufdff\ufe70-\ufeff]+/gu,
  ) || [s];
  return runs
    .reverse()
    .map(r => (/[\u0591-\u07ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(r) ? [...r].reverse().join('') : r.replace(/^(\s*)(.*?)(\s*)$/s, '$3$2$1')))
    .join('');
}
/** The table that lets PDF readers turn glyphs back into text, for search and copying. */
const toUnicode = pairs => {
  const h = s => [...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('');
  const rows = pairs.map(([g, s]) => `<${g.toString(16).padStart(4, '0')}><${h(s)}>`);
  const out = [];
  for (let i = 0; i < rows.length; i += 100) {
    const p = rows.slice(i, i + 100);
    out.push(`${p.length} beginbfchar\n${p.join('\n')}\nendbfchar`);
  }
  return `/CIDInit/ProcSet findresource begin 12 dict begin begincmap/CIDSystemInfo<</Registry(Adobe)/Ordering(UCS)/Supplement 0>>def/CMapName/Adobe-Identity-UCS def/CMapType 2 def 1 begincodespacerange<0000><FFFF>endcodespacerange\n${out.join('\n')}\nendcmap CMapName currentdict/CMap defineresource pop end end`;
};

/** The drawing commands of one page. */
class PdfPage {
  constructor(w, W, H) {
    this.w = w;
    this.W = W;
    this.H = H;
    this.out = [];
    this.mc = 0;
    this.artifact = false;
  }
  /** Runs `fn` as tagged content belonging to a structure element. */
  mark(el, fn) {
    if (this.artifact) {
      this.out.push('/Artifact BMC');
      fn();
      this.out.push('EMC');
      return;
    }
    const id = this.mc++;
    el.kids.push({ mcid: id, page: this });
    this.out.push(`/${el.type} <</MCID ${id}>> BDC`);
    fn();
    this.out.push('EMC');
  }
  /** Fills a rectangle, as decoration that screen readers skip. */
  rect(x, y, w, h, color) {
    this.out.push(`/Artifact BMC ${rgb(color)} rg ${num(x)} ${num(this.H - y - h)} ${num(w)} ${num(h)} re f EMC`);
  }
  /** Draws the pieces of one line. */
  text(items, by, st, rtl) {
    const w = this.w;
    const y = this.H - by;
    let i = 0;
    const own = this.artifact && !this.nested;
    if (own) this.out.push('/Artifact BMC');
    while (i < items.length) {
      const { p } = items[i];
      if (!p.v) {
        i++;
        continue;
      }
      const link = p.r?.link;
      const color = link ? '#0b57d0' : p.r?.color || '#1b1d21';
      if (p.face === 'sys') {
        // one picture per stretch of same-looking text, so letters join up as they should
        let j = i;
        let s = '';
        const x0 = items[i].x;
        let x1 = x0;
        while (
          j < items.length &&
          items[j].p.face === 'sys' &&
          items[j].p.size === p.size &&
          !!items[j].p.r?.b === !!p.r?.b &&
          !!items[j].p.r?.i === !!p.r?.i &&
          (items[j].p.r?.color || '') === (p.r?.color || '')
        ) {
          const q = items[j];
          if (rtl) s = q.p.v + (j > i && q.gap ? ' ' : '') + s;
          else s += (j > i && q.gap ? ' ' : '') + q.p.v;
          x1 = q.x + q.p.w;
          j++;
        }
        const im = w.sysImage(s, p.r || {}, p.size, color);
        const ty = y + (p.rise || 0);
        this.out.push(`q ${num(im.w)} 0 0 ${num(im.h)} ${num(x0 - im.dx)} ${num(ty - (im.h - im.up))} cm /${im.name} Do Q`);
        const u = [...visualOrder(s)].map(ch => w.ghostCode(ch));
        this.out.push(
          `BT 3 Tr /ghost ${num(p.size)} Tf ${num((100 * (x1 - x0)) / (u.length * p.size || 1))} Tz 1 0 0 1 ${num(x0)} ${num(ty)} Tm <${u.map(c => c.toString(16).padStart(4, '0')).join('')}> Tj 100 Tz 0 Tr ET`,
        );
        i = j;
        continue;
      }
      const F = w.fonts[p.face];
      const sh = F.shape(p.v);
      const slant = p.r?.i && (p.face.startsWith('mono') || p.face === 'symbols') ? '.2' : '0';
      let cur = '';
      const arr = [];
      sh.g.forEach(([g, ch], k) => {
        if (sh.k[k]) {
          if (cur) arr.push(`<${cur}>`);
          cur = '';
          arr.push(num(-sh.k[k]));
        }
        cur += g.toString(16).padStart(4, '0');
        if (!F.used.has(g)) F.used.set(g, ch);
      });
      // a real space between words keeps copied text readable
      const nx = items[i + 1];
      const sp = nx && nx.gap > 0.1 && F.map.get(32);
      if (sp !== undefined && sp) {
        cur += sp.toString(16).padStart(4, '0');
        if (!F.used.has(sp)) F.used.set(sp, ' ');
      }
      if (cur) arr.push(`<${cur}>`);
      this.out.push(
        `BT ${rgb(color)} rg /${p.face.replace('-', '')} ${num(p.size)} Tf 1 0 ${slant} 1 ${num(items[i].x)} ${num(y + (p.rise || 0))} Tm ${arr.length === 1 ? `${arr[0]} Tj` : `[${arr.join('')}] TJ`} ET`,
      );
      i++;
    }
    if (own) this.out.push('EMC');
  }
  /** Places a picture. */
  picture(n, x, y, w, h) {
    const im = this.w.images.get(n.key || hash32(n.bytes));
    if (im) this.out.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(this.H - y - h)} cm /${im.name} Do Q`);
  }
  /** Makes an area a link. */
  link(x, y, w, h, url, el) {
    if (this.artifact) return;
    let u = url;
    if (u[0] === '#') {
      u = '#' + (u.startsWith('#fn-') ? u.slice(1) : this.w.anchors.find(u) || '');
      if (u === '#') return;
    } else if (!/^(https?|mailto|tel|ftp):/i.test(u)) return;
    this.w.annots.push({ page: this, x, y, w, h, url: u, el });
  }
  /** Draws a tick box, ticked or empty. */
  box(x, y, s, on, el) {
    const Y = this.H - y - s;
    this.mark(el, () => {
      this.out.push(
        `q 0.7 w ${rgb('#454b55')} RG ${num(x)} ${num(Y)} ${num(s)} ${num(s)} re S${on ? ` 1.2 w 1 J 1 j ${num(x + s * 0.22)} ${num(Y + s * 0.5)} m ${num(x + s * 0.42)} ${num(Y + s * 0.28)} l ${num(x + s * 0.8)} ${num(Y + s * 0.74)} l S` : ''} Q`,
      );
    });
  }
}

/** MathML as an element that can stand in the page without risk: nothing in it runs or leads anywhere, whatever the formula was. */
const mathElement = mathml => {
  const math = new DOMParser().parseFromString(mathml, 'text/html').querySelector('math');
  if (!math) return null;
  for (const e of math.querySelectorAll('*')) if (e.namespaceURI !== math.namespaceURI) e.remove();
  return harmless(math);
};
/** Draws formulas with the browser's own maths layout and keeps them as sharp, compact masks. */
async function formulaPictures(doc, progress) {
  const want = new Map();
  eachInline(doc, n => {
    if (n.t === 'math') want.set(n.tex + '|0', n.tex);
  });
  eachBlock(doc.blocks, b => {
    if (b.t === 'math') want.set(b.tex + '|1', b.tex);
  });
  const out = new Map();
  if (!want.size) return out;
  const render = await mathEngine();
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-9999px;top:0;font-size:40px;line-height:1.2;color:#1b1d21;white-space:nowrap';
  document.body.append(host);
  // a maths book has thousands: there, plain letters and numbers are set as text
  const many = want.size > 600;
  let n = 0;
  try {
    for (const [key, tex] of want) {
      if (n++ % 40 === 39) {
        progress?.('Drawing formulas', n / want.size);
        await breathe();
      }
      if (out.size >= 6000) break;
      if (many && key.endsWith('|0') && /^[\w\s=+.,;:()<>'-]{1,14}$/.test(tex)) continue;
      const display = key.endsWith('|1');
      const ml = render(tex, display);
      const m = ml && mathElement(ml);
      if (!m) continue;
      const box = document.createElement('span');
      box.style.display = 'inline-block';
      box.append(m);
      const line = document.createElement('span'); // stands on the baseline, which tells how far the formula reaches below it
      line.style.cssText = 'display:inline-block;width:0;height:0';
      host.replaceChildren(box, line);
      m.style.display = display ? 'inline math' : '';
      const a = m.getBoundingClientRect();
      const base = host.lastChild.getBoundingClientRect().bottom;
      const w = a.width + 6;
      const h = a.height + 6;
      if (a.width < 1) continue;
      m.style.position = 'absolute';
      m.style.left = m.style.top = '0';
      const S = many ? 1.6 : 2.4;
      const xml = new XMLSerializer().serializeToString(m);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * S}" height="${h * S}" viewBox="0 0 ${w} ${h}"><foreignObject x="3" y="3" width="${w + 40}" height="${h + 40}"><div xmlns="http://www.w3.org/1999/xhtml" style="font-size:40px;line-height:1;color:#1b1d21;white-space:nowrap;position:relative">${xml}</div></foreignObject></svg>`;
      try {
        const img = await new Promise((ok, no) => {
          const i = new Image();
          i.onload = () => ok(i);
          i.onerror = no;
          i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        });
        const c = makeCanvas(w * S, h * S);
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0);
        const px = x.getImageData(0, 0, c.width, c.height).data;
        const ink = new Uint8Array(c.width * c.height);
        for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4 + 3];
        out.set(key, {
          key: 'm|' + key,
          mask: { w: c.width, h: c.height, data: fflate.zlibSync(ink, { level: 6 }) },
          w: w / 40,
          h: h / 40,
          d: Math.max(0, (a.bottom + 3 - base) / 40),
        });
      } catch {
        /* falls back to plain characters */
      }
    }
  } finally {
    host.remove();
  }
  return out;
}

/** A document as PDF (version 1.7, tagged). `progress` is told how far it is. */
async function writePdf(
  doc,
  { page = 'auto', orientation = 'auto', font = 'auto', size = 'normal', margins = 'normal', numbers = true } = {},
  progress,
) {
  doc = await preparePictures(doc, { allow: ['image/jpeg', 'image/png'], max: 1900 });
  const get = await Packs.bundle('fonts');
  const family = font === 'auto' ? (doc.typo?.serif ? 'serif' : 'sans') : font;
  const fonts = {};
  for (const n of [family, family + '-b', family + '-i', family + '-bi', 'mono', 'mono-b', 'symbols', 'sans'])
    fonts[n] ||= new TrueType(n, get(n + '.ttf').slice());
  const slide = doc.slides && (doc.page?.slide || !doc.page);
  const base = { small: 9, normal: 10.5, large: 12.5 }[size] * (slide ? 1.62 : 1);
  let [W, H] =
    pageSizes[page] ||
    (doc.page && doc.page.w > 280 && doc.page.w < 1500 && doc.page.h < 1700 ? [doc.page.w, doc.page.h] : pageSizes[localPage()]);
  if (slide && page === 'auto') {
    const k = 960 / Math.max(W, H);
    W *= k;
    H *= k;
  }
  const M = { normal: 60, narrow: 36, wide: 90 }[margins];
  const mg = slide ? { t: 48, r: 60, b: 44, l: 60 } : { t: M, r: M, b: M + 4, l: M };
  const flip = () => {
    [W, H] = [H, W];
  };
  if ((orientation === 'landscape' && W < H) || (orientation === 'portrait' && W > H)) flip();
  const mk = () => {
    const w = new PdfWriter(fonts, { family, base, W, H, margin: mg });
    w.anchors = anchorsOf(doc);
    w.notes = noteOrder(doc);
    w.slides = !!slide;
    w.fromBook = !!doc.fromBook;
    w.bookish = !!doc.book;
    return w;
  };
  const w = mk();
  w.math = await formulaPictures(doc, progress);
  for (const n of docImages(doc))
    if (n.bytes) {
      await w.addImage(n);
      await maybeBreathe();
    }
  for (const m of w.math.values()) {
    w.images.set(m.key, { name: `I${w.images.size + 1}`, id: w.maskImage(m.mask) });
    m.mask = null;
    delete m.canvas;
  }
  // parts that may each need their own page shape: a sheet or a slide
  const parts = [[]];
  for (const b of doc.blocks) {
    if (b.t === 'page' && (doc.fromBook || slide)) parts.push([]);
    else parts[parts.length - 1].push(b);
  }
  for (const [pi, part] of parts.entries()) {
    progress?.('Setting the pages', pi / parts.length);
    if (!part.length) continue;
    const w0 = W;
    const h0 = H;
    if (doc.fromBook) {
      // wide sheets turn sideways; very wide ones get a wider page rather than unreadable type
      const need = Math.max(
        0,
        ...part
          .filter(b => b.t === 'table')
          .map(t => {
            const { grid, cols } = tableGrid(t);
            const s = grid.slice(0, 200);
            let n = 0;
            for (let c = 0; c < cols; c++) {
              let m = 0;
              for (const g of s)
                if (g[c].first && !g[c].empty && (g[c].cell.span || 1) === 1)
                  for (const x of blocksText(g[c].cell.blocks, ' ').split(/\s+/)) m = Math.max(m, Math.min(40, wide(x)));
              n += m * base * 0.5 + 10;
            }
            return n;
          }),
      );
      if (orientation === 'auto' && need > (Math.min(W, H) - mg.l - mg.r) * 1.1 && W < H) flip();
      const avail = W - mg.l - mg.r;
      const floor = (need * 6.2) / (base * 0.92);
      if (page === 'auto' && floor > avail) W = Math.min(floor + mg.l + mg.r, 6000);
    }
    if (pi && w.pages.length) w.pg = null;
    w.W = W;
    w.H = H;
    const el = slide || doc.fromBook ? w.el('Sect', w.tree) : w.tree;
    let list;
    if (slide) {
      for (const k of [1, 0.92, 0.84, 0.76, 0.68, 0.6]) {
        const probe = mk();
        probe.math = w.math;
        probe.W = W;
        probe.H = H;
        const h = sum(probe.blocks(part, W - mg.l - mg.r, probe.tree, { k }).map(f => f.h || 0));
        list = k;
        if (h <= H - mg.t - mg.b) break;
      }
      list = w.blocks(part, W - mg.l - mg.r, el, { k: list });
    } else list = w.blocks(part, W - mg.l - mg.r, el);
    await maybeBreathe();
    w.pg ||= w.newPage();
    await w.flow(list);
    W = w0;
    H = h0;
  }
  if (w.notes.order.length) {
    const el = w.el('Sect', w.tree);
    const st = { ...w.style(0.88) };
    const fr = [
      w.gap(base * 1.6),
      { h: 1, keep: true, draw: (pg, x, y) => pg.rect(x, y, 120, 0.6, '#8a919e') },
      { ...w.gap(base * 0.5), keep: true },
    ];
    w.notes.order.forEach((id, i) => {
      const li = w.el('Note', el);
      const lbl = w.el('Lbl', li);
      const list = w.blocks(doc.notes[id], W - mg.l - mg.r - base * 1.6, li, { k: 0.88, tight: true });
      const f0 = list.find(f => !f.gap);
      if (f0) {
        const d = f0.draw;
        f0.draw = (pg, x, y, o) => {
          w.dests.set(`fn-${i + 1}`, { page: pg, y: y - 4 });
          const segs = w.segments(`${i + 1}`, {}, st.size * 0.72);
          let cx = x - base * 1.5;
          pg.mark(lbl, () =>
            pg.text(
              segs.map(p => {
                p.rise = st.size * 0.3;
                const q = { p, x: cx, gap: 0 };
                cx += p.w;
                return q;
              }),
              y + st.size * 1.02,
              st,
              false,
            ),
          );
          d(pg, x, y, o);
        };
      }
      fr.push(...w.shift(list, base * 1.6));
    });
    await w.flow(fr);
  }
  if (!w.pages.length) w.newPage();
  progress?.('Finishing the file', 1);
  return w.finish(doc.meta || {}, { numbers });
}
