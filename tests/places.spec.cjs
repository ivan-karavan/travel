const { test: base, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');
const { places } = require('../maps/japan-food-places.json');
const { sights } = require('../maps/japan-reference.json');
const test = base.extend({
  site: async ({}, use) => {
    const site = await startPwaServer(resolve(__dirname, '../dist'));
    try { await use(site); } finally { await site.close(); }
  }
});

async function open(page, site, hash = '#places') {
  await page.goto(site.url + hash, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await page.context().setOffline(true);
}

test('menu hints work offline and the dish guide returns to the same filtered list', async ({page,site}) => {
  await open(page,site);
  await page.locator('#place-query').fill('Цукидзи 親子丼');
  const card = page.locator('.place-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Оякодон');
  await card.locator('.place-title').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('親子丼');
  await dialog.locator('a[href="#reference/food/donburi"]').click();
  await expect(page.locator('#dish-donburi .fg-full')).toHaveAttribute('open','');
  await page.goBack();
  await expect(page.locator('#place-query')).toHaveValue('Цукидзи 親子丼');
  await expect(card).toHaveCount(1);
});

test('filtering reuses matching cards, preserves full notes and never inserts a duplicate drawing', async ({page,site}) => {
  await open(page,site);
  await page.locator('#place-city').selectOption('all');
  await expect(page.locator('.place-card')).toHaveCount(places.length);
  const old = await page.locator('[data-place=yoroiya_asakusa]').elementHandle();
  await page.locator('#place-query').fill('Асакуса рамен');
  await expect(page.locator('.place-card')).toHaveCount(2);
  expect(await old.evaluate(button => button.isConnected)).toBe(true);
  await page.locator('.place-filters summary').click();
  await page.locator('#place-dish').selectOption('ramen');
  await page.locator('#place-query').clear();
  await page.locator('#place-area').selectOption({label:'Асакуса'});
  await page.locator('#place-sort').selectOption('rating');
  await expect(page.locator('.place-title').first()).toHaveText('Benkei Asakusa Honten');
  await expect(page.locator('.place-card').first()).toContainText('взять наличные');
  await page.locator('.place-filters summary').click();
  await page.getByRole('button',{name:'Снять фильтры',exact:true}).click();
  await expect(page.locator('.place-card')).toHaveCount(places.length);
  const drawings = page.locator('#places-grid .place-art img');
  await expect(drawings).toHaveCount(places.length);
  await expect.poll(()=>drawings.first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  const ramen = await page.locator('.place-card').filter({hasText:/Benkei|Yoroiya/})
    .locator('.place-art img').evaluateAll(imgs=>imgs.map(img => img.src));
  expect(ramen).toHaveLength(2);
  expect(ramen[0]).toBe(ramen[1]);
});

test('the chosen day shows only active alternatives and preserves transfer stops across cities', async ({page,site}) => {
  await open(page,site,'#itinerary/all/2027-05-14/nikko_chuzenji');
  await page.locator('[data-nav=places]').click();
  await expect(page.locator('#place-city')).toHaveValue('Nikko');
  await page.locator('#place-date').selectOption('2027-05-14');
  await expect(page.locator('.place-card')).toHaveCount(4);
  await expect(page.locator('[data-place=nikko_yumoto_rest_house]')).toHaveCount(0);
  await page.getByRole('link',{name:'Что посмотреть'}).click();
  await expect(page.locator('[data-sight-open=kegon]')).toBeVisible();
  await expect(page.locator('[data-sight-open=yunoko]')).toHaveCount(0);
  await expect(page.locator('[data-sight-open=ueno]')).toHaveCount(0);
  await page.locator('#place-date').selectOption('2027-05-21');
  await page.getByRole('link',{name:'Где поесть',exact:true}).click();
  // The seven breakfast and lunch candidates plus the optional mochi stop on the walk.
  await expect(page.locator('.place-card')).toHaveCount(8);
  await expect(page.locator('[data-place=nakatanidou]')).toBeVisible();
  await expect(page.locator('[data-place=sizuya]')).toBeVisible();
  await expect(page.locator('[data-place=yamato_ramen]')).toBeVisible();
  await page.locator('.place-card').filter({hasText:'Sizuya'}).getByRole('link',{name:/21 мая.*08:00/}).click();
  await expect(page.locator('.program-block [data-place=sizuya]')).toBeFocused();
  await page.goBack();
  await expect(page.locator('#place-date')).toHaveValue('2027-05-21');
});

test('sights have lazy credited photos, Japanese search and exact links back to the program offline', async ({page,site}) => {
  await open(page,site,'#places/sights');
  const titles = page.locator('[data-sight-open]');
  await expect(titles).toHaveCount(Object.values(sights).filter(s=>!s.photo_of).length);
  const photos = page.locator('#places-grid img');
  await expect(photos.first()).toBeVisible();
  expect(await photos.evaluateAll(imgs=>imgs.filter(img=>img.complete).length)).toBeLessThan(30);
  await page.locator('#place-query').fill('清澄庭園');
  await expect(titles).toHaveCount(1);
  await page.locator('#places-grid [data-photos]').first().click();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#route-tip-title')).toContainText('Камни в саду Киёсуми');
  await expect(page.locator('.sight-credit a').first()).toHaveAttribute('href',sights.kiyosteps.source);
  await page.keyboard.press('Escape');
  await titles.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('¥150');
  await expect(dialog).toContainText('清澄庭園');
  await dialog.getByRole('link',{name:/10 мая.*09:00/}).click();
  await expect(page.locator('[id="step-09:00"]')).toBeFocused();
  await page.goBack();
  await expect(page.locator('#place-query')).toHaveValue('清澄庭園');
  await page.locator('[data-nav=overview]').click();
  await page.locator('[data-nav=places]').click();
  await expect(titles).toHaveText('Сад Киёсуми');
});

test('a budget shortlist excludes piece prices and shows the estimate for two at the trip exchange rate', async ({page,site}) => {
  await open(page,site);
  await page.locator('.place-filters summary').click();
  await page.locator('#place-area').selectOption({label:'Асакуса'});
  await page.locator('#place-budget').selectOption('1000');
  await page.locator('#place-sort').selectOption('price');
  await expect(page.locator('.place-title')).toHaveText(['MISOJYU Asakusa Honten','Yoroiya Asakusa','Benkei Asakusa Honten']);
  await page.locator('[data-place=benkei_asakusa_honten]').click();
  await expect(page.getByRole('dialog')).toContainText('На двоих ≈ ¥1 900–1 960');
  await expect(page.getByRole('dialog')).toContainText('1 045–1 078 ₽');
  await page.keyboard.press('Escape');
  await page.locator('.place-filters summary').click();
  await page.getByRole('button',{name:/Убрать фильтр · До ¥1 000/}).click();
  await expect(page.locator('[data-place=sushizanmai_asakusa_kaminarimon]')).toHaveCount(1);
});

test('a sight opens its own offline map point even when the program step starts at another landmark', async ({page,site}) => {
  await open(page,site,'#places/sights');
  await page.locator('#place-query').fill('Каминаримон');
  await page.locator('[data-sight-open=kaminarimon]').click();
  await page.getByRole('link',{name:'На карте дня'}).click();
  const map = page.locator('#itinerary-map');
  await expect(map).toBeVisible();
  await expect(map.locator('.dm-selected')).toContainText('Ворота Каминаримон');
  await expect(map.locator('[data-map-stop="2"]')).toHaveAttribute('aria-pressed','true');
  await page.goBack();
  await expect(page.locator('#place-query')).toHaveValue('Каминаримон');
  await expect(page.locator('[data-sight-open=kaminarimon]')).toBeInViewport();
});

test('only the correct restaurant branch gets the offline map link', async ({page,site}) => {
  await open(page,site,'#places');
  await page.locator('#place-query').fill('Saga Tofu Ine');
  await page.locator('[data-place=ine_main]').click();
  const shortcut = page.getByRole('link',{name:'На карте дня'});
  await expect(page.getByRole('dialog')).toContainText('Tsukurimichicho 19');
  await expect(shortcut).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('[data-place=saga_tofu_ine_kita_ten]').click();
  await shortcut.click();
  await expect(page.locator('#itinerary-map .dm-selected')).toContainText('Saga Tofu Ine Kita-ten');
  await page.goBack();
  await expect(page.locator('#place-query')).toHaveValue('Saga Tofu Ine');
  await expect(page.locator('.place-card')).toHaveCount(2);
});

test('the address shortcut puts the exact branch and copy action first on a short phone', async ({page,site}) => {
  await page.setViewportSize({width:320,height:590});
  await open(page,site);
  await page.locator('#place-query').fill('Saga Tofu Ine Kita-ten');
  await page.locator('[data-place-map=saga_tofu_ine_kita_ten]').click();
  await expect(page.locator('.modal-address')).toContainText('46-2');
  await expect(page.locator('[data-action=copy-address]')).toBeInViewport({ratio:1});
  await expect(page.locator('#place-dialog')).toContainText('Северный филиал');
});

test('expanding a date-specific search does not silently restore the route city', async ({page,site}) => {
  await open(page,site,'#day/2027-05-10');
  await page.locator('[data-nav=places]').click();
  await page.locator('#place-date').selectOption('2027-05-10');
  await page.locator('#place-query').fill('Sizuya');
  await page.getByRole('button',{name:/Показать за все даты/}).click();
  await expect(page.locator('#place-city')).toHaveValue('all');
  await expect(page.locator('[data-place=sizuya]')).toBeVisible();
});

test('a restaurant shared by both Osaka variants opens the map of the meal page', async ({page,site}) => {
  await open(page,site,'#places/day/2027-05-22/short');
  await page.locator('[data-place=fukutaro_honten]').click();
  await page.getByRole('link',{name:'На карте дня'}).click();
  await expect(page.locator('#day-variant')).toHaveValue('short');
  await expect(page.locator('[data-map-stop="4"]')).toHaveAttribute('aria-pressed','true');
  await page.goBack();
  await expect(page.locator('.meal-day-title')).toContainText('короткий вариант');
});

test('a mapped snack outside a meal stays optional and links to the walking step', async ({page,site}) => {
  await open(page,site,'#places');
  await page.locator('#place-date').selectOption('2027-05-21');
  await page.locator('[data-place=nakatanidou]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('link',{name:'На карте дня'})).toBeVisible();
  await dialog.getByRole('link',{name:/21 мая.*По желанию/}).click();
  await expect(page.locator('[id="step-13:40"]')).toBeFocused();
});

test('Back from a late stop restores the original all-city list, while navigation follows the new day', async ({page,site}) => {
  await open(page,site,'#places/sights');
  const row = page.locator('.sight-card').filter({has:page.locator('[data-sight-open=dotonbori]')});
  await row.getByRole('link',{name:/22 мая/}).click();
  await expect(page.locator('[id="step-14:45"]')).toBeFocused();
  await page.goBack();
  await expect(page.locator('#place-city')).toHaveValue('all');
  await expect(row).toBeInViewport();
  await page.locator('[data-nav=itinerary]').click();
  await page.locator('[data-nav=places]').click();
  await expect(page.locator('#place-city')).toHaveValue('Osaka');
});

test('district shortcuts show the opposite catalogue locally and Back preserves the original search', async ({page,site}) => {
  await open(page,site,'#places/sights');
  await page.locator('#place-query').fill('清澄庭園');
  await page.locator('[data-sight-open=kiyosumi]').click();
  await page.getByRole('link',{name:/Где поесть в этом районе/}).click();
  await expect(page.locator('.place-card')).toHaveCount(3);
  await expect(page.locator('[data-place=kamasho]')).toBeVisible();
  await expect(page.locator('[data-place=dennys_kiyosumi]')).toBeVisible();
  await expect(page.locator('[data-place=akafudado]')).toBeVisible();
  await page.locator('#back-topic').click();
  await expect(page.locator('#place-query')).toHaveValue('清澄庭園');
  await page.getByRole('link',{name:'Где поесть',exact:true}).click();
  await page.locator('[data-catalog=food] #place-query').fill('Namiki Yabusoba');
  await expect(page.locator('.place-title')).toHaveCount(1);
  await page.locator('.place-title').click();
  await page.getByRole('link',{name:/Что посмотреть в этом районе/}).click();
  await expect(page.locator('[data-sight-open=sensoji]')).toBeVisible();
  await expect(page.locator('[data-sight-open=shibuya]')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('#place-query')).toHaveValue('Namiki Yabusoba');
});

test('a shared district keeps independent food and sight searches, including a way out of empty results', async ({page,site}) => {
  await open(page,site,'#day/2027-05-10');
  await page.locator('[data-nav=places]').click();
  await page.locator('.place-filters summary').click();
  await page.locator('#place-area').selectOption({label:'Асакуса'});
  await page.locator('#place-query').fill('соба');
  await page.getByRole('link',{name:'Что посмотреть'}).click();
  await expect(page.locator('#place-area')).toHaveValue('Асакуса');
  await expect(page.locator('#place-query')).toHaveValue('');
  await page.locator('#place-query').fill('shibuya sky');
  await page.getByRole('button',{name:/Во всех районах/}).click();
  await expect(page.locator('[data-sight-open=sky]')).toBeVisible();
  await page.getByRole('link',{name:'Где поесть',exact:true}).click();
  await expect(page.locator('#place-query')).toHaveValue('соба');
  await expect(page.locator('#place-area')).toHaveValue('all');
});

test('unchosen routes and unscheduled sights have distinct context, including a closure', async ({page,site}) => {
  await open(page,site,'#places/sights');
  await page.locator('#place-date').selectOption('extra');
  await expect(page.locator('[data-sight-open=kinkakuji]')).toHaveCount(1);
  await expect(page.locator('[data-sight-open=kiyosumi]')).toHaveCount(0);
  await page.locator('[data-sight-open=akechi]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('31.08.2027');
  await expect(dialog.locator('a[href^="#itinerary/"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('[data-sight-open=yunoko]').click();
  await expect(dialog.locator('a[href="#itinerary/all/2027-05-14/nikko_yumoto/11:30"]')).toBeVisible();
  await expect(dialog).toContainText('Другой вариант');
});

test('English map names and prices remain available after visiting the full guide', async ({page,site}) => {
  await open(page,site,'#guide/sights-kyoto');
  await expect(page.locator('#sights-kyoto .reference-card').first()).toBeVisible();
  await page.locator('[data-nav=places]').click();
  await page.getByRole('link',{name:'Что посмотреть'}).click();
  await page.locator('[data-catalog=sights] #place-query').fill('kinkakuji');
  await expect(page.locator('[data-sight-open]')).toHaveText('Кинкаку-дзи');
  await page.locator('[data-sight-open=kinkakuji]').click();
  await expect(page.getByRole('dialog')).toContainText('¥500');
  await expect(page.getByRole('dialog')).toContainText('金閣寺');
  await page.getByRole('link',{name:'Гид · Киото'}).click();
  await expect(page.locator('#sights-kyoto .reference-card').filter({hasText:'Kinkakuji'})).toHaveCount(1);
});

test('a meal at a shop is distinguishable from a restaurant without opening the details', async ({page,site}) => {
  await open(page,site);
  const shop = page.locator('.place-card').filter({has:page.locator('[data-place=akafudado]')});
  await expect(shop.getByText('магазин',{exact:true})).toBeVisible();
  await expect(shop.getByRole('link',{name:/9 мая.*19:15/})).toBeVisible();
});

for (const mode of ['food','sights']) test('returning to '+mode+' keeps the visible row after scrolling through lazy cards', async ({page,site}) => {
  await page.setViewportSize({width:320,height:780});
  await open(page,site,mode === 'food' ? '#places' : '#places/sights');
  const row = page.locator(mode === 'food' ? '[data-place=ajinoya_honten]' : '[data-sight-open=chuzenji]');
  await row.evaluate(async element => {
    while (element.getBoundingClientRect().top > innerHeight) {
      scrollBy({top:innerHeight,behavior:'instant'});
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    element.scrollIntoView({block:'center',behavior:'instant'});
  });
  const top = await row.evaluate(button => button.getBoundingClientRect().top);
  await page.locator('[data-nav=overview]').click();
  await expect(page.locator('.trip-heading')).toBeVisible();
  await page.locator('[data-nav=places]').click();
  await expect(row).toBeInViewport();
  await expect.poll(()=>row.evaluate((button,y) => Math.abs(button.getBoundingClientRect().top-y),top)).toBeLessThan(1);
});

for (const width of [320, 768, 1366]) test('catalogue controls, photos and results fit both themes at '+width, async ({page,site}) => {
  await page.setViewportSize({width,height:800});
  await open(page,site);
  for (const hash of ['#places','#places/sights']) {
    await page.locator('.catalog-switch a[href="'+hash+'"]').click();
    await page.locator('.place-filters summary').click();
    for (const colorScheme of ['light','dark']) {
      await page.emulateMedia({colorScheme});
      await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme);
      const failures = await page.locator('#workspace :is(button,select,summary,a,input)').evaluateAll((nodes,width) =>
        nodes.filter(node=>{
          const box=node.getBoundingClientRect();
          return box.height && (box.left < -1 || box.right > width+1 || box.height < 43);
        }).map(node=>node.outerHTML.slice(0,100)),width);
      expect(failures).toEqual([]);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
