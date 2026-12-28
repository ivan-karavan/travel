const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../assets/planner-core.js');
test('keyless route embed contains every ordered stop with encoded queries',()=>{
  const points=['Harajuku Tokyo','Meiji Jingu Tokyo','Sakura Tei & Tokyo','Shibuya Tokyo'].map(query=>({query}));
  const url=new URL(core.routeEmbedUrl(points));
  assert.equal(url.searchParams.get('saddr'),points[0].query);
  assert.equal(url.searchParams.get('daddr'),points.slice(1).map(p=>p.query).join(' to:'));
  assert.equal(url.searchParams.get('output'),'embed');
  assert.equal(url.searchParams.has('key'),false);
  assert.throws(()=>core.routeEmbedUrl([points[0]]));
});
test('route projection keeps every stop in bounds including repeated hotel endpoints',()=>{
  const points=[{lat:35.71,lng:139.79},{lat:35.67,lng:139.70},{lat:35.71,lng:139.79}];
  const projected=core.projectRoute(points);
  assert.equal(projected.length,3);
  for(const p of projected){assert.ok(p.x>=30&&p.x<=330);assert.ok(p.y>=30&&p.y<=330);}
  assert.deepEqual(projected[0],projected[2]);
});
test('dense route labels stay separated while keeping exact geographic anchors',()=>{
  const points=Array.from({length:20},(_,i)=>({x:180+i*.2,y:180+i*.1}));
  const labels=core.layoutRouteLabels(points);
  assert.equal(labels.length,points.length);
  for(let i=0;i<labels.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(labels[i].x-labels[j].x,labels[i].y-labels[j].y)>=31);
});
test('every day variant has complete finite map coordinates and a readable offline label layout',()=>{
  const schedule=require('../maps/japan-day-schedule.json');
  for(const day of schedule.days)for(const variant of day.variants){
    assert.ok(variant.map_points.length>0,day.date+' '+variant.id);
    const projected=core.projectRoute(variant.map_points);
    const distinct=[...new Map(projected.map(point=>[point.x.toFixed(2)+','+point.y.toFixed(2),point])).values()];
    const labels=core.layoutRouteLabels(distinct);
    assert.equal(labels.length,distinct.length);
    for(let i=0;i<labels.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(labels[i].x-labels[j].x,labels[i].y-labels[j].y)>=31);
  }
});

test('map directions keep the requested travel mode, station names and optional starting point', () => {
  const transit = new URL(core.directionsUrl('Yumoto Onsen 湯元温泉', 'Tobu-Nikko & JR', 'transit'));
  assert.equal(transit.pathname, '/maps/dir/');
  assert.equal(transit.searchParams.get('origin'), 'Tobu-Nikko & JR');
  assert.equal(transit.searchParams.get('destination'), 'Yumoto Onsen 湯元温泉');
  assert.equal(transit.searchParams.get('travelmode'), 'transit');
  const current = new URL(core.directionsUrl('Haneda'));
  assert.equal(current.searchParams.has('origin'), false);
  assert.equal(current.searchParams.has('travelmode'), false);
});

test('each transfer has a valid destination and keeps air travel out of road routes', () => {
  const { days } = require('../maps/japan-day-schedule.json');
  for (const day of days) for (const variant of day.variants) for (const block of variant.blocks) {
    if (block.kind !== 'transport') {
      assert.equal(block.directions, undefined, block.title);
      continue;
    }
    const route = block.directions;
    assert.ok(route, day.date + ' ' + block.title);
    const destination = variant.map_points[route.to];
    assert.ok(destination?.query, block.title);
    if (route.from != null) {
      assert.ok(variant.map_points[route.from]?.query, block.title);
      assert.notEqual(variant.map_points[route.from].query, destination.query, block.title);
    }
    assert.equal(route.mode, block.title === 'Такси к храму Отаги' ? 'driving' : 'transit', block.title);
  }
});
