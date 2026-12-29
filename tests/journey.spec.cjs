const { test: base, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');

const test = base.extend({
  site: async ({}, use) => {
    const site = await startPwaServer(resolve(__dirname, '../dist'));
    try { await use(site); } finally { await site.close(); }
  }
});

async function open(page, site, hash = '') {
  await page.goto(site.url + 'japan-2027.html' + hash);
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
}

test('a late-day deep link reveals its selected date in the ribbon on first paint', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-21');
  await expect(page.locator('#date-2027-05-21')).toBeInViewport({ ratio: 0.99, timeout: 1000 });
});

test('opening a program leaves inactive maps and guide tables out of the page until needed', async ({ page, site, context }) => {
  await open(page, site, '#day/2027-05-10');
  expect(await page.locator('.dm-map, .reference-card, #source-document table').count()).toBe(0);
  await context.setOffline(true);
  const meal = page.locator('.day-detail .meal-choices').first();
  await meal.locator('summary').click();
  await page.getByRole('button', { name: 'Карта', exact: true }).click();
  await expect(page.locator('#itinerary-map .dm-map')).toBeVisible();
  await page.getByRole('button', { name: 'Программа', exact: true }).click();
  await expect(meal.getByRole('button', { name: /Yoroiya/ })).toBeVisible();
  await page.goto(site.url + 'japan-2027.html#guide/housing');
  await expect(page.locator('#workspace .reference-card').first()).toContainText('Comfort Hotel');
  await expect(page.locator('.reference-card:not(#workspace *)')).toHaveCount(0);
});

test('the full plan remains readable without JavaScript', async ({ browser, site }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(site.url + 'japan-2027.html');
    await expect(page.locator('#route table').first()).toBeVisible();
    await expect(page.locator('#stays table').first()).toBeVisible();
    await expect(page.locator('#stays')).toContainText('Comfort Hotel');
  } finally { await page.close(); }
});

async function search(page, query) {
  await page.getByRole('button', { name: 'Поиск по поездке' }).click();
  await page.locator('#global-query').fill(query);
  return page.locator('#search-results .search-result').first();
}

test('global search opens the matching alternative and step from the map, including offline', async ({ page, context, site }) => {
  await open(page, site, '#day/2027-05-10');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Карта', exact: true }).click();
  const result = await search(page, 'водопад Кэгон');
  expect(await result.textContent()).toContain('14 мая');
  await result.click();
  await expect(page.getByLabel('Вариант дня')).toHaveValue('nikko_chuzenji');
  await expect(page.locator('.program-block').filter({ hasText: 'Водопад Кэгон' })).toBeInViewport();
  await page.reload();
  await expect(page.getByLabel('Вариант дня')).toHaveValue('nikko_chuzenji');
  await expect(page.locator('.program-block').filter({ hasText: 'Водопад Кэгон' })).toBeInViewport();
});

test('global search prioritises an exact phrase and the keyboard opens it offline', async ({ page, context, site }) => {
  await open(page, site);
  await context.setOffline(true);
  const result = await search(page, 'где пересесть?');
  expect(await result.count()).toBeGreaterThan(0);
  await expect(result).toContainText('Где пересесть?');
  await page.keyboard.press('ArrowDown');
  await expect(result).toBeFocused();
  await page.keyboard.press('Enter');
  const phrase = page.locator('.tg-phrase:visible');
  await expect(phrase).toHaveCount(1);
  await expect(phrase).toContainText('どこで乗り換えますか。');
  await phrase.getByRole('button', { name: /Показать/ }).click();
  await expect(page.getByRole('dialog').locator('[lang=ja]')).toHaveText('どこで乗り換えますか。');
});

test('phrase search crosses categories and remembers both the query and the last category', async ({ page, site }) => {
  await open(page, site, '#reference/phrases');
  await page.getByRole('button', { name: 'В кафе' }).click();
  const input = page.getByRole('searchbox', { name: 'Найти фразу' });
  expect(await input.count()).toBe(1);
  await input.fill('помогите');
  await expect(page.locator('.tg-phrase:visible')).toContainText('Помогите');
  await page.locator('[data-nav=places]').click();
  await page.locator('[data-nav=reference]').click();
  await page.getByRole('link', { name: 'Разговорник' }).click();
  await expect(input).toHaveValue('помогите');
  await input.clear();
  await expect(page.locator('.tg-phrase:visible').first()).toContainText('Нас двое');
});

