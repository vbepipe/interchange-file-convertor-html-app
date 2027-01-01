/**
 * @file Readers: Rich Text, old Office files and mail
 *
 * Reads .rtf, the binary .doc and .ppt files from before 2007, and messages: .eml, .msg and .mht.
 */

/** RTF's character set numbers by the browser's names for them. */
const RTF_CHARSET = {
  0: 'windows-1252',
  128: 'shift_jis',
  129: 'euc-kr',
  134: 'gbk',
  136: 'big5',
  161: 'windows-1253',
  162: 'windows-1254',
  163: 'windows-1258',
  177: 'windows-1255',
  178: 'windows-1256',
  186: 'windows-1257',
  204: 'windows-1251',
  222: 'windows-874',
  238: 'windows-1250',
  77: 'macintosh',
};
/** A Windows code page number by the browser's name for it. */
const CODEPAGE = cp =>
  ({
    932: 'shift_jis',
    936: 'gbk',
    949: 'euc-kr',
    950: 'big5',
    10000: 'macintosh',
    65001: 'utf-8',
    1200: 'utf-16le',
    28591: 'iso-8859-1',
    28592: 'iso-8859-2',
    28595: 'iso-8859-5',
    20866: 'koi8-r',
    20127: 'windows-1252',
  })[cp] || (cp >= 1250 && cp <= 1258 ? `windows-${cp}` : cp === 874 ? 'windows-874' : 'windows-1252');
/** Text decoders, made once for each character set. */
const decoder = (() => {
  const c = new Map();
  return n => {
    if (!c.has(n)) {
      let d;
      try {
        d = new TextDecoder(n);
      } catch {
        d = new TextDecoder('windows-1252');
      }
      c.set(n, d);
    }
    return c.get(n);
  };
})();

/** Consecutive paragraphs set entirely in a typewriter font become one code block. */
function gatherCode(blocks) {
  const out = [];
  let open = null;
  for (const b of blocks) {
    const t =
      b.t === 'p' &&
      !b.li &&
      b.c.some(x => x.t === 'text' && x.code && x.v.trim()) &&
      b.c.every(x => x.t === 'br' || (x.t === 'text' && (x.code || !x.v.trim())));
    if (t) {
      const s = plain(b.c)
        .replace(/\u00a0/g, ' ')
        .replace(/\t/g, '    ');
      if (open) open.text += '\n' + s;
      else out.push((open = { t: 'code', lang: '', text: s }));
    } else {
      open = null;
      out.push(b);
    }
  }
  return out;
}

