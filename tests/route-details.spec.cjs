const { test: base, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');

const test = base.extend({
  site: async ({}, use) => {
    const server = await startPwaServer(resolve(__dirname, '../dist'));
    try { await use(server); } finally { await server.close(); }
  }
});

async function open(page, site, hash = '#day/2027-05-10') {
  await page.goto(site.url + 'japan-2027.html' + hash);
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
}

test('offline streets, walk selection, zoom, panning and reset work inside the route', async ({page,site,context}) => {
  await open(page, site);
  await context.setOffline(true);
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const map = page.locator('#itinerary-map');
  await expect(map.locator('.dm-walk-line')).toHaveCount(2, {timeout:1500});
  await expect(map.locator('.dm-route-line')).toHaveCount(0);
  await expect(map.locator('[data-streets] path').first()).toBeAttached();
  await expect(map.getByRole('link',{name:/OpenStreetMap/}).first()).toBeVisible();
  await map.locator('[data-toggle-walks]').click();
  await map.getByRole('button',{name:/Асакуса.*км/}).click();
  const scale = map.locator('.dm-scale');
  const before = await scale.innerText();
  const selected = map.locator('.dm-pin[aria-pressed=true]');
  await expect(selected).toHaveAccessibleName(/Каминаримон/);
  await map.getByRole('button',{name:'Приблизить'}).click();
  await expect(scale).not.toHaveText(before);
  const canvas = map.locator('.dm-city-canvas');
  const box = await canvas.boundingBox();
  const view = map.locator('.dm-map');
  const original = await view.getAttribute('viewBox');
  await page.mouse.move(box.x+80,box.y+120);
  await page.mouse.down();
  await page.mouse.move(box.x+145,box.y+185,{steps:10});
  await page.mouse.up();
  await expect(view).not.toHaveAttribute('viewBox',original);
  await map.locator('[data-toggle-walks]').click();
  await map.getByRole('button',{name:'Все точки',exact:true}).click();
  await expect(map.locator('.dm-type-hotel.dm-pin')).toBeVisible();
  await expect(map.locator('iframe')).toHaveCount(0);
});

test('photos and captions are available on the first offline visit to a day',async({page,site,context})=>{
  await open(page,site,'#day/2027-05-08');
  await context.setOffline(true);
  await page.locator('#date-2027-05-10').click();
  const step = page.locator('[id="step-10:40"]');
  const photo = step.locator('.sight-photo').first();
  await expect(photo).toBeVisible({timeout:1800});
  await photo.click();
  const tip = page.getByRole('dialog');
  const image = tip.locator('img');
  await expect(image).toHaveAttribute('src',/kaminarimon\.webp/);
  await expect.poll(()=>image.evaluate(img=>img.naturalWidth)).toBeGreaterThan(300);
  await expect(tip).toContainText('фонар');
  await expect(tip.locator('a[href*="commons.wikimedia.org"]')).toHaveCount(1);
  await tip.getByRole('button',{name:'Следующее фото'}).click();
  await expect(image).toHaveAttribute('src',/sensoji\.webp/);
  await page.goBack();
  await expect(tip).toHaveCount(0);
  await expect(photo).toBeFocused();
  await step.locator('[data-stop]').click();
  await expect(page.locator('.dm-selected img')).toHaveAttribute('src',/sensoji\.webp/);
  await page.locator('.dm-selected .sight-photo').click();
  await expect(tip.locator('h2')).toContainText('Сэнсо-дзи');
  await page.goBack();
  await expect(page.locator('[data-itinerary-mode=map]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.dm-selected .sight-photo')).toBeFocused();
});

test('Tokyo guide and sightseeing tables open a picture in the same chapter',async({page,site,context})=>{
  await open(page,site,'#reference/tokyo');
  await context.setOffline(true);
  await page.locator('.tg-map-point[data-tg-point="sensoji"]').click();
  await expect(page.locator('#tg-point-detail .sight-photo')).toBeVisible({timeout:1800});
  await page.locator('#tg-point-detail .sight-photo').click();
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src',/sensoji/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto(site.url+'japan-2027.html#guide/activities');
  const section = page.locator('details').filter({has:page.locator('summary').filter({hasText:'Киото · маршрут'})}).last();
  await section.locator(':scope > summary').click();
  const photo = section.locator('.sight-photo').first();
  await photo.click();
  await page.goBack();
  await expect(section).toHaveAttribute('open','');
  await expect(photo).toBeFocused();
});

test('a short warning opens its condition without replacing the selected day',async({page,site})=>{
  await open(page,site,'#itinerary/all/2027-05-14/nikko_yumoto');
  const step = page.locator('[id="step-13:10"]');
  const indicator = step.locator('.step-notice');
  await expect(indicator).toBeVisible({timeout:1500});
  await expect(step).toContainText('сухой');
  await expect(step).not.toContainText('Visitor Center');
  await indicator.click();
  const tip = page.getByRole('dialog');
  await expect(tip).toContainText('Visitor Center');
  await expect(tip).toContainText('Юмото');
  await page.goBack();
  await expect(indicator).toBeFocused();
  await expect(page.locator('#day-variant')).toHaveValue('nikko_yumoto');
});

test('the program stays brief while details and the glossary remain searchable offline',async({page,site,context})=>{
  await open(page,site,'#day/2027-05-11');
  await context.setOffline(true);
  const step = page.locator('[id="step-09:00"]');
  await expect(step.locator('.step-notice')).toBeVisible({timeout:1500});
  await expect(step).not.toContainText('60 минут');
  await step.locator('.step-notice').click();
  await expect(page.getByRole('dialog')).toContainText('60 минут');
  await page.mouse.click(5,5);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button',{name:'Поиск по поездке'}).click();
  await page.locator('#global-query').fill('интервал 60 минут');
  await expect(page.locator('#search-results a').first()).toHaveAttribute('href',/#itinerary\/all\/2027-05-11\/base\/09:00/);
});

test('a remote hotel does not compress the walk into a corner, and every stop stays reachable',async({page,site})=>{
  await open(page,site,'#day/2027-05-13');
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const map=page.locator('#itinerary-map');
  const walk=map.locator('[data-map-fit="0"]');
  await expect(walk).toHaveAttribute('aria-pressed','true',{timeout:1400});
  await expect(map.locator('.dm-walk-line')).toBeVisible();
  expect(await map.locator('.dm-walk-line').evaluate(path=>path.getBoundingClientRect().height)).toBeGreaterThan(200);
  expect(await map.locator('.dm-place-label').count()).toBeGreaterThan(0);
  await map.locator('[data-toggle-walks]').click();
  await map.getByRole('button',{name:'Все точки',exact:true}).click();
  await expect(map.locator('.dm-type-hotel.dm-pin')).toBeVisible();
  const offsets = await map.locator('.dm-leader').evaluateAll(lines=>lines.map(l=>l.getTotalLength()));
  expect(Math.max(0,...offsets)).toBeLessThanOrEqual(45);
  const cluster = map.locator('.dm-pin[data-cluster]').first();
  await expect(cluster).toBeVisible();
  const overview = await map.locator('.dm-map').getAttribute('viewBox');
  await cluster.click();
  await expect(map.locator('.dm-map')).not.toHaveAttribute('viewBox',overview);
  expect(Number((await map.locator('.dm-map').getAttribute('viewBox')).split(' ')[2])).toBeLessThan(Number(overview.split(' ')[2]));
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="12"]').click();
  await expect(map.locator('.dm-selected')).toContainText('Shibuya Sky');
  await expect(map.locator('.dm-pin[aria-pressed=true]')).toBeVisible();
});

test('the full map opens a local photo card and keeps the selected pin underneath',async({page,site})=>{
  await open(page,site);
  await page.locator('[data-itinerary-mode=map]').click();
  await page.locator('[data-action=day-map]').click();
  const map = page.locator('#itinerary-map[data-expanded]');
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="3"]').click();
  await expect(map.locator('.dm-selected .sight-photo')).toBeVisible({timeout:1500});
  await map.locator('.dm-selected .sight-photo').click();
  await expect(page.locator('#route-tip-title')).toContainText('Сэнсо-дзи');
  await page.goBack();
  await expect(page.locator('#route-tip')).not.toBeVisible();
  await expect(map.locator('[data-dm-point="3"]')).toHaveAttribute('aria-pressed','true');
});

