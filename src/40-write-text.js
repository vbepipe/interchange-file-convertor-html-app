/**
 * @file Writers: HTML, Markdown and plain text
 *
 * Also numbers footnotes and headings for all the other writers.
 */

/** Gives every heading a stable id and maps the document's own anchors onto those ids. */
function anchorsOf(doc) {
  const used = new Set();
  const map = new Map();
  const take = s => {
    let n = s;
    let i = 1;
    while (used.has(n)) n = `${s}-${i++}`;
    used.add(n);
    return n;
  };
  eachBlock(doc.blocks, b => {
    const own = [...(b.ids || []), ...(b.id ? [b.id] : [])];
    if (b.t === 'h') {
      b.slug = take(githubSlug(plain(b.c, ' ').replace(/\u200b/g, '')) || 'section');
      map.set(b.slug, b.slug);
    } else if (own.length) b.slug = take(slug(own[0]) || 'a');
    else return;
    for (const id of own) if (!map.has(id)) map.set(id, b.slug);
  });
  const find = href => {
    if (!href || href[0] !== '#') return null;
    const k = decodeUri(href.slice(1));
    return map.get(k) || map.get(k.trim()) || map.get(githubSlug(k)) || null;
  };
  return { find, map };
}
/** Puts a list of links to the headings where a document asks for a table of contents. The title above it and small headings stay out. */
function fillContents(doc) {
  if (!doc.blocks.some(b => b.t === 'toc')) return;
  anchorsOf(doc);
  const all = doc.blocks.filter(b => b.t === 'h');
  const tops = all.filter(b => b.level === 1);
  const heads = tops.length === 1 && all.length > 1 ? all.filter(b => b !== tops[0]) : all;
  const first = Math.min(...heads.map(b => b.level));
  const open = [{ t: 'list', ordered: false, items: [] }];
  for (const b of heads.filter(h => h.level < first + 3)) {
    let depth = Math.min(b.level - first, open.length);
    if (!open[0].items.length) depth = 0;
    open.length = Math.min(open.length, depth + 1);
    if (!open[depth]) {
      open[depth] = { t: 'list', ordered: false, items: [] };
      open[depth - 1].items.at(-1).blocks.push(open[depth]);
    }
    open[depth].items.push({ blocks: [para([run(plain(b.c, ' ').trim(), { link: `#${b.slug}` })])] });
  }
  doc.blocks = doc.blocks.flatMap(b => (b.t !== 'toc' ? [b] : open[0].items.length ? [structuredClone(open[0])] : []));
}
/** Footnotes in the order they are first mentioned. */
function noteOrder(doc) {
  const order = [];
  eachInline(doc, n => {
    if (n.t === 'note' && doc.notes?.[n.id] && !order.includes(n.id)) order.push(n.id);
  });
  return { order, no: id => order.indexOf(id) + 1 };
}

/** Turns flat runs into nested formatting, always putting the longest-lasting mark on the outside. */
function nestMarks(runs, order, leaf, wrap) {
  const go = (list, done, before, after) => {
    let out = '';
    let i = 0;
    while (i < list.length) {
      const r = list[i];
      const kinds = r.t === 'text' || r.t === 'img' ? order.filter(k => !done.has(k) && r[k]) : [];
      if (!kinds.length) {
        out += leaf(r, done);
        i++;
        continue;
      }
      let best = kinds[0];
      let len = 0;
      for (const k of kinds) {
        let j = i;
        while (j < list.length && list[j][k] === r[k]) j++;
        if (j - i > len) {
          len = j - i;
          best = k;
        }
      }
      const part = list.slice(i, i + len);
      const prev = out.slice(-1) || before;
      const nx = list[i + len];
      const next = nx ? (nx.t === 'text' ? nx.v[0] || '' : ' ') : after;
      out += wrap(best, r[best], go(part, new Set([...done, best]), '', ''), { prev, next, part });
      i += len;
    }
    return out;
  };
  return go(runs, new Set(), '', '');
}

/* ---------- HTML ---------- */

