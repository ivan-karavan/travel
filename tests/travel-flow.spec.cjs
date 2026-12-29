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

test('the gap between activities points to the next step without claiming it has started', async ({page, site, context}) => {
  await page.clock.setFixedTime(new Date('2027-05-17T01:30Z'));
  await open(page, site);
  await context.setOffline(true);
  await expect(page.locator('[aria-current=step]')).toHaveCount(0);
  const next = page.locator('#day-status button');
  await expect(next).toContainText('Дальше по плану');
  await expect(next).toContainText('12:00');
  await next.click();
  await expect(page.locator('[id="step-12:00"]')).toBeFocused();
  await page.clock.setFixedTime(new Date('2027-05-17T03:01Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(next).toContainText('Сейчас по плану');
  await expect(page.locator('[aria-current=step] time')).toHaveText('12:00');
});

test('the overnight flight leads to the transfer in Beijing, then follows local time', async ({page, site}) => {
  await page.clock.setFixedTime(new Date('2027-05-08T17:00Z'));
  await open(page, site);
  await expect(page.locator('#day-status')).toContainText('После перелёта');
  await expect(page.locator('#day-status')).toContainText('05:30');
  await expect(page.locator('#day-status')).toContainText('Пекин');
  await expect(page.locator('[aria-current=step]')).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2027-05-08T21:30Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('[aria-current=step]')).toContainText('Дасине');
  await page.clock.setFixedTime(new Date('2027-05-23T15:10Z'));
  await page.locator('#date-2027-05-23').click();
  await expect(page.locator('#day-status')).toBeEmpty();
});

test('a deliberate choice survives an offline restart, browsing a search result does not change it', async ({page, site, context}) => {
  await page.clock.setFixedTime(new Date('2027-05-13T10:00Z'));
  await open(page, site, '#day/2027-05-14');
  await page.locator('#day-variant').selectOption('nikko_yumoto');
  await expect(page).toHaveURL(/nikko_yumoto$/);
  await page.goto(site.url + 'japan-2027.html#itinerary/all/2027-05-14/nikko_chuzenji/11:00');
  await expect(page.locator('#day-variant')).toHaveValue('nikko_chuzenji');
  await context.setOffline(true);
  const fresh = await context.newPage();
  await fresh.goto(site.url);
  const tomorrow = fresh.locator('#day-status a');
  await expect(tomorrow).toContainText('Завтра');
  await expect(tomorrow).toContainText('06:30');
  await tomorrow.click();
  await expect(fresh.locator('#day-variant')).toHaveValue('nikko_yumoto');
  await expect(fresh.locator('[id="step-06:30"]')).toBeFocused();
  await fresh.goto(site.url + 'japan-2027.html#day/2027-05-14');
  await expect(fresh.locator('#day-variant')).toHaveValue('tokyo');
  await fresh.close();
});

test('the chosen map pin links to its program step, even for an intermediate sight', async ({page, site, context}) => {
  await open(page, site, '#day/2027-05-10');
  await context.setOffline(true);
  await page.locator('[data-itinerary-mode=map]').click();
  const map = page.locator('#itinerary-map');
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="4"]').click();
  await map.getByRole('button', {name:/В программе.*10:40/}).click();
  await expect(page.locator('[id="step-10:40"]')).toBeInViewport();
  await expect(page.locator('[data-itinerary-mode=program]')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-itinerary-mode=map]').click();
  await expect(map.locator('[data-dm-point="4"]')).toHaveAttribute('aria-pressed','true');
});

test('a map with two visits to a stop offers both steps and consumes only its own history', async ({page, site}) => {
  await open(page, site, '#places');
  await page.locator('[data-nav=itinerary]').click();
  await page.locator('[id="step-12:45"] [data-stop]').click();
  await page.locator('[data-action=day-map]').click();
  const map = page.locator('#itinerary-map');
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="1"]').click();
  await expect(map.getByRole('button',{name:/В программе.*14:15/})).toBeVisible();
  await map.getByRole('button',{name:/В программе.*17:15/}).click();
  await expect(map).toBeHidden();
  await expect(page.locator('[id="step-17:15"]')).toBeInViewport();
  await expect(page.locator('.day-detail')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#place-query')).toBeVisible();
});

