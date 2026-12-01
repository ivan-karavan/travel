const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../assets/planner-core.js');
const ids = ['visa', 'flight'];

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
      assert.ok(time.google_walking_minutes > 0, walk.id);
      assert.ok(time.google_distance_km > 0, walk.id);
    }
  }
});
