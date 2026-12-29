/**
 * @file Formulas
 *
 * Formulas travel as TeX. Word stores them as OMML and web pages as MathML, so these functions translate between the three.
 */

/** TeX command names and the characters they stand for. */
const TEX_SYMBOLS = Object.fromEntries(
  `alpha α beta β gamma γ delta δ epsilon ϵ varepsilon ε zeta ζ eta η theta θ vartheta ϑ iota ι kappa κ lambda λ mu μ nu ν xi ξ pi π varpi ϖ rho ρ varrho ϱ sigma σ varsigma ς tau τ upsilon υ phi ϕ varphi φ chi χ psi ψ omega ω Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Upsilon Υ Phi Φ Psi Ψ Omega Ω
times × div ÷ cdot ⋅ pm ± mp ∓ ast ∗ star ⋆ circ ∘ bullet • oplus ⊕ ominus ⊖ otimes ⊗ oslash ⊘ odot ⊙ leq ≤ le ≤ geq ≥ ge ≥ neq ≠ ne ≠ approx ≈ equiv ≡ sim ∼ simeq ≃ cong ≅ propto ∝ ll ≪ gg ≫ prec ≺ succ ≻ perp ⟂ parallel ∥ mid ∣ in ∈ notin ∉ ni ∋ subset ⊂ supset ⊃ subseteq ⊆ supseteq ⊇ cup ∪ cap ∩ setminus ∖ emptyset ∅ varnothing ∅ forall ∀ exists ∃ nexists ∄ neg ¬ lnot ¬ land ∧ wedge ∧ lor ∨ vee ∨ therefore ∴ because ∵ vdash ⊢ models ⊨ top ⊤ bot ⊥
to → rightarrow → leftarrow ← gets ← leftrightarrow ↔ Rightarrow ⇒ Leftarrow ⇐ Leftrightarrow ⇔ implies ⟹ iff ⟺ mapsto ↦ uparrow ↑ downarrow ↓ longrightarrow ⟶ longleftarrow ⟵ hookrightarrow ↪ rightleftharpoons ⇌ nearrow ↗ searrow ↘
sum ∑ prod ∏ coprod ∐ int ∫ iint ∬ iiint ∭ oint ∮ bigcup ⋃ bigcap ⋂ bigoplus ⨁ bigotimes ⨂ infty ∞ partial ∂ nabla ∇ hbar ℏ ell ℓ Re ℜ Im ℑ aleph ℵ wp ℘ angle ∠ triangle △ square □ blacksquare ■ dagger † ddagger ‡ prime ′ degree ° ldots … dots … cdots ⋯ vdots ⋮ ddots ⋱ colon : langle ⟨ rangle ⟩ lfloor ⌊ rfloor ⌋ lceil ⌈ rceil ⌉ lbrace { rbrace } vert | Vert ‖ backslash \\ checkmark ✓ surd √ amalg ⨿ diamond ⋄ asymp ≍ doteq ≐ trianglelefteq ⊴ lVert ‖ rVert ‖ lvert | rvert |`
    .trim()
    .split(/\s+/)
    .reduce((a, x, i, all) => (i % 2 ? a : [...a, [x, all[i + 1]]]), []),
);
/** The same table the other way round: character to TeX command. */
const SYMBOL_TEX = (() => {
  const m = {};
  for (const [k, v] of Object.entries(TEX_SYMBOLS)) if (!m[v] && v !== '|' && v !== '{' && v !== '}' && v !== ':') m[v] = '\\' + k;
  m['−'] = '-';
  m['·'] = '\\cdot';
  m['∑'] = '\\sum';
  m['→'] = '\\to';
  m['⟂'] = '\\perp';
  m['∅'] = '\\emptyset';
  m['⁢'] = '';
  m['⁡'] = '';
  m['⁣'] = '';
  m['\u00a0'] = '\\ ';
  m['∆'] = '\\Delta';
  m['Ω'] = '\\Omega';
  m['µ'] = '\\mu';
  return m;
})();
/** Function names that TeX sets upright. */
const TEX_FUNCS =
  /^(sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|coth|arcsin|arccos|arctan|log|ln|lg|exp|lim|limsup|liminf|max|min|sup|inf|det|dim|ker|deg|gcd|arg|hom|Pr)$/;