/** Reads Rich Text. Follows the control words one by one, with a state for each open group. */
function docFromRtf(bytes) {
  const src = latin1(bytes);
  if (!/^\s*\{\\rtf/.test(src)) throw new UserError('This file is not valid RTF.');
  const fonts = Object.create(null);
  const colors = [];
  const styles = Object.create(null);
  const meta = {};
  const notes = Object.create(null);
  const n = src.length;
  let ansi = 'windows-1252';
  let defFont = null;
  let noteN = 0;
  let i = 0;
  const newFlow = () => ({ paras: [], line: [], list: null });
  const main = newFlow();
  // `st` is the state of the current group; groups inherit a copy and restore the old one on closing
  let st = {
    c: { fs: 24, f: null, cf: 0, hl: 0 },
    p: { lvl: 0, li: 0, fi: 0, outline: -1 },
    dest: 'body',
    uc: 1,
    flow: main,
    link: null,
    buf: null,
    own: null,
  };
  const stack = [];
  let raw = [];
  let rowDef = [];
  let cellDef = {};
  let field = null;
  const fieldStack = [];
  const rgb = [0, 0, 0];
  let rgbSet = false;

  const marks = c => {
    const m = {};
    for (const k of ['b', 'i', 'u', 's', 'sup', 'sub']) if (c[k]) m[k] = true;
    if (MONO_FONT.test(fonts[c.f]?.name || '')) m.code = true;
    if (st.link) {
      m.link = st.link;
      delete m.u;
    } else {
      const col = inkColor(colors[c.cf]);
      if (col) m.color = col;
    }
    const h = colors[c.hl];
    if (h && luminance(h) > 0.35 && luminance(h) < 0.96) m.hl = h;
    m.fs = c.fs / 2;
    return m;
  };
  const add = s => {
    if (!s || st.c.v) return;
    if (st.dest === 'body') st.flow.line.push(run(st.c.caps ? s.toUpperCase() : s, marks(st.c)));
    else if (st.buf) st.buf.text += s;
  };
  const flushRaw = () => {
    if (!raw.length) return;
    const f = fonts[st.dest === 'fonttbl' ? null : st.c.f];
    const b = new Uint8Array(raw);
    raw = [];
    if (f?.charset === 2) add([...b].map(x => symbolChar(f.name, x)).join(''));
    else add(decoder(f?.enc || ansi).decode(b));
  };
  const endPara = end => {
    const f = st.flow;
    if (!end && !f.line.length && !f.list && !st.p.brk) {
      f.paras.push({ c: [], p: { ...st.p }, end: 'par' });
      return;
    }
    f.paras.push({ c: f.line, p: { ...st.p }, list: f.list, end: end || 'par', def: end === 'row' ? rowDef : null });
    f.line = [];
    f.list = null;
    st.p.brk = false;
  };
  const skipChars = k => {
    while (k-- > 0) {
      while (src[i] === '\r' || src[i] === '\n') i++;
      if (src[i] === '\\') {
        if (src[i + 1] === "'") i += 4;
        else {
          const m = /^\\(?:[a-zA-Z]+-?\d* ?|.)/s.exec(src.slice(i, i + 40));
          if (m) i += m[0].length;
        }
      } else if (src[i] !== '{' && src[i] !== '}') i++;
    }
  };

  const SKIP =
    /^(header[lrf]?|footer[lrf]?|themedata|colorschememapping|datastore|latentstyles|xmlnstbl|listtable|listoverridetable|rsidtbl|generator|pnseclvl|bkmkend|atnid|atnauthor|annotation|atndate|atnref|objdata|objclass|sp|nonshppict|revtbl|filetbl|template|private|mmathPr|wgrffmtfilter|panose|falt|fname|blipuid|picprop|pn|upr|ftnsep|ftnsepc|aftnsep|aftnsepc|passwordhash|defchp|defpap|xe|tc|userprops|docvar|formfield|datafield|company|operator|comment|doccomm|category|manager|hlinkbase|creatim|revtim|printim|buptim)$/;
  const STARRED = /^(shppict|fldinst|listtext|pntext|shpinst|footnote|bkmkstart)$/;
  const open = (own, dest, extra) => {
    flushRaw();
    Object.assign(st, { own, dest, buf: { text: '' } }, extra);
  };

  const control = (w, num) => {
    const c = st.c;
    const p = st.p;
    const on = num !== 0;
    const toggle = k => {
      flushRaw();
      c[k] = on;
    };
    if (SKIP.test(w)) {
      flushRaw();
      st.dest = 'skip';
      return;
    }
    switch (w) {
      // destinations
      case 'fonttbl':
        st.dest = 'fonttbl';
        st.buf = { text: '' };
        return;
      case 'colortbl':
        st.dest = 'colortbl';
        return;
      case 'stylesheet':
        st.dest = 'stylesheet';
        st.styleNo = 0;
        st.buf = { text: '' };
        return;
      case 'info':
        st.dest = 'info';
        return;
      case 'title':
      case 'author':
      case 'subject':
      case 'keywords':
        if (st.dest === 'info') open('meta', 'text', { key: w });
        return;
      case 'pict':
        open('pict', 'pict', { pic: { hex: [] } });
        return;
      case 'bkmkstart':
        open('anchor', 'text');
        return;
      case 'field':
        st.own = 'field';
        fieldStack.push(field);
        field = { link: null };
        return;
      case 'fldinst':
        open('fldinst', 'text');
        return;
      case 'fldrslt':
        st.dest = 'body';
        st.link = field?.link || st.link;
        return;
      case 'listtext':
      case 'pntext':
        open('listtext', 'text');
        return;
      case 'footnote':
        flushRaw();
        st.own = 'note';
        st.noteId = `r${++noteN}`;
        st.dest = 'body';
        st.outer = st.flow;
        st.flow = newFlow();
        st.p = { lvl: 0, li: 0, fi: 0, outline: -1 };
        return;
      // fonts, colours, styles
      case 'f':
        if (st.dest === 'fonttbl') {
          st.font = fonts[num] = { name: '', enc: null };
        } else {
          flushRaw();
          c.f = num;
        }
        return;
      case 'fcharset':
        if (st.font) {
          st.font.charset = num;
          st.font.enc = num ? RTF_CHARSET[num] : null;
        }
        return;
      case 'deff':
        defFont = c.f = num;
        return;
      case 'ansicpg':
        ansi = CODEPAGE(num);
        return;
      case 'mac':
        ansi = 'macintosh';
        return;
      case 'red':
        rgb[0] = num;
        rgbSet = true;
        return;
      case 'green':
        rgb[1] = num;
        rgbSet = true;
        return;
      case 'blue':
        rgb[2] = num;
        rgbSet = true;
        return;
      case 's':
        if (st.dest === 'stylesheet') st.styleNo = num;
        else p.style = num;
        return;
      case 'cs':
      case 'ds':
      case 'ts':
      case 'tsrowd':
        if (st.dest === 'stylesheet' && w !== 'tsrowd') st.styleNo = null;
        return;
      // paragraphs and tables
      case 'par':
        flushRaw();
        if (st.dest === 'body') endPara();
        return;
      case 'sect':
        flushRaw();
        if (st.dest === 'body') endPara();
        return;
      case 'pard':
        st.p = { lvl: 0, li: 0, fi: 0, outline: -1 };
        return;
      case 'plain':
        flushRaw();
        st.c = { fs: 24, f: defFont, cf: 0, hl: 0 };
        return;
      case 'page':
        flushRaw();
        if (st.dest === 'body') {
          if (st.flow.line.length) endPara();
          st.flow.paras.push({ page: true });
        }
        return;
      case 'pagebb':
        p.brk = on;
        return;
      case 'cell':
      case 'nestcell':
        flushRaw();
        endPara(w);
        return;
      case 'row':
      case 'nestrow':
        flushRaw();
        st.flow.line = [];
        endPara(w);
        return;
      case 'trowd':
        rowDef = [];
        cellDef = {};
        return;
      case 'trhdr':
        rowDef.head = true;
        return;
      case 'trleft':
        rowDef.left = num || 0;
        return;
      case 'clmrg':
        cellDef.gone = true;
        return;
      case 'clvmgf':
        cellDef.first = true;
        return;
      case 'clvmrg':
        cellDef.down = true;
        return;
      case 'clcbpat':
        cellDef.bg = num;
        return;
      case 'cellx':
        cellDef.x = num || 0;
        rowDef.push(cellDef);
        cellDef = {};
        return;
      case 'intbl':
        p.tbl = true;
        return;
      case 'qc':
        p.align = 'center';
        return;
      case 'qr':
        p.align = 'right';
        return;
      case 'qj':
        p.align = 'justify';
        return;
      case 'ql':
        p.align = undefined;
        return;
      case 'outlinelevel':
        p.outline = num;
        return;
      case 'ilvl':
        p.lvl = num || 0;
        return;
      case 'li':
      case 'lin':
        p.li = num || 0;
        return;
      case 'fi':
        p.fi = num || 0;
        return;
      // characters
      case 'b':
      case 'i':
      case 'v':
      case 'caps':
        toggle(w);
        return;
      case 'strike':
      case 'striked':
        toggle('s');
        return;
      case 'ul':
      case 'uldb':
      case 'ulw':
      case 'uld':
      case 'uldash':
      case 'ulwave':
        toggle('u');
        return;
      case 'ulnone':
        flushRaw();
        c.u = false;
        return;
      case 'super':
        toggle('sup');
        c.sub = false;
        return;
      case 'sub':
        toggle('sub');
        c.sup = false;
        return;
      case 'nosupersub':
        flushRaw();
        c.sup = c.sub = false;
        return;
      case 'cf':
        flushRaw();
        c.cf = num || 0;
        return;
      case 'highlight':
      case 'cb':
      case 'chcbpat':
        flushRaw();
        c.hl = num || 0;
        return;
      case 'fs':
        flushRaw();
        c.fs = num || 24;
        return;
      case 'uc':
        st.uc = num ?? 1;
        return;
      case 'line':
      case 'softline':
      case 'lbr':
        flushRaw();
        if (st.dest === 'body') st.flow.line.push({ t: 'br' });
        return;
      case 'tab':
        flushRaw();
        add('\t');
        return;
      case 'u':
        flushRaw();
        {
          const k = num < 0 ? num + 65536 : num;
          add(k >= 0xf000 && k <= 0xf0ff ? symbolChar(fonts[c.f]?.name, k) : String.fromCharCode(k));
          skipChars(st.uc);
        }
        return;
      // pictures
      case 'pngblip':
      case 'jpegblip':
        return;
      case 'picwgoal':
        if (st.pic) st.pic.w = num / 15;
        return;
      case 'pichgoal':
        if (st.pic) st.pic.h = num / 15;
        return;
      case 'picscalex':
        if (st.pic) st.pic.sx = num / 100;
        return;
      case 'picscaley':
        if (st.pic) st.pic.sy = num / 100;
        return;
      case 'bin':
        if (num > 0) {
          if (st.pic) st.pic.bin = bytes.subarray(i, i + num);
          i += num;
        }
        return;
    }
    const ch = {
      bullet: '•',
      endash: '–',
      emdash: '—',
      lquote: '‘',
      rquote: '’',
      ldblquote: '“',
      rdblquote: '”',
      emspace: ' ',
      enspace: ' ',
      qmspace: ' ',
    }[w];
    if (ch) {
      flushRaw();
      add(ch);
    }
  };

  const close = () => {
    flushRaw();
    const was = st;
    if (!stack.length) return;
    st = stack.pop();
    const t = was.buf?.text || '';
    if (was.dest === 'fonttbl' && was.font && !was.font.name) {
      was.font.name = t.replace(/;.*$/s, '').trim();
      if (was.buf) was.buf.text = '';
    }
    if (was.dest === 'stylesheet' && was !== st && st.dest === 'stylesheet') {
      if (was.styleNo !== null && t.trim()) styles[was.styleNo ?? 0] = t.replace(/;\s*$/, '').trim();
      if (was.buf) was.buf.text = '';
    }
    switch (was.own) {
      case 'meta':
        if (t.trim()) meta[was.key] = t.trim();
        break;
      case 'anchor':
        if (t.trim() && !/^_(GoBack|Hlk)/.test(t.trim())) st.flow.line.push({ t: 'text', v: '', anchor: t.trim(), fs: 0 });
        break;
      case 'fldinst': {
        const m = /HYPERLINK\s+(?:\\l\s+"([^"]+)"|"([^"]+)"(?:\s*\\l\s*"([^"]+)")?|(\S+))/i.exec(t);
        if (m && field) field.link = m[1] ? '#' + m[1] : (m[2] || m[4]) + (m[3] ? '#' + m[3] : '');
        break;
      }
      case 'field':
        field = fieldStack.pop() || null;
        break;
      case 'listtext':
        st.flow.list = t;
        break;
      case 'note':
        if (was.flow.line.length) {
          const keep = st.flow;
          st.flow = was.flow;
          endPara();
          st.flow = keep;
        }
        notes[was.noteId] = was.flow;
        st.flow.line.push({ t: 'note', id: was.noteId });
        break;
      case 'pict': {
        const pic = was.pic;
        const hex = pic.hex.join('');
        const b = pic.bin || Uint8Array.from({ length: hex.length >> 1 }, (_, k) => parseInt(hex.slice(k * 2, k * 2 + 2), 16));
        const mime = b.length > 8 && sniffImage(b);
        if (mime && !/emf|wmf/.test(mime))
          st.flow.line.push(
            fitImage({
              t: 'img',
              bytes: b,
              mime,
              alt: '',
              ...(pic.w ? { w: pic.w * (pic.sx || 1) } : {}),
              ...(pic.h ? { h: pic.h * (pic.sy || 1) } : {}),
              ...(st.link ? { link: st.link } : {}),
            }),
          );
        break;
      }
    }
  };

  while (i < n) {
    const ch = src[i];
    if (ch === '{') {
      flushRaw();
      stack.push(st);
      st = {
        ...st,
        c: { ...st.c },
        p: { ...st.p },
        own: null,
        ...(st.dest === 'fonttbl' || st.dest === 'stylesheet' ? { buf: { text: '' }, font: null, styleNo: 0 } : {}),
      };
      i++;
      continue;
    }
    if (ch === '}') {
      close();
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '\\') {
      const nx = src[i + 1];
      if (nx === "'") {
        const h = parseInt(src.slice(i + 2, i + 4), 16);
        if (!isNaN(h) && st.dest !== 'skip') raw.push(h);
        i += 4;
        continue;
      }
      if (!/[a-zA-Z]/.test(nx || ' ')) {
        i += 2;
        if (nx === '*') {
          const m = /^\s*\\([a-zA-Z]+)/.exec(src.slice(i, i + 40));
          if (!m || !STARRED.test(m[1])) st.dest = 'skip';
          continue;
        }
        if (st.dest === 'skip') continue;
        flushRaw();
        if (nx === '~') add('\u00a0');
        else if (nx === '_') add('\u2011');
        else if (nx === '\n' || nx === '\r') {
          if (st.dest === 'body') endPara();
        } else if ('\\{}'.includes(nx)) add(nx);
        continue;
      }
      let j = i + 1;
      while (/[a-zA-Z]/.test(src[j] || '')) j++;
      const w = src.slice(i + 1, j);
      let num = null;
      const m = /^-?\d+/.exec(src.slice(j, j + 12));
      if (m) {
        num = +m[0];
        j += m[0].length;
      }
      if (src[j] === ' ') j++;
      i = j;
      if (st.dest === 'skip') {
        if (w === 'bin' && num > 0) i += num;
        continue;
      }
      control(w, num);
      continue;
    }
    let j = i;
    while (j < n && !'\\{}\r\n'.includes(src[j])) j++;
    const chunk = src.slice(i, j);
    i = j;
    switch (st.dest) {
      case 'skip':
      case 'info':
        break;
      case 'colortbl':
        for (const q of chunk)
          if (q === ';') {
            colors.push(rgbSet ? '#' + rgb.map(v => (v & 255).toString(16).padStart(2, '0')).join('') : null);
            rgb.fill(0);
            rgbSet = false;
          }
        break;
      case 'pict':
        st.pic.hex.push(chunk.replace(/[^\da-f]/gi, ''));
        break;
      default:
        flushRaw();
        add(/[\x80-\xff]/.test(chunk) ? decoder(ansi).decode(Uint8Array.from(chunk, q => q.charCodeAt(0))) : chunk);
    }
    if (st.dest === 'fonttbl' && /;/.test(chunk) && st.font) {
      st.font.name = st.buf.text.replace(/;.*$/s, '').trim();
      st.buf.text = '';
    }
  }
  flushRaw();
  st.flow = main;
  if (main.line.length) endPara();

  // the size most of the text is set in counts as normal
  const count = {};
  for (const e of main.paras) for (const x of e.c || []) if (x.t === 'text') count[x.fs] = (count[x.fs] || 0) + x.v.length;
  const body = +(Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || 12);
  const build = paras => {
    const out = [];
    let table = null;
    let cells = [];
    let cell = [];
    const block = e => {
      const name = (styles[e.p.style] || '').toLowerCase();
      const hm = /^heading (\d)/.exec(name);
      const level = hm ? +hm[1] : e.p.outline >= 0 && e.p.outline < 9 ? e.p.outline + 1 : 0;
      const title = name === 'title';
      const ids = e.c.filter(x => x.anchor).map(x => x.anchor);
      if (/^toc \d|^contents (\d|heading)/.test(name)) return null;
      let c = e.c
        .filter(x => !x.anchor)
        .map(x => {
          if (x.t !== 'text') return x;
          const { fs, ...r } = x;
          if (level || title) {
            delete r.b;
            delete r.i;
            delete r.color;
          } else if (Math.abs(fs - body) >= 1 && !r.sup && !r.sub && !r.code) r.size = fs;
          return r;
        });
      const extra = { ...(e.p.align ? { align: e.p.align } : {}), ...(ids.length ? { ids } : {}) };
      if (level || title) {
        if (e.list?.trim() && /[\da-z]/i.test(e.list)) c.unshift(run(e.list.trim() + ' '));
        return head(title ? 1 : level, c, { ...extra, ...(title ? { title: true } : {}) });
      }
      if (!c.length) return /horizontal line/.test(name) ? { t: 'hr' } : null;
      // list labels: Word writes them in a group of their own, simpler programs just type them
      let label = e.list?.trim();
      if (!label && e.p.fi < 0) {
        const m = /^\s*([•◦▪·–-]|\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)])\t/.exec(c.map(x => (x.t === 'text' ? x.v : '')).join(''));
        if (m) {
          label = m[1];
          let k = m[0].length;
          c = c.filter(x => {
            if (!k || x.t !== 'text') return true;
            const cut = Math.min(k, x.v.length);
            x.v = x.v.slice(cut);
            k -= cut;
            return x.v;
          });
          e.p.lvl ||= Math.max(0, Math.round((e.p.li || 360) / 360) - 1);
        }
      }
      const p = para(c, extra);
      if (/^(quotations|quote|intense quote|block text)$/.test(name)) return { t: 'quote', blocks: [p], joined: true };
      if (label) {
        const m = /^\(?(?:(\d+)|([a-z]{1,4})|([A-Z]{1,4}))[.):]?$/.exec(label.split('.').filter(Boolean).pop() || label);
        const letters = (m && (m[2] || m[3])) || '';
        const roman = /^[ivx]+$/i.test(letters) && (letters.length > 1 || /i/i.test(letters));
        return {
          li: {
            lvl: e.p.lvl,
            fmt: m ? 'num' : 'bullet',
            value: m ? +(m[1] || 1) : 0,
            style: letters ? `${m[2] ? 'lower' : 'upper'}-${roman ? 'roman' : 'alpha'}` : undefined,
            ...(/[☐❑❒□]/.test(label) ? { checked: false } : /[☑☒✓✔]/.test(label) ? { checked: true } : {}),
          },
          block: p,
        };
      }
      return p;
    };
    const finish = list => {
      const r = [];
      for (const b of gatherCode(nestLevels(list.filter(Boolean)))) {
        const l = r[r.length - 1];
        if (b.t === 'quote' && b.joined && l?.t === 'quote') l.blocks.push(...b.blocks);
        else r.push(b);
      }
      return r;
    };
    const flushCells = () => {
      for (const c of [...cells, cell]) out.push(...c);
      cells = [];
      cell = [];
    };
    for (const e of paras) {
      if (e.page) {
        if (!cells.length && !cell.length) {
          table = null;
          out.push({ t: 'page' });
        }
        continue;
      }
      if (e.end === 'nestrow') continue;
      if (e.end === 'cell') {
        cell.push(block(e));
        cells.push(cell);
        cell = [];
        continue;
      }
      if (e.end === 'row') {
        const d = e.def || [];
        const row = cells.map((list, k) => {
          const c = { blocks: finish(list) };
          const bg = colors[d[k]?.bg];
          if (d[k]?.bg && bg && luminance(bg) < 0.97) c.bg = bg;
          const a = uniq(c.blocks.map(b => b.align || ''));
          if (a.length === 1 && (a[0] === 'right' || a[0] === 'center')) {
            c.align = a[0];
            c.blocks.forEach(b => {
              delete b.align;
            });
          }
          return c;
        });
        // where each cell begins and ends; programs that do not say so get columns of equal width
        let l = d.left || 0;
        const told = d.length >= row.length && row.every((_, k) => d[k].x > (k ? d[k - 1].x : l));
        row.edges = row.map((_, k) => {
          const { gone, down, first, x } = d[k] || {};
          const edge = { l, r: told ? x : l + 1000, gone, down, first };
          l = edge.r;
          return edge;
        });
        cells = [];
        cell = [];
        if (!row.length) continue;
        if (!table) out.push((table = { t: 'table', head: 0, rows: [], align: [] }));
        if (d.head && table.head === table.rows.length) table.head++;
        table.rows.push(row);
        continue;
      }
      if (e.p.tbl || e.end === 'nestcell') {
        cell.push(block(e));
        continue;
      }
      if (cells.length || cell.length) flushCells();
      if (e.p.brk) out.push({ t: 'page' });
      const b = block(e);
      if (b || e.c.length) table = null;
      else if (table) table = null;
      out.push(b);
    }
    flushCells();
    for (const b of out)
      if (b?.t === 'table') {
        b.rows = gridFromEdges(b.rows);
        if (!b.head && b.rows.length > 1) {
          const bold = r =>
            r.some(q => q.blocks.length) && r.every(q => q.blocks.every(z => z.c && z.c.every(x => x.t !== 'text' || !x.v.trim() || x.b)));
          if (bold(b.rows[0]) && !bold(b.rows[1])) b.head = 1;
        }
        if (b.head)
          b.rows
            .slice(0, b.head)
            .flat()
            .forEach(q =>
              eachBlock(q.blocks, z =>
                z.c?.forEach(x => {
                  delete x.b;
                }),
              ),
            );
      }
    return finish(out);
  };
  const doc = mkDoc(build(main.paras), meta);
  for (const id in notes) doc.notes[id] = build(notes[id].paras);
  doc.typo = { serif: SERIF_FONT.test(fonts[defFont]?.name || '') && !/sans/i.test(fonts[defFont]?.name || ''), size: body };
  if (!doc.blocks.some(b => b.t === 'h')) promoteHeadings(doc.blocks, body);
  return tidyDoc(doc);
}

