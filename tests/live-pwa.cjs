const { test, expect } = require('@playwright/test');

async function publishedVersion(request, file) {
  const response = await request.get(file, { timeout: 12_000, headers: { 'Cache-Control': 'no-cache' } });
  try {
    expect(response.ok(), `${file} returned HTTP ${response.status()}`).toBe(true);
    const pattern = file === 'sw.js' ? /const VERSION = "([^"]+)"/ : /name="app-build" content="([^"]+)"/;
    return (await response.text()).match(pattern)?.[1] ?? 'missing';
  } finally {
    await response.dispose();
  }
}

test('published plan installs and works after an offline reload', async ({ request, page, context, baseURL }) => {
  const version = process.env.PAGES_BUILD_ID;
  expect(version, 'Expected a production build ID').toMatch(/^[a-f0-9]{16}$/);
  console.log(`Checking ${baseURL} · build ${version}`);

  // Check propagation outside the browser so an older worker never controls this profile.
  await test.step('wait for the published entry, plan and worker to match the build', async () => {
    await expect(async () => {
      for (const file of ['sw.js', 'index.html', 'japan-2027.html']) {
        expect(await publishedVersion(request, file), `Published version of ${file}`).toBe(version);
      }
    }).toPass({ intervals: [3_000, 6_000, 10_000], timeout: 90_000 });
  });

  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const status = page.locator('#pwa-status');
  const build = page.locator('meta[name="app-build"]');

  await test.step('open the Pages entry point and install the complete offline plan', async () => {
    await page.goto('./#places', { waitUntil: 'domcontentloaded' });
    await expect(build).toHaveAttribute('content', version);
    await expect(page.locator('#place-query')).toBeVisible();
    await expect(page.locator('#pwa-strip')).toHaveAttribute('data-state', /^(ready|error)$/, { timeout: 90_000 });
    await expect(status).toHaveText('План сохранён офлайн');
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
      .toBe(new URL('sw.js', baseURL).href);
  });

  await test.step('disconnect, reload and search the food catalogue', async () => {
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(build).toHaveAttribute('content', version);
    await expect(status).toHaveText('Без интернета · план доступен');
    // The automatic city follows the date during the trip.
    await page.locator('#place-city').selectOption('Tokyo');
    await page.locator('#place-query').fill('Асакуса рамен');
    await expect(page.locator('[data-place=yoroiya_asakusa]')).toBeVisible();
    await expect(page.locator('[data-place=namiki_yabusoba]')).toHaveCount(0);
  });

  await test.step('decode a local photo and open its stop and street layer offline', async () => {
    await page.getByRole('link', { name: 'Что посмотреть', exact: true }).click();
    await page.locator('[data-entry=kiyosumi] .catalog-photo').click();
    await expect(page.locator('#route-tip-title')).toHaveText('Сад Киёсуми');
    await page.locator('.sight-track img').evaluate(img => img.decode());
    await page.keyboard.press('Escape');
    await page.locator('[data-sight-open=kiyosumi]').click();
    await page.getByRole('link', { name: 'На карте дня', exact: true }).click();
    const map = page.locator('#itinerary-map');
    await expect(map.locator('.dm-map')).toBeVisible();
    await expect(map.locator('.dm-selected')).toContainText('Сад Киёсуми');
    await expect(map.locator('[data-streets] path').first()).toBeAttached();
    await page.goBack();
    await expect(page.locator('[data-sight-open=kiyosumi]')).toBeVisible();
    await expect(status).toHaveText('Без интернета · план доступен');
  });
  expect(errors, 'Uncaught application errors').toEqual([]);
});
