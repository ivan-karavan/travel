const {selectDay,nav,toggleTheme,checked,openDayMap}=require('./helpers/navigation.cjs');
const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const test=base.extend({site:async({},use)=>{const s=await startPwaServer(resolve(__dirname,'../dist'));try{await use(s);}finally{await s.close();}}});
async function open(page,site){await page.goto(site.url,{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');}
test('theme persists offline and routine offline strip takes no space',async({page,context,site})=>{
  await open(page,site); await expect(page.locator('#pwa-strip')).toBeHidden();
  await toggleTheme(page);
  const theme=await page.locator('html').getAttribute('data-theme');
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await expect(page.locator('#pwa-strip')).toBeHidden();
});
test('the full map keeps every visit but Google previews only the chosen walk in order',async({page,context,site})=>{
  await context.route('https://maps.google.com/**',r=>r.fulfill({contentType:'text/html',body:'<p>route</p>'}));
  await open(page,site);await nav(page,'itinerary');
  await selectDay(page,'2027-05-10');await openDayMap(page);
  await page.getByRole('button',{name:'Карта города',exact:true}).click();
  await expect(page.locator('#place-dialog .day-route-map')).toBeVisible();
  const count=await page.locator('.day-map-stops li').count();expect(count).toBeGreaterThan(5);
  await page.getByRole('button',{name:'Маршрут Google',exact:true}).click();
  await expect(page.locator('#map-frame')).toHaveCount(0);
  await page.locator('#day-directions [data-preview-walk="tokyo_10_a"]').click();
  const url=new URL(await page.locator('#map-frame').getAttribute('src'));
  const walk=require('../maps/japan-daily-walks.json').segments.find(w=>w.id==='tokyo_10_a');
  expect([url.searchParams.get('saddr'),...url.searchParams.get('daddr').split(' to:')]).toEqual(walk.points.map(p=>p.query));
  await page.locator('#day-directions [data-preview-walk="tokyo_10_b"]').click();
  const second=new URL(await page.locator('#map-frame').getAttribute('src'));
  expect(second.searchParams.get('daddr')).toContain('Kappabashi');
  expect(second.searchParams.get('daddr')).not.toContain('Hotel');
  await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
  await context.setOffline(true);
  await openDayMap(page);
  await expect(page.locator('#place-dialog .day-route-map')).toBeVisible();
});
test('reference area map and pronunciation cards work offline in both themes',async({page,context,site})=>{
  await open(page,site);await context.setOffline(true);
  await nav(page,'reference');await expect(page.locator('#current-section')).toHaveText('Районы Токио');
  await expect(page.locator('.tg-map')).toBeVisible();
  for(const name of ['Асакуса','Сибуя','Синдзюку'])await expect(page.locator('#workspace')).toContainText(name);
  await page.locator('#back-topic').click();
  await page.getByRole('link',{name:'Разговорник',exact:true}).click();
  await expect(page.locator('#workspace')).toContainText('すみません');
  await expect(page.locator('#workspace')).toContainText('сумимасэн');
  await toggleTheme(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test('dark guide header keeps readable contrast',async({page,site})=>{
  await open(page,site);if(await page.locator('html').getAttribute('data-theme')!=='dark')await toggleTheme(page);
  await nav(page,'reference');
  const colors=await page.locator('#current-section').evaluate(node=>({text:getComputedStyle(node).color,bg:getComputedStyle(node.closest('.topbar')).backgroundColor}));
  const light=s=>s.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
  const a=light(colors.text),b=light(colors.bg);expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toBeGreaterThanOrEqual(4.5);
});
test('transit segment never silently becomes a walking route',async({page,context,site})=>{
  await context.route('https://maps.google.com/**',r=>r.fulfill({contentType:'text/html',body:'map'}));
  await open(page,site);await nav(page,'itinerary');await selectDay(page,'2027-05-19');
  const card=page.locator('.walk-card').filter({has:page.locator('[data-walk-map="kyoto-inari-kiyomizu-keihan"]')});
  await card.locator('summary').click();await card.getByRole('button',{name:'Карта остановок',exact:true}).click();
  expect(new URL(await page.locator('#map-frame').getAttribute('src')).searchParams.has('saddr')).toBe(false);
});
test('hotel confirmations stay in bookings and required tickets stay in the daily program',async({page,site})=>{
  await open(page,site);await nav(page,'places');await expect(page.locator('.place-priority')).toHaveCount(0);
  await nav(page,'lodging');
  await expect(page.locator('.lodging-card')).toHaveCount(4);
  await expect(page.locator('#workspace')).not.toContainText(/Нужна бронь|плановы[йе] вариант/i);
  await page.getByRole('link',{name:'Брони и решения',exact:true}).click();
  await expect(page.locator('#workspace .menu-row').filter({hasText:'Бронь не подтверждена'})).toHaveCount(4);
  await nav(page,'itinerary');await selectDay(page,'2027-05-11');
  await expect(page.locator('.booking-required').filter({hasText:'Билет'}).first()).toBeVisible();
});
test('Hakone defaults to rest and offers the museum as an alternative',async({page,site})=>{
  await open(page,site);await nav(page,'itinerary');await selectDay(page,'2027-05-17');
  await expect(page.getByLabel('Вариант дня',{exact:true})).toHaveValue('base');
  await expect(page.locator('.day-description')).toContainText('День у горячих источников');
  await page.getByLabel('Вариант дня',{exact:true}).selectOption('museum');
  await expect(page.locator('.program-blocks')).toContainText('Hakone Open-Air Museum');
});

for(const width of [360,390,430])test('reference and daily map fit both themes at '+width,async({page,site})=>{
  await page.setViewportSize({width,height:844});await open(page,site);
  for(const dark of [false,true]){
    if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)await toggleTheme(page);
    for(const view of ['reference','lodging','places','guide']){
      await nav(page,view);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await nav(page,'itinerary');await openDayMap(page);
    await page.getByRole('button',{name:'Карта города',exact:true}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
  }
});