/* ---------- OLE containers: .doc, .ppt, .msg, .xls ---------- */

/** The container behind Office files from before 2007 and behind .msg: a small file system inside one file. */
class OleFile {
  constructor(b) {
    try {
      this.open(b);
    } catch (e) {
      throw e instanceof UserError ? e : new UserError('This Office file is damaged and could not be opened.');
    }
  }
  /** Reads the tables that say where everything is. */
  open(b) {
    if (b.length < 1536 || latin1(b, 0, 4) !== '\xd0\xcf\x11\xe0') throw new UserError('This Office file is damaged.');
    this.b = b;
    const v = (this.v = new DataView(b.buffer, b.byteOffset, b.byteLength));
    this.ss = 1 << v.getUint16(30, true);
    this.ms = 1 << v.getUint16(32, true);
    this.cut = v.getUint32(56, true);
    const fatSec = [];
    for (let i = 0; i < 109; i++) {
      const s = v.getUint32(76 + i * 4, true);
      if (s < 0xfffffffa) fatSec.push(s);
    }
    let d = v.getUint32(68, true);
    let guard = 0;
    while (d < 0xfffffffa && guard++ < 10000) {
      const o = this.off(d);
      for (let i = 0; i < this.ss / 4 - 1; i++) {
        const s = v.getUint32(o + i * 4, true);
        if (s < 0xfffffffa) fatSec.push(s);
      }
      d = v.getUint32(o + this.ss - 4, true);
    }
    this.fat = [];
    for (const s of fatSec) {
      const o = this.off(s);
      for (let i = 0; i < this.ss / 4 && o + i * 4 + 4 <= b.length; i++) this.fat.push(v.getUint32(o + i * 4, true));
    }
    const dir = this.chain(v.getUint32(48, true));
    const dv = new DataView(dir.buffer);
    this.entries = [];
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const len = dv.getUint16(o + 64, true);
      let name = '';
      for (let i = 0; i < len / 2 - 1; i++) name += String.fromCharCode(dv.getUint16(o + i * 2, true));
      this.entries.push({
        name,
        type: dir[o + 66],
        left: dv.getUint32(o + 68, true),
        right: dv.getUint32(o + 72, true),
        child: dv.getUint32(o + 76, true),
        start: dv.getUint32(o + 116, true),
        size: dv.getUint32(o + 120, true),
      });
    }
    const root = this.entries[0];
    this.mini = root ? this.chain(root.start) : new Uint8Array();
    const mf = this.chain(v.getUint32(60, true));
    const mv = new DataView(mf.buffer);
    this.mfat = [];
    for (let i = 0; i + 4 <= mf.length; i += 4) this.mfat.push(mv.getUint32(i, true));
  }
  /** Where a sector starts in the file. */
  off(s) {
    return (s + 1) * this.ss;
  }
  /** The bytes of a chain of sectors. */
  chain(s) {
    const out = [];
    const most = this.b.length / this.ss + 1;
    let n = 0;
    while (s < 0xfffffffa && n++ < most && this.off(s) < this.b.length) {
      out.push(this.b.subarray(this.off(s), this.off(s) + this.ss));
      s = this.fat[s];
      if (s === undefined) break;
    }
    return concatBytes(out);
  }
  /** The contents of one stream. */
  data(e) {
    if (!e) return null;
    if (e.size >= this.cut || e === this.entries[0]) return this.chain(e.start).subarray(0, e.size);
    const out = [];
    const most = this.mini.length / this.ms + 1;
    let s = e.start;
    let n = 0;
    while (s < 0xfffffffa && n++ < most) {
      out.push(this.mini.subarray(s * this.ms, (s + 1) * this.ms));
      s = this.mfat[s];
      if (s === undefined) break;
    }
    return concatBytes(out).subarray(0, e.size);
  }
  /** What a folder inside the container holds. Without an argument: the top level. */
  children(e = this.entries[0]) {
    const out = [];
    const seen = new Set();
    const walk = i => {
      if (i >= this.entries.length || seen.has(i)) return;
      seen.add(i);
      const x = this.entries[i];
      walk(x.left);
      out.push(x);
      walk(x.right);
    };
    if (e && e.child !== 0xffffffff) walk(e.child);
    return out;
  }
  /** A stream by its name, or null. */
  stream(name, dir) {
    const n = name.toLowerCase();
    return this.data(this.children(dir).find(e => e.name.toLowerCase() === n && e.type === 2));
  }
  /** Whether the top level holds something of this name. */
  has(name) {
    const n = name.toLowerCase();
    return this.children().some(e => e.name.toLowerCase() === n);
  }
}

