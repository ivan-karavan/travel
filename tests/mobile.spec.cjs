const {selectDay,nav,toggleTheme,checked}=require('./helpers/navigation.cjs');
const { test: base, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');

const test = base.extend({
  site: async ({}, use) => {
    const server = await startPwaServer(resolve(__dirname, '../dist'));
    try { await use(server); } finally { await server.close(); }
  }
});

async function open(page, site) {
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
}
async function noOverflow(page) {
  const result = await page.evaluate(() => {
    const overflow = Array.from(document.querySelectorAll('main *,dialog[open] *')).filter(node => {
      const box = node.getBoundingClientRect();
      if (node.closest('.day-ribbon') && !node.classList.contains('day-ribbon')) return false;
      // Roads extend past the viewport so the map can pan. Keep testing the SVG
      // itself, every label, pin and control, and any geometry without clipping.
      const map = node.closest('svg.dm-map');
      if (map && node.matches('g,polygon,polyline,path') && getComputedStyle(map).overflowX === 'hidden') return false;
      return box.width > 0 && box.height > 0 && box.right > innerWidth + 2;
    }).slice(0, 5).map(node => ({ tag: node.tagName, class: node.className }));
    return { width: innerWidth, actual: document.documentElement.scrollWidth, overflow };
  });
  expect(result.actual, JSON.stringify(result)).toBeLessThanOrEqual(result.width + 1);
  expect(result.overflow, JSON.stringify(result)).toEqual([]);
}

for (const width of [360, 390, 430]) {
  test.describe('mobile ' + width, () => {
    test.use({ viewport: { width, height: 844 } });

    test('plan is read only except checklist', async ({ page, site }) => {
      await open(page, site);
      await nav(page, 'estimate');
      await expect(page.locator('input[type="number"]')).toHaveCount(0);
      await expect(page.locator('[data-action="food-budget"],[data-action="reset-budget"]')).toHaveCount(0);
      await expect(page.locator('#budget-total')).toHaveText('595 089 ₽');
      await nav(page, 'itinerary');
      await expect(page.locator('textarea')).toHaveCount(0);
      await nav(page, 'places');
      await expect(page.locator('[data-favorite],[data-action="favorite-filter"]')).toHaveCount(0);
      await expect(page.locator('[data-action="print"],button[onclick*="print"]')).toHaveCount(0);
    });

    test('every screen labels its section and fits the phone', async ({ page, site }) => {
      await open(page, site);
      for (const [key, name] of [['overview', 'Поездка'], ['itinerary', 'Маршрут'], ['places', 'Места'], ['lodging', 'Жильё'], ['estimate', 'Бюджет'], ['tasks', 'Подготовка'], ['reference', 'Районы Токио'], ['guide', 'Транспорт и аэропорты']]) {
        await nav(page, key);
        await expect(page.locator('#current-section')).toHaveText(name);
        await noOverflow(page);
      }
      await nav(page, 'itinerary');
      await selectDay(page,'2027-05-23');
      await expect(page.locator('#section-detail')).toContainText('23 мая');
    });

    test('all guide chapters use readable cards without nested horizontal tables', async ({ page, site }) => {
      await open(page, site);
      await nav(page, 'guide');
      for (const chapter of ['checklist', 'housing', 'transport', 'activities', 'food', 'shopping', 'budget', 'preparation']) {
        await page.goto(site.url + '#guide/' + chapter);
        await expect(page.locator('.guide-content #panel-'+chapter)).toBeVisible();
        await page.locator('.guide-content details').evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
        await expect(page.locator('.guide-content table')).toHaveCount(0);
        await noOverflow(page);
      }
      await page.goto(site.url+'#guide/housing');
      await expect(page.locator('.reference-card').first()).toContainText('Comfort Hotel Tokyo Kiyosumi Shirakawa');
      const usable = await page.locator('.reference-card').first().evaluate(node => node.getBoundingClientRect().width);
      expect(usable).toBeGreaterThan(width - 50);
    });

    test('Google map opens in the app on demand without a key', async ({ page, context, site }) => {
      await context.route('https://maps.google.com/**', route => route.fulfill({ contentType: 'text/html', body: '<p>Google map preview</p>' }));
      await open(page, site);
      await expect(page.locator('iframe')).toHaveCount(0);
      await nav(page, 'itinerary');
      await selectDay(page,'2027-05-10');
      await page.locator('.walk-card summary').first().click();
      await page.locator('[data-walk-map]').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.locator('#map-frame')).toHaveAttribute('src', /maps\.google\.com\/maps\?.*output=embed/);
      expect((await page.locator('#map-frame').getAttribute('src')).includes('key=')).toBe(false);
      await noOverflow(page);
    });
  });
}