test('offline search distinguishes calendar dates, the meal stop and the hotel for the selected night', async ({page,site,context}) => {
  await page.clock.setFixedTime(new Date('2027-05-10T03:04:00Z'));
  await open(page, site, '#day/2027-05-21');
  await context.setOffline(true);
  await page.locator('.global-search').click();
  const results = page.locator('.search-result');
  const query = page.locator('#global-query');
  for (const [value,hash] of [
    ['адрес отеля','#lodging/2'], ['сегодня','#itinerary/all/2027-05-10/base'],
    ['завтра','#itinerary/all/2027-05-11/base'], ['сейчас','#itinerary/all/2027-05-10/base/12:00'],
    ['завтра обед','#itinerary/all/2027-05-11/base/11:00'], ['10.05 обед','#itinerary/all/2027-05-10/base/12:00'],
    ['еда 10 мая','#places/day/2027-05-10/base'], ['09.05.2027','#itinerary/all/2027-05-09/base'],
    ['поезд Никко','#guide/transport-nikko'], ['полиция','#guide/money-insurance'],
    ['багаж Киото','#itinerary/all/2027-05-15/base/08:45']
  ]) {
    await query.fill(value);
    await expect(results.first(),value).toHaveAttribute('href',hash);
  }
  await query.fill('10.05 обед');
  await expect(page.locator('#search-results a')).toHaveCount(1);
  await query.fill('рамен Асакуса');
  await expect(results).toHaveCount(2);
  await expect(results.last()).toContainText('Yoroiya');
  await query.fill('¥1,500');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText('825 ₽');
  await expect(results.first()).toContainText('По курсу сметы');
  await query.press('Enter');
  await expect(page.locator('#budget-total')).toHaveText('595 089 ₽');
});

test('a restaurant can be found by a Russian district and dish name without losing its actual address', async ({page,site,context}) => {
  await open(page,site,'#day/2027-05-10');
  await context.setOffline(true);
  await page.locator('[data-nav=places]').click();
  await page.locator('#place-query').fill('Асакуса соба');
  await expect(page.locator('.place-title')).toHaveCount(1);
  await page.locator('.place-title').click();
  await expect(page.locator('#place-dialog')).toContainText('並木藪蕎麦');
  await expect(page.locator('#place-dialog')).toContainText('Kaminarimon 2-11-9');
});

test('the dictionary loads a day or topic on demand and search still covers every group', async ({page,site,context}) => {
  await open(page,site,'#day/2027-05-10');
  await context.setOffline(true);
  await page.locator('[data-nav=reference]').click();
  await page.getByRole('link',{name:'Названия и слова'}).click();
  await expect(page.locator('#term-list .definition')).toHaveCount(0);
  const day = page.locator('#term-list details').first();
  await expect(day).toContainText('10 мая');
  await day.locator('summary').click();
  await expect(day).toContainText('Курамаэ');
  await expect(day).not.toContainText('Одавара');
  const input = page.locator('#term-query');
  await input.fill('OdaWaRa');
  await expect(page.locator('#term-list')).toContainText('Одавара');
  await input.clear();
  const topics = page.locator('#term-list details');
  await topics.evaluateAll(groups => groups.forEach(node => {node.open = true;}));
  const names = require('../maps/japan-reference.json').terms.map(item => item.name);
  const entries = page.locator('#term-list details:not(:first-child) dt');
  await expect.poll(async () => entries.count()).toBeGreaterThanOrEqual(names.length);
  const all = await entries.evaluateAll(nodes => nodes.map(node => node.firstChild.textContent.trim()));
  expect(new Set(all).size).toBe(all.length);
  expect(all).toEqual(expect.arrayContaining(names));
});

test('a folded guide keeps its tables searchable and restores the exact card after a round trip', async ({page,site,context}) => {
  await open(page,site,'#guide/activities');
  await context.setOffline(true);
  const kyoto = page.locator('#sights-kyoto');
  await expect(kyoto.locator('.reference-card')).toHaveCount(0);
  await kyoto.locator(':scope > summary').click();
  const inari = kyoto.locator('.reference-card').filter({hasText:'Fushimi Inari Taisha'});
  const more = inari.locator('.reference-more');
  await more.locator('summary').click();
  await expect(more).toHaveAttribute('open','');
  await inari.locator('a[href^="#itinerary/"]').first().click();
  await expect(page.locator('.program-block:focus')).toBeVisible();
  await page.goBack();
  await expect(more).toHaveAttribute('open','');
  await expect(page.locator('#sights-tokyo .reference-card')).toHaveCount(0);
  await page.goto(site.url + 'japan-2027.html#guide/food');
  await expect(page.locator('#food-map-points .reference-card')).toHaveCount(0);
  await page.locator('.global-search').click();
  await page.locator('#global-query').fill('MISOJYU Asakusa');
  const match = page.locator('#search-results a[href="#guide/food-map-points"]');
  await match.click();
  await expect(page.locator('#food-map-points .reference-card')).toHaveCount(80);
  await page.goBack();
  await expect(page.locator('#food-map-points .reference-card')).toHaveCount(0);
  await page.locator('#food-maps > summary').click();
  await page.locator('#food-map-points > summary').click();
  await expect(page.locator('#food-map-points .reference-card')).toHaveCount(80);
});

