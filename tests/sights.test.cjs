const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, readdirSync} = require('node:fs');
const {join} = require('node:path');
const {days} = require('../maps/japan-day-schedule.json');
const {sights, tokyo} = require('../maps/japan-reference.json');

test('every sight on every walk has a matching local photograph and source', () => {
  assert.ok(sights);
  const unique = new Map();
  for (const day of days) for (const plan of day.variants) {
    for (const point of plan.map_points) {
      if (['station','airport','hotel','food'].includes(point.kind)) continue;
      assert.ok(sights[point.sight],point.name);
      if (unique.has(point.query)) assert.equal(unique.get(point.query),point.sight,point.name);
      unique.set(point.query,point.sight);
    }
    for (const block of plan.blocks) for (const id of block.sights || []) {
      assert.ok(sights[id],block.title+' · '+id);
    }
  }
  for (const point of tokyo.points) {
    if (point.type !== 'hotel') assert.ok(sights[point.sight],point.name);
  }
  const dir = join(__dirname,'../assets/sights');
  assert.deepEqual(readdirSync(dir).sort(),Object.keys(sights).map(id=>id+'.webp').sort());
  for (const [id, sight] of Object.entries(sights)) {
    assert.ok(sight.name && sight.caption && sight.author,id);
    assert.match(sight.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    assert.match(sight.license,/^CC/);
    const bytes=readFileSync(join(dir,id+'.webp'));
    assert.equal(bytes.toString('ascii',8,12),'WEBP',id);
    assert.ok(bytes.length>2000,id);
  }
});

test('each sightseeing option in the guide has a photograph',()=>{
  const html = readFileSync(join(__dirname,'../japan-2027.html'),'utf8');
  const activities = html.match(/<div[^>]*id="panel-activities"[\s\S]*?id="panel-food"/)[0];
  const tables = Array.from(activities.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g), m=>m[1])
    .filter(table=>/<th[^>]*>Место<\/th>/.test(table));
  assert.ok(tables.length>=6);
  for (const table of tables) for (const [row,attrs] of table.matchAll(/<tr([^>]*)>\s*<td[\s\S]*?<\/tr>/g)) {
    const ids = attrs.match(/data-sights="([^"]+)"/)?.[1];
    assert.ok(ids,row.slice(0,120));
    for(const id of ids.split(' ')) assert.ok(sights[id],id);
  }
});
