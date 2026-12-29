const VERSION = "__BUILD_VERSION__";
const CORE_ASSETS = /*__CORE_ASSETS__*/ [];
const CORE_INTEGRITY = /*__CORE_INTEGRITY__*/ {};
const BASE = new URL('./', self.location.href);
const PREFIX = `travel-app:${BASE.pathname}:`;
const CORE_CACHE = `${PREFIX}core-${VERSION}`;
const MEDIA_CACHE = `${PREFIX}media`;
const CORE_PATHS = new Set(CORE_ASSETS.map(file => new URL(file, BASE).pathname));
const INDEX = new URL('index.html', BASE).href;
const IMAGE_HOSTS = new Set(['images.unsplash.com', 'www.hakonenomori-okada.jp', 'www.kajikaso.co.jp']);

const assetRequest = file => new Request(new URL(file, BASE), { cache: 'reload', integrity: CORE_INTEGRITY[file] });

async function reuseAsset(previous, cache, file) {
  const url = new URL(file, BASE).href;
  const response = await caches.match(url, { cacheName:previous });
  if (!response?.ok) return false;
  // Cache.put does not enforce request integrity. Check the actual bytes against
  // the new build before copying a photo or an executable street layer.
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  if ('sha256-' + btoa(String.fromCharCode(...new Uint8Array(digest))) !== CORE_INTEGRITY[file]) return false;
  await cache.put(url, response);
  return true;
}

async function installPlan(cache, previous) {
  if (!previous) return cache.addAll(CORE_ASSETS.map(assetRequest));
  const media = CORE_ASSETS.filter(file => file.startsWith('assets/sights/') || file.startsWith('maps/streets/'));
  const pending = new Set(CORE_ASSETS);
  // Limit the number of decoded files in memory on a phone.
  for (let i = 0; i < media.length; i += 6) {
    await Promise.all(media.slice(i, i + 6).map(async file => {
      if (await reuseAsset(previous, cache, file).catch(() => false)) pending.delete(file);
    }));
  }
  await cache.addAll(Array.from(pending, assetRequest));
}

async function offlineReady(repair) {
  const cache = await caches.open(CORE_CACHE);
  const urls = new Set((await cache.keys()).map(request => request.url));
  const missing = CORE_ASSETS.filter(file => !urls.has(new URL(file, BASE).href));
  if (!missing.length) return true;
  if (!repair) return false;
  // Add only missing files in one operation, with the same integrity checks as installation.
  await cache.addAll(missing.map(assetRequest));
  return true;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const existed = names.includes(CORE_CACHE);
    const previous = !existed && names.find(name => name.startsWith(`${PREFIX}core-`));
    try {
      const cache = await caches.open(CORE_CACHE);
      await installPlan(cache, previous);
    } catch (error) {
      if (!existed) await caches.delete(CORE_CACHE);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(`${PREFIX}core-`) && name !== CORE_CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'GET_OFFLINE_STATUS' && event.ports[0]) {
    event.waitUntil((async () => {
      let ready = false;
      try {
        ready = await offlineReady(event.data.repair === true && event.data.version === VERSION);
      } catch { /* A missing cache must not be reported as offline-ready. */ }
      event.ports[0].postMessage({ ready, version: VERSION });
    })());
  }
});

async function coreResource(url) {
  const cache = await caches.open(CORE_CACHE).catch(() => null);
  const cached = cache ? await cache.match(url).catch(() => null) : null;
  if (cached) return cached;
  // A normal network response never enters the versioned cache without an integrity check.
  return fetch(url).catch(() => Response.error());
}

async function imageResource(request) {
  const cache = await caches.open(MEDIA_CACHE).catch(() => null);
  const cached = cache ? await cache.match(request).catch(() => null) : null;
  if (cached) return cached;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (cache && (response.ok || response.type === 'opaque')) {
      await cache.put(request, response.clone()).catch(() => {});
      const keys = await cache.keys().catch(() => []);
      await Promise.all(keys.slice(0, Math.max(0, keys.length - 24)).map(key => cache.delete(key))).catch(() => {});
    }
    return response;
  } catch { return Response.error(); }
  finally { clearTimeout(timeout); }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const ownScope = url.origin === BASE.origin && url.pathname.startsWith(BASE.pathname);
  if (ownScope && request.mode === 'navigate' && url.pathname === BASE.pathname) {
    event.respondWith(coreResource(INDEX));
  } else if (ownScope && CORE_PATHS.has(url.pathname)) {
    event.respondWith(coreResource(new URL(url.pathname, BASE).href));
  } else if (request.destination === 'image' && (ownScope || IMAGE_HOSTS.has(url.hostname))) {
    event.respondWith(imageResource(request));
  }
});
