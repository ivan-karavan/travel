const {selectDay}=require('./helpers/navigation.cjs');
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
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await page.locator('#itinerary-map').getByRole('button',{name:/Nakatanidou/}).click();
  const selected=page.locator('#itinerary-map .dm-selected').filter({hasText:'Nakatanidou'});
  await selected.getByRole('button',{name:'О месте'}).click();
  await expect(selected.locator('.map-card-body')).toBeVisible();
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
  await expect(heading).toHaveText('Мэйдзи и Сибуя');
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
});

test('date ribbon keeps the current mode, ticket deadline and city boundaries', async({page,site})=>{
  await open(page,site,'#day/2027-05-10');
  await page.getByRole('button',{name:'Программа',exact:true}).click();
  await selectDay(page,'2027-05-11');
  await expect(page.locator('.itinerary-title')).toHaveText('День в Disneyland');
  await expect(page.locator('.program-block time').first()).toBeVisible();
  await expect(page.locator('.program-block time').first()).toContainText('06:35');
  await selectDay(page,'2027-05-10');
  await expect(page.locator('.day-detail')).toBeVisible();
  await page.locator('.route-filter summary').click();
  await page.getByLabel('Город маршрута',{exact:true}).selectOption('Hakone');
  await expect(page.locator('.day-ribbon a')).toHaveCount(2);
  await selectDay(page,'2027-05-17');
  await expect(page.locator('.itinerary-title')).toHaveText('День в Хаконэ');
});

test('the desktop stop list and pins select the same place',async({page,site})=>{
  await page.setViewportSize({width:1280,height:900});
  await open(page,site,'#day/2027-05-10');
  await page.getByRole('button',{name:'Карта',exact:true}).click();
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
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await page.getByRole('button',{name:'О месте'}).click();
  await page.locator('.dm-selected').getByRole('link',{name:'Жильё'}).click();
  await expect(page.locator('#hotel-0 [lang=ja]')).toBeVisible();
  await expect(page.locator('#hotel-0 [lang=ja]')).toContainText('東京都江東区白河');
  await expect(page.locator('.stay-cost[open]')).toHaveCount(1);
});

test('the mobile map keeps the selected stop above the bottom navigation',async({page,site})=>{
  await page.setViewportSize({width:360,height:800});
  await open(page,site,'#day/2027-05-10');
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await page.locator('.dm-pin.dm-type-food').click();
  await expect(page.locator('.dm-selected')).toContainText('Namiki');
  await expect.poll(()=>page.evaluate(()=>document.querySelector('.dm-selected').getBoundingClientRect().bottom<=document.querySelector('#primary-nav').getBoundingClientRect().top)).toBe(true);
});

test('guide topics use a single back path and the itinerary has one home',async({page,site})=>{
  await open(page,site,'#reference');
  const menu=page.locator('.topic-list');
  await expect(menu.locator('a[href*="route"],a[href="#days"]')).toHaveCount(0);
  for(const name of ['Разговорник','Районы Токио','Еда Японии','Транспорт и аэропорты','Покупки и tax-free']){
    await menu.getByRole('link',{name,exact:true}).click();
    await expect(page.locator('#current-section')).toHaveText(name);
    await expect(page.locator('#guide-selector,.tg-tabs')).toHaveCount(0);
    await expect(page.locator('#primary-nav [aria-current]')).toHaveText('Гид');
    await page.getByRole('link',{name:'Назад · Гид'}).click();
    await expect(menu).toBeVisible();
  }
  await page.locator('[data-nav=overview]').click();
  await expect(page.locator('#workspace a[href="#days"]')).toHaveCount(0);
  await page.goto(site.url+'#guide/route');
  await expect(page.locator('.days-list .day-row')).toHaveCount(16);
  await expect(page.locator('#primary-nav [aria-current]')).toHaveText('Маршрут');
});

test('Kyoto crowd forecast opens from the guide with the official link',async({page,site})=>{
  await open(page,site,'#guide/activities');
  await page.locator('#disney > summary').click();
  await page.locator('#back-topic').click();
  await page.getByRole('link',{name:'Киото без толпы',exact:true}).click();
  const guide=page.locator('#kyoto-crowds');
  await expect(guide.getByRole('link',{name:/прогноз загруженности/})).toBeVisible();
  await expect(guide.getByRole('link',{name:/прогноз загруженности/})).toHaveAttribute('href','https://global.kyoto.travel/en/comfort/');
  expect(await page.locator('#workspace details[id]:visible').evaluateAll(nodes=>nodes.map(n=>n.id))).toEqual(['kyoto-crowds']);
  await page.locator('#back-topic').click();
  await page.getByRole('link',{name:'Достопримечательности',exact:true}).click();
  await expect(page.locator('#disney')).toHaveAttribute('open','');
  await expect(guide).not.toHaveAttribute('open','');
});

test('opening a standalone topic does not expand it in a fresh chapter',async({page,site})=>{
  await open(page,site,'#guide/money-insurance');
  await expect(page.locator('#money-insurance')).toHaveAttribute('open','');
  await page.locator('#back-topic').click();
  await page.getByRole('link',{name:'Документы, деньги и связь'}).click();
  await expect(page.locator('#workspace #visa')).toBeVisible();
  expect(await page.locator('#workspace details[open]').count()).toBe(0);
});