/** Accent characters to TeX accent commands. */
const TEX_ACCENTS = {
  '^': 'hat',
  '̂': 'hat',
  ˆ: 'hat',
  '~': 'tilde',
  '̃': 'tilde',
  '˜': 'tilde',
  '¯': 'bar',
  '̅': 'overline',
  '̄': 'bar',
  '‾': 'overline',
  '→': 'vec',
  '⃗': 'vec',
  '˙': 'dot',
  '̇': 'dot',
  '¨': 'ddot',
  '̈': 'ddot',
  ˇ: 'check',
  '̌': 'check',
  '⏞': 'overbrace',
  '⃖': 'overleftarrow',
};

/** Characters to TeX, e.g. "α≤∞" to "\alpha \leq \infty ". */
const charsToTex = s =>
  [...String(s)]
    .map(c => {
      const t = SYMBOL_TEX[c];
      if (t !== undefined) return /[a-zA-Z]$/.test(t) ? t + ' ' : t;
      if ('#$%&_{}'.includes(c)) return '\\' + c;
      return c;
    })
    .join('');
/** Puts braces around TeX unless it is one symbol already. */
const texGroup = s => {
  s = s.trim();
  return s.length === 1 || /^\\[a-zA-Z]+$/.test(s) ? s : `{${s}}`;
};
/** Puts braces around TeX, always. */
const texArg = s => `{${s.trim()}}`;
/** A bracket character as TeX writes it after \left or \right. */
const texFence = c =>
  c === '{'
    ? '\\{'
    : c === '}'
      ? '\\}'
      : c === ''
        ? '.'
        : c === '‖'
          ? '\\Vert '
          : c === '⟨'
            ? '\\langle '
            : c === '⟩'
              ? '\\rangle '
              : c === '⌊'
                ? '\\lfloor '
                : c === '⌋'
                  ? '\\rfloor '
                  : c === '⌈'
                    ? '\\lceil '
                    : c === '⌉'
                      ? '\\rceil '
                      : c;

/** MathML from a web page or e-book to TeX. Uses the TeX that many pages store beside it when there is some. */
function mathmlToTex(node) {
  const note = [...node.getElementsByTagName('*')].find(n => n.localName === 'annotation' && /tex/i.test(n.getAttribute('encoding') || ''));
  if (note) return note.textContent.trim();
  const all = n => [...n.children].map(go).join('');
  const go = n => {
    if (!n) return ''; // a part that the page left out, such as an empty <mfrac>
    const k = [...n.children];
    const t = n.textContent.trim();
    switch (n.localName) {
      case 'mi':
        return TEX_FUNCS.test(t) ? `\\${t} ` : t.length > 1 && /^[A-Za-z]+$/.test(t) ? `\\mathrm{${t}}` : charsToTex(t);
      case 'mn':
        return t.replace(/%/g, '\\%');
      case 'mo':
        return charsToTex(t);
      case 'mtext':
      case 'ms':
        return t ? `\\text{${n.textContent.replace(/[{}\\$%&#_]/g, '\\$&')}}` : '\\ ';
      case 'mspace':
        return '\\,';
      case 'mfrac':
        return `\\frac${texArg(go(k[0]))}${texArg(go(k[1]))}`;
      case 'msqrt':
        return `\\sqrt${texArg(all(n))}`;
      case 'mroot':
        return `\\sqrt[${go(k[1]).trim()}]${texArg(go(k[0]))}`;
      case 'msup':
        return `${texGroup(go(k[0]))}^${texArg(go(k[1]))}`;
      case 'msub':
        return `${texGroup(go(k[0]))}_${texArg(go(k[1]))}`;
      case 'msubsup':
      case 'munderover':
        return `${texGroup(go(k[0]))}_${texArg(go(k[1]))}^${texArg(go(k[2]))}`;
      case 'munder':
        return `${texGroup(go(k[0]))}_${texArg(go(k[1]))}`;
      case 'mover': {
        const a = TEX_ACCENTS[k[1]?.textContent.trim()];
        return a ? `\\${a}${texArg(go(k[0]))}` : `\\overset${texArg(go(k[1]))}${texArg(go(k[0]))}`;
      }
      case 'mfenced':
        return `\\left${texFence(n.getAttribute('open') ?? '(')}${k.map(go).join(',')}\\right${texFence(n.getAttribute('close') ?? ')')}`;
      case 'mtable':
        return `\\begin{matrix}${k.map(r => [...r.children].map(go).join(' & ')).join(' \\\\ ')}\\end{matrix}`;
      case 'annotation':
      case 'annotation-xml':
      case 'mphantom':
        return '';
      default:
        return k.length ? all(n) : charsToTex(t);
    }
  };
  return go(node).replace(/\s+/g, ' ').trim();
}

