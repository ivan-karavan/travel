const { test: base, expect, chromium } = require('@playwright/test');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');

const test = base.extend({
  site: async ({}, use) => {
    const server = await startPwaServer(resolve(__dirname, '../dist'));
    try { await use(server); } finally { await server.close(); }
  }
});

async function ready(page, site) {
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

async function changeVersion(page, site, variant) {
  site.setVariant(variant);
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.ready; await registration.update(); });
}

test('installs under the travel subpath with its own app identity and valid icons', async ({ site }) => {
  const profile = await mkdtemp(join(tmpdir(), 'travel-pwa-'));
  const context = await chromium.launchPersistentContext(profile, { headless: true, channel: process.env.PW_BROWSER_CHANNEL });
  try {
    const page = await context.newPage();
    await ready(page, site);
    const session = await context.newCDPSession(page);
    const manifest = await session.send('Page.getAppManifest');
    expect(manifest.errors).toEqual([]);
    const data = JSON.parse(manifest.data);
    expect(data.id).toBe('/travel/');
    expect(data.display).toBe('standalone');
    expect(new URL(data.scope, manifest.url).pathname).toBe('/travel/');
    expect(new URL(data.start_url, manifest.url).pathname).toBe('/travel/japan-2027.html');
    expect(data.icons.some(icon => icon.sizes === '192x192')).toBe(true);
    expect(data.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true);
    await expect.poll(async () => (await session.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
    await session.detach();
  } finally { await context.close(); await rm(profile, { recursive: true, force: true }); }
});

test('cold offline start retains all plan views, personal progress and the map download', async ({ page, context, site }) => {
  await ready(page, site);
  await page.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await page.getByLabel('Мои заметки', { exact: true }).fill('Сохранить время на прогулку');
  await page.getByRole('link', { name: 'Бюджет', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Еда', exact: true }).fill('55000');
  await page.getByRole('link', { name: 'Подготовка 8', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Подать визовые документы во второй половине февраля.', exact: true }).check();
  await page.getByRole('link', { name: 'Места и еда 43', exact: true }).click();
  await page.getByLabel('Найти место', { exact: true }).fill('MISOJYU');
  await page.locator('[data-favorite="misojyu_asakusa_honten"]').click();
  await context.setOffline(true);
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Япония ждёт.', exact: true })).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
  await expect(page.locator('.preparation-preview')).toContainText('1 из 8');
  await page.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await expect(page.getByLabel('Мои заметки', { exact: true })).toHaveValue('Сохранить время на прогулку');
  await page.locator('[data-day="2027-05-23"]').click();
  await expect(page.locator('.day-detail')).toContainText('Ранний поезд в Кансай');
  await page.getByRole('link', { name: 'Где остановиться', exact: true }).click();
  await expect(page.locator('.lodging-card')).toHaveCount(4);
  await page.getByRole('link', { name: 'Бюджет', exact: true }).click();
  await expect(page.locator('#budget-total')).toHaveText('599 000 ₽');
  await page.getByRole('link', { name: 'Места и еда 43', exact: true }).click();
  await page.locator('[data-action="favorite-filter"]').click();
  await expect(page.locator('.place-card')).toHaveCount(1);
  await expect(page.locator('.place-card')).toContainText('MISOJYU');
  const downloadWait = page.waitForEvent('download');
  await page.getByRole('link', { name: 'CSV для My Maps', exact: true }).click();
  const download = await downloadWait;
  expect(await readFile(await download.path(), 'utf8')).toContain('MISOJYU');
  await page.getByRole('link', { name: 'Путеводитель', exact: true }).click();
  await page.getByRole('link', { name: 'Подготовка', exact: true }).click();
  await expect(page.locator('.guide-content')).toContainText('Японская виза');
});

test('explicit update keeps notes and foreign application caches', async ({ page, context, site }) => {
  await ready(page, site);
  await page.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await page.getByLabel('Мои заметки', { exact: true }).fill('Заметка переживает обновление');
  await page.evaluate(async () => {
    for (const name of ['beauty-app:/beauty_app/:core-sentinel', 'gym-test-cache', 'travel-app:/another/:core-sentinel']) {
      const cache = await caches.open(name);
      await cache.put(new URL('/sentinel', location.origin), new Response('keep'));
    }
    await caches.open('travel-app:/travel/:core-obsolete');
  });
  await changeVersion(page, site, 'updated');
  const update = page.getByRole('button', { name: 'Обновить приложение', exact: true });
  await expect(update).toBeVisible();
  const navigation = page.waitForEvent('framenavigated', frame => frame === page.mainFrame());
  await update.click();
  await navigation;
  await page.waitForLoadState('domcontentloaded');
  await expect(page.getByLabel('Мои заметки', { exact: true })).toHaveValue('Заметка переживает обновление');
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  const cachesAfter = await page.evaluate(() => caches.keys());
  expect(cachesAfter).toContain('beauty-app:/beauty_app/:core-sentinel');
  expect(cachesAfter).toContain('gym-test-cache');
  expect(cachesAfter).toContain('travel-app:/another/:core-sentinel');
  expect(cachesAfter).not.toContain('travel-app:/travel/:core-obsolete');
  await context.setOffline(true);
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Япония — план обновлён.', exact: true })).toBeVisible();
});

test('a failed update leaves the last complete offline plan usable', async ({ page, context, site }) => {
  await ready(page, site);
  await changeVersion(page, site, 'broken');
  await expect(page.locator('#pwa-notice')).toContainText('обновление');
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeHidden();
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Япония ждёт.', exact: true })).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
});

test('an incomplete first install never claims the plan is saved', async ({ page, site }) => {
  site.setVariant('broken');
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pwa-status')).toContainText('Не удалось сохранить');
  await expect(page.getByRole('heading', { name: 'Япония — план обновлён.', exact: true })).toBeVisible();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false);
  site.setVariant('base');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
});

test('update is deferred when personal progress cannot be saved', async ({ page, site }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('Quota', 'QuotaExceededError'); }; });
  await ready(page, site);
  await page.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await page.getByLabel('Мои заметки', { exact: true }).fill('Несохранённая заметка');
  await changeVersion(page, site, 'updated');
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('экспорт');
  await expect(page.getByLabel('Мои заметки', { exact: true })).toHaveValue('Несохранённая заметка');
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeVisible();
});

test('source-only development never registers an offline worker', async ({ page, site }) => {
  site.setVariant('development');
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Добавить на главный экран', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test('mixed successful responses never replace the complete offline snapshot', async ({ page, context, site }) => {
  await ready(page, site);
  await changeVersion(page, site, 'mixed');
  await expect(page.locator('#pwa-notice')).toContainText('обновление');
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeHidden();
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Япония ждёт.', exact: true })).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
});

test('failed rollback does not delete the active versions offline cache', async ({ page, context, site }) => {
  await ready(page, site);
  await changeVersion(page, site, 'updated');
  await expect(page.getByRole('button', { name: 'Обновить приложение', exact: true })).toBeVisible();
  await changeVersion(page, site, 'rollback');
  await expect(page.locator('#pwa-notice')).toContainText('обновление');
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Япония ждёт.', exact: true })).toBeVisible();
  await expect(page.locator('#pwa-status')).toHaveText('Без интернета · план доступен');
});

test('recovered storage does not let an unsaved old tab overwrite a newer checklist', async ({ page, context, site }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    window.blockedWrites = true;
    Storage.prototype.setItem = function (...args) { if (window.blockedWrites) throw new DOMException('Quota', 'QuotaExceededError'); return original.apply(this, args); };
  });
  await ready(page, site);
  await page.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await page.getByLabel('Мои заметки', { exact: true }).fill('Несохранённая заметка');
  await page.evaluate(() => { window.blockedWrites = false; });
  const second = await context.newPage();
  await ready(second, site);
  await second.getByRole('link', { name: 'Подготовка 8', exact: true }).click();
  await second.getByRole('checkbox', { name: 'Подать визовые документы во второй половине февраля.', exact: true }).check();
  await changeVersion(page, site, 'updated');
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('экспорт');
  await second.reload({ waitUntil: 'domcontentloaded' });
  await expect(second.getByRole('checkbox', { name: 'Подать визовые документы во второй половине февраля.', exact: true })).toBeChecked();
});

