/**
 * @file Reader: PDF
 *
 * A PDF stores positioned pieces of text, not paragraphs. Reading one means working back from the positions to lines, columns,
 * tables, lists and headings.
 */

/** Loads PDF.js. */
const pdfLib = () => Packs.module('pdf');
/** The engine's worker as a plain script: opened from disk, browsers refuse module workers or run them on the page itself. */
const pdfWorker = async lib => {
  pdfWorker.url ||= URL.createObjectURL(
    new Blob(
      [
        ';',
        new TextDecoder()
          .decode(await Packs.fresh('pdf-worker'))
          .replace(/export\s*\{[^{}]*\};?\s*$/, '')
          .replaceAll('import.meta.url', 'self.location.href'),
      ],
      { type: 'text/javascript' },
    ),
  );
  const port = new Worker(pdfWorker.url);
  const worker = new lib.PDFWorker({ port });
  return {
    worker,
    stop() {
      worker.destroy();
      port.terminate();
    },
  };
};
/** Hands PDF.js its character maps, fonts and decoders from the page itself, where it would normally download them. */
class PackedPdfData {
  /** PDF.js asks for a character map, a font or a decoder by its name. */
  async fetch({ filename }) {
    const b = (await Packs.bundle('pdf-data'))(filename);
    if (!b) throw new Error(`no ${filename}`);
    return b.slice();
  }
}

/**
 * Opens a PDF. Returns {pdf, pages, meta, stop, answers}. Call stop() when it is no longer needed, or abort the signal, which also
 * works while the PDF is being opened. answers() tells whether the engine still reacts: a damaged page can keep it busy without end.
 */
