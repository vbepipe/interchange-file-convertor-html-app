/**
 * @file Writers: pictures
 *
 * Writes JPG, PNG, WebP, BMP, TIFF and icons, and pictures as PDF.
 */

/** A canvas no larger than `max` on its longer side, scaled in halves so that thin lines survive. */
const resized = (c, max) => {
  if (!max || Math.max(c.width, c.height) <= max) return c;
  let src = c;
  const k = max / Math.max(c.width, c.height);
  while (src.width * 0.5 > c.width * k) {
    const h = makeCanvas(src.width / 2, src.height / 2);
    const x = h.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, h.width, h.height);
    src = h;
  }
  const d = makeCanvas(c.width * k, c.height * k);
  const x = d.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, d.width, d.height);
  return d;
};
/** A canvas on a solid background, for formats that cannot be see-through. */
const onPaper = (c, colour = '#ffffff') => {
  const d = makeCanvas(c.width, c.height);
  const x = d.getContext('2d');
  x.fillStyle = colour;
  x.fillRect(0, 0, d.width, d.height);
  x.drawImage(c, 0, 0);
  return d;
};
/** One canvas to the bytes of a picture file. */
async function encodeImage(canvas, kind, { quality = 0.9, max = 0 } = {}) {
  const c = resized(canvas, max);
  switch (kind) {
    case 'png':
      return canvasBytes(c, 'image/png');
    case 'jpg':
      return canvasBytes(onPaper(c), 'image/jpeg', quality);
    case 'webp': {
      if (Math.max(c.width, c.height) > 16383)
        throw new UserError('A WebP picture can have 16,383 pixels on a side at most. Choose a smaller “Longest side”, or PNG or JPG.');
      const b = await canvasBlob(c, 'image/webp', quality);
      if (b.type !== 'image/webp') throw new UserError('This browser cannot save WebP pictures. Choose PNG or JPG.');
      return new Uint8Array(await b.arrayBuffer());
    }
    case 'bmp':
      return bmpBytes(onPaper(c));
    case 'ico':
      return icoBytes(c);
    case 'tiff':
      return tiffBytes([c]);
    default:
      throw new Error(kind);
  }
}
/** A canvas as BMP, 24 bits per pixel. */
function bmpBytes(c) {
  const w = c.width;
  const h = c.height;
  const row = (w * 3 + 3) & ~3;
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const b = new Uint8Array(54 + row * h);
  const v = new DataView(b.buffer);
  b[0] = 0x42;
  b[1] = 0x4d;
  v.setUint32(2, b.length, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, row * h, true);
  v.setInt32(38, 3780, true);
  v.setInt32(42, 3780, true);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * row;
    let i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4) {
      b[o++] = d[i + 2];
      b[o++] = d[i + 1];
      b[o++] = d[i];
    }
  }
  return b;
}
/** A canvas as an icon with every usual size up to 256 pixels. */
async function icoBytes(c) {
  const side = Math.max(c.width, c.height);
  const sizes = [16, 32, 48, 64, 128, 256].filter(s => s <= Math.max(side, 16));
  const parts = [];
  for (const s of sizes) {
    const d = makeCanvas(s, s);
    const x = d.getContext('2d');
    const src = resized(c, s);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, (s - (c.width * s) / side) / 2, (s - (c.height * s) / side) / 2, (c.width * s) / side, (c.height * s) / side);
    parts.push(await canvasBytes(d, 'image/png'));
  }
  const head = new Uint8Array(6 + 16 * sizes.length);
  const v = new DataView(head.buffer);
  v.setUint16(2, 1, true);
  v.setUint16(4, sizes.length, true);
  let at = head.length;
  sizes.forEach((s, i) => {
    const o = 6 + i * 16;
    head[o] = s & 255;
    head[o + 1] = s & 255;
    v.setUint16(o + 4, 1, true);
    v.setUint16(o + 6, 32, true);
    v.setUint32(o + 8, parts[i].length, true);
    v.setUint32(o + 12, at, true);
    at += parts[i].length;
  });
  return concatBytes([head, ...parts]);
}
/** Any number of pictures in one .tiff, losslessly packed. They can come one by one, so that only one has to be in memory. */
async function tiffBytes(list, dpi = 150) {
  const chunks = [new Uint8Array([0x49, 0x49, 0x2a, 0, 0, 0, 0, 0])];
  let pos = 8;
  let link = 4;
  const patch = [];
  const put = b => {
    const at = pos;
    chunks.push(b);
    pos += b.length;
    if (pos & 1) {
      chunks.push(new Uint8Array(1));
      pos++;
    }
    return at;
  };
  for await (const c0 of list) {
    const c = onPaper(c0);
    const w = c.width;
    const h = c.height;
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    const px = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; j < px.length; i += 4, j += 3) {
      px[j] = d[i];
      px[j + 1] = d[i + 1];
      px[j + 2] = d[i + 2];
    }
    for (let y = 0; y < h; y++) for (let x = w * 3 - 1; x >= 3; x--) px[y * w * 3 + x] = (px[y * w * 3 + x] - px[y * w * 3 + x - 3]) & 255;
    const z = fflate.zlibSync(px, { level: 6 });
    const data = put(z);
    const bits = put(new Uint8Array([8, 0, 8, 0, 8, 0]));
    const res = new Uint8Array(8);
    const rv = new DataView(res.buffer);
    rv.setUint32(0, dpi, true);
    rv.setUint32(4, 1, true);
    const rx = put(res);
    const tags = [
      [256, 4, 1, w],
      [257, 4, 1, h],
      [258, 3, 3, bits],
      [259, 3, 1, 8],
      [262, 3, 1, 2],
      [273, 4, 1, data],
      [277, 3, 1, 3],
      [278, 4, 1, h],
      [279, 4, 1, z.length],
      [282, 5, 1, rx],
      [283, 5, 1, rx],
      [296, 3, 1, 2],
      [317, 3, 1, 2],
    ];
    const ifd = new Uint8Array(2 + tags.length * 12 + 4);
    const v = new DataView(ifd.buffer);
    v.setUint16(0, tags.length, true);
    tags.forEach(([t, k, n, val], i) => {
      const o = 2 + i * 12;
      v.setUint16(o, t, true);
      v.setUint16(o + 2, k, true);
      v.setUint32(o + 4, n, true);
      if (k === 3 && n === 1) v.setUint16(o + 8, val, true);
      else v.setUint32(o + 8, val, true);
    });
    const at = put(ifd);
    patch.push([link, at]);
    link = at + 2 + tags.length * 12;
  }
  const out = concatBytes(chunks);
  const v = new DataView(out.buffer);
  for (const [o, at] of patch) v.setUint32(o, at, true);
  return out;
}

