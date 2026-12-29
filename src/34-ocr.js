/**
 * @file Reading text in pictures
 *
 * Tesseract, compiled to WebAssembly, runs in background workers. English is built in, and a dropped .traineddata file adds a
 * language.
 */

/** Tesseract, compiled to WebAssembly, in up to three background workers. English is built in; dropping a .traineddata file on the page adds another language. */
const Ocr = {
  /** The languages at hand, by their code: a name, and a function that gives the data. */
  langs: new Map([['eng', { name: 'English', data: () => Packs.bytes('ocr-eng') }]]),
  /** The workers, as a promise for a list of {w, up, busy}. */
  pool: null,
  /** The language they were started for. */
  loaded: '',
  /** Ends idle workers after a while. */
  timer: 0,

  /** How many pages are read at once. One processor core is left for the page itself, and phones have less memory to spare. */
  get size() {
    const phone = globalThis.matchMedia?.('(pointer: coarse)').matches;
    return clamp((navigator.hardwareConcurrency || 2) - 1, 1, phone ? 2 : 3);
  },
  /** One worker with its own copy of Tesseract. */
  make() {
    return makeWorker(
      ['ocr'],
      wasm => {
        let M;
        let api;
        let report = null;
        return {
          async start(langs) {
            M ||= await TesseractCore({
              wasmBinary: wasm['ocr-wasm'],
              print() {},
              printErr() {},
              TesseractProgress: p => report?.(Math.max(0, (p - 30) / 70)),
            });
            for (const l of langs) M.FS.writeFile(`./${l.code}.traineddata`, l.bytes);
            api?.End();
            api = new M.TessBaseAPI();
            if (api.Init(null, langs.map(l => l.code).join('+'), 1) === -1) throw new Error('language data did not load');
            api.SetVariable('tessedit_pageseg_mode', '3');
            api.SetVariable('preserve_interword_spaces', '1');
            return true;
          },
          read(png, progress) {
            report = progress;
            M.FS.writeFile('/input', png);
            if (api.SetImageFile(1, 0) === 1) throw new Error('picture could not be read');
            api.Recognize(null);
            report = null;
            const out = [];
            for (const b of JSON.parse(api.GetJSONText()).blocks || [])
              for (const p of b.paragraphs || [])
                for (const l of p.lines || [])
                  out.push({ base: l.baseline, words: (l.words || []).map(w => ({ s: w.text, c: w.confidence, b: w.bbox })) });
            return out;
          },
        };
      },
      ['ocr-wasm'],
    );
  },
  /** The workers for a language. Each starts when it gets its first page. */
  ready(lang) {
    if (this.pool && this.loaded === lang) return this.pool;
    this.stop();
    const codes = lang.split('+').filter(c => this.langs.has(c));
    const pool = Promise.all((codes.length ? codes : ['eng']).map(async code => ({ code, bytes: await this.langs.get(code).data() }))).then(
      langs => Array.from({ length: this.size }, () => ({ w: this.make(), langs, up: null, busy: null })),
    );
    pool.catch(() => {
      if (this.pool === pool) this.stop();
    });
    this.loaded = lang;
    this.pool = pool;
    return pool;
  },
  /** Ends all workers and frees their memory. */
  stop() {
    this.pool?.then(list => list.forEach(p => p.w.stop())).catch(() => {});
    this.pool = null;
    this.loaded = '';
  },

  /** Reads one picture. Returns text pieces in `unit`-scaled coordinates, ready for the page layout step. */
  async read(canvas, { lang = 'eng', unit = 1, progress, signal } = {}) {
    clearTimeout(this.timer);
    const pool = await this.ready(lang);
    let slot;
    while (!(slot = pool.find(p => !p.busy))) {
      await Promise.race(pool.map(p => p.busy));
      signal?.throwIfAborted();
    }
    const job = this.lines(slot, canvas, progress, signal).then(lines => this.pieces(lines, canvas, unit));
    slot.busy = job
      .catch(() => {})
      .finally(() => {
        slot.busy = null;
        clearTimeout(this.timer);
        if (pool.every(p => !p.busy)) this.timer = setTimeout(() => this.stop(), 60000); // each worker holds a lot of memory
      });
    return job;
  },
  /** Lets one worker read a picture. When that fails, or is stopped, the worker is started afresh the next time. */
  async lines(slot, canvas, progress, signal) {
    try {
      slot.up ||= slot.w.call('start', [slot.langs]);
      await slot.up;
      const png = await canvasBytes(canvas, 'image/png');
      return await slot.w.call('read', [png], { transfer: [png.buffer], progress, signal });
    } catch (e) {
      slot.w.stop();
      slot.up = null;
      if (e.name === 'AbortError') throw e;
      throw new UserError(
        /memory/i.test(e.message)
          ? 'This picture is too large to read with the memory this browser has.'
          : 'The text in this picture could not be read. Try again, or use a clearer picture.',
      );
    }
  },
  /** The words that Tesseract found as pieces of text with a size, a weight and a baseline, in `unit`-scaled coordinates. */
  pieces(lines, canvas, unit) {
    const frags = [];
    const ink = inkReader(canvas);
    const heavy = [];
    for (const l of lines) {
      for (const w of l.words) w.s = w.s.trim().replace(/^§(?=\p{Ll}{2})/u, 'S');
      const words = l.words.filter(w => w.s.trim() && w.c > 22 && !(w.c < 55 && !/[\p{L}\d]/u.test(w.s)));
      if (!words.length) continue;
      // type size from letter shapes: capitals reach about 0.7 of it, tails drop about 0.21 below the line
      const sizes = words.map(w => {
        const up = /[\p{Lu}\d\p{Script=Han}bdfhkltß\u00c0-\u00ff|/\\(){}[\]]/u.test(w.s);
        const dn = /[gjpqyçQ,;(){}[\]|/]/.test(w.s);
        return (w.b.y1 - w.b.y0) / ((up ? 0.7 : /[it]/.test(w.s) ? 0.64 : 0.49) + (dn ? 0.2 : 0.01));
      });
      const size = median(sizes.filter((_, i) => /[\p{L}\d]/u.test(words[i].s))) || median(sizes);
      const b = l.base;
      const at = x => (b && b.x1 !== b.x0 ? b.y0 + ((b.y1 - b.y0) * (x - b.x0)) / (b.x1 - b.x0) : median(words.map(w => w.b.y1)));
      const y = median(words.map(w => at((w.b.x0 + w.b.x1) / 2)));
      // round bullets are usually misread as a letter: one small mark, then a gap, at the start of a line
      if (words.length > 1 && /^[e*+¢°o•®©«»~=¥§.,·-]$/.test(words[0].s) && words[1].b.x0 - words[0].b.x1 > size * 0.4)
        words[0].s = words[0].s === 'o' ? '◦' : /[-~=]/.test(words[0].s) ? '–' : '•';
      else if (!MARKER.test(words[0].s + ' ')) {
        const m = ink.mark(words[0].b, y, size);
        if (m)
          frags.push({
            s: m.s,
            x: m.x0 * unit,
            y: y * unit,
            w: (m.x1 - m.x0) * unit,
            size: size * unit,
            sp: true,
            conf: 60,
            box: { x0: m.x0 * unit, y0: m.y0 * unit, x1: m.x1 * unit, y1: m.y1 * unit },
          });
      }
      const row = [];
      heavy.push(row);
      for (const w of words) {
        const f = {
          s: w.s,
          x: w.b.x0 * unit,
          y: y * unit,
          w: (w.b.x1 - w.b.x0) * unit,
          size: size * unit,
          sp: true,
          conf: w.c,
          box: { x0: w.b.x0 * unit, y0: w.b.y0 * unit, x1: w.b.x1 * unit, y1: w.b.y1 * unit },
        };
        frags.push(f);
        if (/[\p{L}\d]{2}/u.test(w.s)) row.push({ f, k: ink.stroke(w.b) / size });
      }
    }
    // bold print has strokes about half as thick again as the rest of the page
    const usual = median(
      heavy
        .flat()
        .map(w => w.k)
        .filter(Boolean),
    );
    if (usual)
      for (const row of heavy) {
        const all = sum(row.map(w => w.f.s.length));
        const n = sum(row.filter(w => w.k > usual * 1.2).map(w => w.f.s.length));
        for (const w of row) if (all && n > all * 0.7 ? true : w.k > usual * 1.38) w.f.b = true;
      }
    return frags;
  },
};