test('deep links keep sibling guide topics out of the selected screen',async({page,site})=>{
  await page.setViewportSize({width:1280,height:800});
  await open(page,site,'#reference');
  for(const [target, section, sibling] of [
    ['money-insurance','money-insurance','visa'],['visa','visa','money-insurance'],
    ['transport-flights','transport-flights','transport-bags'],['disney','disney','kyoto-crowds'],
    ['food-map-import','food-map-import','food-map-points'],['shopping-taxfree','shopping-taxfree','shopping-stores'],
    ['questions','questions','decisions'],['hakone','hakone','chains'],['budget-sensitivity','budget-sensitivity','budget'],
    ['apps-offline','apps','entry-japan'],['sakura','sakura','options']
  ]){
    await page.goto(site.url+'#guide/'+target);
    await expect(page.locator('#workspace #'+section)).toHaveAttribute('open','');
    await expect(page.locator('#workspace #'+target)).toBeVisible();
    expect(await page.locator('#'+sibling).isVisible(),target).toBe(false);
  }
});

test('both route appendices open independently from the day list',async({page,site})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await open(page,site,'#days');
  for(const [id,other] of [['sakura','options'],['options','sakura']]){
    await page.locator('#workspace a[href="#guide/'+id+'"]').click();
    await expect(page.locator('#workspace #'+id)).toBeVisible();
    expect(errors).toEqual([]);
    expect(await page.locator('#'+other).isVisible()).toBe(false);
    await page.locator('#back-topic').click();
    await expect(page.locator('.days-list')).toBeVisible();
  }
});

test('search finds the standalone Kyoto topic directly',async({page,site})=>{
  await open(page,site,'#reference');
  await page.getByRole('button',{name:'Поиск по поездке'}).click();
  await page.locator('#global-query').fill('Киото без толпы');
  const results=page.locator('#search-results a');
  await expect(results.first()).toBeVisible();
  expect(await results.first().getAttribute('href')).toBe('#guide/kyoto-crowds');
  expect(await results.count()).toBe(1);
  await results.first().click();
  await expect(page.locator('#workspace #kyoto-crowds')).toHaveAttribute('open','');
});

test('a stale guide link returns to the guide without the previous chapter heading',async({page,site})=>{
  await open(page,site,'#guide/housing');
  await page.goto(site.url+'#guide/removed-topic');
  await expect(page.locator('.topic-list')).toBeVisible();
  expect(await page.locator('#current-section').textContent()).toBe('Гид');
  await expect(page.locator('#back-topic')).toBeHidden();
  await expect(page.locator('[data-nav=reference]')).toHaveAttribute('aria-current','page');
});

test('names, map stops and the glossary work offline without leaving the selected day',async({page,site,context})=>{
  await open(page,site,'#day/2027-05-12');
  await context.setOffline(true);
  const step=page.locator('.program-block').filter({hasText:'Поздний обед в Синдзюку'});
  await step.locator('.meal-choices summary').click();
  await expect(step.locator('[data-place]')).toHaveCount(3);
  await step.getByRole('button',{name:/Katsukura/}).click();
  await expect(page.locator('dialog[open]')).toContainText('14-й этаж');
  await page.keyboard.press('Escape');
  await step.locator('.term-info').click();
  await expect(page.locator('dialog[open]')).toContainText('Лапшичная');
  await page.keyboard.press('Escape');
  await step.locator('[data-stop]').click();
  await expect(page.locator('.dm-selected').first()).toContainText('Fuunji');
  await page.getByRole('button',{name:'Программа',exact:true}).click();
  await expect(step).toBeVisible();
  await page.locator('[data-nav=reference]').click();
  await page.getByRole('link',{name:'Названия и слова'}).click();
  const search=page.getByLabel('Найти название');
  await search.fill('Киесуми');
  await expect(page.locator('#term-list')).toContainText('Киёсуми-Сиракава');
  await search.fill('Shinjuku');
  await expect(page.locator('#term-list')).toContainText('Район на западе Токио');
});

test('dates, cities and the optional budget keep their meaning',async({page,site})=>{
  await open(page,site,'#days');
  const colors=await page.locator('.day-row').evaluateAll(rows=>Object.fromEntries(rows.map(row=>[row.dataset.city,getComputedStyle(row.querySelector('small')).color])));
  expect(Object.keys(colors)).toEqual(['moscow','tokyo','hakone','kyoto','nara','osaka','kix']);
  expect(new Set(Object.values(colors)).size).toBe(7);
  await page.locator('.day-row[data-city=nara]').click();
  await expect(page.locator('#section-detail')).toContainText('Нара');
  await expect(page.locator('.day-ribbon [aria-current=date]')).toHaveAttribute('data-city','nara');
  await expect(page.locator('[data-day-step]')).toHaveCount(0);
  await page.goto(site.url+'#estimate');
  await page.getByRole('button',{name:'Рассчитать свой вариант'}).click();
  await page.locator('[name=shopping]').fill('150000');
  await expect(page.locator('dialog output')).toContainText('645 089 ₽');
  await expect(page.locator('dialog output')).not.toContainText(/лимит|не хватает/i);
});
