'use strict';
/**
 * @file Helpers
 *
 * Small helpers that everything else uses, the loader for the packed engines, background workers, ZIP, XML, picture sizes and
 * canvases.
 */

/*
 * How the page is put together. The files in src/ are joined in the order of their numbers and share one scope:
 *
 *   00        helpers, and the loader for the packed engines
 *   10 15     the shared models, and formulas
 *   20 to 34  readers: each returns one of the models
 *   40 to 47  writers: each takes one of the models
 *   60        formats: detection, routes, settings, guidance
 *   70        the interface
 *
 * Because every format is read into a shared model and written from it, one new reader or writer adds a whole row or
 * column of conversions. The engines (PDF.js, SheetJS, Tesseract and others) sit at the end of the page, compressed,
 * and are only unpacked when a conversion needs them. docs/architecture.md has the full picture.
 */

/** Shared UTF-8 encoder. */
const enc = new TextEncoder();
/** Text to UTF-8 bytes. */
const utf8 = s => enc.encode(s);

/** An error whose message is written for the person using the page. */
class UserError extends Error {
  constructor(msg, code) {
    super(msg);
    this.name = 'UserError';
    this.code = code;
  }
}

/** Gives an error that the browser raised a wording that helps: files nested without end, and files that are too large. */
const explained = e =>
  /call stack|too much recursion/i.test(e?.message || '')
    ? new UserError(
        'This file is nested thousands of levels deep, which no real document is. It is probably damaged, so it cannot be converted.',
      )
    : /out of memory|allocation|Invalid (array|string) length/i.test(e?.message || '') && !(e instanceof UserError)
      ? new UserError('This file is too large for the memory this browser has. Try some of its pages, or a computer with more memory.')
      : e;

/** The characters that must be escaped in HTML and XML text. */
const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes text for HTML, attribute values included. */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => HTML_ESC[c]);

/** Undoes percent-encoding in an address or path. Text that is not valid percent-encoding, such as "100%", stays as it is. */
const decodeUri = s => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** True for addresses that would run code when followed. Browsers ignore white space and control characters inside them, so these are ignored here too. */
const unsafeLink = u => /^(javascript|vbscript|data):/i.test(String(u).replace(/[\x00-\x20\x7f-\x9f\u200b\ufeff]+/g, ''));

