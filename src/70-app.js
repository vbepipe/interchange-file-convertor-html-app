/**
 * @file The interface
 *
 * The map, the list of files, the previews, and everything that answers a click, a key, a drop or a paste.
 */

/** An element by its id. */
const $ = id => document.getElementById(id);
/** Builds an element: h('button.go', { onclick }, 'Text', child). Strings are always text, never markup. */
function h(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props !== undefined && (props === null || props instanceof Node || Array.isArray(props) || typeof props !== 'object')) {
    children.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}
/** Replaces what is inside `host`, keeping the keyboard focus on the element with the same id. */
function swap(host, ...nodes) {
  const id = host.contains(document.activeElement) && document.activeElement.id;
  host.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
  if (id) $(id)?.focus({ preventScroll: true });
}
/** Announces a message to screen readers. */
const say = text => {
  $('say').textContent = '';
  setTimeout(() => {
    $('say').textContent = text;
  }, 60);
};
/** Text with a capital first letter. */
const upper = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** The coloured label of a format, such as DOCX. */
const badge = id =>
  h('span.bul', { 'data-line': (TARGETS[id] || FORMATS[id]).line }, (id === 'spdf' ? 'pdf' : FORMATS[id].ext).toUpperCase());

/** What each result is for, in a few words. */
const WHY = {
  pdf: 'to send or print',
  spdf: 'to search and copy from a scan',
  docx: 'to edit the text',
  odt: 'for LibreOffice',
  rtf: 'for older word processors',
  epub: 'for e-readers and phones',
  pptx: 'to present it',
  html: 'for a website',
  md: 'for notes and AI tools',
  txt: 'for just the words',
  tex: 'for papers with formulas',
  srt: 'for video players',
  vtt: 'for video on websites',
  xlsx: 'to sort, add up and chart',
  xls: 'for very old Excel',
  ods: 'for LibreOffice',
  csv: 'for almost any other program',
  tsv: 'for text full of commas',
  sqlite: 'for a ready-made database',
  parquet: 'for data analysis',
  json: 'for code and web services',
  jsonl: 'for logs and AI data sets',
  yaml: 'for settings files',
  xml: 'for older systems',
  toml: 'for developer tools',
  sql: 'to fill a database',
  vcf: 'for the contacts on your phone',
  jpg: 'for photos to share',
  png: 'for sharp or see-through pictures',
  webp: 'for small pictures on the web',
  tiff: 'for print shops',
  bmp: 'for old Windows programs',
  ico: 'for website and app icons',
};
/** The same, worded for the file at hand: pages of a document turned into pictures get their own wording. */
const why = (target, src) =>
  src && src.kind !== 'image' && TARGETS[target].line === 'image'
    ? { jpg: 'a picture of each page', png: 'a sharp picture of each page' }[target] || WHY[target]
    : src?.info.scan && target === 'docx'
      ? 'to edit the words'
      : WHY[target];

/* ---------- state ---------- */

/** Everything the interface knows: the open files, the selected one, and the remembered settings. */
const app = { files: [], sel: null, allTarget: null, view: 'result', join: false, joint: null, flash: null, prefs: {} };
try {
  app.prefs = JSON.parse(localStorage.getItem('interchange.settings') || '{}') || {};
} catch {
  /* private window */
}
/** The selected file, or null when all files are selected together. */
const current = () => (app.sel === 'all' ? null : app.files.find(f => f.id === app.sel) || null);
/** The files that opened without a problem. */
const ready = () => app.files.filter(f => f.state === 'ready');
/** The settings that apply to a file: remembered ones first, then its own. */
const chosenFor = f => ({ ...app.prefs, ...f.chosen });

/** A few words about a file: pages, rows or words. */
function describe(src) {
  const i = src.info;
  const k = src.kind;
  if (k === 'pdf') return `${plural(i.pages, 'page')}${i.scan ? ', scanned' : ''}`;
  if (k === 'image') return i.frames > 1 ? plural(i.frames, 'picture') : `${i.w} × ${i.h}`;
  if (k === 'book')
    return i.cues
      ? plural(i.rows, 'subtitle')
      : i.sheets > 1
        ? plural(i.sheets, src.fmt === 'sqlite' ? 'table' : 'sheet')
        : plural(i.rows, 'row');
  if (k === 'data') return i.records !== null && i.records !== undefined ? plural(i.records, 'record') : 'Nested data';
  return i.slides ? plural(i.slides, 'slide') : plural(i.words, 'word');
}
/** Things about a file that change what a person should expect from any conversion. */
function fileNotes(f) {
  const i = f.src.info;
  const out = [];
  if (i.scan) out.push('This PDF is a scan, so its pages are pictures. The words are read with OCR: check names and figures afterwards.');
  if (i.hidden)
    out.push(
      `This workbook has ${plural(i.hidden, 'hidden sheet')}. In other spreadsheet formats ${i.hidden === 1 ? 'it stays' : 'they stay'} hidden, and in all others ${i.hidden === 1 ? 'it is' : 'they are'} left out. To add ${i.hidden === 1 ? 'it' : 'them'}, turn on “Include hidden sheets” in the settings.`,
    );
  return out;
}

/* ---------- pictures that a text only names ---------- */

