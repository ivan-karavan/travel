const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../assets/planner-core.js');
const ids = ['visa', 'flight'];

test('daily maps, hotel nights, park tickets and walking dates agree with the trip plan', () => {
  const html = require('node:fs').readFileSync(require.resolve('../japan-2027.html'), 'utf8');
  const trip = JSON.parse(html.match(/<script id="trip-state" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const { days } = require('../maps/japan-day-schedule.json');
  const { segments } = require('../maps/japan-daily-walks.json');
  assert.deepEqual([...new Set(segments.map(w => w.date))].sort(), trip.daily_google_routes_dates);
  assert.equal(segments.length, trip.daily_google_routes_count);
  assert.equal(trip.lodgings.reduce((sum, h) => sum + h.nights, 0), 14);
  for (const hotel of trip.lodgings) {
    assert.equal((Date.parse(hotel.checkout) - Date.parse(hotel.checkin)) / 86400000, hotel.nights);
  }
  for (const [index, day] of days.entries()) {
    const stays = trip.lodgings.filter(h => day.date >= h.checkin && day.date < h.checkout);
    assert.equal(stays.length, index > 0 && index < days.length - 1 ? 1 : 0, day.date);
    for (const variant of day.variants) {
      if (stays.length) assert.equal(variant.map_points.at(-1).name, stays[0].preferred, day.date);
      if (index >= 2) assert.equal(variant.map_points[0].name, days[index-1].variants[0].map_points.at(-1).name, day.date);
    }
  }
  const park = days.filter(d => d.variants[0].label === 'Tokyo Disneyland');
  assert.deepEqual(park.map(d => d.date), [trip.disney.date]);
  assert.equal(trip.disneyland_date, trip.disney.date);
  assert.equal(trip.disney.ticket_sales_estimated_msk, '2027-03-11 08:00');
  assert.equal(core.calculateBudget(trip.budget_rub).total, trip.budget_total_rub);
  assert.equal(trip.budget_sensitivity_scenarios[0].fixed_rub_shopping_without_nikko, trip.budget_total_rub);
});

function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem(key) { return data.get(key) ?? null; }, setItem(key, value) { data.set(key, value); } };
}

test('checklist migration preserves old marks without deleting legacy notes or estimates', () => {
  const legacy = '{"schemaVersion":1,"tasks":{"visa":true},"notes":{"2027-05-10":"old"},"budget":{"food":55000},"favorites":["miso"]}';
  const disk = storage({ 'japan-2027-planner-v1': legacy });
  const store = core.createChecklistStore(disk, ids);
  assert.equal(store.read().tasks.visa, true);
  assert.equal(store.setTask('flight', true).saved, true);
  assert.deepEqual(store.read(), { schemaVersion: 2, tasks: { visa: true, flight: true } });
  assert.equal(disk.getItem('japan-2027-planner-v1'), legacy);
});

test('two stale windows merge independent checklist changes and explicit unchecks', () => {
  const disk = storage();
  const a = core.createChecklistStore(disk, ids);
  const b = core.createChecklistStore(disk, ids);
  a.read(); b.read();
  a.setTask('visa', true);
  b.setTask('flight', true);
  a.setTask('visa', false);
  assert.deepEqual(b.read().tasks, { flight: true });
});

test('interleaved writes to different tasks never overwrite a saved mark or uncheck', () => {
  for (const checked of [true, false]) {
    const disk = storage({ [core.CHECKLIST_KEY]: JSON.stringify({ tasks: { visa: !checked } }) });
    const a = core.createChecklistStore(disk, ids);
    const b = core.createChecklistStore(disk, ids);
    const original = disk.setItem;
    let interleave = true;
    disk.setItem = function (key, value) {
      if (interleave) {
        interleave = false;
        assert.equal(b.setTask('flight', true).saved, true);
      }
      original.call(this, key, value);
    };
    assert.equal(a.setTask('visa', checked).saved, true);
    assert.deepEqual(core.createChecklistStore(disk, ids).read().tasks, checked ? { visa: true, flight: true } : { flight: true });
  }
});