/** Removes characters that XML 1.0 forbids, including halves of surrogate pairs. */
const xmlSafe = s =>
  String(s ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd');
/** Escapes text for XML and drops characters that XML cannot hold. */
const xesc = s => xmlSafe(s).replace(/[&<>"]/g, c => HTML_ESC[c]);

/** Keeps a number between two limits. */
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
/** Adds up a list of numbers. */
const sum = a => a.reduce((x, y) => x + y, 0);
/** The largest value in a list of any length. Math.max(...list) fails beyond about 100,000 items. */
const most = (list, of = x => x, least = 0) => {
  let m = least;
  for (const x of list) {
    const v = of(x);
    if (v > m) m = v;
  }
  return m;
};
/** Adds all items of one list to another. list.push(...items) fails with very long lists, beyond about 100,000 items in Chrome. */
const append = (list, items) => {
  for (const x of items) list.push(x);
};
/** The list without repeats, in its first order. */
const uniq = a => [...new Set(a)];
/** True for plain objects: not null, arrays or dates. */
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
/** Sets a property on a plain object even when its name has a special meaning, such as __proto__. */
const setOwn = (o, k, v) => {
  if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true });
  else o[k] = v;
};
/** A number with at least two digits, for times. */
const pad2 = n => String(n).padStart(2, '0');
/** The middle value of a list, or 0 when it is empty. */
const median = a => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** A count with its noun: "1 page", "1,200 rows". */
const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many || one + 's'}`;
/** A list in words: "tables, links and pictures". */
const listed = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');

/** Gives the browser a chance to paint between heavy steps. */
const breathe = (() => {
  const channel = new MessageChannel();
  const queue = [];
  channel.port1.onmessage = () => queue.shift()?.();
  return () =>
    new Promise(r => {
      queue.push(r);
      channel.port2.postMessage(0);
    });
})();
/** When the page last had a chance to paint (see maybeBreathe). */
let lastBreath = 0;
/** Calls breathe() at most every 40 ms, so that it can sit inside tight loops. */
const maybeBreathe = async () => {
  const t = performance.now();
  if (t - lastBreath > 40) {
    lastBreath = t;
    await breathe();
    lastBreath = performance.now();
  }
};

/** Waits for a number of milliseconds. */
const sleep = ms => new Promise(done => setTimeout(done, ms));
/** Work that can be left at any time: rejects as soon as the signal says so, even while an engine is stuck on a damaged file. */
const untilStopped = (work, signal) =>
  new Promise((ok, no) => {
    const stop = () => no(new DOMException('Stopped', 'AbortError'));
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(ok, no);
  });

/** Runs work side by side, at most `limit` pieces at once. add() waits for a free place, end() for everything. Either one throws when a piece has failed. */
function sideBySide(limit) {
  const busy = new Set();
  let failed = null;
  const check = () => {
    if (failed) throw failed.error;
  };
  return {
    async add(work) {
      while (busy.size >= limit && !failed) await Promise.race(busy);
      check();
      const job = work()
        .catch(error => {
          failed ||= { error };
        })
        .finally(() => busy.delete(job));
      busy.add(job);
    },
    async end() {
      await Promise.all(busy);
      check();
    },
  };
}

/** A size in words, in decimal units: "9.6 KB". */
const fileSize = n =>
  n < 1000 ? `${n} B` : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
/** Splits "report.v2.pdf" into its base name and its extension in lower case. */
const splitName = name => {
  const m = /^(.*?)(\.[A-Za-z0-9_]{1,9})?$/s.exec(name);
  return { base: m[1] || name, ext: (m[2] || '').slice(1).toLowerCase() };
};
/**
 * A file name that every operating system accepts. Signs that turn the direction of writing go too: they can make a program look like a
 * document.
 */
const safeName = s =>
  String(s)
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\x7f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .slice(0, 120)
    .replace(/[. ]+$/, '')
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)$/i, '$1_') || 'file';
/** An identifier for headings and anchors: "Costs & fees" becomes "costs-fees". */
const slug = s =>
  String(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
/** Makes names unique inside one set: "a.csv", "a 2.csv"... */
const namer = () => {
  const used = new Set();
  return (base, ext = '') => {
    let n = base + ext;
    let i = 2;
    while (used.has(n.toLowerCase())) n = `${base} ${i++}${ext}`;
    used.add(n.toLowerCase());
    return n;
  };
};

/** Base64 text to bytes. Accepts line breaks, missing padding and the URL-safe alphabet. */
function b64ToBytes(b64) {
  const clean = b64
    .replace(/[^A-Za-z0-9+/_-]/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const bin = atob(clean + '==='.slice((clean.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/** Bytes to base64 text. */
function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** Bytes as a data: address, for pictures inside HTML. */
const dataUri = (bytes, mime) => `data:${mime};base64,${bytesToB64(bytes)}`;
/** Bytes to a string, one character per byte. Used to look for signatures in binary files. */
const latin1 = (bytes, a = 0, b = bytes.length) => {
  let s = '';
  for (let i = a; i < b; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(b, i + 0x8000)));
  return s;
};
/** Joins several byte arrays. */
const concatBytes = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
/** A quick fingerprint used to notice the same picture twice. Not for security. */
const hash32 = bytes => {
  let h = 2166136261;
  const step = Math.max(1, bytes.length >> 14);
  for (let i = 0; i < bytes.length; i += step) h = Math.imul(h ^ bytes[i], 16777619);
  return (h >>> 0).toString(36) + bytes.length.toString(36);
};

/** Text from bytes: honours byte-order marks, then UTF-8, then falls back to the Windows Western code page. */
function decodeText(bytes, forced) {
  if (forced && forced !== 'auto') return { text: new TextDecoder(forced).decode(bytes).replace(/^\ufeff/, ''), encoding: forced };
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return { text: new TextDecoder().decode(bytes.subarray(3)), encoding: 'utf-8' };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
  // UTF-16 without a mark: every other byte of plain text is zero
  const n = Math.min(bytes.length, 2000);
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i++) if (!bytes[i]) i & 1 ? odd++ : even++;
  if (n > 8 && odd > n * 0.35 && even < n * 0.05) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'utf-16le' };
  if (n > 8 && even > n * 0.35 && odd < n * 0.05) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'utf-16be' };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

/* ---------- packed engines ---------- */

/**
 * Where the engines lie when they are not in the page: {id: [address, checksum]}. Only the edition for web servers has this, and the
 * build fills it in (scripts/site.mjs). In the page that is one file it stays null.
 */
const PARTS = null;
/** Fetches one engine from beside the page. The checksum makes sure that it is the one this page was built with. */
async function fetchPart(id) {
  const [address, integrity] = PARTS[id];
  let answer;
  try {
    answer = await fetch(new URL(address, document.baseURI), { integrity, credentials: 'omit' });
  } catch {
    throw new UserError(
      navigator.onLine === false
        ? 'This conversion needs a part of the page that is not on your device yet. Connect to the internet once, and try again.'
        : 'A part that this conversion needs could not be loaded. Check your connection, reload the page, and try again.',
    );
  }
  if (!answer.ok) throw new UserError('The page has been updated since you opened it. Reload it, and try again.');
  return new Uint8Array(await answer.arrayBuffer());
}
/** Loader for the engines, which sit in the page as compressed text (see docs/architecture.md). Each is unpacked once, when it is first needed. */
const Packs = (() => {
  const cache = new Map();
  const urls = new Map();
  const scripts = new Map();
  const domReady = new Promise(r => (document.readyState === 'loading' ? addEventListener('DOMContentLoaded', r, { once: true }) : r()));
  const once = (map, key, make) => {
    if (!map.has(key))
      map.set(
        key,
        make().catch(e => {
          map.delete(key);
          throw e;
        }),
      );
    return map.get(key);
  };

  /** The compressed bytes of an engine that lies in the page. */
  async function findPart(id) {
    let node = document.getElementById('pk-' + id);
    // While the page is still arriving, a later sibling proves this block is complete.
    if (!node || !node.nextElementSibling) {
      await domReady;
      node = document.getElementById('pk-' + id);
    }
    if (!node) throw new UserError(`This copy of the page is missing a part it needs (${id}). Reload it, or download the file again.`);
    const b64 = node.textContent.trim();
    return Uint8Array.fromBase64 ? Uint8Array.fromBase64(b64) : b64ToBytes(b64);
  }
  async function unpack(id) {
    const packed = PARTS ? await fetchPart(id) : await findPart(id);
    if (typeof DecompressionStream === 'function') {
      try {
        return new Uint8Array(
          await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
        );
      } catch {
        /* fall through */
      }
    }
    return fflate.inflateSync(packed);
  }
  /** Reads a bundle of named files: a length, a JSON index, then the bytes. */
  function openBundle(bytes) {
    const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
    const index = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)));
    const base = 4 + n;
    return name => (index[name] ? bytes.subarray(base + index[name][0], base + index[name][0] + index[name][1]) : null);
  }
  const api = {
    fresh: unpack,
    bytes: id => once(cache, id, () => unpack(id)),
    bundle: id => once(cache, 'bundle:' + id, async () => openBundle(await unpack(id))),
    url: (id, mime = 'text/javascript') => once(urls, id, async () => URL.createObjectURL(new Blob([await unpack(id)], { type: mime }))),
    /** Runs a classic script once and resolves when its global is there. */
    script: id =>
      once(scripts, id, async () => {
        const src = await api.url(id);
        await new Promise((ok, fail) => {
          const s = document.createElement('script');
          s.src = src;
          s.onload = ok;
          s.onerror = () => fail(new Error('Could not start ' + id));
          document.head.append(s);
        });
      }),
    module: id => once(scripts, 'mod:' + id, async () => import(await api.url(id))),
  };
  return api;
})();

/** How long a library may take to read a file, in milliseconds: generous even on a phone, but not endless. */
const patienceFor = bytes => 30_000 + bytes.length / 50;

/** What runs inside every background worker: it waits for the WebAssembly, then answers calls. It sees nothing of the page. */
function workerMain(glue) {
  let give;
  const api = new Promise(done => {
    give = done;
  }).then(glue);
  onmessage = async ({ data }) => {
    if (data.wasm) {
      give(data.wasm);
      return;
    }
    const { id, name, args } = data;
    try {
      const result = await (await api)[name](...args, progress => postMessage({ id, progress }));
      // a method hands over large buffers instead of copying them by returning {__transfer, value}
      const moved = result?.__transfer;
      postMessage({ id, ok: true, value: moved ? result.value : result }, moved || []);
    } catch (e) {
      postMessage({ id, ok: false, message: String(e?.message || e) });
    }
  };
}
/**
 * A background worker made from a function in this file plus some packed scripts.
 * `glue` runs inside the worker and returns an object of async methods;
 * the returned proxy calls them by name: `await w.call('read', bytes)`.
 */
function makeWorker(packIds, glue, wasmIds = []) {
  let ready = null;
  let worker = null;
  let seq = 0;
  let url = '';
  const waiting = new Map();
  const start = () =>
    (ready ||= (async () => {
      // Opened from disk, a browser lets a worker load nothing more, not even from this page.
      // So the worker is one script with its libraries inside, and WebAssembly arrives as a message.
      if (!url) {
        const parts = [';'];
        for (const id of packIds) parts.push(await Packs.fresh(id), '\n;\n');
        url = URL.createObjectURL(new Blob([...parts, `(${workerMain})(${glue});`], { type: 'text/javascript' }));
      }
      const wasm = {};
      for (const id of wasmIds) wasm[id] = (await Packs.fresh(id)).buffer;
      worker = new Worker(url);
      worker.onmessage = e => {
        const w = waiting.get(e.data.id);
        if (!w) return;
        if ('progress' in e.data) {
          w.progress?.(e.data.progress);
          return;
        }
        waiting.delete(e.data.id);
        e.data.ok ? w.ok(e.data.value) : w.fail(new Error(e.data.message));
      };
      worker.postMessage({ wasm }, Object.values(wasm));
      worker.onerror = e => {
        for (const w of waiting.values()) w.fail(new Error(e.message || 'The background worker stopped'));
        waiting.clear();
        api.stop();
      };
    })().catch(e => {
      ready = null;
      throw e;
    }));
  const api = {
    /** `patience` is how many milliseconds an answer may take. After that the worker is ended and the person gets an explanation. */
    async call(name, args = [], { transfer = [], progress, signal, patience = 0 } = {}) {
      await start();
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const id = ++seq;
      let clock = 0;
      return new Promise((ok, fail) => {
        waiting.set(id, { ok, fail, progress });
        if (patience)
          clock = setTimeout(() => {
            if (!waiting.delete(id)) return;
            fail(new UserError('Reading this file takes far longer than its size explains, so the page stopped. It is probably damaged.'));
            api.stop();
          }, patience);
        signal?.addEventListener(
          'abort',
          () => {
            if (waiting.delete(id)) {
              fail(new DOMException('Stopped', 'AbortError'));
              api.stop();
            }
          },
          { once: true },
        );
        worker.postMessage({ id, name, args }, transfer);
      }).finally(() => clearTimeout(clock));
    },
    stop() {
      worker?.terminate();
      worker = null;
      ready = null;
      for (const w of waiting.values()) w.fail(new DOMException('Stopped', 'AbortError'));
      waiting.clear();
    },
  };
  return api;
}

/* ---------- zip ---------- */

/** File types that are compressed already, so zipping them again would only cost time. */
const STORED = /\.(png|jpe?g|gif|webp|zip|docx|xlsx|pptx|odt|ods|epub|pdf|parquet|heic|avif)$/i;
/** files: {path: string|Uint8Array}. Entries keep their order; already-compressed media are stored. */
function zipFiles(files, { storeFirst } = {}) {
  const input = {};
  for (const [path, data] of Object.entries(files)) {
    const bytes = typeof data === 'string' ? utf8(data) : data;
    input[path] = [bytes, { level: path === storeFirst || STORED.test(path) ? 0 : 6, mtime: new Date() }];
  }
  return fflate.zipSync(input);
}
/** The most an archive may unpack to. Larger ones would crash the tab. */
const UNPACK_LIMIT = 2e9;
/** The message for an archive that is over the limit. */
const tooLarge = () => new UserError('This file unpacks to more than 2 GB, which is more than a browser tab can hold.');
/**
 * Whether something unpacks to a suspicious size. Real documents shrink to a tenth or a fiftieth. Shrinking to less than a three hundredth
 * and still being large is only reached by files that are made to fill the memory.
 */
const isBomb = (packedSize, size) => size > 5e7 && size > packedSize * 300;
/** The message for such a file. */
const bomb = () => new UserError('This file unpacks to a size that no real document has. It is damaged, or made to fill the memory.');
/** Looks at what a ZIP says it holds, without unpacking it. For libraries that unpack by themselves. */
function checkArchive(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) unzip(bytes, false);
}
/** Opens a ZIP, or an Office file, which is a ZIP too: {path: bytes}. With `keep` false it only checks the sizes. */
function unzip(bytes, keep = true) {
  let total = 0;
  try {
    return fflate.unzipSync(bytes, {
      filter: f => {
        total += f.originalSize;
        if (total > UNPACK_LIMIT) throw tooLarge();
        if (isBomb(f.size, f.originalSize)) throw bomb();
        return keep;
      },
    });
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('This file is damaged or incomplete, so its contents could not be unpacked.');
  }
}
/** Opens a .gz file, which holds one file. */
function gunzip(bytes) {
  const n = bytes.length;
  const size = n > 18 ? new DataView(bytes.buffer, bytes.byteOffset + n - 4, 4).getUint32(0, true) : 0;
  if (size > UNPACK_LIMIT) throw tooLarge();
  if (isBomb(n, size)) throw bomb();
  try {
    return fflate.gunzipSync(bytes);
  } catch {
    throw new UserError('This file is damaged or incomplete, so its contents could not be unpacked.');
  }
}
/** How deep the braces of a style sheet are nested. */
function deepest(css) {
  let now = 0;
  let most = 0;
  for (const c of css) {
    if (c === '{') most = Math.max(most, ++now);
    else if (c === '}') now = Math.max(0, now - 1);
  }
  return most;
}
/** Style sheets nested thousands of blocks deep crash the tab in Chromium, even when nothing is shown. Empties such sheets. */
const tameStyles = text =>
  /<style/i.test(text) && deepest(text) > 500
    ? text.replace(/(<style[^>]*>)([\s\S]*?)(<\/style|$)/gi, (all, start, css, end) => (deepest(css) > 500 ? start + end : all))
    : text;
/** Parses markup from a file. Nothing in it runs, loads or is shown. */
const parseMarkup = (text, type) => new DOMParser().parseFromString(tameStyles(text), type);

/** Reads XML. Stray ampersands, the most common mistake in hand-made files, are repaired. */
const parseXml = text => {
  if (typeof text !== 'string') text = decodeText(text).text;
  const parse = t => {
    const d = parseMarkup(t, 'application/xml');
    return [d, d.getElementsByTagName('parsererror')[0]];
  };
  let [d, err] = parse(text);
  if (err && /&(?!#?\w+;)/.test(text)) {
    const again = parse(text.replace(/&(?!#?\w+;)/g, '&amp;'));
    if (!again[1]) [d, err] = again;
  }
  if (err) {
    const line = /line (\d+)/.exec(err.textContent)?.[1];
    const e = new UserError(`This file is not valid XML${line ? `: see line ${line}` : ''}. It may be damaged or incomplete.`);
    e.xml = true;
    throw e;
  }
  return d;
};
/** Takes out of parsed markup what could act once it stands in the page: event handlers and links. */
const harmless = root => {
  for (const e of [root, ...root.querySelectorAll('*')])
    for (const { name } of [...e.attributes]) if (/^on|href$/i.test(name)) e.removeAttribute(name);
  return root;
};
/** Child elements by local name, ignoring namespace prefixes. */
const kids = (node, name) => {
  const out = [];
  for (let n = node?.firstElementChild; n; n = n.nextElementSibling) if (!name || n.localName === name) out.push(n);
  return out;
};
/** The first child element with a local name, or null. */
const kid = (node, name) => {
  for (let n = node?.firstElementChild; n; n = n.nextElementSibling) if (n.localName === name) return n;
  return null;
};
/** An attribute by local name, ignoring its namespace prefix, or null. */
const attr = (node, name) => {
  if (!node) return null;
  for (const a of node.attributes) if (a.localName === name) return a.value;
  return null;
};

/* ---------- pictures ---------- */

/** File extension to picture type. */
const IMG_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  ico: 'image/x-icon',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  emf: 'image/emf',
  wmf: 'image/wmf',
};
/** Picture type to file extension. */
const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/x-icon': 'ico',
  'image/tiff': 'tif',
  'image/emf': 'emf',
  'image/wmf': 'wmf',
};
/** The picture type told by the first bytes, or null. */
function sniffImage(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)) return 'image/tiff';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = latin1(b, 8, 12);
    return /avif|avis/.test(brand) ? 'image/avif' : 'image/heic';
  }
  const head = latin1(b, 0, Math.min(b.length, 400));
  if (/<svg[\s>]/i.test(head)) return 'image/svg+xml';
  if (b[0] === 1 && b[1] === 0 && latin1(b, 40, 44) === ' EMF') return 'image/emf';
  if (b[0] === 0xd7 && b[1] === 0xcd) return 'image/wmf';
  return null;
}
/** Pixel size read from the file header, without decoding. */
function imageSize(b, mime = sniffImage(b)) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (mime === 'image/png') return { w: v.getUint32(16), h: v.getUint32(20) };
    if (mime === 'image/gif') return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
    if (mime === 'image/bmp') return { w: v.getInt32(18, true), h: Math.abs(v.getInt32(22, true)) };
    if (mime === 'image/webp') {
      const k = latin1(b, 12, 16);
      if (k === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
      if (k === 'VP8L') {
        const x = v.getUint32(21, true);
        return { w: 1 + (x & 0x3fff), h: 1 + ((x >> 14) & 0x3fff) };
      }
      return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
    }
    if (mime === 'image/jpeg') {
      const j = jpegInfo(b);
      return j && { w: j.w, h: j.h };
    }
    if (mime === 'image/svg+xml') {
      const s = svgSize(new TextDecoder().decode(b));
      return s;
    }
  } catch {
    /* unreadable header */
  }
  return null;
}
/** Size, orientation and colour layout from a JPEG's header. Width and height are given as the picture is shown. */
function jpegInfo(b) {
  let i = 2;
  let orientation = 1;
  let info = null;
  let adobe = -1;
  while (i < b.length - 9) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m === 0xff) {
      i++;
      continue;
    }
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 1) {
      i += 2;
      continue;
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xe1 && latin1(b, i + 4, i + 8) === 'Exif') orientation = exifOrientation(b.subarray(i + 10, i + 2 + len)) || 1;
    if (m === 0xee && latin1(b, i + 4, i + 9) === 'Adobe') adobe = b[i + 15];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      info = { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9], bits: b[i + 4] };
    }
    if (m === 0xda) break;
    i += 2 + len;
  }
  if (!info) return null;
  if (orientation > 4) [info.w, info.h] = [info.h, info.w];
  return { ...info, orientation, adobe };
}
/** The orientation flag that cameras store in a photo, 1 to 8. */
function exifOrientation(t) {
  if (t.length < 14) return 1;
  const le = t[0] === 0x49;
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const o = v.getUint32(4, le);
  if (o + 2 > t.length) return 1;
  const n = v.getUint16(o, le);
  for (let k = 0; k < n && o + 14 + k * 12 <= t.length; k++)
    if (v.getUint16(o + 2 + k * 12, le) === 0x112) return v.getUint16(o + 10 + k * 12, le);
  return 1;
}
/** The size of an SVG drawing in pixels, from its width and height or else its viewBox. */
function svgSize(text) {
  const tag = /<svg[^>]*>/i.exec(text)?.[0] || '';
  const num = n => parseFloat(new RegExp(`\\s${n}\\s*=\\s*["']\\s*([\\d.]+)(?!\\s*%)`).exec(tag)?.[1]);
  const vb = /viewBox\s*=\s*["']\s*([-\d.eE\s,]+)/i
    .exec(tag)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  let w = num('width');
  let h = num('height');
  if (vb?.length === 4 && vb[2] > 0 && vb[3] > 0) {
    if (!w && !h) {
      w = vb[2];
      h = vb[3];
    } else if (!w) w = (h * vb[2]) / vb[3];
    else if (!h) h = (w * vb[3]) / vb[2];
  }
  return { w: Math.round(w || 300), h: Math.round(h || 150) };
}

/** A new canvas of at least one pixel. */
const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** Whether anything appears on a canvas. Safari on phones draws nothing, without a word, when a canvas is too large for it. */
const canDraw = c => {
  const x = c.getContext('2d');
  if (!x) return false;
  x.fillRect(0, 0, 1, 1);
  const drawn = x.getImageData(0, 0, 1, 1).data[3] > 0;
  x.clearRect(0, 0, 1, 1);
  return drawn;
};
/** A canvas for a large picture. When the browser cannot draw on one of that size, it is smaller, and `full` holds the size that was asked for. */
const roomyCanvas = (w, h) => {
  // every browser manages 16 million pixels; phones manage 67 million at most
  for (const limit of [Infinity, 2 ** 26, 2 ** 24]) {
    const k = Math.min(1, Math.sqrt(limit / (w * h)));
    const c = makeCanvas(Math.floor(w * k), Math.floor(h * k));
    if (c.width * c.height > 2 ** 24 && !canDraw(c)) {
      c.width = c.height = 0; // gives its memory back at once
      continue;
    }
    if (k < 1) c.full = [Math.round(w), Math.round(h)];
    return c;
  }
};
/** A canvas as a picture file. Fails with a clear message when the browser cannot make one that large. */
const canvasBlob = (canvas, mime = 'image/png', q) =>
  new Promise((ok, fail) =>
    canvas.toBlob(b => (b ? ok(b) : fail(new UserError('The picture is too large for this browser to save.'))), mime, q),
  );
/** The same as canvasBlob, but as bytes. */
const canvasBytes = async (canvas, mime, q) => new Uint8Array(await (await canvasBlob(canvas, mime, q)).arrayBuffer());

/** Decodes a picture with an <img> element, for types that createImageBitmap does not take. Takes a blob or an address. */
function loadImageElement(from) {
  return new Promise((ok, fail) => {
    const img = new Image();
    const url = typeof from === 'string' ? from : URL.createObjectURL(from);
    img.onload = () => {
      ok(img);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fail(new Error('decode'));
    };
    img.src = url;
  });
}
/** Any picture the browser can show, drawn upright onto a canvas. `max` limits the longer side. */
async function toCanvas(bytes, mime, { max = 0, scale = 1, background } = {}) {
  let src;
  let boxes = '';
  let w;
  let h;
  if (mime === 'image/svg+xml') {
    let text = new TextDecoder().decode(bytes);
    const s = svgSize(text);
    // Firefox needs explicit pixel sizes on the root before it will rasterise
    text = text.replace(
      /<svg([^>]*)>/i,
      (m, a) => `<svg${a.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')} width="${s.w}" height="${s.h}">`,
    );
    // Drawings with text boxes, as draw.io makes them, lock the canvas they are painted on. From a data: address they do not, except in Safari.
    boxes = /<foreignObject/i.test(text) && text;
    src = await loadImageElement(boxes ? `data:${mime};charset=utf-8,${encodeURIComponent(text)}` : new Blob([text], { type: mime }));
    w = s.w * scale;
    h = s.h * scale;
  } else {
    const blob = new Blob([bytes], { type: mime });
    try {
      src = await createImageBitmap(blob);
    } catch {
      src = await loadImageElement(blob);
    }
    w = (src.naturalWidth || src.width) * scale;
    h = (src.naturalHeight || src.height) * scale;
  }
  if (max && Math.max(w, h) > max) {
    const k = max / Math.max(w, h);
    w *= k;
    h *= k;
  }
  const c = roomyCanvas(w, h);
  const x = c.getContext('2d');
  if (background) {
    x.fillStyle = background;
    x.fillRect(0, 0, c.width, c.height);
  }
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, c.width, c.height);
  src.close?.();
  if (boxes && !readable(x))
    return toCanvas(utf8(boxes.replace(/<foreignObject[\s\S]*?<\/foreignObject>|<foreignObject[^>]*\/>/gi, '')), mime, {
      max,
      scale,
      background,
    });
  return c;
}
/** Whether the pixels of a canvas can be read. The browser forbids it after painting something it does not trust. */
function readable(context) {
  try {
    context.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}