/** Where the cells of one row of an old Word table begin and end, and which of them are merged. */
function docRow(def) {
  if (!def || !def.length) return null;
  const n = def[0];
  const v = new DataView(def.buffer, def.byteOffset, def.byteLength);
  if (1 + (n + 1) * 2 > def.length) return null;
  const x = Array.from({ length: n + 1 }, (_, i) => v.getInt16(1 + i * 2, true));
  const at = 1 + (n + 1) * 2;
  return Array.from({ length: n }, (_, i) => {
    const f = at + i * 20 + 2 <= def.length ? v.getUint16(at + i * 20, true) : 0;
    return { l: x[i], r: x[i + 1], gone: !!(f & 2) && !(f & 1), down: !!(f & 0x20) && !(f & 0x40), first: !!(f & 0x40) };
  });
}
/**
 * Word stores where each cell of a row begins and ends, not which column it is in. Turns those positions, which stand in `edges`
 * beside each row, into columns and spans that the whole table shares. Works for .doc and for Rich Text.
 */
function gridFromEdges(rows) {
  if (!rows.length || rows.some(r => !r.edges || r.edges.length !== r.length))
    return rows.map(r => {
      delete r.edges;
      return r;
    });
  const xs = [];
  for (const x of rows.flatMap(r => r.edges.flatMap(e => [e.l, e.r])).sort((a, b) => a - b))
    if (!xs.length || x - xs[xs.length - 1] > 25) xs.push(x);
  const col = x => {
    let k = 0;
    for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[k] - x)) k = i;
    return k;
  };
  const open = new Map();
  const out = [];
  for (const r of rows) {
    const row = [];
    const grown = [];
    r.forEach((c, i) => {
      const e = r.edges[i];
      let a = col(e.l);
      const z = Math.max(a + 1, col(e.r));
      if (!i && a) {
        // a row that starts a little further in is not a column further in
        if (e.l - xs[0] < 300) a = 0;
        else row.push({ blocks: [], at: 0, span: a });
      }
      if (e.gone && i && row.length) {
        const p = row[row.length - 1];
        p.span = z - p.at;
        p.blocks.push(...c.blocks);
        return;
      }
      const above = open.get(a);
      if (e.down && above) {
        above.rspan = (above.rspan || 1) + 1;
        above.blocks.push(...c.blocks);
        grown.push(above);
        return;
      }
      const q = { ...c, at: a, span: z - a };
      if (e.first) open.set(a, q);
      else open.delete(a);
      row.push(q);
    });
    if (row.length) out.push(row);
    else for (const q of grown) q.rspan--; // a row that only continues the one above adds nothing
  }
  for (const c of out.flat()) {
    delete c.at;
    if (c.span < 2) delete c.span;
    if (c.rspan < 2) delete c.rspan;
  }
  return out;
}

