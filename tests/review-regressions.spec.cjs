const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const test=base.extend({site:async({},use)=>{const s=await startPwaServer(resolve(__dirname,'../dist'));try{await use(s);}finally{await s.close();}}});
async function open(page,site,hash){await page.goto(site.url+hash,{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');}

test('deep guide links reveal their target after another chapter was visited',async({page,site})=>{
  await open(page,site,'#guide/route');
  await page.locator('[data-nav="reference"]').click();
  await page.locator('#workspace a[href="#guide/money-insurance"]').click();
  await expect(page.locator('#money-insurance')).toHaveAttribute('open','');
  await expect(page.locator('#money-insurance').getByText(/050-3816-2787/)).toBeVisible();
  await page.locator('#money-insurance>summary').click();
  await page.locator('[data-nav="reference"]').click();
  await page.locator('#workspace a[href="#guide/money-insurance"]').click();
  await expect(page.locator('#money-insurance')).toHaveAttribute('open','');
});

test('browser back restores the variant encoded by a dated route',async({page,site})=>{
  for(const hash of ['#day/2027-05-14','#itinerary/all/2027-05-14']){
    await open(page,site,hash);
    await expect(page.getByLabel('Вариант дня',{exact:true})).toHaveValue('tokyo');
    await page.getByLabel('Вариант дня',{exact:true}).selectOption('nikko_yumoto');
    await expect(page).toHaveURL(/nikko_yumoto$/);
    await page.goBack();
    await expect(page.getByLabel('Вариант дня',{exact:true})).toHaveValue('tokyo');
  }
});

test('changing route city leaves its filter open and focused',async({page,site})=>{
  await open(page,site,'#day/2027-05-10');
  await page.locator('.route-filter>summary').click();
  await page.getByLabel('Город маршрута',{exact:true}).selectOption('Kyoto');
  await expect(page.locator('.route-filter')).toHaveAttribute('open','');
  await expect(page.getByLabel('Город маршрута',{exact:true})).toBeFocused();
});

test('matched optional food stops keep their type and optional text',async({page,site})=>{
  await open(page,site,'#day/2027-05-21');
  await page.locator('#itinerary-map').getByRole('button',{name:/Nakatanidou/}).click();
  const selected=page.locator('#itinerary-map .dm-selected').filter({hasText:'Nakatanidou'});
  await expect(selected).toContainText('по желанию');
  await expect(selected).toContainText('перекус');
  await expect(selected).toContainText('Tabelog 3.72');
});

test('important mobile targets are at least 44 pixels high',async({page,site})=>{
  await open(page,site,'#places');
  for(const target of [page.locator('.place-title').first(),page.locator('.rating').first(),page.locator('.place-filters>summary')]){
    expect(await target.evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  }
  await page.locator('[data-nav="itinerary"]').click();
  expect(await page.locator('.day-picker .text-link').evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
});

test('keyboard focus stays above the fixed mobile navigation',async({page,site})=>{
  await page.setViewportSize({width:430,height:932});
  await open(page,site,'#day/2027-05-10');
  await page.getByRole('button',{name:'Программа',exact:true}).click();
  let reached=false;
  for(let i=0;i<80;i++){
    await page.keyboard.press('Tab');
    reached=await page.locator('.route-filter>summary').evaluate(node=>node===document.activeElement);
    if(reached)break;
  }
  expect(reached).toBe(true);
  await expect.poll(()=>page.evaluate(()=>document.activeElement.getBoundingClientRect().bottom<=document.getElementById('primary-nav').getBoundingClientRect().top-2)).toBe(true);
});

test('selected day title can wrap independently from the compact date selector',async({page,site})=>{
  await page.setViewportSize({width:360,height:800});
  await open(page,site,'#day/2027-05-13');
  const heading=page.locator('.itinerary-title');
  await expect(heading).toHaveText('Мэйдзи и энергия Сибуи');
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
});

test('date arrows keep the current mode, ticket deadline and city boundaries', async({page,site})=>{
  await open(page,site,'#day/2027-05-10');
  await page.getByRole('button',{name:'Программа',exact:true}).click();
  await page.getByLabel('Следующий день').click();
  await expect(page.locator('.itinerary-title')).toHaveText('День в Disneyland');
  await expect(page.locator('.departure')).toBeVisible();
  await expect(page.locator('.departure')).toContainText('06:35');
  await page.getByLabel('Предыдущий день').click();
  await expect(page.locator('.day-detail')).toBeVisible();
  await page.locator('.route-filter summary').click();
  await page.getByLabel('Город маршрута',{exact:true}).selectOption('Hakone');
  await expect(page.getByLabel('Предыдущий день')).toBeDisabled();
  await page.getByLabel('Следующий день').click();
  await expect(page.getByLabel('Следующий день')).toBeDisabled();
});

test('the desktop stop list and pins select the same place',async({page,site})=>{
  await page.setViewportSize({width:1280,height:900});
  await open(page,site,'#day/2027-05-10');
  const stop=page.locator('.map-index button').filter({hasText:'Namiki Yabusoba'});
  await stop.click();
  await expect(page.locator('.dm-selected')).toContainText('Tabelog 3.66');
  await expect(page.locator('.dm-pin[aria-pressed=true]')).toHaveAccessibleName(/Namiki/);
  await page.locator('.dm-pin.dm-type-hotel').click();
  await expect(stop).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('.dm-selected')).toContainText('выход B1');
});

test('hotel links open the corresponding offline Japanese address',async({page,context,site})=>{
  await open(page,site,'#day/2027-05-10');
  await context.setOffline(true);
  await page.locator('.dm-selected').getByRole('link',{name:'Жильё'}).click();
  await expect(page.locator('#hotel-0 [lang=ja]')).toBeVisible();
  await expect(page.locator('#hotel-0 [lang=ja]')).toContainText('東京都江東区白河');
  await expect(page.locator('.stay-cost[open]')).toHaveCount(1);
});

test('the mobile map keeps the selected stop above the bottom navigation',async({page,site})=>{
  await page.setViewportSize({width:360,height:800});
  await open(page,site,'#day/2027-05-10');
  await page.locator('.dm-pin.dm-type-food').click();
  await expect(page.locator('.dm-selected')).toContainText('Namiki');
  await expect.poll(()=>page.evaluate(()=>document.querySelector('.dm-selected').getBoundingClientRect().bottom<=document.querySelector('#primary-nav').getBoundingClientRect().top)).toBe(true);
});
