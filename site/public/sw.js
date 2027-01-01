/**
 * Keeps the page and its parts on the device, so that it opens without the internet and starts at once.
 *
 * The page itself is always asked for anew, and the copy is only used when the server does not answer. Everything else has a checksum in
 * its name and never changes, so the copy is used first. The build fills in the three constants.
 */
const VERSION = '{{VERSION}}';
const SHELL = ['{{SHELL}}'];
const PARTS = ['{{PARTS}}'];
const PAGE = `interchange-page-${VERSION}`;
const STORE = 'interchange-parts';
const here = path => new URL(path, self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(PAGE).then(cache => cache.addAll(SHELL.map(path => new Request(here(path), { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('interchange-page-') && name !== PAGE) await caches.delete(name);
      const wanted = new Set(PARTS.map(here));
      const store = await caches.open(STORE);
      for (const request of await store.keys()) if (!wanted.has(request.url)) await store.delete(request);
    })(),
  );
});
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  // pictures on other websites and everything unusual go their own way
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    if (url.href.split(/[?#]/)[0] === here('./')) event.respondWith(page(request));
    return;
  }
  const path = url.origin + url.pathname;
  if (PARTS.some(part => here(part) === path)) event.respondWith(kept(STORE, request));
  else if (SHELL.some(part => part !== './' && here(part) === path)) event.respondWith(kept(PAGE, request));
});
async function page(request) {
  const cache = await caches.open(PAGE);
  try {
    const answer = await fetch(request, { signal: AbortSignal.timeout(8000) });
    if (answer.ok && !answer.redirected) await cache.put(here('./'), answer.clone());
    if (answer.status < 500) return answer;
  } catch {
    // no connection: the copy is used
  }
  return (await cache.match(here('./'))) || Response.error();
}
async function kept(name, request) {
  const cache = await caches.open(name);
  const copy = await cache.match(request.url);
  if (copy) return copy;
  const answer = await fetch(request);
  if (answer.ok) await cache.put(request.url, answer.clone());
  return answer;
}
