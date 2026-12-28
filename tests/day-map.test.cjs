const {test}=require('node:test');
const assert=require('node:assert/strict');
const dm=require('../assets/day-map.js');
const itinerary=require('../maps/japan-day-schedule.json');
const fixture={cities:[
  {id:'kyoto',name:'Киото',bounds:[135.65,34.9,135.85,35.1],areas:[{name:'Сидзё',lat:35.0,lng:135.76}],features:[],sources:[]},
  {id:'nara',name:'Нара',bounds:[135.75,34.6,135.9,34.75],areas:[{name:'Парк Нара',lat:34.68,lng:135.84}],features:[],sources:[]}
]};
const points=[{name:'Отель',query:'Hotel Kyoto',lat:35,lng:135.76,kind:'hotel'}, {name:'Тодай-дзи',query:'Todaiji Nara',lat:34.689,lng:135.84,kind:'temple'}, {name:'Кинтэцу',query:'Station Nara',lat:34.684,lng:135.827,kind:'station'}, {name:'Отель',query:'Hotel Kyoto',lat:35,lng:135.76,kind:'hotel'}];
test('city panels preserve visit order and every return to the hotel',()=>{
  const dm=require('../assets/day-map.js');const model=dm.buildModel(points,fixture);
  assert.equal(model.panels.length,2);
  assert.equal(model.panels[0].city.id,'nara');
  assert.deepEqual(model.journey.map(leg=>leg.name),['Киото','Нара','Киото']);
  assert.deepEqual(model.panels.flatMap(panel=>panel.stops.map(stop=>stop.index)).sort((a,b)=>a-b),[0,1,2,3]);
  assert.deepEqual(model.panels.find(panel=>panel.city.id==='kyoto').markers[0].numbers,[1,4]);
});
test('city features and stops share the same geographic projection',()=>{
  const dm=require('../assets/day-map.js');const panel=dm.buildModel(points,fixture).panels[0];
  const marker=panel.markers.find(marker=>marker.type==='temple');
  assert.deepEqual(marker.anchor,dm.project(panel.viewport,34.689,135.84));
  for(const marker of panel.markers){assert.ok(marker.anchor.x>=0&&marker.anchor.x<=360);assert.ok(marker.anchor.y>=0&&marker.anchor.y<=420);}
  assert.equal(dm.classify({kind:'station',name:'Аэропорт Кансай',query:'Kansai Airport'}),'airport');
});
test('Nikko lake stops sit beside Chuzenji rather than ten kilometres east',()=>{
  const data=require('../maps/japan-day-schedule.json');
  const stops=data.days.find(day=>day.date==='2027-05-14').variants.find(v=>v.id==='nikko_chuzenji').map_points;
  for(const point of stops.filter(point=>/Тюдзэндзи|Кэгон/.test(point.name))){assert.ok(point.lng>139.48&&point.lng<139.51,point.name);}
});
test('all daily variants have a geographic city base and preserve every visit',()=>{
  const dm=require('../assets/day-map.js');const atlas=require('../maps/japan-city-atlas.json');
  for(const day of require('../maps/japan-day-schedule.json').days)for(const variant of day.variants){
    const model=dm.buildModel(variant.map_points,atlas);
    assert.ok(model.panels.every(panel=>panel.city.id!=='unknown'),day.date+' '+variant.id);
    const indexes=model.panels.flatMap(panel=>panel.stops.map(stop=>stop.index)).sort((a,b)=>a-b);
    assert.deepEqual(indexes,variant.map_points.map((_,i)=>i),day.date+' '+variant.id);
    for(const panel of model.panels){
      assert.ok(panel.city.features.length>0,panel.city.name);
      for(let i=0;i<panel.markers.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(panel.markers[i].position.x-panel.markers[j].position.x,panel.markers[i].position.y-panel.markers[j].position.y)>=50);
    }
  }
});