/** A Word formula (OMML) to TeX. */
function ommlToTex(node) {
  const val = (n, name) => attr(kid(n, name), 'val');
  const inner = (n, name) => {
    const e = kid(n, name);
    return e ? all(e) : '';
  };
  const all = n => kids(n).map(go).join('');
  const go = n => {
    switch (n.localName) {
      case 'r': {
        const s = kids(n, 't')
          .map(t => t.textContent)
          .join('');
        const p = kid(n, 'rPr');
        if (kid(p, 'nor')) return `\\text{${s.replace(/[{}\\$%&#_]/g, '\\$&')}}`;
        if (TEX_FUNCS.test(s.trim())) return `\\${s.trim()} `;
        const x = charsToTex(s);
        return val(p, 'sty') === 'p' && /^[A-Za-z]{2,}$/.test(s) ? `\\mathrm{${s}}` : val(p, 'sty') === 'b' ? `\\mathbf{${x}}` : x;
      }
      case 'f': {
        const a = inner(n, 'num');
        const b = inner(n, 'den');
        const type = val(kid(n, 'fPr'), 'type');
        return type === 'lin'
          ? `${texGroup(a)}/${texGroup(b)}`
          : type === 'noBar'
            ? `\\binom${texArg(a)}${texArg(b)}`
            : `\\frac${texArg(a)}${texArg(b)}`;
      }
      case 'sSup':
        return `${texGroup(inner(n, 'e'))}^${texArg(inner(n, 'sup'))}`;
      case 'sSub':
        return `${texGroup(inner(n, 'e'))}_${texArg(inner(n, 'sub'))}`;
      case 'sSubSup':
        return `${texGroup(inner(n, 'e'))}_${texArg(inner(n, 'sub'))}^${texArg(inner(n, 'sup'))}`;
      case 'sPre':
        return `{}_${texArg(inner(n, 'sub'))}^${texArg(inner(n, 'sup'))}${inner(n, 'e')}`;
      case 'rad': {
        const d = inner(n, 'deg').trim();
        return `\\sqrt${d ? `[${d}]` : ''}${texArg(inner(n, 'e'))}`;
      }
      case 'nary': {
        const c = val(kid(n, 'naryPr'), 'chr') || '∫';
        const a = inner(n, 'sub');
        const b = inner(n, 'sup');
        return `${(SYMBOL_TEX[c] || c).trim()}${a ? `_${texArg(a)}` : ''}${b ? `^${texArg(b)}` : ''} ${inner(n, 'e')}`;
      }
      case 'd': {
        const p = kid(n, 'dPr');
        const a = val(p, 'begChr') ?? '(';
        const b = val(p, 'endChr') ?? ')';
        const sep = val(p, 'sepChr') ?? '|';
        const es = kids(n, 'e');
        const only = es.length === 1 && kids(es[0]).length === 1 && kids(es[0])[0];
        if (only?.localName === 'm') {
          const env = { '()': 'pmatrix', '[]': 'bmatrix', '||': 'vmatrix', '{}': 'Bmatrix' }[a + b];
          if (env) return go(only).replace(/\{matrix\}/g, `{${env}}`);
          if (a === '{' && b === '') return go(only).replace(/\{matrix\}/g, '{cases}');
        }
        if (only?.localName === 'eqArr' && a === '{' && b === '') return go(only).replace(/\{aligned\}/g, '{cases}');
        return `\\left${texFence(a)}${es.map(all).join(sep)}\\right${texFence(b)}`;
      }
      case 'm':
        return `\\begin{matrix}${kids(n, 'mr')
          .map(r => kids(r, 'e').map(all).join(' & '))
          .join(' \\\\ ')}\\end{matrix}`;
      case 'eqArr':
        return `\\begin{aligned}${kids(n, 'e').map(all).join(' \\\\ ')}\\end{aligned}`;
      case 'func':
        return `${inner(n, 'fName')}${inner(n, 'e')}`;
      case 'limLow':
        return `${inner(n, 'e').trim()}_${texArg(inner(n, 'lim'))}`;
      case 'limUpp':
        return `${inner(n, 'e').trim()}^${texArg(inner(n, 'lim'))}`;
      case 'acc': {
        const c = val(kid(n, 'accPr'), 'chr') || '̂';
        return `\\${TEX_ACCENTS[c] || 'hat'}${texArg(inner(n, 'e'))}`;
      }
      case 'bar':
        return `\\${val(kid(n, 'barPr'), 'pos') === 'bot' ? 'underline' : 'overline'}${texArg(inner(n, 'e'))}`;
      case 'groupChr':
        return `\\${val(kid(n, 'groupChrPr'), 'pos') === 'top' ? 'overbrace' : 'underbrace'}${texArg(inner(n, 'e'))}`;
      case 'borderBox':
        return `\\boxed${texArg(inner(n, 'e'))}`;
      default:
        return /Pr$/.test(n.localName) ? '' : all(n);
    }
  };
  return go(node).replace(/\s+/g, ' ').trim();
}