test('every dish in the glossary opens its guide, and Back restores the query offline', async ({page,site,context}) => {
  const {dishes} = require('../maps/japan-food-guide.json');
  await open(page,site,'#reference/terms');
  await context.setOffline(true);
  const group = page.locator('#term-list details').filter({hasText:'Еда и магазины'});
  await group.locator('summary').click();
  const links = group.locator('a[href^="#reference/food/"]');
  await expect(links).toHaveCount(dishes.length);
  const hashes = await links.evaluateAll(nodes => nodes.map(node => node.hash).sort());
  expect(hashes).toEqual(dishes.map(dish => '#reference/food/' + dish.id).sort());

  await page.locator('#term-query').fill('ラーメン');
  await expect(page.locator('#term-list')).toContainText('Лапша в бульоне');
  await page.locator('#term-list a[href="#reference/food/ramen"]').click();
  await expect(page.locator('#dish-ramen .fg-ingredients')).toBeVisible();
  await page.locator('#dish-ramen [data-place=yoroiya_asakusa]').click();
  await expect(page.locator('#place-dialog-title')).toHaveText('Yoroiya Asakusa');
  await page.goBack();
  await expect(page.locator('#place-dialog')).toBeHidden();
  await page.locator('#dish-ramen .fg-full > summary').click();
  await page.getByRole('button',{name:'Сладости',exact:true}).click();
  await page.locator('#back-topic').click();
  await expect(page.locator('#term-query')).toHaveValue('ラーメン');
  await page.locator('#term-list a[href="#reference/food/ramen"]').click();
  await expect(page.locator('#dish-ramen .fg-ingredients')).toBeVisible();
});

test('guide directory, city picks and meal map links open the exact branch offline', async ({page,site,context}) => {
  const {places} = require('../maps/japan-food-places.json');
  await open(page,site,'#guide/food-map-points');
  await context.setOffline(true);
  const pins = page.locator('#food-map-points .reference-card');
  await expect(pins).toHaveCount(places.length);
  const destinations = await pins.evaluateAll(cards => Object.fromEntries(cards.map(card =>
    [card.querySelector('button').dataset.place, card.querySelector('a').href])));
  expect(destinations).toEqual(Object.fromEntries(places.map(place => [place.id, place.google_maps_url])));

  const modal = page.locator('#place-dialog');
  await page.locator('#food-map-points [data-place=saga_tofu_ine_kita_ten]').click();
  await expect(modal).toContainText('46-2');
  await page.goBack();
  await page.locator('.global-search').click();
  await page.locator('#global-query').fill('Saga Tofu Ine Honten');
  await page.locator('#search-results a[href="#guide/food-by-day"]').click();
  await page.locator('#food-by-day').getByRole('link',{name:/Ine Honten/}).click();
  await expect(modal.locator('.modal-address')).toContainText('Tsukurimichicho 19');
  await expect(modal.locator('.offline-map-message')).toBeVisible();
  await expect(modal.getByRole('link',{name:'На карте дня'})).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('#food-by-day')).toHaveAttribute('open','');
  await page.goto(site.url + 'japan-2027.html#guide/food');
  await page.locator('#food-kyoto > summary').click();
  const pick = page.locator('#food-kyoto [data-place=saga_tofu_ine_kita_ten]');
  await expect(pick.locator('..').getByRole('link',{name:/Tabelog/})).toHaveAttribute('href',
    places.find(place => place.id === 'saga_tofu_ine_kita_ten').tabelog_url);
  await pick.click();
  await expect(modal).toContainText('46-2');
  await modal.getByRole('link',{name:'На карте дня'}).click();
  await expect(page.locator('#itinerary-map .dm-selected')).toContainText('Saga Tofu Ine Kita-ten');
  await page.goBack();
  await expect(pick).toBeInViewport();
  await expect(pick).toBeFocused();
});

