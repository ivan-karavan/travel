const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const test=base.extend({site:async({},use)=>{const s=await startPwaServer(resolve(__dirname,'../dist'));try{await use(s);}finally{await s.close();}}});
async function open(page,site,hash=''){await page.goto(site.url+hash,{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');}

test('opening the trip gives a usable map with four visible primary destinations',async({page,site})=>{
  await open(page,site);
  await expect(page.locator('.program-blocks')).toBeVisible();
  await page.getByRole('button',{name:'Карта',exact:true}).click();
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
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  const pin=page.locator('#itinerary-map').getByRole('button',{name:/Namiki Yabusoba/});
  await pin.click();
  const selected=page.locator('#itinerary-map .dm-selected').filter({hasText:'Namiki Yabusoba'});
  await selected.getByRole('button',{name:'О месте'}).click();
  await expect(selected.getByRole('link',{name:'Tabelog 3.66',exact:true})).toBeVisible();
  await expect(selected).toContainText('Tabelog 3.66');
  await expect(selected).toContainText('1,000–2,300');
  const details=selected.getByRole('button',{name:'Подробнее',exact:true});
  await details.click();
  await expect(page.locator('#place-dialog')).toContainText('並木藪蕎麦');
  await expect(page.locator('#place-dialog')).toContainText('Ср и чт закрыто');
  await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
  await expect(pin).toHaveAttribute('aria-pressed','true');
  await expect(details).toBeFocused();
  await selected.locator('.meal-choices summary').click();
  await expect(selected.locator('.meal-choices button')).toHaveCount(4);
  await selected.getByRole('button',{name:/Yoroiya/}).click();
  await expect(page.locator('#place-dialog-title')).toContainText('Yoroiya');
});

test('Arashiyama keeps both tofu branches separate on the map',async({page,site})=>{
  await open(page,site,'#day/2027-05-20');
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await page.locator('#itinerary-map .dm-pin.dm-type-food').click();
  const card=page.locator('#itinerary-map .dm-selected');
  await card.getByRole('button',{name:'О месте'}).click();
  await expect(card.locator('.map-card-note')).toContainText('Северный филиал');
  await card.locator('.meal-choices summary').click();
  await card.getByRole('button',{name:/Saga Tofu Ine Honten/}).click();
  await expect(page.locator('#place-dialog')).toContainText('Tsukurimichicho 19');
});

test('day variant and view survive moving through the primary navigation',async({page,site})=>{
  await open(page,site,'#day/2027-05-14');
  await page.getByLabel('Вариант дня',{exact:true}).selectOption('nikko_yumoto');
  await page.getByRole('button',{name:'Программа',exact:true}).click();
  await page.locator('[data-nav="places"]').click();
  await page.locator('[data-nav="itinerary"]').click();
  await expect(page.locator('#date-2027-05-14')).toHaveAttribute('aria-current','date');
  await expect(page.getByLabel('Вариант дня',{exact:true})).toHaveValue('nikko_yumoto');
  await expect(page.locator('.program-blocks')).toBeVisible();
});

test('all places remain reachable and filters survive section switches',async({page,site})=>{
  await open(page,site,'#places');
  await page.getByText('Фильтры и сортировка',{exact:true}).click();
  await page.getByLabel('Город еды',{exact:true}).selectOption('all');
  await expect(page.locator('.place-card')).toHaveCount(require('../maps/japan-food-places.json').places.length);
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
  await expect(page.locator('.lodging-card').first().getByText(/Оплата в отеле, отмена до 7 мая/)).toBeVisible();
  await page.locator('[data-nav="reference"]').click();
  await page.getByRole('link',{name:/^Разговорник/}).click();
  await expect(page.locator('#workspace')).toContainText('すみません');
  await page.locator('[data-nav="reference"]').click();
  await page.getByRole('link',{name:'Транспорт и аэропорты'}).click();
  await expect(page.locator('#transport')).toBeVisible();
  await expect(page.locator('#guide-selector')).toHaveCount(0);
});

test('hotel links carry the exact stay dates and both guests',async({page,site})=>{
  await open(page,site,'#lodging');
  const offers=page.getByRole('link',{name:'Тарифы на даты'});
  await expect(offers).toHaveCount(4);
  const dates=['09','16','18','22','23'];
  for(let i=0;i<4;i++){
    const url=new URL(await offers.nth(i).getAttribute('href'));
    expect(url.searchParams.get('checkin')).toBe('2027-05-'+dates[i]);
    expect(url.searchParams.get('checkout')).toBe('2027-05-'+dates[i+1]);
    expect(url.searchParams.get('group_adults')).toBe('2');
  }
});

test('budget scenarios work offline and leave the itinerary estimate intact',async({page,context,site})=>{
  await open(page,site,'#estimate');
  await context.setOffline(true);
  const openCalc=page.getByRole('button',{name:'Рассчитать свой вариант'});
  await openCalc.click();
  const result=page.locator('dialog output');
  await expect(result).toContainText('595 089 ₽');
  await page.getByLabel('Курс за ¥100').fill('57');
  await expect(result).toContainText('606 451 ₽');
  await page.getByLabel('Включить Никко').check();
  await expect(result).toContainText('617 395 ₽');
  await page.getByLabel('Перелёт за двоих').fill('');
  await expect(result).toContainText('Заполните');
  await page.keyboard.press('Escape');
  await expect(page.locator('#budget-total')).toHaveText('595 089 ₽');
  await openCalc.click();
  await expect(result).toContainText('595 089 ₽');
});