/** The style sheet of a finished web page made by writeHtml. */
const PAGE_CSS = `:root{color-scheme:light}
body{margin:0 auto;padding:2.5rem 1.25rem 4rem;max-width:46rem;font:1.0625rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans",sans-serif;color:#1b1d21;background:#fff;overflow-wrap:break-word}
body.serif{font-family:Charter,Georgia,Cambria,"Times New Roman","Noto Serif",serif}
body.wide{max-width:76rem}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:2em 0 .6em;font-weight:700}
h1{font-size:2rem;margin-top:0}h2{font-size:1.5rem}h3{font-size:1.2rem}h4,h5,h6{font-size:1.0625rem}
p,ul,ol,pre,blockquote,figure,.table{margin:0 0 1.1em}
li{margin:.25em 0}li>ul,li>ol{margin:.25em 0}li.task{list-style:none;margin-left:-1.4em}li.task input{margin:0 .5em 0 0}
a{color:#0b57d0}img{max-width:100%;height:auto}
.table{overflow-x:auto}table{border-collapse:collapse;font-size:.95em;font-variant-numeric:tabular-nums}
th,td{border:1px solid #d5d9e0;padding:.45em .7em;text-align:left;vertical-align:top}th[scope=col]{background:#f1f3f6}.n{white-space:nowrap}
caption{text-align:left;font-weight:600;padding:0 0 .5em}th p,td p{margin:0 0 .4em}th p:last-child,td p:last-child{margin:0}
code{font:.92em/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;background:#f1f3f6;padding:.1em .3em;border-radius:3px}
pre{background:#f1f3f6;padding:1em;border-radius:6px;overflow-x:auto}pre code{background:none;padding:0}
blockquote{border-left:3px solid #c5cad3;padding-left:1em;color:#454b55}hr{border:0;border-top:1px solid #d5d9e0;margin:2em 0}
.subtitle{font-size:1.2em;color:#555b66}.notes{font-size:.92em;border-top:1px solid #d5d9e0;margin-top:3em;padding-top:1em}
math[display=block]{margin:1em 0;overflow-x:auto}
@media print{body{max-width:none;padding:0}pre{white-space:pre-wrap}.page{break-after:page;border:0;margin:0}thead{display:table-header-group}tr,img,pre{break-inside:avoid}h1,h2,h3{break-after:avoid}}`;

