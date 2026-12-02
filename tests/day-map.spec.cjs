const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const schedule=require('../maps/japan-day-schedule.json');
const test=base.extend({site:async({},use)=>{const server=await startPwaServer(resolve(__dirname,'../dist'));try{await use(server);}finally{await server.close();}}});
async function open(page,site){await page.goto(site.url,{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');await page.getByRole('button',{name:'Открыть меню',exact:true}).click();await page.locator('[data-nav="itinerary"]').click();}
async function select(page,date,id){await page.getByLabel('День поездки',{exact:true}).selectOption(date);if(await page.getByLabel('Вариант дня',{exact:true}).count())await page.getByLabel('Вариант дня',{exact:true}).selectOption(id);await page.getByRole('button',{name:'Карта всего дня',exact:true}).click();}
async function fits(page,width){expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);expect(await page.locator('#place-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);}

for(const dark of [false,true])test('all daily city maps preserve hotels, sights and transport offline '+(dark?'dark':'light'),async({page,context,site})=>{
  test.setTimeout(60000);
  await open(page,site);
  if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)await page.locator('#theme-toggle').click();
  await context.setOffline(true);
  for(const day of schedule.days)for(const variant of day.variants){
    await select(page,day.date,variant.id);
    expect(await page.locator('[data-map-city]').count()).toBeGreaterThan(0);
    expect(await page.locator('.dm-feature').count()).toBeGreaterThan(0);
    await expect(page.locator('#map-frame')).toHaveCount(0);
    await expect(page.locator('.day-map-stops li')).toHaveCount(variant.map_points.length);
    const visits=await page.locator('[data-dm-visits]').evaluateAll(nodes=>nodes.flatMap(node=>node.dataset.dmVisits.split(',').map(Number)).sort((a,b)=>a-b));
    expect(visits).toEqual(variant.map_points.map((_,i)=>i+1));
    if(variant.map_points.some(p=>p.kind==='hotel'))expect(await page.locator('.dm-pin.dm-type-hotel').count()).toBeGreaterThan(0);
    if(variant.map_points.some(p=>p.kind==='station'))expect(await page.locator('.dm-pin.dm-type-station,.dm-pin.dm-type-airport').count()).toBeGreaterThan(0);
    await fits(page,390);
    const index=Number(await page.locator('.dm-pin[aria-pressed="false"]').first().getAttribute('data-dm-point'));
    const pin=page.locator('[data-dm-point="'+index+'"]');
    const card=pin.locator('xpath=ancestor::section[contains(@class,"dm-city-card")]');
    await pin.click();await expect(pin).toHaveAttribute('aria-pressed','true');
    await expect(card.locator('.dm-selected strong')).toHaveText(variant.map_points[index].name);
    await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
  }
});
test('network loss keeps the selected city pin and its focus',async({page,context,site})=>{
  await open(page,site);await select(page,'2027-05-10','base');
  const pin=page.locator('[data-dm-point="1"]');await pin.click();
  await context.setOffline(true);
  await expect(pin).toHaveAttribute('aria-pressed','true');await expect(pin).toBeFocused();
  await page.getByRole('button',{name:'Маршрут Google',exact:true}).click();
  await expect(pin).toHaveAttribute('aria-pressed','true');
});
for(const width of [360,430])test('dense and intercity maps fit phones '+width,async({page,site})=>{
  await page.setViewportSize({width,height:844});await open(page,site);
  for(const dark of [false,true]){
    if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)await page.locator('#theme-toggle').click();
    for(const [date,id] of [['2027-05-19','base'],['2027-05-14','nikko_yumoto'],['2027-05-23','base']]){
      await select(page,date,id);await expect(page.locator('.dm-map').first()).toBeVisible();await fits(page,width);
      await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
    }
  }
});