test('a stalled optional image cannot block an app update', async ({ page, site }) => {
  await ready(page, site);
  await page.evaluate(() => { const image = new Image(); image.src = 'slow-image.png'; document.body.append(image); });
  await expect.poll(() => site.slowImageRequested).toBe(true);
  await changeVersion(page, site, 'updated');
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Япония — план обновлён.', exact: true })).toBeVisible();
});

test('updating a stale tab does not overwrite progress saved in another tab', async ({ page, context, site }) => {
  await ready(page, site);
  await page.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await page.getByLabel('Мои заметки', { exact: true }).fill('Первая запись');
  const second = await context.newPage();
  await ready(second, site);
  await second.getByRole('link', { name: 'Маршрут по дням', exact: true }).click();
  await second.getByLabel('Мои заметки', { exact: true }).fill('Новая запись в другом окне');
  await changeVersion(page, site, 'updated');
  const navigation = page.waitForEvent('framenavigated', frame => frame === page.mainFrame());
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await navigation;
  await expect(page.getByLabel('Мои заметки', { exact: true })).toHaveValue('Новая запись в другом окне');
});

test('another open window can apply an update already activated elsewhere', async ({ page, context, site }) => {
  await ready(page, site);
  const second = await context.newPage();
  await ready(second, site);
  await changeVersion(page, site, 'updated');
  await page.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Япония — план обновлён.', exact: true })).toBeVisible();
  await second.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await expect(second.getByRole('heading', { name: 'Япония — план обновлён.', exact: true })).toBeVisible();
  await expect(second.locator('#pwa-notice')).toBeHidden();
});

test.describe('iPhone', () => {
  test.use({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' });
  test('installation button explains the Safari flow on a narrow screen', async ({ page, site }) => {
    await ready(page, site);
    await page.getByRole('button', { name: 'Добавить на главный экран', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Safari');
    await expect(page.getByRole('dialog')).toContainText('Поделиться');
    await expect(page.getByRole('dialog')).toContainText('На экран');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
