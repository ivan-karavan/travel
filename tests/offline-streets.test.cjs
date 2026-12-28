const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const dm = require('../assets/day-map');
const {days} = require('../maps/japan-day-schedule.json');
const {tokyo} = require('../maps/japan-reference.json');
const atlas = require('../maps/japan-city-atlas.json');

test('street packs cover every stop and all Tokyo guide locations',()=>{
  const packs = {};
  for (const city of atlas.cities) {
    const source = readFileSync(join(__dirname,'../maps/streets/',city.id+'.js'),'utf8');
    const prefix = 'window.DayMap.streets.'+city.id+' = ';
    assert.ok(source.includes(prefix),city.id);
    packs[city.id] = JSON.parse(source.split(prefix)[1].trim().slice(0,-1));
    for (const pack of packs[city.id]) {
      for (const collection of Object.values(pack.layers)) {
        for (const encoded of collection.split('!')) {
          const points = dm.decodePath(encoded);
          assert.ok(points.length>=2);
          assert.ok(points.every(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)));
        }
      }
    }
  }
  for (const group of [...days.flatMap(day=>day.variants.map(v=>v.map_points)),tokyo.points]) {
    for (const {city,stops} of dm.buildModel(group,atlas).panels) {
      for (const {point} of stops) assert.ok(packs[city.id].some(pack=>{
        if (!pack.bounds || pack.overview) return false;
        const [south,west,north,east] = pack.bounds;
        return point.lat>=south && point.lat<=north && point.lng>=west && point.lng<=east;
      }), point.name);
    }
  }
});

test('each transit shape belongs to a city in this itinerary and stays inside its overview',()=>{
  const found = new Set();
  for (const day of days) for (const plan of day.variants) {
    const {panels}=dm.buildModel(plan.map_points,atlas);
    for(const id of [...(plan.transit_paths||[]), ...(plan.alternate_transit_paths||[])]) {
      const panel = panels.find(p=>p.city.transit?.[id]);
      assert.ok(panel,day.date+' '+id);
      const path=panel.city.transit[id];
      assert.ok(path.label && Number.isInteger(path.osm));
      const points=dm.decodePath(path.geometry);
      assert.ok(points.length>=4,id);
      for(const point of points) {
        const {x,y}=dm.project(panel.viewport,point.lat,point.lng);
        assert.ok(x>=0&&x<=360&&y>=0&&y<=420,day.date+' '+id);
      }
      found.add(id);
    }
  }
  const sources=atlas.cities.flatMap(city=>Object.keys(city.transit||{}));
  assert.equal(found.size,sources.length);
  assert.ok(found.size>=35);
});
