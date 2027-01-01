/**
 * Builds the edition for web servers: dist/site, ready to upload.
 *
 *   npm run site                                  without an address
 *   npm run site -- https://convert.example.org   with canonical link, sharing picture and site map
 *
 * It is the same page as dist/interchange.html, from the same source. The differences: the engines lie beside the page and are only loaded
 * when a conversion needs them, the code is made smaller, and search engines, phones and servers get what they look for.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { transform } from 'esbuild';
import { setAddress } from '../site/set-address.mjs';
import { fillPage, pageCode, version } from './build.mjs';
import { ENGINES, noticesText, root } from './engines.mjs';

const at = file => path.join(root, file);
const read = file => fs.readFileSync(at(file), 'utf8');
const OUT = at('dist/site');
const PUBLIC = path.join(OUT, 'public');
const sha = (kind, data) => crypto.createHash(kind).update(data).digest('base64');
const mark = data => crypto.createHash('sha256').update(data).digest('hex').slice(0, 10);

fs.rmSync(OUT, { recursive: true, force: true });
const put = (file, data) => {
  const full = path.join(OUT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  return data;
};

/* ---------- engines, font and code, each with its checksum in the name ---------- */

const parts = {};
for (const { id, make } of ENGINES) {
  const packed = zlib.deflateRawSync(make(), { level: 9 });
  const file = `engines/${id}.${mark(packed)}.bin`;
  put(`public/${file}`, packed);
  parts[id] = [file, `sha256-${sha('sha256', packed)}`];
}
const fontData = fs.readFileSync(at('assets/fonts/figtree.woff2'));
const font = `assets/figtree.${mark(fontData)}.woff2`;
put(`public/${font}`, fontData);

const { fflate, code } = pageCode();
const place = 'const PARTS = null;';
if (!code.includes(place)) throw new Error(`src/00-base.js has lost the line "${place}".`);
const small = async (text, loader) =>
  (await transform(text, { loader, minify: true, target: 'es2023', legalComments: 'none' })).code.trim();
const script = `/* Interchange ${version}, MIT licence. Licences of the libraries: THIRD-PARTY-NOTICES.txt */\n${await small(fflate, 'js')}\n${await small(
  code.replace(place, () => `const PARTS = ${JSON.stringify(parts)};`),
  'js',
)}\n`;
const app = `assets/app.${mark(script)}.js`;
put(`public/${app}`, script);

/* ---------- the page ---------- */

const offlineSize = Math.round(Object.values(parts).reduce((n, [file]) => n + fs.statSync(path.join(PUBLIC, file)).size, 0) / 1e6);
const css = (await small(read('src/style.css').replace('FIGTREE_WOFF2', font), 'css')).replace('font-display:block', 'font-display:swap');
const SOURCES =
  "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; manifest-src 'self'; form-action 'none'; base-uri 'none'";
let page = fillPage({
  '{{EDITION}}': 'site',
  '{{POLICY}}': SOURCES,
  '{{OWN}}': `["'self'"]`,
  '{{HEAD}}': read('site/head.html').trim().replaceAll('{{FONT}}', font),
  '{{CSS}}': css,
  '{{OFFLINE}}': `<p>Yes. After your first visit the page opens without the internet, and the parts you have used stay on your device. You can also keep every part at once (about ${offlineSize} MB), or <a href="interchange.html" download>download the whole converter as one file</a> that works anywhere.</p><p class="row"><button class="alt" id="keep" type="button" hidden>Keep everything for offline use</button></p>`,
  '{{SERVER}}': ' As on every website, the server that delivers this page may note the time and the internet address of a visit.',
  '{{JS}}': `<script defer src="${app}"></script>`,
});
page = page.replace(/<!-- The engines:[\s\S]*?<i hidden id="pk-end"><\/i>\n/, '');

/** The questions of the page, word for word, as search engines want them. */
const plain = html =>
  html
    .replace(/<button[\s\S]*?<\/button>/g, '')
    .replace(/<\/(p|li|div)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const asked = [...page.matchAll(/<details(?: open)?><summary>([^<]+)<\/summary>([\s\S]*?)<\/details>/g)]
  .filter(m => m[1].endsWith('?'))
  .map(m => ({ '@type': 'Question', name: m[1], acceptedAnswer: { '@type': 'Answer', text: plain(m[2]) } }));
if (asked.length < 5) throw new Error('The questions on the page were not found.');
const changed = new RegExp(`^## ${version.replace(/\./g, '\\.')} – (\\d{4}-\\d\\d-\\d\\d)`, 'm').exec(read('CHANGELOG.md'))?.[1];
if (!changed) throw new Error(`CHANGELOG.md has no entry for version ${version} with its date.`);
const people = [
  { '@type': 'Person', name: 'Vinayak Patel' },
  { '@type': 'Organization', name: 'Anthropic', description: 'Maker of Claude, the AI that developed this page with Vinayak Patel' },
];
const facts = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': '#website', name: 'Interchange', inLanguage: 'en' },
    {
      '@type': 'WebApplication',
      '@id': '#app',
      name: 'Interchange',
      alternateName: 'Interchange file converter',
      description: /<meta name="description" content="([^"]+)"/.exec(page)[1],
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      browserRequirements: 'A current version of Chrome, Edge, Firefox or Safari with JavaScript',
      softwareVersion: version,
      dateModified: changed,
      inLanguage: 'en',
      isAccessibleForFree: true,
      license: 'https://opensource.org/license/mit',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      creator: people[0],
      contributor: people[1],
      featureList: [...page.matchAll(/<a href="#[a-z\d]+-to-[a-z\d]+">([^<]+ to [^<]+)<\/a>/g)].map(m => m[1]),
    },
    { '@type': 'FAQPage', '@id': '#questions', mainEntity: asked },
  ],
};
page = page.replace(
  '</head>',
  () => `<script type="application/ld+json">${JSON.stringify(facts).replace(/</g, '\\u003c')}</script>\n</head>`,
);
// the scripts that stand in the page, by their checksum: nothing else that looks like a script may run
const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${sha('sha256', m[1])}'`).join(' ');
// also inside the page, for servers that cannot send headers
page = page.replace(
  '<title>',
  () => `<meta http-equiv="Content-Security-Policy" content="script-src 'self' ${inline} 'wasm-unsafe-eval' blob:">\n<title>`,
);
put('public/index.html', page);

