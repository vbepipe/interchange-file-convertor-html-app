/** Privacy: nothing that runs in the page can send anything anywhere, and the page works all the same. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { PAGE, convertText, openPage } from './helpers.mjs';

const seen = [];
let server;
let port;
before(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/interchange.html') {
      response.setHeader('content-type', 'text/html');
      response.end(fs.readFileSync(PAGE));
      return;
    }
    if (request.url === '/empty.html') {
      response.setHeader('content-type', 'text/html');
      response.end('<!DOCTYPE html><title>Empty</title><body>');
      return;
    }
    seen.push(request.url);
    response.setHeader('access-control-allow-origin', '*');
    response.end('x');
  });
  server.on('upgrade', (request, socket) => {
    seen.push(request.url); // a WebSocket
    socket.destroy();
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  ({ port } = server.address());
});
after(() => {
  server.closeAllConnections();
  server.close();
});

/** Runs in the page and tries every way to reach a server. */
async function tryEverything(address) {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const element = (tag, set, home = document.head) =>
    new Promise(done => {
      const e = document.createElement(tag);
      e.onload = e.onerror = done;
      set(e);
      home.append(e);
    });
  const ways = [
    () => fetch(`${address}/fetch`, { mode: 'no-cors' }),
    () => fetch(`${address}/keepalive`, { mode: 'no-cors', method: 'POST', body: 'x', keepalive: true }),
    () => navigator.sendBeacon(`${address}/beacon`, 'x'),
    () =>
      new Promise(done => {
        const x = new XMLHttpRequest();
        x.open('GET', `${address}/xhr`);
        x.onloadend = done;
        x.send();
      }),
    () => new WebSocket(`${address.replace('http', 'ws')}/socket`),
    () => new EventSource(`${address}/events`),
    () => element('img', e => (e.src = `${address}/image`)),
    () => element('script', e => (e.src = `${address}/script`)),
    () => element('link', e => Object.assign(e, { rel: 'stylesheet', href: `${address}/style` })),
    () => element('link', e => Object.assign(e, { rel: 'prefetch', href: `${address}/prefetch` })),
    () => element('iframe', e => (e.src = `${address}/frame`), document.body),
    () => element('video', e => (e.src = `${address}/video`), document.body),
    () => element('object', e => (e.data = `${address}/object`), document.body),
    () => new FontFace('far', `url(${address}/font)`).load(),
    () => {
      const form = document.createElement('form');
      Object.assign(form, { action: `${address}/form`, method: 'post', target: 'elsewhere' });
      document.body.append(form);
      form.submit();
    },
    () => new Worker(URL.createObjectURL(new Blob([`fetch('${address}/worker', { mode: 'no-cors' })`]))),
    () => new Worker(URL.createObjectURL(new Blob([`importScripts('${address}/worker-script')`]))),
  ];
  for (const way of ways)
    try {
      await Promise.race([way(), wait(400)]);
    } catch {
      /* blocked, as it should be */
    }
  await wait(600);
}

test('nothing in the page can reach the network', async () => {
  const { browser, page } = await openPage();
  try {
    await page.evaluate(tryEverything, `http://127.0.0.1:${port}`);
    assert.deepEqual(seen, []);
  } finally {
    await browser.close();
  }
});

test('the same attempts do reach the server from a page without the policy', async () => {
  const { browser, page } = await openPage({ url: `http://127.0.0.1:${port}/empty.html` });
  try {
    await page.evaluate(tryEverything, `http://127.0.0.1:${port}`);
    const ways = ['fetch', 'keepalive', 'beacon', 'xhr', 'socket', 'events', 'image', 'script', 'style', 'frame', 'form', 'worker'];
    const silent = ways.filter(way => !seen.includes(`/${way}`));
    assert.deepEqual(silent, [], 'the test above would not notice these');
  } finally {
    await browser.close();
    seen.length = 0;
  }
});

test('works from a web server too, and asks it for nothing but the page', async () => {
  const { browser, page, mistakes } = await openPage({ url: `http://127.0.0.1:${port}/interchange.html` });
  const asked = [];
  page.on('request', request => /^https?:/.test(request.url()) && asked.push(request.url()));
  try {
    for (const [file, target] of [
      ['report.pdf', 'docx'],
      ['orders.xlsx', 'sqlite'],
      ['chart.heic', 'jpg'],
      ['scan.jpg', 'txt'],
    ])
      assert.ok((await convertText(page, file, target)).length, `${file} to ${target}`);
    assert.deepEqual(asked, []);
    assert.deepEqual(mistakes, []);
  } finally {
    await browser.close();
  }
});
