const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { resolve, extname, sep } = require('node:path');
const { createHash } = require('node:crypto');

const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.csv': 'text/csv; charset=utf-8' };

async function startPwaServer(root) {
  let variant = 'base';
  let slowImageRequested = false;
  const workerSource = await readFile(resolve(root, 'sw.js'), 'utf8');
  const core = JSON.parse(workerSource.match(/const CORE_ASSETS = (\[[\s\S]*?\]);/)[1]);
  const workers = new Map();
  const requests = [];
  async function content(file, mode, expected = false) {
    let data = await readFile(resolve(root, file));
    const variant = mode === 'rollback' ? 'base' : mode;
    if (variant !== 'base') {
      const version = variant === 'development' ? 'development' : 'test-' + variant;
      if (file.endsWith('.html') && !(variant === 'mixed' && file === 'japan-2027.html' && !expected)) data = Buffer.from(data.toString().replace(/(<meta name="app-build" content=")[^"]+("\s*\/?>)/, '$1' + version + '$2'));
      if (file === 'assets/planner.js') data = Buffer.from(data.toString().replace("itinerary:'Маршрут'", "itinerary:'Маршрут — новая версия'"));
    }
    return data;
  }
  async function worker(mode) {
    if (mode === 'base' || mode === 'rollback') return workerSource;
    if (workers.has(mode)) return workers.get(mode);
    const integrities = {};
    for (const file of core) integrities[file] = 'sha256-' + createHash('sha256').update(await content(file, mode, true)).digest('base64');
    const result = workerSource.replace(/const VERSION = "[^"]+";/, 'const VERSION = "test-' + mode + '";').replace(/const CORE_INTEGRITY = \{[\s\S]*?\};/, 'const CORE_INTEGRITY = ' + JSON.stringify(integrities) + ';');
    workers.set(mode, result);
    return result;
  }
  const server = createServer(async (request, response) => {
    const mode = variant;
    const url = new URL(request.url, 'http://localhost');
    if (!url.pathname.startsWith('/travel/')) { response.writeHead(404).end(); return; }
    const file = decodeURIComponent(url.pathname.slice('/travel/'.length)) || 'index.html';
    requests.push(file);
    const path = resolve(root, file);
    if (!path.startsWith(resolve(root) + sep)) { response.writeHead(403).end(); return; }
    if (file === 'slow-image.png') { slowImageRequested = true; return; }
    if (['broken', 'rollback'].includes(mode) && file === 'maps/japan-daily-walks.json') { response.writeHead(503).end('Unavailable'); return; }
    try {
      const data = file === 'sw.js' ? await worker(mode) : await content(file, mode);
      response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(data);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/travel/',
    requests,
    setVariant(value) { variant = value; },
    get slowImageRequested() { return slowImageRequested; },
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  };
}

module.exports = { startPwaServer };