test('a Japanese dish in global search opens its ingredients and can lead to the restaurant', async ({ page, site }) => {
  await open(page, site, '#reference/food');
  await page.getByRole('button', { name: 'Сладости' }).click();
  const result = await search(page, 'ラーメン');
  expect(await result.getAttribute('href')).toBe('#reference/food/ramen');
  await page.keyboard.press('Enter');
  const ramen = page.locator('[data-fg-dish=ramen]');
  await expect(ramen.locator('.fg-ingredients')).toBeVisible();
  await ramen.getByRole('button', { name: /Yoroiya/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Yoroiya');
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Сладости' })).toHaveAttribute('aria-pressed', 'true');
});

test('search finds a hotel by Japanese address, a day by numeric date and closes on Escape', async ({ page, site }) => {
  await open(page, site);
  const hotel = await search(page, '京都市下京区烏丸通');
  expect(await hotel.count()).toBe(1);
  await hotel.click();
  await expect(page.locator('#hotel-2 [lang=ja]')).toBeVisible();
  const date = await search(page, '19.05');
  await expect(date).toContainText('19 мая');
  await page.keyboard.press('Escape');
  await expect(page.locator('#search-dialog')).not.toBeVisible();
  await expect(page.locator('.global-search')).toBeFocused();
});

test('the departure screen shows live preparation progress only before the trip', async ({ page, site }) => {
  await page.clock.setFixedTime(new Date('2027-02-13T10:00Z'));
  await open(page, site);
  const preparation = page.locator('#workspace a[href="#tasks"]');
  expect(await preparation.count()).toBe(1);
  await expect(preparation).toContainText('0 из 8');
  await preparation.click();
  await page.getByRole('checkbox', { name: /Выбрать номера/ }).click();
  await expect(page.locator('.task-count')).toContainText('1 из 8');
  await page.locator('[data-nav=itinerary]').click();
  await expect(preparation).toContainText('1 из 8');
  await expect(page.getByText('Сегодня', { exact: true })).toBeHidden();
  await page.clock.setFixedTime(new Date('2027-05-08T11:35Z'));
  await page.reload();
  await expect(page.locator('.program-block[aria-current=step]')).toContainText('Регистрация');
  await expect(preparation).toHaveCount(0);
});

test('the traveler can jump to the current step, browse another day, and return to today', async ({ page, site }) => {
  await page.clock.setFixedTime(new Date('2027-05-19T03:30Z'));
  await open(page, site);
  const current = page.locator('.program-block[aria-current=step]');
  expect(await current.count()).toBe(1);
  await expect(current.locator('time')).toHaveText('12:15');
  await page.getByRole('button', { name: /Сейчас по плану/ }).click();
  await expect(current).toBeInViewport({ ratio: 0.9 });
  await page.locator('#date-2027-05-20').click();
  await expect(current).toHaveCount(0);
  await page.getByRole('link', { name: 'Сегодня', exact: true }).click();
  await expect(page.locator('#date-2027-05-19')).toHaveAttribute('aria-current', 'date');
  await expect(current).toBeVisible();
  await page.clock.setFixedTime(new Date('2027-05-19T15:05Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('link', { name: 'Сегодня', exact: true })).toBeVisible();
  await expect(current).toHaveCount(0);
});

test('a chosen alternative survives date switches but an explicit dated link still wins', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-14');
  const variant = page.getByLabel('Вариант дня');
  await variant.selectOption('nikko_yumoto');
  await expect(page.locator('#workspace')).toContainText('10 560 ₽');
  await page.locator('#date-2027-05-13').click();
  await expect(page.locator('.itinerary-title')).toContainText('Мэйдзи');
  await page.locator('#date-2027-05-14').click();
  await expect(variant).toHaveValue('nikko_yumoto');
  await page.goto(site.url + 'japan-2027.html#day/2027-05-14');
  await expect(variant).toHaveValue('tokyo');
  await expect(page.locator('#workspace')).not.toContainText('10 560 ₽');
});

test('a guide link selected from preparation has an in-app path back to its source', async ({ page, site }) => {
  await open(page, site, '#overview');
  await page.locator('#workspace a[href="#tasks"]').click();
  const back = page.locator('#back-topic');
  await expect(back).toBeVisible();
  await page.locator('.task-detail[href="#guide/visa"]').click();
  await expect(back).toHaveAccessibleName('Назад · Подготовка');
  await back.click();
  await expect(page.locator('.tasks-card')).toBeVisible();
  await back.click();
  await expect(page.locator('.trip-heading')).toBeVisible();
});

test('hotel address is one tap from the program offline and selectable when clipboard is blocked', async ({ context, page, site }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await open(page, site, '#day/2027-05-21');
  await context.setOffline(true);
  const shortcut = page.getByRole('button', { name: 'Адрес отеля', exact: true });
  expect(await shortcut.count()).toBe(1);
  await shortcut.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Daiwa Roynet');
  await expect(dialog).toContainText('Shijo');
  await expect(dialog.locator('[lang=ja]')).toHaveText('京都市下京区烏丸通仏光寺下る大政所町678');
  await dialog.getByRole('button', { name: 'Скопировать адрес' }).click();
  expect(await page.evaluate(() => getSelection().toString())).toBe('京都市下京区烏丸通仏光寺下る大政所町678');
  await expect(dialog.locator('iframe')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(shortcut).toBeFocused();
});

test('an offline hotel map retains its address and can retry when connectivity returns', async ({ context, page, site }) => {
  await context.route('https://maps.google.com/**', route => route.fulfill({ contentType: 'text/html', body: 'map' }));
  await open(page, site, '#lodging');
  await context.setOffline(true);
  await page.locator('#hotel-0 [data-hotel-map]').click();
  const modal = page.getByRole('dialog');
  expect(await modal.textContent()).toContain('東京都江東区白河');
  await expect(modal).toContainText('выход B1');
  await expect(modal.locator('iframe')).toHaveCount(0);
  expect(await modal.getByRole('link', {name:'Открыть в Google Maps'}).count()).toBe(0);
  await expect(modal.getByRole('button', {name:'Показать карту Google'})).toBeHidden();
  await context.setOffline(false);
  await expect(modal.getByRole('link', {name:'Открыть в Google Maps'})).toBeVisible();
  await modal.getByRole('button', { name: 'Показать карту Google' }).click();
  await expect(modal.locator('iframe')).toHaveAttribute('src', /maps\.google\.com/);
  await page.keyboard.press('Escape');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('day meals include the selected alternative and cross-city stops without changing catalog filters', async ({ page, context, site }) => {
  await open(page, site, '#itinerary/all/2027-05-14/nikko_yumoto');
  await context.setOffline(true);
  const meals = page.getByRole('link', { name: /Еда по пути/ });
  expect(await meals.count()).toBe(1);
  await meals.click();
  await expect(page.locator('.place-card')).toHaveCount(3);
  await expect(page.locator('#workspace')).toContainText('12:30');
  await expect(page.locator('[data-place=nikko_yumoto_rest_house]')).toBeVisible();
  await page.locator('#back-topic').click();
  await expect(page.getByLabel('Вариант дня')).toHaveValue('nikko_yumoto');
  await page.locator('#date-2027-05-21').click();
  await meals.click();
  await expect(page.locator('.place-card')).toHaveCount(7);
  await expect(page.locator('[data-place=sizuya]')).toBeVisible();
  await expect(page.locator('[data-place=yamato_ramen]')).toBeVisible();
  await page.locator('[data-nav=places]').click();
  await expect(page.locator('#place-city')).toHaveValue('Nara');
});

test('default city follows the itinerary until the traveler makes an explicit choice', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-10');
  const nav = view => page.locator('[data-nav=' + view + ']').click();
  await nav('places');
  await expect(page.locator('#place-city')).toHaveValue('Tokyo');
  await nav('itinerary');
  await page.locator('#date-2027-05-19').click();
  await expect(page.locator('#section-detail')).toContainText('19 мая');
  await nav('places');
  await expect(page.locator('#place-city')).toHaveValue('Kyoto', { timeout: 1000 });
  await page.locator('.place-filters summary').click();
  await page.locator('#place-city').selectOption('Nara');
  await nav('itinerary');
  await page.locator('#date-2027-05-10').click();
  await expect(page.locator('#section-detail')).toContainText('10 мая');
  await nav('places');
  await expect(page.locator('#place-city')).toHaveValue('Nara');
});

test('food search by dish can expand to other cities without losing the search or the selected place', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-19');
  await page.locator('[data-nav=places]').click();
  await page.locator('#place-query').fill('ラーメン');
  const expand = page.getByRole('button', { name: /Искать во всех городах/ });
  expect(await expand.count()).toBe(1);
  await expand.click();
  await expect(page.locator('#place-query')).toHaveValue('ラーメン');
  await page.locator('[data-place=yoroiya_asakusa]').click();
  await expect(page.getByRole('dialog')).toContainText('Yoroiya');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-place=yoroiya_asakusa]')).toBeFocused();
  await expect(page.locator('#place-query')).toHaveValue('ラーメン');
});

test('transfer directions separate the two subway journeys from the Asakusa walks', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-10');
  const routes = page.getByRole('button', { name: 'Как добраться', exact: true });
  expect(await routes.count()).toBe(1);
  await routes.click();
  const modal = page.getByRole('dialog');
  const transfers = modal.locator('a[href*="travelmode=transit"]');
  await expect(transfers).toHaveCount(2);
  const outbound = new URL(await transfers.first().getAttribute('href'));
  expect(outbound.searchParams.get('origin')).toBe('Kiyosumi Gardens Tokyo');
  expect(outbound.searchParams.get('destination')).toBe('Kaminarimon Gate Asakusa Tokyo');
  const inbound = new URL(await transfers.last().getAttribute('href'));
  expect(inbound.searchParams.get('origin')).toBeNull();
  expect(inbound.searchParams.get('destination')).toContain('Comfort Hotel');
  await expect(modal.locator('a[href*="travelmode=walking"]')).toHaveCount(2);
  await expect(modal.locator('a[href*="dirflg=w"]')).toHaveCount(0);
});

test('the offline stop list selects the right city, marker and visit without opening Google', async ({ page, site, context }) => {
  await open(page, site, '#day/2027-05-21');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Карта', exact: true }).click();
  await page.getByRole('button', { name: 'На весь экран' }).click();
  const map = page.locator('#itinerary-map');
  await map.locator('[data-toggle-stops]').click();
  const stop = map.locator('.map-index').getByRole('button', { name: /Нигацудо/ });
  expect(await stop.count()).toBe(1);
  await stop.click();
  const pin = map.locator('[aria-pressed=true].dm-pin').filter({ hasText: '6' });
  await expect(pin).toHaveAccessibleName(/Нигацудо/);
  await expect(map.locator('[data-map-city=nara]')).toBeVisible();
  await expect(map.locator('.dm-selected').filter({ hasText: 'Нигацудо' })).toBeInViewport();
  await expect(map.locator('iframe')).toHaveCount(0);
});

test('preparation opens transfer directly from settings and labels both theme choices', async ({ page, site }) => {
  await open(page, site, '#settings');
  const toggle = page.locator('#theme-toggle');
  expect(await toggle.innerText()).toMatch(/тёмн|светл/i);
  await toggle.click();
  await expect(toggle).toHaveText(/светл/i);
  await page.getByRole('link', { name: /Перенести чеклист/ }).click();
  await expect(page.getByRole('button', { name: 'Загрузить чеклист' })).toBeInViewport();
});

test('undo restores the removed task and all eight pre-existing checklist IDs still load', async ({ page, site }) => {
  const old = ['task-17c5lbx', 'task-1ply481', 'task-x1hnq0', 'task-1jtc6mo', 'task-1a4y798', 'task-1xv72xe', 'task-bw1znr', 'task-mda04o'];
  await page.addInitScript(ids => localStorage.setItem('japan-2027-checklist-v1', JSON.stringify({
    schemaVersion: 2, tasks: Object.fromEntries(ids.map(id => [id, true]))
  })), old);
  await open(page, site, '#tasks');
  await expect(page.locator('.task-count')).toContainText('8 из 8');
  await page.locator('[data-task-filter="done"]').click();
  await page.locator('[data-task="task-x1hnq0"]').click();
  await expect(page.locator('.task-count')).toContainText('7 из 8');
  const undo = page.getByRole('button', { name: 'Отменить' });
  expect(await undo.count()).toBe(1);
  await undo.click();
  await expect(page.locator('.task-count')).toContainText('8 из 8');
  await page.reload();
  await expect(page.locator('.task-count')).toContainText('8 из 8');
});

test('checklist import supports cancel, merge and explicit replacement, retaining marks offline', async ({ page, context, site }) => {
  await open(page, site, '#tasks');
  await context.setOffline(true);
  await page.locator('[data-task-filter="all"]').click();
  const flight = page.locator('[data-task="task-1ply481"]');
  const visa = page.locator('[data-task="task-x1hnq0"]');
  await flight.check();
  const load = () => page.locator('#import-file').setInputFiles({
    name: 'old.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, tasks: { 'task-x1hnq0': true }, notes: { private: 'hidden' } }))
  });
  await load();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible({timeout:1500});
  await expect(modal).toContainText('Подать визовые документы');
  await expect(modal).toContainText('Оформить единый авиабилет');
  await expect(modal).not.toContainText('hidden');
  await page.keyboard.press('Escape');
  await expect(flight).toBeChecked();
  await expect(visa).not.toBeChecked();
  await load();
  await modal.getByRole('button', { name: 'Объединить отметки' }).click();
  await expect(flight).toBeChecked();
  await expect(visa).toBeChecked();
  await load();
  await modal.getByRole('button', { name: 'Заменить отметки' }).click();
  await page.reload();
  await page.locator('[data-task-filter="all"]').click();
  await expect(flight).not.toBeChecked();
  await expect(visa).toBeChecked();
});

test('a budget comparison for Nikko uses the plan rate and resets after closing the calculator', async ({ page, site }) => {
  await open(page, site, '#estimate');
  const nikko = page.getByRole('button', { name: /С поездкой в Никко/ });
  expect(await nikko.count()).toBe(1);
  await expect(nikko).toContainText('605 649 ₽');
  await nikko.click();
  await expect(page.getByLabel('Включить Никко')).toBeChecked();
  await expect(page.locator('dialog output')).toContainText('605 649 ₽');
  await page.keyboard.press('Escape');
  await expect(page.locator('#budget-total')).toHaveText('595 089 ₽');
  await page.getByRole('button', { name: 'Рассчитать свой вариант' }).click();
  await expect(page.getByLabel('Включить Никко')).not.toBeChecked();
});

test('the help topic starts with phone links, followed by the offline phrase for asking for an ambulance', async ({ page, context, site }) => {
  await open(page, site, '#reference');
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Помощь и контакты' }).click();
  await expect(page.locator('#money-insurance')).toBeVisible();
  const links = page.locator('#workspace a[href^="tel:"]');
  expect(await links.evaluateAll(items => items.map(item => item.getAttribute('href')))).toEqual([
    'tel:119', 'tel:110', 'tel:05038162787'
  ]);
  await expect(links.first()).toBeInViewport();
  await page.getByRole('link', { name: /Вызовите скорую/ }).click();
  await expect(page.locator('.tg-phrase:visible')).toContainText('Вызовите скорую');
});

test('the baggage step opens the destination hotel and preserves the address for tonight', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-15');
  const shipment = page.locator('.program-block').filter({ hasText: 'Отправить чемоданы' });
  const destination = shipment.getByRole('button', { name: 'Адрес в Киото' });
  expect(await destination.count()).toBe(1);
  await destination.click();
  await expect(page.getByRole('dialog')).toContainText('京都市下京区烏丸通');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Адрес отеля', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('東京都江東区白河');
});

test('the My Maps task includes the downloadable file alongside the instructions', async ({ page, site }) => {
  await open(page, site, '#tasks');
  await page.locator('.task-detail[href="#guide/food-map-import"]').click();
  await expect(page.locator('#workspace #food-map-import')).toBeVisible();
  expect(await page.locator('#workspace a[download][href="maps/japan-food-places.csv"]').count()).toBe(1);
  await expect(page.locator('#workspace a[href="https://www.google.com/maps/d/"]')).toBeVisible();
});

test('moving between rooms, cost and transfer topics does not lose the meal or wake the wrong tab', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-10');
  const restaurant = page.locator('.day-detail .meal-choices').first();
  await restaurant.locator('summary').click();
  await page.getByRole('button', { name: 'Адрес отеля' }).click();
  await page.getByRole('link', { name: 'Номер и условия проживания' }).click();
  await expect(page.locator('#hotel-0 [lang=ja]')).toBeVisible();
  await page.locator('#back-topic').click();
  await expect(restaurant).toHaveAttribute('open', '');
  await page.locator('[data-nav=overview]').click();
  await page.locator('.trip-stages a[href="#lodging/2"]').click();
  await expect(page.locator('#hotel-2 [lang=ja]')).toBeInViewport();
  await page.locator('#back-topic').click();
  await expect(page.locator('.trip-heading')).toBeVisible();
});

