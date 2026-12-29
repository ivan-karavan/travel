const {selectDay,nav,toggleTheme,checked}=require('./helpers/navigation.cjs');
const { test: base, expect, chromium } = require('@playwright/test');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');
const test = base.extend({ site: async ({}, use) => { const server = await startPwaServer(resolve(__dirname, '../dist')); try { await use(server); } finally { await server.close(); } } });
const visa = 'Подать визовые документы во второй половине февраля.';
const flight = 'Оформить единый авиабилет с защищёнными пересадками и сквозным багажом.';
async function ready(page, site) { await page.goto(site.url, { waitUntil: 'domcontentloaded' }); await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн'); await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true); }
async function changeVersion(page, site, value) { site.setVariant(value); await page.evaluate(async () => { const registration = await navigator.serviceWorker.ready; await registration.update(); }); }

test('installs under the travel subpath with its own identity and valid icons', async ({ site }) => {
  const profile = await mkdtemp(join(tmpdir(), 'travel-pwa-'));
  const context = await chromium.launchPersistentContext(profile, { headless: true, channel: process.env.PW_BROWSER_CHANNEL, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage(); await ready(page, site);
    const session = await context.newCDPSession(page); const manifest = await session.send('Page.getAppManifest');
    expect(manifest.errors).toEqual([]); const data = JSON.parse(manifest.data);
    expect(data.id).toBe('/travel/'); expect(data.display).toBe('standalone');
    expect(new URL(data.scope, manifest.url).pathname).toBe('/travel/');
    expect(new URL(data.start_url, manifest.url).pathname).toBe('/travel/japan-2027.html');
    expect(data.icons.some(icon => icon.sizes === '192x192')).toBe(true);
    expect(data.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true);
    await expect.poll(async () => (await session.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]); await session.detach();
  } finally { await context.close(); await rm(profile, { recursive: true, force: true }); }
});

test('cold offline start retains checklist and all read-only plan views', async ({ page, context, site }) => {
  await ready(page, site); await nav(page, 'tasks');
  await page.getByRole('checkbox', { name: visa, exact: true }).check();
  await context.setOffline(true); await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await expect(page.locator('#itinerary-map .dm-map').first()).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
  await nav(page,'overview'); await expect(page.locator('#workspace a[href="#tasks"]')).toContainText('1 из 8');
  await nav(page, 'itinerary'); await selectDay(page,'2027-05-23');
  await expect(page.locator('.day-detail')).toContainText('Москва');
  await nav(page, 'lodging'); await expect(page.locator('.lodging-card')).toHaveCount(4);
  await nav(page, 'estimate'); await expect(page.locator('#budget-total')).toHaveText('595 089 ₽');
  await expect(page.locator('input[type="number"],textarea')).toHaveCount(0);
  await nav(page, 'places'); await page.getByLabel('Найти место', { exact: true }).fill('MISOJYU');
  await expect(page.locator('.place-card')).toHaveCount(1);
  const downloadWait = page.waitForEvent('download'); await page.getByRole('link', { name: 'CSV для My Maps', exact: true }).click();
  expect(await readFile(await (await downloadWait).path(), 'utf8')).toContain('MISOJYU');
  await page.locator('.place-title').click(); await page.getByRole('button',{name:'Показать карту Google',exact:true}).click();
  await expect(page.locator('.offline-map-message')).toContainText('нет интернета');
  await expect(page.locator('#map-frame')).toHaveCount(0);
  await page.getByRole('button', { name: 'Закрыть подробности', exact: true }).click();
  await page.locator('[data-nav="reference"]').click(); await page.getByRole('link',{name:'Документы, деньги и связь'}).click();
  await expect(page.locator('.guide-content')).toContainText('Японская виза');
});

test('legacy checklist is preserved while legacy notes and budget edits stay out of the UI', async ({ page, site }) => {
  const legacy = { schemaVersion: 1, tasks: { 'task-x1hnq0': true }, favorites: ['misojyu_asakusa_honten'], notes: { '2027-05-10': 'Старая заметка' }, budget: { food: 55000 } };
  await page.addInitScript(value => localStorage.setItem('japan-2027-planner-v1', JSON.stringify(value)), legacy);
  await ready(page, site); await nav(page, 'tasks');
  await checked(page,visa);
  await page.getByRole('checkbox', { name: flight, exact: true }).check();
  await nav(page, 'estimate'); await expect(page.locator('#budget-total')).toHaveText('595 089 ₽');
  await nav(page, 'itinerary'); await expect(page.locator('textarea')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('japan-2027-planner-v1')))).toEqual(legacy);
});