/**
 * Pictures as PDF pages, one each. With `words`, the text found by OCR goes
 * behind the picture, so the page can be searched and copied from.
 */
async function picturesToPdf(pages, { page = 'fit', margin = 0, title = '' } = {}) {
  const P = new PdfFile();
  const kids = [];
  const pagesId = P.ref();
  const ghost = new Map();
  const astral = new Map();
  let any = false;
  const fontId = P.ref();
  for (const p of pages) {
    let id;
    let w;
    let h;
    const j = p.bytes && p.mime === 'image/jpeg' && jpegInfo(p.bytes);
    if (j && j.orientation === 1 && j.bits === 8 && (j.comps === 1 || j.comps === 3)) {
      id = P.add(
        `/Type/XObject/Subtype/Image/Width ${j.w}/Height ${j.h}/ColorSpace/${j.comps === 1 ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode`,
        p.bytes,
      );
      w = j.w;
      h = j.h;
    } else {
      const c = p.canvas;
      w = c.width;
      h = c.height;
      const e = await encodePicture(c, 4200);
      if (e.mime === 'image/jpeg') {
        const b = e.bytes;
        const q = jpegInfo(b);
        id = P.add(
          `/Type/XObject/Subtype/Image/Width ${q.w}/Height ${q.h}/ColorSpace/${q.comps === 1 ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode`,
          b,
        );
      } else id = PdfWriter.prototype.canvasImage.call({ pdf: P }, Math.max(w, h) > 4200 ? resized(c, 4200) : c);
    }
    // points: the source page's own size, or the picture at 96 dots per inch capped to a sensible sheet
    let pw = p.w || w * 0.75;
    let ph = p.h || h * 0.75;
    if (page === 'fit') {
      const k = Math.min(1, 1400 / Math.max(pw, ph));
      pw *= k;
      ph *= k;
    }
    let W = pw + margin * 2;
    let H = ph + margin * 2;
    let x = margin;
    let y = margin;
    if (page !== 'fit') {
      [W, H] = pageSizes[page];
      if (w > h) [W, H] = [H, W];
      const k = Math.min((W - margin * 2) / pw, (H - margin * 2) / ph);
      pw *= k;
      ph *= k;
      x = (W - pw) / 2;
      y = (H - ph) / 2;
    }
    let c = `q ${num(pw)} 0 0 ${num(ph)} ${num(x)} ${num(H - y - ph)} cm /Im Do Q`;
    if (p.words?.length) {
      any = true;
      const kx = pw / p.space.w;
      const ky = ph / p.space.h;
      for (const f of p.words) {
        const codes = [...visualOrder(f.s + ' ')].map(ch => {
          let q = ch.codePointAt(0);
          if (q > 0xffff) {
            if (!astral.has(ch)) astral.set(ch, 0xe000 + astral.size);
            q = astral.get(ch);
          }
          ghost.set(q, ch);
          return q.toString(16).padStart(4, '0');
        });
        const size = f.size * ky;
        const n = codes.length - 1;
        c += `\nBT 3 Tr /G ${num(size)} Tf ${num((100 * f.w * kx) / (n * size || 1))} Tz 1 0 0 1 ${num(x + f.x * kx)} ${num(H - y - f.y * ky)} Tm <${codes.join('')}> Tj ET`;
      }
    }
    kids.push(
      P.add(
        `<</Type/Page/Parent ${pagesId} 0 R/MediaBox[0 0 ${num(W)} ${num(H)}]/Resources<</XObject<</Im ${id} 0 R>>/Font<</G ${fontId} 0 R>>>>/Contents ${P.flate('', c)} 0 R>>`,
      ),
    );
    await maybeBreathe();
  }
  const F = new TrueType('sans', (await Packs.bundle('fonts'))('sans.ttf').slice());
  if (!any) ghost.set(32, ' ');
  const g = ghostFont(P, F, ghost);
  P.set(fontId, P.objs[g].body);
  P.set(pagesId, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => `${k} 0 R`).join(' ')}]>>`);
  const root = P.add(`<</Type/Catalog/Pages ${pagesId} 0 R/ViewerPreferences<</DisplayDocTitle true>>>>`);
  const d = new Date();
  return P.finish(
    root,
    P.add(
      `<<${title ? `/Title${pdfStr(title)}` : ''}/Creator(Interchange)/Producer(Interchange)/CreationDate(D:${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z)>>`,
    ),
  );
}
