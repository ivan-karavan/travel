const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const test=base.extend({site:async({},use)=>{const s=await startPwaServer(resolve(__dirname,'../dist'));try{await use(s);}finally{await s.close();}}});
async function open(page,site,hash=''){await page.goto(site.url+hash,{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');}

test('opening the trip gives a usable map with four visible primary destinations',async({page,site})=>{
  await open(page,site);
  await expect(page.locator('#itinerary-map .dm-map').first()).toBeVisible();
  await expect(page.locator('#primary-nav a:visible')).toHaveCount(4);
  await expect(page.locator('#theme-toggle')).toBeHidden();
  await page.locator('[data-nav="overview"]').click();
  await page.getByRole('link',{name:/^Офлайн и настройки/}).click();
  await expect(page.locator('#theme-toggle')).toBeVisible();
  await expect(page.locator('#install-app')).toBeVisible();
});

test('food pin shows its own rating and returns from details to the same selection',async({page,site})=>{
  await open(page,site,'#day/2027-05-10');
  const pin=page.locator('#itinerary-map [data-dm-point="5"]');
  await pin.click();
  const selected=page.locator('#itinerary-map .dm-selected').filter({hasText:'Sakura Tei'});
  await expect(selected).toContainText('Tabelog 3.36');
  await expect(selected).toContainText('1,500');
  const details=selected.getByRole('button',{name:'Подробнее',exact:true});
  await details.click();
  await expect(page.locator('#place-dialog')).toContainText('原宿 さくら亭');
  await expect(page.locator('#place-dialog')).toContainText('11:00–23:00');
  await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
  await expect(pin).toHaveAttribute('aria-pressed','true');
  await expect(details).toBeFocused();
});

test('day variant and view survive moving through the primary navigation',async({page,site})=>{
  await open(page,site,'#day/2027-05-14');
  await page.getByLabel('Вариант дня',{exact:true}).selectOption('nikko_yumoto');
  await page.getByRole('button',{name:'Программа',exact:true}).click();
  await page.locator('[data-nav="places"]').click();
  await page.locator('[data-nav="itinerary"]').click();
  await expect(page.getByLabel('День поездки',{exact:true})).toHaveValue('2027-05-14');
  await expect(page.getByLabel('Вариант дня',{exact:true})).toHaveValue('nikko_yumoto');
  await expect(page.locator('.program-blocks')).toBeVisible();
});

test('all places remain reachable and filters survive section switches',async({page,site})=>{
  await open(page,site,'#places');
  await page.getByText('Фильтры и сортировка',{exact:true}).click();
  await page.getByLabel('Город еды',{exact:true}).selectOption('all');
  await expect(page.locator('.place-card')).toHaveCount(43);
  await page.getByLabel('Найти место',{exact:true}).fill('MISOJYU');
  await expect(page.locator('.place-card')).toHaveCount(1);
  await expect(page.locator('.place-card')).toContainText('Tabelog 3.48');
  await expect(page.locator('.place-card').getByText(/Утренний сет подают до 10:00/)).toBeVisible();
  await page.locator('[data-nav="reference"]').click();
  await page.locator('[data-nav="places"]').click();
  await expect(page.getByLabel('Найти место',{exact:true})).toHaveValue('MISOJYU');
  await expect(page.locator('.place-card')).toHaveCount(1);
});

test('payment and cancellation stay visible and both reference systems stay reachable',async({page,site})=>{
  await open(page,site,'#lodging');
  await expect(page.locator('.lodging-card').first().getByText(/оплата с 6 мая/)).toBeVisible();
  await page.locator('[data-nav="reference"]').click();
  await page.getByRole('link',{name:/^Разговорник/}).click();
  await expect(page.locator('#workspace')).toContainText('すみません');
  await page.locator('[data-nav="reference"]').click();
  await page.getByRole('link',{name:/^Весь подробный план/}).click();
  await expect(page.getByLabel('Раздел справочника',{exact:true})).toBeVisible();
});