test('the Kyoto climb replaces the afternoon park in both walks without mixing the train segment',async({page,site,context})=>{
  await open(page,site,'#day/2027-05-19');
  await context.setOffline(true);
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const map=page.locator('#itinerary-map');
  await map.locator('[data-toggle-walks]').click();
  const toggle=map.getByRole('checkbox',{name:/Ёцуцудзи/});
  await expect(toggle).toBeVisible({timeout:1500});
  const paths=()=>map.locator('.dm-walk-line').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
  const base=await paths();
  expect(base).toHaveLength(2);
  await expect(map.locator('[data-map-fit="0"]')).toContainText('1,2 км');
  await toggle.check();
  const climb=await paths();
  expect(climb[0]).not.toBe(base[0]);
  expect(climb[1]).not.toBe(base[1]);
  await expect(map.locator('[data-map-fit="0"]')).toContainText('2,9 км');
  await expect(map.locator('[data-map-fit="1"]')).toContainText('5,2 км');
  await map.locator('[data-map-fit="1"]').click();
  await page.getByRole('button',{name:'На весь экран'}).click();
  await expect(page.locator('#itinerary-map[data-expanded] [data-walk-choice]')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('.day-picker')).toBeVisible();
  await map.locator('[data-toggle-walks]').click();
  await toggle.uncheck();
  expect(await paths()).toEqual(base);
});

