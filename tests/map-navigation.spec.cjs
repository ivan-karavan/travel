const { test, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { startPwaServer } = require('./helpers/pwa-server.cjs');

let site;
test.beforeAll(async () => { site = await startPwaServer(resolve(__dirname, '../dist')); });
test.afterAll(async () => { await site.close(); });

async function open(page, date = '10') {
  await page.goto(site.url + 'japan-2027.html#day/2027-05-' + date);
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await page.locator('[data-itinerary-mode=map]').click();
  return page.locator('#itinerary-map');
}

test('changing pins, walks and the stop list never scrolls the route or moves the map frame', async ({page}) => {
  const map = await open(page);
  const frame = map.locator('.dm-city-canvas');
  const initial = await frame.boundingBox();
  const stable = async () => {
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(await frame.boundingBox()).toEqual(initial);
    await expect(map.locator('.dm-selected strong').first()).toBeInViewport({ratio:1});
  };
  await map.locator('.dm-type-food.dm-pin').click();
  await stable();
  await map.getByRole('button',{name:/Прогулки/}).click();
  await map.locator('[data-map-fit="1"]').click();
  await expect(map.locator('[data-map-fit="1"]')).toBeHidden();
  await stable();
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="1"]').click();
  await expect(map.locator('.dm-selected')).toContainText('Сад Киёсуми');
  await stable();
  await page.goBack();
  await expect(page.locator('.day-detail')).toBeVisible();
});

test('the tab bar stays in place when opening the map on a phone or desktop',async ({page})=>{
  for(const [width,height] of [[320,568],[390,844],[1280,900]]){
    await page.setViewportSize({width,height});
    await page.goto(site.url+'japan-2027.html#day/2027-05-22');
    const tab = page.locator('[data-itinerary-mode=map]');
    const start = await tab.boundingBox();
    await tab.click();
    const after = await tab.boundingBox();
    expect(Math.abs(after.y-start.y),width+' vertical shift').toBeLessThan(1);
    expect(Math.abs(after.x-start.x),width+' horizontal shift').toBeLessThan(1);
    await page.locator('[data-itinerary-mode=program]').click();
    await expect(page.locator('.day-detail')).toBeVisible();
  }
});

test('a short phone has room for a walk and a date change without obscuring the controls', async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  const map = await open(page,'19');
  const canvas = map.locator('.dm-city-canvas');
  expect((await canvas.boundingBox()).height).toBeGreaterThan(200);
  await expect(page.getByRole('link',{name:'Все дни'})).toBeInViewport();
  const days = await page.getByRole('link',{name:'Все дни'}).boundingBox();
  const tabs = await page.locator('[data-itinerary-mode=map]').boundingBox();
  expect(days.x).toBeGreaterThanOrEqual(tabs.x + tabs.width);
  await map.getByRole('button',{name:/Прогулки/}).click();
  await expect(map.getByRole('checkbox',{name:/Ёцуцудзи/})).toBeInViewport({ratio:1,timeout:1000});
  await map.getByRole('checkbox',{name:/Ёцуцудзи/}).check();
  await expect(map.locator('[data-map-fit="0"]')).toContainText('2,9 км');
  await map.locator('[data-map-fit="0"]').click();
  await expect(map.locator('.dm-pin[aria-pressed=true]')).toBeInViewport();
  await expect(map.locator('[data-toggle-walks]')).toBeFocused();
  await map.locator('[data-toggle-stops]').click();
  await expect(map.getByRole('button',{name:'Закрыть список'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(map.locator('[data-toggle-stops]')).toBeFocused();
  await map.locator('[data-map-more]').click();
  await expect(map.locator('.map-card-note')).toBeInViewport();
  await page.goBack();
  await expect(map.locator('[data-map-more]')).toBeFocused();
});

test('location and attribution stay clear of each other and the stop card on a short flight day',async ({page})=>{
  await page.setViewportSize({width:320,height:568});
  const map = await open(page,'23');
  await expect(map.getByRole('button',{name:'Где я'})).toBeInViewport({ratio:1,timeout:1000});
  await map.getByRole('link',{name:/OpenStreetMap/}).click({trial:true});
  await map.getByRole('button',{name:'Москва',exact:true}).click();
  await expect(map.locator('[data-map-city=moscow]')).toBeVisible();
  await expect(page.locator('#section-detail')).not.toContainText('Кансай',{timeout:1000});
  await expect(map.locator('[data-program-at=finish]')).toContainText('Москва');
});

test('a transfer day keeps city, variant and map controls reachable at 320px and in landscape', async ({page}) => {
  const map = await open(page, '22');
  for (const [width,height] of [[320,568],[568,320],[844,390],[390,844]]) {
    await page.setViewportSize({width,height});
    const canvas = map.locator('.dm-city-canvas');
    expect((await canvas.boundingBox()).height).toBeGreaterThanOrEqual(165);
    for (const control of [page.locator('#day-variant'),map.locator('[data-switch-city=osaka]'),
      map.locator('[data-toggle-walks]'),map.locator('[data-zoom="1"]'),map.locator('[data-locate]'),
      map.locator('.map-card-heading strong'),map.locator('[data-program-at]').first()]) {
      await expect(control).toBeInViewport({ratio:0.98});
      await control.click({trial:true,timeout:1500});
    }
    expect(await page.evaluate(()=>scrollY)).toBe(0);
  }
});

test('all visit times and the details control fit a small phone', async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  const map = await open(page, '11');
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="3"]').click();
  await expect(map.locator('[data-program-at]')).toHaveCount(3);
  for (const link of await map.locator('[data-program-at],[data-map-more]').all()) {
    await expect(link).toBeInViewport({ratio:0.98,timeout:1000});
  }
});