test('the airport does not compress the Osaka walk and both variants end at the terminal hotel',()=>{
  const dm=require('../assets/day-map.js');
  const atlas=require('../maps/japan-city-atlas.json');
  const day=require('../maps/japan-day-schedule.json').days.find(day=>day.date==='2027-05-22');
  for(const variant of day.variants){
    const model=dm.buildModel(variant.map_points,atlas);
    assert.deepEqual(model.journey.map(leg=>leg.id),['kyoto','osaka','kix']);
    assert.equal(model.panels[0].city.id,'osaka');
    assert.equal(variant.map_points.at(-1).name,'Hotel Nikko Kansai Airport');
  }
});
test('airport-only maps include the surrounding city rather than an empty airport crop',()=>{
  const dm=require('../assets/day-map.js');const atlas=require('../maps/japan-city-atlas.json');
  const point=require('../maps/japan-day-schedule.json').days.find(day=>day.date==='2027-05-23').variants[0].map_points.find(point=>/Пудун/.test(point.name));
  const panel=dm.buildModel([point],atlas).panels[0];
  const visibleAreas=panel.city.areas.filter(area=>{const p=dm.project(panel.viewport,area.lat,area.lng);return p.x>=0&&p.x<=360&&p.y>=0&&p.y<=420;});
  assert.ok(visibleAreas.length>=3);
});
test('pins keep clearance for selection and focus rings on narrow phones',()=>{
  const dm=require('../assets/day-map.js');const atlas=require('../maps/japan-city-atlas.json');
  for(const day of require('../maps/japan-day-schedule.json').days)for(const variant of day.variants)for(const panel of dm.buildModel(variant.map_points,atlas).panels)for(const marker of panel.markers){
    assert.ok(marker.position.x>=32&&marker.position.x<=328);
    assert.ok(marker.position.y>=32&&marker.position.y<=388);
  }
});

test('walking paths follow the street network between visits and never bridge transfers', () => {
  const distance = (a,b) => Math.hypot((a.lat-b.lat)*111195, (a.lng-b.lng)*111195*Math.cos(a.lat*Math.PI/180));
  let count = 0;
  for (const day of itinerary.days) for (const variant of day.variants) {
    const points = variant.map_points;
    const walks = variant.walking_paths || [];
    assert.equal(walks.some(walk=>walk.alternate),Boolean(variant.walk_option));
    for (const route of walks.flatMap(walk=>walk.alternate ? [walk,walk.alternate] : [walk])) {
      count++;
      const line = dm.decodePath(route.geometry);
      assert.ok(line.length > 3 * route.stops.length, route.name);
      assert.ok(distance(points[route.stops[0]],line[0]) < 60, route.name);
      assert.ok(distance(points[route.stops.at(-1)],line.at(-1)) < 60, route.name);
      let total = 0;
      for (let i=1;i<line.length;i++) total+=distance(line[i-1],line[i]);
      assert.ok(Math.abs(total-route.meters)/route.meters < .04, route.name);
      let index=0;
      for (const stop of route.stops) {
        while (index < line.length && distance(points[stop],line[index]) > 60) index++;
        assert.ok(index < line.length, route.name+' · '+points[stop].name);
      }
      for (const {directions} of variant.blocks) {
        if (directions?.from == null) continue;
        assert.ok(!route.stops.includes(directions.from) || !route.stops.includes(directions.to), route.name);
      }
    }
    if (variant.blocks.some(block => block.kind === 'walking') && day.date !== '2027-05-23') {
      assert.ok(variant.walking_paths?.length, day.date + ' · ' + variant.id);
    }
  }
  assert.ok(count >= 29);
});

test('the offline atlas does not invent a path where no walk is planned', () => {
  const atlas = require('../maps/japan-city-atlas.json');
  const flight = itinerary.days.at(-1).variants[0];
  const html = dm.render(flight.map_points, atlas);
  assert.doesNotMatch(html, /dm-route-line|dm-walk-line|линия показывают порядок/);
});