/** A readable one-line version for formats with no formula support. */
function texToText(tex) {
  const SUP = {
    0: '⁰',
    1: '¹',
    2: '²',
    3: '³',
    4: '⁴',
    5: '⁵',
    6: '⁶',
    7: '⁷',
    8: '⁸',
    9: '⁹',
    '+': '⁺',
    '-': '⁻',
    '=': '⁼',
    '(': '⁽',
    ')': '⁾',
    n: 'ⁿ',
    i: 'ⁱ',
    T: 'ᵀ',
    ' ': '',
  };
  const SUB = {
    0: '₀',
    1: '₁',
    2: '₂',
    3: '₃',
    4: '₄',
    5: '₅',
    6: '₆',
    7: '₇',
    8: '₈',
    9: '₉',
    '+': '₊',
    '-': '₋',
    '=': '₌',
    '(': '₍',
    ')': '₎',
    a: 'ₐ',
    e: 'ₑ',
    i: 'ᵢ',
    j: 'ⱼ',
    k: 'ₖ',
    m: 'ₘ',
    n: 'ₙ',
    o: 'ₒ',
    p: 'ₚ',
    r: 'ᵣ',
    s: 'ₛ',
    t: 'ₜ',
    x: 'ₓ',
    ' ': '',
  };
  let i = 0;
  const s = tex;
  const group = () => {
    while (s[i] === ' ') i++;
    if (s[i] === '{') {
      i++;
      const r = seq('}');
      i++;
      return r;
    }
    if (s[i] === '\\') return command();
    return s[i++] || '';
  };
  const wrap = x => ([...x].length > 1 && !/^(\d[\d.]*|\p{L}+)$/u.test(x) ? `(${x})` : x);
  const small = (x, map, mark) => ([...x].every(c => map[c] !== undefined) ? [...x].map(c => map[c]).join('') : `${mark}${wrap(x)}`);
  const command = () => {
    i++;
    if (!/[a-zA-Z]/.test(s[i] || '')) {
      const c = s[i++];
      return c === '\\' ? '; ' : ',:; '.includes(c) ? ' ' : c === '!' ? '' : c || '';
    }
    let n = '';
    while (/[a-zA-Z]/.test(s[i] || '')) n += s[i++];
    if (/^[dt]?frac$/.test(n)) {
      const a = group();
      const b = group();
      return `${wrap(a)}/${wrap(b)}`;
    }
    if (n === 'binom') {
      const a = group();
      const b = group();
      return `C(${a}, ${b})`;
    }
    if (n === 'sqrt') {
      let d = '';
      const e = s[i] === '[' ? s.indexOf(']', i) : -1;
      if (e > 0) {
        d = small(s.slice(i + 1, e), SUP, '^');
        i = e + 1;
      }
      const x = group();
      return `${d}√${wrap(x)}`;
    }
    if (
      /^(text|mathrm|mathbf|mathit|mathsf|mathbb|mathcal|operatorname|boldsymbol|textbf|textit|mbox|underline|boxed|overbrace|underbrace)$/.test(
        n,
      )
    )
      return group();
    if (/^(hat|bar|vec|tilde|dot|ddot|overline|check)$/.test(n))
      return (
        group() +
        {
          hat: '\u0302',
          bar: '\u0304',
          vec: '\u20d7',
          tilde: '\u0303',
          dot: '\u0307',
          ddot: '\u0308',
          overline: '\u0305',
          check: '\u030c',
        }[n]
      );
    if (/^(left|right|big|Big|bigg|Bigg|displaystyle|textstyle|limits|nolimits|quad|qquad)[lr]?$/.test(n)) {
      if (/^q/.test(n)) return '  ';
      if (/^(left|right)$/.test(n) && s[i] === '.') i++;
      return '';
    }
    if (n === 'begin' || n === 'end') {
      const env = group();
      return n === 'begin' ? (env === 'cases' ? '{ ' : /matrix/.test(env) ? '[' : '') : /matrix/.test(env) ? ']' : '';
    }
    if (Object.hasOwn(TEX_SYMBOLS, n)) {
      if (s[i] === ' ') i++;
      return TEX_SYMBOLS[n];
    }
    if (s[i] === ' ') i++;
    return TEX_FUNCS.test(n) ? n + ' ' : n;
  };
  const seq = stop => {
    let out = '';
    while (i < s.length && s[i] !== stop) {
      const c = s[i];
      if (c === '{') out += group();
      else if (c === '\\') out += command();
      else if (c === '^') {
        i++;
        out += small(group().trim(), SUP, '^');
      } else if (c === '_') {
        i++;
        out += small(group().trim(), SUB, '_');
      } else if (c === '&' || c === '~') {
        i++;
        out += ' ';
      } else {
        out += c;
        i++;
      }
    }
    return out;
  };
  let out = '';
  while (i < s.length) {
    out += seq('');
    if (i < s.length) i++;
  }
  return out
    .replace(/\s*([=≤≥≠≈≡→⇒⇐⇔↔∈∉⊂⊆⊃⊇∪∩∧∨±∓×÷∝∼])\s*/g, ' $1 ')
    .replace(/(\S)\s*\+\s*(?=\S)/g, '$1 + ')
    .replace(/\( ([±∓]) /g, '($1')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;)\]])/g, '$1')
    .trim();
}

