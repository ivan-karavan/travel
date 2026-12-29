const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../assets/planner-core.js');
const places=require('../maps/japan-food-places.json').places;
test('only explicit travel prices use the estimate rate, with Russian and Japanese formatting',()=>{
  for(const price of ['¥1500','1 500 иен','￥１，５００','1500 JPY','1\u202f500 йен']){
    assert.deepEqual(core.convertTripPrice(price,.55),{amount:1500,converted:825,yen:true});
  }
  assert.deepEqual(core.convertTripPrice('825 ₽',.55),{amount:825,converted:1500,yen:false});
  assert.equal(core.convertTripPrice('1 200,50 руб.',.5).converted,2401);
  assert.equal(core.convertTripPrice('¥1,000,000',.6).converted,600000);
  for(const value of ['19.05','12:00','119','100 рублей за двоих','-1 ₽','¥100 ₽','¥1,000,1,1','1e9 ₽','1'.repeat(500)+' ₽']){
    assert.equal(core.convertTripPrice(value,.55),undefined,value);
  }
});
test('a meal pin opens the intended branch among the nearby options',()=>{
  const {days}=require('../maps/japan-day-schedule.json');
  for(const day of days)for(const variant of day.variants)for(const block of variant.blocks){
    const point=variant.map_points[block.point];
    if(block.kind!=='meal'||point.kind!=='food')continue;
    const place=core.matchPlace(point,places);
    assert.ok(block.place_ids.includes(place?.id),point.name);
    const exact=places.find(p=>p.name===point.name);
    if(exact)assert.equal(place.id,exact.id);
  }
});
test('food markers resolve an unambiguous shortened name without inventing a rating',()=>{
  assert.equal(core.matchPlace({name:'Sakura Tei',kind:'food'},places)?.id,'harajuku_sakura_tei');
  assert.equal(core.matchPlace({name:'Sakura Tei',kind:'garden'},places),undefined);
  assert.equal(core.matchPlace({name:'Обед',kind:'food'},places),undefined);
  assert.equal(core.matchPlace({name:'Cafe',kind:'food'},[{id:'a',name:'Cafe Tokyo'},{id:'b',name:'Cafe Kyoto'}]),undefined);
});
test('localized food pin titles resolve using unambiguous original map queries',()=>{
  for(const [name,query,id] of [
    ['Benkei в Асакусе','Ramen Benkei Asakusa Honten Asakusa Tokyo','benkei_asakusa_honten'],
    ['Dekitateya в KITTE','Dekitateya KITTE Marunouchi Tokyo','dekitateya_kitte_marunouchi'],
    ['Katsukura у Сандзё','Katsukura Tonkatsu Sanjo Main Store Kyoto','katsukura_sanjo_honten'],
    ['FamilyMart Намбанакa','ファミリーマート 難波中一丁目店 大阪市浪速区難波中1-15-21','familymart_nambanaka_1chome']
  ])assert.equal(core.matchPlace({name,query,kind:'food'},places)?.id,id);
});
