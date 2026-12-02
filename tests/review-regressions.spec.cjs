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
  await open(page,site,'#day/2027-05-14');
  const heading=page.locator('.itinerary-title');
  await expect(heading).toHaveText('Токио или горный Никко');
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
});