/** Document to HTML. images: 'embed' | 'files' | 'none'; with 'files', pictures are collected into ctx.files. */
function htmlBody(doc, ctx = {}) {
  const at = anchorsOf(doc);
  const notes = noteOrder(doc);
  const xml = !!ctx.xml;
  const slash = xml ? ' /' : '';
  ctx.mathml ||= () => null;
  const attrs = o =>
    Object.entries(o)
      .map(([k, v]) => (v === undefined || v === null || v === false ? '' : ` ${k}="${esc(v === true ? k : v)}"`))
      .join('');
  const href = u => {
    const k = at.find(u);
    return k ? (ctx.link ? ctx.link(k) : '#' + k) : u;
  };
  const picture = n => {
    if (ctx.images === 'none') return n.alt ? `<em>[${esc(n.alt)}]</em>` : '';
    let src = n.url;
    if (n.bytes) src = ctx.images === 'files' ? ctx.addImage(n) : dataUri(n.bytes, n.mime);
    if (!src) return '';
    return `<img${attrs({ src, alt: n.alt || '', width: n.w ? Math.round(n.w) : null, height: n.h ? Math.round(n.h) : null })}${slash}>`;
  };
  const leaf = r =>
    r.t === 'text'
      ? esc(xmlSafe(r.v)).replace(/\u200b/g, xml ? '' : '<wbr>')
      : r.t === 'br'
        ? `<br${slash}>`
        : r.t === 'img'
          ? picture(r)
          : r.t === 'math'
            ? ctx.mathml(r.tex, false) || `<span class="math">\\(${esc(r.tex)}\\)</span>`
            : r.t === 'note' && notes.no(r.id)
              ? `<sup id="fnref-${notes.no(r.id)}"><a href="#fn-${notes.no(r.id)}"${xml ? ' epub:type="noteref"' : ' role="doc-noteref"'}>${notes.no(r.id)}</a></sup>`
              : '';
  const inline = c =>
    nestMarks(c, ['link', 'b', 'i', 'u', 's', 'hl', 'color', 'sub', 'sup', 'code'], leaf, (k, v, inner) => {
      if (k === 'link') return `<a${attrs({ href: href(v) })}>${inner}</a>`;
      if (k === 'hl') return `<mark${v !== true && v !== '#fff2a8' ? ` style="background:${esc(v)}"` : ''}>${inner}</mark>`;
      if (k === 'color') return ctx.plain ? inner : `<span style="color:${esc(v)}">${inner}</span>`;
      const t = { b: 'strong', i: 'em', u: 'u', s: 's', sub: 'sub', sup: 'sup', code: 'code' }[k];
      return `<${t}>${inner}</${t}>`;
    });
  const style = (al, bg, dark) => {
    const s = [
      al && al !== 'left' ? `text-align:${al}` : '',
      bg && !ctx.plain ? `background:${bg}` : '',
      bg && dark && !ctx.plain ? 'color:#fff' : '',
    ]
      .filter(Boolean)
      .join(';');
    return s ? ` style="${s}"` : '';
  };
  const id = b => (b.slug && (b.t === 'h' || b.ids) ? ` id="${esc(b.slug)}"` : '');
  const items = l =>
    l.items
      .map(it => {
        const [f, ...rest] = it.blocks;
        const tight = f?.t === 'p' && rest.every(x => x.t === 'list');
        const box =
          it.checked !== undefined
            ? `<input type="checkbox" disabled${xml ? '="disabled"' : ''}${it.checked ? (xml ? ' checked="checked"' : ' checked') : ''}${slash}> `
            : '';
        return `<li${it.checked !== undefined ? ' class="task"' : ''}>${tight ? box + inline(f.c) + (rest.length ? '\n' + blocks(rest) : '') : box + '\n' + blocks(it.blocks)}</li>`;
      })
      .join('\n');
  const table = t => {
    const row = (r, isHead) =>
      `<tr>${r
        .map((c, i) => {
          const tag = isHead || c.th || (t.keyed && !i) ? 'th' : 'td';
          const al = c.align || t.align?.[i];
          const one = c.blocks.length === 1 && c.blocks[0].t === 'p';
          const inner = one ? inline(c.blocks[0].c) : blocks(c.blocks);
          const solid = !ctx.plain && !xml && /^[-+(]?[$€£¥]?\d[\d.,:/\s-]{2,24}[%)]?$/.test(inner);
          return `<${tag}${isHead ? ' scope="col"' : t.keyed && !i ? ' scope="row"' : ''}${attrs({ colspan: c.span > 1 ? c.span : null, rowspan: c.rspan > 1 ? c.rspan : null, class: solid ? 'n' : null })}${style(al, c.bg, c.bg && luminance(c.bg) < 0.35)}>${inner}</${tag}>`;
        })
        .join('')}</tr>`;
    // browsers cut a merged cell at the end of <thead>, so a table whose heading reaches further down has none
    const whole = t.rows.slice(0, t.head).every((r, i) => r.every(c => (c.rspan || 1) <= t.head - i));
    const h = whole ? t.rows.slice(0, t.head) : [];
    const b = t.rows.slice(h.length);
    return `<div class="table"><table>${t.caption ? `<caption>${esc(t.caption)}</caption>` : ''}${h.length ? `\n<thead>\n${h.map(r => row(r, true)).join('\n')}\n</thead>` : ''}${b.length ? `\n<tbody>\n${b.map((r, i) => row(r, i + h.length < t.head)).join('\n')}\n</tbody>` : ''}\n</table></div>`;
  };
  const blocks = list =>
    list
      .map(b => {
        switch (b.t) {
          case 'h':
            return `<h${b.level}${id(b)}${style(b.align)}>${inline(b.c)}</h${b.level}>`;
          case 'p':
            return `<p${id(b)}${b.subtitle ? ' class="subtitle"' : ''}${style(b.align)}>${inline(b.c)}</p>`;
          case 'list':
            return b.ordered
              ? `<ol${attrs({ start: b.start > 1 ? b.start : null, type: { 'lower-alpha': 'a', 'upper-alpha': 'A', 'lower-roman': 'i', 'upper-roman': 'I' }[b.style] })}>\n${items(b)}\n</ol>`
              : `<ul>\n${items(b)}\n</ul>`;
          case 'table':
            return table(b);
          case 'code':
            return `<pre><code${b.lang ? ` class="language-${esc(b.lang)}"` : ''}>${(ctx.plain || !b.parts ? [{ v: b.text }] : b.parts)
              .map(p => (p.color ? `<span style="color:${p.color}">${esc(xmlSafe(p.v))}</span>` : esc(xmlSafe(p.v))))
              .join('')}</code></pre>`;
          case 'quote': {
            const call = CALLS[b.call];
            return `<blockquote${call ? `${xml ? '' : ` data-call="${b.call}"`}${ctx.plain ? '' : ` style="border-color:${call.color}"`}` : ''}>\n${blocks(b.blocks)}\n</blockquote>`;
          }
          case 'hr':
            return `<hr${slash}>`;
          case 'page':
            return doc.slides || !b.soft ? `<hr class="page"${slash}>` : '';
          case 'math':
            return ctx.mathml(b.tex, true) || `<p class="math">\\[${esc(b.tex)}\\]</p>`;
          default:
            return '';
        }
      })
      .filter(Boolean)
      .join('\n');
  let out = blocks(doc.blocks);
  if (notes.order.length)
    out += `\n<section class="notes"${xml ? ' epub:type="footnotes"' : ' role="doc-endnotes"'}>\n<ol>\n${notes.order
      .map((n, i) => {
        const b = doc.notes[n];
        const back = ` <a href="#fnref-${i + 1}"${xml ? '' : ' role="doc-backlink" aria-label="Back to text"'}>↩</a>`;
        return `<li id="fn-${i + 1}">${b.length === 1 && b[0].t === 'p' ? inline(b[0].c) + back : blocks(b) + back}</li>`;
      })
      .join('\n')}\n</ol>\n</section>`;
  return out;
}
/** True when a document contains a formula. */
const hasMath = doc => {
  let m = false;
  eachInline(doc, n => {
    if (n.t === 'math') m = true;
  });
  eachBlock(doc.blocks, b => {
    if (b.t === 'math') m = true;
  });
  return m;
};
/** Collects pictures as files with short, unique names. */
function imageBin(dir = 'images') {
  const files = {};
  const seen = new Map();
  let n = 0;
  return {
    files,
    add: img => {
      const k = hash32(img.bytes);
      if (seen.has(k)) return seen.get(k);
      const p = `${dir}/image-${String(++n).padStart(2, '0')}.${MIME_EXT[img.mime] || 'bin'}`;
      files[p] = img.bytes;
      seen.set(k, p);
      return p;
    },
  };
}