test('directing a map to an optional stop reveals the appropriate walk and returns to the program',async({page,site})=>{
  await open(page,site,'#day/2027-05-19');
  const step = page.locator('[id="step-08:30"] [data-stop]');
  await step.click();
  const map=page.locator('#itinerary-map');
  await expect(map.locator('[data-walk-choice]')).toBeChecked({timeout:1500});
  await expect(map.locator('.dm-selected')).toContainText('Ёцуцудзи');
  await page.goBack();
  await expect(step).toBeInViewport();
  await expect(step).toBeFocused();
});

test('location on the walk is opt-in and does not send coordinates or reuse an old fix',async({page,site,context})=>{
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({latitude:35.71395,longitude:139.79928,accuracy:13});
  await open(page,site);
  await context.setOffline(true);
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const map=page.locator('#itinerary-map');
  const locate=map.getByRole('button',{name:'Где я',exact:true});
  await expect(locate).toBeVisible({timeout:1500});
  await expect(map.locator('.dm-location')).toHaveCount(0);
  const external=[];
  page.on('request',req=>{if(!req.url().startsWith(site.url)) external.push(req.url());});
  await locate.click();
  await expect(map.locator('.dm-location')).toBeVisible();
  await expect(map.locator('.dm-location-note')).toContainText('13 м');
  await context.setGeolocation({latitude:50,longitude:15,accuracy:15});
  await locate.click();
  await expect(map.locator('.dm-location')).toHaveCount(0);
  await expect(map.locator('.dm-location-note')).toContainText('за пределами');
  expect(external).toEqual([]);
  expect(page.url()).not.toContain('35.71395');
});

test('a denied location request leaves the offline map interactive',async({page,site})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_success,fail){ fail({code:1}); }}});
  });
  await open(page,site);
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const locate=page.getByRole('button',{name:'Где я',exact:true});
  await expect(locate).toBeVisible({timeout:1500});
  await locate.click();
  await expect(page.locator('.dm-location-note')).toContainText('геопозиции');
  await expect(locate).toBeEnabled();
  await page.locator('[data-toggle-walks]').click();
  await page.locator('[data-map-fit="1"]').click();
  await expect(page.locator('.dm-selected')).toContainText('Каминаримон');
});

test('expanded definitions remain inside the viewport after a card changes height',async({page,site})=>{
  await page.setViewportSize({width:360,height:800});
  await open(page,site);
  await page.locator('[id="step-09:00"] .term-info').click();
  await page.locator('#route-tip summary').click();
  await expect.poll(()=>page.locator('#route-tip').evaluate(tip=>tip.getBoundingClientRect().bottom),{timeout:1000}).toBeLessThanOrEqual(788);
});