test('the program tab leaves the stop list in one tap and the next map visit is not enlarged',async ({page})=>{
  const map = await open(page);
  await map.locator('[data-toggle-stops]').click();
  await page.locator('[data-itinerary-mode=program]').click();
  await expect(page.locator('.day-detail')).toBeVisible({timeout:1500});
  await page.locator('[data-itinerary-mode=map]').click();
  await map.locator('[data-action=day-map]').click();
  await map.locator('[data-program-at]').first().click();
  await expect(page.locator('.day-detail')).toBeVisible();
  await page.locator('[data-itinerary-mode=map]').click();
  await expect(page.locator('#primary-nav')).toBeVisible();
  await expect(map.locator('[data-toggle-stops]')).toHaveAttribute('aria-expanded','false');
});

test('a visit across town or in another city updates one map and highlights only that visit', async ({page,context}) => {
  const map = await open(page, '22');
  await context.setOffline(true);
  await expect(map.locator('[data-map-city]:visible')).toHaveCount(1, {timeout:1500});
  await expect(map.locator('[data-map-city=osaka]')).toBeVisible();
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="12"]').click();
  await expect(map.locator('.dm-selected strong').first()).toContainText('Nankai Namba');
  await expect(map.locator('[data-map-stop][aria-pressed=true]')).toHaveAttribute('data-map-stop','12');
  await map.getByRole('button',{name:'Следующая остановка'}).click();
  await expect(map.locator('[data-map-city=kix]')).toBeVisible();
  await expect(map.locator('.dm-selected')).toContainText('Станция Кансай');
  await map.getByRole('button',{name:'Предыдущая остановка'}).click();
  await expect(map.locator('[data-map-city=osaka]')).toBeVisible();
  await expect(map.locator('[data-map-stop][aria-pressed=true]')).toHaveAttribute('data-map-stop','12');
  await map.getByRole('button',{name:'Киото',exact:true}).click();
  await expect(map.locator('[data-map-city=kyoto]')).toBeVisible();
  await expect(map.locator('.dm-selected')).toContainText('Daiwa Roynet');
  await page.goBack();
  await expect(page.locator('.day-detail')).toBeVisible();
});

