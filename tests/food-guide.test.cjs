const {test}=require('node:test');
const assert=require('node:assert/strict');
test('every dish has a distinct offline illustration and real route places',()=>{
  const guide=require('../assets/food-guide.js'),data=require('../maps/japan-food-guide.json');
  const places=require('../maps/japan-food-places.json').places;
  const drawings=new Set();
  assert.equal(data.dishes.length,20);
  for(const dish of data.dishes){
    assert.ok(data.categories.some(category=>category.id===dish.category),dish.id);
    assert.ok(dish.ingredients.length>=3&&dish.eat&&dish.ja&&dish.romaji&&dish.gloss,dish.id);
    assert.ok(dish.sources.length>0&&dish.place_ids.length>0,dish.id);
    for(const id of dish.place_ids)assert.ok(places.some(place=>place.id===id),id);
    const svg=guide.illustration(dish.id,dish.name);
    assert.match(svg,/^<svg/);assert.match(svg,/role="img"/);assert.ok(svg.length>400,dish.id);
    drawings.add(svg.replace(/aria-label="[^"]*"/g,'').replace(/<title>.*?<\/title>/g,''));
  }
  assert.equal(drawings.size,data.dishes.length);
});
test('food search combines categories with Russian, Japanese and unaccented romaji',()=>{
  const guide=require('../assets/food-guide.js'),data=require('../maps/japan-food-guide.json');
  assert.equal(guide.filterDishes(data.dishes,{query:'ramen'}).some(dish=>dish.id==='ramen'),true);
  assert.equal(guide.filterDishes(data.dishes,{query:'ラーメン'}).some(dish=>dish.id==='ramen'),true);
  assert.equal(guide.filterDishes(data.dishes,{query:'tempura'}).some(dish=>dish.id==='tempura'),true);
  assert.deepEqual(guide.filterDishes(data.dishes,{category:'sweets',query:'рамэн'}),[]);
  assert.equal(guide.filterDishes(data.dishes,{category:'noodles'}).length,4);
});
test('dish rendering escapes content and only links existing places',()=>{
  const guide=require('../assets/food-guide.js');
  const data={categories:[{id:'noodles',label:'Лапша'}],sources:[],dishes:[{id:'ramen',name:'<script>bad</script>',ja:'ラーメン',romaji:'Rāmen',category:'noodles',summary:'x & y',ingredients:['x','y','z'],eat:'test',place_ids:['real','missing'],sources:[]}]};
  const html=guide.render(data,[{id:'real',name:'Benkei',city:'Tokyo'}]);
  assert.equal(html.includes('<script>bad</script>'),false);assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;'));
  assert.ok(html.includes('data-place="real"'));assert.equal(html.includes('data-place="missing"'),false);
});
test('reference section titles reject inherited object properties',()=>{
  const {readFileSync}=require('node:fs');const {runInNewContext}=require('node:vm');
  const sandbox={window:{}};runInNewContext(readFileSync(require.resolve('../assets/travel-guide.js'),'utf8'),sandbox);
  assert.equal(sandbox.window.TravelGuide.sectionLabel('constructor'),'Районы Токио');
  assert.equal(sandbox.window.TravelGuide.sectionLabel('food'),'Еда Японии');
});