test('the start screen uses the travel date, bounded by the first and last day', () => {
  const {days} = require('../maps/japan-day-schedule.json');
  for (const [instant,date] of [
    ['2026-12-13T00:00Z','08'], ['2027-05-08T15:40Z','08'], ['2027-05-08T16:00Z','09'],
    ['2027-05-11T14:59Z','11'], ['2027-05-11T15:00Z','12'], ['2027-05-24T05:30Z','23']
  ]) assert.equal(core.initialDay(days, new Date(instant)), '2027-05-'+date);
});

test('every itinerary step links to a stop and fits its local time window', () => {
  const {days} = require('../maps/japan-day-schedule.json');
  const time = stamp => {
    assert.match(stamp,/^([01][0-9]|2[0-3]):[0-5][05]$/);
    return Number(stamp.slice(0,2))*60 + Number(stamp.slice(3));
  };
  const offset = { Москва:180, Пекин:480, Шанхай:480, Токио:540, Осака:540 };
  for (const day of days) for (const variant of day.variants) {
    let end = -Infinity;
    for (const block of variant.blocks) {
      assert.ok(variant.map_points[block.point], day.date+' '+block.title);
      const start = time(block.at) - (offset[block.zone] ?? 540);
      assert.ok(start >= end, day.date+' '+block.title);
      assert.equal(block.minutes[1] % 5,0);
      end = start + block.minutes[1];
    }
    const finish = time(variant.finish) - (offset[variant.arrival?.split(' · ')[0]] ?? 540);
    assert.equal(end, finish + (day.date==='2027-05-08'?1440:0), day.date);
  }
  const main=n=>days[n-8].variants[0].blocks;
  assert.equal(main(10)[0].at,'09:00');
  assert.equal(main(11)[0].at,'06:35');
  assert.ok(main(16).find(b=>b.title.includes('Заселиться')).at < '17:00');
  assert.equal(main(20).find(b=>b.title.includes('Каменные фигурки')).at,'09:00');
  assert.equal(main(23)[0].at,'06:00');
});

test('every offline marker points to the right program or the scheduled arrival', () => {
  const {days} = require('../maps/japan-day-schedule.json');
  const atlas = require('../maps/japan-city-atlas.json');
  const {getModel} = require('../assets/day-map.js');
  for (const day of days) for (const plan of day.variants) {
    for (const block of plan.blocks) for (const point of block.related_points || []) {
      assert.ok(plan.map_points[point],day.date + ' ' + block.title);
      assert.notEqual(point,block.point);
    }
    const markers = getModel(plan.map_points,atlas).panels.flatMap(panel => panel.markers);
    for (const marker of markers) {
      if (plan.arrival && marker.indices.includes(plan.map_points.length - 1)) continue;
      const visits = core.stepsAtMarker(plan, marker);
      assert.ok(visits.length,day.date + ' ' + plan.id + ' ' + marker.point.name);
      assert.equal(new Set(visits.map(v => v.at)).size,visits.length);
    }
  }
});

test('blocked storage keeps pending marks in memory and reports the failure', () => {
  const disk = storage();
  disk.setItem = () => { throw new Error('quota'); };
  const store = core.createChecklistStore(disk, ids);
  assert.equal(store.setTask('visa', true).saved, false);
  assert.equal(store.read().tasks.visa, true);
});

test('partially saved import keeps unsaved unchecks pending until storage recovers', () => {
  const disk = storage({ 'japan-2027-planner-v1': JSON.stringify({ tasks: { flight: true } }) });
  const store = core.createChecklistStore(disk, ids);
  store.read();
  const original = disk.setItem;
  let blocked = true;
  disk.setItem = function (key, value) {
    if (blocked && key.endsWith(':flight')) throw new Error('quota');
    original.call(this, key, value);
  };
  assert.equal(store.write({ tasks: { visa: true } }), false);
  assert.deepEqual(store.read().tasks, { visa: true });
  assert.equal(store.hasPending(), true);
  blocked = false;
  assert.equal(store.setTask('visa', true).saved, true);
  assert.equal(store.hasPending(), false);
  assert.deepEqual(core.createChecklistStore(disk, ids).read().tasks, { visa: true });
});