test('cold start does not build the inactive housing or transport chapter while parsing the program', async ({ page, site }) => {
  await page.addInitScript(() => {
    window.eagerChapters = [];
    const observer = new MutationObserver(changes => {
      for (const change of changes) for (const node of change.addedNodes) {
        if (node.id === 'panel-housing' || node.id === 'panel-transport') window.eagerChapters.push(node.id);
      }
    });
    observer.observe(document, { childList: true, subtree: true });
    addEventListener('DOMContentLoaded', () => observer.disconnect());
  });
  await open(page, site, '#day/2027-05-10');
  expect(await page.evaluate(() => window.eagerChapters)).toEqual([]);
  await page.locator('[data-nav=reference]').click();
  await page.getByRole('link', { name: 'Транспорт и аэропорты' }).click();
  await expect(page.locator('#transport')).toBeVisible();
  await page.goto(site.url + 'japan-2027.html#guide/housing');
  await page.locator('[data-nav=overview]').click();
  await page.locator('#workspace a[href="#lodging"]').click();
  await expect(page.locator('#hotel-0')).toContainText('отмена до 7 мая');
});

test('short searches put visible titles ahead of unrelated readings, then accept the full reading', async ({ page, site }) => {
  await open(page, site);
  await search(page, 'к');
  const titles = page.locator('#search-results strong');
  const first = await titles.allTextContents();
  expect(first.length).toBeGreaterThan(3);
  expect(first.slice(0, 4).every(title => /^к/i.test(title))).toBe(true);
  await page.locator('#global-query').fill('конничива');
  await expect(titles.first()).toHaveText('Здравствуйте');
  await page.locator('#global-query').fill('京');
  await expect(titles.first()).toBeVisible();
});