/** Loads the TeX engine only when a document really contains formulas. */
async function mathEngine() {
  await Packs.script('temml');
  return (tex, display) => {
    try {
      return temml.renderToString(tex, { displayMode: !!display, throwOnError: true, annotate: false });
    } catch {
      return null;
    }
  };
}

/** MathML (as made by the TeX engine) to Word's own formula markup, so formulas stay editable. */
function mathmlToOmml(mathml) {
  const root = new DOMParser().parseFromString(mathml, 'text/html').querySelector('math');
  if (!root) return null;
  const NARY = '∑∏∐∫∬∭∮⋃⋂⨁⨂';
  const m = (tag, body, props = '') => `<m:${tag}>${props}${body}</m:${tag}>`;
  const e = (tag, n) => `<m:${tag}>${n ? row([n]) : ''}</m:${tag}>`;
  const text = (s, style) =>
    s
      ? `<m:r>${style ? `<m:rPr>${style}</m:rPr>` : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${xesc(s)}</m:t></m:r>`
      : '';
  const isOp = (n, set) => n?.localName === 'mo' && set.includes(n.textContent.trim()) && n.textContent.trim();
  const unwrap = n => {
    while (n && /^(mrow|mstyle|mpadded)$/.test(n.localName) && n.children.length === 1) n = n.children[0];
    return n;
  };
  const naryOf = n => {
    const b = unwrap(n?.children?.[0]);
    return /^(msubsup|munderover|msub|munder|msup|mover)$/.test(n?.localName || '') && isOp(b, NARY);
  };
  const nary = (n, operand) => {
    const u = unwrap(n);
    const k = [...(u.children || [])];
    const bare = isOp(u, NARY);
    const c = bare || isOp(unwrap(k[0]), NARY);
    const lo = bare ? null : /sup$|^mover$/.test(u.localName) && !/subsup/.test(u.localName) ? null : k[1];
    const hi = bare ? null : /^(msubsup|munderover)$/.test(u.localName) ? k[2] : /^(msup|mover)$/.test(u.localName) ? k[1] : null;
    return m(
      'nary',
      `${e('sub', lo)}${e('sup', hi)}<m:e>${operand}</m:e>`,
      `<m:naryPr><m:chr m:val="${c}"/><m:limLoc m:val="${/under/.test(u.localName) ? 'undOvr' : 'subSup'}"/>${lo ? '' : '<m:subHide m:val="1"/>'}${hi ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>`,
    );
  };
  const row = list => {
    let out = '';
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      const u = unwrap(n);
      if (naryOf(u) || isOp(u, NARY)) {
        // the operand is what follows, up to a relation or a plus sign
        let j = i + 1;
        while (j < list.length && !(list[j].localName === 'mo' && /^[=<>≤≥≈≡+−,→⇒-]$/.test(list[j].textContent.trim()) && j > i + 1)) j++;
        out += nary(u, row(list.slice(i + 1, j)));
        i = j - 1;
        continue;
      }
      out += go(n);
    }
    return out;
  };
  const table = (n, tag) =>
    m(
      tag,
      [...n.children].map(r => m('mr', [...r.children].map(c => `<m:e>${row([...c.children])}</m:e>`).join(''))).join(''),
      `<m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${Math.max(1, ...[...n.children].map(r => r.children.length))}"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs></m:mPr>`,
    );
  const go = n => {
    const k = [...n.children];
    const t = n.textContent.replace(/[\u2061-\u2064]/g, '');
    switch (n.localName) {
      case 'mi':
        return text(t, t.length > 1 || n.getAttribute('mathvariant') === 'normal' ? '<m:sty m:val="p"/>' : '');
      case 'mn':
        return text(t);
      case 'mo':
        return text(t.trim() || (t ? ' ' : ''));
      case 'mtext':
        return text(t, '<m:nor/>');
      case 'mspace':
        return parseFloat(n.getAttribute('width')) > 0.2 ? text(' ', '<m:nor/>') : '';
      case 'mfrac':
        return m(
          'f',
          e('num', k[0]) + e('den', k[1]),
          /^0/.test(n.getAttribute('linethickness') || '') ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : '',
        );
      case 'msqrt':
        return m('rad', `<m:deg/><m:e>${row(k)}</m:e>`, '<m:radPr><m:degHide m:val="1"/></m:radPr>');
      case 'mroot':
        return m('rad', e('deg', k[1]) + e('e', k[0]));
      case 'msup':
        return m('sSup', e('e', k[0]) + e('sup', k[1]));
      case 'msub':
        return m('sSub', e('e', k[0]) + e('sub', k[1]));
      case 'msubsup':
        return m('sSubSup', e('e', k[0]) + e('sub', k[1]) + e('sup', k[2]));
      case 'munder':
        return m('limLow', e('e', k[0]) + e('lim', k[1]));
      case 'mover': {
        const c = k[1]?.textContent.trim();
        const a = { '^': '̂', ˆ: '̂', '~': '̃', '˜': '̃', '¯': '̅', '‾': '̅', '→': '⃗', '⃗': '⃗', '˙': '̇', '¨': '̈', ˇ: '̌' }[c];
        if (c === '‾' || c === '¯') return m('bar', e('e', k[0]), '<m:barPr><m:pos m:val="top"/></m:barPr>');
        return a ? m('acc', e('e', k[0]), `<m:accPr><m:chr m:val="${a}"/></m:accPr>`) : m('limUpp', e('e', k[0]) + e('lim', k[1]));
      }
      case 'munderover':
        return m('limUpp', `<m:e>${m('limLow', e('e', k[0]) + e('lim', k[1]))}</m:e>` + e('lim', k[2]));
      case 'mtable':
        return table(n, 'm');
      case 'annotation':
      case 'annotation-xml':
      case 'mphantom':
        return '';
      case 'mrow':
      case 'math':
      case 'semantics':
      case 'mstyle':
      case 'mpadded':
      case 'menclose': {
        const a = k[0];
        const z = k[k.length - 1];
        const fence = x =>
          x?.localName === 'mo' &&
          (x.getAttribute('fence') === 'true' ||
            x.getAttribute('stretchy') === 'true' ||
            /^[()[\]{}|‖⟨⟩⌊⌋⌈⌉]?$/.test(x.textContent.trim()));
        const open = a?.localName === 'mo' ? a.textContent.trim() : null;
        const close = z?.localName === 'mo' ? z.textContent.trim() : null;
        if (n.localName === 'mrow' && k.length > 1 && fence(a) && '([{|‖⟨⌊⌈'.includes(open) && open && (fence(z) || close === null)) {
          const shut = fence(z) && k.length > 1 && z !== a;
          return m(
            'd',
            `<m:e>${row(k.slice(1, shut ? -1 : undefined))}</m:e>`,
            `<m:dPr><m:begChr m:val="${xesc(open)}"/><m:endChr m:val="${xesc(shut ? close : '')}"/></m:dPr>`,
          );
        }
        return row(k);
      }
      default:
        return k.length ? row(k) : text(t);
    }
  };
  const body = go(root);
  return body ? `<m:oMath>${body}</m:oMath>` : null;
}