test('checklist import only accepts boolean marks and ignores legacy content edits', () => {
  assert.deepEqual(core.parseChecklistImport({ schemaVersion: 1, tasks: { visa: true, other: true }, budget: { food: 55000 }, notes: { a: 'x' } }, ids), { schemaVersion: 2, tasks: { visa: true } });
  assert.throws(() => core.parseChecklistImport({ schemaVersion: 2 }, ids), /format/i);
  assert.throws(() => core.parseChecklistImport({ schemaVersion: 2, tasks: { visa: 'yes' } }, ids), /format/i);
});

test('program totals exclude alternatives and optional visits', () => {
  const result = core.summarizeTiming({ blocks: [
    { kind: 'walking', minutes: [20, 25] }, { kind: 'visit', minutes: [60, 90] },
    { kind: 'meal', minutes: [45, 45] }, { kind: 'buffer', minutes: [10, 15] },
    { kind: 'visit', minutes: [30, 60], optional: true }
  ] });
  assert.deepEqual(result.total, [135, 175]);
  assert.deepEqual(result.categories.walking, [20, 25]);
  assert.deepEqual(result.optional, [30, 60]);
});

test('public Google map embed never needs a key and escapes the place query', () => {
  const url = new URL(core.mapEmbedUrl('MISOJYU 東京 & Asakusa'));
  assert.equal(url.hostname, 'maps.google.com');
  assert.equal(url.searchParams.get('output'), 'embed');
  assert.equal(url.searchParams.get('q'), 'MISOJYU 東京 & Asakusa');
  assert.equal(url.searchParams.has('key'), false);
});

test('each meal outside the hotel offers three or four distinct places with map links', () => {
  const {days} = require('../maps/japan-day-schedule.json');
  const {places} = require('../maps/japan-food-places.json');
  const byId = new Map(places.map(place => [place.id, place]));
  assert.equal(byId.size, places.length);
  for (const day of days) for (const variant of day.variants) for (const block of variant.blocks) {
    if (block.kind !== 'meal' && !block.place_ids) continue;
    if (variant.map_points[block.point].kind === 'hotel' && /завтрак|ужин/i.test(block.title)) continue;
    const ids = block.place_ids || [];
    assert.ok([3,4].includes(ids.length), day.date+' '+block.title);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
      const place = byId.get(id);
      assert.ok(place, id);
      assert.equal(new URL(place.google_maps_url).searchParams.get('query'), place.location_query);
    }
  }
});

test('schedule covers every trip day and Google walking link with separate valid time ranges', () => {
  const schedule = require('../maps/japan-day-schedule.json');
  const walks = require('../maps/japan-daily-walks.json').segments;
  assert.deepEqual(schedule.days.map(day => day.date), Array.from({ length: 16 }, (_, i) => '2027-05-' + String(i + 8).padStart(2, '0')));
  assert.deepEqual(Object.keys(schedule.segments).sort(), walks.map(walk => walk.id).sort());
  for (const day of schedule.days) {
    assert.equal(new Set(day.variants.map(variant => variant.id)).size, day.variants.length);
    for (const variant of day.variants) {
      assert.ok(core.summarizeTiming(variant).total[0] > 0);
      for (const block of variant.blocks) assert.equal(typeof block.optional, 'boolean');
    }
  }
  for (const walk of walks) {
    const time = schedule.segments[walk.id];
    assert.ok(time.sources.length > 0, walk.id + ': timing sources');
    for (const key of ['travel_minutes', 'visit_minutes', 'meal_minutes']) {
      assert.doesNotThrow(() => core.summarizeTiming({ blocks: [{ kind: key, minutes: time[key] }] }), walk.id + ': ' + key);
    }
    if (walk.mode === 'walking') {
      assert.ok(time.sources.includes(walk.google_maps_url), walk.id + ': route source');
      const url = new URL(walk.google_maps_url);
      assert.deepEqual([url.searchParams.get('origin'), ...(url.searchParams.get('waypoints')?.split('|') || []), url.searchParams.get('destination')], walk.points.map(p => p.query), walk.id);
      if (time.google_walking_minutes != null || time.google_distance_km != null) {
        assert.ok(time.google_walking_minutes > 0 && time.google_distance_km > 0, walk.id);
      } else {
        assert.match(time.note, /Расчётное время/, walk.id);
        assert.ok(time.travel_minutes[0] > 0, walk.id);
      }
    }
  }
});

