/**
 * Describes what the readers understood, in a form that is easy to compare and to read.
 * The function runs inside the page, so it uses nothing from outside itself.
 */
export function outline(model) {
  const lines = [];
  const add = (depth, text) => lines.push('  '.repeat(depth) + text);
  const quote = s => JSON.stringify(s);

  /** Inline content. Formatting stands in brackets: [b: bold], [i link=…: text]. */
  const inline = content =>
    (content || [])
      .map(n => {
        if (n.t === 'text') {
          const marks = ['b', 'i', 'u', 's', 'code', 'sub', 'sup'].filter(k => n[k]);
          for (const k of ['hl', 'color', 'size', 'link']) if (n[k]) marks.push(`${k}=${n[k]}`);
          return marks.length ? `[${marks.join(' ')}: ${n.v}]` : n.v;
        }
        if (n.t === 'br') return '[line break]';
        if (n.t === 'math') return `[formula: ${n.tex}]`;
        if (n.t === 'note') return `[note ${n.id}]`;
        const from = n.bytes ? `${n.mime} ${Math.round(n.w)}x${Math.round(n.h)}` : `not loaded ${n.url}`;
        return `[picture ${from}${n.alt ? ` ${quote(n.alt)}` : ''}]`;
      })
      .join('');

  const walk = (blocks, depth) => {
    for (const b of blocks) {
      const align = b.align && !Array.isArray(b.align) ? ` (${b.align})` : '';
      if (b.t === 'h') add(depth, `heading ${b.level}${b.title ? ' title' : ''}${align}: ${inline(b.c)}`);
      else if (b.t === 'p') add(depth, `paragraph${align}: ${inline(b.c)}`);
      else if (b.t === 'list') {
        add(depth, b.ordered ? `numbered list from ${b.start ?? 1}${b.style ? ` ${b.style}` : ''}` : 'list');
        for (const item of b.items) {
          add(depth + 1, item.checked === undefined ? 'item' : `item, ${item.checked ? 'ticked' : 'not ticked'}`);
          walk(item.blocks, depth + 2);
        }
      } else if (b.t === 'table') {
        const sides = (b.align || []).some(Boolean) ? `, aligned ${Array.from(b.align, a => a || '-').join(' ')}` : '';
        add(
          depth,
          `table${b.head ? `, ${b.head} heading ${b.head > 1 ? 'rows' : 'row'}` : ''}${sides}${b.caption ? `, caption ${quote(b.caption)}` : ''}`,
        );
        for (const row of b.rows) {
          add(depth + 1, 'row');
          for (const cell of row) {
            const more = [cell.span > 1 && `${cell.span} columns`, cell.rspan > 1 && `${cell.rspan} rows`, cell.align, cell.bg].filter(
              Boolean,
            );
            const plainCell = cell.blocks.length < 2 && (!cell.blocks.length || cell.blocks[0].t === 'p');
            add(depth + 2, `cell${more.length ? ` (${more.join(', ')})` : ''}: ${plainCell ? inline(cell.blocks[0]?.c) : ''}`.trimEnd());
            if (!plainCell) walk(cell.blocks, depth + 3);
          }
        }
      } else if (b.t === 'quote') {
        add(depth, b.call ? `call-out ${b.call}` : 'quotation');
        walk(b.blocks, depth + 1);
      } else if (b.t === 'code') {
        add(depth, `code${b.lang ? ` ${b.lang}` : ''}`);
        for (const line of b.text.split('\n')) add(depth + 1, `| ${line}`);
      } else if (b.t === 'math') add(depth, `formula: ${b.tex}`);
      else add(depth, { hr: 'line across', page: 'new page' }[b.t] || b.t);
    }
  };

  /** Any value, with its kind visible: "12" is text and 12 is a number. */
  const value = x =>
    x instanceof Date ? `date ${x.toISOString().replace('T00:00:00.000Z', '')}` : x instanceof Uint8Array ? `${x.length} bytes` : quote(x);
  const tree = (x, depth, name) => {
    const label = name === undefined ? '-' : `${name}:`;
    if (x && typeof x === 'object' && !(x instanceof Date) && !(x instanceof Uint8Array)) {
      const list = Array.isArray(x);
      if (!Object.keys(x).length) return add(depth, `${label} ${list ? 'empty list' : 'empty'}`);
      add(depth, `${label}${list ? ' list' : ''}`);
      for (const [k, v] of Object.entries(x)) tree(v, depth + 1, list ? undefined : k);
      return undefined;
    }
    return add(depth, `${label} ${value(x)}`);
  };

  for (const [k, v] of Object.entries(model.meta || {}))
    if (v !== undefined && v !== '') add(0, `${k}: ${typeof v === 'string' ? v : value(v)}`);
  if (model.kind === 'doc') {
    if (model.losses?.length) add(0, `left out: ${model.losses.join(', ')}`);
    walk(model.blocks, 0);
    for (const [id, blocks] of Object.entries(model.notes || {})) {
      add(0, `note ${id}`);
      walk(blocks, 1);
    }
  } else if (model.kind === 'book') {
    for (const s of model.sheets) {
      add(0, `sheet ${quote(s.name)}, ${s.rows.length} rows${s.head ? ', the first is a heading' : ''}`);
      s.rows.forEach((row, r) => {
        add(1, `row ${r + 1}`);
        row.forEach((x, c) => {
          if (x === null || x === undefined || x === '') return;
          const formula = s.fx?.[r]?.[c];
          const format = s.fmt?.[r]?.[c];
          add(
            2,
            `${c + 1}: ${value(x)}${formula ? `, formula ${formula}` : ''}${format && format !== 'General' ? `, format ${format}` : ''}`,
          );
        });
      });
      for (const m of s.merges || []) add(1, `merged: ${JSON.stringify(m)}`);
    }
  } else tree(model.value, 0, 'data');
  return `${lines.join('\n')}\n`;
}
