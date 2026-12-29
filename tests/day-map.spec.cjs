const {selectDay,nav,toggleTheme,openDayMap}=require('./helpers/navigation.cjs');
const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const schedule=require('../maps/japan-day-schedule.json');
const test=base.extend({site:async({},use)=>{const server=await startPwaServer(resolve(__dirname,'../dist'));try{await use(server);}finally{await server.close();}}});
async function open(page,site){await page.goto(site.url,{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');await nav(page,'itinerary');}
async function select(page,date,id){await selectDay(page,date);if(await page.getByLabel('Вариант дня',{exact:true}).count())await page.getByLabel('Вариант дня',{exact:true}).selectOption(id);await openDayMap(page);}
async function fits(page,width){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await page.locator('#itinerary-map').evaluate(node=>node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1)).toBe(true);
  await expect(page.locator('.dm-city-canvas')).toBeInViewport({ratio:0.99});
  await expect(page.locator('.dm-selected')).toBeInViewport({ratio:0.99});
}

for(const dark of [false,true])test('all daily city maps preserve hotels, sights and transport offline '+(dark?'dark':'light'),async({page,context,site})=>{
  test.setTimeout(90000);
  await open(page,site);
  if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)await toggleTheme(page);
  await context.setOffline(true);
  const map = page.locator('#itinerary-map');
  for(const day of schedule.days)for(const variant of day.variants){
    await select(page,day.date,variant.id);
    await expect(map.locator('.map-index li')).toHaveCount(variant.map_points.length);
    const visits = [];
    const cities = await map.locator('[data-switch-city]').all();
    for(const city of cities.length ? cities : [null]){
      if(city) await city.click();
      await expect(map.locator('[data-map-city]')).toHaveCount(1);
      expect(await map.locator('.dm-feature').count()).toBeGreaterThan(0);
      await expect(map.locator('[data-streets] path').first()).toBeAttached();
      await expect(page.locator('#map-frame')).toHaveCount(0);
      const indices = await map.locator('[data-dm-visits]').evaluateAll(nodes=>nodes.flatMap(node=>node.dataset.dmVisits.split(',').map(n=>Number(n)-1)));
      visits.push(...indices);
      const points = indices.map(i=>variant.map_points[i]);
      if(points.some(p=>p.kind==='hotel'))expect(await map.locator('.dm-pin.dm-type-hotel').count()).toBeGreaterThan(0);
      if(points.some(p=>p.kind==='station'))expect(await map.locator('.dm-pin.dm-type-station,.dm-pin.dm-type-airport').count()).toBeGreaterThan(0);
      await fits(page,390);
      const candidate = map.locator('.dm-pin[aria-pressed=false]:visible').first();
      const index = Number(await (await candidate.count() ? candidate : map.locator('.dm-pin[aria-pressed=true]')).getAttribute('data-dm-point'));
      const pin = map.locator('[data-dm-point="'+index+'"]');
      await pin.click();
      await expect(pin).toHaveAttribute('aria-pressed','true');
      await expect(map.locator('.map-card-heading strong')).toHaveText(variant.map_points[index].name);
      const grouped = map.locator('.dm-pin[hidden]').first();
      if (await grouped.count()) {
        const hidden = await grouped.getAttribute('data-dm-point');
        await map.locator('[data-toggle-stops]').click();
        await map.locator('[data-map-stop="'+hidden+'"]').click();
        const revealed = map.locator('[data-dm-point="'+hidden+'"]');
        await expect(revealed).toBeVisible();
        await expect(revealed).toHaveAttribute('aria-pressed','true');
        await expect(map.locator('.map-card-heading strong')).toHaveText(variant.map_points[hidden].name);
      }
    }
    expect(visits.sort((a,b)=>a-b)).toEqual(variant.map_points.map((_,i)=>i));
    await map.getByRole('button',{name:'Свернуть карту'}).click();
    await expect(page.locator('.day-picker')).toBeVisible();
  }
});
test('network loss keeps the selected city pin and its focus',async({page,context,site})=>{
  await open(page,site);await select(page,'2027-05-10','base');
  const pin=page.locator('#itinerary-map [data-dm-point="1"]');await pin.click();
  await context.setOffline(true);
  await expect(pin).toHaveAttribute('aria-pressed','true');await expect(pin).toBeFocused();
  await page.getByRole('button',{name:'Как добраться',exact:true}).click();
  await expect(page.locator('#day-map-description')).toContainText('нужен интернет');
  await page.keyboard.press('Escape');
  await expect(pin).toHaveAttribute('aria-pressed','true');
});
for(const width of [360,430])test('dense and intercity maps fit phones '+width,async({page,site})=>{
  await page.setViewportSize({width,height:844});await open(page,site);
  for(const dark of [false,true]){
    if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)await toggleTheme(page);
    for(const [date,id] of [['2027-05-19','base'],['2027-05-14','nikko_yumoto'],['2027-05-23','base']]){
      await select(page,date,id);await expect(page.locator('#itinerary-map .dm-map')).toBeVisible();await fits(page,width);
      await page.getByRole('button',{name:'Свернуть карту'}).click();
      await expect(page.locator('.day-picker')).toBeVisible();
    }
  }
});
