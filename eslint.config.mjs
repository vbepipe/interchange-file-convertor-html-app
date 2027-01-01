import fs from 'node:fs';
import globals from 'globals';

/**
 * The files in src/ are joined into one script, so each may use what the others declare at the top level.
 * These names are collected here, so that a misspelt one is still reported as unknown.
 */
const shared = {};
for (const file of fs.readdirSync('src').filter(name => name.endsWith('.js')))
  for (const [, kind, name] of fs.readFileSync(`src/${file}`, 'utf8').matchAll(/^(?:async )?(function\*?|class|const|let) (\w+)/gm))
    shared[name] = kind === 'let' ? 'writable' : 'readonly';

/** What the engines in src/engines and node_modules leave in the global scope once they are loaded. */
const engines = {
  XLSX: 'readonly',
  UTIF: 'readonly',
  PQ: 'readonly',
  TOML: 'readonly',
  YAML: 'readonly',
  fflate: 'readonly',
  initSqlJs: 'readonly',
  libheif: 'readonly',
  marked: 'readonly',
  emojiNames: 'readonly',
  hljs: 'readonly',
  mermaid: 'readonly',
  temml: 'readonly',
  TesseractCore: 'readonly',
};

const rules = {
  'constructor-super': 'error',
  'for-direction': 'error',
  'getter-return': 'error',
  'no-class-assign': 'error',
  'no-compare-neg-zero': 'error',
  'no-const-assign': 'error',
  'no-constant-condition': ['error', { checkLoops: false }],
  'no-dupe-args': 'error',
  'no-dupe-class-members': 'error',
  'no-dupe-else-if': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-empty-character-class': 'error',
  'no-ex-assign': 'error',
  'no-func-assign': 'error',
  'no-global-assign': 'error',
  'no-import-assign': 'error',
  'no-invalid-regexp': 'error',
  'no-loss-of-precision': 'error',
  'no-new-native-nonconstructor': 'error',
  'no-obj-calls': 'error',
  'no-octal': 'error',
  'no-redeclare': ['error', { builtinGlobals: false }],
  'no-self-assign': 'error',
  'no-setter-return': 'error',
  'no-shadow-restricted-names': 'error',
  'no-sparse-arrays': 'error',
  'no-this-before-super': 'error',
  'no-undef': 'error',
  'no-unexpected-multiline': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-unsafe-optional-chaining': 'error',
  'no-unused-private-class-members': 'error',
  'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
  'no-useless-backreference': 'error',
  'no-useless-catch': 'error',
  'no-var': 'error',
  'one-var': ['error', 'never'],
  'prefer-const': ['error', { destructuring: 'all' }],
  'use-isnan': 'error',
  'valid-typeof': 'error',
};

export default [
  { ignores: ['dist/', 'node_modules/'] },
  {
    files: ['src/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...globals.browser, ...globals.worker, ...engines, ...shared } },
    rules,
  },
  { files: ['src/engines/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.browser }, rules },
  {
    files: ['*.mjs', 'scripts/*.mjs', 'test/*.mjs'],
    // functions in the tests also run inside the page, where the page's own names exist
    languageOptions: {
      ecmaVersion: 2025,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser, ...shared, Interchange: 'readonly' },
    },
    rules: { ...rules, 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] },
  },
];
