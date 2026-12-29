/**
 * @file Readers: Markdown, plain text and notebooks
 *
 * Reads Markdown, finds the structure of plain text, and reads Jupyter notebooks.
 */

/** The anchor name that GitHub gives a heading. */
const githubSlug = s =>
  String(s)
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

/** Reads Markdown: GitHub's dialect plus front matter, footnotes, formulas, ==marks==, H~2~O and x^2^. Goes through HTML, so raw HTML inside it works too. */
async function docFromMarkdown(text, env = {}) {
  await Packs.script('marked');
  text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const meta = {};
  const fm = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  if (fm && /^[\w"'-]+[ \t]*:/m.test(fm[1])) {
    try {
      await Packs.script('yaml');
      const y = YAML.load(fm[1]);
      if (isObj(y)) {
        const str = v =>
          v instanceof Date ? isoDate(v) : Array.isArray(v) ? v.map(str).join(', ') : isObj(v) ? v.name || JSON.stringify(v) : String(v);
        for (const [k, v] of Object.entries(y))
          if (v !== null && v !== undefined) {
            const key = k.toLowerCase();
            meta[{ authors: 'author', tags: 'keywords', summary: 'description', language: 'lang' }[key] || key] = str(v);
          }
        text = text.slice(fm[0].length);
      }
    } catch {
      /* not front matter after all */
    }
  }
  const notes = {};
  const q = s => esc(s);
  const span = (tex, display) => `<span data-tex="${q(tex.trim())}"${display ? ' data-display="1"' : ''}></span>`;
  // marked asks at every paragraph where the next piece of ours may start. Only this paragraph matters, so the search
  // stops at the blank line after it: searching the whole rest each time would take minutes in a long file.
  const starts = (level, sign) => s => {
    const end = level === 'block' ? s.indexOf('\n\n') : -1;
    const i = (end < 0 ? s : s.slice(0, end)).search(sign);
    return i < 0 ? undefined : i;
  };
  const rule = (name, level, sign, re, make) => ({
    name,
    level,
    start: starts(level, sign),
    tokenizer(src) {
      const m = re.exec(src);
      if (m) return { type: name, raw: m[0], m };
    },
    renderer(tok) {
      return make.call(this, tok.m, tok);
    },
  });
  const extensions = [
    rule('mathBlock', 'block', /\$\$|\\\[/, /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?:\n+|$)/, m => span(m[1] ?? m[2], true)),
    rule(
      'mathInline',
      'inline',
      /\$|\\\(/,
      /^(?:\$\$([^$\n][^$]*?)\$\$|\$(?![\s$])((?:\\.|[^$\\\n])*?[^\s\\$])\$(?!\d)|\\\(([\s\S]+?)\\\))/,
      m => span(m[1] ?? m[2] ?? m[3], false),
    ),
    rule('mark', 'inline', /==/, /^==(?=\S)([^=\n]+?\S?)==(?!=)/, m => `<mark>${q(m[1])}</mark>`),
    rule('supText', 'inline', /\^/, /^\^([^\s^[\]]{1,16})\^/, m => `<sup>${q(m[1])}</sup>`),
    // H~2~O is a subscript; ~words~ stays struck out as on GitHub
    {
      name: 'subText',
      level: 'inline',
      start: starts('inline', /~[\w+-]{1,4}~/),
      tokenizer(src, tokens) {
        const m = /^~([\w+-]{1,4})~(?!~)/.exec(src);
        const prev = tokens[tokens.length - 1]?.raw || '';
        if (m && /[\p{L}\p{N})\]]$/u.test(prev)) return { type: 'subText', raw: m[0], text: m[1] };
      },
      renderer: t => `<sub>${q(t.text)}</sub>`,
    },
    rule('noteRef', 'inline', /\[\^/, /^\[\^([^\]\s]+)\]/, m => `<sup data-note="${q(m[1])}"></sup>`),
    {
      name: 'noteDef',
      level: 'block',
      start: starts('block', /^\[\^[^\]]+\]:/m),
      tokenizer(src) {
        const m = /^\[\^([^\]\s]+)\]:[ \t]*((?:[^\n]*)(?:\n(?![ \t]*\n|\[\^)[^\n]+)*(?:\n+(?: {2,4}|\t)[^\n]+)*)(?:\n+|$)/.exec(src);
        if (m) {
          notes[m[1]] = m[2].replace(/\n(?: {2,4}|\t)/g, '\n');
          return { type: 'noteDef', raw: m[0] };
        }
      },
      renderer: () => '',
    },
  ];
  const md = new marked.Marked({ gfm: true, breaks: !!env.breaks, extensions });
  const toBlocks = src => {
    const d = new DOMParser().parseFromString(`<body>${md.parse(src)}</body>`, 'text/html');
    for (const b of d.querySelectorAll('blockquote > p:first-child')) {
      // GitHub call-outs
      const t = b.firstChild;
      const m = t?.nodeType === 3 && /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(t.data);
      if (m) {
        t.data = t.data.slice(m[0].length);
        const s = d.createElement('strong');
        s.textContent = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
        if (b.textContent.trim()) b.prepend(s, d.createElement('br'));
        else b.append(s);
      }
    }
    return docFromHtml(d, { ...env, mainOnly: false });
  };
  const doc = toBlocks(text);
  doc.meta = { ...doc.meta, ...meta };
  for (const id in notes) {
    const n = toBlocks(notes[id]);
    doc.notes[id] = n.blocks;
    doc.remoteImages += n.remoteImages;
  }
  eachBlock(doc.blocks, b => {
    if (b.t === 'h') b.id ||= undefined;
  });
  return tidyDoc(doc);
}
/** Enough Markdown signs in a .txt file to treat it as Markdown. */
function looksLikeMarkdown(t) {
  const s = t.slice(0, 40000);
  let n = 0;
  if (/^#{1,6} \S/m.test(s)) n += 2;
  if (/^```/m.test(s)) n += 2;
  if (/\*\*[^*\n]+\*\*/.test(s)) n++;
  if (/\[[^\]\n]+\]\((https?:|#|\.?\/)[^)\n]+\)/.test(s)) n += 2;
  if (/^\|.+\|\s*\n\|[\s:|-]+\|/m.test(s)) n += 3;
  if (/^[-*] \S/m.test(s)) n += 0.5;
  if (/^> \S/m.test(s)) n += 0.5;
  return n >= 2.5;
}

/* ---------- plain text ---------- */

/** Signs that start a bullet in plain text. */
const BULLET = /^[ \t]*([-*+•◦▪‣·–—]|[○●■□➢✓✔])[ \t]+(?=\S)/;
/** Numbers and letters that start a list item in plain text. */
const NUMBER = /^[ \t]*(?:(\d{1,3})[.)]|\((\d{1,3})\)|([a-zA-Z])\))[ \t]+(?=\S)/;

/** Finds the structure in plain text: underlined and capital headings, lists, wrapped paragraphs and text lined up in columns. */
function docFromText(text) {
  const blocks = [];
  text = text
    .replace(/^\ufeff/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ');
  text.split('\f').forEach((page, pi) => {
    if (pi) blocks.push({ t: 'page' });
    for (const chunk of page.split(/\n[ ]*\n+/)) {
      const lines = chunk
        .split('\n')
        .map(l => l.replace(/\s+$/, ''))
        .filter(Boolean);
      if (!lines.length) continue;
      // underlined headings
      if (lines.length === 2 && /^(=+|-{3,}|~{3,})$/.test(lines[1].trim()) && lines[0].trim().length < 120) {
        blocks.push(head(lines[1].trim()[0] === '=' ? 1 : 2, lines[0].trim()));
        continue;
      }
      if (lines.length === 1 && /^[ ]*([-*_=] ?){3,}$/.test(lines[0])) {
        blocks.push({ t: 'hr' });
        continue;
      }
      // columns lined up with spaces, or drawn boxes: keep exactly as typed
      const spaced = lines.filter(l => /\S {3,}\S/.test(l)).length;
      if (lines.length > 1 && (spaced >= lines.length * 0.6 || lines.some(l => /[│┌└├─]{2}|\+-{3,}/.test(l)))) {
        blocks.push({ t: 'code', lang: '', text: lines.join('\n') });
        continue;
      }
      // lists
      if (BULLET.test(lines[0]) || (NUMBER.test(lines[0]) && lines.filter(l => NUMBER.test(l)).length > 1)) {
        blocks.push(...textList(lines));
        continue;
      }
      const listAt = lines.findIndex((l, i) => i && BULLET.test(l));
      if (listAt > 0 && lines.length - listAt > 1) {
        blocks.push(textPara(lines.slice(0, listAt)), ...textList(lines.slice(listAt)));
        continue;
      }
      if (lines.length === 1 && isCapsHeading(lines[0].trim())) {
        blocks.push(head(2, lines[0].trim()));
        continue;
      }
      blocks.push(textPara(lines));
    }
  });
  let top = 9;
  for (const b of blocks) if (b.t === 'h') top = Math.min(top, b.level);
  if (top > 1 && top < 9) for (const b of blocks) if (b.t === 'h') b.level -= top - 1;
  return tidyDoc(mkDoc(blocks));
}
/** True for a short line in capitals that reads as a heading. */
const isCapsHeading = s =>
  s.length > 3 &&
  s.length < 80 &&
  /\p{Lu}{3}/u.test(s) &&
  s === s.toUpperCase() &&
  !/[.;,]$/.test(s) &&
  /\p{L}/u.test(s) &&
  !/\d{4,}/.test(s);
/** Lines of text as one paragraph. Hard-wrapped lines are joined, others keep their breaks. */
function textPara(lines) {
  const longest = most(lines, l => l.length);
  // hard-wrapped prose has lines of nearly equal length; anything else keeps its line breaks
  const wrapped =
    lines.length > 1 &&
    longest > 45 &&
    longest < 130 &&
    lines.slice(0, -1).every((l, i) => l.length + 1 + lines[i + 1].trim().split(' ')[0].length > longest * 0.82);
  const c = [];
  lines.forEach((l, i) => {
    if (i) c.push(wrapped ? run(lineGap(lines[i - 1], l)) : { t: 'br' });
    c.push(run(l.trim()));
  });
  return para(c);
}
/** Lines that start with bullets or numbers as a list, nested by their indent. */
function textList(lines) {
  const root = [];
  const stack = [];
  for (const l of lines) {
    const ind = /^ */.exec(l)[0].length;
    const b = BULLET.exec(l);
    const n = !b && NUMBER.exec(l);
    if (!b && !n) {
      const it = stack[stack.length - 1]?.item;
      if (it) it.blocks[0].c.push(run(' ' + l.trim()));
      else root.push(para(l.trim()));
      continue;
    }
    while (stack.length && ind < stack[stack.length - 1].ind) stack.pop();
    if (!stack.length || ind > stack[stack.length - 1].ind + 1) {
      const list = {
        t: 'list',
        ordered: !!n,
        start: n ? +(n[1] || n[2] || 1) : undefined,
        items: [],
        ...(n?.[3] ? { style: 'lower-alpha' } : {}),
      };
      (stack.length ? stack[stack.length - 1].item.blocks : root).push(list);
      stack.push({ ind, list });
    }
    const top = stack[stack.length - 1];
    const rest = l.slice((b || n)[0].length);
    const item = { blocks: [para(rest)] };
    const box = /^\[([ xX])\]\s+/.exec(rest);
    if (box) {
      item.checked = box[1] !== ' ';
      item.blocks = [para(rest.slice(box[0].length))];
    }
    top.list.items.push(item);
    top.item = item;
  }
  return root;
}

/* ---------- Jupyter notebooks ---------- */

/** Reads a Jupyter notebook: text, code and the saved results. */
async function docFromNotebook(text, env = {}) {
  const nb = JSON.parse(text);
  const blocks = [];
  const src = c => (Array.isArray(c) ? c.join('') : String(c ?? ''));
  const lang = nb.metadata?.language_info?.name || nb.metadata?.kernelspec?.language || 'python';
  const notes = {};
  let remote = 0;
  for (const cell of nb.cells || nb.worksheets?.[0]?.cells || []) {
    if (cell.cell_type === 'markdown' || cell.cell_type === 'heading') {
      const d = await docFromMarkdown(
        cell.cell_type === 'heading' ? '#'.repeat(cell.level || 1) + ' ' + src(cell.source) : src(cell.source),
        {
          ...env,
          resolve: p => {
            const a = cell.attachments?.[p.replace(/^attachment:/, '')];
            const k = a && Object.keys(a)[0];
            return k ? b64ToBytes(src(a[k])) : env.resolve?.(p);
          },
        },
      );
      append(blocks, d.blocks);
      Object.assign(notes, d.notes);
      remote += d.remoteImages || 0;
    } else if (cell.cell_type === 'code') {
      blocks.push({ t: 'code', lang, text: src(cell.source ?? cell.input) });
      for (const o of cell.outputs || []) {
        const d = o.data || o;
        const pic = ['image/png', 'image/jpeg'].find(k => d[k]);
        if (o.output_type === 'stream') blocks.push({ t: 'code', lang: '', output: true, text: src(o.text) });
        else if (o.output_type === 'error' || o.output_type === 'pyerr')
          blocks.push({ t: 'code', lang: '', output: true, text: `${o.ename}: ${o.evalue}` });
        else if (pic || d.png) {
          const bytes = b64ToBytes(src(d[pic] || d.png));
          blocks.push(para([fitImage({ t: 'img', bytes, mime: sniffImage(bytes) || pic, alt: src(d['text/plain']).slice(0, 80) })]));
        } else if (d['image/svg+xml']) {
          const t = src(d['image/svg+xml']);
          blocks.push(para([fitImage({ t: 'img', bytes: utf8(t), mime: 'image/svg+xml', alt: 'Chart' })]));
        } else if (d['text/html'] && /<table/i.test(src(d['text/html']))) append(blocks, docFromHtml(src(d['text/html'])).blocks);
        else if (d['text/latex'] || d.latex)
          blocks.push({
            t: 'math',
            tex: src(d['text/latex'] || d.latex)
              .trim()
              .replace(/^\$+|\$+$/g, '')
              .replace(/^\\begin\{equation\*?\}|\\end\{equation\*?\}$/g, ''),
          });
        else if (d['text/plain'] || d.text) blocks.push({ t: 'code', lang: '', output: true, text: src(d['text/plain'] || d.text) });
      }
    } else blocks.push({ t: 'code', lang: '', text: src(cell.source) });
  }
  const doc = tidyDoc(mkDoc(blocks, { title: nb.metadata?.title, author: nb.metadata?.authors?.map(a => a.name).join(', ') }));
  doc.notes = notes;
  doc.remoteImages = remote;
  return doc;
}
