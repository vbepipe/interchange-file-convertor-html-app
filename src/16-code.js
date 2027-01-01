/**
 * @file Code, diagrams and call-outs
 *
 * Gives code its colours, draws Mermaid diagrams, and knows the kinds of call-outs. Markdown uses all three, and so do notebooks
 * and web pages.
 */

/** The ink for each kind of word in code. Every colour is readable on the grey behind code. */
const CODE_INK = {
  '#59636e': 'comment quote',
  '#cf222e': 'keyword doctag type template-tag',
  '#0a3069': 'string regexp char link',
  '#0550ae':
    'number literal built_in attr attribute meta operator symbol variable selector-attr selector-class selector-id selector-pseudo',
  '#6639ba': 'title section name',
  '#116329': 'addition tag selector-tag template-variable',
  '#a0111f': 'deletion',
};
/** The same by the class names of highlight.js. */
const INK_OF = new Map(Object.entries(CODE_INK).flatMap(([ink, kinds]) => kinds.split(' ').map(kind => [`hljs-${kind}`, ink])));

/** Colours the code blocks of a document whose language is known, as `parts`: pieces of the text, some with a colour. */
async function colourCode(doc) {
  const todo = [];
  eachBlock(doc.blocks, b => {
    if (b.t === 'code' && b.lang && !b.parts && !b.drawing && b.text.length < 200000) todo.push(b);
  });
  if (!todo.length) return;
  await Packs.script('highlight');
  for (const b of todo) {
    const language = b.lang.toLowerCase();
    if (!hljs.getLanguage(language)) continue;
    const parts = [];
    const walk = (node, color) => {
      for (const n of node.childNodes)
        if (n.nodeType === 3) parts.push(color ? { v: n.data, color } : { v: n.data });
        else walk(n, INK_OF.get(n.classList[0]) || (n.classList[0] === 'hljs-subst' ? undefined : color));
    };
    walk(new DOMParser().parseFromString(`<pre>\n${hljs.highlight(b.text, { language }).value}</pre>`, 'text/html').querySelector('pre'));
    if (parts.map(p => p.v).join('') === b.text) b.parts = parts;
    await maybeBreathe();
  }
}
/** The lines of a code block, each a list of text pieces for a writer. Tabs become four spaces. */
function codeLines(b) {
  const lines = [[]];
  for (const { v, color } of b.parts || [{ v: b.text }])
    v.replace(/\t/g, '    ')
      .split('\n')
      .forEach((s, i) => {
        if (i) lines.push([]);
        if (s) lines[lines.length - 1].push(run(s, color ? { color } : undefined));
      });
  return lines;
}

/** Draws the Mermaid diagrams of a document. A block that was drawn gets `drawing`, a picture. One with a mistake in it stays code, and doc.undrawn says why. */
async function drawDiagrams(doc) {
  const todo = [];
  eachBlock(doc.blocks, b => {
    if (b.t === 'code' && /^(mermaid|mmd)$/i.test(b.lang || '') && !b.drawing) todo.push(b);
  });
  if (!todo.length) return;
  await Packs.script('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'default',
    htmlLabels: false, // labels as HTML would be lost when the drawing becomes a picture
    fontFamily: 'Arial, Helvetica, sans-serif',
    suppressErrorRendering: true,
  });
  doc.undrawn = [];
  for (const b of todo) {
    try {
      const { svg } = await mermaid.render(`diagram-${hash32(utf8(b.text))}`, b.text);
      const d = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg');
      const [, , w, h] = (d.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
      if (!(w > 0 && h > 0)) throw new Error('The diagram is empty.');
      d.style.removeProperty('max-width'); // the other styles there are the colours
      d.setAttribute('width', Math.ceil(w));
      d.setAttribute('height', Math.ceil(h));
      const title = d.querySelector('title')?.textContent.trim() || /^\s*(?:title|accTitle)[:\s]+(.+)$/m.exec(b.text)?.[1].trim();
      b.drawing = {
        t: 'img',
        bytes: safeSvg(utf8(new XMLSerializer().serializeToString(d))),
        mime: 'image/svg+xml',
        w: Math.ceil(w),
        h: Math.ceil(h),
        alt: title ? `Diagram: ${title}` : 'Diagram',
      };
    } catch (e) {
      doc.undrawn.push(
        String(e?.message || e)
          .split('\n')[0]
          .slice(0, 160),
      );
    }
    await maybeBreathe();
  }
}
/** A document in which every drawn diagram is a picture instead of code. */
function withDrawings(doc) {
  const swap = list =>
    list.map(b =>
      b.drawing
        ? para([b.drawing], { align: 'center' })
        : b.blocks
          ? { ...b, blocks: swap(b.blocks) }
          : b.items
            ? { ...b, items: b.items.map(it => ({ ...it, blocks: swap(it.blocks) })) }
            : b.rows
              ? { ...b, rows: b.rows.map(r => r.map(c => ({ ...c, blocks: swap(c.blocks) }))) }
              : b,
    );
  let any = false;
  eachBlock(doc.blocks, b => {
    if (b.drawing) any = true;
  });
  return any ? { ...doc, blocks: swap(doc.blocks) } : doc;
}

/** The kinds of call-outs that GitHub knows, with their names and colours. */
const CALLS = {
  note: { name: 'Note', color: '#0969da' },
  tip: { name: 'Tip', color: '#1a7f37' },
  important: { name: 'Important', color: '#8250df' },
  warning: { name: 'Warning', color: '#9a6700' },
  caution: { name: 'Caution', color: '#d1242f' },
};
/** What other programs call the same kinds. */
const CALL_NAMES = {
  info: 'note',
  abstract: 'note',
  summary: 'note',
  todo: 'note',
  seealso: 'note',
  hint: 'tip',
  success: 'tip',
  check: 'tip',
  done: 'tip',
  question: 'important',
  help: 'important',
  faq: 'important',
  example: 'important',
  attention: 'warning',
  danger: 'caution',
  error: 'caution',
  bug: 'caution',
  failure: 'caution',
  fail: 'caution',
};
/** The kind of a call-out from the word a file uses, or nothing. */
const callKind = word => {
  const k = String(word).toLowerCase();
  return CALLS[k] ? k : CALL_NAMES[k];
};