async function openPdf(bytes, { password, signal } = {}) {
  const lib = await pdfLib();
  const own = await pdfWorker(lib);
  const task = lib.getDocument({
    worker: own.worker,
    data: bytes.slice(),
    password,
    BinaryDataFactory: PackedPdfData,
    cMapUrl: 'pack/',
    standardFontDataUrl: 'pack/',
    wasmUrl: 'pack/',
    useWorkerFetch: false,
    fontExtraProperties: true,
    verbosity: 0,
  });
  // an engine that is stuck never says goodbye, so its worker is ended after a second at the latest
  const stop = () => Promise.race([task.destroy().catch(() => {}), sleep(1000)]).finally(own.stop);
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  let pdf;
  let first;
  try {
    pdf = await task.promise;
  } catch (e) {
    stop();
    if (e.name === 'PasswordException')
      throw new UserError(password ? 'That password did not open the file. Try again.' : 'This PDF needs a password to open.', 'password');
    throw new UserError('This PDF is damaged or incomplete, and could not be opened.');
  }
  try {
    first = await pdf.getPage(1);
  } catch {
    stop();
    throw new UserError('This PDF is damaged: its pages could not be found.');
  }
  const info = (await pdf.getMetadata().catch(() => null))?.info || {};
  const date = s => {
    const m = /^D:(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(s || '');
    return m ? `${m[1]}-${m[2] || '01'}-${m[3] || '01'}` : '';
  };
  let title = (info.Title || '').trim();
  if (/^(untitled|microsoft word -|microsoft powerpoint -|document\d*|.*\.(docx?|pdf|indd|tex|dvi|qxd|pptx?|xlsx?))/i.test(title))
    title = title.replace(/^microsoft (word|powerpoint) - /i, '').replace(/\.(docx?|pdf|indd|tex|dvi|qxd|pptx?|xlsx?)$/i, '');
  if (/^untitled$/i.test(title)) title = '';
  return {
    kind: 'pdf',
    lib,
    pdf,
    stop,
    answers: async () => {
      const reply = first.ref && pdf.getPageIndex(first.ref).catch(() => {});
      return !reply || Promise.race([reply.then(() => true), sleep(3000).then(() => false)]);
    },
    pages: pdf.numPages,
    meta: {
      title,
      author: (info.Author || '').trim(),
      subject: (info.Subject || '').trim(),
      keywords: (info.Keywords || '').trim(),
      created: date(info.CreationDate),
    },
  };
}
/** Draws one page onto a canvas. `max` limits the longer side in pixels. */
async function renderPdfPage(src, n, scale, { background = '#ffffff', max = 0 } = {}) {
  const page = await src.pdf.getPage(n);
  let vp = page.getViewport({ scale });
  const big = Math.max(vp.width, vp.height);
  if (max && big > max) vp = page.getViewport({ scale: (scale * max) / big });
  const canvas = makeCanvas(vp.width, vp.height);
  const x = canvas.getContext('2d');
  await page.render({ canvasContext: x, canvas, viewport: vp, background, intent: 'print' }).promise;
  return canvas;
}

/** Accents set as separate characters, and the combining marks they stand for. */
const LOOSE = {
  '¨': '\u0308',
  '´': '\u0301',
  ˆ: '\u0302',
  '˜': '\u0303',
  '¯': '\u0304',
  '˘': '\u0306',
  '˙': '\u0307',
  ˇ: '\u030c',
  '˚': '\u030a',
  '˝': '\u030b',
};
/** TeX sets accents as separate marks: "na¨ıve" is really "naïve". */
const joinAccents = s =>
  s.replace(/([¨´ˆ˜¯˘˙ˇ˚˝]) ?([A-Za-zıȷ])/g, (m, a, l) => (({ ı: 'i', ȷ: 'j' })[l] || l).concat(LOOSE[a]).normalize('NFC'));
/** Applies joinAccents to a line, also where the accent and its letter are in different runs. */
const mendAccents = c => {
  for (let i = 0; i < c.length; i++) {
    const x = c[i];
    const n = c[i + 1];
    if (x.t !== 'text') continue;
    if (n?.t === 'text' && /[¨´ˆ˜¯˘˙ˇ˚˝]$/.test(x.v) && /^[A-Za-zıȷ]/.test(n.v)) {
      n.v = x.v.slice(-1) + n.v;
      x.v = x.v.slice(0, -1);
    }
  }
  for (const x of c) if (x.t === 'text' && !x.code) x.v = joinAccents(x.v);
  return tidyInlines(c);
};
/** Private characters that symbol fonts use for bullets and signs, and what they show. */
const PUA = {
  '\uf0b7': '•',
  '\uf0a7': '▪',
  '\uf0d8': '➢',
  '\uf0fc': '✓',
  '\uf076': '❖',
  '\uf0a8': '☐',
  '\uf06f': '☐',
  '\uf0fe': '☑',
  '\uf0e0': '→',
  '\uf0b0': '°',
  '\uf02d': '−',
  '\uf0ae': '→',
  '\uf0b3': '≥',
  '\uf0a3': '≤',
  '\uf0b1': '±',
  '\uf0b4': '×',
};
/** Replaces private characters and drops control characters and soft hyphens. */
const fixGlyphs = s =>
  /[\ue000-\uf8ff\u0000-\u0008\u00ad]/.test(s) ? s.replace(/[\ue000-\uf8ff]/g, c => PUA[c] || '').replace(/[\u0000-\u0008\u00ad]/g, '') : s;

/** One page's raw material: text pieces, drawn lines, pictures and links, in top-down page coordinates. */
async function readPdfPage(src, n, { pictures = true } = {}) {
  const { lib, pdf } = src;
  const page = await pdf.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const OPS = lib.OPS;
  const M = lib.Util.transform;
  const [ops, tc, notes, tree] = await Promise.all([
    page.getOperatorList().catch(() => ({ fnArray: [], argsArray: [] })),
    page.getTextContent({ includeMarkedContent: true }),
    page.getAnnotations().catch(() => []),
    page.getStructTree().catch(() => null),
  ]);
  const out = { n, w: vp.width, h: vp.height, frags: [], rules: [], fills: [], images: [], shapes: [], tree, links: [] };
  const fontInfo = new Map();
  const font = id => {
    if (!fontInfo.has(id)) {
      let f = null;
      try {
        if (page.commonObjs.has(id)) f = page.commonObjs.get(id);
      } catch {
        /* not loaded */
      }
      const name = (f?.name || '').replace(/^[A-Z]{6}\+/, '');
      fontInfo.set(id, {
        name,
        b: !!(f?.bold || f?.black) || /bold|black|heavy|demi|[-,]bd|medi$|mediital|cmbx|cmssbx|sfbx|extrab/i.test(name),
        i: !!f?.italic || /ital|obli|slant|cmti|cmsl|sfti|[-,]it$/i.test(name),
        mono:
          MONO_FONT.test(name) ||
          /^(cmtt|cmsltt|sftt|lmmono|ectt)/i.test(name) ||
          (!!f?.isMonospace && !/^(cm|ms[ab]m|eu[fsr]m|lm|rm|sy|wasy|esint|stmary)|math|symb|wingd|dingb|ocr|barcode/i.test(name)),
        sym: /symbol|wingding|dingbat/i.test(name),
        ghost: /glyphless|unseen|invisible|hiddenhorz/i.test(name),
        courier: /courier/i.test(name),
        serif: !!f?.isSerifFont || SERIF_FONT.test(name),
      });
    }
    return fontInfo.get(id);
  };

  // text
  const stack = [];
  const raw = [];
  let space = false;
  for (const it of tc.items) {
    if (it.type) {
      if (it.type === 'endMarkedContent') stack.pop();
      else stack.push({ id: it.id || null, tag: it.tag });
      continue;
    }
    if (!it.str) continue;
    if (!it.str.trim()) {
      space = it.width > 0;
      continue;
    }
    const t = M(vp.transform, it.transform);
    const size = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 1;
    let s = fixGlyphs(it.str);
    if (!s.trim()) {
      space = false;
      continue;
    }
    const f = font(it.fontName);
    if (f.sym && s.trim().length === 1)
      s = { '§': '▪', Ø: '➢', ü: '✓', v: '❖', q: '☐', o: '☐', n: '■', l: '●', '·': '•', þ: '☑', '¨': '☐', à: '→', Ÿ: '•' }[s.trim()] || s;
    let id = null;
    let art = false;
    for (const m of stack) {
      if (m.id) id = m.id;
      if (m.tag === 'Artifact') art = true;
    }
    raw.push({
      s,
      x: t[4],
      y: t[5],
      w: it.width,
      size,
      ang: Math.round((Math.atan2(t[1], t[0]) * 180) / Math.PI),
      rtl: it.dir === 'rtl',
      b: f.b,
      i: f.i,
      mono: f.mono && !f.ghost,
      ghost: f.ghost,
      serif: f.serif,
      courier: f.courier,
      sp: space,
      id,
      art,
      font: f.name,
    });
    space = false;
  }
  // values typed into form fields live beside the page text
  const toBox = r => {
    const p = [
      [r[0], r[1]],
      [r[2], r[3]],
    ].map(([x, y]) => [
      vp.transform[0] * x + vp.transform[2] * y + vp.transform[4],
      vp.transform[1] * x + vp.transform[3] * y + vp.transform[5],
    ]);
    return {
      x0: Math.min(p[0][0], p[1][0]),
      y0: Math.min(p[0][1], p[1][1]),
      x1: Math.max(p[0][0], p[1][0]),
      y1: Math.max(p[0][1], p[1][1]),
    };
  };
  for (const a of notes) {
    if (a.subtype === 'Link' && (a.url || a.unsafeUrl)) {
      const b = toBox(a.rect);
      out.links.push({ ...b, url: a.url || a.unsafeUrl });
    } else if (a.subtype === 'Widget' && !a.hidden) {
      const b = toBox(a.rect);
      let v = null;
      if (a.fieldType === 'Btn' && (a.checkBox || a.radioButton))
        v =
          a.fieldValue && a.fieldValue !== 'Off' && (a.fieldValue === a.exportValue || a.fieldValue === a.buttonValue)
            ? '☑'
            : a.checkBox
              ? '☐'
              : null;
      else if (a.fieldType === 'Tx' || a.fieldType === 'Ch') v = Array.isArray(a.fieldValue) ? a.fieldValue.join(', ') : a.fieldValue;
      if (v && String(v).trim() && !raw.some(f => f.x > b.x0 - 3 && f.x < b.x1 && f.y > b.y0 && f.y < b.y1 + 3)) {
        const lines = String(v).split(/\r?\n/);
        const size = Math.min(12, ((b.y1 - b.y0) / lines.length) * 0.7 || 10);
        lines.forEach((l, k) =>
          raw.push({
            s: l,
            x: b.x0 + 2,
            y: b.y0 + ((k + 0.75) * (b.y1 - b.y0)) / lines.length,
            w: Math.min(b.x1 - b.x0 - 4, l.length * size * 0.5),
            size,
            ang: 0,
            field: true,
          }),
        );
      }
    } else if (a.subtype === 'FreeText' && a.contentsObj?.str?.trim()) {
      const b = toBox(a.rect);
      a.contentsObj.str
        .split(/\r?\n/)
        .forEach((l, k) =>
          raw.push({ s: l, x: b.x0 + 2, y: b.y0 + 12 * (k + 1), w: Math.min(b.x1 - b.x0, l.length * 5), size: 10, ang: 0 }),
        );
    }
  }
  // pages set sideways: turn everything so that text runs left to right
  const by = {};
  for (const f of raw) by[f.ang] = (by[f.ang] || 0) + f.s.length;
  const main = +(Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0] || 0);
  const turn = Math.abs(main) === 90 || Math.abs(main) === 180 ? main : 0;
  const T =
    turn === 90
      ? (x, y) => [y, vp.width - x]
      : turn === -90
        ? (x, y) => [vp.height - y, x]
        : Math.abs(turn) === 180
          ? (x, y) => [vp.width - x, vp.height - y]
          : (x, y) => [x, y];
  if (Math.abs(turn) === 90) [out.w, out.h] = [vp.height, vp.width];
  out.turn = turn;
  const tBox = b => {
    const [a, c] = T(b.x0, b.y0);
    const [d, e] = T(b.x1, b.y1);
    return { x0: Math.min(a, d), y0: Math.min(c, e), x1: Math.max(a, d), y1: Math.max(c, e) };
  };
  const seen = new Set();
  for (const f of raw) {
    if (Math.abs(f.ang - main) > 4 && !f.field) {
      out.skipped = (out.skipped || 0) + f.s.length;
      continue;
    }
    const [x, y] = T(f.x, f.y);
    f.x = x;
    f.y = y;
    const key = `${f.s}|${Math.round(x * 1.5)}|${Math.round(y * 1.5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (x < -5 || y < -5 || x > out.w + 5 || y > out.h + 5) continue;
    out.frags.push(f);
  }
  out.links = out.links.map(l => ({ ...tBox(l), url: l.url }));

  // drawing: follow the coordinate system through the page's commands
  let ctm = [1, 0, 0, 1, 0, 0];
  let lw = 1;
  let fill = '#000000';
  const saved = [];
  const pics = [];
  const inside = [];
  const box = (m, x0, y0, x1, y1) => {
    const full = M(vp.transform, m);
    const p = [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ].map(([x, y]) => T(full[0] * x + full[2] * y + full[4], full[1] * x + full[3] * y + full[5]));
    return {
      x0: Math.min(...p.map(q => q[0])),
      y0: Math.min(...p.map(q => q[1])),
      x1: Math.max(...p.map(q => q[0])),
      y1: Math.max(...p.map(q => q[1])),
    };
  };
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const fills = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const line = (b, stroke) => {
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    if (h <= 3.2 && w > 4 && w > h * 2) out.rules.push({ v: false, at: (b.y0 + b.y1) / 2, a: b.x0, z: b.x1, t: stroke || h });
    else if (w <= 3.2 && h > 4 && h > w * 2) out.rules.push({ v: true, at: (b.x0 + b.x1) / 2, a: b.y0, z: b.y1, t: stroke || w });
    else return false;
    return true;
  };
  ops.fnArray.forEach((fn, k) => {
    const a = ops.argsArray[k];
    switch (fn) {
      case OPS.save:
        saved.push([ctm, lw, fill]);
        break;
      case OPS.restore:
        if (saved.length) [ctm, lw, fill] = saved.pop();
        break;
      case OPS.transform:
        ctm = M(ctm, a);
        break;
      case OPS.setLineWidth:
        lw = a[0];
        break;
      case OPS.paintFormXObjectBegin:
        saved.push([ctm, lw, fill]);
        if (a?.[0]) ctm = M(ctm, a[0]);
        break;
      case OPS.paintFormXObjectEnd:
        if (saved.length) [ctm, lw, fill] = saved.pop();
        break;
      case OPS.setFillRGBColor:
        fill = typeof a[0] === 'string' ? a[0] : '#' + [a[0], a[1], a[2]].map(q => (+q || 0).toString(16).padStart(2, '0')).join('');
        break;
      case OPS.setFillColorN:
        fill = 'pattern';
        break;
      case OPS.constructPath: {
        const [op, [path], mm] = a;
        if (!path || op === OPS.endPath || !mm) break;
        const S = strokes.has(op);
        const F = fills.has(op);
        if (!S && !F) break;
        let i = 0;
        let x = 0;
        let y = 0;
        let sx = 0;
        let sy = 0;
        let curves = 0;
        let segs = 0;
        let pts = [];
        const subs = [];
        const endSub = closed => {
          if (pts.length > 1) subs.push({ pts, closed });
          pts = [];
        };
        while (i < path.length) {
          const c = path[i++];
          if (c === 0) {
            endSub(false);
            x = sx = path[i++];
            y = sy = path[i++];
            pts = [[x, y]];
          } else if (c === 1) {
            x = path[i++];
            y = path[i++];
            pts.push([x, y]);
            segs++;
          } else if (c === 2) {
            curves++;
            i += 4;
            x = path[i++];
            y = path[i++];
            pts.push([x, y]);
          } else if (c === 3) {
            curves++;
            i += 2;
            x = path[i++];
            y = path[i++];
            pts.push([x, y]);
          } else if (c === 4) {
            x = sx;
            y = sy;
            endSub(true);
            pts = [[x, y]];
          } else break;
        }
        endSub(false);
        const scale = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])) || 1;
        const all = box(ctm, mm[0], mm[1], mm[2], mm[3]);
        let plainLines = curves === 0;
        if (curves === 0)
          for (const s of subs) {
            let xa = Infinity;
            let xz = -Infinity;
            let ya = Infinity;
            let yz = -Infinity;
            for (const [px, py] of s.pts) {
              if (px < xa) xa = px;
              if (px > xz) xz = px;
              if (py < ya) ya = py;
              if (py > yz) yz = py;
            }
            const b = box(ctm, xa, ya, xz, yz);
            const rect =
              s.pts.length >= 4 &&
              s.pts.length <= 6 &&
              s.pts.every(
                p =>
                  (Math.abs(p[0] - xa) < 0.02 || Math.abs(p[0] - xz) < 0.02) && (Math.abs(p[1] - ya) < 0.02 || Math.abs(p[1] - yz) < 0.02),
              );
            if (F && (rect || s.pts.length <= 5) && line(b, 0)) continue;
            if (F && rect && !line(b, 0)) out.fills.push({ ...b, color: fill, stroke: S });
            if (S) {
              const t = lw * scale;
              if (s.pts.length === 2 || rect) {
                if (rect) {
                  line({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y0 }, t);
                  line({ x0: b.x0, x1: b.x1, y0: b.y1, y1: b.y1 }, t);
                  line({ x0: b.x0, x1: b.x0, y0: b.y0, y1: b.y1 }, t);
                  line({ x0: b.x1, x1: b.x1, y0: b.y0, y1: b.y1 }, t);
                } else if (!line(b, t)) plainLines = false;
              } else {
                let ok = true;
                for (let q = 1; q < s.pts.length; q++) {
                  const [p, r] = [s.pts[q - 1], s.pts[q]];
                  const e = box(ctm, Math.min(p[0], r[0]), Math.min(p[1], r[1]), Math.max(p[0], r[0]), Math.max(p[1], r[1]));
                  if (e.x1 - e.x0 > 0.5 && e.y1 - e.y0 > 0.5) ok = false;
                  else line(e, t);
                }
                if (!ok) plainLines = false;
              }
            } else if (F && !rect) plainLines = false;
          }
        if (!plainLines) out.shapes.push({ ...all, curves, segs, color: fill });
        break;
      }
      case OPS.beginMarkedContentProps:
        inside.push(typeof a[1] === 'string' ? a[1] : a[1]?.id || null);
        break;
      case OPS.beginMarkedContent:
        inside.push(null);
        break;
      case OPS.endMarkedContent:
        inside.pop();
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject: {
        const b = box(ctm, 0, 0, 1, 1);
        if (b.x1 - b.x0 > 1 && b.y1 - b.y0 > 1)
          pics.push({
            ...b,
            ref: fn === OPS.paintImageXObject ? a[0] : null,
            data: fn === OPS.paintInlineImageXObject ? a[0] : null,
            mask: fn === OPS.paintImageMaskXObject,
            id: [...inside].reverse().find(Boolean) || null,
            flip: ctm[0] < 0 || ctm[3] < 0 || Math.abs(ctm[1]) > 0.01 || Math.abs(ctm[2]) > 0.01,
          });
        break;
      }
    }
  });
  const area = b => (b.x1 - b.x0) * (b.y1 - b.y0);
  const pageArea = out.w * out.h;
  const chars = sum(out.frags.map(f => f.s.length));
  out.chars = chars;
  out.cover = Math.min(1, Math.max(0, ...pics.map(area)) / pageArea);
  out.scan = (chars < 40 && pics.some(p => area(p) > pageArea * 0.4)) || (chars === 0 && sum(pics.map(area)) > pageArea * 0.5);

  // pictures of words that also have an unseen text layer are already covered by that text
  const under = out.frags.filter(f => f.ghost);
  if (under.length)
    for (let i = pics.length - 1; i >= 0; i--) {
      const p = pics[i];
      if (
        area(p) < pageArea * 0.5 &&
        under.some(
          f => f.x < p.x1 && f.x + f.w > p.x0 && f.y - f.size * 0.4 > p.y0 && f.y - f.size * 0.4 < p.y1 && p.y1 - p.y0 < f.size * 2.2,
        )
      )
        pics.splice(i, 1);
    }
  if (pictures && !out.scan) {
    // pictures that touch each other are pieces of one picture
    const use = pics.filter(p => area(p) < pageArea * 0.85 && p.x1 - p.x0 > 14 && p.y1 - p.y0 > 14 && p.x0 < out.w && p.y0 < out.h);
    const groups = [];
    for (const p of use) {
      const hit = groups.filter(g => p.x0 <= g.x1 + 1.5 && p.x1 >= g.x0 - 1.5 && p.y0 <= g.y1 + 1.5 && p.y1 >= g.y0 - 1.5);
      const g = { x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, parts: [p] };
      for (const h of hit) {
        g.x0 = Math.min(g.x0, h.x0);
        g.y0 = Math.min(g.y0, h.y0);
        g.x1 = Math.max(g.x1, h.x1);
        g.y1 = Math.max(g.y1, h.y1);
        g.parts.push(...h.parts);
        groups.splice(groups.indexOf(h), 1);
      }
      groups.push(g);
    }
    // charts and diagrams: many drawn shapes close together with little text among them
    for (const g of findDrawings(out, groups)) groups.push(g);
    let shot = null;
    const S = 2.5;
    for (const g of groups) {
      const w = g.x1 - g.x0;
      const h = g.y1 - g.y0;
      if (w < 14 || h < 14) continue;
      let c = null;
      const one = g.parts.length === 1 && !g.crop && !turn ? g.parts[0] : null;
      if (one && !one.mask && !one.flip) {
        try {
          const o =
            one.data ||
            (page.objs.has(one.ref) ? page.objs.get(one.ref) : page.commonObjs.has(one.ref) ? page.commonObjs.get(one.ref) : null);
          c = o && pdfImageCanvas(o, lib);
        } catch {
          c = null;
        }
      }
      if (!c) {
        shot ||= await renderPdfPage(src, n, S);
        if (turn) continue;
        c = makeCanvas(w * S, h * S);
        c.getContext('2d').drawImage(shot, g.x0 * S, g.y0 * S, w * S, h * S, 0, 0, w * S, h * S);
      }
      if (!c?.width || !c.height) continue;
      const e = await encodePicture(c, 2200);
      out.images.push({
        x0: g.x0,
        y0: g.y0,
        x1: g.x1,
        y1: g.y1,
        img: { t: 'img', ...e, w: (w * 4) / 3, h: (h * 4) / 3, alt: g.alt || '' },
        fig: !!g.crop,
        ids: g.parts.map(q => q.id).filter(Boolean),
      });
    }
    out.frags = out.frags.filter(f => !f.fig);
  }
  page.cleanup();
  return out;
}
/** Shading behind text is often drawn line by line. Strips of one colour and width that touch each other count as one box. */
function wholeBoxes(fills) {
  const out = [];
  const open = new Map();
  for (const f of [...fills].sort((a, b) => a.y0 - b.y0)) {
    const key = `${f.color} ${Math.round(f.x0)} ${Math.round(f.x1)}`;
    const above = open.get(key);
    if (above && f.y0 <= above.y1 + 0.6) above.y1 = Math.max(above.y1, f.y1);
    else {
      const box = { ...f };
      open.set(key, box);
      out.push(box);
    }
  }
  return out;
}
/** Groups drawn shapes into charts and diagrams, leaving out table lines, underlines and shaded text boxes. */
function findDrawings(pg, taken) {
  const area = b => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
  const page = pg.w * pg.h;
  const found = [];
  const curvy = pg.shapes.filter(s => area(s) < page * 0.6 && (s.x1 - s.x0 > 1 || s.y1 - s.y0 > 1));
  if (curvy.length + pg.fills.length < 4 || curvy.length > 8000) return found;
  // work out the tables first, on copies, so their lines are not mistaken for a drawing
  const probe = new PageLayout({ ...pg, rules: pg.rules.map(r => ({ ...r })) }, { body: 10, words: new Set() });
  const tables = pg.rules.length < 3000 ? probe.ruled(pg.frags.map(f => ({ ...f }))) : [];
  const live = probe.pg.rules.filter(r => !r.used);
  const inTable = b => tables.some(t => b.x0 > t.x0 - 4 && b.x1 < t.x1 + 4 && b.y0 > t.y0 - 4 && b.y1 < t.y1 + 4);
  const objs = [
    ...curvy.map(s => ({ ...s, c: 1 })),
    ...wholeBoxes(pg.fills)
      .filter(f => area(f) < page * 0.3)
      .map(f => ({ ...f, f: 1 })),
    ...live
      .filter(r => r.z - r.a < pg.w * 0.8)
      .map(r =>
        r.v ? { x0: r.at - 0.5, x1: r.at + 0.5, y0: r.a, y1: r.z, l: 1 } : { x0: r.a, x1: r.z, y0: r.at - 0.5, y1: r.at + 0.5, l: 1 },
      ),
  ].filter(o => !inTable(o));
  if (objs.length < 6) return found;
  const pad = 13;
  const sets = [];
  for (const o of objs) {
    const hit = sets.filter(g => o.x0 <= g.x1 + pad && o.x1 >= g.x0 - pad && o.y0 <= g.y1 + pad && o.y1 >= g.y0 - pad);
    const g = { x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, c: o.c || 0, f: o.f || 0, l: o.l || 0 };
    for (const h of hit) {
      g.x0 = Math.min(g.x0, h.x0);
      g.y0 = Math.min(g.y0, h.y0);
      g.x1 = Math.max(g.x1, h.x1);
      g.y1 = Math.max(g.y1, h.y1);
      g.c += h.c;
      g.f += h.f;
      g.l += h.l;
      sets.splice(sets.indexOf(h), 1);
    }
    sets.push(g);
  }
  for (const g of sets) {
    const n = g.c + g.f + g.l;
    if (g.x1 - g.x0 < 60 || g.y1 - g.y0 < 40 || area(g) < page * 0.012 || area(g) > page * 0.75 || n < 8 || !(g.c >= 3 || g.f >= 4))
      continue;
    const mid = f => [f.x + f.w / 2, f.y - f.size * 0.3];
    const within = (f, p) => {
      const [x, y] = mid(f);
      return x > g.x0 - p && x < g.x1 + p && y > g.y0 - p && y < g.y1 + p;
    };
    const text = pg.frags.filter(
      f => within(f, 2) || (f.s.trim().length <= 24 && within(f, 13) && !/^\s*(fig|figure|table|chart|abb|source)\b/i.test(f.s)),
    );
    const chars = sum(text.map(f => f.s.length));
    if (chars > 700 || text.some(f => f.s.trim().length > 62) || chars > area(g) * 0.0125) continue;
    const b = { x0: g.x0 - 1, y0: g.y0 - 1, x1: g.x1 + 1, y1: g.y1 + 1 };
    for (const f of text) {
      b.x0 = Math.min(b.x0, f.x - 1);
      b.x1 = Math.max(b.x1, f.x + f.w + 1);
      b.y0 = Math.min(b.y0, f.y - f.size * 0.85);
      b.y1 = Math.max(b.y1, f.y + f.size * 0.25);
    }
    b.x0 = Math.max(0, b.x0);
    b.y0 = Math.max(0, b.y0);
    b.x1 = Math.min(pg.w, b.x1);
    b.y1 = Math.min(pg.h, b.y1);
    if (
      pg.frags.some(
        f => !text.includes(f) && f.x < b.x1 && f.x + f.w > b.x0 && f.y - f.size * 0.7 < b.y1 && f.y > b.y0 && f.s.trim().length > 24,
      )
    )
      continue;
    for (let i = taken.length - 1; i >= 0; i--) {
      const q = taken[i];
      if (q.x0 < b.x1 && q.x1 > b.x0 && q.y0 < b.y1 && q.y1 > b.y0) {
        b.x0 = Math.min(b.x0, q.x0);
        b.y0 = Math.min(b.y0, q.y0);
        b.x1 = Math.max(b.x1, q.x1);
        b.y1 = Math.max(b.y1, q.y1);
        taken.splice(i, 1);
      }
    }
    text.forEach(f => {
      f.fig = true;
    });
    found.push({
      ...b,
      crop: true,
      parts: [],
      alt: text
        .sort((p, q) => p.y - q.y || p.x - q.x)
        .map(f => f.s.trim())
        .join(' ')
        .slice(0, 180)
        .replace(/^(?=.*)(.*)$/s, t => ((t.match(/[\p{L}\d]/gu) || []).length > t.length * 0.55 && !/[^\s\p{L}\d]{4,}/u.test(t) ? t : '')),
    });
  }
  return found;
}
/** A decoded PDF picture as a canvas. */
function pdfImageCanvas(o, lib) {
  if (o.bitmap) {
    const c = makeCanvas(o.bitmap.width, o.bitmap.height);
    c.getContext('2d').drawImage(o.bitmap, 0, 0);
    return c;
  }
  if (!o.data || !o.width) return null;
  const { width: w, height: h, data, kind } = o;
  const px = new Uint8ClampedArray(w * h * 4);
  const K = lib.ImageKind;
  if (kind === K.RGBA_32BPP) px.set(data.subarray(0, px.length));
  else if (kind === K.RGB_24BPP)
    for (let i = 0, j = 0; j < px.length; i += 3, j += 4) {
      px[j] = data[i];
      px[j + 1] = data[i + 1];
      px[j + 2] = data[i + 2];
      px[j + 3] = 255;
    }
  else if (kind === K.GRAYSCALE_1BPP) {
    const row = (w + 7) >> 3;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = (data[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
        const j = (y * w + x) * 4;
        px[j] = px[j + 1] = px[j + 2] = v;
        px[j + 3] = 255;
      }
  } else return null;
  const c = makeCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  return c;
}
/** Photographs become JPEG; drawings, screenshots and anything see-through become PNG. */
async function encodePicture(c, max = 0) {
  if (max && Math.max(c.width, c.height) > max) {
    const k = max / Math.max(c.width, c.height);
    const d = makeCanvas(c.width * k, c.height * k);
    const x = d.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, d.width, d.height);
    c = d;
  }
  const s = makeCanvas(Math.min(c.width, 160), Math.min(c.height, 160));
  const x = s.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = false;
  x.drawImage(c, 0, 0, s.width, s.height);
  const d = x.getImageData(0, 0, s.width, s.height).data;
  const seen = new Set();
  let clear = false;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) clear = true;
    seen.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3));
  }
  const photo = !clear && seen.size > 700;
  const mime = photo ? 'image/jpeg' : 'image/png';
  return { bytes: await canvasBytes(c, mime, 0.88), mime };
}

/* ---------- from positions to structure ---------- */

/** Ordinary words that happen to be made of two others, so a line-end hyphen inside them is never real. */
const CLOSED = new Set(
  'something anything nothing everything someone anyone everyone somebody anybody everybody somewhere anywhere everywhere somehow sometimes someday without within into onto upon outside inside beside besides however therefore whereas throughout although another because maybe forever overall underlying understand understanding overcome overview overlap framework network networks software hardware database databases website websites workflow workflows background feedback online offline timeline deadline baseline guideline guidelines headline outline pipeline outcome outcomes income input inputs output outputs update updates updated upgrade download upload keyboard password household households worldwide nationwide likewise otherwise meanwhile moreover furthermore nevertheless nonetheless breakdown breakthrough checklist footnote handbook landscape leadership partnership relationship relationships ownership membership workplace marketplace warehouse stakeholder stakeholders shareholder shareholders herself himself itself myself yourself themselves ourselves today tonight tomorrow yesterday weekend afternoon birthday cannot whatever whenever wherever whichever forward backward upward downward afterward towards between become becomes became before believe notebook textbook spreadsheet spreadsheets worksheet workbook workshop homework teamwork desktop laptop touchscreen screenshot screenshots newsletter newspaper healthcare childhood neighborhood neighbourhood classroom bathroom bedroom firewall gateway highway railway waterproof blueprint fingerprint footprint lifetime runtime realtime setup payback payroll payout breakpoint checkpoint endpoint endpoints viewpoint standpoint grandfather grandmother grandparents'.split(
    ' ',
  ),
);
/** A bullet, number or letter at the start of a line. */
const MARKER =
  /^\s*([•◦▪▫‣⁃●○■□➢❖✓✔✗☐☑☒·∙*]|[-–—](?=\s)|\(?\d{1,3}[.)](?!\d)|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,5}[.)]|\(\d{1,3}\)|\([a-zA-Z]{1,4}\))(?=\s|$)/;
/** The end of a sentence, in Western and East Asian writing. */
const ENDS = /[.!?:;…。！？：；]["'”’»)\]]*\s*$/;
/** The first words of a caption: "Figure 3", "Table 1", "Abb. 2". */
const CAPTION = /^\s*(fig(ure|\.)?|table|tab\.|abb(ildung|\.)?|chart|photo|map|box)\s*\d/i;
/** Pieces of one line as text, with spaces where there are gaps. */
const fragsText = list => {
  let s = '';
  list.forEach((f, i) => {
    const p = list[i - 1];
    if (p && !s.endsWith(' ') && !/^\s/.test(f.s) && gapSpace(p, f)) s += ' ';
    s += f.s;
  });
  return s;
};
/** True when the gap between two pieces is wide enough to be a space. */
const gapSpace = (p, f) => f.sp ?? f.x - (p.x + p.w) > Math.min(p.size, f.size) * 0.14;

/** The size and baseline most of a line's characters are set in. */
function mainType(frags) {
  const n = new Map();
  let top = null;
  for (const f of frags) {
    const k = Math.round(f.size * 4);
    const e = n.get(k) || { n: 0, f, l: 0 };
    e.n += f.s.length;
    if (f.s.length > e.l) {
      e.l = f.s.length;
      e.f = f;
    }
    n.set(k, e);
    if (!top || e.n > top.n) top = e;
  }
  return { size: top.f.size, y: top.f.y };
}

/** Turns one page of positioned text into blocks. build() is the way in; docs/architecture.md describes the steps. */
class PageLayout {
  constructor(pg, doc) {
    this.pg = pg;
    this.doc = doc;
  }

  /** When text switches font for a word or two, a piece can span a gap that other pieces fill: split it there. */
  untangle(frags) {
    const rows = new Map();
    for (const f of frags) {
      const k = Math.round(f.y);
      if (!rows.has(k)) rows.set(k, []);
      rows.get(k).push(f);
    }
    const out = [];
    for (const f of frags) {
      let list = [f];
      if (/\S\s+\S/.test(f.s) && f.w > f.size * 2 && !f.rtl)
        for (const q of [Math.round(f.y) - 1, Math.round(f.y), Math.round(f.y) + 1].flatMap(k => rows.get(k) || []))
          if (q !== f && q.x > f.x + f.size * 0.3 && q.x + q.w < f.x + f.w - f.size * 0.3 && Math.abs(q.y - f.y) < f.size * 0.3)
            list = list.flatMap(g => {
              if (!(q.x > g.x && q.x < g.x + g.w)) return [g];
              const c = this.cut(g, [q.x + q.w / 2]);
              return c.length > 1 ? c.map((z, i) => ({ ...z, sp: !(i && /^[,.;:!?)\]}…]/.test(z.s)) })) : [g];
            });
      out.push(...list);
    }
    return out;
  }

  /** Joins neighbouring pieces on one baseline into runs of text. */
  chunks(frags) {
    frags = this.untangle(frags);
    const out = [];
    const make = f => ({ frags: [f], x0: f.x, x1: f.x + f.w, y: f.y, size: f.size, n: f.s.length });
    const joins = (c, f) => {
      const gap = f.x - c.x1;
      const em = Math.max(c.size, f.size);
      const dy = f.y - c.y;
      // a large heading after a line of small text is in the next column, not a word further on
      const reach = c.n > 20 ? Math.min(c.size, f.size) : em;
      if (gap < -em * 0.6 || gap > reach * (f.sp ? 1 : 0.75)) return false;
      if (Math.abs(dy) <= em * 0.12) return true;
      return gap < em * 0.35 && Math.min(c.size, f.size) < em * 0.86 && dy > -em * 0.7 && dy < em * 0.4; // raised or lowered small text
    };
    const add = (c, f) => {
      c.frags.push(f);
      c.x0 = Math.min(c.x0, f.x);
      c.x1 = Math.max(c.x1, f.x + f.w);
      if (f.size > c.size * 1.16) {
        c.size = f.size;
        c.y = f.y;
      }
      c.n += f.s.length;
    };
    let cur = null;
    for (const f of frags) {
      if (cur && joins(cur, f)) add(cur, f);
      else {
        cur = make(f);
        out.push(cur);
      }
    }
    out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    for (let changed = true, k = 0; changed && k < 4; k++) {
      changed = false;
      for (let i = 0; i < out.length; i++) {
        const a = out[i];
        if (!a) continue;
        for (let j = i + 1; (j < out.length && out[j]?.y - a.y < a.size * 0.9) || (!out[j] && j < out.length); j++) {
          const b = out[j];
          if (!b) continue;
          const [l, r] = a.x0 <= b.x0 ? [a, b] : [b, a];
          const f = { ...r.frags[0], x: r.x0, y: r.y, size: r.size };
          if (joins(l, f)) {
            const big = l.size >= r.size ? l : r;
            const m = { frags: [...l.frags, ...r.frags], x0: l.x0, x1: Math.max(l.x1, r.x1), y: big.y, size: big.size, n: l.n + r.n };
            out[i] = m;
            out[j] = null;
            changed = true;
            break;
          }
        }
      }
      if (changed) for (let i = out.length - 1; i >= 0; i--) if (!out[i]) out.splice(i, 1);
    }
    for (const c of out) {
      if (!c.frags.some(f => f.rtl)) c.frags.sort((a, b) => a.x - b.x);
      Object.assign(c, mainType(c.frags));
      c.y0 = c.y - c.size * 0.78;
      c.y1 = c.y + c.size * 0.22;
      c.text = fragsText(c.frags);
    }
    return out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  }

  /** Runs of text on the same baseline, from top to bottom. Bullets and dotted lines are joined with their text. */
  rows(chunks) {
    const rows = [];
    for (const c of [...chunks].sort((a, b) => a.y - b.y)) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(c.y - r.y) <= Math.min(c.size, r.size) * 0.36) r.cells.push(c);
      else rows.push({ y: c.y, size: c.size, cells: [c] });
    }
    for (const r of rows) {
      r.cells.sort((a, b) => a.x0 - b.x0);
      // a lone bullet or number belongs to the text that follows it
      while (r.cells.length > 1) {
        const a = r.cells[0];
        const b = r.cells[1];
        const t = a.text.trim();
        if (
          ((MARKER.test(t + ' ') && t.length <= 6 && !/^[a-zA-Z]$/.test(t)) || (t === 'o' && a.frags[0].courier)) &&
          b.x0 - a.x1 < Math.max(a.size, b.size) * 4.5
        ) {
          if (t === 'o') a.frags[0].s = '◦';
          b.frags[0].sp = true;
          r.cells.splice(0, 2, this.join([a, b]));
          r.marker = true;
        } else break;
      }
      if (r.cells.length > 1 && /\.{4,}|(\. ){4,}|…{2,}|_{6,}/.test(r.cells.map(c => c.text).join(' '))) {
        for (const c of r.cells.slice(1)) c.frags[0].sp = true;
        r.cells = [this.join(r.cells)];
        r.leader = true;
      }
      r.x0 = r.cells[0].x0;
      r.x1 = Math.max(...r.cells.map(c => c.x1));
      r.y = median(r.cells.map(c => c.y));
      r.size = Math.max(...r.cells.map(c => c.size));
    }
    return rows;
  }
  /** Several runs of one row as one. */
  join(cells) {
    const frags = cells.flatMap(c => c.frags);
    return {
      frags,
      x0: Math.min(...cells.map(c => c.x0)),
      x1: Math.max(...cells.map(c => c.x1)),
      ...mainType(frags),
      y0: Math.min(...cells.map(c => c.y0)),
      y1: Math.max(...cells.map(c => c.y1)),
      n: sum(cells.map(c => c.n)),
      text: fragsText(frags),
    };
  }

  /** Splits text set in columns into regions, in reading order. */
  columns(objs, depth = 0) {
    const text = objs.filter(o => o.frags);
    if (text.length < 8 || depth > 4) return [objs];
    const em = this.doc.body;
    const rows = this.rows(text);
    const cand = [];
    for (const r of rows)
      for (let i = 1; i < r.cells.length; i++) {
        const a = r.cells[i - 1].x1;
        const b = r.cells[i].x0;
        if (b - a >= em * 0.8) cand.push((a + b) / 2);
      }
    // columns whose baselines never line up leave no gaps inside rows, so also try the edges of the text
    const left = text.map(o => o.x0).sort((a, b) => a - b);
    for (let i = 0; i < left.length; i += Math.max(1, left.length >> 5)) cand.push(left[i] - em * 0.5);
    const bins = new Map();
    for (const x of cand) {
      const k = Math.round(x / 5);
      bins.set(k, (bins.get(k) || 0) + 1);
    }
    const X0 = Math.min(...objs.map(o => o.x0));
    const X1 = Math.max(...objs.map(o => o.x1));
    let best = null;
    const known = (this.doc.gaps || []).filter(g => Math.abs(g.w - this.pg.w) < 2);
    const likely = [...bins].sort((a, b) => b[1] - a[1]).slice(0, 14);
    for (const x of [...known.map(g => g.x), ...likely.map(([k]) => k * 5)]) {
      if (x < X0 + (X1 - X0) * 0.1 || x > X1 - (X1 - X0) * 0.1) continue;
      const cross = objs.filter(o => o.x0 < x - 1 && o.x1 > x + 1).sort((a, b) => a.y0 - b.y0);
      const free = objs.filter(o => !(o.x0 < x - 1 && o.x1 > x + 1));
      const cuts = [-Infinity];
      const bands = [];
      for (const c of cross) cuts.push(c.y0, c.y1);
      cuts.push(Infinity);
      const walls = [];
      for (const c of cross) {
        const l = walls[walls.length - 1];
        if (l && c.y0 < l[1] + 1) l[1] = Math.max(l[1], c.y1);
        else walls.push([c.y0, c.y1]);
      }
      const between = this.between(
        free.filter(o => o.x1 <= x + 1),
        free.filter(o => o.x0 >= x - 1),
      );
      let from = -Infinity;
      for (const w of [...walls, [Infinity, Infinity]]) {
        const inB = free.filter(o => !between.has(o) && (o.y0 + o.y1) / 2 > from && (o.y0 + o.y1) / 2 < w[0]);
        if (inB.length) bands.push({ from, to: w[0], l: inB.filter(o => o.x1 <= x + 1), r: inB.filter(o => o.x0 >= x - 1) });
        from = w[1];
      }
      const placed = new Set(bands.flatMap(b => [...b.l, ...b.r]));
      for (const o of free) if (!placed.has(o)) cross.push(o); // beside something that spans the gap
      let score = 0;
      for (const b of bands) {
        const tail = this.tail(b.l, b.r) || this.tail(b.r, b.l);
        if (tail) {
          b.l = b.l.filter(o => o !== tail);
          b.r = b.r.filter(o => o !== tail);
          cross.push(tail);
        }
        b.ok =
          this.isColumns(b.l, b.r) ||
          known.some(g => Math.abs(g.x - x) < 4 && this.isSameColumn(b.l, g.left) && this.isSameColumn(b.r, g.right));
        if (b.ok) score += Math.min(b.l.length, b.r.length) + (b.r.length + b.l.length) * 0.1;
      }
      if (score > (best?.score || 0)) best = { score, x, bands, cross };
    }
    if (!best) return [objs];
    if (!depth) this.gap = best;
    const out = [];
    let single = [];
    const seq = [
      ...best.cross.map(c => ({ y: c.y0, c })),
      ...best.bands.map(b => ({ y: Math.min(...[...b.l, ...b.r].map(o => o.y0)), b })),
    ].sort((a, b) => a.y - b.y);
    for (const s of seq) {
      if (s.c) single.push(s.c);
      else if (!s.b.ok) single.push(...s.b.l, ...s.b.r);
      else {
        if (single.length) {
          out.push(...this.columns(single, depth + 1));
          single = [];
        }
        out.push(...this.columns(s.b.l, depth + 1), ...this.columns(s.b.r, depth + 1));
      }
    }
    if (single.length) out.push(...(single.length < objs.length ? this.columns(single, depth + 1) : [single]));
    return out;
  }
  /** A page number or another small thing standing in the gap between two columns would hide the gap, so it is set aside. */
  between(l, r) {
    const none = new Set();
    const gap = (a, b) => Math.min(...b.map(o => o.x0)) - Math.max(...a.map(o => o.x1));
    const least = this.doc.body * 0.6;
    if (l.length < 6 || r.length < 6 || gap(l, r) >= least) return none;
    const skip = n => Math.max(1, Math.ceil(n * 0.05));
    const end = l.map(o => o.x1).sort((a, b) => b - a)[skip(l.length)];
    const start = r.map(o => o.x0).sort((a, b) => a - b)[skip(r.length)];
    const stray = o => o.x0 >= end - 1 && o.x1 <= start + 1;
    const keep = list => list.filter(o => !stray(o));
    return gap(keep(l), keep(r)) >= least ? new Set([...l, ...r].filter(stray)) : none;
  }
  /** Text that runs around a picture can end in a short line below it, which seems to belong to the caption's column. */
  tail(side, other) {
    const text = side.filter(o => o.frags).sort((a, b) => a.y - b.y);
    const beside = other.filter(o => o.frags).sort((a, b) => a.y - b.y);
    const last = text.at(-1);
    const before = beside.at(-1);
    return text.length > 1 &&
      text.length < 9 &&
      before &&
      CAPTION.test(text[0].text) &&
      last.y > before.y &&
      last.y - before.y < last.size * 2 &&
      /^\p{Ll}/u.test(last.text) &&
      !ENDS.test(before.text)
      ? last
      : null;
  }
  /** Remembers where this page has its columns, for pages where the text alone would not show them. */
  learnColumns() {
    const { pg, doc } = this;
    this.columns(this.chunks(pg.frags.filter(f => !f.gone)).sort((a, b) => a.y0 - b.y0));
    const edge = list => {
      const n = new Map();
      for (const o of list) n.set(Math.round(o.x0), (n.get(Math.round(o.x0)) || 0) + 1);
      return [...n].sort((a, b) => b[1] - a[1])[0][0];
    };
    for (const b of this.gap?.bands || [])
      if (b.ok && Math.min(b.l.length, b.r.length) > 9 && !doc.gaps.some(g => Math.abs(g.x - this.gap.x) < 4))
        doc.gaps.push({ x: this.gap.x, left: edge(b.l), right: edge(b.r), w: pg.w });
  }
  /** Whether these few lines sit where a column of the document sits. */
  isSameColumn(objs, edge) {
    const text = objs.filter(o => o.frags);
    const em = this.doc.body;
    return text.length > 0 && text.every(o => o.x0 > edge - 2) && text.some(o => o.x0 < edge + em * 2) && median(text.map(o => o.n)) >= 20;
  }
  /** Whether the text on both sides of a gap is columns of running text, and not two columns of a table. */
  isColumns(l, r) {
    const lt = l.filter(o => o.frags);
    const rt = r.filter(o => o.frags);
    if (lt.length < 3 || rt.length < 3) return false;
    if (Math.min(...r.map(o => o.x0)) - Math.max(...l.map(o => o.x1)) < this.doc.body * 0.6) return false;
    const L = this.rows(lt);
    const R = this.rows(rt);
    if (L.length < 3 || R.length < 3) return false;
    const small = L.length < R.length ? L : R;
    const big = small === L ? R : L;
    const aligned = small.filter(a => big.some(b => Math.abs(a.y - b.y) < a.size * 0.16)).length / small.length;
    const chars = q => median(q.map(o => sum(o.cells.map(c => c.n))));
    const fill = q => {
      const w = q.map(o => Math.max(...o.cells.map(c => c.x1)) - o.cells[0].x0);
      const m = Math.max(...w);
      return median(w) / m;
    };
    const mono = q => q.filter(o => o.cells.every(c => c.frags.every(f => f.mono))).length > q.length * 0.6;
    if (aligned > 0.5 && (mono(L) || mono(R))) return false;
    const prose = chars(L) >= 20 && chars(R) >= 20 && (aligned < 0.7 || (fill(L) > 0.7 && fill(R) > 0.7));
    const many = Math.min(L.length, R.length) >= 5;
    const bullets =
      L.filter(o => o.marker || MARKER.test(o.cells[0].text)).length > 1 &&
      R.filter(o => o.marker || MARKER.test(o.cells[0].text)).length > 1;
    // The rows of a table start in all its columns at once. When entries on both sides start on their own, these are lists side by side.
    const starts = o => !/^\s*[\p{Ll}(]/u.test(o.cells[0].text);
    const wraps = q => chars(q) >= 12 && q.filter(o => !starts(o)).length > 1;
    const alone = (p, q) => p.some(a => starts(a) && !q.some(b => starts(b) && Math.abs(a.y - b.y) < a.size * 0.16));
    if (aligned < 1 && wraps(L) && wraps(R) && alone(L, R) && alone(R, L)) return true;
    return (
      (prose && (aligned < 0.7 || (chars(L) >= 26 && chars(R) >= 26 && L.length >= 4 && R.length >= 4))) ||
      (aligned < 0.5 && many) ||
      (bullets && aligned < 0.9 && L.length >= 3)
    );
  }

  /** Lines under words are underlines, and lines through words strike them out; neither is a table border. */
  markRules(frags) {
    const { rules } = this.pg;
    if (rules.length > 6000) return;
    for (const r of rules)
      if (!r.v) {
        for (const f of frags) {
          const d = r.at - f.y;
          if (r.a >= f.x - 2.5 && r.z <= f.x + f.w + 2.5 && r.z - r.a > f.w * 0.12 && r.t < f.size * 0.16 + 0.4) {
            if (d > -0.5 && d < f.size * 0.28) {
              r.used = true;
              if (r.z - r.a > f.w * 0.8) f.u = true;
              break;
            }
            if (d < -f.size * 0.15 && d > -f.size * 0.42) {
              r.used = true;
              if (r.z - r.a > f.w * 0.8) f.st = true;
              break;
            }
          }
        }
        if (!r.used) {
          const under = frags.filter(f => r.at - f.y > -0.5 && r.at - f.y < f.size * 0.28 && f.x >= r.a - 2.5 && f.x + f.w <= r.z + 2.5);
          if (
            under.length > 1 &&
            Math.abs(Math.min(...under.map(f => f.x)) - r.a) < 3 &&
            Math.abs(Math.max(...under.map(f => f.x + f.w)) - r.z) < 3 &&
            r.z - r.a < this.pg.w * 0.6
          ) {
            r.used = true;
            under.forEach(f => {
              f.u = true;
            });
          }
        }
      }
  }
  /** Tables drawn with lines. Returns the tables and marks the text they use. */
  ruled(frags) {
    const { rules } = this.pg;
    const T = 2.2;
    const tables = [];
    if (rules.length > 6000) return tables;
    this.markRules(frags);
    const merge = list => {
      const o = [];
      for (const r of list.sort((a, b) => a.at - b.at || a.a - b.a)) {
        const m = o.find(q => Math.abs(q.at - r.at) < 1.6 && r.a <= q.z + 3 && r.z >= q.a - 3);
        if (m) {
          m.a = Math.min(m.a, r.a);
          m.z = Math.max(m.z, r.z);
        } else o.push({ ...r });
      }
      return o;
    };
    const live = rules.filter(r => !r.used);
    const edges = [];
    for (const f of this.pg.fills) {
      const w = f.x1 - f.x0;
      const h = f.y1 - f.y0;
      if (w > 18 && h > 7 && w < this.pg.w * 0.98 && h < this.pg.h * 0.5 && f.color !== '#ffffff') edges.push(f);
    }
    const H = merge(live.filter(r => !r.v)).filter(r => r.z - r.a > 12);
    const V = merge(live.filter(r => r.v)).filter(r => r.z - r.a > 6);
    if (edges.length >= 4 && V.length < 2) {
      const e = [];
      for (const f of edges)
        e.push(
          { v: false, at: f.y0, a: f.x0, z: f.x1 },
          { v: false, at: f.y1, a: f.x0, z: f.x1 },
          { v: true, at: f.x0, a: f.y0, z: f.y1 },
          { v: true, at: f.x1, a: f.y0, z: f.y1 },
        );
      const xs = uniq(e.filter(q => q.v).map(q => Math.round(q.at / 3)));
      if (xs.length >= 3) {
        H.push(...merge(e.filter(q => !q.v)));
        V.push(...merge(e.filter(q => q.v)));
      }
    }
    const all = [...H, ...V];
    const group = all.map((_, i) => i);
    const root = i => (group[i] === i ? i : (group[i] = root(group[i])));
    for (let i = 0; i < H.length; i++)
      for (let j = 0; j < V.length; j++) {
        const h = H[i];
        const v = V[j];
        if (v.at >= h.a - T && v.at <= h.z + T && h.at >= v.a - T && h.at <= v.z + T) group[root(i)] = root(H.length + j);
      }
    const sets = new Map();
    all.forEach((r, i) => {
      const k = root(i);
      if (!sets.has(k)) sets.set(k, []);
      sets.get(k).push(r);
    });
    for (const g of sets.values()) {
      const hs = g.filter(r => !r.v);
      const vs = g.filter(r => r.v);
      if (hs.length < 2 || vs.length < 2) continue;
      const lines = list => {
        const o = [];
        for (const r of list.map(q => q.at).sort((a, b) => a - b)) if (!o.length || r - o[o.length - 1] > 3) o.push(r);
        return o;
      };
      const xs = lines(vs);
      const ys = lines(hs);
      const nc = xs.length - 1;
      const nr = ys.length - 1;
      if (nc < 1 || nr < 1 || nc * nr < 2 || nc > 60 || nr > 400) continue;
      const wall = (list, at, a, z) => {
        let n = 0;
        for (const r of list) if (Math.abs(r.at - at) < 3) n += Math.max(0, Math.min(r.z, z) - Math.max(r.a, a));
        return n > (z - a) * 0.6;
      };
      const X0 = xs[0];
      const X1 = xs[nc];
      const Y0 = ys[0];
      const Y1 = ys[nr];
      const inside = frags.filter(
        f => !f.used && f.x + f.w / 2 > X0 - 1 && f.x + f.w / 2 < X1 + 1 && f.y - f.size * 0.3 > Y0 - 1 && f.y - f.size * 0.3 < Y1 + 1,
      );
      if (!inside.length) continue;
      // open up cells that have no line between them
      const id = Array.from({ length: nr * nc }, (_, i) => i);
      const top = i => (id[i] === i ? i : (id[i] = top(id[i])));
      for (let r = 0; r < nr; r++)
        for (let c = 0; c < nc; c++) {
          if (c < nc - 1 && !wall(vs, xs[c + 1], ys[r], ys[r + 1])) id[top(r * nc + c + 1)] = top(r * nc + c);
          if (r < nr - 1 && !wall(hs, ys[r + 1], xs[c], xs[c + 1])) id[top((r + 1) * nc + c)] = top(r * nc + c);
        }
      const boxes = new Map();
      for (let r = 0; r < nr; r++)
        for (let c = 0; c < nc; c++) {
          const k = top(r * nc + c);
          const b = boxes.get(k) || { r0: r, c0: c, r1: r, c1: c, frags: [] };
          b.r0 = Math.min(b.r0, r);
          b.c0 = Math.min(b.c0, c);
          b.r1 = Math.max(b.r1, r);
          b.c1 = Math.max(b.c1, c);
          boxes.set(k, b);
        }
      if (boxes.size < 2) continue;
      const cells = [...boxes.values()];
      let clash = false;
      const own = new Array(nr * nc).fill(null);
      for (const b of cells)
        for (let r = b.r0; r <= b.r1; r++)
          for (let c = b.c0; c <= b.c1; c++) {
            if (own[r * nc + c]) clash = true;
            own[r * nc + c] = b;
          }
      if (clash) continue;
      if ((nc === 1 && cells.length < 3) || (cells.every(b => b.c0 === 0 && b.c1 === nc - 1) && inside.length < 4)) continue;
      const pieces = inside.flatMap(f => this.cut(f, xs));
      for (const f of pieces) {
        const cx = f.x + f.w / 2;
        const cy = f.y - f.size * 0.3;
        let c = xs.findIndex((x, i) => i < nc && cx >= x && cx < xs[i + 1]);
        let r = ys.findIndex((y, i) => i < nr && cy >= y && cy < ys[i + 1]);
        if (c < 0) c = cx < xs[0] ? 0 : nc - 1;
        if (r < 0) r = cy < ys[0] ? 0 : nr - 1;
        own[r * nc + c].frags.push(f);
      }
      const used = cells.filter(b => b.frags.length).length;
      if (used < 2 || used < cells.length * 0.2) continue;
      // one big cell full of unlined columns is better read by alignment
      if (
        cells.length <= 3 &&
        cells.some(b => b.frags.length > inside.length * 0.8 && this.rows(this.chunks(b.frags)).filter(r => r.cells.length > 1).length > 3)
      )
        continue;
      inside.forEach(f => {
        f.used = true;
      });
      const shade = b => {
        const x = (xs[b.c0] + xs[b.c1 + 1]) / 2;
        const y = (ys[b.r0] + ys[b.r1 + 1]) / 2;
        let hit = null;
        for (const f of this.pg.fills)
          if (x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1 && /^#/.test(f.color) && f.color !== '#ffffff' && f.x1 - f.x0 < this.pg.w * 0.95)
            hit = f.color;
        return hit && luminance(hit) < 0.97 ? hit : null;
      };
      const rows = Array.from({ length: nr }, () => []);
      for (const b of cells.sort((p, q) => p.r0 - q.r0 || p.c0 - q.c0)) {
        const area = { x0: xs[b.c0], x1: xs[b.c1 + 1] };
        const cell = { blocks: this.flow(b.frags, area) };
        const al = this.cellAlign(b.frags, area);
        if (al) cell.align = al;
        if (b.c1 > b.c0) cell.span = b.c1 - b.c0 + 1;
        if (b.r1 > b.r0) cell.rspan = b.r1 - b.r0 + 1;
        const bg = shade(b);
        if (bg) cell.bg = bg;
        cell.bold = b.frags.length > 0 && b.frags.every(f => f.b);
        rows[b.r0].push(cell);
      }
      tables.push({
        x0: X0,
        x1: X1,
        y0: Y0,
        y1: Y1,
        table: this.finish({
          t: 'table',
          head: 0,
          rows: rows.filter(r => r.length),
          align: [],
          widths: xs.slice(1).map((x, i) => x - xs[i]),
        }),
      });
    }
    return tables;
  }
  /** Splits a piece of text where a table line runs through it. */
  cut(f, xs) {
    const x = xs.find(q => q > f.x + f.size * 0.5 && q < f.x + f.w - f.size * 0.5);
    if (x === undefined || !/\s/.test(f.s)) return [f];
    const at = ((x - f.x) / f.w) * f.s.length;
    let best = -1;
    for (let i = 0; i < f.s.length; i++) if (f.s[i] === ' ' && (best < 0 || Math.abs(i - at) < Math.abs(best - at))) best = i;
    if (best <= 0 || Math.abs(best - at) > Math.max(2.5, f.s.length * 0.14)) return [f];
    const k = best / f.s.length;
    const a = { ...f, s: f.s.slice(0, best), w: f.w * k };
    const b = { ...f, s: f.s.slice(best + 1), x: f.x + (f.w * (best + 1)) / f.s.length, w: f.w * (1 - (best + 1) / f.s.length) };
    return [a, ...this.cut(b, xs)];
  }
  /** Whether the text of a cell is centred or on the right. */
  cellAlign(frags, area) {
    if (!frags.length) return null;
    const rows = this.rows(this.chunks(frags));
    const w = area.x1 - area.x0;
    const l = median(rows.map(r => r.x0 - area.x0));
    const r = median(rows.map(q => area.x1 - q.x1));
    if (l > w * 0.12 && r > w * 0.12 && Math.abs(l - r) < Math.max(4, w * 0.07)) return 'center';
    return l > r * 2.2 + 3 && r < w * 0.3 && l > w * 0.15 ? 'right' : null;
  }
  /** Finds the heading rows of a table, by weight or colour, and takes the bold out of them. */
  finish(t) {
    const rows = t.rows;
    if (rows.length > 1 && !t.head) {
      const bold = r => r.every(c => c.bold || !c.blocks.length) && r.some(c => c.bold);
      const bg = r => (r.every(c => c.bg) && uniq(r.map(c => c.bg)).length === 1 ? r[0].bg : null);
      let h = 0;
      while (
        h < Math.min(3, rows.length - 1) &&
        ((bold(rows[h]) && !bold(rows[rows.length - 1])) ||
          (bg(rows[h]) && bg(rows[h]) !== bg(rows[h + 1]) && !(rows.length > 3 && bg(rows[h]) === bg(rows[h + 2]))))
      )
        h++;
      t.head = h;
    }
    if (t.head)
      for (const c of rows.slice(0, t.head).flat())
        eachBlock(c.blocks, b =>
          b.c?.forEach(x => {
            delete x.b;
          }),
        );
    for (const c of rows.flat()) {
      delete c.bold;
      const dark = c.bg && luminance(c.bg) < 0.35;
      if (dark)
        eachBlock(c.blocks, b =>
          b.c?.forEach(x => {
            if (x.t === 'text') x.color = '#ffffff';
          }),
        );
    }
    return t;
  }

  /** Tables with no lines: rows whose text sits in the same columns. */
  aligned(rows) {
    const out = [];
    let i = 0;
    const em = this.doc.body;
    while (i < rows.length) {
      const r0 = rows[i];
      if (r0.obj || r0.cells.length < 2 || r0.leader) {
        out.push(r0);
        i++;
        continue;
      }
      let cols = r0.cells.map(c => [c.x0, c.x1]);
      let j = i + 1;
      let multi = 1;
      const pitch = [];
      const fit = r => {
        const next = cols.map(c => [...c]);
        for (const c of r.cells) {
          const hit = next.filter(k => c.x0 < k[1] + em * 0.25 && c.x1 > k[0] - em * 0.25);
          if (hit.length > 1) return null;
          if (hit.length) {
            hit[0][0] = Math.min(hit[0][0], c.x0);
            hit[0][1] = Math.max(hit[0][1], c.x1);
          } else {
            next.push([c.x0, c.x1]);
            next.sort((a, b) => a[0] - b[0]);
          }
        }
        for (let k = 1; k < next.length; k++) if (next[k][0] < next[k - 1][1] + em * 0.2) return null;
        return next;
      };
      while (j < rows.length) {
        const r = rows[j];
        const gap = r.obj ? 99 : (r.y - rows[j - 1].y) / Math.max(r.size, em * 0.8);
        if (r.obj || r.leader || gap > (r.cells.length > 1 ? 3.6 : 2.1)) break;
        if (r.cells.length < 2 && r.marker) break;
        if (r.cells.length === 1) {
          // one lone cell continues the table only if it stays inside a column and more rows follow
          const more = rows.slice(j + 1, j + 4).some((q, k, a) => q.cells?.length > 1 && a.slice(0, k + 1).every(z => !z.obj));
          const inCol = cols.findIndex(c => r.x0 > c[0] - em * 0.4 && r.x1 < (cols[cols.indexOf(c) + 1]?.[0] ?? Infinity) - em * 0.2);
          if (inCol < 0 || (!more && !(gap < 1.45 && inCol > 0))) break;
          if (r.x1 - r.x0 > (cols[cols.length - 1][1] - cols[0][0]) * 0.72) break;
        }
        const next = fit(r);
        if (!next || next.length > Math.max(cols.length, 2) * 2 + 2) break;
        cols = next;
        if (r.cells.length > 1) multi++;
        pitch.push(r.y - rows[j - 1].y);
        j++;
      }
      const list = rows.slice(i, j);
      while (list.length && list[list.length - 1].cells.length < 2 && !(list[list.length - 1].x0 > cols[0][1])) {
        list.pop();
        j--;
      }
      const nums = list.flatMap(r => r.cells.slice(1)).filter(c => ['num', 'date', 'dmy', 'dash'].includes(classify(c.text).k)).length;
      const total = sum(list.map(r => r.cells.length));
      const boldTop = list[0]?.cells.every(c => c.frags.every(f => f.b)) && !list[1]?.cells.every(c => c.frags.every(f => f.b));
      const long = median(list.flatMap(r => r.cells).map(c => c.n));
      const code = list.filter(r => r.cells.every(c => c.frags.every(f => f.mono))).length > list.length * 0.7 && nums < total * 0.3;
      const good =
        !code &&
        cols.length >= 2 &&
        list.length >= 2 &&
        ((multi >= 3 && (cols.length > 2 || nums > total * 0.12 || long < 30)) ||
          (multi >= 2 && (nums > 0 || boldTop) && cols.length >= 2)) &&
        !(cols.length === 2 && long > 45);
      if (!good) {
        out.push(r0);
        i++;
        continue;
      }
      out.push({
        obj: {
          x0: Math.min(...list.map(r => r.x0)),
          x1: Math.max(...list.map(r => r.x1)),
          y0: list[0].y - list[0].size,
          y1: list[list.length - 1].y,
          table: this.gridFrom(list, cols),
        },
        y: list[0].y,
        size: list[0].size,
        x0: list[0].x0,
        x1: list[0].x1,
        cells: [],
      });
      i = j;
    }
    return out;
  }
  /** Builds a table from rows and the columns their text lines up in. */
  gridFrom(list, cols) {
    const at = c => {
      let b = 0;
      let s = -Infinity;
      cols.forEach((k, i) => {
        const o = Math.min(c.x1, k[1]) - Math.max(c.x0, k[0]);
        if (o > s) {
          s = o;
          b = i;
        }
      });
      return b;
    };
    const gaps = list.slice(1).map((r, i) => r.y - list[i].y);
    const g0 = Math.min(...gaps, Infinity);
    const spread = gaps.some(g => g > g0 * 1.25);
    const rows = [];
    list.forEach((r, i) => {
      const cells = cols.map(() => []);
      r.cells.forEach(c => cells[at(c)].push(c));
      const filled = cells.filter(c => c.length).length;
      const gap = i ? r.y - list[i - 1].y : Infinity;
      const prev = rows[rows.length - 1];
      const numeric = r.cells.some(c => classify(c.text).k === 'num');
      const wrap =
        prev &&
        !cells.every(c => c.length) &&
        !numeric &&
        (cells[0].length === 0
          ? gap < r.size * 1.75 && (!spread || gap < g0 * 1.2)
          : filled === 1 && spread && gap < g0 * 1.12 && prev.count > 1);
      if (wrap) {
        cells.forEach((c, k) => {
          if (c.length) prev.cells[k].push({ br: true, c });
        });
        prev.rows.push(r);
      } else rows.push({ cells: cells.map(c => (c.length ? [{ c }] : [])), count: filled, rows: [r] });
    });
    const align = cols.map((k, i) => {
      const cs = list.flatMap(r => r.cells.filter(c => at(c) === i));
      if (cs.length < 2) return null;
      const sd = v => {
        const m = sum(v) / v.length;
        return Math.sqrt(sum(v.map(x => (x - m) ** 2)) / v.length);
      };
      const l = sd(cs.map(c => c.x0));
      const rr = sd(cs.map(c => c.x1));
      const m = sd(cs.map(c => (c.x0 + c.x1) / 2));
      return rr < 1.5 && l > 3 ? 'right' : m < 1.5 && l > 3 && rr > 3 ? 'center' : null;
    });
    const between = k => {
      const a = rows[k]?.rows[rows[k].rows.length - 1].y;
      const z = rows[k + 1]?.rows[0].y;
      return (
        a !== undefined &&
        z !== undefined &&
        this.pg.rules?.some(r => !r.v && !r.used && r.at > a - 1 && r.at < z && r.a < cols[0][1] && r.z > cols[cols.length - 1][0])
      );
    };
    const top = rows.length > 2 && between(0) && !between(1) ? 1 : 0;
    return this.finish({
      t: 'table',
      head: top,
      align,
      rows: rows.map(r =>
        r.cells.map((parts, k) => {
          const fr = parts.flatMap(p => p.c.flatMap(c => c.frags));
          const c = [];
          parts.forEach((p, q) => {
            if (q) c.push(run(' '));
            p.c.forEach((x, z) => {
              if (z) c.push(run(' '));
              c.push(...this.inline(x.frags));
            });
          });
          const cell = { blocks: c.length ? [para(tidyInlines(c))] : [], bold: fr.length > 0 && fr.every(f => f.b) };
          if (align[k]) cell.align = align[k];
          return cell;
        }),
      ),
    });
  }

  /** The pieces of one line as inline content, with raised and lowered characters. */
  inline(frags) {
    const out = [];
    const big = Math.max(...frags.map(f => f.size));
    const base = frags.find(f => f.size === big)?.y;
    frags.forEach((f, i) => {
      const p = frags[i - 1];
      const m = {};
      if (f.b) m.b = true;
      if (f.i) m.i = true;
      if (f.mono) m.code = true;
      if (f.u && !f.link) m.u = true;
      if (f.st) m.s = true;
      if (f.link) m.link = f.link;
      if (f.size < big * 0.86 && f.s.trim().length <= 14) {
        if (f.y < base - big * 0.12) m.sup = true;
        else if (f.y > base + big * 0.05) m.sub = true;
      }
      const s = f.s;
      if (p && gapSpace(p, f) && !/\s$/.test(p.s) && !/^\s/.test(s)) out.push(run(' '));
      out.push(run(s, m));
    });
    // formulas set their full stops in the slanted font: "1.6" is still one upright number
    out.forEach((r, i) => {
      const a = out[i - 1];
      const b = out[i + 1];
      if (a && b && /^[.,:;]$/.test(r.v) && /\S$/.test(a.v) && !a.i === !b.i && !a.sup === !b.sup && !a.sub === !b.sub) {
        if (a.i) r.i = true;
        else delete r.i;
      }
    });
    return out;
  }

  /** Takes the captions out of rows where running text goes on beside them. They come back as {y, frags}. */
  captions(rows) {
    const em = this.doc.body;
    const found = [];
    const apart = (c, d) => d !== c && d.n > 20 && (d.x1 < c.x0 - em * 0.6 || d.x0 > c.x1 + em * 0.6);
    rows.forEach((r, i) => {
      const hasText = c => q => !!q && Math.abs(q.y - r.y) < r.size * 2.2 && q.cells.some(d => apart(c, d));
      for (const c of [...r.cells]) {
        const text = [r, rows[i - 1], rows[i + 1]].map(hasText(c));
        const open = found.at(-1);
        if (CAPTION.test(c.text) && text.includes(true)) found.push({ y: r.y, frags: [...c.frags], c });
        else if (
          (text[0] || (text[1] && text[2])) &&
          open &&
          r.y > open.c.y &&
          r.y - open.c.y < c.size * 1.6 &&
          c.x0 > open.c.x0 - em * 2 &&
          c.x1 < open.c.x1 + em * 2
        ) {
          open.frags.push(...c.frags);
          open.c = c;
        } else continue;
        r.cells = r.cells.filter(d => d !== c);
      }
    });
    return found;
  }

  /** Text in one column to blocks: paragraphs, list items, tables, pictures. */
  flow(frags, area, objs = []) {
    if (!frags.length && !objs.length) return [];
    let rows = this.rows(this.chunks(frags));
    // pictures and captions with text running on beside them follow that text instead of cutting it in two
    const beside = o =>
      rows.some(r => r.y > o.y0 && r.y - r.size * 0.7 < o.y1 && r.cells.some(c => c.n > 20 && (c.x1 < o.x0 + 2 || c.x0 > o.x1 - 2)));
    const captions = this.captions(rows);
    const later = [...objs.filter(beside).map(o => ({ y: o.y0, o })), ...captions].sort((a, b) => a.y - b.y);
    rows = rows.filter(r => r.cells.length);
    for (const o of objs) if (!later.some(a => a.o === o)) rows.push({ obj: o, y: o.y0 + 1, size: 1, cells: [], x0: o.x0, x1: o.x1 });
    rows.sort((a, b) => a.y - b.y);
    const items = this.aligned(rows);
    const text = items.filter(r => !r.obj);
    const em = this.doc.body;
    // what the lines go around: pictures, and captions with the gap above and a little room below
    const walls = [
      ...objs,
      ...captions.map(({ frags: f }) => {
        const x0 = Math.min(...f.map(q => q.x));
        const x1 = Math.max(...f.map(q => q.x + q.w));
        const y0 = Math.min(...f.map(q => q.y - q.size));
        const above = objs.find(o => o.x0 < x1 && o.x1 > x0 && o.y1 < y0 + em && y0 - o.y1 < em * 3);
        return { x0, x1, y0: above ? above.y1 - 1 : y0, y1: Math.max(...f.map(q => q.y)) + em * 1.6 };
      }),
    ];
    const L = area?.x0 ?? Math.min(...text.map(r => r.x0));
    const R = area?.x1 ?? Math.max(...text.map(r => r.x1), L + 1);
    const lines = items.map(r => {
      if (r.obj) return r;
      const c =
        r.cells.length > 1
          ? this.join(
              r.cells.map((x, i) => {
                if (i) x.frags[0].sp = true;
                return x;
              }),
            )
          : r.cells[0];
      return {
        ...c,
        marker: r.marker,
        leader: r.leader,
        bold: c.frags.every(f => f.b || !/[\p{L}\p{N}]/u.test(f.s)),
        mono: c.frags.every(f => f.mono),
      };
    });
    // usual line spacing here, as a multiple of the type size
    const steps = [];
    for (let i = 1; i < lines.length; i++)
      if (!lines[i].obj && !lines[i - 1].obj && Math.abs(lines[i].size - lines[i - 1].size) < 0.6)
        steps.push((lines[i].y - lines[i - 1].y) / lines[i].size);
    const near = steps.filter(s => s > 0.8 && s < 3).sort((a, b) => a - b);
    const pitch = near.length > 2 ? near[Math.floor(near.length * 0.3)] : 1.25;
    const usual = clamp(pitch, 1, 2.2);
    // where lines end here: the block's own right edge if most of its lines reach it, otherwise the column's
    const edges = new Map();
    const edge = r => {
      if (edges.has(r)) return edges.get(r);
      const i = lines.indexOf(r);
      const same = q => q && !q.obj && Math.abs(q.size - r.size) < 1 && Math.abs(q.x0 - r.x0) < em * 2.6;
      // narrow because of a picture beside it: its right edge is exactly that of the line above or below, or the picture is known
      const wall = walls.find(o => o.x0 > r.x1 - 2 && o.y0 < r.y && o.y1 > r.y - r.size * 0.7);
      const flush =
        r.text.length > 20 &&
        [lines[i - 1], lines[i + 1]].some(q => same(q) && Math.abs(q.x1 - r.x1) < 0.5 && Math.abs(q.y - r.y) < r.size * usual * 1.2);
      if (wall || flush) {
        const near = lines.filter(q => !flush && !q.obj && q.y > wall.y0 && q.y - q.size * 0.7 < wall.y1 && q.x1 < wall.x0 + 2);
        const v = Math.max(r.x1, ...near.map(q => q.x1));
        edges.set(r, v);
        return v;
      }
      let a = i;
      let z = i;
      while (same(lines[a - 1]) && (lines[a].y - lines[a - 1].y) / r.size < usual * 1.6) a--;
      while (same(lines[z + 1]) && (lines[z + 1].y - lines[z].y) / r.size < usual * 1.6) z++;
      const block = lines.slice(a, z + 1);
      const m = Math.max(...block.map(q => q.x1));
      const full = block.filter(q => q.x1 > m - em * 3).length;
      const justified = block.filter(q => q.x1 > m - 0.5).length > 1;
      // an address: short lines that all begin like a line of their own
      const address =
        !area &&
        block.length > 1 &&
        m - r.x0 < (R - L) * 0.5 &&
        block.every(q => q.text.length < 45 && /^\s*[\p{Lu}\d]/u.test(q.text)) &&
        block.some(q => /\S\s+\S|\d/.test(q.text));
      const v = address ? Infinity : block.length >= 3 && (full >= block.length * 0.5 || justified) ? m : Math.max(m, R);
      edges.set(r, v);
      return v;
    };
    const lefts = {};
    for (const l of lines)
      if (!l.obj) {
        const k = Math.round(l.x0 / 2) * 2;
        lefts[k] = (lefts[k] || 0) + 1;
      }
    const left = +(Object.entries(lefts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? L);
    // where lines begin here: further in when a picture stands on the left
    const starts = l => {
      const wall = walls.find(o => o.x1 < l.x0 + 2 && o.y0 < l.y && o.y1 > l.y - l.size * 0.7);
      return wall
        ? Math.min(...lines.filter(q => !q.obj && q.x0 > wall.x1 - 2 && q.y > wall.y0 && q.y - q.size * 0.7 < wall.y1).map(q => q.x0))
        : left;
    };
    const out = [];
    const placed = o =>
      o.table
        ? { ...o.table, box: o }
        : {
            t: 'p',
            c: [o.img],
            pic: true,
            y: o.y0,
            ...(Math.abs((o.x0 + o.x1) / 2 - (L + R) / 2) < 12 && o.x0 - L > 20 ? { align: 'center' } : {}),
          };
    let cur = null;
    const end = () => {
      if (cur) out.push(cur);
      cur = null;
    };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const p = lines[i - 1];
      if (l.obj) {
        end();
        out.push(placed(l.obj));
        continue;
      }
      const mk = MARKER.exec(l.text);
      const heading = l.size >= em * 1.12 || (l.bold && l.text.length < 90);
      let marker = mk?.[1].trim() || null;
      if (marker && !l.text.slice(mk[0].length).trim()) marker = null;
      if (marker && /^\d/.test(marker) && heading && l.size > em * 1.05) marker = null;
      if (marker && /^[-–—*·a-zA-Z(]/.test(marker) && !/^\(?\d/.test(marker)) {
        const w = marker;
        const kin = lines.some(
          (q, k) =>
            k !== i &&
            !q.obj &&
            Math.abs(k - i) < 14 &&
            Math.abs(q.x0 - l.x0) < 3 &&
            MARKER.test(q.text) &&
            (/^[a-zA-Z(]/.test(w) ? /^\s*\(?[a-zA-Z\d]{1,4}[.)]/.test(q.text) : q.text.trim()[0] === w[0]),
        );
        if (!kin) marker = null;
      }
      if (
        marker &&
        cur?.t === 'p' &&
        !cur.li &&
        /^(\d{1,3}[.)]|[a-zA-Z][.)]|[-–—])$/.test(marker) &&
        p &&
        !p.obj &&
        (l.y - p.y) / l.size < usual * 1.1 &&
        p.x1 > edge(p) - em * 2 &&
        Math.abs(l.x0 - p.x0) < 2 &&
        !/[.:;!?]$/.test(p.text.trim())
      )
        marker = null; // "…in figure\n3. " inside running text
      const start = () => {
        end();
        cur = { t: 'p', lines: [l], size: l.size, bold: l.bold, mono: l.mono, x0: l.x0, serif: l.frags[0].serif, y: l.y };
        if (marker) {
          const first = l.frags.findIndex(f => f.s.includes(marker));
          const f = l.frags[first < 0 ? 0 : first];
          const k = f.s.indexOf(marker) + marker.length;
          let tx = l.x0;
          if (f.s.slice(k).trim()) tx = f.x + (f.w * (k + 1)) / f.s.length;
          else tx = l.frags[(first < 0 ? 0 : first) + 1]?.x ?? l.x0;
          cur.li = { marker, x: l.x0, tx };
        }
        if (l.leader) cur.leader = true;
      };
      if (!cur || marker || l.leader || cur.leader || !p || p.obj) {
        start();
        continue;
      }
      const dy = (l.y - p.y) / Math.max(l.size, p.size);
      const right = edge(p);
      const word = UNSPACED.test(l.text.trim()[0]) ? l.size * 2.2 : l.text.trim().split(/\s/)[0].length * l.size * 0.5;
      // a small letter at the start of a line that was not far from full means that the sentence goes on
      const goesOn =
        /^\p{Ll}/u.test(l.text) &&
        !ENDS.test(p.text) &&
        (/\p{L}[-\u2010]$/u.test(p.text) || (p.text.length > 20 && right < Infinity && p.x1 - p.x0 > (right - p.x0) * 0.6));
      const short = p.x1 + word + l.size * 0.3 < right - l.size * 0.4 && !goesOn;
      const startsBold = !!l.frags[0].b;
      const pEndsBold = !!p.frags[p.frags.length - 1].b;
      if (Math.abs(l.size - cur.size) > Math.max(0.8, cur.size * 0.1) || dy > usual * 1.17 + 0.03 || dy < 0.3) {
        start();
        continue;
      }
      if (l.mono && cur.mono) {
        cur.lines.push(l);
        continue;
      }
      if (l.mono !== cur.mono && (l.mono || cur.mono)) {
        start();
        continue;
      }
      if ((cur.bold && !startsBold) || (!cur.bold && l.bold && !pEndsBold)) {
        start();
        continue;
      }
      const centred = Math.abs(l.x0 + l.x1 - (p.x0 + p.x1)) < em && Math.abs(l.x0 - p.x0) > 3;
      if (cur.li) {
        if (l.x0 < cur.li.x - em * 0.3) {
          start();
          continue;
        }
        if (Math.abs(l.x0 - cur.li.tx) < em * 1.2 || (Math.abs(l.x0 - cur.li.x) < 3 && !short)) {
          if (short && l.x0 <= cur.li.x + 2) {
            start();
            continue;
          }
          if (short) l.brk = true;
          cur.lines.push(l);
          continue;
        }
        start();
        continue;
      }
      if (cur.bold && l.bold) {
        if (short && !centred && !/[,;:–-]$/.test(p.text.trim()) && cur.size <= em * 1.1 && /^[\p{Lu}\d]/u.test(l.text.trim())) {
          start();
          continue;
        }
        cur.lines.push(l);
        continue;
      }
      if (centred) {
        if (cur.size <= em * 1.1) l.brk = short;
        cur.lines.push(l);
        continue;
      }
      const here = starts(l);
      const before = p.x0 - starts(p);
      if (l.x0 - here > em * 0.8 && Math.abs(before) < em * 0.6 && l.x0 < here + (R - here) * 0.4) {
        start();
        continue;
      } // first-line indent
      const around = here === left && cur.lines.some(q => starts(q) !== left); // back at the margin below a picture
      if (!around && before - (l.x0 - here) > em * 0.8 && cur.lines.length > 1 && l.x0 <= here + 2) {
        start();
        continue;
      } // hanging indent, new entry
      if (short) {
        const wrapped = cur.lines.some((q, k) => k < cur.lines.length - 1 && q.x1 > right - em * 3);
        if ((wrapped || (cur.lines.length === 1 && p.text.length > 60)) && /[.!?:;…。！？：；)”"]\s*$/.test(p.text)) {
          start();
          continue;
        }
        l.brk = true;
      }
      cur.lines.push(l);
    }
    end();
    const blocks = out.map(b => this.block(b, L, R));
    const top = b => b.y ?? b.box?.y0 ?? 0;
    for (const a of later) {
      const extra = a.o ? [placed(a.o)] : this.flow(a.frags, null);
      for (const b of extra) b.after = a.y;
      const at = blocks.findLastIndex(b => (b.after ?? top(b)) <= a.y) + 1;
      blocks.splice(at, 0, ...extra);
    }
    return this.lists(blocks);
  }
  /** A group of lines as a paragraph, list item or code block. */
  block(b, L, R) {
    if (b.t !== 'p' || !b.lines) return b;
    const em = this.doc.body;
    if (b.mono && !b.li) {
      const x = Math.min(...b.lines.map(l => l.x0));
      const cw = median(b.lines.flatMap(l => l.frags.map(f => f.w / Math.max(1, f.s.length)))) || b.size * 0.6;
      const text = b.lines
        .map((l, i) => {
          const gap = i ? Math.round((l.y - b.lines[i - 1].y) / (b.size * 1.2)) - 1 : 0;
          let s = ' '.repeat(Math.max(0, Math.round((l.x0 - x) / cw)));
          let at = l.x0;
          for (const f of l.frags) {
            const pad = Math.round((f.x - at) / cw);
            if (s.trim() && pad > 0) s += ' '.repeat(pad);
            s += f.s;
            at = f.x + f.w;
          }
          return '\n'.repeat(clamp(gap, 0, 2)) + s;
        })
        .join('\n');
      if (text.length > 24 || b.lines.length > 1) return { t: 'code', lang: '', text };
    }
    const c = [];
    b.lines.forEach((l, i) => {
      let k = this.inline(l.frags);
      if (!i && b.li) {
        let cut = l.text.indexOf(b.li.marker) + b.li.marker.length;
        k = k.filter(x => {
          if (cut <= 0 || x.t !== 'text') return true;
          const n = Math.min(cut, x.v.length);
          x.v = x.v.slice(n);
          cut -= n;
          return x.v.length > 0;
        });
      }
      if (i && l.brk) c.push({ t: 'br' });
      else if (i) this.seam(c, k);
      c.push(...k);
    });
    const o = { t: 'p', c: mendAccents(tidyInlines(c)), size: b.size, bold: b.bold, li: b.li, y: b.y, leader: b.leader, x0: b.x0 };
    if (o.leader)
      o.c.forEach(x => {
        if (x.t === 'text') x.v = x.v.replace(/\s*(\.\s?){4,}\s*|\s*…{2,}\s*/g, ' … ');
      });
    if (!b.li) {
      const mid = (L + R) / 2;
      const off = b.lines.map(l => Math.abs((l.x0 + l.x1) / 2 - mid));
      const w = Math.max(...b.lines.map(l => l.x1 - l.x0));
      if (Math.max(...off) < em * 0.9 && w < (R - L) * 0.86 && Math.min(...b.lines.map(l => l.x0)) - L > em * 1.5) o.align = 'center';
      else if (b.lines.every(l => R - l.x1 < 3 && l.x0 - L > (R - L) * 0.3)) o.align = 'right';
    }
    const z = b.lines[b.lines.length - 1];
    o.last = z.text;
    o.end = z.x1;
    o.nl = b.lines.length;
    return o;
  }
  /** Prepares inline content for the line that follows it: drops the hyphen of a divided word, or adds the space between two words. */
  seam(content, next) {
    const last = content[content.length - 1];
    const first = next[0];
    const texts = last?.t === 'text' && first?.t === 'text';
    if (texts && /[\p{L}\d][-\u2010]$/u.test(last.v) && /^[\p{L}\d]/u.test(first.v)) {
      if (this.softHyphen(last.v, first.v)) last.v = last.v.slice(0, -1);
    } else if (!texts || lineGap(last.v, first.v)) content.push(run(' '));
  }
  /** Whether a hyphen at a line end was only added by typesetting. The rest of the document is the dictionary. */
  softHyphen(a, b) {
    const w = (a.match(/[\p{L}\d]+(?=[-\u2010]$)/u)?.[0] || '').toLowerCase();
    const n = (b.match(/^[\p{L}\d]+/u)?.[0] || '').toLowerCase();
    const { words, vocab } = this.doc;
    if (!/^\p{L}+$/u.test(w) || /^\d/.test(n)) return false;
    if (words.has(`${w}-${n}`)) return false;
    if (vocab?.has(w + n)) return true;
    if (/^\p{Lu}/u.test(b)) return false;
    if (/\p{L}[-\u2010]\p{L}+[-\u2010]$/u.test(a) || /^(self|non|well|ex|quasi|cross|co)$/.test(w)) return false;
    return CLOSED.has(w + n) || !(vocab?.get(w) && vocab?.get(n) && w.length > 2 && n.length > 2);
  }
  /** Nests list items by how far their markers are indented. */
  lists(blocks) {
    const flat = blocks.map(b => {
      if (!b.li) return b;
      const m = b.li.marker;
      const num = /\d/.test(m);
      const letter = !num && /[a-zA-Z]/.test(m);
      const v = m.replace(/[().]/g, '');
      return {
        li: {
          x: b.li.x,
          fmt: num || letter ? 'num' : 'bullet',
          value: num ? +v : letter ? (v.length === 1 ? v.toLowerCase().charCodeAt(0) - 96 : 1) : 0,
          style: letter
            ? `${v === v.toLowerCase() ? 'lower' : 'upper'}-${/^[ivx]+$/i.test(v) && (v.length > 1 || /^i$/i.test(v)) ? 'roman' : 'alpha'}`
            : undefined,
          ...(/[☐□]/.test(m) ? { checked: false } : /[☑☒✓✔]/.test(m) ? { checked: true } : {}),
        },
        block: b,
      };
    });
    let xs = [];
    for (const e of flat) {
      if (!e.li) {
        if (e.t !== 'p' || !e.pic) xs = [];
        continue;
      }
      let k = xs.findIndex(x => Math.abs(x - e.li.x) < this.doc.body * 0.5);
      if (k < 0) {
        while (xs.length && xs[xs.length - 1] > e.li.x) xs.pop();
        xs.push(e.li.x);
        k = xs.length - 1;
      } else xs.length = k + 1;
      e.li.lvl = k;
      if (e.li.style?.endsWith('roman')) e.li.value = 1;
    }
    return nestLevels(flat);
  }

  /** Attaches links and underlines to the text they cover. */
  decorate(frags) {
    for (const f of frags)
      for (const l of this.pg.links) {
        const cx = f.x + f.w / 2;
        const cy = f.y - f.size * 0.3;
        if (cx > l.x0 && cx < l.x1 && cy > l.y0 && cy < l.y1) {
          f.link = l.url;
          break;
        }
      }
    // a link that covers only part of a piece of text
    for (let i = frags.length - 1; i >= 0; i--) {
      const f = frags[i];
      if (f.link || f.s.length < 3) continue;
      const l = this.pg.links.find(q => {
        const cy = f.y - f.size * 0.3;
        return cy > q.y0 && cy < q.y1 && q.x0 > f.x - 1 && q.x1 < f.x + f.w + 1 && q.x1 - q.x0 > 3;
      });
      if (!l) continue;
      const at = x => {
        const k = Math.round(((x - f.x) / f.w) * f.s.length);
        let b = k;
        for (let d = 0; d < 4; d++) {
          if (k - d <= 0 || f.s[k - d - 1] === ' ' || f.s[k - d] === ' ') {
            b = Math.max(0, k - d);
            break;
          }
          if (k + d >= f.s.length || f.s[k + d] === ' ') {
            b = k + d;
            break;
          }
        }
        return b;
      };
      let a = at(l.x0);
      const z = at(l.x1);
      if (f.s[a] === ' ') a++;
      if (z <= a) continue;
      const w = f.w / f.s.length;
      const part = (from, to, extra) => ({ ...f, s: f.s.slice(from, to), x: f.x + w * from, w: w * (to - from), ...extra });
      const bits = [part(0, a), part(a, z, { link: l.url }), part(z, f.s.length)].filter(q => q.s);
      frags.splice(i, 1, ...bits);
    }
    return frags;
  }

  /** The whole page: lined tables first, then columns, then text inside each column. */
  build() {
    const { pg } = this;
    let frags = this.decorate(pg.frags.filter(f => !f.gone));
    const boxes = [...this.ruled(frags), ...pg.images.map(i => ({ ...i }))];
    frags = frags.filter(f => !f.used);
    const chunks = this.chunks(frags);
    const regions = this.columns([...chunks, ...boxes].sort((a, b) => a.y0 - b.y0));
    const out = [];
    const foot = [];
    for (const r of regions) {
      const fr = r.filter(o => o.frags).flatMap(o => o.frags);
      const ob = r.filter(o => !o.frags);
      const b = this.flow(fr, null, ob);
      if (!b.length) continue;
      const small = q =>
        q.t === 'p' &&
        !q.pic &&
        q.size <= this.doc.body * 0.93 &&
        q.y > pg.h * 0.5 &&
        !/^(fig|table|chart|source|note:|exhibit)/i.test(plain(q.c).trim());
      let k = b.length;
      while (k > 0 && small(b[k - 1])) k--;
      if (k && k < b.length) foot.push(...b.splice(k));
      b[0].edge = true;
      out.push(...b);
    }
    foot.forEach(q => {
      q.foot = true;
    });
    return [...out, ...foot];
  }
}

/** Manuscripts and court papers number every line, or every fifth, in the margin. Returns the pieces of text that hold those numbers. */
function marginNumbers(rows) {
  for (const at of [0, -1]) {
    const edge = at ? 'x0' : 'x1';
    const numbers = rows.flatMap(r => {
      const c = r.cells.at(at);
      return /^\s*\d{1,5}\s*$/.test(c.text) ? [{ r, c, v: +c.text }] : [];
    });
    const x = median(numbers.map(f => f.c[edge]));
    const found = numbers.filter(f => Math.abs(f.c[edge] - x) < 2);
    if (found.length < 5) continue;
    const steps = found.slice(1).map((f, i) => f.v - found[i].v);
    const step = median(steps);
    if (step < 1 || steps.filter(s => s === step).length < steps.length * 0.9) continue;
    // the first column of a table also counts up, but only running text has lines that start in the middle of a sentence
    const text = rows
      .filter(r => r.y >= found[0].r.y && r.y <= found.at(-1).r.y)
      .map(r => r.cells.filter(c => !found.some(f => f.c === c)))
      .filter(cells => cells.length);
    const long = median(text.map(cells => sum(cells.map(c => c.n)))) >= 40;
    const whole = text.filter(cells => cells.length === 1).length > text.length * 0.8;
    const goesOn = text.filter(cells => /^\s*\p{Ll}/u.test(cells[0].text)).length > text.length * 0.2;
    if (!(text.length && long && whole && goesOn)) continue;
    const size = median(found.map(f => f.c.size));
    const besideHeading = rows.flatMap(r => {
      // a heading is set larger, so there the number stands too close to the text to be a cell of its own
      const { frags } = r.cells.at(at);
      const f = frags.at(at);
      const stands = Math.abs((at ? f.x : f.x + f.w) - x) < 2 && Math.abs(f.size - size) < 1;
      return frags.length > 1 && stands && /^\s*\d{1,5}\s*$/.test(f.s) ? [f] : [];
    });
    return [...found.flatMap(f => f.c.frags), ...besideHeading];
  }
  return [];
}
/** Repeated page headers, footers, page numbers and line numbers are marked so that they drop out of the text. */
function dropRunningText(pages) {
  const N = pages.length;
  const seen = new Map();
  const key = s => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const nums = [];
  const usual = median(pages.flatMap(pg => pg.frags.filter(f => f.s.trim()).map(f => f.size))) || 10;
  for (const pg of pages) {
    const lay = new PageLayout(pg, { body: 10, words: new Set() });
    const all = lay.rows(lay.chunks(pg.frags));
    for (const f of marginNumbers(all)) f.gone = true;
    for (const r of all) r.cells = r.cells.filter(c => !c.frags.every(f => f.gone));
    const rows = all.filter(r => r.cells.length);
    pg.edge = [];
    rows.forEach((r, i) => {
      const next = rows[i + 1];
      const above = i ? r.y - rows[i - 1].y : Infinity;
      const below = next ? next.y - r.y : Infinity;
      const top = r.y < pg.h * 0.11 || (!i && r.y < pg.h * 0.22 && below > r.size * 1.8);
      const low = r.y > pg.h * 0.89 || (!next && r.y > pg.h * 0.76 && above > r.size * 1.8);
      if (!top && !low) return;
      const t = r.cells
        .map(c => c.text)
        .join('  ')
        .trim();
      if (r.cells.length >= 3 && top && next && next.cells.length >= 3 && below < r.size * 3) return;
      const e = {
        r,
        t,
        k: `${top ? 't' : 'b'}|${key(t)}|${Math.round(r.y / 6)}`,
        extreme: top ? i === 0 : i === rows.length - 1,
        gap: above,
        large: r.size > usual * 1.35,
        pg,
      };
      pg.edge.push(e);
      if (!seen.has(e.k)) seen.set(e.k, []);
      seen.get(e.k).push(e);
      const m = /^[-–—|\s]*(?:page|p\.|seite|página|pagina|str\.)?\s*(\d{1,4})(?:\s*(?:of|\/|von|de|di|sur|\|)\s*\d{1,4})?[-–—|\s]*$/i.exec(
        t,
      );
      const inside = r.cells.length > 1 && e.extreme && [r.cells[0], r.cells.at(-1)].find(c => /^\s*\d{1,4}\s*$/.test(c.text));
      if (m) nums.push({ e, off: +m[1] - pg.n });
      else if (inside) nums.push({ e, off: +inside.text - pg.n });
      else if (/^[-–—\s]*[ivxl]{1,6}[-–—\s]*$/i.test(t) && e.extreme) nums.push({ e, off: 'r' });
    });
  }
  const drop = e =>
    e.r.cells.forEach(c =>
      c.frags.forEach(f => {
        f.gone = true;
      }),
    );
  for (const l of seen.values()) {
    // a large title can stand at the top of two pages without being a running header
    const enough = l[0].large ? Math.max(3, N * 0.5) : N <= 3 ? 2 : Math.max(3, Math.min(N * 0.25, 8));
    if (l.length >= enough) l.forEach(drop);
  }
  const alone = e => e.extreme && e.k.startsWith('b') && e.r.cells.length === 1 && e.gap > e.r.size * 2;
  for (const q of nums)
    if (
      (N === 1 && q.off === 0 && (/page|of|\//i.test(q.e.t) || alone(q.e))) ||
      (N > 1 && nums.filter(z => z.off === q.off).length >= Math.min(2, N))
    )
      drop(q.e);
  for (const pg of pages) {
    // a page that holds nothing else keeps its "Page 3"
    if (pg.frags.every(f => f.gone || !f.s.trim())) for (const f of pg.frags) delete f.gone;
    for (const f of pg.frags) if (f.art) f.gone = true;
  }
}

/** Every page to one document. */
async function docFromPdf(src, { pages: wanted, headers = false, pictures = true, ocr, progress, signal, breaks } = {}) {
  const list = wanted?.length ? wanted : Array.from({ length: src.pages }, (_, i) => i + 1);
  const raw = [];
  const lost = [];
  const reading = sideBySide(Ocr.size);
  for (const [i, n] of list.entries()) {
    signal?.throwIfAborted();
    progress?.('Reading pages', i / list.length);
    let pg;
    try {
      pg = await readPdfPage(src, n, { pictures });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      console.warn(`page ${n}`, e);
      lost.push(n);
      continue;
    }
    const at = raw.push(pg) - 1;
    if (pg.scan && ocr)
      await reading.add(async () => {
        raw[at] = { ...pg, ...(await ocr(n, pg, i, list.length)) };
      });
    await maybeBreathe();
  }
  await reading.end();
  if (!raw.length) throw new UserError('None of the pages in this PDF could be read. The file is damaged.');
  progress?.('Working out the layout', 1);
  if (!headers) dropRunningText(raw);
  const sizes = {};
  const words = new Set();
  const vocab = new Map();
  let serif = 0;
  let total = 0;
  for (const pg of raw)
    for (const f of pg.frags) {
      if (f.gone) continue;
      const k = Math.round(f.size * 2) / 2;
      sizes[k] = (sizes[k] || 0) + f.s.length;
      total += f.s.length;
      if (f.serif) serif += f.s.length;
      for (const w of f.s.match(/\p{L}+-\p{L}+/gu) || []) words.add(w.toLowerCase());
      for (const m of f.s.matchAll(/(?<![\p{L}-])\p{L}{2,}(?![\p{L}-])/gu)) {
        const w = m[0].toLowerCase();
        vocab.set(w, (vocab.get(w) || 0) + 1);
      }
    }
  const notes = {};
  const body = +(Object.entries(sizes).sort((a, b) => b[1] - a[1])[0]?.[0] || 10);
  const D = { body, words, vocab, gaps: [] };
  const blocks = [];
  if (raw.length > 1) for (const pg of raw.slice(0, 20)) new PageLayout(pg, D).learnColumns();
  const landscape = raw.filter(p => p.w > p.h * 1.2).length > raw.length * 0.6;
  for (const pg of raw) {
    const tagged = src.tagged !== false && taggedBlocks(pg, D);
    const b = tagged || new PageLayout(pg, D).build();
    if (b.length) {
      b[0].page = true;
      if (breaks ?? landscape) {
        if (blocks.length) blocks.push({ t: 'page', soft: true });
      }
      blocks.push(...b);
    }
    await maybeBreathe();
  }
  const joined = joinAcross(blocks, D);
  pdfNotes(joined, notes);
  setHeadings(joined, body, await outlineTitles(src));
  const doc = mkDoc(
    joined.filter(b => !b.gone),
    { ...src.meta },
  );
  doc.notes = notes;
  doc.lostPages = lost;
  doc.typo = { serif: serif > total * 0.5, size: body };
  const p0 = raw[0];
  if (p0) doc.page = { w: p0.w, h: p0.h, ...(landscape ? { slide: true } : {}) };
  for (const b of doc.blocks) if (b.t === 'table') delete b.box;
  if (landscape) doc.slides = false;
  return tidyDoc(doc);
}
/** The PDF's own bookmarks: title to level. */
async function outlineTitles(src) {
  const m = new Map();
  try {
    const o = await src.pdf.getOutline();
    const walk = (l, d) =>
      l?.forEach(i => {
        const k = i.title?.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
        if (k && !m.has(k)) m.set(k, d);
        walk(i.items, d + 1);
      });
    walk(o, 1);
  } catch {
    /* no bookmarks */
  }
  return m;
}

/** Small print at the foot of a page that starts with a raised number becomes a real footnote, if the number is used above. */
function pdfNotes(blocks, notes) {
  let from = 0;
  const refs = [];
  const visit = b =>
    b.c?.forEach((x, i) => {
      if (x.t === 'text' && x.sup && /^\s*[\d*†‡§]{1,3}\s*$/.test(x.v)) refs.push({ b, x, i, k: x.v.trim() });
    });
  blocks.forEach((b, i) => {
    if (b.page) from = refs.length;
    if (!b.foot && !(b.t === 'p' && b.c?.[0]?.sup)) {
      eachBlock([b], visit);
      return;
    }
    const f = b.c?.[0];
    let k = f?.t === 'text' && f.sup && /^\s*([\d*†‡§]{1,3})\s*$/.exec(f.v)?.[1];
    if (!k) {
      const m = b.foot && f?.t === 'text' && /^\s*(\d{1,3}|[*†‡§])\.?\s+(?=\S)/.exec(f.v);
      if (m) k = m[1];
    }
    if (!k) return;
    const hit = refs.slice(Math.max(0, from - 4)).find(r => r.k === k && !r.done && r.b !== b);
    if (!hit) return;
    hit.done = true;
    const id = `p${Object.keys(notes).length + 1}`;
    const c = b.c.slice();
    if (f.sup) c.shift();
    else {
      f.v = f.v.replace(/^\s*(\d{1,3}|[*†‡§])\.?\s+/, '');
    }
    notes[id] = [para(tidyInlines(c))];
    hit.b.c[hit.b.c.indexOf(hit.x)] = { t: 'note', id };
    b.gone = true;
  });
}

/** Paragraphs, lists and tables that run over a column or page edge become whole again. */
function joinAcross(blocks, D) {
  const out = [];
  const helper = new PageLayout({}, D);
  let resumed = null;
  /** Appends paragraph b to paragraph l when a sentence runs on from one into the other. */
  const continues = (l, b) => {
    const a = plain(l.c, ' ').trim();
    const z = plain(b.c, ' ').trim();
    // a small letter at the start is a strong sign, a number or a quotation mark a weak one
    const least = /^\p{Ll}/u.test(z) ? 12 : lineGap(a, z) ? 40 : 20;
    if (a.length <= least || ENDS.test(a) || (lineGap(a, z) && !/^[\p{Ll}\d(“"‘']/u.test(z))) return false;
    if (b.c[0]?.code && !l.c.at(-1)?.code) return false;
    helper.seam(l.c, b.c);
    l.c.push(...b.c);
    l.c = tidyInlines(l.c);
    return true;
  };
  const floats = b => b.pic || b.t === 'table' || (b.t === 'p' && CAPTION.test(plain(b.c, ' ')));
  for (const b of blocks) {
    // footnotes at the foot of a page do not interrupt the paragraph they sit under, and neither do pictures and tables between
    let at = out.length - 1;
    while (at >= 0 && out[at].foot && !b.foot) at--;
    if (b.t === 'p' && !b.pic && !b.li && !b.foot && /^\p{Ll}/u.test(plain(b.c, ' ').trim())) {
      let k = at;
      while (k > 0 && (floats(out[k]) || out[k].foot)) k--;
      if (k < at && out[k].t === 'p' && !out[k].leader && Math.abs((b.size || 0) - (out[k].size || 0)) < 0.7 && continues(out[k], b))
        continue;
    }
    const l = out[at];
    if ((b.edge || b.page) && l) {
      if (
        b.t === 'p' &&
        l.t === 'p' &&
        !b.pic &&
        !l.pic &&
        !l.li &&
        !b.li &&
        Math.abs((b.size || 0) - (l.size || 0)) < 0.7 &&
        !!b.bold === !!l.bold &&
        !l.leader &&
        !b.leader &&
        l.align === b.align &&
        continues(l, b)
      )
        continue;
      if (b.t === 'p' && l.t === 'list' && !b.pic && !b.li && !b.leader) {
        let last = l;
        while (last?.t === 'list') last = last.items.at(-1)?.blocks.at(-1);
        if (last?.t === 'p' && !last.pic && Math.abs((b.size || 0) - (last.size || 0)) < 0.7 && continues(last, b)) {
          resumed = l;
          continue;
        }
      }
      if (b.t === 'table' && l.t === 'table' && b.page) {
        const g = tableGrid(l);
        const k = tableGrid(b);
        if (g.cols === k.cols && g.cols > 1) {
          const rows = b.rows.slice();
          const a = JSON.stringify(tableRows({ rows: l.rows.slice(0, Math.max(1, l.head)) }));
          const z = JSON.stringify(tableRows({ rows: rows.slice(0, Math.max(1, l.head)) }));
          const n = Math.max(1, b.head || 0);
          const blank =
            rows.length > n &&
            tableRows({ rows: rows.slice(0, n) })
              .flat()
              .every(x => !String(x ?? '').trim());
          if (a === z) rows.splice(0, Math.max(1, l.head));
          else if (blank) rows.splice(0, n);
          else if (b.head && l.head) {
            out.push(b);
            continue;
          }
          l.rows.push(...rows);
          continue;
        }
      }
    }
    if ((b.edge || b.page || resumed === l) && b.t === 'list' && l?.t === 'list' && b.ordered === l.ordered)
      if (!b.ordered || b.start === (l.start || 1) + l.items.length) {
        l.items.push(...b.items);
        continue;
      }
    resumed = null;
    out.push(b);
  }
  return out;
}

/** Decides which paragraphs are headings from their size, weight and the document's own bookmarks. */
function setHeadings(blocks, body, marks) {
  const cand = [];
  blocks.forEach((b, i) => {
    if (b.t !== 'p' || b.pic || b.leader || !b.c.some(x => x.t === 'text')) return;
    const t = plain(b.c, ' ').trim();
    const size = b.size || body;
    if (!/\p{L}/u.test(t)) return;
    const known = marks.get(t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''));
    if (known && t.length < 200) {
      cand.push({ b, t, size, level: known });
      return;
    }
    if (t.length > 160 || b.c.filter(x => x.t === 'br').length > 2 || /[,;]$/.test(t)) return;
    const next = blocks[i + 1];
    const big = size >= body * 1.13;
    const all =
      b.bold && size >= body * 0.95 && t.length < 100 && !/[.:]$/.test(t) && next && !(next.t === 'p' && next.bold && next.size === b.size);
    const caps = size >= body * 0.98 && isCapsHeading(t) && t.length > 5 && next && next.t !== 'h';
    if (big || all || caps) cand.push({ b, t, size, key: Math.round(size * 2) * 4 + (b.bold ? 2 : 0) + (caps && !big && !all ? -1 : 0) });
  });
  if (blocks.some(b => b.tagged)) {
    // tagged headings are authoritative; only a larger title above them is added
    const top = blocks.slice(0, 4).find(b => b.t === 'h' || (b.t === 'p' && cand.some(c => c.b === b)));
    const first = blocks.find(b => b.tagged);
    if (top && top !== first && top.t === 'p' && (top.size || 0) >= (first.size || 0)) {
      top.t = 'h';
      top.level = 1;
      top.title = true;
      top.c.forEach(x => {
        delete x.b;
        delete x.size;
      });
    }
    return;
  }
  if (cand.length > 6 && cand.length > blocks.filter(b => b.t === 'p').length * 0.62) return;
  const keys = uniq(cand.filter(c => c.key !== undefined).map(c => c.key)).sort((a, b) => b - a);
  const known = cand.filter(c => c.level);
  const off = known.length
    ? Math.max(0, keys.filter(k => k > Math.max(...known.map(c => Math.round(c.size * 2) * 4 + (c.b.bold ? 2 : 0)))).length)
    : 0;
  // names and a date centred under a centred title are not headings, unless their style is used for headings elsewhere
  const under = new Set();
  const title = cand[0];
  if (title && !title.level && title.key === keys[0] && title.b.align === 'center' && blocks.indexOf(title.b) < 3)
    for (let i = blocks.indexOf(title.b) + 1, c; (c = cand.find(q => q.b === blocks[i])); i++) {
      if (c.level || c.b.align !== 'center' || c.b.bold || c.key >= title.key) break;
      under.add(c);
    }
  for (const c of [...under]) if (cand.some(q => q.key === c.key && !under.has(q))) under.delete(c);
  for (const c of under) keys.splice(0, keys.length, ...keys.filter(k => k !== c.key));
  for (const c of cand) {
    if (under.has(c)) continue;
    let lv = c.level ? c.level + Math.min(1, off) : keys.indexOf(c.key) + 1;
    if (!c.level && known.length) {
      const same = known.find(k => Math.abs(k.size - c.size) < 0.3 && !!k.b.bold === !!c.b.bold);
      if (same) lv = same.level + Math.min(1, off);
    }
    c.b.t = 'h';
    c.b.level = clamp(lv, 1, 6);
    for (const x of c.b.c)
      if (x.t === 'text') {
        if (c.b.bold) delete x.b;
        delete x.size;
      }
  }
}

/**
 * Many PDFs carry a hidden outline of their structure ("tags"). When it is
 * complete and sensible it beats guessing from positions, so it is used first.
 * Returns null when the tags are missing or not to be trusted.
 */
function taggedBlocks(pg, D) {
  if (!pg.tree) return null;
  const live = pg.frags.filter(f => !f.gone);
  const all = sum(live.map(f => f.s.length));
  if (all < 20) return null;
  const lay = new PageLayout(pg, D);
  const frags = lay.decorate(live);
  lay.markRules(frags);
  const byId = new Map();
  for (const f of frags)
    if (f.id) {
      if (!byId.has(f.id)) byId.set(f.id, []);
      byId.get(f.id).push(f);
    }
  const used = new Set();
  const count = { p: 0, h: 0, l: 0, t: 0, single: 0 };
  let covered = 0;
  let bad = false;
  const BOX =
    /^(Document|DocumentFragment|Part|Art|Sect|Div|NonStruct|Private|TOC|TOCI|Aside|Index|Root|Story|Article|Section|Body|Page|Slide|Textbox|TextBox|Shape|Group|Diagram|Header|Footer|Content)$/i;
  const SKIP = /^(Artifact|Annot|Form)$/i;
  const isBlock = n =>
    n.role && !/^(Span|Link|Em|Strong|Reference|Quote|BibEntry|Lbl|Sub|Sup|Warichu|Ruby|RB|RT|RP|InlineShape|Annot|Code)$/i.test(n.role);
  const gather = (n, deep) => {
    const o = [];
    const walk = q => {
      for (const c of q.children || []) {
        if (c.type === 'content') {
          const f = byId.get(c.id);
          if (f && !used.has(c.id)) {
            used.add(c.id);
            covered += sum(f.map(x => x.s.length));
            o.push(...f);
          }
        } else if (c.role && !SKIP.test(c.role) && (deep || !isBlock(c))) walk(c);
      }
    };
    walk(n);
    return o;
  };
  // Pieces come in drawing order, which puts words set in a fallback font after the rest of their line.
  const lines = list => {
    const o = [];
    let cur = null;
    const add = (l, f) => {
      l.frags.push(f);
      l.x0 = Math.min(l.x0, f.x);
      l.x1 = Math.max(l.x1, f.x + f.w);
      if (f.size > l.size * 1.16) {
        l.size = f.size;
        l.y = f.y;
      }
    };
    for (const f of list) {
      const big = cur && Math.max(cur.size, f.size);
      if (cur && Math.abs(f.y - cur.y) < big * 0.55 && f.x > cur.x1 - big * 1.2) {
        add(cur, f);
        continue;
      }
      const home = o.findLast(
        l =>
          Math.abs(f.y - l.y) < Math.max(l.size, f.size) * (Math.min(l.size, f.size) < Math.max(l.size, f.size) * 0.86 ? 0.5 : 0.3) &&
          f.x < l.x1 + l.size * 1.5 &&
          f.x + f.w > l.x0 - l.size * 1.5,
      );
      if (home) add(home, f);
      else o.push((cur = { frags: [f], x0: f.x, x1: f.x + f.w, y: f.y, size: f.size }));
    }
    for (const l of o) {
      if (!l.frags.some(f => f.rtl)) l.frags = lay.untangle(l.frags).sort((a, b) => a.x - b.x);
      Object.assign(l, mainType(l.frags));
      l.text = fragsText(l.frags);
      l.bold = l.frags.every(f => f.b || !/[\p{L}\p{N}]/u.test(f.s));
      l.mono = l.frags.every(f => f.mono);
    }
    return o.some((l, i) => i && l.y < o[i - 1].y - 1 && Math.abs(l.x0 - o[i - 1].x0) < l.size) ? o.sort((a, b) => a.y - b.y) : o;
  };
  const X0 = Math.min(...live.map(f => f.x));
  const X1 = Math.max(...live.map(f => f.x + f.w));
  const paragraph = (list, extra = {}) => {
    const ls = lines(list);
    if (!ls.length) return null;
    const right = Math.max(...ls.map(l => l.x1));
    ls.forEach((l, i) => {
      const p = ls[i - 1];
      if (p && ls.length > 1) {
        const w = UNSPACED.test(l.text.trim()[0]) ? l.size * 2.2 : l.text.trim().split(/\s/)[0].length * l.size * 0.5;
        l.brk =
          p.x1 + w + l.size * 0.4 < right - l.size * 0.8 &&
          l.y > p.y &&
          !(Math.abs(l.x0 + l.x1 - (p.x0 + p.x1)) < l.size && Math.abs(l.x0 - p.x0) > 3 && l.size > D.body * 1.1);
      }
    });
    const big = Math.max(...ls.map(l => l.size));
    return lay.block(
      { t: 'p', lines: ls, size: big, bold: ls.every(l => l.bold), mono: ls.every(l => l.mono), x0: ls[0].x0, y: ls[0].y, ...extra },
      X0,
      X1,
    );
  };
  const strip = b => {
    if (b?.c) for (const x of b.c) if (x.t === 'text') delete x.b;
    return b;
  };
  const figure = n => {
    const ids = new Set();
    const walk = q => {
      for (const c of q.children || []) {
        if (c.type === 'content') ids.add(c.id);
        else if (c.role) walk(c);
      }
    };
    walk(n);
    const hit = pg.images.find(i => !i.done && i.ids?.some(q => ids.has(q)));
    if (hit) {
      hit.done = true;
      if (n.alt) hit.img.alt = n.alt;
      return { t: 'p', c: [hit.img], pic: true };
    }
    return null;
  };
  /** Some programs write a nested list as a separate one; its indent shows where it belongs. */
  const attach = (p, b) => {
    const x = b.items[0]?.x;
    const px = p.items[0]?.x;
    const em = D.body;
    if (x === undefined || px === undefined || b.y < p.y) return false;
    const li = p.items[p.items.length - 1];
    const q = li.blocks[li.blocks.length - 1];
    if (x > px + em * 0.4) {
      if (q?.t === 'list' && x > q.items[0].x - em * 0.4) return attach(q, b);
      if (x > px + em * 6) return false;
      li.blocks.push(b);
      return true;
    }
    if (Math.abs(x - px) <= em * 0.4 && !!p.ordered === !!b.ordered && (!b.ordered || b.start === (p.start || 1) + p.items.length)) {
      p.items.push(...b.items);
      return true;
    }
    return false;
  };
  const joinLists = out => {
    const r = [];
    for (const b of out) {
      const p = r[r.length - 1];
      if (b.t === 'list' && p?.t === 'list' && attach(p, b)) continue;
      r.push(b);
    }
    return r;
  };
  const list = n => {
    const items = [];
    let top;
    let ordered = false;
    let start = 1;
    let style;
    for (const li of n.children || []) {
      if (/^L$/i.test(li.role || '')) {
        const s = list(li);
        if (s && items.length) items[items.length - 1].blocks.push(s);
        else if (s) items.push({ blocks: [s] });
        continue;
      }
      if (!/^LI$/i.test(li.role || '')) {
        if (li.role) {
          const q = blocks(li);
          if (q.length) items.push({ blocks: q });
        }
        continue;
      }
      let label = '';
      let x;
      const parts = [];
      for (const c of li.children || []) {
        if (/^Lbl$/i.test(c.role || '')) {
          const g = gather(c, true);
          label = fragsText(g).trim();
          if (g.length) {
            x = Math.min(...g.map(q => q.x));
            top ??= g[0].y;
          }
        } else if (/^L$/i.test(c.role || '')) {
          const s = list(c);
          if (s) parts.push(s);
        } else if (c.role) {
          if (/^LBody$/i.test(c.role) || BOX.test(c.role)) parts.push(...blocks(c, true));
          else parts.push(...blocks({ children: [c] }, true));
        } else parts.push(...blocks({ children: [c] }, true));
      }
      const f = parts.find(b => b?.t === 'p' && b.c?.length);
      if (!label && f) {
        const m = MARKER.exec(plain(f.c));
        if (m) {
          label = m[1].trim();
          let cut = m[0].length;
          f.c = f.c.filter(x => {
            if (cut <= 0 || x.t !== 'text') return true;
            const k = Math.min(cut, x.v.length);
            x.v = x.v.slice(k);
            cut -= k;
            return x.v;
          });
        }
      }
      if (!items.length && label) {
        const m = /^\(?(?:(\d+)|([a-z])|([A-Z])|([ivx]+))[.)]?$/i.exec(label);
        if (m && /[\d.)]/.test(label)) {
          ordered = true;
          start = m[1] ? +m[1] : 1;
          if (!m[1])
            style = /^\(?[a-z]/.test(label)
              ? /^\(?i/.test(label)
                ? 'lower-roman'
                : 'lower-alpha'
              : /^\(?I/.test(label)
                ? 'upper-roman'
                : 'upper-alpha';
        }
      }
      const item = { blocks: joinLists(parts.filter(Boolean)), x: x ?? f?.x0 };
      top ??= f?.y;
      if (/^[☐□]$/.test(label)) item.checked = false;
      else if (/^[☑☒✓✔]$/.test(label)) item.checked = true;
      if (item.blocks.length) items.push(item);
    }
    if (!items.length) return null;
    count.l++;
    return { t: 'list', ordered, y: top, ...(ordered ? { start, ...(style ? { style } : {}) } : {}), items };
  };
  const table = n => {
    const rows = [];
    let headRows = 0;
    let open = true;
    const walk = (q, inHead) => {
      for (const c of q.children || []) {
        if (/^TR$/i.test(c.role || '')) {
          const row = [];
          let th = 0;
          for (const d of c.children || [])
            if (/^T[HD]$/i.test(d.role || '')) {
              const raw = [];
              const ids = q2 => {
                for (const e of q2.children || []) {
                  if (e.type === 'content') raw.push(...(byId.get(e.id) || []));
                  else if (e.role) ids(e);
                }
              };
              ids(d);
              const cell = { blocks: blocks(d), frags: raw };
              if (/H$/i.test(d.role)) th++;
              row.push(cell);
            }
          if (row.length) {
            rows.push(row);
            if (open && (inHead || th === row.length)) headRows++;
            else open = false;
          }
        } else if (/^(THead|TBody|TFoot)$/i.test(c.role || '')) walk(c, /^THead$/i.test(c.role));
        else if (c.role) walk(c, inHead);
      }
    };
    walk(n, false);
    if (!rows.length) return null;
    count.t++;
    const cols = Math.max(...rows.map(r => r.length));
    if (rows.some(r => r.length !== cols)) {
      // PDF.js does not say which cells are merged, but the lines drawn around them do
      const cells = rows.flat();
      const own = new Set(cells.flatMap(c => c.frags));
      const drawn = [...own].length && lay.ruled(frags.filter(f => own.has(f)));
      for (const f of own) delete f.used;
      if (drawn?.length === 1 && drawn[0].table.rows.flat().length === cells.length) {
        const t = drawn[0].table;
        if (headRows && headRows < t.rows.length) t.head = headRows;
        t.rows
          .slice(0, t.head)
          .flat()
          .forEach(c => eachBlock(c.blocks, b => strip(b)));
        return t;
      }
      bad = 'cells';
      return null;
    }
    if (cols === 1) return rows.flatMap(r => r[0].blocks);
    const t = { t: 'table', head: headRows < rows.length ? headRows : 0, rows, align: [] };
    for (let c = 0; c < cols; c++) {
      const ext = rows
        .map(r => r[c].frags)
        .filter(f => f.length)
        .map(f => [Math.min(...f.map(q => q.x)), Math.max(...f.map(q => q.x + q.w))]);
      if (ext.length < 2) continue;
      const sp = k => Math.max(...ext.map(e => e[k])) - Math.min(...ext.map(e => e[k]));
      if (sp(0) > 4 && sp(1) < 2) {
        t.align[c] = 'right';
        rows.forEach(r => {
          r[c].align = 'right';
        });
      } else if (sp(0) > 4 && sp(1) > 4) {
        const mid = ext.map(e => e[0] + e[1]);
        if (Math.max(...mid) - Math.min(...mid) < 3) {
          t.align[c] = 'center';
          rows.forEach(r => {
            r[c].align = 'center';
          });
        }
      }
    }
    rows.flat().forEach(c => {
      delete c.frags;
    });
    if (t.head)
      rows
        .slice(0, t.head)
        .flat()
        .forEach(c => eachBlock(c.blocks, b => strip(b)));
    return t;
  };
  const blocks = (n, item) => {
    const out = [];
    let loose = [];
    const flush = () => {
      const f = [];
      for (const c of loose) f.push(...gather({ children: [c] }, true));
      loose = [];
      if (f.length) {
        const b = paragraph(f);
        if (b) {
          count.p++;
          out.push(b);
        }
      }
    };
    for (const c of n.children || []) {
      if (!c.role) {
        loose.push(c);
        continue;
      }
      const r = c.role;
      if (SKIP.test(r)) continue;
      if (!isBlock(c)) {
        loose.push(c);
        continue;
      }
      flush();
      let m;
      if (/^(Note|FENote)$/i.test(r)) {
        const f = gather(c, true);
        if (f.length) {
          const b = paragraph(f);
          if (b?.c) {
            b.foot = true;
            const t = b.c[0];
            if (t?.t === 'text' && !t.sup) {
              const q = /^\s*(\d{1,3}|[*†‡§])(?=\s|\p{L})/u.exec(t.v);
              if (q) {
                t.v = t.v.slice(q[0].length).trimStart();
                b.c.unshift(run(q[1], { sup: true }));
              }
            }
            count.p++;
            out.push(b);
          }
        }
        continue;
      }
      if ((m = /^H([1-6])?$/i.exec(r)) || /^Title$/i.test(r)) {
        const b = paragraph(gather(c, true));
        if (b?.c) {
          strip(b);
          b.t = 'h';
          b.level = m?.[1] ? +m[1] : m ? 2 : 1;
          if (!m) b.title = true;
          b.tagged = true;
          count.h++;
          out.push(b);
        }
      } else if (/^L$/i.test(r)) {
        const l = list(c);
        if (l) out.push(l);
      } else if (/^Table$/i.test(r)) {
        const t = table(c);
        if (t) out.push(...(Array.isArray(t) ? t : [t]));
      } else if (/^Figure$/i.test(r)) {
        const f = figure(c);
        if (f) out.push(f);
        const txt = gather(c, true);
        if (txt.length) {
          const b = paragraph(txt);
          if (b) out.push(b);
        }
      } else if (/^(BlockQuote)$/i.test(r)) {
        const b = blocks(c);
        if (b.length) out.push({ t: 'quote', blocks: b });
      } else if (BOX.test(r) || (c.children || []).some(q => q.role && isBlock(q) && /^(P|H\d?|L|Table|Sect|Div)$/i.test(q.role))) {
        const b = blocks(c, item);
        if (/^TOCI?$/i.test(r))
          b.forEach(q => {
            q.leader = true;
          });
        out.push(...b);
      } else {
        const b = paragraph(gather(c, true));
        if (b) {
          count.p++;
          if (n === pg.tree || (!item && /^(Document|Sect|Part|Art|Div)$/i.test(n.role || ''))) {
            count.top = (count.top || 0) + 1;
            if (b.nl === 1 && b.end > X1 - (X1 - X0) * 0.15 && /[\p{Ll},]$/u.test(b.last)) count.single++;
          }
          out.push(b);
        }
        for (const q of c.children || [])
          if (/^Figure$/i.test(q.role || '')) {
            const f = figure(q);
            if (f) out.push(f);
          }
      }
    }
    flush();
    return joinLists(out);
  };
  const out = blocks(pg.tree);
  if (globalThis.INTERCHANGE_DEBUG) console.info(`page ${pg.n} tags`, count, `covered ${covered} of ${all} characters`, bad || '');
  if (bad || covered < all * 0.96) return null;
  if (!count.h && !count.l && !count.t && count.p < 3) return null;
  if (count.top > 6 && count.single > count.top * 0.25) return null; // every line tagged as its own paragraph
  // pictures the tags did not mention go in by position
  for (const i of pg.images)
    if (!i.done) {
      const b = { t: 'p', c: [i.img], pic: true };
      let k = out.findIndex(q => q.y !== undefined && q.y > i.y0);
      if (k < 0) k = out.length;
      out.splice(k, 0, b);
    }
  if (out[0]) out[0].edge = true;
  return out;
}
