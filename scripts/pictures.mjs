/**
 * Draws the icons of the website and the picture that chats and social networks show: assets/site. Only needed when the look changes.
 *
 *   node scripts/pictures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { root } from './engines.mjs';

const at = file => path.join(root, file);
const font = fs.readFileSync(at('assets/fonts/figtree.woff2')).toString('base64');
const logo = ({ round = 6, zoom = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="${round}"/>
<g transform="translate(16 16) scale(${zoom}) translate(-16 -16)">
<path d="M-20 10h29l14 12h29" stroke="#ffb400" stroke-width="5" fill="none"/>
<path d="M-20 22h29l14-12h29" stroke="#4d8dff" stroke-width="5" fill="none"/>
<circle cx="16" cy="16" r="5" fill="#fff" stroke="#000" stroke-width="2.5"/>
</g></svg>`;
const clipped = svg =>
  svg
    .replace('<rect', '<clipPath id="c"><rect width="32" height="32" rx="6"/></clipPath><g clip-path="url(#c)"><rect')
    .replace('</svg>', '</g></svg>');

const LINES = [
  ['#0a5cff', ['PDF', 'Word', 'Slides', 'EPUB']],
  ['#dc2018', ['Markdown', 'Web page', 'Plain text', 'LaTeX']],
  ['#00854b', ['Excel', 'CSV', 'SQLite', 'Parquet']],
  ['#7a2ff0', ['JSON', 'YAML', 'XML', 'TOML']],
  ['#ffb400', ['JPG', 'PNG', 'HEIC', 'TIFF']],
];
const share = () => {
  const lines = LINES.map(([color, stops], i) => {
    const x = 560 + i * 128;
    const y = 128 - i * 21;
    return `<path d="M-20 ${y}H${x - 24}l24 24V${i === 0 || i === 4 ? 560 : 560}" fill="none" stroke="${color}" stroke-width="16" stroke-linejoin="round"/>${stops
      .map(
        (s, k) =>
          `<circle cx="${x}" cy="${230 + k * 84}" r="11" fill="#fff" stroke="#000" stroke-width="6"/><text x="${x + 20}" y="${230 + k * 84 + 6}" font-size="18" font-weight="700">${s}</text>`,
      )
      .join('')}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Figtree"><rect width="1200" height="630" fill="#fff"/>${lines.reverse().join('')}
<text font-size="72" font-weight="800" letter-spacing="-1.6"><tspan x="60" y="290">Convert files,</tspan><tspan x="60" y="366">upload</tspan><tspan x="60" y="442">nothing</tspan></text>
<text x="60" y="500" font-size="25" font-weight="500" fill="#4a4f59"><tspan x="60">Free converter for 45 formats</tspan></text>
<rect y="574" width="1200" height="56"/><text x="60" y="610" font-size="24" font-weight="800" fill="#fff">Interchange</text><text x="1140" y="610" font-size="20" font-weight="600" fill="#fff" text-anchor="end">Open source, MIT licence</text></svg>`;
};

const browser = await chromium.launch();
const page = await browser.newPage();
const draw = async (svg, width, height, transparent = true) => {
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<style>@font-face{font-family:Figtree;src:url(data:font/woff2;base64,${font});font-weight:300 900}body{margin:0;background:none}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`,
  );
  await page.evaluate(() => document.fonts.load('700 20px Figtree').then(() => document.fonts.ready));
  return page.screenshot({ omitBackground: transparent });
};
/** An icon file with one PNG inside. */
const ico = png => {
  const head = Buffer.from([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
  head.writeUInt32LE(png.length, 14);
  return Buffer.concat([head, png]);
};
const out = (name, data) => fs.writeFileSync(at(`assets/site/${name}`), data);
fs.mkdirSync(at('assets/site'), { recursive: true });
out('favicon.svg', clipped(logo()).replace(/\n/g, '') + '\n');
out('favicon.ico', ico(await draw(clipped(logo()), 32, 32)));
out('icon-192.png', await draw(clipped(logo()), 192, 192));
out('icon-512.png', await draw(clipped(logo()), 512, 512));
// phones cut their own shape out of these two, so the sign is smaller and the ground goes to the edge
out('icon-maskable-512.png', await draw(logo({ round: 0, zoom: 0.8 }), 512, 512, false));
out('apple-touch-icon.png', await draw(logo({ round: 0, zoom: 0.9 }), 180, 180, false));
out('share.png', await draw(share(), 1200, 630, false));
await browser.close();
console.log('assets/site: icons and share.png');