/** Word 97-2003: text, headings, bold and italic, lists, links and tables. Pictures are not read. */
function docFromDoc(bytes) {
  const ole = new OleFile(bytes);
  const w = ole.stream('WordDocument');
  if (!w) throw new UserError('This .doc file has no Word document inside.');
  const v = new DataView(w.buffer, w.byteOffset, w.byteLength);
  const flags = v.getUint16(10, true);
  if (flags & 0x100)
    throw new UserError('This Word file is password-protected. Open it in Word, remove the password, and try again.', 'password');
  if (v.getUint16(2, true) < 0xc1)
    throw new UserError('This is a very old Word file (before Word 97). Open and re-save it in a current version of Word first.');
  const T = ole.stream(flags & 0x200 ? '1Table' : '0Table') || ole.stream('1Table') || ole.stream('0Table');
  if (!T) throw new UserError('This .doc file is damaged: part of it is missing.');
  const tv = new DataView(T.buffer, T.byteOffset, T.byteLength);
  const lcb = i => [v.getUint32(0x9a + i * 8, true), v.getUint32(0x9e + i * 8, true)];
  // the piece table: where each stretch of text lives
  let [p, len] = lcb(33);
  const end = p + len;
  const pieces = [];
  while (p < end && T[p] === 1) p += 3 + tv.getUint16(p + 1, true);
  if (T[p] === 2) {
    const n = (tv.getUint32(p + 1, true) - 4) / 12;
    const a = p + 5;
    for (let i = 0; i < n; i++) {
      const cp = tv.getUint32(a + i * 4, true);
      const next = tv.getUint32(a + i * 4 + 4, true);
      const fc = tv.getUint32(a + (n + 1) * 4 + i * 8 + 2, true);
      const small = !!(fc & 0x40000000);
      pieces.push({ cp, end: next, fc: small ? (fc & 0x3fffffff) / 2 : fc, small });
    }
  }
  if (!pieces.length) throw new UserError('The text of this .doc file could not be located. Open and re-save it as .docx, then try again.');
  const cp1252 = new TextDecoder('windows-1252');
  /** The characters between two positions, each with its place in the file and its position. */
  const stretch = (from, until) => {
    const chars = [];
    for (const q of pieces) {
      const to = Math.min(q.end, until, q.cp + (w.length - q.fc) / (q.small ? 1 : 2));
      for (let c = Math.max(q.cp, from); c < to; c++) {
        const o = q.fc + (c - q.cp) * (q.small ? 1 : 2);
        chars.push([q.small ? cp1252.decode(w.subarray(o, o + 1)) : String.fromCharCode(v.getUint16(o, true)), o, c]);
      }
    }
    return chars;
  };
  // the texts follow each other: the document, footnotes, headers, two that are not used here, endnotes
  const lengths = [0x4c, 0x50, 0x54, 0x58, 0x5c, 0x60].map(at => v.getUint32(at, true));
  const total = lengths[0];
  const noteAt = new Map(); // position of the mark in the text to the note's name
  const noteText = []; // name, first and last position
  const findNotes = (marks, texts, start, letter) => {
    const [a, l] = lcb(marks);
    const [b, m] = lcb(texts);
    if (!l || !m) return;
    for (let i = 0; i < Math.min((l - 4) / 6, m / 4 - 1); i++) {
      noteAt.set(tv.getUint32(a + i * 4, true), letter + (i + 1));
      noteText.push([letter + (i + 1), start + tv.getUint32(b + i * 4, true), start + tv.getUint32(b + i * 4 + 4, true)]);
    }
  };
  try {
    findNotes(2, 3, total, 'f');
    findNotes(46, 47, sum(lengths.slice(0, 5)), 'e');
  } catch {
    /* the notes are missing, the text is not */
  }
  // formatting pages; long lists of properties, such as wide table rows, sit in the Data stream
  const data = ole.stream('Data');
  const sprms = (g, from, to) => {
    const o = {};
    let i = from;
    while (i + 2 <= to) {
      const op = g[i] | (g[i + 1] << 8);
      i += 2;
      const spra = op >> 13;
      let size = [1, 1, 2, 4, 2, 2, 0, 3][spra];
      if (spra === 6) {
        if (op === 0xd608) {
          size = g[i] | (g[i + 1] << 8);
          i += 2;
          size -= 1;
        } else {
          size = g[i];
          i++;
        }
      }
      if (op === 0xd608) o.cells = g.subarray(i, i + size);
      let val = 0;
      for (let k = Math.min(size, 4) - 1; k >= 0; k--) val = val * 256 + (g[i + k] || 0);
      o[op] = val;
      i += size;
    }
    return o;
  };
  const fkps = (idx, para) => {
    const [a, l] = lcb(idx);
    const n = (l - 4) / 8;
    const out = [];
    for (let i = 0; i < n; i++) {
      const pg = (tv.getUint32(a + (n + 1) * 4 + i * 4, true) & 0x3fffff) * 512;
      const crun = w[pg + 511];
      for (let r = 0; r < crun; r++) {
        const s = v.getUint32(pg + r * 4, true);
        const e = v.getUint32(pg + r * 4 + 4, true);
        let props = {};
        let istd = 0;
        if (para) {
          const bo = w[pg + (crun + 1) * 4 + r * 13];
          if (bo) {
            let q = pg + bo * 2;
            let cb = w[q++];
            let size;
            if (cb === 0) {
              cb = w[q++];
              size = cb * 2;
            } else size = cb * 2 - 1;
            istd = w[q] | (w[q + 1] << 8);
            props = sprms(w, q + 2, q + size);
            const far = props[0x6646] ?? props[0x6645];
            if (far !== undefined && data && far + 2 < data.length)
              Object.assign(props, sprms(data, far + 2, far + 2 + (data[far] | (data[far + 1] << 8))));
          }
        } else {
          const bo = w[pg + (crun + 1) * 4 + r];
          if (bo) {
            const q = pg + bo * 2;
            props = sprms(w, q + 1, q + 1 + w[q]);
          }
        }
        out.push({ s, e, props, istd });
      }
    }
    return out.sort((x, y) => x.s - y.s);
  };
  let chp = [];
  let pap = [];
  try {
    chp = fkps(12, false);
    pap = fkps(13, true);
  } catch {
    /* text only */
  }
  const find = (list, o) => {
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (o < list[m].s) hi = m - 1;
      else if (o >= list[m].e) lo = m + 1;
      else return list[m];
    }
    return null;
  };
  const sti = [];
  try {
    const [a, l] = lcb(1);
    if (l) {
      let q = a + 2 + tv.getUint16(a, true);
      while (q < a + l && sti.length < 4096) {
        const cb = tv.getUint16(q, true);
        sti.push(cb ? tv.getUint16(q + 2, true) & 0xfff : -1);
        q += 2 + cb;
      }
    }
  } catch {
    /* unnamed styles */
  }
  // list definitions: which lists are numbered, how, and from what number
  const lists = new Map();
  const order = [];
  const count = new Map();
  try {
    const [a, l] = lcb(73);
    const n = l ? tv.getInt16(a, true) : 0;
    let q = a + 2 + n * 28;
    for (let i = 0; i < n; i++) {
      const o = a + 2 + i * 28;
      const lv = [];
      for (let k = 0; k < (T[o + 26] & 1 ? 1 : 9); k++) {
        lv.push({ start: tv.getInt32(q, true), nfc: T[q + 4] });
        q += 28 + T[q + 25] + T[q + 24];
        q += 2 + tv.getUint16(q, true) * 2;
      }
      lists.set(tv.getInt32(o, true), lv);
    }
    const [b, m] = lcb(74);
    if (m) for (let i = 0, k = tv.getUint32(b, true); i < k; i++) order.push(tv.getInt32(b + 4 + i * 16, true));
  } catch {
    /* bullets it is */
  }
  const listItem = (ilfo, lvl) => {
    const id = order[ilfo - 1];
    const d = lists.get(id);
    const L = d?.[Math.min(lvl, d.length - 1)];
    if (!L || L.nfc === 23 || L.nfc === 255) return { lvl, fmt: 'bullet' };
    const n = count.get(id) || [];
    n.length = Math.min(n.length, lvl + 1);
    n[lvl] = (n[lvl] ?? L.start - 1) + 1;
    count.set(id, n);
    return { lvl, fmt: 'num', value: n[lvl], style: { 1: 'upper-roman', 2: 'lower-roman', 3: 'upper-alpha', 4: 'lower-alpha' }[L.nfc] };
  };
  /** Turns a stretch of characters into blocks. */
  const story = (from, until) => {
    const body = [];
    let line = [];
    let cells = null;
    let cell = null;
    let table = null;
    const codes = [];
    let link = null;
    const text = (s, m) => {
      const l = line[line.length - 1];
      if (l?.t === 'text' && sameMarks(l, m)) l.v += s;
      else line.push(run(s, m));
    };
    const endRow = () => {
      if (table && (cells?.length || cell?.length)) {
        if (cell?.length) (cells ||= []).push({ blocks: nestLevels(cell) });
        if (!table.rows.length && cells.length > 10) {
          body.splice(body.indexOf(table), 1, ...cells.flatMap(c => c.blocks));
        } else table.rows.push(cells);
      } // no row ends at all: better plain paragraphs than one endless row
      cells = null;
      cell = null;
    };
    let last = null;
    let lm = {};
    for (const [c, o, at] of stretch(from, until)) {
      const code = c.charCodeAt(0);
      if (code === 2) {
        if (noteAt.has(at)) line.push({ t: 'note', id: noteAt.get(at) });
        continue;
      }
      if (code === 0x13) {
        codes.push({ inst: '', on: true });
        continue;
      }
      if (code === 0x14) {
        const f = codes[codes.length - 1];
        if (f) {
          f.on = false;
          const m = /HYPERLINK\s+(?:\\l\s+)?"([^"]+)"/i.exec(f.inst);
          if (m) link = /\\l/.test(f.inst.slice(0, m.index + 14)) ? '#' + m[1] : m[1];
        }
        continue;
      }
      if (code === 0x15) {
        codes.pop();
        link = null;
        continue;
      }
      if (codes.some(f => f.on)) {
        codes[codes.length - 1].inst += c;
        continue;
      }
      if (code === 0x0d || code === 0x07 || code === 0x0c) {
        const pp = find(pap, o);
        const pr = pp?.props || {};
        const inT = !!(pr[0x2416] || pr[0x6649]);
        const ttp = !!pr[0x2417];
        const s = sti[pp?.istd] ?? -1;
        const jc = { 1: 'center', 2: 'right', 3: 'justify' }[pr[0x2461] ?? pr[0x2403]];
        const level = s >= 1 && s <= 9 ? s : pr[0x2640] !== undefined && pr[0x2640] < 9 ? pr[0x2640] + 1 : 0;
        let b = null;
        if (line.length) {
          if (level || s === 62)
            b = head(
              level || 1,
              line.map(x => {
                const { b: _, ...r } = x;
                return r;
              }),
              s === 62 ? { title: true } : {},
            );
          else b = para(line, jc ? { align: jc } : undefined);
          if (!level && pr[0x460b] && !(s >= 1 && s <= 9)) b = { li: listItem(pr[0x460b], pr[0x260a] || 0), block: b };
        }
        line = [];
        if (inT || code === 0x07) {
          if (!table) {
            table = { t: 'table', head: 0, rows: [], align: [] };
            body.push(table);
          }
          cells ||= [];
          cell ||= [];
          if (ttp) {
            if (cells.length) {
              cells.edges = docRow(pr.cells);
              table.rows.push(cells);
            }
            cells = null;
            cell = null;
          } else {
            if (b) cell.push(b);
            if (code === 0x07) {
              cells.push({ blocks: nestLevels(cell) });
              cell = [];
            }
          }
        } else {
          endRow();
          table = null;
          if (b) body.push(b);
          if (code === 0x0c) body.push({ t: 'page' });
        }
        continue;
      }
      if (code === 0x0b) {
        line.push({ t: 'br' });
        continue;
      }
      if (code === 0x1e) {
        text('\u2011', lm);
        continue;
      }
      if (code < 0x20 && code !== 9) continue;
      if (code === 0x1f) continue;
      if (!last || o < last.s || o >= last.e) {
        last = find(chp, o);
        const r = last?.props || {};
        lm = {};
        if (r[0x0835]) lm.b = true;
        if (r[0x0836]) lm.i = true;
        if (r[0x0837]) lm.s = true;
        if (r[0x2a3e] && !link) lm.u = true;
        if (r[0x2a48] === 1) lm.sup = true;
        if (r[0x2a48] === 2) lm.sub = true;
        lm._v = !!r[0x083c];
      }
      if (lm._v) continue;
      const { _v, ...m } = lm;
      if (link) {
        m.link = link;
        delete m.u;
      }
      text(code === 9 ? ' ' : c, m);
    }
    if (line.length) {
      if (table && cells) (cell ||= []).push(para(line));
      else body.push(para(line));
    }
    endRow();
    for (const b of body) if (b.t === 'table') b.rows = gridFromEdges(b.rows);
    return nestLevels(body);
  };
  const doc = mkDoc(gatherCode(story(0, total)));
  for (const [id, from, until] of noteText) doc.notes[id] = story(from, until);
  for (const b of doc.blocks)
    if (b.t === 'table' && b.rows.length > 1) {
      const bold = r => r.every(q => q.blocks.every(z => z.c?.every(x => x.t !== 'text' || !x.v.trim() || x.b)));
      if (bold(b.rows[0]) && !bold(b.rows[1])) b.head = 1;
    }
  if (!doc.blocks.some(b => b.t === 'h')) promoteHeadings(doc.blocks, 11);
  return tidyDoc(doc);
}