test('opening the last hotel from the program only loads its city and offers the Japanese address offline',async ({page,context})=>{
  await page.goto(site.url+'japan-2027.html#day/2027-05-21');
  await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');
  await context.setOffline(true);
  const origin = page.locator('[id="step-15:30"] [data-stop]');
  await origin.click();
  const map = page.locator('#itinerary-map');
  await expect(map.locator('[data-map-city=kyoto] [data-streets] path').first()).toBeAttached();
  await expect(page.locator('script[src^="maps/streets/"]')).toHaveCount(1,{timeout:1000});
  await expect(map.locator('[data-map-stop][aria-pressed=true]')).toHaveAttribute('data-map-stop','16');
  await map.getByRole('button',{name:'О месте'}).click();
  await expect(map.locator('[lang=ja]')).toContainText('京都',{timeout:1000});
  await expect(map.getByRole('button',{name:'Скопировать адрес'})).toBeVisible();
  await map.locator('[data-toggle-stops]').click();
  await expect(map.locator('.map-index')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(map.locator('[data-map-stop="0"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(map.locator('[data-map-stop][aria-pressed=true]')).toHaveAttribute('data-map-stop','0');
  await page.goBack();
  await expect(origin).toBeFocused();
});

test('a fresh map follows the program clock until the traveler selects a stop',async ({page})=>{
  await page.clock.setFixedTime(new Date('2027-05-10T03:04:00Z'));
  const map = await open(page);
  await expect(map.locator('.map-card-heading')).toContainText('Namiki');
  await page.locator('[data-nav=reference]').click();
  await page.clock.setFixedTime(new Date('2027-05-10T03:52:00Z'));
  await page.locator('[data-nav=itinerary]').click();
  await expect(map.locator('.map-card-heading')).toContainText('Каппабаси',{timeout:1200});
  await map.locator('[data-visit="-1"]').click();
  await page.locator('[data-nav=reference]').click();
  await page.locator('[data-nav=itinerary]').click();
  await expect(map.locator('.map-card-heading')).toContainText('Namiki');
});

test('one enlarged map keeps the same pin and camera through a photo, Back and a trip to the guide', async ({page}) => {
  const map = await open(page);
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="3"]').click();
  const pin = map.locator('[data-dm-point="3"]');
  await expect(pin).toHaveAttribute('aria-pressed','true');
  const svg = map.locator('.dm-map');
  const oldHeight = (await svg.boundingBox()).height;
  await map.locator('[data-action=day-map]').click();
  await expect(page.locator('.dm-map')).toHaveCount(1, {timeout:1500});
  expect((await svg.boundingBox()).height).toBeGreaterThan(oldHeight);
  await expect(pin).toHaveAttribute('aria-pressed','true');
  await map.locator('.sight-photo').click();
  await page.goBack();
  await expect(page.locator('#route-tip')).not.toBeVisible();
  await expect(map.locator('.sight-photo')).toBeFocused();
  await page.goBack();
  await expect(page.locator('#primary-nav')).toBeVisible();
  await expect(pin).toHaveAttribute('aria-pressed','true');
  await map.getByRole('button',{name:'Приблизить'}).click();
  await expect(svg).toHaveClass(/dm-zoomed/);
  await page.keyboard.press('Tab');
  await map.locator('.dm-city-canvas').press('ArrowRight');
  const camera = await svg.getAttribute('viewBox');
  await page.locator('[data-nav=reference]').click();
  await page.goBack();
  await expect(pin).toHaveAttribute('aria-pressed','true');
  await expect(svg).toHaveAttribute('viewBox',camera);
});

test('a wider map does not replace the chosen zoom when leaving full screen', async ({page}) => {
  await page.setViewportSize({width:1280,height:720});
  const map = await open(page);
  const svg = map.locator('.dm-map');
  const box = await svg.boundingBox();
  const overview = await svg.getAttribute('viewBox');
  await page.mouse.move(box.x+box.width*.4,box.y+box.height*.4);
  await page.mouse.wheel(0,-40);
  await expect(svg).not.toHaveAttribute('viewBox',overview);
  const camera = await svg.getAttribute('viewBox');
  await map.getByRole('button',{name:'На весь экран'}).click();
  await expect(svg).not.toHaveAttribute('viewBox',camera);
  await map.getByRole('button',{name:'Свернуть карту'}).click();
  await expect(svg).toHaveAttribute('viewBox',camera,{timeout:1500});
});

test('Back restores the exact program position even after switching pins, Forward restores the choice', async ({page}) => {
  await page.goto(site.url+'japan-2027.html#day/2027-05-19');
  const step = page.locator('[id="step-13:15"] [data-stop]');
  await step.evaluate(node=>node.scrollIntoView({block:'center'}));
  const y = await page.evaluate(()=>scrollY);
  await step.click();
  const map = page.locator('#itinerary-map');
  await map.locator('[data-toggle-stops]').click();
  await map.locator('[data-map-stop="3"]').click();
  await expect(map.locator('.dm-selected')).toContainText('Ворота Ромон');
  await page.goBack();
  await expect(step).toBeFocused();
  expect(await page.evaluate(()=>scrollY)).toBe(y);
  await page.goForward();
  await expect(map.locator('.dm-selected')).toContainText('Ворота Ромон',{timeout:1500});
  await expect(map.locator('[data-dm-point="3"]')).toHaveAttribute('aria-pressed','true');
  await page.goBack();
  await expect(step).toBeFocused({timeout:1000});
  expect(await page.evaluate(()=>scrollY)).toBe(y);
});

test('desktop selection keeps keyboard focus in the list and repeated hotel visits stay distinct',async ({page})=>{
  await page.setViewportSize({width:1280,height:840});
  const map = await open(page);
  const stop = map.locator('[data-map-stop="7"]');
  await stop.click();
  await expect(stop).toBeFocused({timeout:1000});
  await expect(stop).toHaveAttribute('aria-pressed','true');
  await map.locator('.dm-pin.dm-type-hotel').click();
  await expect(stop).toHaveAttribute('aria-pressed','true',{timeout:1000});
  await expect(map.locator('[data-map-stop="0"]')).toHaveAttribute('aria-pressed','false');
  await expect(map.locator('[data-visit="1"]')).toBeDisabled();
});

test('wheel zoom stays under the cursor and zoom buttons respect reduced motion',async ({page})=>{
  await page.setViewportSize({width:1280,height:840});
  const map = await open(page);
  const svg = map.locator('.dm-map');
  const cursorPoint = () => svg.evaluate(node=>{
    const b=node.viewBox.baseVal;
    return [b.x+b.width*0.4,b.y+b.height*0.6,b.width];
  });
  const box = await svg.boundingBox();
  const before = await cursorPoint();
  await page.mouse.move(box.x+box.width*.4,box.y+box.height*.6);
  await page.mouse.wheel(0,-200);
  await expect.poll(async ()=>(await cursorPoint())[2],{timeout:1000}).toBeLessThan(before[2]);
  const after = await cursorPoint();
  expect(Math.abs(after[0]-before[0])).toBeLessThan(1);
  expect(Math.abs(after[1]-before[1])).toBeLessThan(1);
  await page.emulateMedia({reducedMotion:'reduce'});
  const immediate = await map.locator('[data-zoom="1"]').evaluate(button=>{
    button.click();
    return document.querySelector('.dm-map').viewBox.baseVal.width;
  });
  expect(immediate).toBeCloseTo(after[2]/2,2);
  expect(await page.evaluate(()=>scrollY)).toBe(0);
});

test.describe('touch map',()=>{
  test.use({hasTouch:true, isMobile:true});
  test('pinching the map zooms while a swipe on the card changes just the selected visit',async ({page,context})=>{
    const map = await open(page);
    const touch = await context.newCDPSession(page);
    const send = (type,...touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
    const svg = map.locator('.dm-map');
    const start = await svg.evaluate(node=>node.viewBox.baseVal.width);
    const box = await svg.boundingBox();
    const point = delta=>({x:box.x+box.width/2+delta,y:box.y+box.height/2});
    await send('touchStart',point(-25),point(25));
    await send('touchMove',point(-60),point(60));
    await send('touchEnd');
    await expect.poll(()=>svg.evaluate(node=>node.viewBox.baseVal.width)).toBeLessThan(start/2);
    const title = map.locator('.map-card-heading strong');
    await expect(title).toContainText('Comfort Hotel');
    const y = (await title.boundingBox()).y+10;
    const swipe = async (from,to,end='touchEnd')=>{
      await send('touchStart',{x:from,y});
      await send('touchMove',{x:to,y});
      await send(end);
    };
    await swipe(184,52,'touchCancel');
    await expect(title).toContainText('Comfort Hotel');
    await swipe(184,52);
    await expect(title).toHaveText('Сад Киёсуми',{timeout:1200});
    await expect(map.locator('[data-dm-point="1"]')).toHaveAttribute('aria-pressed','true');
    await swipe(52,184);
    await expect(title).toContainText('Comfort Hotel');
    await expect(map.locator('[data-visit="-1"]')).toBeDisabled();
    await page.goBack();
    await expect(page.locator('.day-detail')).toBeVisible();
  });
});