test('explicit update keeps checklist and foreign application caches', async ({ page, context, site }) => {
  await ready(page, site); await nav(page, 'tasks'); await page.getByRole('checkbox', { name: visa, exact: true }).check();
  await page.evaluate(async () => { for (const name of ['beauty-app:/beauty_app/:core-sentinel', 'gym-test-cache', 'travel-app:/another/:core-sentinel']) { const cache = await caches.open(name); await cache.put(new URL('/sentinel', location.origin), new Response('keep')); } await caches.open('travel-app:/travel/:core-obsolete'); });
  await changeVersion(page, site, 'updated');
  const navigation = page.waitForEvent('framenavigated', frame => frame === page.mainFrame());
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click(); await navigation;
  await checked(page,visa);
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  const names = await page.evaluate(() => caches.keys());
  for (const name of ['beauty-app:/beauty_app/:core-sentinel', 'gym-test-cache', 'travel-app:/another/:core-sentinel']) expect(names).toContain(name);
  expect(names).not.toContain('travel-app:/travel/:core-obsolete');
  await context.setOffline(true); await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /^Маршрут — новая версия / })).toBeVisible();
});

test('an update reuses verified maps and photos but reloads missing or corrupt files', async ({ page, context, site }) => {
  await ready(page, site);
  const photo = 'assets/sights/kiyosumi.webp', street = 'maps/streets/tokyo.js';
  await page.evaluate(async ({photo, street}) => {
    const key = (await caches.keys()).find(name => name.startsWith('travel-app:/travel/:core-'));
    const cache = await caches.open(key);
    if (!await cache.delete(new URL(photo, location.href))) throw new Error('test photo missing');
    await cache.put(new URL(street, location.href), new Response('stale map'));
  }, {photo, street});
  site.requests.length = 0;
  await changeVersion(page, site, 'updated');
  await expect(page.getByRole('button', { name:'Обновить приложение' })).toBeVisible();
  const media = site.requests.filter(file => /^(assets\/sights|maps\/streets)\//.test(file));
  expect(media.sort()).toEqual([photo, street]);
  await page.getByRole('button', { name:'Обновить приложение' }).click();
  await expect(page.getByRole('heading', { name:/новая версия/ })).toBeVisible();
  await context.setOffline(true);
  await page.goto(site.url + 'japan-2027.html#day/2027-05-10');
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
  await expect.poll(() => page.locator('.sight-photo img').first().evaluate(img => img.naturalWidth)).toBeGreaterThan(300);
  await page.locator('[data-itinerary-mode=map]').click();
  await expect(page.locator('[data-streets] path').first()).toBeAttached();
});

test('failed update leaves the last complete offline plan usable', async ({ page, context, site }) => {
  await ready(page, site); await changeVersion(page, site, 'broken');
  await expect(page.locator('#pwa-notice')).toContainText('обновление');
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeHidden();
  await context.setOffline(true); await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await expect(page.locator('#itinerary-map .dm-map').first()).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
});
test('incomplete first install never claims the plan is saved', async ({ page, site }) => {
  site.setVariant('broken'); await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false);
  site.setVariant('base'); await page.reload({ waitUntil: 'domcontentloaded' }); await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
});
test('update is deferred when checklist cannot be saved', async ({ page, site }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('Quota', 'QuotaExceededError'); }; });
  await ready(page, site); await nav(page, 'tasks'); await page.getByRole('checkbox', { name: visa, exact: true }).check();
  await changeVersion(page, site, 'updated'); await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('скачайте чеклист');
  await checked(page,visa);
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeVisible();
});
test('source-only development never registers an offline worker', async ({ page, site }) => {
  site.setVariant('development'); await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await nav(page,'settings'); await expect(page.locator('#settings-offline-status')).not.toContainText('Сохраняем');
  await page.getByRole('button', { name: 'Добавить на главный экран', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});
test('mixed successful responses never replace the complete offline snapshot', async ({ page, context, site }) => {
  await ready(page, site); await changeVersion(page, site, 'mixed');
  await expect(page.locator('#pwa-notice')).toContainText('обновление');
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeHidden();
  await context.setOffline(true); await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await expect(page.locator('#itinerary-map .dm-map').first()).toBeVisible();
});
test('failed rollback does not delete the active versions offline cache', async ({ page, context, site }) => {
  await ready(page, site); await changeVersion(page, site, 'updated'); await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeVisible();
  await changeVersion(page, site, 'rollback'); await expect(page.locator('#pwa-notice')).toContainText('обновление');
  await context.setOffline(true); await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await expect(page.locator('#itinerary-map .dm-map').first()).toBeVisible();
});
test('recovered storage does not let an unsaved old window overwrite a newer checklist', async ({ page, context, site }) => {
  await page.addInitScript(() => { const original = Storage.prototype.setItem; window.blockedWrites = true; Storage.prototype.setItem = function (...args) { if (window.blockedWrites) throw new DOMException('Quota', 'QuotaExceededError'); return original.apply(this, args); }; });
  await ready(page, site); await nav(page, 'tasks'); await page.getByRole('checkbox', { name: visa, exact: true }).check();
  await page.evaluate(() => { window.blockedWrites = false; });
  const second = await context.newPage(); await ready(second, site); await nav(second, 'tasks'); await second.getByRole('checkbox', { name: flight, exact: true }).check();
  await changeVersion(page, site, 'updated'); await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('скачайте чеклист');
  await second.reload({ waitUntil: 'domcontentloaded' }); await checked(second,flight);
});
test('stalled optional image cannot block an app update', async ({ page, site }) => {
  await ready(page, site); await page.evaluate(() => { const image = new Image(); image.src = 'slow-image.png'; document.body.append(image); });
  await expect.poll(() => site.slowImageRequested).toBe(true); await changeVersion(page, site, 'updated');
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Маршрут — новая версия / })).toBeVisible();
});
test('two windows retain independent checklist marks through update', async ({ page, context, site }) => {
  await ready(page, site); await nav(page, 'tasks'); await page.getByRole('checkbox', { name: visa, exact: true }).check();
  const second = await context.newPage(); await ready(second, site); await nav(second, 'tasks'); await second.getByRole('checkbox', { name: flight, exact: true }).check();
  await changeVersion(page, site, 'updated'); const navigation = page.waitForEvent('framenavigated', frame => frame === page.mainFrame());
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click(); await navigation;
  await checked(page,visa); await checked(page,flight);
});
test('checklist sync preserves expanded routes and focused place search in another window', async ({ page, context, site }) => {
  await ready(page, site); await nav(page, 'itinerary');
  await selectDay(page,'2027-05-10');
  const walk = page.locator('.walk-card').first();
  await walk.locator('summary').click();
  const second = await context.newPage(); await ready(second, site); await nav(second, 'tasks');
  await second.getByRole('checkbox', { name: visa, exact: true }).check();
  await nav(page,'overview'); await expect(page.locator('#workspace a[href="#tasks"]')).toContainText('1 из 8'); await nav(page,'itinerary');
  await expect(walk).toHaveAttribute('open', '');
  await nav(page, 'places');
  const query = page.getByLabel('Найти место', { exact: true });
  await query.fill('MISOJYU');
  await second.getByRole('checkbox', { name: flight, exact: true }).check();

  await expect(query).toBeFocused();
  await expect(query).toHaveValue('MISOJYU'); await nav(page,'overview'); await expect(page.locator('#workspace a[href="#tasks"]')).toContainText('2 из 8');
});
test('another open window can apply an update already activated elsewhere', async ({ page, context, site }) => {
  await ready(page, site); const second = await context.newPage(); await ready(second, site); await changeVersion(page, site, 'updated');
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click(); await expect(page.getByRole('heading', { name: /^Маршрут — новая версия / })).toBeVisible();
  await second.getByRole('button', { name: 'Обновить приложение', exact: true }).click(); await expect(second.getByRole('heading', { name: /^Маршрут — новая версия / })).toBeVisible();
  await expect(second.locator('#pwa-notice')).toBeHidden();
});
test('installation help works on a phone and explains the first launch from its icon', async ({ page, site }) => {
  await ready(page, site); await nav(page,'settings'); await page.getByRole('button', { name: 'Добавить на главный экран', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Safari'); await expect(page.getByRole('dialog')).toContainText('иконки');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a responsive controller still reporting activating must verify the whole offline copy', async ({page,site,context}) => {
  await ready(page,site);
  // WebKit can leave the page's state property at "activating" across an
  // update reload. Keep the actual service worker, messages and cache intact.
  await page.addInitScript(() => {
    const state = Object.getOwnPropertyDescriptor(ServiceWorker.prototype, 'state').get;
    Object.defineProperty(ServiceWorker.prototype, 'state', {get() {
      const actual = state.call(this);
      return this === navigator.serviceWorker.controller && actual === 'activated' ? 'activating' : actual;
    }});
  });
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller.state)).toBe('activating');
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await page.evaluate(async () => {
    const key = (await caches.keys()).find(name => name.startsWith('travel-app:/travel/:core-'));
    const cache = await caches.open(key);
    if (!await cache.delete(new URL('maps/streets/nara.js',location.href))) throw new Error('test map missing');
  });
  await page.reload();
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  await page.locator('#pwa-retry').click();
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
});

test('a failed first download can be retried from the app without a reload', async ({ page, site, context }) => {
  // rollback serves the original build with one missing file, then the same build recovers.
  site.setVariant('rollback');
  await page.goto(site.url, {waitUntil:'domcontentloaded'});
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  const retry = page.getByRole('button', { name:'Сохранить снова' });
  expect(await retry.count()).toBe(1);
  await page.evaluate(() => { window.stillHere = true; });
  site.setVariant('base');
  await retry.click();
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  expect(await page.evaluate(() => window.stillHere)).toBe(true);
  await expect(retry).toBeHidden();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.program-blocks')).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
});

test('retrying during a deployment offers the new build instead of mislabelling the open one', async ({ page, site }) => {
  site.setVariant('broken');
  await page.goto(site.url, {waitUntil:'domcontentloaded'});
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  site.setVariant('base');
  await page.getByRole('button', { name:'Сохранить снова' }).click();
  await expect(page.locator('#pwa-status')).toHaveText('Новая версия готова к открытию');
  await page.getByRole('button', { name:'Обновить приложение' }).click();
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
});

test('repair fills only missing assets and refuses a different build without clearing progress', async ({ page, site, context }) => {
  await ready(page, site);
  await nav(page, 'tasks');
  await page.getByRole('checkbox', {name:visa,exact:true}).check();
  await nav(page, 'settings');
  await page.evaluate(async () => {
    const key = (await caches.keys()).find(name => name.startsWith('travel-app:/travel/:core-'));
    const cache = await caches.open(key);
    if (!await cache.delete(new URL('assets/planner.js', location.href))) throw new Error('test asset missing');
  });
  const check = async () => {
    await page.getByRole('button', {name:'Установка и офлайн'}).click();
    await page.locator('#pwa-check').click();
    await page.keyboard.press('Escape');
  };
  await check();
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  const retry = page.getByRole('button', { name:'Сохранить снова' });
  expect(await retry.count()).toBe(1);
  site.setVariant('mixed');
  await retry.click();
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  expect(await page.evaluate(async () => !!await caches.match(new URL('assets/planner.js', location.href)))).toBe(false);
  // A complete reinstall would fail here because the already cached walks file returns 503.
  site.setVariant('rollback');
  await retry.click();
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await context.setOffline(true);
  await page.reload();
  await nav(page, 'tasks');
  await checked(page, visa);
});