/** PowerPoint 97-2003: the text of each slide, in order. */
function docFromPpt(bytes) {
  const ole = new OleFile(bytes);
  const dual = ole.children().find(e => e.name === 'PP97_DUALSTORAGE');
  const d = ole.stream('PowerPoint Document', dual);
  if (!d) throw new UserError('This .ppt file has no slides inside.');
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const end = d.length;
  const rec = o => ({
    ver: v.getUint16(o, true) & 15,
    inst: v.getUint16(o, true) >> 4,
    type: v.getUint16(o + 2, true),
    len: v.getUint32(o + 4, true),
    at: o + 8,
  });
  const each = (from, to, fn) => {
    for (let o = from; o + 8 <= to;) {
      const r = rec(o);
      if (r.len > to - r.at) break;
      fn(r);
      o = r.at + r.len;
    }
  };
  const deep = (from, to, fn) =>
    each(from, to, r => {
      if (fn(r) !== false && r.ver === 15) deep(r.at, r.at + r.len, fn);
    });
  const text = r => (r.type === 0x0fa0 ? new TextDecoder('utf-16le') : decoder('windows-1252')).decode(d.subarray(r.at, r.at + r.len));
  // slides are found through the list of saved edits, newest first
  const where = new Map();
  const user = ole.stream('Current User', dual);
  let edit = user && user.length >= 20 ? new DataView(user.buffer, user.byteOffset, user.byteLength).getUint32(16, true) : 0;
  let guard = 0;
  while (edit && edit + 28 < end && guard++ < 500) {
    const r = rec(edit);
    if (r.type !== 0x0ff5) break;
    const dir = v.getUint32(r.at + 12, true);
    if (dir + 8 < end) {
      const p = rec(dir);
      for (let o = p.at; o + 4 <= p.at + p.len;) {
        const h = v.getUint32(o, true);
        const id = h & 0xfffff;
        const n = h >>> 20;
        o += 4;
        for (let k = 0; k < n && o + 4 <= p.at + p.len; k++, o += 4) if (!where.has(id + k)) where.set(id + k, v.getUint32(o, true));
      }
    }
    edit = v.getUint32(r.at + 8, true);
  }
  const slides = [];
  deep(0, end, r => {
    if (r.type !== 0x0ff0) return;
    if (r.inst === 0) {
      let s = null;
      each(r.at, r.at + r.len, q => {
        if (q.type === 0x03f3) slides.push((s = { ref: v.getUint32(q.at, true), outline: [] }));
        else if (s && q.type === 0x0f9f) s.outline.push({ kind: v.getUint32(q.at, true), s: '' });
        else if (s?.outline.length && (q.type === 0x0fa0 || q.type === 0x0fa8)) s.outline[s.outline.length - 1].s += text(q);
      });
    }
    return false;
  });
  if (!slides.length)
    deep(0, end, r => {
      if (r.type === 0x03ee) {
        slides.push({ direct: r, outline: [] });
        return false;
      }
    });
  const lines = s =>
    s
      .split('\r')
      .map(x => x.replace(/\x0b/g, ' ').trim())
      .filter(Boolean);
  const blocks = [];
  let any = false;
  slides.forEach((s, i) => {
    const o = where.get(s.ref);
    const r = s.direct || (o !== undefined && o + 8 < end ? rec(o) : null);
    const found = [];
    if (r && r.type === 0x03ee) {
      let kind = 4;
      deep(r.at, r.at + r.len, q => {
        if (q.type === 0x0f9f) kind = v.getUint32(q.at, true);
        else if (q.type === 0x0f9e) {
          const t = s.outline[v.getUint32(q.at, true)];
          if (t) found.push(t);
        } else if (q.type === 0x0fa0 || q.type === 0x0fa8) found.push({ kind, s: text(q) });
      });
    }
    const all = (found.length ? [...found, ...s.outline.filter(t => !found.includes(t))] : s.outline).filter(t => t.s.trim());
    const title =
      all.find(t => t.kind === 0 || t.kind === 6) ||
      (all.length > 1 && all.find(t => t.kind === 4 && lines(t.s).length === 1 && t.s.length < 90));
    const rest = all.filter(t => t !== title && t.s.trim() && t.s !== '*');
    if (all.length) any = true;
    if (i) blocks.push({ t: 'page', soft: true });
    blocks.push(head(i ? 2 : 1, title ? lines(title.s).join(' ') : `Slide ${i + 1}`, { slide: true }));
    for (const t of rest) {
      const l = lines(t.s);
      if (l.length > 1 && (t.kind === 1 || t.kind === 7 || t.kind === 8))
        blocks.push({ t: 'list', ordered: false, items: l.map(x => ({ blocks: [para(x)] })) });
      else for (const x of l) blocks.push(para(x));
    }
  });
  if (!any) throw new UserError('No slide text was found in this old .ppt file. Open and re-save it as .pptx, then try again.');
  return tidyDoc(mkDoc(blocks, {}, { slides: true }));
}