/** A document as a web page (style: 'page') or as bare markup (style: 'bare'). Returns {text, files}, where files holds pictures kept beside it. */
async function writeHtml(doc, { style = 'page', images = 'embed', title } = {}) {
  const ctx = { images, plain: style === 'bare' };
  const bin = imageBin();
  ctx.addImage = bin.add;
  if (hasMath(doc)) ctx.mathml = await mathEngine();
  const body = htmlBody(doc, ctx);
  const name = title || doc.meta?.title || 'Document';
  let html = body + '\n';
  if (style !== 'bare') {
    const m = (k, v) => (v ? `<meta name="${k}" content="${esc(v)}">\n` : '');
    const wide = doc.blocks.some(b => b.t === 'table' && tableGrid(b).cols > 6);
    html =
      `<!DOCTYPE html>\n<html lang="${esc(doc.meta?.lang || 'en')}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(name)}</title>\n${m('author', doc.meta?.author)}${m('description', doc.meta?.description)}<style>\n${PAGE_CSS}\n</style>\n</head>\n<body class="${[doc.typo?.serif ? 'serif' : '', wide ? 'wide' : ''].filter(Boolean).join(' ')}">\n${body}\n</body>\n</html>\n`.replace(
        '<body class="">',
        '<body>',
      );
  }
  return { text: html, files: bin.files };
}