/** Addresses that could not be loaded, so that the page does not offer it again. */
const webFailed = new Set();
/** True in Claude's artifact viewer, which lets no page load anything from the web. */
const HOSTED = !!window.claude;
/** Where to fetch a picture from: a picture's page on GitHub leads to the picture itself. */
function webAddress(url) {
  const u = new URL(url.replace(/^(http:)?\/\//i, 'https://'));
  const m = /^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/.exec(u.pathname);
  return u.host === 'github.com' && m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}` : u.href;
}
/** The site of an address, or an empty text when it is no address. */
const siteOf = url => {
  try {
    return new URL(webAddress(url)).origin;
  } catch {
    return '';
  }
};
/** Asks for the pictures that the texts name and the page does not have. */
function askForPictures(files) {
  const missing = uniq(files.flatMap(f => f.src.info.missing || []));
  const remote = uniq(files.flatMap(f => f.src.info.remote || []));
  const open = remote.filter(u => !webFailed.has(u) && siteOf(u));
  const failed = remote.filter(u => !open.includes(u));
  const some = (names, max = 4) => listed(names.length > max ? [...names.slice(0, max), `${names.length - max} more`] : names);
  const button = (id, text, onclick) => h('button.alt', { type: 'button', id, onclick }, text);
  const thePictures = (verb, list) => `${verb} the ${list.length === 1 ? 'picture' : 'pictures'}`;
  const them = missing.length === 1 ? 'it' : 'them';
  const canFolder = 'webkitdirectory' in $('picker') && !matchMedia('(pointer:coarse)').matches;
  const add = () => pickFiles(canFolder ? 'image/*,.zip' : '', { then: addPictures });
  return [
    missing.length > 0 &&
      h(
        'div.note.needs',
        { id: 'missing' },
        h('p', h('b', `${plural(missing.length, 'picture')} missing: `), some(missing), '.'),
        h(
          'p',
          `The file only names ${them}, and a browser cannot fetch ${them} from your device by itself. Add ${them}, and the result is made again.`,
        ),
        h(
          'div.row',
          button('add-pictures', thePictures('Add', missing), add),
          canFolder &&
            button('add-folder', missing.length === 1 ? 'Add its folder' : 'Add their folder', () =>
              pickFiles('', { folder: true, then: addPictures }),
            ),
        ),
      ),
    open.length > 0 &&
      h(
        'div.note.needs',
        { id: 'remote' },
        h(
          'p',
          h('b', `${plural(open.length, 'picture')} on the web: `),
          some(
            uniq(open.map(siteOf)).map(s => s.replace('https://', '')),
            3,
          ),
          '.',
        ),
        HOSTED
          ? h(
              'p',
              'Claude’s viewer does not let a page load pictures from the web. Save them and add them here, or use the downloaded copy of this page.',
            )
          : h(
              'p',
              'The button reloads this page with permission to fetch pictures from there and nowhere else. A site then sees your internet address and which picture you load. Your file stays here.',
            ),
        h(
          'div.row',
          HOSTED ? button('add-web', thePictures('Add', open), add) : button('load-web', thePictures('Load', open), loadFromWeb),
        ),
      ),
    failed.length > 0 &&
      h(
        'div.note.needs',
        { id: 'failed' },
        h(
          'p',
          h('b', `${plural(failed.length, 'picture')} could not be loaded.`),
          ' The site does not allow it, or the picture is gone. Open it, save it, and add it here:',
        ),
        h(
          'ul',
          failed
            .slice(0, 8)
            .map(u =>
              h(
                'li',
                siteOf(u)
                  ? h('a', { href: webAddress(u), target: '_blank', rel: 'noopener noreferrer' }, fileName(u.split(/[?#]/)[0]) || u)
                  : u,
              ),
            ),
        ),
        h('div.row', button('add-failed', thePictures('Add', failed), add)),
      ),
  ];
}
/** Reads a text again after its pictures arrived, and repeats its conversion. */
async function readAgain(f) {
  f.job?.ctl?.abort();
  f.job = null;
  f.results.clear();
  f.src.close();
  f.state = 'reading';
  renderAll();
  await inspect(f);
  if (f.state === 'ready' && f.target && app.files.includes(f)) start(f);
  renderAll();
}
/** Adds chosen files only as pictures of the texts that are open. Everything else in a folder is ignored. */
async function addPictures(list) {
  const texts = ready().filter(f => f.src.info.missing?.length || f.src.info.remote?.length);
  const wanted = [...list].filter(x => /\.zip$/i.test(x.name) || (PICTURE_NAME.test(x.name) && texts.some(f => f.src.mentions(x.name))));
  const sources = await openFiles(wanted);
  const { given, used } = pairFiles(
    texts.map(f => f.src),
    sources,
  );
  const names = uniq(texts.flatMap(f => f.src.info.missing || []));
  // phones give photos new names, so a single picture is taken for the single missing one
  if (!used.length && names.length === 1 && list.length === 1 && texts.length === 1) {
    const [only] = await openFiles([...list]);
    if (only?.kind === 'image') {
      texts[0].src.beside.add(names[0], only.bytes);
      given.push(texts[0].src);
      used.push(only);
    }
  }
  if (!used.length) {
    app.flash = `None of the missing pictures was among the chosen files. Their names have to match: ${listed(names.slice(0, 3)) || 'see the list'}.`;
    say(app.flash);
    renderAll();
    return;
  }
  app.flash = null;
  dropJoint();
  for (const f of texts) if (given.includes(f.src)) await readAgain(f);
  if (app.sel === 'all' && app.allTarget) showAll();
  const left = uniq(texts.flatMap(f => f.src.info.missing || [])).length;
  say(`${plural(used.length, 'picture')} added.${left ? ` ${left} still missing.` : ''}`);
}

/** Everything that has to survive a reload: the files with their pictures, and what was chosen for them. */
const keepState = () => ({
  prefs: app.prefs,
  sel: app.files.findIndex(f => f.id === app.sel),
  join: app.join,
  allTarget: app.allTarget,
  files: ready().map(f => ({
    name: f.name,
    path: f.src.path,
    bytes: f.src.bytes,
    beside: [...f.src.beside.files],
    web: [...f.src.web],
    target: f.target,
    chosen: f.chosen,
  })),
});
/** Opens the files of keepState() again and repeats their conversions. */
async function restoreState(state) {
  if (!state?.files?.length || app.files.length) return;
  Object.assign(app.prefs, state.prefs || {});
  const opened = await addFiles(
    state.files.map(({ name, path, bytes }) => ({ name, path, bytes })),
    {
      prepare(src) {
        const old = state.files.find(x => x.path === src.path && x.name === src.name);
        for (const [path, bytes] of old?.beside || []) src.beside.add(path, bytes);
        for (const [url, bytes] of old?.web || []) src.web.set(url, bytes);
      },
    },
  );
  for (const f of opened) {
    const old = state.files.find(x => x.path === f.src?.path && x.name === f.name);
    if (!old || f.state !== 'ready') continue;
    f.chosen = old.chosen || {};
    f.target = old.target || null;
  }
  Object.assign(app, { join: !!state.join, allTarget: state.allTarget || null });
  if (app.sel === 'all' || opened.length < 2) for (const f of opened) if (f.target && f.state === 'ready' && !app.join) start(f);
  if (state.sel >= 0 && app.files[state.sel]) showFile(app.files[state.sel]);
  else if (app.sel === 'all' && app.allTarget) showAll();
  else renderAll();
}
/** The files while the page reloads, in the browser's own storage. They are taken out again at once. */
const parcel = {
  /** Runs one piece of work on the storage. */
  async store(work) {
    const db = await new Promise((ok, no) => {
      const r = indexedDB.open('interchange', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('parcel');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    try {
      return await new Promise((ok, no) => {
        const t = db.transaction('parcel', 'readwrite');
        const r = work(t.objectStore('parcel'));
        t.oncomplete = () => ok(r?.result);
        t.onabort = t.onerror = () => no(t.error);
      });
    } finally {
      db.close();
    }
  },
  put: value => parcel.store(s => s.put(value, 'files')),
  async take() {
    const value = await parcel.store(s => s.get('files'));
    await parcel.store(s => s.clear());
    return value;
  },
};
/** Reloads the page with permission to fetch from the sites of the missing pictures. The first script in page.html reads the list. */
async function loadFromWeb() {
  const urls = uniq(ready().flatMap(f => f.src.info.remote || [])).filter(u => !webFailed.has(u));
  const sites = uniq(urls.map(siteOf).filter(Boolean));
  try {
    await parcel.put(keepState());
    sessionStorage.setItem('interchange.sites', JSON.stringify(sites));
    location.reload();
  } catch {
    parcel.take().catch(() => {});
    app.flash =
      'This browser does not let the page keep your files during a reload, so the pictures cannot be loaded. Save them and add them here.';
    renderAll();
  }
}
/** After that reload: opens the files again, fetches their pictures, and gives the permission back. */
async function finishWebLoad() {
  const got = new Map();
  let texts;
  try {
    const state = await parcel.take().catch(() => null);
    if (state) {
      app.flash = 'Loading the pictures…';
      await restoreState(state);
      texts = await fetchPictures(got);
    }
  } finally {
    closeNetwork();
  }
  app.flash = texts ? null : 'The browser did not keep your files during the reload. Open them again, and add the pictures by hand.';
  if (!texts) return renderAll();
  dropJoint();
  for (const f of texts) {
    const own = f.src.info.remote.filter(u => got.has(u));
    for (const u of own) f.src.web.set(u, got.get(u));
    if (own.length) await readAgain(f);
  }
  renderAll();
  if (app.sel === 'all' && app.allTarget) showAll();
  say(`${plural(got.size, 'picture')} loaded.${webFailed.size ? ` ${webFailed.size} could not be loaded.` : ''}`);
}
/** Fetches the pictures that the open texts name on the web into `got`, and returns those texts. */
async function fetchPictures(got) {
  const texts = ready().filter(f => f.src.info.remote?.length);
  const loading = sideBySide(6);
  for (const url of uniq(texts.flatMap(f => f.src.info.remote)).filter(siteOf))
    await loading.add(async () => {
      try {
        const r = await fetch(webAddress(url), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) });
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (!r.ok || !sniffImage(bytes)) throw new Error('No picture');
        got.set(url, bytes);
      } catch {
        webFailed.add(url);
      }
    });
  await loading.end();
  return texts;
}
/** Takes back the permission to fetch. Policies add up, and the strictest one counts. */
function closeNetwork() {
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "connect-src 'none'";
  document.head.append(policy);
}

/* ---------- opening files ---------- */

/**
 * Opens files and shows them. Files that cannot be opened appear in the list with the reason. Pictures that an open text was waiting
 * for go into that text. Returns the new entries of the list. prepare(source) is called before a file is read.
 */
async function addFiles(list, { prepare } = {}) {
  list = [...list].filter(Boolean);
  if (!list.length) return [];
  const failed = [];
  const say1 = $('say');
  say1.textContent = 'Opening files';
  let sources = [];
  try {
    sources = await openFiles(list, { onError: (name, e) => failed.push([name, e]) });
  } catch (e) {
    failed.push([list[0].name || 'File', e]);
  }
  const { languages } = sources;
  sources.forEach(s => prepare?.(s));
  // pictures for texts that are open already, and open pictures for new texts
  const { given, used } = pairFiles(
    ready().map(f => f.src),
    sources,
  );
  sources = sources.filter(s => !used.includes(s));
  const older = app.files.filter(f => f.src && !f.target);
  const earlier = pairFiles(
    sources,
    older.map(f => f.src),
  ).used;
  app.files = app.files.filter(f => !earlier.includes(f.src));
  const waiting = app.files.filter(f => given.includes(f.src));
  if (languages) {
    const names = listed(languages);
    app.flash = `${names} can now be read in scans. Choose the language in the settings of a scan.`;
    say(app.flash);
  }
  const fresh = [
    ...sources.map(src => ({
      id: `f${src.id}`,
      src,
      name: src.name,
      state: 'reading',
      target: null,
      job: null,
      chosen: {},
      results: new Map(),
    })),
    ...failed.map(([name, e], i) => ({
      id: `x${Date.now()}${i}`,
      name,
      state: 'bad',
      error: messageOf(e),
      chosen: {},
      results: new Map(),
    })),
  ];
  if (waiting.length) {
    dropJoint();
    for (const f of waiting) await readAgain(f);
    if (app.sel === 'all' && app.allTarget) showAll();
  }
  if (!fresh.length) {
    if (waiting.length) say(`${plural(used.length, 'picture')} added to ${listed(waiting.map(f => f.name))}.`);
    else if (!languages) say('Nothing in there could be opened.');
    renderAll();
    return [];
  }
  const first = !app.files.length;
  app.files.push(...fresh);
  dropJoint();
  app.sel = sources.length > 1 ? 'all' : (fresh.find(f => f.state === 'reading') || fresh[0]).id;
  renderAll();
  if (first) {
    scrollTo({ top: 0 });
    $('result-title').tabIndex = -1;
  }
  const kept = () => fresh.filter(f => app.files.includes(f)); // some may be taken off the list meanwhile
  for (const f of fresh) if (f.src && app.files.includes(f)) await inspect(f);
  if (app.sel === 'all' && app.allTarget) showAll();
  const [one, more] = kept();
  if (!one) return [];
  say(
    more
      ? `${plural(kept().length, 'file')} opened. Choose a format.`
      : one.state === 'ready'
        ? `${one.name} opened: ${describe(one.src)}. Choose a format.`
        : one.error || 'This file needs a password.',
  );
  return kept();
}
/** Takes a first look at a file, so that the page can describe it and suggest formats. */
async function inspect(f) {
  f.opening = new AbortController();
  const { signal } = f.opening;
  try {
    await breathe();
    await untilStopped(f.src.inspect({ signal }), signal);
    f.state = 'ready';
  } catch (e) {
    if (signal.aborted) return; // the file was taken off the list
    if (e.code === 'password' && f.src.fmt === 'pdf') {
      f.state = 'locked';
      f.error = f.src.opts.password ? e.message : '';
      f.src.opts.password = undefined;
    } else {
      f.state = 'bad';
      f.error = messageOf(e);
    }
  }
  renderAll();
}
/** Any error as a sentence for the person. Unexpected errors also go to the browser's console. */
const messageOf = e => {
  if (!(e instanceof UserError)) console.error(e);
  return e instanceof UserError
    ? e.message
    : /memory|allocation|Invalid array length|Invalid string length/i.test(e?.message || '')
      ? 'This file is too large for the memory this browser has. Try some of its pages, or a computer with more memory.'
      : 'Something in this file could not be read. It may be damaged, or use a feature this page does not know.';
};
/** Drops the joined result, because the list of files has changed. */
function dropJoint() {
  app.joint?.job?.ctl?.abort();
  app.joint = null;
}
/** Ends all work for a file and frees its memory. */
function letGo(f) {
  f.opening?.abort();
  f.job?.ctl?.abort();
  f.src?.close();
}
/** Takes a file off the list and stops its work. */
function removeFile(f) {
  if (app.files.length === 1) {
    startOver();
    return;
  }
  letGo(f);
  dropJoint();
  const at = app.files.indexOf(f);
  app.files.splice(at, 1);
  if (app.files.length === 1) app.join = false;
  if (app.sel === 'all' && app.files.length > 1) showAll();
  else if (app.sel === 'all' || app.sel === f.id) showFile(app.files[Math.min(at, app.files.length - 1)]);
  else renderAll();
  $('add').focus({ preventScroll: true });
}
/** Back to the empty page. */
function startOver() {
  dropJoint();
  app.files.forEach(letGo);
  Object.assign(app, { files: [], sel: null, allTarget: null, join: false });
  renderAll();
  scrollTo({ top: 0 });
  $('choose').focus({ preventScroll: true });
}

/** Files and folders from a drop, folders walked through. */
async function dropped(dt) {
  const items = [...dt.items].filter(i => i.kind === 'file');
  const plain = [...dt.files];
  const entries = items.map(i => i.webkitGetAsEntry?.());
  if (!entries.some(e => e?.isDirectory)) return plain;
  const out = [];
  const room = () => out.length < 2000;
  const add = (f, path) => {
    if (!f.name.startsWith('.')) out.push({ name: f.name, path, arrayBuffer: () => f.arrayBuffer() });
  };
  if (location.protocol === 'file:' && items[0].getAsFileSystemHandle) {
    // On a page opened from disk, Chrome shows what is in a folder only through file handles
    const walk = async (x, path) => {
      if (!x || !room()) return;
      if (x.kind === 'file') add(await x.getFile(), path + x.name);
      else for await (const c of x.values()) await walk(c, `${path}${x.name}/`);
    };
    for (const x of await Promise.all(items.map(i => i.getAsFileSystemHandle().catch(() => null)))) await walk(x, '').catch(() => {});
  } else {
    const walk = async e => {
      if (!e || !room()) return;
      if (e.isFile) {
        await new Promise(ok =>
          e.file(f => {
            add(f, e.fullPath.slice(1));
            ok();
          }, ok),
        );
        return;
      }
      const r = e.createReader();
      for (;;) {
        const part = await new Promise(ok => r.readEntries(ok, () => ok([])));
        if (!part.length) break;
        for (const x of part) await walk(x);
      }
    };
    for (const e of entries) await walk(e);
  }
  if (!out.length)
    return [
      {
        name: entries.find(e => e?.isDirectory).name,
        arrayBuffer() {
          throw new UserError('No files could be read from this folder. Open it, select the files inside, and drop those instead.');
        },
      },
    ];
  return out.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

/* ---------- running conversions, one at a time ---------- */

/** Conversions waiting for their turn. */
const queue = [];
/** The conversion that is running. */
let active = null;
/** How many scanned pages a conversion has to read. */
function scannedPages(f, target) {
  const { kind, info } = f.src;
  if (kind !== 'pdf' || !info.scan || TARGETS[target].line === 'image') return 0;
  try {
    return parsePages(settle(f.src, target, chosenFor(f)).pages, info.pages).length;
  } catch {
    return 0; // a wrong page number: the conversion reports it
  }
}
/** Up to this many scanned pages are read at once. More take minutes, so the person decides. */
const PAGES_AT_ONCE = 6;
/** Puts a conversion in the queue, or lets it wait for a go-ahead when it would take long. */
function enqueue(f, { key, pages, sure, sources, run }) {
  const job = (f.job = { target: f.target, key, state: 'wait', p: null, label: '', ctl: new AbortController(), sources, run });
  if (pages > PAGES_AT_ONCE && !sure) {
    job.state = 'ask';
    job.pages = pages;
  } else queue.push([f, job]);
  changed(f);
  pump();
}
/** Converts a file, or shows its result again when the same settings were used before. */
function start(f, { sure = false } = {}) {
  const target = f.target;
  let o;
  try {
    o = settle(f.src, target, chosenFor(f));
  } catch {
    o = {};
  }
  const key = target + JSON.stringify(o);
  if (f.job?.key === key && ['wait', 'run', 'done'].includes(f.job.state)) return;
  f.job?.ctl?.abort();
  const old = f.results.get(key);
  if (old) {
    f.job = { target, key, state: 'done', result: old };
    changed(f);
  } else enqueue(f, { key, sure, pages: scannedPages(f, target), sources: [f.src], run: cx => convert(f.src, target, chosenFor(f), cx) });
}
/** Converts all files into one, which is kept beside the single files. */
function startJoint(target, { sure = false } = {}) {
  app.joint?.job?.ctl?.abort();
  const files = ready();
  app.joint = { id: 'all', joint: true, name: 'All files', state: 'ready', src: files[0].src, target, chosen: {}, results: new Map() };
  const sources = files.map(f => f.src);
  enqueue(app.joint, {
    key: target + Date.now(),
    sure,
    pages: sum(files.map(f => scannedPages(f, target))),
    sources,
    run: cx => combine(sources, target, src => chosenFor(files.find(f => f.src === src)), cx),
  });
}
/** Gives the go-ahead, or tries again after a stop or an error. */
const again = f => (f.joint ? startJoint(f.target, { sure: true }) : start(f, { sure: true }));
/** Converts all files to one format, each on its own or joined. Files that cannot become it are left out. */
function convertAll(target) {
  app.allTarget = target;
  const files = ready();
  if (
    app.join &&
    !canCombine(
      files.map(f => f.src),
      target,
    )
  )
    app.join = false;
  const able = files.filter(f => targetsFor(f.src).all.includes(target));
  for (const f of files) {
    if (able.includes(f)) f.target = target;
    else if (f.target) {
      f.job?.ctl?.abort();
      f.target = null;
      f.job = null;
    }
  }
  if (app.join) startJoint(target);
  else for (const f of able) start(f);
}
/** Runs the next conversion in the queue. */
async function pump() {
  if (active) return;
  let next;
  do next = queue.shift();
  while (next && (next[1].ctl.signal.aborted || next[0].job !== next[1]));
  if (!next) return;
  const [f, job] = next;
  active = job;
  job.state = 'run';
  changed(f);
  try {
    const { signal } = job.ctl;
    const progress = (label, p) => {
      job.label = label;
      job.p = clamp(p, 0, 1);
      tick(f, job);
    };
    const r = await untilStopped(job.run({ signal, progress }), signal);
    job.state = 'done';
    job.result = r;
    if (!f.joint) {
      f.results.set(job.key, r);
      if (f.results.size > 6) f.results.delete(f.results.keys().next().value);
    }
  } catch (e) {
    if (e?.name === 'AbortError' || job.ctl.signal.aborted) job.state = 'stopped';
    else {
      job.state = 'error';
      job.error = messageOf(e);
    }
  }
  if (f.job === job) {
    changed(f);
    const seen = app.sel === f.id || app.sel === 'all';
    if (seen && !queue.length)
      say(
        job.state === 'done'
          ? `Ready: ${resultName(job)}, ${fileSize(sum(job.result.files.map(x => x.size)))}.`
          : job.state === 'error'
            ? job.error
            : 'Stopped.',
      );
  }
  if (job.state === 'stopped') await Promise.all(job.sources.map(s => s.recover()));
  active = null;
  pump();
}
/** The pending repaint of the progress display, if any. */
let tickAt = 0;
/** Repaints the progress of a conversion, at most once per frame. */
function tick(f, job) {
  if (tickAt) return;
  tickAt = requestAnimationFrame(() => {
    tickAt = 0;
    if (f.job !== job || job.state !== 'run') return;
    const seen = shown();
    if (seen === f || app.sel === 'all') {
      drawRoute();
      paintProgress(job);
    }
  });
}
/** The file, or joined result, that the result column is showing. */
const shown = () => (app.sel === 'all' ? (app.join ? app.joint : null) : current());
/** Repaints what depends on one file. */
function changed(f) {
  renderFiles();
  if (shown() === f || app.sel === 'all') {
    renderHead();
    renderPreview();
    drawRoute();
    renderBar();
  }
}

/** Chooses the target format for the selected file or files, and starts. */
function choose(target) {
  app.view = 'result';
  if (app.sel === 'all') convertAll(target);
  else {
    const f = current();
    f.target = target;
    start(f);
  }
  renderTargets();
  renderResult();
  if (matchMedia('(max-width:679px)').matches) $('result-title').scrollIntoView({ block: 'start' });
}
/** Shows one file. If it was only converted together with others so far, it now gets a result of its own. */
function showFile(f) {
  app.sel = f.id;
  app.view = 'result';
  if (f.state === 'ready' && f.target && !f.job) start(f);
  renderAll();
}
/** Shows all files together. If they had a format, files that were added or changed since then get it too. */
function showAll() {
  app.sel = 'all';
  app.view = 'result';
  const t = app.allTarget;
  if (t && ((app.join && !app.joint) || ready().some(f => f.target !== t && targetsFor(f.src).all.includes(t)))) convertAll(t);
  renderAll();
}
/** Remembers the settings in this browser. Nothing about the files is stored. */
const keepPrefs = () => {
  try {
    localStorage.setItem('interchange.settings', JSON.stringify(app.prefs));
  } catch {
    /* private window */
  }
};
/** The timer that waits for typing to pause. */
let later = 0;
/** Applies a changed setting and converts again. */
function setOption(id, value) {
  const perFile = OPTIONS[id].on === 'source';
  const target = app.sel === 'all' ? app.allTarget : current()?.target;
  if (perFile) for (const f of app.sel === 'all' ? ready() : [current()]) f.chosen[id] = value;
  else {
    app.prefs[id] = value;
    keepPrefs();
  }
  clearTimeout(later);
  later = setTimeout(
    () => {
      if (app.sel === 'all') {
        if (app.join) startJoint(target);
        else for (const f of ready()) if (f.target) start(f);
      } else if (current()?.target) start(current());
    },
    OPTIONS[id].type === 'text' ? 500 : 0,
  );
}

/* ---------- saving and copying ---------- */

/** The viewer's save function: undefined while unknown, null when there is none. */
let saver;
/** Settles once it is known whether the viewer can save. */
const saverReady = HOSTED
  ? Promise.resolve(window.claude.use?.('downloads')).then(
      d => (saver = d || null),
      () => (saver = null),
    )
  : ((saver = null), Promise.resolve(null));
/** The file types that the viewer can save. Others travel inside a ZIP. */
const HOSTED_TYPES = new Set(
  'gif png jpg jpeg webp mp4 webm mov txt json md docx pptx epub csv ttf html svg pdf xlsx zip ics mp3 m4a tif tiff'.split(' '),
);
/** A result file as a Blob. */
const blobOf = f => new Blob([f.bytes || f.text], { type: f.mime || 'application/octet-stream' });
/** Several result files as one ZIP. */
const packed = (files, name) => ({
  name: safeName(name) + '.zip',
  mime: 'application/zip',
  bytes: zipFiles(Object.fromEntries(files.map(f => [f.name, f.bytes || f.text]))),
});
/** Whether the results have to be saved as a ZIP. */
const needsZip = files => files.length > 1 || (HOSTED && !HOSTED_TYPES.has(splitName(files[0].name).ext));
/** Saves the result files. */
async function save(files, name, button) {
  const f = needsZip(files) ? packed(files, name) : files[0];
  if (HOSTED) {
    if (saver === undefined) await Promise.race([saverReady, new Promise(r => setTimeout(r, 4000))]);
    if (saver) {
      try {
        await saver.save({ filename: f.name, data: blobOf(f) });
        say(`${f.name} saved.`);
        flash(button, 'Saved');
      } catch (e) {
        const c = e?.code || e?.message || '';
        if (!/declin|cancel|abort/i.test(c))
          problem(
            /rate/i.test(c)
              ? 'The viewer allows only a few downloads in a row. Wait a moment and try again.'
              : `The viewer did not save the file (${String(c).slice(0, 80)}). Try again, or use Copy.`,
          );
      }
      return;
    }
    problem('This view does not allow downloads. Use Copy instead, or open the page from its own address.');
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blobOf(f)), download: f.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  say(`${f.name} saved.`);
  flash(button, 'Saved');
}
/** Shows a short confirmation on a button. */
function flash(button, text) {
  if (!button?.isConnected) return;
  const old = button.textContent;
  if (old === text) return;
  button.style.minWidth = button.offsetWidth + 'px';
  button.textContent = text;
  setTimeout(() => {
    button.textContent = old;
    button.style.minWidth = '';
  }, 1600);
}
/** Shows a problem under the result's buttons. */
function problem(text) {
  say(text);
  $('head').querySelector('.note.err')?.remove();
  $('head').append(h('p.note.err', text));
}
/** Text as text, tables so that they paste into cells, documents with their formatting. */
async function copyResult(f, job, button) {
  const r = job.result;
  const t = job.target;
  const src = r.src || f.src;
  const first = r.files[0];
  const o = r.options || {};
  const rich = ['docx', 'odt', 'rtf', 'epub'].includes(t);
  const made = (async () => {
    let text = first.text ?? '';
    let html = '';
    if (rich) {
      const d = await preparePictures(await sourceOrPicture(src, o, {}));
      html = (await writeHtml(d, { style: 'bare' })).text;
      text = writeText(d);
    } else if (['xlsx', 'xls', 'ods'].includes(t)) {
      const b = r.book || (await src.book(o));
      const s = b.sheets.find(x => x.rows.length);
      text = writeCsv(s, { delim: '\t', values: 'shown', bom: false }).text;
    }
    return { html, text: text.replace(/^\ufeff/, '') };
  })();
  const part = (key, type) => made.then(m => new Blob([m[key]], { type }));
  try {
    // Safari allows copying only inside the click itself, so the clipboard gets a promise of the content
    if (window.ClipboardItem && navigator.clipboard?.write)
      await navigator.clipboard.write([
        new ClipboardItem({ ...(rich && { 'text/html': part('html', 'text/html') }), 'text/plain': part('text', 'text/plain') }),
      ]);
    else await navigator.clipboard.writeText((await made).text);
  } catch {
    let text;
    try {
      ({ text } = await made);
    } catch (e) {
      problem(messageOf(e));
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const box = h('textarea', { style: 'position:fixed;opacity:0' });
      box.value = text;
      document.body.append(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      if (!ok) {
        problem('The browser did not allow copying. Select the text in the preview and copy it from there.');
        return;
      }
    }
  }
  flash(button, 'Copied');
  say('Copied.');
}
/** Whether a result can go to the clipboard. */
const canCopy = job =>
  job.result.files.length &&
  (['docx', 'odt', 'rtf', 'epub', 'xlsx', 'xls', 'ods'].includes(job.target) ||
    (job.result.files[0].text !== undefined && job.result.files[0].text.length < 5e6));
/** A result in words: its file name, and how many more there are. */
const resultName = job => {
  const l = job.result.files;
  return l.length === 1 ? l[0].name : `${l[0].name} and ${l.length - 1} more`;
};

/* ---------- drawing the interface ---------- */

/** Draws everything again. */
function renderAll() {
  const any = app.files.length > 0;
  $('start').hidden = any;
  $('desk').hidden = !any;
  if (!any) {
    $('news').textContent = app.flash || '';
    $('news').hidden = !app.flash;
    swap($('preview'));
    shownKey = '';
    drawMap();
    renderBar();
    return;
  }
  renderFiles();
  renderTargets();
  renderResult();
  drawRoute();
}

/** Draws the list of files. */
function renderFiles() {
  const rows = app.files.map(f => {
    const j = f.job;
    const note =
      f.state === 'reading'
        ? 'Opening…'
        : f.state === 'locked'
          ? 'Needs a password'
          : f.state === 'bad'
            ? f.error
            : `${describe(f.src)}, ${fileSize(f.src.size)}`;
    let done = '';
    if (f.state === 'ready' && f.target && app.files.length > 1) {
      const n = TARGETS[f.target].name;
      done =
        {
          done: `${n} ready`,
          run: `${n}: ${j?.p ? Math.round(j.p * 100) + '%' : 'working…'}`,
          wait: `${n}: waiting`,
          ask: `${n}: ready to start`,
          error: `${n}: did not work`,
          stopped: `${n}: stopped`,
        }[j?.state] || '';
    }
    return h(
      `div.file${app.sel === f.id ? '.on' : ''}${f.state === 'bad' ? '.bad' : ''}`,
      { 'data-line': f.src ? FORMATS[f.src.fmt].line : 'image' },
      h(
        'button.pick',
        { type: 'button', id: 'pick-' + f.id, onclick: () => showFile(f), 'aria-current': app.sel === f.id ? 'true' : null, title: f.name },
        h('span.bul', (f.src ? FORMATS[f.src.fmt].ext : splitName(f.name).ext || '?').toUpperCase()),
        h('b', f.name),
        done ? h('small.done', done) : h('small', note),
      ),
      h('button.x', { type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => removeFile(f) }),
    );
  });
  if (app.files.length > 1)
    rows.unshift(
      h(
        `div.file${app.sel === 'all' ? '.on' : ''}`,
        { style: '--c:var(--ink);--on:var(--ground)' },
        h(
          'button.pick',
          { type: 'button', id: 'pick-all', 'aria-current': app.sel === 'all' ? 'true' : null, onclick: showAll },
          h('span.bul', String(app.files.length)),
          h('b', 'All files'),
          h('small', 'Convert them together'),
        ),
      ),
    );
  swap($('files'), rows);
}

/** Draws the formats to choose from. */
function renderTargets() {
  const host = $('targets');
  const f = current();
  const many = app.sel === 'all';
  if (!many && (!f || f.state !== 'ready')) {
    swap(
      host,
      f?.state === 'locked'
        ? unlockForm(f)
        : h(
            'p.soft',
            f?.state === 'reading' ? 'Opening the file…' : f?.state === 'bad' ? 'This file cannot be converted. Choose another one.' : '',
          ),
    );
    return;
  }
  const files = many ? ready() : [f];
  if (!files.length) {
    swap(host, h('p.soft', 'Opening the files…'));
    return;
  }
  const sets = files.map(x => targetsFor(x.src));
  const tally = new Map();
  const first = new Map();
  for (const s of sets) {
    s.all.forEach(t => tally.set(t, (tally.get(t) || 0) + 1));
    s.best.forEach((t, i) => first.set(t, (first.get(t) || 0) + 4 - i));
  }
  let best = many
    ? [...first]
        .filter(([t]) => tally.get(t) === files.length)
        .sort((a, b) => b[1] - a[1])
        .map(x => x[0])
        .slice(0, 4)
    : sets[0].best;
  if (
    many &&
    canCombine(
      files.map(x => x.src),
      'pdf',
    ) &&
    !best.includes('pdf')
  )
    best = ['pdf', ...best].slice(0, 4);
  const now = many ? app.allTarget : f.target;
  const src = many ? null : f.src;
  const press = t => ({
    type: 'button',
    id: 't-' + t,
    'data-line': TARGETS[t].line,
    'aria-pressed': String(t === now),
    onclick: () => choose(t),
  });
  const rest = Object.keys(LINES)
    .map(l => [l, [...tally.keys()].filter(t => TARGETS[t].line === l && !best.includes(t))])
    .filter(x => x[1].length);
  swap(
    host,
    app.flash && h('p.note', app.flash),
    askForPictures(files),
    !many && fileNotes(f).map(n => h('p.note', n)),
    best.length > 0 &&
      h(
        'div',
        h('h3', many ? 'Best for these files' : 'Best for this file'),
        h(
          'div.plates',
          best.map(t => h('button.plate', press(t), badge(t), h('b', TARGETS[t].name), h('span', why(t, src)))),
        ),
      ),
    h(
      'div',
      h('h3', 'Other formats'),
      h(
        'div.others',
        rest.map(([l, ids]) =>
          h(
            'div',
            { 'data-line': l },
            h('h4', LINES[l]),
            h(
              'div.chips',
              ids.map(t =>
                h(
                  'button.chip',
                  { ...press(t), title: `${TARGETS[t].name}: ${why(t, src)}` },
                  TARGETS[t].name,
                  ' ',
                  h(
                    'small',
                    many && tally.get(t) < files.length
                      ? `${tally.get(t)} of ${files.length}`
                      : t === 'spdf'
                        ? '.pdf'
                        : '.' + TARGETS[t].ext,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
/** The password box for a locked PDF. */
function unlockForm(f) {
  const input = h('input', { type: 'password', id: 'unlock', autocomplete: 'off', 'aria-describedby': 'unlock-note' });
  return h(
    'form',
    {
      onsubmit: async e => {
        e.preventDefault();
        if (!input.value) return;
        f.src.opts.password = input.value;
        f.src.close();
        f.state = 'reading';
        renderAll();
        await inspect(f);
        if (f.state === 'locked') $('unlock')?.focus();
      },
    },
    h('label', { for: 'unlock' }, 'Password for this PDF'),
    h('p', { style: 'margin:6px 0 10px' }, input),
    f.error && h('p.note.err', { style: 'margin-bottom:10px' }, f.error),
    h('button.go', { type: 'submit' }, 'Open the file'),
    h('p.soft', { id: 'unlock-note', style: 'margin-top:10px' }, 'The password is only used here, to open this file.'),
  );
}

/** Draws the result column. */
function renderResult() {
  renderHead();
  renderExpect();
  renderSettings();
  renderPreview();
  renderBar();
  drawRoute();
}

/** Name, buttons and messages for the result. */
function renderHead() {
  const host = $('head');
  const f = shown();
  if (app.sel === 'all' && !(app.join && app.joint)) {
    swap(host, batchHead());
    return;
  }
  if (!f || f.state !== 'ready') {
    swap(host, f?.state === 'bad' && h('p.note.err', f.error));
    return;
  }
  const j = f.job;
  if (!f.target || !j) {
    swap(host, h('p.soft', 'Choose a format to see the result here. This is the file as it is now.'));
    return;
  }
  const name = TARGETS[j.target].name;
  if (j.state === 'ask') {
    const secs = (j.pages * 2.5) / Ocr.size;
    const time = secs < 55 ? plural(Math.ceil(secs / 10) * 10, 'second') : plural(Math.round(secs / 60) || 1, 'minute');
    swap(
      host,
      h(
        'p',
        `Reading the words on ${plural(j.pages, 'scanned page')} takes about ${time} on a laptop.`,
        !f.joint && ' To try it first, enter a few pages in the settings.',
      ),
      h('p.row', h('button.go', { type: 'button', id: 'go', onclick: () => again(f) }, `Read ${plural(j.pages, 'page')}`)),
    );
    return;
  }
  if (j.state === 'wait' || j.state === 'run') {
    swap(
      host,
      h('p.name', { id: 'doing' }, doing(j)),
      h(
        'p.row',
        h(
          'button.alt',
          {
            type: 'button',
            id: 'stop',
            onclick: () => {
              j.ctl.abort();
              if (j.state === 'wait') {
                j.state = 'stopped';
                changed(f);
              }
            },
          },
          'Stop',
        ),
      ),
    );
    return;
  }
  if (j.state === 'error') {
    swap(
      host,
      h('p.note.err', j.error),
      h('p.row', h('button.alt', { type: 'button', id: 'again', onclick: () => again(f) }, 'Try again')),
    );
    return;
  }
  if (j.state === 'stopped') {
    swap(
      host,
      h('p', 'Stopped before it finished.'),
      h('p.row', h('button.go', { type: 'button', id: 'again', onclick: () => again(f) }, 'Start again')),
    );
    return;
  }
  const files = j.result.files;
  const zip = needsZip(files);
  const base = splitName(files[0].name).base.replace(/ - page 0*1$/, '');
  swap(
    host,
    h('p.name', files.length === 1 ? files[0].name : `${plural(files.length, 'file')} from ${f.joint ? 'all files' : f.name}`),
    h(
      'p.row',
      h(
        'button.go',
        { type: 'button', id: 'save', onclick: e => save(files, base, e.currentTarget) },
        files.length > 1 ? `Download ${files.length} files as ZIP` : `Download ${zip ? 'ZIP' : name}, ${fileSize(files[0].size)}`,
      ),
      canCopy(j) && h('button.alt', { type: 'button', id: 'copy', onclick: e => copyResult(f, j, e.currentTarget) }, 'Copy'),
    ),
    zip &&
      files.length === 1 &&
      h('p.soft', `This viewer cannot save .${splitName(files[0].name).ext} files directly, so it comes inside a ZIP.`),
    j.result.notes.map(n => h('p.note', n)),
    files.length > 1 &&
      h(
        'ul.bits',
        files
          .slice(0, 200)
          .map(x =>
            h(
              'li',
              h('span', { title: x.name }, x.name, ' ', h('small', fileSize(x.size))),
              h(
                'button.link',
                {
                  type: 'button',
                  'aria-label': `Download ${x.name}`,
                  onclick: e => save([x], x.name.replace(/\.\w+$/, ''), e.currentTarget),
                },
                'Download',
              ),
            ),
          ),
      ),
  );
}
/** What a conversion is doing right now, in words. */
const doing = j =>
  j.state === 'wait'
    ? 'Waiting for the files before it'
    : j.label
      ? `${j.label}${j.p > 0 && j.p < 1 ? `, ${Math.round(j.p * 100)}%` : ''}`
      : `Making the ${TARGETS[j.target].name} file`;
/** Updates the words and the bar of a running conversion. */
function paintProgress(j) {
  const d = $('doing');
  if (d) d.textContent = doing(j);
  const b = $('bar').querySelector('p');
  if (b && !$('bar').hidden) b.textContent = doing(j);
  const i = $('bar').querySelector('i');
  if (i) i.style.width = `${(j.p || 0) * 100}%`;
}
/** Says which files of a batch cannot be converted, and why. */
const leftOut = (files, t) => {
  const same = files.filter(f => f.src.fmt === t).length;
  const other = files.length - same;
  const out = [];
  if (same) out.push(`${plural(same, 'file')} ${same === 1 ? 'is' : 'are'} already ${TARGETS[t].name}`);
  if (other) out.push(`${plural(other, 'file')} cannot become ${TARGETS[t].name}`);
  return `${upper(listed(out))}, so ${files.length === 1 ? 'it is' : 'they are'} left out.`;
};
/** The result column's head when several files are converted together. */
function batchHead() {
  const list = ready();
  const t = app.allTarget;
  if (!t || !list.some(f => f.target)) return h('p.soft', list.length ? 'Choose a format for all of these files.' : 'Opening the files…');
  const mine = list.filter(f => f.target === t && f.job);
  const done = mine.filter(f => f.job.state === 'done');
  const busy = mine.some(f => ['run', 'wait'].includes(f.job.state));
  const skipped = list.length - mine.length;
  // a file that became several gets a folder of its own, so that its pictures do not mix with another's
  const names = namer();
  const called = new Map();
  const unique = done.flatMap(f => {
    const l = f.job.result.files;
    if (done.length > 1 && l.length > 1) {
      const dir = names(safeName(f.src.base));
      called.set(f, `${dir}, a folder of ${l.length} files`);
      return l.map(x => ({ ...x, name: `${dir}/${x.name}` }));
    }
    const list = l.map(x => {
      const { base, ext } = splitName(x.name);
      return { ...x, name: names(base, ext ? '.' + ext : '') };
    });
    called.set(f, l.length === 1 ? list[0].name : resultName(f.job));
    return list;
  });

  return [
    h('p.name', busy ? `${done.length} of ${mine.length} converted` : `${plural(done.length, 'file')} converted to ${TARGETS[t].name}`),
    h(
      'p.row',
      h(
        'button.go',
        {
          type: 'button',
          id: 'save',
          disabled: !done.length || busy,
          onclick: e => save(unique, done.length === 1 ? done[0].src.base : 'Converted files', e.currentTarget),
        },
        unique.length > 1
          ? `Download ${unique.length} files as ZIP`
          : unique.length
            ? `Download ${TARGETS[t].name}, ${fileSize(unique[0].size)}`
            : 'Download',
      ),
      busy &&
        h(
          'button.alt',
          {
            type: 'button',
            id: 'stop',
            onclick: () => {
              for (const f of mine)
                if (f.job.state !== 'done') {
                  f.job.ctl?.abort();
                  if (f.job.state === 'wait') f.job.state = 'stopped';
                }
              renderAll();
            },
          },
          'Stop',
        ),
    ),
    skipped > 0 &&
      h(
        'p.note',
        leftOut(
          list.filter(f => !mine.includes(f)),
          t,
        ),
      ),
    h(
      'ul.bits',
      mine.map(f => {
        const j = f.job;
        const s = j.state;
        return h(
          'li',
          h(
            'span',
            { title: f.name },
            s === 'done' ? called.get(f) : f.name,
            ' ',
            h(
              'small',
              s === 'done'
                ? fileSize(sum(j.result.files.map(x => x.size)))
                : s === 'error'
                  ? j.error
                  : { wait: 'waiting', run: 'working…', ask: `${j.pages} scanned pages to read`, stopped: 'stopped' }[s],
            ),
          ),
          s === 'done'
            ? h('button.link', { type: 'button', 'aria-label': `See it: ${called.get(f)}`, onclick: () => showFile(f) }, 'See it')
            : ['ask', 'error', 'stopped'].includes(s)
              ? h('button.link', { type: 'button', onclick: () => again(f) }, 'Start')
              : null,
        );
      }),
    ),
  ];
}

/** What a conversion keeps and what it drops, before the person relies on it. */
function renderExpect() {
  const f = app.sel === 'all' ? ready().find(x => x.target === app.allTarget) : current();
  const t = f?.state === 'ready' && f.target;
  if (!t) {
    swap($('expect'));
    return;
  }
  if (
    app.sel === 'all' &&
    uniq(
      ready()
        .filter(x => x.target === t)
        .map(x => x.src.kind),
    ).length > 1
  ) {
    swap(
      $('expect'),
      h('p.soft', 'These files are of different kinds. Select one of them to see what its conversion keeps and what it leaves out.'),
    );
    return;
  }
  const g = guidance(f.src, t);
  const kept = upper(listed(g.kept));
  const lost = upper(listed(g.lost));
  swap(
    $('expect'),
    h('dl', h('dt', 'Kept'), h('dd', kept + '.'), h('dt', 'Not kept'), h('dd', lost ? lost + '.' : 'Nothing is lost.')),
    g.tip && h('p.tip', g.tip),
  );
}

/** Which settings are on show, so that typing in one does not redraw it. */
let settingsFor = '';
/** Draws the settings of the chosen format. */
function renderSettings() {
  const many = app.sel === 'all';
  const files = many ? ready().filter(f => f.target === app.allTarget) : [current()].filter(f => f?.state === 'ready' && f.target);
  const t = files[0]?.target;
  if (!t) {
    settingsFor = '';
    swap($('settings'));
    return;
  }
  let ids = uniq(files.flatMap(f => optionsFor(f.src, t)));
  if (many) ids = ids.filter(i => !['pages', 'sheet'].includes(i));
  const src = files[0].src;
  const chosen = { ...app.prefs, ...files[0].chosen };
  const joinable =
    many &&
    canCombine(
      ready().map(f => f.src),
      t,
    );
  const key = JSON.stringify([app.sel, t, ids, joinable, files[0].id]);
  if (key === settingsFor && !app.flash) return;
  settingsFor = key;
  app.flash = null;
  const make = id => {
    const o = OPTIONS[id];
    const name = 'o-' + id;
    const value = chosen[id] ?? optionDefault(id, src, t);
    if (o.type === 'toggle')
      return h(
        'label.check',
        { for: name },
        h('input', {
          type: 'checkbox',
          id: name,
          checked: value === 'auto' ? true : !!value,
          onchange: e => setOption(id, e.target.checked),
        }),
        o.label,
      );
    if (o.type === 'text') {
      const err = h('span', { role: 'alert' });
      return h(
        'label',
        { for: name },
        o.label,
        h('input', {
          type: 'text',
          id: name,
          value: value || '',
          placeholder: o.hint,
          inputmode: 'text',
          autocomplete: 'off',
          oninput: e => {
            const v = e.target.value;
            try {
              parsePages(v, src.info.pages);
              err.textContent = '';
              e.target.setCustomValidity('');
              setOption(id, v);
            } catch (x) {
              err.textContent = x.message;
            }
          },
        }),
        err,
      );
    }
    const vals = typeof o.values === 'function' ? o.values(src) : o.values;
    return h(
      'label',
      { for: name },
      o.label,
      h(
        'select',
        { id: name, onchange: e => setOption(id, e.target.value) },
        vals.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)),
      ),
    );
  };
  const fields = [...ids].sort((a, b) => (OPTIONS[a].type === 'toggle') - (OPTIONS[b].type === 'toggle'));
  const names = ids.map(i => OPTIONS[i].short || OPTIONS[i].label.toLowerCase());
  swap(
    $('settings'),
    joinable &&
      h(
        'label.check',
        { for: 'o-join' },
        h('input', {
          type: 'checkbox',
          id: 'o-join',
          checked: app.join,
          onchange: e => {
            app.join = e.target.checked;
            if (!app.join) dropJoint();
            convertAll(t);
            renderResult();
          },
        }),
        'Join everything into one file',
      ),
    ids.length > 0 &&
      h(
        'details',
        { open: app.prefs.open ?? ids.length < 3 },
        h(
          'summary',
          {
            onclick: e => {
              app.prefs.open = !e.currentTarget.parentNode.open;
              keepPrefs();
            },
          },
          h('b', 'Settings'),
          h('span', upper(names.join(', '))),
        ),
        h('div.fields', fields.map(make)),
      ),
  );
}

/** Draws the bar at the foot of a phone's screen. */
function renderBar() {
  const bar = $('bar');
  const f = shown();
  const j = f?.job;
  if (!app.files.length || !j || !['run', 'done'].includes(j.state)) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  if (j.state === 'run')
    swap(
      bar,
      h('i', { style: `width:${(j.p || 0) * 100}%` }),
      h('p', doing(j)),
      h('button.alt', { type: 'button', onclick: () => j.ctl.abort() }, 'Stop'),
    );
  else {
    const l = j.result.files;
    swap(
      bar,
      h('p', resultName(j)),
      h('button.go', { type: 'button', onclick: e => save(l, splitName(l[0].name).base, e.currentTarget) }, 'Download'),
    );
  }
}

/* ---------- preview ---------- */

/** What the preview is showing, so that it is only drawn again when that changes. */
let shownKey = '';
/** Counts previews, so that a slow one that is no longer wanted gives up. */
let viewSeq = 0;
/** Frees what the last preview held. */
let viewClean = null;
/** Draws the preview of the result or of the original. */
function renderPreview() {
  const host = $('preview');
  const f = shown();
  const j = f?.job;
  if (!f || f.state !== 'ready') {
    if (shownKey) {
      shownKey = '';
      viewSeq++;
      viewClean?.();
      swap(host);
    }
    return;
  }
  const done = j?.state === 'done';
  const which = f.joint ? 'result' : done && app.view === 'result' ? 'result' : 'original';
  const busy = j && ['run', 'wait'].includes(j.state);
  if (busy && shownKey.startsWith(f.id + '|result')) {
    host.querySelector('.view')?.style.setProperty('opacity', '.45');
    return;
  }
  if (f.joint && !done) {
    shownKey = '';
    swap(host);
    return;
  }
  const key = `${f.id}|${which}|${which === 'result' ? j.key : ''}|${done}`;
  if (key === shownKey) return;
  shownKey = key;
  viewClean?.();
  viewClean = null;
  const box = h(`div.view${done && !f.joint ? '' : '.solo'}`, {
    tabindex: 0,
    role: 'region',
    'aria-label': which === 'result' ? 'Preview of the result' : 'Your file',
  });
  const tab = (v, l) =>
    h(
      'button',
      {
        type: 'button',
        id: 'v-' + v,
        'aria-pressed': String(which === v),
        onclick: () => {
          app.view = v;
          renderPreview();
        },
      },
      l,
    );
  const laid =
    which === 'result' &&
    { docx: 'Word', odt: 'LibreOffice', rtf: 'Your word processor', epub: 'Your reading app', pptx: 'PowerPoint' }[j.target];
  swap(
    host,
    done && !f.joint && h('div.tabs', { role: 'group', 'aria-label': 'Preview' }, tab('result', 'Result'), tab('original', 'Original')),
    box,
    laid &&
      h(
        'p.soft.under',
        `The preview shows the content. ${laid} lays out the ${j.target === 'pptx' ? 'slides' : 'pages'} when you open the file.`,
      ),
  );
  const seq = ++viewSeq;
  const alive = () => seq === viewSeq && box.isConnected;
  const wait = h('div.wait', 'Preparing the preview…');
  const slow = setTimeout(() => {
    if (alive() && !box.firstChild) box.append(wait);
  }, 250);
  (which === 'result' ? viewResult(box, f, j, alive) : viewOriginal(box, f, alive))
    .then(
      clean => {
        if (alive()) {
          wait.remove();
          viewClean = clean || null;
        } else clean?.();
      },
      e => {
        if (alive())
          swap(box, h('div.wait', which === 'result' ? 'This result has no preview, but the file is ready to download.' : messageOf(e)));
      },
    )
    .finally(() => clearTimeout(slow));
}
/** A policy for previews of web pages: nothing runs, and nothing is loaded. */
const NO_NETWORK =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">';
/** The previews, one for each way of showing a result. */
const view = {
  /** Text as it is, up to a length that the browser shows without trouble. */
  text(box, text, wide) {
    const cut = text.length > 150000;
    box.append(h(`pre${wide ? '.wide' : ''}`, cut ? text.slice(0, 150000) : text));
    if (cut) box.append(h('p.cut', 'The preview stops here. The file itself is complete.'));
  },
  /** Several text files, such as one CSV per sheet, with a tab for each. */
  texts(box, files, wide) {
    const list = files.filter(f => f.text !== undefined).slice(0, 40);
    const host = h('div');
    const put = i => {
      host.replaceChildren();
      view.text(host, list[i].text, wide);
    };
    const tabs = h(
      'div.gridtabs',
      list.map((f, i) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(!i),
            onclick: e => {
              tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
              put(i);
            },
          },
          f.name,
        ),
      ),
    );
    box.append(tabs, host);
    put(0);
  },
  /** A web page, in a frame that runs nothing and loads nothing from the network, whatever the page contains. */
  html(box, html) {
    const f = h('iframe', { sandbox: '', title: 'Preview' });
    f.srcdoc = html
      .replace(/<a (?=[^>]*href=["']?(?!["']?#))/gi, '<a target="_blank" ')
      .replace(/^(\s*<!doctype[^>]*>)?/i, m => m + NO_NETWORK);
    box.style.overflow = 'hidden';
    box.append(f);
  },
  /** The beginning of a document, shown as a web page. */
  async doc(box, doc) {
    let cut = doc.blocks.length > 500;
    const blocks = doc.blocks
      .slice(0, 500)
      .map(b => (b.t === 'table' && b.rows.length > 300 ? ((cut = true), { ...b, rows: b.rows.slice(0, 300) }) : b));
    const d = await preparePictures(cut ? { ...doc, blocks } : doc, {
      allow: ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/avif'],
    });
    const { text } = await writeHtml(d);
    view.html(
      box,
      cut ? text.replace('</body>', '<p style="color:#666">The preview stops here. The file itself is complete.</p></body>') : text,
    );
  },
  /** The pages of a PDF. Each is drawn when it comes near the visible part, and forgotten when many others were drawn after it. */
  async pdf(box, src, alive) {
    const first = (await src.pdf.getPage(1)).getViewport({ scale: 1 });
    if (!alive()) return;
    const list = h('div.pages');
    const n = Math.min(src.pages, 300);
    const shownPages = new Map();
    let busy = false;
    const todo = new Set();
    const draw = async () => {
      if (busy) return;
      busy = true;
      try {
        while (todo.size && alive()) {
          const s = [...todo].pop();
          todo.delete(s);
          if (s.firstChild) continue;
          let c;
          try {
            const page = await src.pdf.getPage(+s.dataset.n);
            const v = page.getViewport({ scale: 1 });
            const scale = Math.min(3, (s.clientWidth / v.width) * Math.min(devicePixelRatio || 1, 2));
            s.style.aspectRatio = `${v.width}/${v.height}`;
            c = await renderPdfPage(src, +s.dataset.n, scale);
          } catch {
            c = h('p.soft', 'This page cannot be shown.'); // it is damaged, or the file was closed meanwhile
          }
          if (!alive()) return;
          s.replaceChildren(c);
          shownPages.set(s, true);
          if (shownPages.size > 14) {
            const old = shownPages.keys().next().value;
            old.replaceChildren();
            shownPages.delete(old);
            watch.unobserve(old);
            watch.observe(old);
          }
        }
      } finally {
        busy = false;
      }
    };
    const watch = new IntersectionObserver(
      list => {
        for (const e of list)
          if (e.isIntersecting && !e.target.firstChild) todo.add(e.target);
          else if (!e.isIntersecting) todo.delete(e.target);
        draw();
      },
      { root: box, rootMargin: '500px 0px' },
    );
    for (let i = 1; i <= n; i++) {
      const s = h('div', {
        'data-n': i,
        role: 'img',
        'aria-label': `Page ${i} of ${src.pages}`,
        style: `aspect-ratio:${first.width}/${first.height}`,
      });
      list.append(s);
      watch.observe(s);
    }
    box.append(list);
    if (n < src.pages) box.append(h('p.cut', `The preview shows the first ${n} pages.`));
    return () => watch.disconnect();
  },
  /** Pictures below each other, with their names. */
  pictures(box, list) {
    const urls = [];
    const wrap = h(
      'div.pages',
      list.map(p => {
        const u = p.url || URL.createObjectURL(new Blob([p.bytes], { type: p.mime }));
        if (!p.url) urls.push(u);
        return h('figure', h('img', { src: u, alt: p.name || 'Picture' }), p.name && h('figcaption', p.name));
      }),
    );
    box.append(wrap);
    return () => urls.forEach(u => URL.revokeObjectURL(u));
  },
  /** The first rows of a workbook, with a tab for each sheet. */
  grid(box, book) {
    const sheets = book.sheets.filter(s => s.rows.length);
    const host = h('div');
    const put = i => {
      const s = trimSheet(typeSheet({ ...sheets[i], rows: sheets[i].rows.slice(0, 1200) }));
      const total = sheets[i].rows.length;
      const cols = Math.min(40, s.rows[0]?.length || 0);
      const max = 200;
      const from = s.head ? 1 : 0;
      const body = s.rows.slice(from, from + max);
      const num = v => typeof v === 'number';
      const names = s.head ? s.rows[0].slice(0, cols).map((_, c) => showCell(s, 0, c)) : Array.from({ length: cols }, (_, c) => colName(c));
      host.replaceChildren(
        h(
          'table.grid',
          h(
            'thead',
            h(
              'tr',
              h('th.no', h('span.unseen', 'Row')),
              names.map(n => h('th', n)),
            ),
          ),
          h(
            'tbody',
            body.map((row, r) =>
              h(
                'tr',
                h('th.no', String(r + from + 1)),
                Array.from({ length: cols }, (_, c) => h(num(row[c]) || row[c] instanceof Date ? 'td.n' : 'td', formatted(s, r + from, c))),
              ),
            ),
          ),
        ),
      );
      const more = total - from - body.length;
      const wider = (s.rows[0]?.length || 0) - cols;
      if (more > 0 || wider > 0)
        host.append(
          h(
            'p.cut',
            `The preview shows ${more > 0 ? `the first ${max} of ${plural(total - from, 'row')}` : ''}${more > 0 && wider > 0 ? ' and ' : ''}${wider > 0 ? `the first 40 of ${plural(s.rows[0].length, 'column')}` : ''}.`,
          ),
        );
    };
    if (sheets.length > 1) {
      const tabs = h(
        'div.gridtabs',
        sheets.map((s, i) =>
          h(
            'button',
            {
              type: 'button',
              'aria-pressed': String(!i),
              onclick: e => {
                tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
                put(i);
              },
            },
            s.name,
          ),
        ),
      );
      box.append(tabs);
    }
    box.append(host);
    if (sheets.length) put(0);
  },
  /** Slides as they are planned, without PowerPoint's exact layout. */
  async slides(box, doc, shape) {
    const [W, H] = shape === '4:3' ? [10, 7.5] : [13.333, 7.5];
    const plan = planSlides(await preparePictures(doc), W, H);
    const ctx = { images: 'embed', plain: true, addImage: () => '' };
    if (hasMath(doc)) ctx.mathml = await mathEngine();
    const wrap = h('div.pages');
    const one = async blocks => (await writeHtml({ kind: 'doc', meta: {}, notes: doc.notes || {}, blocks }, { style: 'bare' })).text;
    for (const s of plan.slice(0, 60)) {
      const el = h(`section.slide${s.cover ? '.cover' : ''}`, { style: `aspect-ratio:${W}/${H}` });
      el.append(h('h4', plain(s.title || [])));
      const blocks = s.cover ? s.items || [] : s.kind === 'text' ? slideText(s.text) : [];
      if (s.pic) blocks.push(para([{ ...s.pic, w: undefined, h: undefined }]));
      if (s.pics) blocks.push(...s.pics.map(p => para([p])));
      if (s.table) blocks.push(s.table);
      if (s.code)
        blocks.push({
          t: 'code',
          lang: '',
          text: s.code.map(plain).join('\n'),
          parts: s.code.flatMap((l, k) => [...(k ? [{ v: '\n' }] : []), ...l]),
        });
      const part = harmless(new DOMParser().parseFromString(await one(blocks), 'text/html').body);
      part.querySelectorAll('img').forEach(i => {
        i.removeAttribute('width');
        i.removeAttribute('height');
        if (!i.src.startsWith('data:')) i.remove();
      });
      el.append(...part.childNodes);
      wrap.append(el);
      await maybeBreathe();
    }
    box.append(wrap);
  },
};
/** A cell the way a spreadsheet will show it, for the formats this page itself writes. */
function formatted(s, r, c) {
  const v = s.rows[r]?.[c];
  const z = s.fmt?.[r]?.[c];
  const shown = s.disp?.[r]?.[c];
  if (shown !== undefined && shown !== null) return shown;
  if (!z || z === 'General') return showCell(s, r, c);
  if (typeof v === 'number') {
    const m = /^((?:"[^"]*"|\\.|[^#0"\\])*)([#0][#0,]*)(?:\.(0+))?(%?)((?:"[^"]*"|\\.|[^#0"\\])*)$/.exec(z.split(';')[0]);
    if (!m) return showCell(s, r, c);
    const lit = t => t.replace(/"([^"]*)"|\\(.)/g, '$1$2');
    const d = (m[3] || '').length;
    return (
      (v < 0 ? '-' : '') +
      lit(m[1]) +
      Math.abs(m[4] ? v * 100 : v).toLocaleString('en-US', {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
        useGrouping: m[2].includes(','),
      }) +
      m[4] +
      lit(m[5])
    );
  }
  if (v instanceof Date) {
    const p = {
      yyyy: v.getUTCFullYear(),
      mmm: MONTHS[v.getUTCMonth()].replace(/^./, x => x.toUpperCase()),
      mm: pad2(v.getUTCMonth() + 1),
      dd: pad2(v.getUTCDate()),
      d: v.getUTCDate(),
      hh: pad2(v.getUTCHours()),
      ss: pad2(v.getUTCSeconds()),
    };
    return z.replace(/hh:mm/, `hh:${pad2(v.getUTCMinutes())}`).replace(/yyyy|mmm|mm|dd|hh|ss|\bd\b/g, k => p[k] ?? k);
  }
  return showCell(s, r, c);
}
/** The lines of a planned slide as ordinary blocks, for the preview. */
function slideText(rows) {
  const out = [];
  let list = null;
  for (const r of rows) {
    if (r.bullet) {
      (list ||= (out.push({ t: 'list', ordered: typeof r.bullet === 'object', items: [] }), out[out.length - 1])).items.push({
        blocks: [para(r.c)],
      });
    } else {
      list = null;
      out.push(para(r.head ? r.c.map(x => (x.t === 'text' ? { ...x, b: true } : x)) : r.c));
    }
  }
  return out;
}
/** Shows a file as it was opened. */
async function viewOriginal(box, f, alive) {
  const s = f.src;
  if (s.kind === 'pdf') return view.pdf(box, await s.pdf(), alive);
  if (s.kind === 'image')
    return viewPictures(
      box,
      (await s.picture()).frames.map(x => ({ canvas: x.canvas, bytes: x.bytes, mime: x.mime })),
      alive,
    );
  if (s.kind === 'book') {
    const b = await s.book({ ...chosenFor(f), sheet: 'all' });
    return alive() ? view.grid(box, b) : null;
  }
  if (s.kind === 'data' || s.fmt === 'md' || s.fmt === 'txt') return view.text(box, s.text);
  if (s.fmt === 'html') return view.html(box, s.text);
  const d = await s.doc({});
  if (alive()) await view.doc(box, d);
}
/** Shows pictures, turning formats that the browser cannot display into PNG or JPEG first. */
async function viewPictures(box, list, alive) {
  const out = [];
  for (const p of list.slice(0, 40)) {
    if (p.bytes && /^image\/(png|jpeg|webp|gif|bmp|x-icon|svg\+xml|avif)$/.test(p.mime)) out.push(p);
    else out.push({ name: p.name, ...(await encodePicture(p.canvas, 1600)) });
  }
  if (!alive()) return;
  const clean = view.pictures(box, out);
  if (list.length > 40) box.append(h('p.cut', `The preview shows the first 40 of ${plural(list.length, 'picture')}.`));
  return clean;
}
/** Shows what a conversion made. */
async function viewResult(box, f, j, alive) {
  const r = j.result;
  const t = j.target;
  const src = r.src || f.src;
  const first = r.files[0];
  const o = r.options || {};
  if (t === 'pdf' || t === 'spdf') {
    const p = await openPdf(first.bytes);
    const clean = await view.pdf(box, p, alive);
    return () => {
      clean?.();
      p.stop();
    };
  }
  if (TARGETS[t].line === 'image') {
    const list = r.files.filter(x => !x.extra);
    if (t === 'tiff') {
      const p = await openPicture(first.bytes, 'image/tiff');
      return viewPictures(
        box,
        p.frames.map(x => ({ canvas: x.canvas })),
        alive,
      );
    }
    return viewPictures(
      box,
      list.map(x => ({ bytes: x.bytes, mime: x.mime, name: list.length > 1 ? x.name : null })),
      alive,
    );
  }
  if (t === 'pptx') return view.slides(box, await sourceDoc(src, o, {}), o.shape);
  if (['docx', 'odt', 'rtf', 'epub'].includes(t)) return view.doc(box, await sourceOrPicture(src, o, {}));
  if (t === 'html') {
    if (first.text.length > 5e6) return view.doc(box, await sourceOrPicture(src, o, {}));
    const pics = Object.fromEntries(r.files.filter(x => x.extra).map(x => [x.name, dataUri(x.bytes, x.mime)]));
    return view.html(
      box,
      first.text.replace(/src="([^"]+)"/g, (m, u) => (pics[u] ? `src="${pics[u]}"` : m)),
    );
  }
  if (['xlsx', 'xls', 'ods', 'sqlite', 'parquet'].includes(t)) {
    const b = r.book || (await src.book(o));
    return alive() ? view.grid(box, b) : null;
  }
  const wide = ['csv', 'tsv', 'txt'].includes(t) && !/[^\n]{400}/.test(first.text.slice(0, 20000));
  return r.files.filter(x => x.text !== undefined).length > 1 ? view.texts(box, r.files, wide) : view.text(box, first.text, wide);
}

/* ---------- the lines: the map at the start, and the route of the current conversion ---------- */

/** A small train seen from the side, with three windows, drawn around 0,0. */
const TRAIN = ['M-19-10h26q13 0 13 13v3q0 4-4 4h-35q-3 0-3-3v-14q0-3 3-3z', 'M-17-6v6h7v-6zM-7-6v6h7v-6zM3-6v6h11q-2-6-8-6z'];
/** An SVG path element. */
const svgPath = (d, props) => {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  for (const [k, v] of Object.entries(props)) p.setAttribute(k, v);
  return p;
};
/** Draws the coloured lines on the start page, from the real positions of the format names. */
function drawMap() {
  const host = $('start');
  if (host.hidden) return;
  const H = host.getBoundingClientRect();
  const small = innerWidth < 680;
  const w = small ? 8 : 12;
  const step = w + (small ? 4 : 5);
  const cut = small ? 10 : 18;
  const groups = [...$('map').children].map(g => {
    const a = g.querySelector('.stop').getBoundingClientRect();
    const z = [...g.querySelectorAll('.stop')].pop().getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(g.querySelector('.stop')).paddingLeft);
    return {
      line: g.dataset.line,
      x: a.left - H.left + pad + 9,
      top: g.getBoundingClientRect().top - H.top,
      end: z.top - H.top + z.height / 2,
    };
  });
  // lines for a lower row run beside the ones above them, and nothing ever crosses
  for (const g of groups) {
    g.row = groups.filter(q => Math.abs(q.x - g.x) < 4 && q.top < g.top - 4).length;
    g.lane = g.x - g.row * step;
  }
  const top = Math.min(...groups.map(g => g.top)) - (small ? 12 : 16);
  swap(
    $('lines'),
    [...groups]
      .sort((a, b) => a.lane - b.lane)
      .map((g, i) => {
        const y = top - i * step;
        const jog = g.x - g.lane;
        return svgPath(`M-20 ${y}H${g.lane - cut}l${cut} ${cut}${jog ? `V${g.top}l${jog} ${jog}` : ''}V${g.end}`, {
          'data-line': g.line,
          'stroke-width': w,
          pathLength: 1,
        });
      }),
  );
}
/** Draws the line above the columns, with the train as progress marker. */
function drawRoute() {
  const host = $('desk');
  if (host.hidden) return;
  const H = host.getBoundingClientRect();
  const W = host.clientWidth;
  const [a, b, c] = [...host.querySelectorAll('.st')].map(s => {
    const r = s.getBoundingClientRect();
    return [r.left - H.left + r.width / 2, r.top - H.top + r.height / 2];
  });
  const go = ([x0, y0], [x1, y1]) =>
    Math.abs(y0 - y1) < 2 ? `H${x1}` : Math.abs(x0 - x1) < 2 ? `V${y1}` : `V${y1 - Math.abs(x1 - x0)}L${x1} ${y1}`;
  const last = Math.abs(b[1] - c[1]) < 2;
  const f = shown() || (app.sel === 'all' ? ready()[0] : current());
  const one = app.sel === 'all' && uniq(ready().map(x => FORMATS[x.src.fmt].line)).length > 1;
  const from = one ? 'var(--ink)' : f?.src ? `var(--${FORMATS[f.src.fmt].line})` : 'var(--rule)';
  const t = app.sel === 'all' ? app.allTarget : f?.target;
  const to = t ? `var(--${TARGETS[t].line})` : 'var(--rule)';
  const j = shown()?.job;
  const list = app.sel === 'all' && !app.join ? ready().filter(x => x.job) : [];
  const p = list.length
    ? list.filter(x => x.job.state === 'done').length / list.length
    : j?.state === 'done'
      ? 1
      : j?.state === 'run'
        ? (j.p ?? 0.5)
        : 0;
  const second = `M${b[0]} ${b[1]}${go(b, c)}${last ? `H${W}` : ''}`;
  const svg = $('route');
  const w = { 'stroke-width': 12 };
  const track = svgPath(second, { ...w, style: `stroke:${t && p >= 1 ? to : 'var(--rule)'}` });
  const parts = [svgPath(`M-20 ${a[1]}H${a[0]}${go(a, b)}`, { ...w, style: `stroke:${from}` }), track];
  if (t && p < 1 && (j?.state === 'run' || list.length)) {
    const part = svgPath(`M${b[0]} ${b[1]}${go(b, c)}`, { ...w, style: `stroke:${to}` });
    const len = part.getTotalLength();
    const at = Math.max(18, len * p);
    part.setAttribute('stroke-dasharray', `${at} ${len + 20}`);
    const q = part.getPointAtLength(Math.min(at, len));
    const flat = last;
    parts.push(
      part,
      ...TRAIN.map((d, i) =>
        svgPath(d, { class: i ? 'pane' : 'train', transform: `translate(${q.x} ${q.y})${flat ? '' : ' rotate(90)'}` }),
      ),
    );
  }
  swap(svg, parts);
  const end = host.querySelectorAll('.st')[2];
  end.style.background = t && p >= 1 ? to : '';
}

/* ---------- guidance on the page ---------- */

/** The advice under "Which format should you choose?": the goal, the format, and the reason. */
const GOALS = [
  ['Change the text of a PDF', 'docx', 'Text, lists and tables come back as normal, editable content.'],
  ['Give a document to an AI tool', 'md', 'Small and clean, and it keeps headings, links and tables.'],
  ['Send something that looks the same for everyone', 'pdf', 'The fonts are built in, so nothing moves.'],
  ['Put a document on a website', 'html', 'Choose “Clean code only” to paste it into a site editor.'],
  ['Read on a phone or e-reader', 'epub', 'The text reflows to the size you like.'],
  ['Turn notes into slides', 'pptx', 'Each heading becomes a slide, and lists become bullets.'],
  ['Work with numbers from a PDF or web page', 'xlsx', 'Numbers and dates become real values you can add up.'],
  ['Move a table between two programs', 'csv', 'Almost everything can read it.'],
  ['Use a table in code', 'json', 'You get one record per row, named by column.'],
  ['Load a table into a database', 'sql', 'Choose SQLite for one ready-made file, or Parquet for analysis.'],
  ['Search or copy from a scan', 'spdf', 'The pages look the same, with the words added underneath.'],
  ['Share photos from an iPhone', 'jpg', 'HEIC opens on Apple devices; JPG opens everywhere.'],
];
/** Shorter names for the map. */
const STOP = {
  doc: 'Word .doc',
  odt: 'ODT',
  ppt: 'PPT slides',
  odp: 'ODP slides',
  msg: 'Outlook',
  mht: 'Saved page',
  ipynb: 'Notebook',
  srt: 'SRT',
  vtt: 'WebVTT',
  xls: 'Excel .xls',
  xlsb: 'Excel .xlsb',
  ods: 'ODS',
  numbers: 'Numbers',
};
/** Fills in the map, the advice, the format list, the samples and the credits. */
function buildGuide() {
  const all = Object.values(FORMATS);
  $('map').append(
    ...Object.entries(LINES).map(([l, name]) =>
      h(
        'div',
        { 'data-line': l },
        h('h2', name),
        h(
          'ul',
          all
            .filter(f => f.line === l)
            .map(f =>
              h(
                'li',
                h(
                  `button.stop${f.opens && f.saves ? '' : f.opens ? '.tick' : '.square'}`,
                  { type: 'button', onclick: () => aboutFormat(f.id) },
                  STOP[f.id] || f.name,
                ),
              ),
            ),
        ),
      ),
    ),
  );
  $('goals').append(...GOALS.map(([goal, id, text]) => h('li', h('b', goal), h('span.bul', TARGETS[id].name), h('span', text))));
  const table = () => {
    const q = $('find').value.trim().toLowerCase().replace(/^\./, '');
    const groups = Object.entries(LINES)
      .map(([l, name]) => [
        l,
        name,
        all.filter(f => f.line === l && (!q || [f.name, f.id, ...f.exts, f.good, f.watch, name].join(' ').toLowerCase().includes(q))),
      ])
      .filter(g => g[2].length);
    const lab = t => h('span.lab', t + ' ');
    swap(
      $('table'),
      groups.length
        ? groups.map(([l, name, list]) =>
            h(
              'details',
              { 'data-line': l, open: !!q || innerWidth >= 680 },
              h('summary', name, h('span', plural(list.length, 'format'))),
              h(
                'table',
                h(
                  'tbody',
                  list.map(f =>
                    h(
                      'tr',
                      h('th', { scope: 'row' }, h('div', h('span.bul', f.ext.toUpperCase()), h('span', f.name))),
                      h('td.ext', f.exts.map(e => '.' + e).join(' ')),
                      h('td.yn', f.opens && f.saves ? 'Opens and saves' : f.opens ? 'Opens' : 'Saves'),
                      h('td', lab('Good for:'), f.good),
                      h('td', f.watch && [lab('Watch for:'), f.watch]),
                    ),
                  ),
                ),
              ),
            ),
          )
        : h('p', `No format matches “${$('find').value}”. Try an extension such as docx, or a program such as Excel.`),
    );
  };
  table();
  $('find').addEventListener('input', table);
  $('samples').append(
    ...SAMPLES.map(([label, id, make]) =>
      h(
        'button',
        {
          type: 'button',
          onclick: async e => {
            const b = e.currentTarget;
            b.disabled = true;
            try {
              await addFiles([await make()]);
            } finally {
              b.disabled = false;
            }
          },
        },
        badge(id),
        label,
      ),
    ),
  );
  $('credits')
    .querySelector('ul')
    .append(...CREDITS.map(([name, use, licence, url]) => h('li', h('a', { href: url }, name), `, ${use}. ${licence}.`)));
  $('show-licences').onclick = async () => {
    const p = $('licences');
    p.hidden = false;
    p.textContent = 'Unpacking…';
    p.textContent = new TextDecoder().decode(await Packs.bytes('notices'));
    $('show-licences').hidden = true;
    p.focus();
  };
}
/** Opens the box with details about one format. */
function aboutFormat(id) {
  const f = FORMATS[id];
  const d = $('about');
  const fake = { kind: kindOf(id), fmt: id, info: { tables: 1 } };
  const goes = f.opens ? targetsFor(fake).all : [];
  swap(
    d,
    h('div.top', { 'data-line': f.line }, h('span.bul', f.ext.toUpperCase()), h('h2', { id: 'about-title' }, f.name)),
    h(
      'dl',
      h('dt', 'Good for'),
      h('dd', f.good),
      f.watch && [h('dt', 'Watch for'), h('dd', f.watch)],
      h('dt', 'Files'),
      h('dd', f.exts.map(e => '.' + e).join(', ')),
      h('dt', 'Here'),
      h(
        'dd',
        f.opens && f.saves
          ? 'Can be opened and saved.'
          : f.opens
            ? 'Can be opened and converted, but not saved.'
            : 'Can be saved, but not opened.',
      ),
    ),
    goes.length > 0 &&
      h(
        'div',
        h('p', { style: 'font-weight:700;margin-bottom:8px' }, 'It can become'),
        h(
          'div.goes',
          goes.map(t => badge(t)),
        ),
      ),
    h(
      'p.row',
      f.opens &&
        h(
          'button.go',
          {
            type: 'button',
            onclick: () => {
              d.close();
              pickFiles(f.exts.map(e => '.' + e).join(','));
            },
          },
          `Choose ${/^([AEIO]|S[QRV]|X)/.test(f.name) ? 'an' : 'a'} ${f.name} file`,
        ),
      h('button.alt', { type: 'button', onclick: () => d.close() }, 'Close'),
    ),
  );
  d.showModal();
}

/** The libraries and typefaces inside the page. */
const CREDITS = [
  ['PDF.js', 'reads and draws PDFs', 'Apache 2.0', 'https://github.com/mozilla/pdf.js'],
  ['SheetJS', 'reads Excel, Numbers and dBase files', 'Apache 2.0', 'https://sheetjs.com'],
  ['Tesseract', 'reads text in scans', 'Apache 2.0', 'https://github.com/tesseract-ocr/tesseract'],
  ['SQLite and sql.js', 'databases', 'Public domain and MIT', 'https://github.com/sql-js/sql.js'],
  ['hyparquet', 'Parquet files', 'MIT', 'https://github.com/hyparam/hyparquet'],
  ['libheif', 'iPhone photos', 'LGPL 3.0, used unchanged', 'https://github.com/strukturag/libheif'],
  ['UTIF2', 'TIFF pictures', 'MIT', 'https://github.com/photopea/UTIF.js'],
  ['marked', 'Markdown', 'MIT', 'https://github.com/markedjs/marked'],
  ['Mermaid', 'diagrams', 'MIT', 'https://github.com/mermaid-js/mermaid'],
  ['highlight.js', 'colours for code', 'BSD 3-clause', 'https://highlightjs.org'],
  ['gemoji', 'emoji names', 'MIT', 'https://github.com/wooorm/gemoji'],
  ['Temml', 'formulas', 'MIT', 'https://temml.org'],
  ['js-yaml', 'YAML', 'MIT', 'https://github.com/nodeca/js-yaml'],
  ['smol-toml', 'TOML', 'BSD 3-clause', 'https://github.com/squirrelchat/smol-toml'],
  ['fflate', 'ZIP archives', 'MIT', 'https://github.com/101arrowz/fflate'],
  ['Figtree and Source Sans, Serif and Code', 'typefaces', 'SIL Open Font Licence', 'https://openfontlicense.org'],
  ['DejaVu Sans', 'symbols in PDFs', 'Bitstream Vera licence', 'https://dejavu-fonts.github.io'],
];

/* ---------- samples, made by the converter itself ---------- */

/** The text of the sample report. */
const SAMPLE_REPORT = `# Ferry service review\n\nHarbour Lines, winter season\n\nPassenger numbers rose **18%** this winter, and two routes now run full on weekday mornings. This report explains where the growth came from and what it would cost to add a fourth vessel.[^1]\n\n## What changed\n\n- The North loop gained a sailing at 06:40\n- Tickets now work on buses for 90 minutes\n- Pier 4 reopened in *November*\n  - New shelter and lighting\n  - Step-free boarding\n\n## Cost by route\n\n| Route | Trips | Cost per trip | Total |\n| --- | ---: | ---: | ---: |\n| North loop | 1,204 | $85.50 | $102,942.00 |\n| Airport | 960 | $112.00 | $107,520.00 |\n| Island express | 310 | $240.25 | $74,477.50 |\n\nFuel is the largest single cost. The Island express uses three times as much per trip as the North loop, because it crosses open water.\n\n## What we recommend\n\n1. Charter a fourth vessel for the spring\n2. Measure the load on every sailing for eight weeks\n3. Decide on a purchase in June\n\n> A sailing that is 85% full feels full to the people standing.\n\n[^1]: Figures are invented for this sample.\n`;
/** The sample files, made by the converter itself when they are opened. */
const SAMPLES = [
  ['Report', 'pdf', async () => ({ name: 'Sample report.pdf', bytes: await writePdf(await docFromMarkdown(SAMPLE_REPORT, {}), {}) })],
  [
    'Orders',
    'xlsx',
    async () => {
      const d = (m, x) => new Date(Date.UTC(2026, m - 1, x));
      const z = '$#,##0.00';
      const rows = [
        ['Order', 'Customer', 'Date', 'Quantity', 'Unit price', 'Total'],
        ['00123', 'Åsa Nyström', d(1, 5), 3, 19.99],
        ['00124', 'José García', d(1, 14), 10, 5.5],
        ['00125', 'Li Wei', d(2, 1), 1, 1250],
        ['00126', 'Priya Shah', d(2, 9), 24, 2.75],
      ];
      const fx = [];
      const fmt = [];
      for (let r = 1; r < rows.length; r++) {
        rows[r][5] = +(rows[r][3] * rows[r][4]).toFixed(2);
        fx[r] = [];
        fx[r][5] = `D${r + 1}*E${r + 1}`;
        fmt[r] = [null, null, 'yyyy-mm-dd', null, z, z];
      }
      const stock = [
        ['Item', 'In stock', 'Reorder at'],
        ['Fender', 14, 6],
        ['Mooring rope', 3, 5],
        ['Life jacket', 60, 40],
      ];
      return {
        name: 'Sample orders.xlsx',
        bytes: await writeXlsx(
          mkBook(
            [
              { name: 'Orders', rows, head: true, fx, fmt },
              { name: 'Stock', rows: stock, head: true },
            ],
            { title: 'Sample orders' },
          ),
        ),
      };
    },
  ],
  [
    'Scanned letter',
    'jpg',
    async () => {
      const c = makeCanvas(1240, 1100);
      const x = c.getContext('2d');
      x.fillStyle = '#f4f1e8';
      x.fillRect(0, 0, 1240, 1100);
      x.translate(620, 550);
      x.rotate(-0.006);
      x.translate(-620, -550);
      x.fillStyle = '#23211d';
      const line = (s, y, f = '30px Georgia, serif', l = 120) => {
        x.font = f;
        x.fillText(s, l, y);
      };
      line('Harbour Lines', 150, 'bold 48px Georgia, serif');
      line('Pier 4, Kajen 12, 411 03 Harbour City', 196, '24px Georgia, serif');
      line('9 March 2026', 290);
      line('Dear Ms Shah,', 370);
      [
        'Thank you for your order of 24 mooring rings. They left our',
        'warehouse this morning and should reach you on Thursday.',
        '',
        'The invoice total is $66.00, due within 30 days. If anything',
        'is missing or damaged, please call us on 555 0142.',
      ].forEach((s, i) => line(s, 440 + i * 46));
      line('Kind regards,', 730);
      line('Mara Lindqvist', 790, 'italic 34px Georgia, serif');
      line('Customer service', 834, '24px Georgia, serif');
      return { name: 'Sample letter.jpg', bytes: await encodeImage(c, 'jpg', { quality: 0.82 }) };
    },
  ],
  [
    'Settings',
    'json',
    async () => ({
      name: 'Sample settings.json',
      bytes: utf8(
        JSON.stringify(
          {
            service: 'Harbour Lines',
            season: 'winter',
            open: true,
            office: { city: 'Harbour City', phone: '555 0142' },
            routes: [
              { id: 1, name: 'North loop', minutes: 25, stops: ['Pier 1', 'Pier 4', 'Market'] },
              { id: 2, name: 'Airport', minutes: 40, stops: ['Pier 1', 'Terminal'] },
              { id: 3, name: 'Island express', minutes: 55, stops: ['Pier 4', 'Island'] },
            ],
          },
          null,
          2,
        ),
      ),
    }),
  ],
];

/* ---------- starting up ---------- */

/** Phones and tablets grey out the types they do not know, so there any file can be chosen. */
const pickFiles = (accept, { folder = false, then = addFiles } = {}) => {
  const p = $('picker');
  p.webkitdirectory = folder;
  p.onchange = () => then(p.files);
  p.accept = folder || matchMedia('(pointer:coarse)').matches ? '' : accept || ACCEPT;
  p.value = '';
  p.click();
};
/** Pasted or typed text as a file, with its format worked out from the contents. */
const typedFile = (text, html) => {
  const rich =
    html &&
    /<(h[1-6]|table|ul|ol|b|strong|i|em|a |img|p)[\s>]/i.test(html) &&
    !/^\s*<(meta[^>]*>\s*)?<?(pre|div style="[^"]*monospace)/i.test(html);
  if (rich) return { name: 'Pasted text.html', bytes: utf8(html) };
  const b = utf8(text);
  let ext = 'txt';
  try {
    ext = FORMATS[detectFormat(b, 'Pasted text')]?.ext || 'txt';
  } catch {
    /* plain text */
  }
  return { name: `Pasted text.${ext}`, bytes: b };
};
{
  buildGuide();
  drawMap();
  $('choose').onclick = $('add').onclick = () => pickFiles();
  $('picker').onchange = e => addFiles(e.target.files);
  $('clear').onclick = startOver;
  $('settings').onsubmit = e => e.preventDefault();
  $('home').onclick = e => {
    e.preventDefault();
    scrollTo({ top: 0 });
  };
  let pastedHtml = '';
  const typing = $('typing');
  const typed = $('typed');
  $('paste').onclick = () => {
    typed.value = '';
    pastedHtml = '';
    typing.showModal();
    typed.focus();
  };
  typed.addEventListener('paste', e => {
    if (e.clipboardData.files.length) {
      e.preventDefault();
      e.stopPropagation();
      typing.close();
      addFiles(e.clipboardData.files);
      return;
    }
    if (!typed.value) pastedHtml = e.clipboardData.getData('text/html');
  });
  typed.addEventListener('input', e => {
    if (e.inputType !== 'insertFromPaste') pastedHtml = '';
  });
  $('use-typed').onclick = () => {
    if (!typed.value.trim() && !pastedHtml) {
      typed.focus();
      return;
    }
    typing.close();
    addFiles([typedFile(typed.value, pastedHtml)]);
  };
  addEventListener('paste', e => {
    if (e.target.closest?.('input,textarea,select,dialog')) return;
    const d = e.clipboardData;
    const files = [...d.files];
    if (files.length) {
      e.preventDefault();
      addFiles(files);
      return;
    }
    const text = d.getData('text/plain');
    const html = d.getData('text/html');
    if (text.trim() || html) {
      e.preventDefault();
      addFiles([typedFile(text, html)]);
    }
  });
  let deep = 0;
  const files = e => [...(e.dataTransfer?.types || [])].includes('Files');
  const over = on => {
    $('drop').hidden = !on;
  };
  addEventListener('dragenter', e => {
    if (!files(e)) return;
    e.preventDefault();
    deep++;
    over(true);
  });
  addEventListener('dragover', e => {
    if (files(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });
  addEventListener('dragleave', e => {
    if (files(e) && --deep <= 0) {
      deep = 0;
      over(false);
    }
  });
  addEventListener('drop', async e => {
    if (!files(e)) return;
    e.preventDefault();
    deep = 0;
    over(false);
    addFiles(await dropped(e.dataTransfer));
  });
  for (const d of document.querySelectorAll('dialog'))
    d.addEventListener('click', e => {
      if (e.target === d) {
        const r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
      }
    });
  const redraw = new ResizeObserver(() => {
    drawMap();
    drawRoute();
  });
  redraw.observe($('top'));
  redraw.observe($('files'));
  document.fonts?.ready.then(() => {
    drawMap();
    drawRoute();
  });
  // a new version of the hosted page reloads it: small files and choices come back by themselves
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => {
    let room = 2e6;
    const state = keepState();
    const text = ([name, bytes]) => [name, bytesToB64(bytes)];
    state.files = state.files
      .filter(f => (room -= f.bytes.length + sum(f.beside.map(x => x[1].length))) > 0)
      .map(f => ({ ...f, bytes: bytesToB64(f.bytes), beside: f.beside.map(text), web: [] }));
    return state;
  });
  hot?.ready?.(state => {
    if (!state?.files?.[0]?.beside) return;
    const bytes = ([name, data]) => [name, b64ToBytes(data)];
    restoreState({ ...state, files: state.files.map(f => ({ ...f, bytes: b64ToBytes(f.bytes), beside: f.beside.map(bytes) })) });
  });
  if (globalThis.allowedSites?.length) finishWebLoad();
  document.documentElement.dataset.ready = 'yes';
}