/* ---------- what lies beside it ---------- */

for (const name of ['404.html', 'manifest.webmanifest']) put(`public/${name}`, read(`site/public/${name}`));
for (const name of fs.readdirSync(at('assets/site')).sort()) put(`public/${name}`, fs.readFileSync(at(`assets/site/${name}`)));
put('public/interchange.html', fs.readFileSync(at('dist/interchange.html')));
put('public/THIRD-PARTY-NOTICES.txt', noticesText());
put('public/LICENSE.txt', read('LICENSE'));
put('public/robots.txt', 'User-agent: *\nAllow: /\nDisallow: /interchange.html\n');
put(
  'public/sw.js',
  read('site/public/sw.js')
    .replace('{{VERSION}}', `${version}-${mark(page + script)}`)
    .replace("['{{SHELL}}']", JSON.stringify(['./', app, font, 'favicon.svg', 'manifest.webmanifest', 'icon-192.png']))
    .replace("['{{PARTS}}']", JSON.stringify(Object.values(parts).map(([file]) => file))),
);

/* ---------- what the server has to send along ---------- */

const HEADERS = {
  'Content-Security-Policy': `${SOURCES.replace("'unsafe-inline' 'wasm", `${inline} 'wasm`)}; connect-src 'self' https:; frame-ancestors 'none'; upgrade-insecure-requests`,
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy':
    'accelerometer=(), autoplay=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=(), browsing-topics=()',
};
const lines = write => Object.entries(HEADERS).map(write).join('\n');
const nginx = (port, name, folder) => {
  const add = (indent, always) => lines(([k, v]) => `${indent}add_header ${k} "${v}"${always ? ' always' : ''};`);
  return read('site/server/nginx.conf')
    .replaceAll('{{PORT}}', port)
    .replace('{{NAME}}', name)
    .replace('{{ROOT}}', folder)
    .replace('{{HEADERS}}', () => add('    ', true))
    .replaceAll(
      '{{INNER}}',
      () => `        # repeated, because nginx forgets the ones above as soon as a location adds its own\n${add('        ', true)}`,
    );
};
put('server/nginx.conf', nginx('80', 'convert.example.org;  # <--', '/var/www/interchange').replace(';  # <--;', ';  # <--'));
put(
  'server/nginx-docker.conf',
  nginx('8080', '_', '/var/www/interchange')
    .replace(/^# .*\n/gm, '')
    .replace(/^ *listen \[::\].*\n/m, '') // many machines run containers without IPv6
    .trimStart(),
);
put(
  'server/Caddyfile',
  read('site/server/Caddyfile').replace('{{HEADERS}}', () => lines(([k, v]) => `\t\t${k} "${v}"`)),
);
for (const name of ['Dockerfile', 'compose.yaml']) put(`server/${name}`, read(`site/server/${name}`));
put(
  'public/.htaccess',
  read('site/public/htaccess')
    .replace('{{BASE}}', '/')
    .replace('{{HEADERS}}', () => lines(([k, v]) => `  Header always set ${k} "${v}"`)),
);
put(
  'public/_headers',
  `# Read by Netlify and Cloudflare Pages\n/*\n${lines(([k, v]) => `  ${k}: ${v}`)}\n  Cache-Control: no-cache\n/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n/engines/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n/interchange.html\n  Content-Disposition: attachment\n`,
);
put('public/.nojekyll', '');

/* ---------- packed copies, for servers that send them ---------- */

for (const file of ['index.html', app, 'sw.js', '404.html', 'favicon.svg', 'THIRD-PARTY-NOTICES.txt', 'manifest.webmanifest']) {
  const data = fs.readFileSync(path.join(PUBLIC, file));
  put(`public/${file}.gz`, zlib.gzipSync(data, { level: 9 }));
  put(`public/${file}.br`, zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }));
}
put('set-address.mjs', read('site/set-address.mjs'));
put('START-HERE.md', read('site/START-HERE.md').replaceAll('{{VERSION}}', version));
put('LICENSE', read('LICENSE'));

const address = process.argv[2] || process.env.SITE_ADDRESS;
if (address) setAddress(PUBLIC, address, changed);

const size = file => fs.statSync(path.join(PUBLIC, file)).size;
console.log(
  `dist/site: the page is ${Math.round(size('index.html') / 1000)} KB and its code ${Math.round(size(app) / 1000)} KB, ${Math.round((size('index.html.br') + size(`${app}.br`)) / 1000)} KB together when packed. ${Object.keys(parts).length} engines lie beside it, ${offlineSize} MB in all.`,
);
console.log(
  address
    ? `Address: ${address}`
    : 'No address was given. Before the website goes public: node dist/site/set-address.mjs https://your.domain',
);
