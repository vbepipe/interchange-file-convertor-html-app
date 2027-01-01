/**
 * Tells the website its own address. Search engines and previews in chats need it in full.
 *
 *   node set-address.mjs https://convert.example.org
 *
 * Works on the folder "public" beside this file, needs Node.js 18 or later and nothing else, and can be repeated with another address.
 * It fills in the canonical link and the sharing picture in index.html, and writes sitemap.xml and robots.txt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

/** Checks an address and gives it with a slash at the end. */
export function cleanAddress(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`"${text}" is not an address. It has to look like https://convert.example.org`);
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.search || url.hash || /["'<>\s]/.test(text))
    throw new Error(`"${text}" cannot be used. Give only the address of the website, such as https://convert.example.org/tools/`);
  return url.href.replace(/(index\.html)?$/, '').replace(/\/?$/, '/');
}

/** Writes an address into the website in `folder`. `date` is the day of the last change, such as 2027-01-31. */
export function setAddress(folder, text, date) {
  const address = cleanAddress(text);
  const file = path.join(folder, 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  const head = `<!-- address --><link rel="canonical" href="${address}"><meta property="og:url" content="${address}"><meta property="og:image" content="${address}share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="A transit map of file formats with the words: Convert files, upload nothing"><!-- /address -->`;
  const next = html
    .replace(/<!-- address -->.*?<!-- \/address -->/s, () => head)
    .replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/, (all, start, json, end) => {
      const data = JSON.parse(json);
      for (const item of data['@graph']) {
        item['@id'] = address + '#' + item['@id'].split('#').pop();
        if (item['@type'] !== 'FAQPage') item.url = address;
        if (item['@type'] === 'WebApplication')
          Object.assign(item, { image: `${address}share.png`, isPartOf: { '@id': `${address}#website` } });
      }
      return start + JSON.stringify(data).replace(/</g, '\\u003c') + end;
    });
  if (!next.includes(head)) throw new Error('index.html has lost the marks where the address belongs. Unpack the website again.');
  const write = (name, content) => {
    fs.writeFileSync(path.join(folder, name), content);
    // the packed copies beside the files have to match, because some servers send those
    for (const [end, pack] of [
      ['.gz', data => zlib.gzipSync(data, { level: 9 })],
      ['.br', data => zlib.brotliCompressSync(data)],
    ])
      if (name === 'index.html' || fs.existsSync(path.join(folder, name + end)))
        fs.writeFileSync(path.join(folder, name + end), pack(Buffer.from(content)));
  };
  date ||= /"dateModified":"([\d-]+)"/.exec(html)?.[1];
  write('index.html', next);
  write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${address}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>\n</urlset>\n`,
  );
  const lost = path.join(folder, '404.html');
  if (fs.existsSync(lost))
    write(
      '404.html',
      fs
        .readFileSync(lost, 'utf8')
        .replace(/(<a href=")[^"]*(")/, (all, x, y) => x + new URL(address).pathname + y)
        .replace(/(rel="icon" href=")[^"]*(favicon)/, (all, x, y) => x + new URL(address).pathname + y),
    );
  const apache = path.join(folder, '.htaccess');
  if (fs.existsSync(apache))
    fs.writeFileSync(
      apache,
      fs.readFileSync(apache, 'utf8').replace(/^ErrorDocument 404 .*$/m, `ErrorDocument 404 ${new URL(address).pathname}404.html`),
    );
  write(
    'robots.txt',
    `User-agent: *\nAllow: /\nDisallow: ${new URL(address).pathname}interchange.html\n\nSitemap: ${address}sitemap.xml\n`,
  );
  return address;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
  try {
    if (!process.argv[2]) throw new Error('Give the address of the website: node set-address.mjs https://convert.example.org');
    const address = setAddress(folder, process.argv[2]);
    console.log(`The website now knows its address: ${address}`);
    if (address.startsWith('http://'))
      console.log('Use https for a public website. Without it, browsers switch off offline use and copying.');
    if (new URL(address).pathname !== '/')
      console.log(
        'The website is in a folder. Search engines read robots.txt only at the top of a domain, so add its lines to the one there.',
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