test('date buttons and the phrase reader have accessible names that include the visible labels', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-10');
  const chosen = page.locator('#date-2027-05-10');
  await expect(chosen).toHaveAccessibleName(/пн\s*10 мая.*Токио/i, { timeout: 1000 });
  await page.goto(site.url + 'japan-2027.html#reference/phrases');
  await expect(page.locator('.tg-show-phrase').first()).toHaveAccessibleName(/おはようございます/);
  await page.goto(site.url + 'japan-2027.html#settings');
  await expect(page.getByRole('button', { name: 'Добавить на главный экран' })).toContainText('Добавить на главный экран');
});

test('retapping a primary tab returns to the start without losing the selected date, view or filters', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-19');
  await page.evaluate(() => scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
  await page.locator('[data-nav=itinerary]').click();
  await expect(page.locator('#date-2027-05-19')).toBeInViewport({timeout:1500});
  await expect(page.locator('#date-2027-05-19')).toHaveAttribute('aria-current','date');
  await page.locator('[data-nav=places]').click();
  await expect(page.locator('#place-city')).toHaveValue('Kyoto');
  await page.evaluate(() => scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
  await page.locator('[data-nav=places]').click();
  await expect(page.locator('#place-query')).toBeInViewport();
  await expect(page.locator('#place-city')).toHaveValue('Kyoto');
});

test('the program footer follows the visible ribbon without leaking out of a city filter', async ({ page, site }) => {
  await open(page, site, '#itinerary/Kyoto/2027-05-19');
  const next = page.getByRole('link', { name: /Следующий день/ });
  expect(await next.count()).toBe(1);
  await expect(next).toContainText('Северная Арасияма');
  await next.click();
  await expect(page.locator('.itinerary-title')).toHaveText('Северная Арасияма');
  await expect(next).toHaveCount(0);
  await expect(page.locator('#itinerary-city')).toHaveValue('Kyoto');
  await page.getByRole('link', { name: 'Вернуться ко всем дням' }).click();
  await expect(page.locator('.day-row')).toHaveCount(16);
});

test('a restaurant lists its meal slots and jumps to an expanded list in the right program offline', async ({ page, context, site }) => {
  await open(page, site, '#places');
  await context.setOffline(true);
  await page.locator('#place-query').fill('Sizuya');
  await page.locator('[data-place=sizuya]').click();
  const dialog = page.getByRole('dialog');
  const naraBreakfast = dialog.getByRole('link', { name: /21 мая.*08:00/ });
  expect(await naraBreakfast.count()).toBe(1);
  await naraBreakfast.click();
  await expect(page.locator('#date-2027-05-21')).toHaveAttribute('aria-current', 'date');
  const choice = page.locator('.day-detail [data-place=sizuya]');
  await expect(choice).toBeInViewport();
  await expect(choice).toBeFocused();
  await page.goBack();
  await expect(page.locator('#place-query')).toHaveValue('Sizuya');
});

test('a selected stop and its caption stay inside the enlarged map on a small phone', async ({ page, site }) => {
  await page.setViewportSize({ width:320, height:660 });
  await open(page, site, '#day/2027-05-19');
  await page.getByRole('button', { name:'Карта', exact:true }).click();
  await page.getByRole('button', { name:'На весь экран' }).click();
  await page.locator('[data-toggle-stops]').click();
  await page.locator('[data-map-stop="9"]').click();
  await expect(page.locator('.dm-selected')).toBeVisible();
  const visible = await page.locator('#itinerary-map').evaluate(map => {
    const header = map.querySelector('[data-toggle-walks]').getBoundingClientRect();
    const pin = map.querySelector('.dm-pin[aria-pressed=true]').getBoundingClientRect();
    const caption = map.querySelector('.dm-selected').getBoundingClientRect();
    return { top: pin.top - header.bottom, bottom: map.getBoundingClientRect().bottom - caption.bottom };
  });
  expect(visible.top).toBeGreaterThanOrEqual(0);
  expect(visible.bottom).toBeGreaterThanOrEqual(0);
});

test('a ticket opens the provider online and its own guide topic offline', async ({ page, context, site }) => {
  await open(page, site, '#day/2027-05-11');
  const ticket = page.locator('.day-detail .booking-tag').first();
  expect(await ticket.getAttribute('href')).toBe('https://www.tokyodisneyresort.jp/en/tdl/ticket/purchase');
  await context.setOffline(true);
  await expect(ticket).toHaveAttribute('href','#guide/disney');
  await ticket.click();
  await expect(page.locator('#workspace #disney')).toContainText('11 марта');
  await page.locator('#back-topic').click();
  await expect(page.locator('.itinerary-title')).toContainText('Disneyland');
  await context.setOffline(false);
  await expect(ticket).toHaveAttribute('href', 'https://www.tokyodisneyresort.jp/en/tdl/ticket/purchase');
});

test('bookings group common ticket pages and keep optional visits distinct from the main plan', async ({ page, site }) => {
  await open(page, site, '#bookings');
  const tickets = page.locator('.ticket-list');
  expect(await tickets.count()).toBe(1);
  const links = await tickets.locator('a[href^="https:"]').evaluateAll(nodes => nodes.map(n => n.href));
  const { days } = require('../maps/japan-day-schedule.json');
  const expected = new Set(days.flatMap(day => day.variants.flatMap(v => v.blocks.flatMap(b => b.booking ? [b.booking.url] : []))));
  expect(links.sort()).toEqual([...expected].sort());
  await expect(tickets.getByRole('link',{ name:/Shibuya Sky/ })).toContainText('по желанию');
  await expect(tickets.getByRole('link',{ name:/Никко/ })).toContainText('по желанию');
  await expect(tickets.getByRole('link',{ name:/Купальня/ })).toContainText('16 и 17 мая');
});

test('uncached hotel photos degrade to usable captions offline without service worker errors', async ({ page, context, site }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page, site);
  await context.setOffline(true);
  await page.goto(site.url + 'japan-2027.html#guide/hakone');
  const gallery = page.locator('#workspace .photo-grid');
  await gallery.scrollIntoViewIfNeeded();
  await expect(gallery.locator('figure')).toHaveCount(6);
  await expect(gallery.locator('figure a')).toHaveCount(6);
  await expect(gallery.locator('figure figcaption').first()).toContainText('Okada');
  await expect(gallery).toContainText('Фото на сайте отеля', {timeout:3000});
  await expect(gallery.locator('img:visible')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a repeated search shows the requested dish even after another filter was chosen on that link', async ({ page, site }) => {
  await open(page, site, '#reference/food/ramen');
  await page.getByRole('button', { name:'Сладости' }).click();
  await page.locator('[data-nav=overview]').click();
  const result = await search(page, 'Рамен');
  await result.click();
  await expect(page.locator('[data-fg-dish=ramen] .fg-ingredients')).toBeInViewport({timeout:1500});
});

test('the offline hotel comparison keeps cached photos and provides a link for the others', async ({ page, context, site }) => {
  await open(page, site);
  // Put an actual local picture at one hotel URL, leaving the other five uncached.
  const source = await page.evaluate(async () => {
    const html = await (await fetch(location.href)).text();
    const url = html.match(/<img loading="lazy"[^>]+src="([^"]+)"/)[1];
    const media = await caches.open('travel-app:/travel/:media');
    const icon = await fetch('icons/icon-192.png');
    await media.put(url, icon);
    return url;
  });
  await context.setOffline(true);
  await page.goto(site.url + 'japan-2027.html#guide/hakone');
  const gallery = page.locator('#workspace .photo-grid');
  await gallery.scrollIntoViewIfNeeded();
  await expect(gallery.locator('img:visible')).toHaveCount(1, { timeout:2500 });
  await expect(gallery.locator('img:visible')).toHaveAttribute('src', source);
  await expect.poll(() => gallery.locator('img:visible').evaluate(node => node.naturalWidth)).toBe(192);
  await expect(gallery.locator('a').filter({ hasText:'Фото на сайте отеля' })).toHaveCount(5);
});

