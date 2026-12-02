const {nav,toggleTheme,checked}=require('./helpers/navigation.cjs');
const {test:base,expect}=require('@playwright/test');
const {resolve}=require('node:path');
const {startPwaServer}=require('./helpers/pwa-server.cjs');
const data=require('../maps/japan-food-guide.json');
const test=base.extend({site:async({},use)=>{const s=await startPwaServer(resolve(__dirname,'../dist'));try{await use(s);}finally{await s.close();}}});
async function open(page,site){await page.goto(site.url+'#reference/food',{waitUntil:'domcontentloaded'});await expect(page.locator('#pwa-status')).toHaveText('План сохранён офлайн');}
test('food reference opens with twenty local illustrations',async({page,site})=>{
  await open(page,site);expect(await page.locator('.fg-card').count()).toBe(20);
  await expect(page.locator('.fg-card svg[role="img"]')).toHaveCount(20);
  await expect(page.locator('#section-detail')).toHaveText('Еда Японии');
});
test('encoded reference links resolve to the same food section',async({page,site})=>{
  await page.goto(site.url+'#reference/%66ood',{waitUntil:'domcontentloaded'});
  await expect(page.locator('.fg-card')).toHaveCount(20);
  await expect(page.locator('#section-detail')).toHaveText('Еда Японии');
});
for(const width of [360,390,430])test('food categories fit both themes at '+width,async({page,site})=>{
  await page.setViewportSize({width,height:844});await open(page,site);
  for(const dark of [false,true]){
    if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)await toggleTheme(page);
    for(const category of [{id:'all',label:'Все блюда'},...data.categories]){
      await page.getByRole('button',{name:category.label,exact:true}).click();
      await expect(page.locator('.fg-card:visible')).toHaveCount(category.id==='all'?20:data.dishes.filter(d=>d.category===category.id).length);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
test('dish search and route place details work offline without losing filters',async({page,context,site})=>{
  await open(page,site);await context.setOffline(true);
  await page.getByRole('button',{name:'Лапша',exact:true}).click();
  await page.getByRole('searchbox',{name:'Найти блюдо',exact:true}).fill('ramen');
  await expect(page.locator('.fg-card:visible')).toHaveCount(1);
  await page.locator('.fg-card:visible .fg-full>summary').click();await page.locator('.fg-card:visible [data-place]').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();await expect(page.locator('#place-dialog-title')).toContainText('Benkei');
  await page.getByRole('button',{name:'Закрыть подробности',exact:true}).click();
  await expect(page.getByRole('searchbox',{name:'Найти блюдо',exact:true})).toHaveValue('ramen');
  await expect(page.locator('.fg-card:visible')).toHaveCount(1);
  await page.getByRole('searchbox',{name:'Найти блюдо',exact:true}).fill('несуществующее');
  await expect(page.locator('.fg-empty')).toBeVisible();await page.getByRole('button',{name:'Сбросить поиск',exact:true}).click();
  await expect(page.locator('.fg-card:visible')).toHaveCount(20);
  await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('.fg-card')).toHaveCount(20);
});
