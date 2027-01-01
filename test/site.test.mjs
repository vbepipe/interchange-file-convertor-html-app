/** The website in dist/site: what search engines, servers, phones and people without a connection get. Run "npm run site" first. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import zlib from 'node:zlib';
import { cleanAddress, setAddress } from '../site/set-address.mjs';
import { BROWSER, SITE, convertText, openPage, root } from './helpers.mjs';
import { readHeaders, serve } from './server.mjs';

if (!fs.existsSync(SITE)) throw new Error('dist/site is missing. Run "npm run site" first.');
const file = name => fs.readFileSync(path.join(SITE, name));
const html = file('index.html').toString();
const files = fs
  .readdirSync(SITE, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile())
  .map(e => path.relative(SITE, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
const one = pattern => {
  const all = [...html.matchAll(pattern)];
  assert.equal(all.length, 1, `${pattern} has to be there once, not ${all.length} times`);
  return all[0][1];
};

let server;
before(async () => {
  server = await serve(SITE);
});
after(() => server.close());
const visit = options => openPage({ url: server.url, serviceWorkers: 'block', ...options });

describe('for search engines', () => {
  test('title, description and headings', () => {
    const title = one(/<title>([^<]+)<\/title>/g);
    assert.ok(title.length >= 30 && title.length <= 62, `the title has ${title.length} characters`);
    const description = one(/<meta name="description" content="([^"]+)"/g);
    assert.ok(description.length >= 110 && description.length <= 160, `the description has ${description.length} characters`);
    one(/<h1 id="start-title">([^<]+)</g);
    assert.match(html, /^<!DOCTYPE html>\s*<html lang="en"/);
    assert.doesNotMatch(one(/<meta name="robots" content="([^"]+)"/g), /noindex/);
    assert.ok(html.indexOf('<meta charset="utf-8">') < 1000);
  });

  test('everything that explains the converter can be read without JavaScript', async () => {
    const { browser, page } = await visit({ javaScriptEnabled: false });
    try {
      const text = await page.evaluate(() => document.body.innerText).catch(() => page.locator('body').innerText());
      for (const words of [
        'Convert files, upload nothing',
        'PDF to Word',
        'Plan a conversion',
        'Which format should you choose?',
        'Jupyter notebook',
        'Is this file converter really free?',
        'Vinayak Patel',
        'This page needs JavaScript',
      ])
        assert.ok(text.includes(words), words);
      assert.ok((await page.locator('#map .stop').count()) >= 45);
      assert.ok((await page.locator('#popular a, #goals a').count()) >= 24);
      assert.ok(text.match(/\p{L}+/gu).length > 1200, 'there is little to read');
    } finally {
      await browser.close();
    }
  });

  test('the guide in the file is the one that the running code makes, and nothing jumps', async () => {
    const plain = await visit({ javaScriptEnabled: false });
    const live = await visit();
    try {
      const made = await live.page.evaluate(() => {
        const text = parts => parts.flat(Infinity).filter(Boolean).map(e => e.outerHTML).join(''); // prettier-ignore
        return {
          map: text(mapParts()),
          goals: text(goalParts()),
          popular: text(popularParts()),
          table: text(tableParts()),
          'trip-plan': text(tripParts(trip)),
        };
      });
      for (const [id, markup] of Object.entries(made)) assert.equal(await plain.page.locator(`#${id}`).innerHTML(), markup, id);
      if (BROWSER === 'chromium') {
        const shift = await live.page.evaluate(
          () =>
            new Promise(done => {
              let sum = 0;
              new PerformanceObserver(list => {
                for (const e of list.getEntries()) if (!e.hadRecentInput) sum += e.value;
              }).observe({ type: 'layout-shift', buffered: true });
              setTimeout(() => done(sum), 800);
            }),
        );
        assert.ok(shift < 0.05, `the page jumps: ${shift}`);
      }
    } finally {
      await plain.browser.close();
      await live.browser.close();
    }
  });

  test('the facts for search engines are valid and say what the page says', async () => {
    const data = JSON.parse(one(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g));
    const [site, app, faq] = ['WebSite', 'WebApplication', 'FAQPage'].map(type => data['@graph'].find(x => x['@type'] === type));
    assert.ok(site && app && faq);
    assert.equal(app.softwareVersion, JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version);
    assert.equal(app.offers.price, '0');
    assert.equal(app.creator.name, 'Vinayak Patel');
    assert.match(app.dateModified, /^\d{4}-\d\d-\d\d$/);
    assert.ok(!('aggregateRating' in app) && !('review' in app), 'nobody has rated this page, so it must not say so');
    const { browser, page } = await visit();
    try {
      const shown = await page.evaluate(() =>
        [...document.querySelectorAll('.asked details')].map(d => {
          const copy = d.cloneNode(true);
          copy.querySelectorAll('button').forEach(b => b.remove());
          const question = copy.querySelector('summary');
          question.remove();
          return [question.textContent, copy.textContent.replace(/\s+/g, ' ').trim()];
        }),
      );
      assert.deepEqual(
        faq.mainEntity.map(q => [q.name, q.acceptedAnswer.text]),
        shown,
      );
    } finally {
      await browser.close();
    }
  });

  test('every link leads somewhere', async () => {
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    for (const [, link] of html.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https:|data:)/.test(link)) continue;
      if (/^#\w+-to-\w+$/.test(link)) continue;
      if (link.startsWith('#')) assert.ok(ids.has(link.slice(1)), link);
      else assert.ok(files.includes(link), link);
    }
    const { browser, page } = await visit();
    try {
      const lost = await page.evaluate(() =>
        [...document.querySelectorAll('a[href*="-to-"]')].map(a => a.getAttribute('href')).filter(h => !tripOf(h)),
      );
      assert.deepEqual(lost, []);
    } finally {
      await browser.close();
    }
  });

  test('the address is filled in everywhere, can be changed, and odd ones are refused', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
    try {
      for (const name of files.filter(n => /^(index|404)\.html|^(robots|sitemap)/.test(n)))
        fs.copyFileSync(path.join(SITE, name), path.join(copy, name));
      for (const [given, address] of [
        ['https://convert.example.org', 'https://convert.example.org/'],
        ['https://example.org/tools/index.html', 'https://example.org/tools/'],
      ]) {
        setAddress(copy, given, '2027-01-31');
        const page = fs.readFileSync(path.join(copy, 'index.html'), 'utf8');
        assert.equal(page.match(/rel="canonical"/g).length, 1);
        assert.ok(page.includes(`<link rel="canonical" href="${address}">`));
        assert.ok(page.includes(`<meta property="og:image" content="${address}share.png">`));
        const graph = JSON.parse(/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1])['@graph'];
        assert.equal(graph.find(x => x['@type'] === 'WebApplication').url, address);
        assert.deepEqual(
          graph.map(x => x['@id']),
          ['website', 'app', 'questions'].map(id => `${address}#${id}`),
        );
        assert.ok(fs.readFileSync(path.join(copy, 'sitemap.xml'), 'utf8').includes(`<loc>${address}</loc><lastmod>2027-01-31</lastmod>`));
        assert.ok(fs.readFileSync(path.join(copy, 'robots.txt'), 'utf8').includes(`Sitemap: ${address}sitemap.xml`));
        assert.ok(fs.readFileSync(path.join(copy, '404.html'), 'utf8').includes(`<a href="${new URL(address).pathname}">`));
        assert.equal(zlib.brotliDecompressSync(fs.readFileSync(path.join(copy, 'index.html.br'))).toString(), page);
        assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(copy, 'index.html.gz'))).toString(), page);
      }
      for (const odd of [
        'example.org',
        'ftp://example.org',
        'javascript:alert(1)',
        'https://example.org/?a=1',
        'https://a:b@example.org',
        'https://example.org/"><script>',
        '',
      ])
        assert.throws(() => cleanAddress(odd), odd);
    } finally {
      fs.rmSync(copy, { recursive: true });
    }
  });

  test('nothing in there is a leftover from the workshop', () => {
    for (const name of files.filter(n => /\.(html|js|txt|xml|webmanifest)$/.test(n) && !/THIRD|interchange\.html/.test(n)))
      assert.doesNotMatch(file(name).toString(), /\{\{[A-Z_]+\}\}|sourceMappingURL|localhost|127\.0\.0\.1|\/home\/\w+\//, name);
    assert.ok(!files.some(n => /\.(map|ts|log)$|node_modules|(^|\/)\.env/.test(n)));
  });
});

describe('fast', () => {
  test('a first visit takes less than 250 KB, and no engine', async () => {
    server.log.length = 0;
    const { browser } = await visit();
    await browser.close();
    const asked = [...new Set(server.log.map(r => r.path.split('?')[0]))];
    assert.ok(!asked.some(p => p.startsWith('/engines/')), asked.join(' '));
    const sent = p => {
      const name = p === '/' ? 'index.html' : p.slice(1);
      return fs.statSync(path.join(SITE, files.includes(`${name}.br`) ? `${name}.br` : name)).size;
    };
    const total = asked.reduce((n, p) => n + sent(p), 0);
    assert.ok(total < 250_000, `${Math.round(total / 1000)} KB: ${asked.join(' ')}`);
  });

  test('a conversion loads only what it needs, once, and sends nothing', async () => {
    const { browser, page, mistakes } = await visit();
    try {
      server.log.length = 0;
      await convertText(page, { name: 'secret-name.md', data: '# Secret words\n\nbody' }, 'html');
      await convertText(page, { name: 'secret-name.md', data: '# Secret words\n\nbody' }, 'pdf');
      const asked = server.log.map(r => r.path).filter(p => !/^\/(favicon|icon|apple)/.test(p)); // browsers ask for icons when they like
      assert.deepEqual([...new Set(asked)], asked, 'something was loaded twice');
      assert.ok(asked.length && asked.every(p => /^\/engines\/(marked|fonts|highlight)\.[\da-f]{10}\.bin$/.test(p)), asked.join(' '));
      assert.ok(server.log.every(r => r.method === 'GET' && !r.headers.cookie));
      assert.doesNotMatch(JSON.stringify(server.log), /secret/i);
      assert.deepEqual(mistakes, []);
    } finally {
      await browser.close();
    }
  });

  test('packed copies match the files beside them', () => {
    for (const name of files.filter(n => /\.(br|gz)$/.test(n))) {
      const data = name.endsWith('.br') ? zlib.brotliDecompressSync(file(name)) : zlib.gunzipSync(file(name));
      assert.ok(data.equals(file(name.slice(0, -3))), name);
    }
  });

  test('names with a checksum tell the truth', () => {
    const named = files.filter(n => /^(assets|engines)\/.*\.[\da-f]{10}\.\w+$/.test(n));
    assert.ok(named.length >= 20);
    for (const name of named)
      assert.equal(crypto.createHash('sha256').update(file(name)).digest('hex').slice(0, 10), /\.([\da-f]{10})\./.exec(name)[1], name);
  });
});

describe('safe', () => {
  const rules = readHeaders(file('_headers').toString());
  const headers = rules.find(r => r[0] === '/*')[1];
  const fixed = Object.entries(headers).filter(([name]) => name !== 'Cache-Control');

  test('every server configuration sends the same headers', () => {
    assert.ok(fixed.length >= 8);
    const folder = path.join(SITE, '../server');
    for (const name of ['nginx.conf', 'nginx-docker.conf', 'Caddyfile']) {
      const text = fs.readFileSync(path.join(folder, name), 'utf8');
      for (const [header, value] of fixed) assert.ok(text.includes(`${header} "${value}"`), `${name}: ${header}`);
    }
    const apache = file('.htaccess').toString();
    for (const [header, value] of fixed) assert.ok(apache.includes(`Header always set ${header} "${value}"`), `.htaccess: ${header}`);
  });

  test('scripts that are not part of the page do not run, and nothing else can be reached', async () => {
    const { browser, page, mistakes } = await visit();
    try {
      const got = await page.evaluate(async () => {
        const out = {};
        const s = document.createElement('script');
        s.textContent = 'window.injected = 1';
        document.head.append(s);
        document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="window.injected = 2">');
        await new Promise(done => setTimeout(done, 200));
        out.injected = window.injected ?? 'blocked';
        try {
          out.eval = (0, eval)('1');
        } catch {
          out.eval = 'blocked';
        }
        for (const [name, address, options] of [
          ['elsewhere', 'https://example.org/'],
          ['post elsewhere', 'https://example.org/', { method: 'POST', body: 'x', mode: 'no-cors' }],
        ])
          out[name] = await fetch(address, options).then(
            () => 'reached',
            () => 'blocked',
          );
        return out;
      });
      assert.deepEqual(got, { injected: 'blocked', eval: 'blocked', elsewhere: 'blocked', 'post elsewhere': 'blocked' });
      assert.deepEqual(mistakes, []);
    } finally {
      await browser.close();
    }
  });

  test('no other website can show the page inside itself', async () => {
    const { browser, page } = await openPage({ url: 'about:blank', serviceWorkers: 'block' });
    try {
      await page.setContent(`<iframe src="${server.url}" width="500" height="500"></iframe>`);
      await page.waitForTimeout(1200);
      const inside = await Promise.all(
        page
          .frames()
          .slice(1)
          .map(f =>
            Promise.race([
              f.evaluate(() => !!document.getElementById('start')).catch(() => false),
              new Promise(done => setTimeout(done, 3000, false)), // Firefox never answers for a page it refused
            ]),
          ),
      );
      assert.ok(!inside.includes(true));
    } finally {
      await browser.close();
    }
  });

  test('an engine that was changed on the way is refused', async () => {
    const { browser, context, page } = await visit();
    try {
      await context.route(/engines\/marked/, async route => {
        const answer = await route.fetch();
        const body = await answer.body();
        body[100] ^= 1;
        return route.fulfill({ response: answer, body });
      });
      await assert.rejects(convertText(page, { name: 'a.md', data: '# x' }, 'html'), /could not be loaded/);
      await context.unroute(/engines\/marked/);
      assert.match(await convertText(page, { name: 'a.md', data: '# x' }, 'html'), /<h1/, 'it works again afterwards');
    } finally {
      await browser.close();
    }
  });

  test('after an update, an old page asks to be reloaded', async () => {
    const { browser, context, page } = await visit();
    try {
      await context.route(/engines\//, route => route.fulfill({ status: 404, body: '' }));
      await assert.rejects(
        convertText(page, { name: 'a.md', data: '# x' }, 'html'),
        /has been updated since you opened it|could not be loaded/,
      );
    } finally {
      await browser.close();
    }
  });

  test('unknown addresses get a helpful page and no listing', async () => {
    for (const odd of ['nothing', '../package.json', '%2e%2e/%2e%2e/package.json', 'engines/', '.env', '.git/config']) {
      const answer = await fetch(server.url + odd);
      assert.equal(answer.status, 404, odd);
      assert.match(await answer.text(), /This line ends here/);
    }
  });
});

describe('installed and offline', () => {
  test('the manifest and its icons are complete', () => {
    const manifest = JSON.parse(file('manifest.webmanifest'));
    for (const key of ['name', 'short_name', 'start_url', 'display', 'icons', 'theme_color']) assert.ok(manifest[key], key);
    for (const icon of manifest.icons) {
      const png = file(icon.src);
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes, icon.src);
    }
    assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
    assert.deepEqual([file('share.png').readUInt32BE(16), file('share.png').readUInt32BE(20)], [1200, 630]);
  });

  // Playwright can only watch service workers in Chromium
  test('works without a connection', { skip: BROWSER !== 'chromium' && 'only Chromium', timeout: 90_000 }, async () => {
    const offline = await serve(SITE);
    const { browser, page } = await openPage({ url: offline.url, serviceWorkers: 'allow' });
    try {
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(async () => (await caches.keys()).some(name => name.startsWith('interchange-page-')));
      await page.reload();
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      await convertText(page, { name: 'a.md', data: '# One' }, 'html');
      offline.down = true;
      await page.reload();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.ready), 'yes');
      assert.match(await convertText(page, { name: 'a.md', data: '# Two' }, 'html'), /Two/, 'a part that was used before');
      await assert.rejects(convertText(page, { name: 'a.yaml', data: 'a: 1' }, 'json'), /not on your device yet|could not be loaded/);
      offline.down = false;
      await page.locator('#questions summary', { hasText: 'without the internet' }).click();
      await page.click('#keep');
      await page.waitForFunction(() => document.getElementById('keep').textContent === 'Everything is on this device', null, {
        timeout: 30_000,
      });
      offline.down = true;
      await page.reload();
      assert.match(await convertText(page, { name: 'a.yaml', data: 'a: 1' }, 'json'), /"a": 1/);
      assert.ok((await convertText(page, { name: 'a.csv', data: 'a,b\n1,2\n' }, 'xlsx')).length);
    } finally {
      offline.close();
      await browser.close();
    }
  });
});

describe('the trip planner', () => {
  test('follows addresses, links and both lists, and converts the chosen file as planned', async () => {
    const { browser, page, mistakes } = await visit({ viewport: { width: 1280, height: 900 } });
    try {
      assert.match(await page.locator('#trip-plan h3').innerText(), /PDF to Word/);
      await page.goto(`${server.url}#md-to-pdf`);
      await page.waitForFunction(() => document.querySelector('#trip-plan h3').textContent === 'Markdown to PDF');
      assert.equal(await page.locator('#trip-go').innerText(), 'Choose a Markdown file');
      await page.locator('#popular a', { hasText: 'CSV to JSON' }).click();
      await page.waitForFunction(() => document.querySelector('#trip-plan h3').textContent === 'CSV to JSON');
      await page.selectOption('#trip-from', 'md');
      assert.ok((await page.locator('#trip-to option').count()) > 8);
      await page.selectOption('#trip-to', 'docx');
      assert.equal(new URL(page.url()).hash, '#md-to-docx');
      await page.click('#trip-turn');
      assert.match(await page.locator('#trip-plan h3').innerText(), /Word to Markdown/);
      await page.click('#trip-turn');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#trip-go')]);
      await chooser.setFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Notes') });
      await page.waitForFunction(() => app.files[0]?.job?.state === 'done');
      assert.equal(await page.evaluate(() => app.files[0].target), 'docx');
      assert.deepEqual(mistakes, []);
    } finally {
      await browser.close();
    }
  });

  test('ignores addresses that are no trip', async () => {
    const { browser, page, mistakes } = await visit();
    try {
      for (const odd of [
        '#pdf-to-pdf',
        '#__proto__-to-docx',
        '#constructor-to-toString',
        '#pdf-to-<img src=x onerror=alert(1)>',
        '#-to-',
        '#sql-to-csv',
        '#%',
        '#PDF-to-DOCX',
        `#${'a'.repeat(5000)}-to-b`,
      ]) {
        await page.evaluate(hash => {
          location.hash = hash;
        }, odd);
        await page.waitForTimeout(30);
        assert.match(await page.locator('#trip-plan h3').innerText(), /PDF to Word/, odd);
      }
      assert.deepEqual(mistakes, []);
    } finally {
      await browser.close();
    }
  });

  test('has an answer for every pair of formats', async () => {
    const { browser, page } = await visit();
    try {
      const gaps = await page.evaluate(() => {
        const out = [];
        for (const from of Object.keys(FORMATS).filter(f => FORMATS[f].opens))
          for (const to of goesTo(from)) {
            const text = tripParts({ from, to })
              .filter(Boolean)
              .map(e => e.textContent)
              .join(' ');
            if (/undefined|null|NaN|\[object/.test(text) || guidance(typical(from), to).kept.length === 0)
              out.push(`${from} to ${to}: ${text}`);
          }
        return out;
      });
      assert.deepEqual(gaps, []);
    } finally {
      await browser.close();
    }
  });
});