/* ---------- Markdown ---------- */

/** A document as Markdown in GitHub's dialect. Characters that Markdown would read as formatting are escaped. Returns {text, files}. */
function writeMarkdown(doc, { images = 'files', front = false } = {}) {
  const at = anchorsOf(doc);
  const notes = noteOrder(doc);
  const bin = imageBin();
  const escText = s =>
    s
      .replace(/\u200b/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\')
      .replace(/([*`])/g, '\\$1')
      .replace(/_+/g, (m, at, str) => {
        const word = c => /[\p{L}\p{N}]/u.test(c || '');
        const gap = c => c !== undefined && /\s/.test(c);
        const x = str[at - 1];
        const y = str[at + m.length];
        return (word(x) && word(y)) || (m.length > 2 && gap(x) && (gap(y) || y === undefined))
          ? m
          : m.length > 2 && x === undefined && y === undefined
            ? '\\' + m
            : m.replace(/_/g, '\\_');
      })
      .replace(/\[(?=[^\]\n]*\](?:\(|\[|:))/g, '\\[')
      .replace(/<(?=[a-zA-Z/!?])/g, '\\<')
      .replace(/&(?=#?\w+;)/g, '\\&')
      .replace(/~~/g, '\\~\\~')
      .replace(/\$(?=[^\s$][^$\n]*[^\s$\\]\$(?!\d))/g, '\\$');
  const url = u => {
    const k = at.find(u);
    const v = k ? '#' + k : u;
    return /[\s()<>]/.test(v) ? `<${v.replace(/[<>]/g, encodeURIComponent)}>` : v;
  };
  const code = s => {
    const run = Math.max(0, ...(s.match(/`+/g) || []).map(x => x.length));
    const f = '`'.repeat(run + 1);
    const pad = /^`|`$/.test(s) || (s.startsWith(' ') && s.endsWith(' ') && s.trim()) ? ' ' : '';
    return f + pad + s + pad + f;
  };
  const inline = (c, { cell = false, line = false } = {}) => {
    const leaf = (r, done) => {
      if (r.t === 'text') return done.has('code') ? r.v : escText(r.v);
      if (r.t === 'br') return line ? ' ' : cell ? '<br>' : '  \n';
      if (r.t === 'math') return `$${r.tex}$`;
      if (r.t === 'note') return notes.no(r.id) ? `[^${notes.no(r.id)}]` : '';
      if (r.t === 'img') {
        if (images === 'none' && !r.url) return r.alt ? `*[${escText(r.alt)}]*` : '';
        const src = r.bytes ? (images === 'embed' ? dataUri(r.bytes, r.mime) : bin.add(r)) : r.url;
        return `![${escText(r.alt || '').replace(/[[\]]/g, '\\$&')}](${url(src)})`;
      }
      return '';
    };
    const wrap = (k, v, inner, { prev, next, part }) => {
      const [, a, core, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
      if (!core) return inner;
      const word = x => /[\p{L}\p{N}]/u.test(x || '');
      const punct = x => /[^\p{L}\p{N}\s]/u.test(x || '');
      if (k === 'code') return a + code(core) + z;
      if (k === 'link') {
        const plainText = part
          .map(p => (p.t === 'text' ? p.v : ''))
          .join('')
          .trim();
        if (plainText === v && /^https?:\/\/\S+$/.test(v)) return `${a}<${v}>${z}`;
        return `${a}[${core}](${url(v)})${z}`;
      }
      const mark = { b: '**', i: '*', s: '~~' }[k];
      const tag = { b: 'strong', i: 'em', s: 's', u: 'u', sub: 'sub', sup: 'sup', hl: 'mark' }[k];
      const clash =
        mark &&
        ((!a && word(prev) && punct(core[0])) ||
          (!z && word(next) && punct(core[core.length - 1])) ||
          (!a && prev === '*') ||
          (!z && next === '*'));
      return mark && !clash ? `${a}${mark}${core}${mark}${z}` : `${a}<${tag}>${core}</${tag}>${z}`;
    };
    // white space outside the marks, code kept free of other marks
    const src = c.map(r => (r.t === 'text' && r.code ? { t: 'text', v: r.v, code: true, ...(r.link ? { link: r.link } : {}) } : r));
    let s = nestMarks(src, ['link', 'b', 'i', 's', 'u', 'hl', 'sub', 'sup', 'code'], leaf, wrap);
    if (cell) s = s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    return s;
  };
  const first = s =>
    s
      .replace(/^(\s*)(#{1,6}(?=\s|$)|[-+*](?=\s)|>|(?:={3,}|-{3,})\s*$|\|)/, '$1\\$2')
      .replace(/^(\s*\d{1,9})([.)])(?=\s)/, '$1\\$2')
      .replace(/ {2}\n(#{1,6} |[-+*] |>)/g, '  \n\\$1');
  const cellText = c =>
    c.blocks
      .map(b =>
        b.c
          ? inline(b.c, { cell: true })
          : b.t === 'list'
            ? b.items
                .map(
                  (it, i) =>
                    `${b.ordered ? `${(b.start || 1) + i}.` : '•'} ${it.blocks.map(x => (x.c ? inline(x.c, { cell: true }) : escText(blocksText([x], ' ')))).join(' ')}`,
                )
                .join('<br>')
            : b.t === 'code'
              ? code(b.text.replace(/\n/g, ' ')).replace(/\|/g, '\\|')
              : escText(blocksText([b], ' ')).replace(/\|/g, '\\|'),
      )
      .join('<br>');
  const table = t => {
    const { grid, cols } = tableGrid(t);
    let rows = grid.map(g => g.map(s => (s.first && !s.empty ? cellText(s.cell) : '')));
    let headRow;
    if (t.head > 1)
      headRow = Array.from({ length: cols }, (_, c) =>
        uniq(
          rows
            .slice(0, t.head)
            .map((r, y) => {
              let k = c;
              while (k > 0 && !grid[y][k].first && grid[y][k].cell === grid[y][k - 1].cell) k--;
              return r[k];
            })
            .filter(Boolean),
        ).join(' '),
      );
    else if (t.head) headRow = rows[0];
    else headRow = t.keyed ? Array(cols).fill('') : rows[0];
    rows = rows.slice(t.head || (t.keyed ? 0 : 1));
    const al = Array.from(
      { length: cols },
      (_, c) =>
        t.align?.[c] ||
        (() => {
          const a = uniq(grid.slice(t.head || 1).map(g => g[c].cell.align || ''));
          return a.length === 1 ? a[0] : '';
        })(),
    );
    const all = [headRow, ...rows];
    const w = Array.from({ length: cols }, (_, c) =>
      Math.min(42, Math.max(3, ...(all.length > 200 ? [3] : all.map(r => [...(r[c] || '')].length)))),
    );
    const put = (s, c) => {
      const n = w[c] - [...s].length;
      return n > 0 && all.length <= 200 ? (al[c] === 'right' ? ' '.repeat(n) + s : s + ' '.repeat(n)) : s;
    };
    const line = r => `| ${Array.from({ length: cols }, (_, c) => put(r[c] || '', c)).join(' | ')} |`;
    return (
      (t.caption ? `**${escText(t.caption)}**\n\n` : '') +
      [
        line(headRow),
        `| ${w.map((n, c) => (al[c] === 'right' ? '-'.repeat(n - 1) + ':' : al[c] === 'center' ? ':' + '-'.repeat(n - 2) + ':' : '-'.repeat(n))).join(' | ')} |`,
        ...rows.map(line),
      ].join('\n')
    );
  };
  const indent = (s, n) => s.replace(/\n(?!\n|$)/g, '\n' + ' '.repeat(n));
  const blocks = list => {
    const out = [];
    let prev = null;
    let alt = false;
    for (const b of list) {
      let s = '';
      switch (b.t) {
        case 'h':
          s = `${'#'.repeat(b.level)} ${inline(b.c, { line: true })
            .trim()
            .replace(/(\s)(#+)$/, '$1\\$2')}`;
          break;
        case 'p':
          s = first(inline(b.c));
          break;
        case 'list': {
          alt = prev?.t === 'list' && prev.ordered === b.ordered ? !alt : false;
          const loose = b.items.some(it => it.blocks.length > 1 && it.blocks.slice(1).some(x => x.t !== 'list'));
          s = b.items
            .map((it, i) => {
              const m = b.ordered ? `${(b.start || 1) + i}${alt ? ')' : '.'} ` : alt ? '* ' : '- ';
              const box = it.checked !== undefined ? `[${it.checked ? 'x' : ' '}] ` : '';
              const inner = it.blocks
                .map((x, k) => ({ x, s: blocks([x]), k }))
                .filter(q => q.s)
                .map((q, k) => (k ? (q.x.t === 'list' && !loose ? '\n' : '\n\n') : '') + q.s)
                .join('');
              return m + box + indent(inner, m.length);
            })
            .join(loose ? '\n\n' : '\n');
          break;
        }
        case 'table':
          s = table(b);
          break;
        case 'code': {
          const run = Math.max(2, ...(b.text.match(/`{3,}/g) || []).map(x => x.length));
          const f = '`'.repeat(run + 1);
          s = `${f}${b.lang || ''}\n${b.text}\n${f}`;
          break;
        }
        case 'quote': {
          const title = CALLS[b.call] && blocksText([b.blocks[0]]).trim();
          const own = title && title !== CALLS[b.call].name; // GitHub knows no titles of one's own: they become the first line
          const call = title ? `[!${b.call.toUpperCase()}]\n${own ? `**${escText(title)}**\n\n` : ''}` : '';
          s = (call + blocks(title ? b.blocks.slice(1) : b.blocks))
            .trimEnd()
            .split('\n')
            .map(l => (l ? '> ' + l : '>'))
            .join('\n');
          break;
        }
        case 'hr':
          s = '---';
          break;
        case 'page':
          s = doc.slides ? '---' : '';
          break;
        case 'math':
          s = `$$\n${b.tex}\n$$`;
          break;
      }
      if (s) {
        out.push(s);
        prev = b;
      }
    }
    return out.join('\n\n');
  };
  let md = blocks(doc.blocks);
  if (notes.order.length) md += '\n\n' + notes.order.map((id, i) => `[^${i + 1}]: ${indent(blocks(doc.notes[id]), 4)}`).join('\n');
  if (front) {
    const q = v => (/^[\w][\w .,'()/-]*$/.test(v) && !/^(true|false|null|yes|no|on|off|[\d.-]+)$/i.test(v) ? v : JSON.stringify(v));
    const m = Object.entries(doc.meta || {}).filter(
      ([k, v]) => v && ['title', 'author', 'date', 'created', 'description', 'keywords', 'lang'].includes(k),
    );
    if (m.length) md = `---\n${m.map(([k, v]) => `${k}: ${q(String(v).slice(0, 300))}`).join('\n')}\n---\n\n${md}`;
  }
  return { text: md + '\n', files: bin.files };
}

/* ---------- plain text ---------- */

/** How many columns a text takes in a fixed-width font. Chinese, Japanese and Korean characters and emoji take two. */
const wide = s => {
  let n = 0;
  for (const c of s)
    n += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u.test(c)
      ? 2
      : /\p{M}/u.test(c)
        ? 0
        : 1;
  return n;
};
/** A document as plain text, with tables lined up in columns. */
function writeText(doc, { links = true } = {}) {
  const notes = noteOrder(doc);
  const inline = c => {
    let s = '';
    c.forEach((n, i) => {
      if (n.t === 'text') {
        s += n.v.replace(/\u200b/g, '');
        if (links && n.link && c[i + 1]?.link !== n.link && /^(https?|mailto):/.test(n.link)) {
          let t = '';
          for (let k = i; k >= 0 && c[k].link === n.link; k--) t = (c[k].v || '') + t;
          const bare = n.link.replace(/^mailto:/, '');
          if ((!t.includes(bare) && !bare.includes(t.trim())) || t.trim().length < 5)
            s = s.replace(/\s*$/, '') + ` (${bare})` + (/\s$/.test(t) ? ' ' : '');
        }
      } else if (n.t === 'br') s += '\n';
      else if (n.t === 'math') s += texToText(n.tex);
      else if (n.t === 'note') s += notes.no(n.id) ? `[${notes.no(n.id)}]` : '';
      else if (n.t === 'img') s += n.alt ? `[Picture: ${n.alt}]` : '[Picture]';
    });
    return s;
  };
  const indent = (s, n) => s.replace(/\n(?!\n|$)/g, '\n' + ' '.repeat(n));
  const table = t => {
    const { grid, cols } = tableGrid(t);
    const rows = grid.map(g => g.map(s => (s.first && !s.empty ? blocks(s.cell.blocks).split('\n').filter(Boolean) : [])));
    const w = Array.from({ length: cols }, (_, c) => most(rows, r => most(r[c], wide), 1));
    const right = Array.from(
      { length: cols },
      (_, c) => (t.align?.[c] || uniq(grid.slice(t.head).map(g => g[c].cell.align || '')).join()) === 'right',
    );
    const out = t.caption ? [t.caption] : [];
    rows.forEach((r, y) => {
      const h = Math.max(1, ...r.map(x => x.length));
      for (let k = 0; k < h; k++)
        out.push(
          r
            .map((x, c) => {
              const v = x[k] || '';
              const pad = ' '.repeat(Math.max(0, w[c] - wide(v)));
              return right[c] ? pad + v : v + pad;
            })
            .join('  ')
            .replace(/\s+$/, ''),
        );
      if (y === t.head - 1) out.push(w.map(n => '-'.repeat(n)).join('  '));
    });
    return out.join('\n');
  };
  const blocks = list =>
    list
      .map(b => {
        switch (b.t) {
          case 'h': {
            const s = inline(b.c).replace(/\n/g, ' ').trim();
            return b.level < 3 ? `${s}\n${(b.level === 1 ? '=' : '-').repeat(Math.min(100, wide(s)))}` : s;
          }
          case 'p':
            return inline(b.c);
          case 'list':
            return b.items
              .map((it, i) => {
                const m =
                  it.checked !== undefined
                    ? `[${it.checked ? 'x' : ' '}] `
                    : b.ordered
                      ? `${listNumber((b.start || 1) + i, b.style)}. `
                      : '- ';
                return (
                  m +
                  indent(
                    it.blocks
                      .map(x => blocks([x]))
                      .filter(Boolean)
                      .join('\n'),
                    m.length,
                  )
                );
              })
              .join('\n');
          case 'table':
            return table(b);
          case 'code':
            return indent('    ' + b.text, 4);
          case 'quote':
            return blocks(b.blocks)
              .split('\n')
              .map(l => ('> ' + l).trimEnd())
              .join('\n');
          case 'hr':
            return '-'.repeat(40);
          case 'page':
            return doc.slides ? '-'.repeat(40) : '';
          case 'math':
            return '    ' + texToText(b.tex);
          default:
            return '';
        }
      })
      .filter(s => s !== '')
      .join('\n\n');
  let s = blocks(doc.blocks);
  if (notes.order.length)
    s += '\n\n' + '-'.repeat(20) + '\n' + notes.order.map((id, i) => `[${i + 1}] ${indent(blocks(doc.notes[id]), 4)}`).join('\n');
  return s + '\n';
}