test('today is distinct from the first or last itinerary day outside the trip', () => {
  const { days } = require('../maps/japan-day-schedule.json');
  assert.equal(core.travelDate(days, new Date('2027-05-07T17:00Z')), '2027-05-07');
  assert.equal(core.travelDate(days, new Date('2027-05-08T16:00Z')), '2027-05-09');
  assert.equal(core.travelDate(days, new Date('2027-05-23T15:05Z')), '2027-05-23');
  assert.equal(core.travelDate(days, new Date('2027-05-23T21:00Z')), '2027-05-24');
});

test('the current step uses the departure zone, skips free intervals and stops at arrival', () => {
  const { days } = require('../maps/japan-day-schedule.json');
  const current = (day, instant) => {
    const { date, variants } = days[day - 8];
    return core.currentStep(date, variants[0], new Date(instant))?.title;
  };
  assert.equal(current(8, '2027-05-08T09:44Z'), undefined);
  assert.equal(current(8, '2027-05-08T09:45Z'), 'Белорусский вокзал → Шереметьево');
  assert.equal(current(9, '2027-05-09T03:30Z'), 'Вылет в Токио');
  assert.equal(current(10, '2027-05-10T03:01Z'), 'Обед в Асакусе');
  assert.equal(current(10, '2027-05-10T05:30Z'), undefined);
  assert.equal(current(17, '2027-05-17T01:30Z'), undefined);
  assert.equal(current(23, '2027-05-23T03:00Z'), 'Шанхай · пересадка в Пудуне');
  assert.equal(current(23, '2027-05-23T15:09Z'), 'Шанхай → Москва');
  assert.equal(current(23, '2027-05-23T15:10Z'), undefined);
});

test('the next action respects gaps, overnight flights, the chosen variant and the end of the trip', () => {
  const { days } = require('../maps/japan-day-schedule.json');
  const cue = (instant, choice) => {
    const item = core.scheduleCue(days, day => day.variants.find(v => v.id === choice) || day.variants[0], new Date(instant));
    return item && [item.kind, item.day.date.slice(-2), item.variant.id, item.block.at];
  };
  assert.equal(cue('2027-05-07T17:00Z'), undefined);
  assert.deepEqual(cue('2027-05-08T07:00Z'), ['next','08','base','12:45']);
  assert.deepEqual(cue('2027-05-08T14:16Z'), ['now','08','base','17:15']);
  assert.deepEqual(cue('2027-05-08T16:30Z'), ['arrival','09','base','05:30']);
  assert.deepEqual(cue('2027-05-08T21:30Z'), ['now','09','base','05:30']);
  assert.deepEqual(cue('2027-05-13T10:00Z', 'nikko_yumoto'), ['tomorrow','14','nikko_yumoto','06:30']);
  assert.deepEqual(cue('2027-05-17T01:30Z'), ['next','17','base','12:00']);
  assert.deepEqual(cue('2027-05-17T01:30Z','museum'), ['now','17','museum','10:30']);
  assert.deepEqual(cue('2027-05-23T15:09Z'), ['now','23','base','13:15']);
  assert.equal(cue('2027-05-23T15:10Z'), undefined);
  assert.equal(cue('2027-05-24T00:00Z'), undefined);
});

test('an unrelated checklist cannot silently clear local marks', () => {
  assert.throws(() => core.parseChecklistImport({ schemaVersion: 2, tasks: { unknown: true } }, ids), /unknown/i);
  assert.deepEqual(core.parseChecklistImport({ schemaVersion: 2, tasks: {} }, ids).tasks, {});
});

test('merging an import writes only incoming marks and preserves other windows', () => {
  const disk = storage();
  const original = core.createChecklistStore(disk, ids);
  const other = core.createChecklistStore(disk, ids);
  original.read();
  other.setTask('flight', true);
  original.write({ tasks: { visa: true } }, { merge: true });
  assert.deepEqual(other.read().tasks, { flight: true, visa: true });
  assert.equal(disk.getItem(core.CHECKLIST_KEY + ':task:flight'), 'true');
});