test('the Tokyo district guide uses the same offline streets and selects every real place',async({page,site,context})=>{
  await open(page,site);
  await context.setOffline(true);
  await page.goto(site.url+'japan-2027.html#reference/tokyo');
  const map = page.locator('.tg-map');
  await expect(map.locator('[data-streets] path').first()).toBeAttached({timeout:1800});
  await expect(map.locator('.dm-walk-line')).toHaveCount(0);
  const index = page.locator('.tg-index-point');
  expect(await index.count()).toBe(13);
  for (const button of await index.all()) {
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed','true');
    await expect(map.locator('.dm-pin[aria-pressed=true]')).toBeVisible();
    await expect(page.locator('#tg-point-detail h3')).toHaveText((await button.textContent()).trim());
  }
});

test('sight cards use local names and jump to their scheduled visit, preserving the guide on Back', async ({page,site})=>{
  await open(page,site,'#guide/sights-kyoto');
  const inari = page.locator('#sights-kyoto .reference-card').filter({hasText:'Fushimi Inari Taisha'});
  await expect(inari.locator('.reference-card-heading')).toHaveText('Фусими-Инари',{timeout:1500});
  await expect(inari).toContainText('Fushimi Inari Taisha');
  const jump=inari.locator('a[href^="#itinerary/"]');
  await expect(jump).toContainText('19 мая');
  await jump.click();
  const step = page.locator('[id="step-07:40"]');
  await expect(step).toBeInViewport();
  await expect(step).toContainText('красных ворот');
  await page.goBack();
  await expect(inari).toBeInViewport();
});

test('stations tell travelers which exit or line to use instead of defining a generic operator', async ({page,site})=>{
  await open(page,site,'#day/2027-05-19');
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const selected = page.locator('.dm-selected').first();
  await selected.getByRole('button',{name:'О месте'}).click();
  await expect(selected.locator('.map-card-note')).toBeVisible();
  await expect(selected).toContainText('местным поездом',{timeout:1500});
  await expect(selected).not.toContainText('Группа железнодорожных компаний');
  await expect(page.locator('#itinerary-map [data-action=day-directions]')).toBeVisible();
});

test('at street scale, road names are visible offline and skipped stops leave the walk',async({page,site,context})=>{
  await open(page,site);
  await context.setOffline(true);
  await page.locator('[data-itinerary-mode=map]').click();
  const map = page.locator('#itinerary-map');
  await map.locator('[data-toggle-walks]').click();
  await map.locator('[data-map-fit="1"]').click();
  await expect(map.locator('.dm-street-label').first()).toBeVisible({timeout:1800});
  await map.locator('[data-toggle-walks]').click();
  await map.locator('[data-walk-choice]').check();
  await expect(map.locator('[data-dm-point="6"]')).toBeHidden();
  await map.locator('[data-map-fit=all]').click();
  await expect(map.locator('[data-dm-point="6"]')).toBeVisible();
});

test('the airport train follows railway geometry and remains distinct from footpaths', async ({page,site,context})=>{
  await open(page,site,'#day/2027-05-08');
  await context.setOffline(true);
  await page.locator('[data-itinerary-mode=map]').click();
  const map = page.locator('#itinerary-map');
  const train = map.locator('[data-city=moscow] .dm-transit-line');
  await expect(train).toHaveCount(1,{timeout:1500});
  await expect(map.locator('[data-city=beijing] .dm-transit-line,.dm-walk-line')).toHaveCount(0);
  expect(await train.evaluate(node=>node.getAttribute('d').split(' ').length)).toBeGreaterThan(50);
  await expect(map.locator('[data-city=moscow] .dm-transit-key')).toContainText('Аэроэкспресс');
  await map.getByRole('button',{name:'Пекин',exact:true}).click();
  await expect(map.locator('[data-map-city=beijing]')).toBeVisible();
  await expect(map.locator('.dm-transit-line,.dm-walk-line')).toHaveCount(0);
  await page.locator('#date-2027-05-10').click();
  await expect(map.locator('.dm-transit-line')).toHaveCount(2);
  await expect(map.locator('.dm-walk-line')).toHaveCount(2);
  await map.locator('[data-toggle-walks]').click();
  await map.locator('[data-map-fit="1"]').click();
  await expect(map.locator('.dm-transit-line').first()).not.toBeVisible();
  await map.locator('[data-toggle-walks]').click();
  await map.locator('[data-map-fit=all]').click();
  await expect(map.locator('.dm-transit-line').first()).toBeVisible();
});