/** Looks at the pixels behind the words: how thick the strokes are, and small marks before a line that the reader skipped. */
function inkReader(canvas) {
  const W = canvas.width;
  const H = canvas.height;
  const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const lum = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 151 + px[j + 2] * 28) >> 8;
  const level = (x0, y0, x1, y1) => {
    let lo = 255;
    let hi = 0;
    for (let y = y0; y < y1; y += 2)
      for (let x = x0; x < x1; x += 2) {
        const v = lum[y * W + x];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    return hi - lo < 60 ? 0 : (lo + hi) / 2;
  };
  const box = b => [
    clamp(Math.floor(b.x0), 0, W),
    clamp(Math.floor(b.y0), 0, H),
    clamp(Math.ceil(b.x1), 0, W),
    clamp(Math.ceil(b.y1), 0, H),
  ];
  return {
    /** Typical length of the dark runs across a word, in pixels: the thickness of its stems. */
    stroke(b) {
      const [x0, y0, x1, y1] = box(b);
      const t = level(x0, y0, x1, y1);
      const runs = [];
      if (!t) return 0;
      for (let y = y0; y < y1; y++) {
        let n = 0;
        for (let x = x0; x <= x1; x++) {
          if (x < x1 && lum[y * W + x] < t) n++;
          else if (n) {
            runs.push(n);
            n = 0;
          }
        }
      }
      runs.sort((a, b) => a - b);
      const mid = runs.slice(runs.length >> 2, Math.ceil(runs.length * 0.75));
      return mid.length ? sum(mid) / mid.length : 0;
    },
    /** A bullet or dash standing alone to the left of a line. */
    mark(b, base, size) {
      const t = level(...box(b));
      const X0 = Math.max(0, Math.round(b.x0 - size * 3.2));
      const X1 = Math.round(b.x0 - size * 0.28);
      const Y0 = Math.max(0, Math.round(base - size * 0.8));
      const Y1 = Math.min(H, Math.round(base + size * 0.04));
      if (!t || X1 - X0 < size) return null;
      let x0 = W;
      let x1 = 0;
      let y0 = H;
      let y1 = 0;
      let n = 0;
      for (let y = Y0; y < Y1; y++)
        for (let x = X0; x < X1; x++)
          if (lum[y * W + x] < t) {
            n++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (!n || x0 <= X0 + 1) return null;
      const w = x1 - x0 + 1;
      const h = y1 - y0 + 1;
      const full = n / (w * h);
      if (w > size * 0.75 || h > size * 0.55 || w < size * 0.09 || n < size * size * 0.008) return null;
      return { x0, x1, y0, y1, s: w > h * 2.2 ? '–' : full > 0.55 ? '•' : '◦' };
    },
  };
}
/** Type sizes measured from pixels wobble, so they snap to steps of 16%: headings of one kind get one size. */
function steadySizes(frags) {
  const all = frags.flatMap(f => Array(Math.min(20, f.s.length)).fill(f.size));
  if (!all.length) return frags;
  const m = median(all);
  for (const f of frags) f.size = m * 1.16 ** Math.round((Math.log(f.size / m) / Math.log(1.16)) * 0.92);
  return frags;
}
/** Prepares a picture for reading: enlarges small ones, limits huge ones, turns light-on-dark into dark-on-light. */
function ocrCanvas(src, target = 2400) {
  const big = Math.max(src.width, src.height);
  const k = big < target * 0.75 ? Math.min(3, target / big) : big > 4000 ? 4000 / big : 1;
  const c = makeCanvas(src.width * k, src.height * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, c.width, c.height);
  const s = makeCanvas(64, 64);
  const q = s.getContext('2d', { willReadFrequently: true });
  q.drawImage(c, 0, 0, 64, 64);
  const d = q.getImageData(0, 0, 64, 64).data;
  const lum = [];
  for (let i = 0; i < d.length; i += 4) lum.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11);
  if (median(lum) < 96) {
    x.globalCompositeOperation = 'difference';
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-over';
  }
  return { canvas: c, scale: k };
}
/** Adds up how far pages are that are read side by side. Pages in between that needed no reading count as done. */
const pageProgress = (tell, label, total) => {
  const far = new Map();
  return i => {
    far.set(i, 0);
    return p => {
      far.set(i, p);
      tell?.(label, (Math.max(...far.keys()) + 1 - far.size + sum([...far.values()])) / total);
    };
  };
};
/** OCR for the pages of a scanned PDF. Returns a function that reads one page and gives it the shape of an ordinary one. */
const pdfOcr = (src, { lang, progress, signal }) => {
  let share;
  return async (n, pg, i, total) => {
    share ||= pageProgress(progress, 'Reading text from the scan', total);
    const tell = share(i);
    const scale = Math.min(300 / 72, 3600 / Math.max(pg.w, pg.h));
    const canvas = await renderPdfPage(src, n, scale);
    const frags = await Ocr.read(canvas, { lang, unit: 1 / scale, signal, progress: tell });
    tell(1);
    return {
      frags: steadySizes(frags),
      rules: [],
      fills: [],
      shapes: [],
      images: [],
      chars: sum(frags.map(f => f.s.length)),
      scan: true,
      w: pg.w,
      h: pg.h,
      tree: null,
    };
  };
};
/** A picture of text to a document, using the same layout step as PDF pages. */
async function docFromPictures(frames, { lang = 'eng', progress, signal } = {}) {
  const pages = [];
  const reading = sideBySide(Ocr.size);
  const share = pageProgress(progress, 'Reading text from the picture', frames.length);
  for (const [i, f] of frames.entries())
    await reading.add(async () => {
      const { canvas, scale } = ocrCanvas(f.canvas);
      const unit = 72 / 96 / scale;
      const frags = await Ocr.read(canvas, { lang, unit, signal, progress: share(i) });
      pages[i] = {
        n: i + 1,
        w: canvas.width * unit,
        h: canvas.height * unit,
        frags: steadySizes(frags),
        rules: [],
        fills: [],
        shapes: [],
        images: [],
        links: [],
        tree: null,
      };
    });
  await reading.end();
  const sizes = {};
  const vocab = new Map();
  for (const p of pages)
    for (const f of p.frags) {
      const k = Math.round(f.size * 2) / 2;
      sizes[k] = (sizes[k] || 0) + f.s.length;
    }
  const body = +(Object.entries(sizes).sort((a, b) => b[1] - a[1])[0]?.[0] || 10);
  const D = { body, words: new Set(), vocab };
  const blocks = [];
  for (const p of pages) {
    const b = new PageLayout(p, D).build();
    if (b.length) {
      b[0].page = true;
      if (blocks.length) blocks.push({ t: 'page', soft: true });
      blocks.push(...b);
    }
  }
  const joined = joinAcross(blocks, D);
  setHeadings(joined, body, new Map());
  const doc = mkDoc(joined);
  doc.ocr = true;
  doc.words = pages.flatMap(p => p.frags).length;
  doc.typo = { size: 11 };
  return tidyDoc(doc);
}
