const {expect}=require('@playwright/test');

async function nav(page,key){
  const primary=['lodging','estimate','tasks','settings'].includes(key)?'overview':key==='guide'?'reference':key;
  await page.locator('#primary-nav [data-nav="'+primary+'"]').click();
  if(['lodging','estimate','tasks','settings'].includes(key))await page.locator('#workspace a[href="#'+key+'"]').click();
  if(key==='guide')await page.locator('#workspace a[href="#guide/transport"]').click();
  if(key==='reference')await page.locator('#workspace a[href="#reference/tokyo"]').click();
  if(key==='itinerary')await page.getByRole('button',{name:'Программа',exact:true}).click();
  if(key==='places'){
    const filters=page.locator('.place-filters');
    if(!await filters.evaluate(node=>node.open))await filters.locator('summary').click();
    await page.getByLabel('Город еды',{exact:true}).selectOption('all');
  }
  if(key==='tasks')await page.locator('[data-task-filter="all"]').click();
}
async function toggleTheme(page,dark){
  if(dark!==undefined&&(await page.locator('html').getAttribute('data-theme')==='dark')===dark)return;
  const url=page.url();
  await nav(page,'settings');
  await page.locator('#theme-toggle').click();
  await page.goto(url,{waitUntil:'domcontentloaded'});
}
async function checked(page,name){
  await page.locator('[data-task-filter="all"]').click();
  await expect(page.getByRole('checkbox',{name,exact:true})).toBeChecked();
}
async function openDayMap(page){
  await page.getByRole('button',{name:'Карта',exact:true}).click();
  await page.getByRole('button',{name:'На весь экран',exact:true}).click();
  await expect(page.locator('#itinerary-map[data-expanded]')).toBeVisible();
}
async function selectDay(page,date){
  const choice=page.locator('#date-'+date);
  await choice.click();
  await expect(choice).toHaveAttribute('aria-current','date');
}
module.exports={nav,toggleTheme,checked,openDayMap,selectDay};
