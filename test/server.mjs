/** A web server for the tests. It sends the website with exactly the headers that public/_headers asks for, so wrong ones are noticed. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webmanifest: 'application/manifest+json',
  xml: 'application/xml',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  bin: 'application/octet-stream',
};

/** Reads a _headers file as Netlify and Cloudflare Pages do: [[pattern, {name: value}]]. */
export function readHeaders(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) rules.push([line.trim(), {}]);
    else if (!line.trim().startsWith('!')) {
      const [, name, value] = /^\s*([^:]+):\s*(.*)$/.exec(line);
      rules.at(-1)[1][name] = value;
    }
  }
  return rules;
}

/** Serves a folder. `log` collects the requests, and `down` makes the server silent, as if the internet were gone. */
export async function serve(folder) {
  const rules = readHeaders(fs.readFileSync(path.join(folder, '_headers'), 'utf8'));
  const state = { log: [], down: false };
  const server = http.createServer((request, response) => {
    if (state.down) return request.socket.destroy();
    const { pathname, search } = new URL(request.url, 'http://x');
    state.log.push({ method: request.method, path: pathname + search, headers: request.headers });
    for (const [pattern, headers] of rules)
      if (pattern.endsWith('*') ? pathname.startsWith(pattern.slice(0, -1)) : pattern === pathname)
        for (const [name, value] of Object.entries(headers)) {
          // the tests run without HTTPS, and some browsers would insist on it here as well
          if (name === 'Strict-Transport-Security') continue;
          response.setHeader(name, value.replace('; upgrade-insecure-requests', ''));
        }
    const file = path.join(folder, pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(pathname)));
    const found = file.startsWith(folder) && fs.existsSync(file) && fs.statSync(file).isFile();
    response.statusCode = !['GET', 'HEAD'].includes(request.method) ? 405 : found ? 200 : 404;
    const send = found ? file : path.join(folder, '404.html');
    const packed = /\bbr\b/.test(request.headers['accept-encoding'] || '') && fs.existsSync(`${send}.br`);
    response.setHeader('content-type', TYPES[path.extname(send).slice(1)] || 'application/octet-stream');
    if (packed) response.setHeader('content-encoding', 'br');
    response.end(request.method === 'HEAD' ? undefined : fs.readFileSync(packed ? `${send}.br` : send));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  server.unref(); // does not keep the tests running once they are finished
  return Object.assign(state, {
    url: `http://127.0.0.1:${server.address().port}/`,
    close() {
      server.closeAllConnections();
      server.close();
    },
  });
}