/* ---------- mail: .eml, .mht, .msg ---------- */

/** Splits an e-mail or a saved web page into its headers, HTML, plain text and attached parts. */
function parseMime(bytes) {
  const dec = (s, cs) => {
    try {
      return new TextDecoder(cs || 'utf-8').decode(s);
    } catch {
      return new TextDecoder('windows-1252').decode(s);
    }
  };
  const qp = (s, head) => {
    const o = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '=' && !head && /^\r?\n/.test(s.slice(i + 1, i + 3))) {
        i += s[i + 1] === '\r' ? 2 : 1;
        continue;
      }
      if (c === '=' && /^[\da-f]{2}$/i.test(s.slice(i + 1, i + 3))) {
        o.push(parseInt(s.slice(i + 1, i + 3), 16));
        i += 2;
      } else o.push(head && c === '_' ? 32 : c.charCodeAt(0) & 255);
    }
    return new Uint8Array(o);
  };
  const words = s => {
    const t = s
      .replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1')
      .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (m, cs, e, b) => {
        try {
          return dec(/b/i.test(e) ? b64ToBytes(b) : qp(b, true), cs);
        } catch {
          return m;
        }
      });
    return /[\x80-\xff]/.test(t) && !/[^\x00-\xff]/.test(t) ? decodeText(Uint8Array.from(t, c => c.charCodeAt(0))).text : t;
  };
  const split = raw => {
    const m = /\r?\n\r?\n/.exec(raw);
    const top = m ? raw.slice(0, m.index) : raw;
    const body = m ? raw.slice(m.index + m[0].length) : '';
    const h = Object.create(null);
    for (const l of top.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
      const k = /^([\w-]+):\s*(.*)$/.exec(l);
      if (k) h[k[1].toLowerCase()] ??= k[2];
    }
    return { h, body };
  };
  const param = (s, n) => {
    const m = new RegExp(`${n}\\*?(?:0\\*?)?\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(s || '');
    let r = m ? (m[1] ?? m[2]) : '';
    const x = /^[\w-]+'[^']*'(.*)$/.exec(r);
    if (x) r = decodeUri(x[1]);
    return words(r);
  };
  const out = { headers: {}, html: null, text: null, parts: [] };
  const walk = (raw, top) => {
    const { h, body } = split(raw);
    if (top) for (const k in h) out.headers[k] = words(h[k]);
    const ct = h['content-type'] || 'text/plain';
    const type = ct.split(';')[0].trim().toLowerCase();
    if (type.startsWith('multipart/')) {
      const b = param(ct, 'boundary');
      if (!b) return;
      const pieces = body.split(new RegExp(`(?:^|\\r?\\n)--${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*(?:\\r?\\n|$)`));
      pieces.slice(1).forEach(x => {
        if (x.trim()) walk(x, false);
      });
      return;
    }
    const enc = (h['content-transfer-encoding'] || '').toLowerCase().trim();
    const data =
      enc === 'base64' ? b64ToBytes(body) : enc === 'quoted-printable' ? qp(body) : Uint8Array.from(body, c => c.charCodeAt(0) & 255);
    const name = param(h['content-disposition'], 'filename') || param(ct, 'name');
    const attached = /^attachment/i.test(h['content-disposition'] || '');
    if (type === 'text/html' && !attached && out.html === null)
      out.html = dec(data, param(ct, 'charset') || /charset=["']?([\w-]+)/i.exec(latin1(data, 0, Math.min(2000, data.length)))?.[1]);
    else if (type === 'text/plain' && !attached && out.text === null) out.text = dec(data, param(ct, 'charset'));
    else if (type === 'message/rfc822') out.parts.push({ name: name || 'message.eml', type, data });
    else out.parts.push({ name, type, data, cid: (h['content-id'] || '').replace(/[<>\s]/g, ''), loc: h['content-location'] || '' });
  };
  walk(latin1(bytes).replace(/^From [^\n]+\n/, ''), true);
  return out;
}
/**
 * Lays out a message: subject, a table of people and dates, the body, and a list of attachments.
 * For a saved web page, `web` is its address, and only the body is kept.
 */
function mailDoc({ subject, rows, html, text, parts, web }) {
  const used = new Set();
  const blocks = [];
  let body = null;
  const find = src => {
    const s = src.replace(/^cid:/i, '');
    const p = parts.find(
      x => (x.cid && x.cid === decodeUri(s)) || (x.loc && (x.loc === src || x.loc.endsWith('/' + s))) || (x.name && x.name === s),
    );
    if (p) used.add(p);
    return p?.data;
  };
  if (!web) {
    blocks.push(head(1, subject || 'No subject'));
    if (rows.length)
      blocks.push({ t: 'table', head: 0, keyed: true, rows: rows.map(([k, x]) => [cellOf([run(k, { b: true })]), cellOf(x)]) });
  }
  if (html) {
    body = docFromHtml(html, { resolve: find });
    append(blocks, body.blocks);
  } else if (text) append(blocks, docFromText(text).blocks);
  const rest = parts.filter(p => !used.has(p) && p.name && !web);
  if (rest.length)
    blocks.push(head(2, 'Attachments'), {
      t: 'list',
      ordered: false,
      items: rest.map(p => ({ blocks: [para(`${p.name} (${fileSize(p.data.length)})`)] })),
    });
  const doc = mkDoc(blocks, web ? { ...body?.meta, title: body?.meta.title || subject } : { title: subject });
  doc.notes = body?.notes || {};
  doc.remoteImages = body?.remoteImages || 0;
  doc.attachments = rest;
  if (web) {
    // the browser saved links within the page with their full address
    const here = `${web}#`;
    eachInline(doc, n => {
      if (n.link?.startsWith(here)) n.link = n.link.slice(here.length - 1);
    });
  }
  return tidyDoc(doc);
}
/** Reads an .eml message, or with web: true a saved web page (.mht). */
function docFromEml(bytes, { web = false } = {}) {
  const m = parseMime(bytes);
  const h = m.headers;
  const rows = [];
  for (const [k, n] of [
    ['from', 'From'],
    ['to', 'To'],
    ['cc', 'Cc'],
    ['date', 'Date'],
  ])
    if (h[k]) rows.push([n, h[k]]);
  if (!m.html && !m.text && !rows.length) throw new UserError('No message was found in this file.');
  const address = web && (h['snapshot-content-location'] || h['content-location'] || 'about:blank');
  return mailDoc({ subject: h.subject, rows, html: m.html, text: m.text, parts: m.parts, web: address });
}
/** Reads an Outlook .msg message. Every property is a stream named after its number and its type. */
function docFromMsg(bytes) {
  const ole = new OleFile(bytes);
  const fixed = ole.stream('__properties_version1.0');
  const numbers = Object.create(null);
  let time = 0;
  if (fixed) {
    const v = new DataView(fixed.buffer, fixed.byteOffset, fixed.byteLength);
    for (let o = 32; o + 16 <= fixed.length; o += 16) {
      const tag = v.getUint32(o, true);
      numbers[tag] = v.getInt32(o + 8, true);
      // when it arrived, or else when it was sent: units of 100 nanoseconds since 1601
      if ((tag === 0x0e060040 || tag === 0x00390040) && !time) time = Number(v.getBigUint64(o + 8, true) / 10000n) - 11644473600000;
    }
  }
  const messagePage = numbers[0x3ffd0003];
  const webPage = numbers[0x3fde0003];
  const local = decoder(CODEPAGE(messagePage || webPage || 1252));
  const web = decoder(CODEPAGE(webPage || messagePage || 1252));
  const str = (dir, id) => {
    const u = ole.stream(`__substg1.0_${id}001F`, dir);
    if (u) return new TextDecoder('utf-16le').decode(u).replace(/\0+$/, '');
    const a = ole.stream(`__substg1.0_${id}001E`, dir);
    return a ? local.decode(a).replace(/\0+$/, '') : '';
  };
  const bin = (dir, id) => ole.stream(`__substg1.0_${id}0102`, dir);
  const rows = [];
  const add = (k, x) => {
    if (x) rows.push([k, x]);
  };
  const from = str(undefined, '0C1A');
  const address = str(undefined, '5D01') || str(undefined, '0C1F');
  add('From', from && address && /@/.test(address) && from !== address ? `${from} <${address}>` : from || address);
  add('To', str(undefined, '0E04'));
  add('Cc', str(undefined, '0E03'));
  if (time > 0) add('Date', new Date(time).toUTCString());
  const parts = ole
    .children()
    .filter(e => /^__attach_version/.test(e.name))
    .map(e => ({
      name: str(e, '3707') || str(e, '3704'),
      data: bin(e, '3701') || new Uint8Array(),
      cid: str(e, '3712'),
      loc: str(e, '3713'),
    }))
    .filter(p => p.data.length);
  const message = { subject: str(undefined, '0037'), rows, parts };
  const page = bin(undefined, '1013');
  const text = str(undefined, '1000');
  if (page) message.html = /charset=/i.test(latin1(page, 0, 3000)) || !webPage ? decodeText(page).text : web.decode(page);
  else message.html = str(undefined, '1013') || null;
  if (message.html || text) return mailDoc({ ...message, text });
  // the body can also be there only as compressed RTF
  const doc = mailDoc(message);
  const packed = bin(undefined, '1009');
  if (packed) {
    try {
      const body = docFromRtf(lzfu(packed));
      const at = doc.blocks.findIndex(b => b.t === 'h' && b.level === 2);
      const after = at < 0 ? [] : doc.blocks.splice(at);
      append(doc.blocks, body.blocks);
      append(doc.blocks, after);
    } catch {
      doc.losses = ['body']; // the headers and the attachments are still worth showing
    }
  }
  return doc;
}
/** Outlook's compressed RTF. */
function lzfu(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const raw = v.getUint32(4, true);
  if (v.getUint32(8, true) === 0x414c454d) return b.subarray(16, 16 + raw);
  const pre =
    '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx';
  const d = new Uint8Array(4096);
  for (let i = 0; i < pre.length; i++) d[i] = pre.charCodeAt(i);
  let w = pre.length;
  let i = 16;
  let o = 0;
  const out = new Uint8Array(Math.min(raw, b.length * 9)); // two bytes never unpack to more than 17
  while (i < b.length && o < out.length) {
    const f = b[i++];
    for (let k = 0; k < 8 && o < out.length && i < b.length; k++) {
      if ((f >> k) & 1) {
        const x = (b[i++] << 8) | b[i++];
        let off = x >> 4;
        let l = (x & 15) + 2;
        if (off === w) return out.subarray(0, o);
        while (l-- && o < out.length) {
          const c = d[off];
          off = (off + 1) & 4095;
          out[o++] = c;
          d[w] = c;
          w = (w + 1) & 4095;
        }
      } else {
        const c = b[i++];
        out[o++] = c;
        d[w] = c;
        w = (w + 1) & 4095;
      }
    }
  }
  return out.subarray(0, o);
}