test('a restaurant link reveals the requested dish even when its URL has not changed', async ({page,site,context}) => {
  await open(page,site,'#reference/terms');
  await context.setOffline(true);
  await page.locator('#term-query').fill('そば');
  await page.locator('#term-list a[href="#reference/food/soba"]').click();
  await page.getByRole('button',{name:'Жареные блюда'}).click();
  await expect(page.locator('#dish-soba')).toBeHidden();
  const tempura = page.locator('[data-fg-dish=tempura]');
  await tempura.locator('.fg-full > summary').click();
  await tempura.locator('[data-place=yamabiko_yunosato_okada]').click();
  await page.locator('#place-dialog a[href="#reference/food/soba"]').click();
  await expect(page.locator('#place-dialog')).toBeHidden();
  await expect(page.locator('#dish-soba .fg-ingredients')).toBeVisible();
  await expect(page.locator('#dish-soba')).toBeInViewport();
  await page.goBack();
  await expect(page.locator('#term-query')).toHaveValue('そば');
});

test('guide links open the named service, travel date and baggage rules', async ({page,site}) => {
  await open(page,site,'#guide/disney');
  const guide = page.locator('#workspace');
  await expect(guide.getByRole('link',{name:/Tokyo Disneyland/})).toHaveAttribute('href',/monthly\/calendar\/202705\//);
  await expect(guide.getByRole('link',{name:/Adult 1-Day Passport/})).toHaveAttribute('href',/ticket\/index\/202705\//);
  await page.goto(site.url + 'japan-2027.html#guide/entry-japan');
  await expect(guide.getByRole('link',{name:'Visit Japan Web'})).toHaveAttribute('href',/services\.digital\.go\.jp/);
  await expect(guide.getByRole('link',{name:'Электронная декларация'})).toHaveAttribute('href',/customs\.go\.jp/);
  await page.goto(site.url + 'japan-2027.html#guide/connectivity');
  await expect(guide.getByRole('link',{name:/Розетки/})).toHaveAttribute('href',/plug-and-electricity/);
  await guide.getByRole('link',{name:/China Eastern/}).click();
  await expect(guide.locator('#shopping-import')).toContainText('Пауэрбанки');
  await page.locator('#back-topic').click();
  await expect(guide.locator('#connectivity')).toBeVisible();
});

test('a late definition stays at the same height after switching sections', async ({page,site}) => {
  await open(page,site,'#reference/terms');
  const kyoto = page.locator('#term-list details').filter({hasText:'Киото · центр'});
  const end = kyoto.locator('.definition').last();
  await kyoto.locator('summary').click();
  await end.scrollIntoViewIfNeeded();
  const original = await end.boundingBox();
  await page.locator('[data-nav=overview]').click();
  await page.locator('[data-nav=reference]').click();
  await page.getByRole('link',{name:'Названия и слова'}).click();
  await expect(end).toBeInViewport();
  expect(Math.abs((await end.boundingBox()).y - original.y)).toBeLessThan(2);
});

test('a short phone shows both the selected map pin and its caption heading', async ({page,site}) => {
  await page.setViewportSize({width:320,height:568});
  await open(page,site,'#day/2027-05-10');
  for (const at of ['10:40','12:00']) {
    await page.locator('[id="step-' + at + '"] [data-stop]').click();
    const map = page.locator('#itinerary-map');
    await expect(map.locator('.dm-pin[aria-pressed=true]')).toBeVisible();
    const pin = await map.locator('.dm-pin[aria-pressed=true]').boundingBox();
    const title = await map.locator('.dm-selected strong').first().boundingBox();
    const time = await map.locator('[data-program-at="' + at + '"]').boundingBox();
    const header = await page.locator('.topbar').boundingBox();
    const footer = await page.locator('#primary-nav').boundingBox();
    expect(pin.y).toBeGreaterThanOrEqual(header.y + header.height);
    expect(title.y + title.height).toBeLessThan(footer.y);
    expect(time.y + time.height).toBeLessThanOrEqual(footer.y);
    await page.goBack();
  }
});

test('the phone Back gesture closes the enlarged Japanese phrase and preserves its search', async ({page,site}) => {
  await open(page,site,'#reference/phrases');
  await page.locator('#phrase-query').fill('пересесть');
  const show = page.locator('.tg-show-phrase:visible');
  await show.click();
  await expect(page.locator('.show-phrase')).toContainText('どこで乗り換えますか');
  await page.goBack();
  await expect(page.locator('#place-dialog')).toBeHidden();
  await expect(show).toBeFocused();
  await expect(page.locator('#phrase-query')).toHaveValue('пересесть');
});

test('a dish uses the same local drawing at both sizes and accepts words in any order', async ({page,site,context}) => {
  await open(page,site,'#reference/food');
  await context.setOffline(true);
  await expect(page.locator('.fg-category svg')).toHaveCount(0);
  await page.locator('#fg-query').fill('бульон рамен');
  const dish = page.locator('[data-fg-dish=ramen]');
  await dish.locator('.fg-full > summary').click();
  const drawing = dish.locator('.fg-figure use');
  await expect.poll(() => drawing.evaluate(node => node.getBBox().width)).toBeGreaterThan(100);
});

test('today’s map starts at the active stop and keeps a manual selection', async ({page,site}) => {
  await page.clock.setFixedTime(new Date('2027-05-10T03:04:00Z'));
  await open(page, site);
  const map = page.locator('#itinerary-map');
  await page.locator('[data-itinerary-mode=map]').click();
  await expect(map.locator('.dm-selected')).toContainText('Namiki Yabusoba');
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="1"]').click();
  await page.locator('[data-nav=reference]').click();
  await page.locator('[data-nav=itinerary]').click();
  await expect(map.locator('.dm-selected')).toContainText('Сад Киёсуми');
});

test('the arrival pin links to the following morning rather than the departure time', async ({page,site,context}) => {
  await open(page,site,'#day/2027-05-08');
  await context.setOffline(true);
  await page.locator('[id="step-17:15"] [data-stop]').click();
  await expect(page.locator('[data-map-city=moscow] .dm-pin[aria-pressed=true]')).toHaveAccessibleName(/Шереметьево/);
  await page.getByRole('button',{name:'Пекин',exact:true}).click();
  await expect(page.locator('[data-map-city=beijing]')).toBeVisible();
  const arrival = page.locator('#itinerary-map [data-program-at=finish]');
  await expect(arrival).toContainText('05:30 · Пекин · 9 мая');
  await arrival.click();
  await expect(page.locator('#step-finish')).toBeInViewport();
  await expect(page.locator('#step-finish')).toBeFocused();
});

test('long guide headings fit and every calculator field stays clear of the total at 320px', async ({page,site}) => {
  await page.setViewportSize({width:320,height:568});
  await open(page, site, '#guide/sights-kyoto');
  for (const area of ['kyoto','tokyo']) {
    await page.goto(site.url + 'japan-2027.html#guide/sights-' + area);
    await expect(page.locator('#sights-' + area)).toBeVisible();
    expect(await page.locator('h1').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await page.goto(site.url + 'japan-2027.html#estimate');
  await page.locator('[data-action=budget-scenario]').click();
  for (const input of await page.locator('.budget-scenario input').all()) {
    const visible = await input.evaluate(node => {
      node.focus();
      node.scrollIntoView({block:'nearest'});
      const dialog = node.closest('dialog');
      const rect = node.getBoundingClientRect();
      return rect.top >= dialog.querySelector('header').getBoundingClientRect().bottom - 1
        && rect.bottom <= dialog.querySelector('output').getBoundingClientRect().top + 1;
    });
    expect(visible,await input.getAttribute('name')).toBe(true);
  }
});

test.describe('mobile photo viewer', () => {
  test.use({ hasTouch:true, isMobile:true, viewport:{ width:360, height:760 } });

  test.beforeEach(async ({page, site, context}) => {
    await open(page, site, '#day/2027-05-10');
    await context.setOffline(true);
    await page.locator('[id="step-10:40"] .sight-photo').first().tap();
    await expect(page.locator('#route-tip img')).toHaveAttribute('src', /kaminarimon\.webp/);
  });

  test('the photo follows a finger, snaps back, then settles on the next sight with its credit', async ({page, context}) => {
    const touch = await context.newCDPSession(page);
    const track = page.locator('.sight-track');
    const box = await track.boundingBox();
    const neighbours = await track.evaluate(async node => {
      return Promise.all(['::before', '::after'].map(async side => {
        const image = new Image();
        image.src = getComputedStyle(node, side).backgroundImage.slice(5, -2);
        await image.decode();
        return new URL(image.src).pathname;
      }));
    });
    expect(neighbours).toEqual(['/travel/assets/sights/sumida.webp', '/travel/assets/sights/sensoji.webp']);
    const point = delta => ({x:box.x + box.width / 2 + delta, y:box.y + box.height / 2});
    const send = (type, delta) => touch.send('Input.dispatchTouchEvent', {
      type, touchPoints:delta == null ? [] : [point(delta)]
    });
    const shift = () => track.evaluate(node => new DOMMatrix(getComputedStyle(node).transform).m41);
    const settled = () => expect.poll(shift).toBe(0);
    await send('touchStart', 0);
    await send('touchMove', -30);
    await expect.poll(shift).toBeCloseTo(-30, 0);
    await send('touchEnd');
    await settled();
    await expect(page.locator('.slide-position')).toHaveText('1 из 3');
    await send('touchStart', 0);
    await send('touchMove', -112);
    await expect.poll(shift).toBeCloseTo(-112, 0);
    await send('touchEnd');
    await settled();
    await expect(page.locator('.slide-position')).toHaveText('2 из 3');
    await expect(page.locator('#route-tip-title')).toContainText('Сэнсо-дзи');
    const sight = require('../maps/japan-reference.json').sights.sensoji;
    await expect(page.locator('.sight-caption')).toHaveText(sight.caption);
    await expect(page.locator('.sight-credit a').first()).toHaveAttribute('href',sight.source);
    await send('touchStart', 0);
    await send('touchMove', 80);
    await send('touchCancel');
    await settled();
    await expect(page.locator('.slide-position')).toHaveText('2 из 3');
    await send('touchStart', 0);
    await send('touchMove', 105);
    await send('touchEnd');
    await settled();
    await expect(page.locator('.slide-position')).toHaveText('1 из 3');
    await page.goBack();
    await expect(page.locator('#route-tip')).toBeHidden();
    await expect(page.locator('[id="step-10:40"] .sight-photo').first()).toBeFocused();
  });

  test('buttons and keys animate in either direction and wrap without losing focus', async ({page}) => {
    const previous = page.getByRole('button',{name:'Предыдущее фото'});
    const start = await previous.evaluate(button => {
      button.click();
      const animation = document.querySelector('.sight-track').getAnimations()[0];
      return animation?.effect.getKeyframes().map(frame => frame.transform);
    });
    expect(start[0]).toContain('-100%');
    await expect(previous).toBeFocused();
    await expect(page.locator('#route-tip img')).toHaveAttribute('src', /sumida\.webp/);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.slide-position')).toHaveText('1 из 3');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.slide-position')).toHaveText('2 из 3');
    await expect(previous).toBeFocused();
    await expect.poll(() => page.locator('.sight-track').evaluate(node => node.getAnimations().length)).toBe(0);
    await expect(page.locator('#route-tip img')).toHaveAttribute('alt', /Сэнсо-дзи/);
  });

  test('caption length never displaces the photograph during a swipe', async ({page}) => {
    await page.keyboard.press('Escape');
    await page.locator('#date-2027-05-14').click();
    await page.locator('[id="step-11:00"] .sight-photo').first().tap();
    const frame = page.locator('.sight-preview');
    const initial = await frame.boundingBox();
    for (let i=0; i<4; i++) {
      await page.getByRole('button',{name:'Следующее фото'}).tap();
      await page.locator('.sight-track').evaluate(node => Promise.all(node.getAnimations().map(anim => anim.finished)));
      const box = await frame.boundingBox();
      expect(Math.abs(initial.y - box.y)).toBeLessThan(1);
    }
    await expect(page.locator('.slide-position')).toHaveText('1 из 4');
  });

  test('reduced motion still changes photos and leaves a single picture stationary', async ({page}) => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const running = await page.locator('[data-shift="1"]').evaluate(button => {
      button.click();
      return document.querySelector('.sight-track').getAnimations().length;
    });
    expect(running).toBe(0);
    await expect(page.locator('.slide-position')).toHaveText('2 из 3');
    await page.keyboard.press('Escape');
    await page.locator('[id="step-12:45"] .sight-photo').tap();
    await expect(page.locator('[data-shift]')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#route-tip img')).toHaveAttribute('src', /kappabashi\.webp/);
  });
});