test('Back peels off the photo and full map before restoring the itinerary and previous tab',async({page,site})=>{
  await open(page,site);
  await page.locator('[data-nav=places]').click();
  await page.locator('[data-nav=itinerary]').click();
  const step = page.locator('[id="step-10:40"] [data-stop]');
  await step.click();
  await page.locator('[data-action=day-map]').click();
  await page.locator('[data-toggle-stops]').click();
  await page.locator('[data-map-stop="3"]').click();
  await page.locator('#itinerary-map .sight-photo').click();
  await page.goBack();
  await expect(page.locator('#itinerary-map[data-expanded]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#itinerary-map[data-expanded]')).not.toBeVisible({timeout:1500});
  await expect(page.locator('[data-itinerary-mode=map]')).toHaveAttribute('aria-pressed','true');
  await page.goBack();
  await expect(step).toBeFocused();
  await page.goBack();
  await expect(page.locator('#place-query')).toBeVisible();
});

test('quick address cards close on outside taps and never leave an invisible Back step',async({page,site})=>{
  await open(page,site);
  await page.locator('[data-nav=places]').click();
  await page.locator('[data-nav=itinerary]').click();
  const button = page.locator('.day-actions [data-hotel-address]');
  await button.click();
  const card = page.locator('#place-dialog');
  expect((await card.boundingBox()).x).toBeGreaterThanOrEqual(12);
  await page.mouse.click(4,140);
  await expect(card).toBeHidden({timeout:1400});
  await expect(button).toBeFocused();
  await button.click();
  await page.goBack();
  await expect(button).toBeFocused();
  await page.goForward();
  await expect(card).toBeVisible();
  await card.getByRole('link',{name:'Номер и условия проживания'}).click();
  await expect(page.locator('#hotel-0')).toBeVisible();
  await page.goBack();
  await expect(card).not.toBeVisible();
  await expect(button).toBeVisible();
  await page.goBack();
  await expect(page.locator('#place-query')).toBeVisible();
});

test('Back dismisses the info card before returning from the route to Places', async ({page, site}) => {
  await open(page, site, '#itinerary/all/2027-05-14/nikko_chuzenji');
  await page.locator('[data-nav=places]').click();
  await expect(page.locator('.place-filters')).toBeVisible();
  await page.locator('[data-nav=itinerary]').click();
  await expect(page.locator('#day-variant')).toHaveValue('nikko_chuzenji');
  const trigger = page.locator('.program-block .term-info').last();
  await trigger.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  const url = page.url();
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(page.url()).toBe(url);
  await expect(page.locator('#day-variant')).toHaveValue('nikko_chuzenji');
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  await page.goForward();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('.place-filters')).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test('a tap beside the info card returns to the same step at ' + width, async ({page, site}) => {
    const height = width === 320 ? 568 : 800;
    await page.setViewportSize({ width, height });
    await open(page, site);
    const trigger = page.locator('.program-block .term-info').first();
    const url = page.url();
    await trigger.click();
    const card = page.getByRole('dialog');
    await expect(card).toBeVisible();
    const box = await card.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
    expect(box.height).toBeLessThan(height * .8);
    expect(box.y + box.height).toBeLessThanOrEqual(height - 12);
    await card.locator('h2').click();
    await expect(card).toBeVisible();
    await page.mouse.click(4, height / 2);
    await expect(card).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(page.url()).toBe(url);
    await trigger.click();
    await card.getByRole('button', {name:'Закрыть подробности'}).click();
    await expect(card).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(page.url()).toBe(url);
  });
}
