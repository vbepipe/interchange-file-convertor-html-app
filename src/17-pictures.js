/**
 * @file The pictures of a document, checked once after reading
 *
 * Every writer relies on pictures that a browser can show. This is where the others are turned into such, or set aside with their names.
 * It is also where drawings lose everything that could run.
 */

/** More pixels than any browser can hold. A damaged header can claim them. */
const PIXEL_LIMIT = 2 ** 28;

/** How many shapes a drawing has once every <use> is filled in. A few lines can make a billion. */
function countShapes(root) {
  const sizes = new Map();
  const count = e => {
    if (sizes.has(e)) return sizes.get(e);
    sizes.set(e, 1); // a shape that uses itself is not drawn
    let n = 1;
    for (const child of e.children) n += count(child);
    if (e.localName === 'use') {
      const id = (attr(e, 'href') || '').slice(1);
      const other = id && root.querySelector(`[id="${CSS.escape(id)}"]`);
      if (other) n += count(other);
    }
    sizes.set(e, n);
    return n;
  };
  return count(root);
}

/** An SVG drawing without anything that could run or call a server once somebody opens it by itself. */
function safeSvg(bytes) {
  const text = decodeText(bytes).text;
  const root = parseMarkup(text, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.querySelector('parsererror') || countShapes(root) > 500_000) return null;
  const away = /^(script|iframe|object|embed|link|meta|base|form|video|audio|handler|listener)$/i;
  const outside = /@import[^;]*;?|url\(\s*(['"]?)(?!\1\s*(?:#|data:image\/))[^)]*\)/gi;
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (away.test(e.localName)) {
      e.remove();
      continue;
    }
    if (e.localName === 'style') e.textContent = e.textContent.replace(outside, 'none');
    for (const a of [...e.attributes]) {
      const value = a.value.replace(/[\0-\x20]+/g, '');
      if (/^on/i.test(a.localName)) e.removeAttributeNode(a);
      else if (/^(href|src)$/i.test(a.localName)) {
        // a link may lead to a website, but a picture may not load one
        const good = e.localName === 'a' ? /^(#|https?:|mailto:)/i : /^(#|data:(image|font)\/)/i;
        if (!good.test(value)) e.removeAttributeNode(a);
      } else if (/^(set|animate)$/i.test(e.localName) && /^(to|from|by|values)$/.test(a.localName) && /script:/i.test(value))
        e.removeAttributeNode(a);
      else if (/url\(/i.test(a.value)) a.value = a.value.replace(outside, 'none');
    }
  }
  return utf8(new XMLSerializer().serializeToString(root));
}

/** A picture that every writer can use, or null when it is damaged or of a kind that browsers cannot show. */
async function usablePicture(bytes, mime) {
  if (mime === 'image/heic' || mime === 'image/tiff') {
    const { canvas } = (await openPicture(bytes, mime)).frames[0];
    return encodePicture(canvas, 2200);
  }
  if (!mime || mime === 'image/emf' || mime === 'image/wmf') return null;
  if (mime === 'image/svg+xml') {
    bytes = safeSvg(bytes);
    if (!bytes) return null;
  }
  const s = imageSize(bytes, mime);
  if (s && s.w * s.h > PIXEL_LIMIT) return null;
  const img = await loadImageElement(new Blob([bytes], { type: mime }));
  return img.naturalWidth || mime === 'image/svg+xml' ? { bytes, mime } : null;
}

/** Looks at every picture of a document. Those that cannot be used lose their bytes, and doc.broken lists their names. */
async function checkPictures(doc) {
  const list = docImages(doc).filter(n => n.bytes);
  const checked = new Map();
  const work = sideBySide(4);
  for (const n of list) {
    if (checked.has(n.bytes)) continue;
    checked.set(n.bytes, null);
    await work.add(async () => {
      checked.set(n.bytes, await usablePicture(n.bytes, n.mime).catch(() => null));
    });
  }
  await work.end();
  const broken = new Set();
  for (const n of list) {
    const good = checked.get(n.bytes);
    if (good) {
      if (good.bytes !== n.bytes && !(n.w && n.h)) fitImage(Object.assign(n, good));
      else Object.assign(n, good);
      continue;
    }
    broken.add(n.name || n.alt || 'a picture without a name');
    n.url ||= n.name || '';
    n.broken = true;
    delete n.bytes;
  }
  doc.broken = [...broken];
}