test('changing the catalog city and revisiting the section returns to the same part of a long list', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-10');
  await page.locator('[data-nav=places]').click();
  await page.locator('.place-filters summary').click();
  await page.locator('#place-city').selectOption('all');
  const end = page.locator('.place-title').last();
  await end.scrollIntoViewIfNeeded();
  await expect(end).toBeInViewport();
  await page.locator('[data-nav=overview]').click();
  await expect(page.locator('.trip-heading')).toBeVisible();
  await page.locator('[data-nav=places]').click();
  await expect(end).toBeInViewport({timeout:1500});
  await end.click();
  await expect(page.locator('#place-dialog-title')).toHaveText(await end.textContent());
});

test('each catalog shortcut identifies its restaurant and opens the corresponding address', async ({ page, context, site }) => {
  await open(page, site, '#day/2027-05-10');
  await context.setOffline(true);
  await page.locator('[data-nav=places]').click();
  await page.locator('#place-query').fill('Namiki Yabusoba');
  const shortcut = page.getByRole('button', { name: /Карта.*Namiki Yabusoba/i });
  expect(await shortcut.count()).toBe(1);
  await shortcut.click();
  await expect(page.getByRole('dialog')).toContainText('Kaminarimon 2-11-9');
});

test('standalone guide chapters reference a visible heading, and both route controls have group labels', async ({ page, site }) => {
  await open(page, site, '#guide/transport');
  const chapter = page.locator('#panel-transport');
  await expect(chapter).toHaveAccessibleName('Транспорт и аэропорты', { timeout:1200 });
  await page.locator('[data-nav=itinerary]').click();
  await expect(page.getByRole('group', {name:'Вид маршрута'})).toBeVisible();
  await page.getByRole('button', {name:'Карта', exact:true}).click();
  await page.getByRole('button',{name:'О карте',exact:true}).click();
  await expect(page.getByRole('group', {name:'Обозначения на карте'})).toBeVisible();
});

test('pin numbers and water names contrast with their actual map backgrounds', async ({ page, site }) => {
  await open(page, site, '#day/2027-05-10');
  await page.getByRole('button', {name:'Карта',exact:true}).click();
  for (const scheme of ['light','dark']) {
    await page.emulateMedia({colorScheme:scheme});
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    const ratios = await page.locator('.dm-pin, .dm-water-label').evaluateAll(nodes => {
      const luminance = color => color.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>{
        x/=255;
        return x<=0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4;
      }).reduce((sum,x,i)=>sum+x*[0.2126,0.7152,0.0722][i],0);
      return nodes.map(node=>{
        const style=getComputedStyle(node);
        const pin=node.classList.contains('dm-pin');
        const a=luminance(pin ? style.color : style.fill);
        const b=luminance(pin ? style.backgroundColor : style.stroke);
        return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
      });
    });
    expect(ratios.length).toBeGreaterThan(5);
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  }
});
