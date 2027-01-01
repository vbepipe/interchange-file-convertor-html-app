/**
 * Runs the source without a browser, for the build and for the documentation.
 *
 * Everything up to src/65-guide.js needs no page as long as nothing is converted. prerender() calls the builders of that file, with just
 * enough of a document behind them, and gives their markup as text.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { root } from './engines.mjs';

const escaped = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const EMPTY = new Set(['input', 'br', 'img', 'hr']);

class Node {}
/** As much of an element as h() in src/65-guide.js uses. */
class Element extends Node {
  constructor(name) {
    super();
    this.name = name;
    this.attributes = new Map();
    this.children = [];
    this.dataset = {};
    this.style = {};
  }
  set className(value) {
    this.attributes.set('class', value);
  }
  /** h() sets this one as a property, because that is what a list in a running page needs. */
  set value(value) {
    this.attributes.set('value', value);
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  append(...children) {
    this.children.push(...children);
  }
  addEventListener() {}
  getContext() {
    return {};
  }
  toString() {
    const attributes = [...this.attributes].map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${escaped(v)}"`)).join('');
    const inside = this.children.map(c => (c instanceof Node ? c : escaped(c))).join('');
    return `<${this.name}${attributes}>${EMPTY.has(this.name) ? '' : `${inside}</${this.name}>`}`;
  }
}

/** The running source, without the interface. `run` evaluates an expression in it. */
export function runSource() {
  const context = vm.createContext({
    ...{ TextDecoder, TextEncoder, URL, Blob, AbortController, DOMException, console, setTimeout, structuredClone, Intl, Node },
    document: {
      documentElement: new Element('html'),
      head: new Element('head'),
      createElement: name => new Element(name),
      addEventListener() {},
      readyState: 'complete',
    },
    navigator: { language: 'en-GB', languages: ['en-GB'], hardwareConcurrency: 4 },
    location: { href: 'about:blank' },
    MessageChannel: class {
      port1 = {};
      port2 = {};
    },
    addEventListener() {},
  });
  const code = fs
    .readdirSync(path.join(root, 'src'))
    .filter(name => /^[0-6]\d-.*\.js$/.test(name))
    .sort()
    .map(name => fs.readFileSync(path.join(root, 'src', name), 'utf8'));
  vm.runInContext(code.join('\n'), context);
  return expression => vm.runInContext(expression, context);
}

/** The parts of the page that are made from tables in the source, as markup, by the name of their mark in src/page.html. */
export function prerender() {
  const run = runSource();
  const markup = expression => [run(expression)].flat(Infinity).filter(Boolean).join('');
  return {
    '{{MAP}}': markup('mapParts()'),
    '{{TRIP_FROM}}': markup("tripChoices(Object.values(FORMATS).filter(f => f.opens).map(f => f.id), 'pdf')"),
    '{{TRIP_TO}}': markup("tripChoices(goesTo('pdf'), 'docx')"),
    '{{TRIP}}': markup("tripParts({ from: 'pdf', to: 'docx' })"),
    '{{TRAM}}': run('TRAIN')
      .map((d, i) => `<path class="${i ? 'pane' : 'train'}" d="${d}"/>`)
      .join(''),
    '{{POPULAR}}': markup('popularParts()'),
    '{{GOALS}}': markup('goalParts()'),
    '{{TABLE}}': markup('tableParts()'),
    '{{CREDITS}}': markup('creditParts()'),
  };
}
