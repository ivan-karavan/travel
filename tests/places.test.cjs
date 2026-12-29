const { test } = require('node:test');
const assert = require('node:assert/strict');
const { filterPlaces } = require('../assets/planner-core.js');
const foodGuide = require('../assets/food-guide.js');
const { places } = require('../maps/japan-food-places.json');
const { dishes } = require('../maps/japan-food-guide.json');
const { sights } = require('../maps/japan-reference.json');
const { days } = require('../maps/japan-day-schedule.json');

test('every food stop has a district and searchable Russian and Japanese menu cues', () => {
  for (const place of places) {
    assert.ok(place.area && place.specialty && place.menu_ja, place.id);
    assert.match(place.menu_ja, /[一-龯ぁ-ヿ]/u, place.id);
    assert.ok(place.official_url || place.tabelog_url, place.id);
    assert.ok(place.illustration || dishes.some(dish => dish.place_ids.includes(place.id)), place.id);
  }
  assert.deepEqual(filterPlaces(places, {query:'цукэмэн Синдзюку'}).map(p=>p.id), ['fuunji_shinjuku_honten']);
  assert.deepEqual(filterPlaces(places, {query:'Цукидзи 親子丼'}).map(p=>p.id), ['toritoh_bunten']);
  assert.deepEqual(filterPlaces(places, {query:'с говядиной', area:'Тодай-дзи'}).map(p=>p.id), ['yamato_ramen']);
});

test('short guide labels identify one branch and preserve the original map destination', () => {
  const labels = new Set();
  for (const place of places) {
    const label = place.guide_name || place.name;
    assert.ok(place.name.includes(label), place.id);
    assert.ok(!labels.has(label), label);
    labels.add(label);
  }
  assert.equal(new Set(places.map(place => place.google_maps_url)).size, places.length);
});

test('all food thumbnails reuse one self-contained image per dish, even outside the guide', () => {
  const keys = places.map(p => p.illustration || dishes.find(d => d.place_ids.includes(p.id)).id);
  const images = keys.map(key => foodGuide.thumbnail(key));
  assert.equal(new Set(images).size, new Set(keys).size);
  for (const image of images) {
    assert.match(image, /^data:image\/svg\+xml,/);
    assert.match(decodeURIComponent(image.split(',')[1]), /<svg.*<\/svg>/s);
  }
  assert.throws(() => foodGuide.thumbnail('constructor'), /illustration/);
});

test('the sight catalogue covers every local photo once and keeps extras outside the route', () => {
  const planned = new Map();
  for (const day of days) for (const plan of day.variants) for (const block of plan.blocks) {
    for (const id of block.sights || []) {
      const city = day.date === '2027-05-11' ? 'disneyland' : plan.city || day.city;
      planned.set(id, city);
    }
  }
  for (const [id, sight] of Object.entries(sights)) {
    if (sight.photo_of) {
      assert.ok(sights[sight.photo_of] && !sights[sight.photo_of].photo_of, id);
      assert.equal(planned.get(id), planned.get(sight.photo_of), id);
      continue;
    }
    assert.ok(sight.city && sight.area && sight.category && sight.name_ja, id);
    if (planned.has(id)) assert.equal(sight.city.toLowerCase(), planned.get(id), id);
  }
  assert.equal(sights.kiyosteps.photo_of, 'kiyosumi');
  assert.equal(sights.kinkakuji.city, 'Kyoto');
  assert.equal(planned.has('kinkakuji'), false);
  const search = query => filterPlaces(Object.values(sights), {query, area:'Асакуса'}).map(s=>s.name);
  assert.deepEqual(search('浅草寺'), ['Ворота Каминаримон', 'Сэнсо-дзи']);
  assert.deepEqual(search('雷門'), ['Ворота Каминаримон']);
});

test('date, area and dish filters intersect without matching alternatives on the wrong day', () => {
  const rows = [
    {id:'one', area:'Уэно', dates:['2027-05-14'], dishes:['soba','udon']},
    {id:'two', area:'Асакуса', dates:['2027-05-10','2027-05-14'], dishes:['soba']},
    {id:'three', area:'Уэно', dates:[], dishes:['udon']},
    {id:'four', area:'Уэно', dates:['2027-05-14'], dishes:['ramen']}
  ];
  const ids = filters => filterPlaces(rows, filters).map(item=>item.id);
  assert.deepEqual(ids({area:'Уэно', date:'2027-05-14', dish:'soba'}), ['one']);
  assert.deepEqual(ids({date:'2027-05-10'}), ['two']);
  assert.deepEqual(ids({date:'planned'}), ['one','two','four']);
  assert.deepEqual(ids({date:'extra'}), ['three']);
});

test('budget limits use the whole per-person range, never a snack, supplement or an unknown price', () => {
  const rows = [
    {id:'range', per_person_jpy:[900,1600]},
    {id:'snack', budget_jpy_text:'¥140 за штуку'},
    {id:'fixed', per_person_jpy:[1000]},
    {id:'unknown', budget_jpy_text:'По меню'},
    {id:'cheaper', per_person_jpy:[850,950]}
  ];
  assert.deepEqual(filterPlaces(rows,{budget:'1000',sort:'price'}).map(item=>item.id), ['cheaper','fixed']);
  assert.deepEqual(filterPlaces(rows,{sort:'price'}).map(item=>item.id), ['cheaper','fixed','range','snack','unknown']);
  for (const p of places.filter(p=>p.per_person_jpy)) {
    const values = p.per_person_jpy;
    assert.ok(values.length === 1 || (values.length === 2 && values[0] < values[1]), p.id);
    for (const value of values) {
      assert.ok(Number.isInteger(value) && value > 0, p.id);
      assert.ok(p.budget_jpy_text.replace(/[\s,]/g,'').includes(String(value)), p.id);
    }
  }
  const cheap = filterPlaces(places,{budget:'1000'}).map(p=>p.id);
  assert.ok(cheap.includes('misojyu_asakusa_honten'));
  assert.ok(!cheap.includes('sushizanmai_asakusa_kaminarimon'));
  assert.ok(!cheap.includes('nakatanidou'));
  assert.ok(!cheap.includes('tonkatsu_yamabe_okachimachi'));
});
