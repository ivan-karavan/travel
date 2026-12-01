const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../assets/planner-core.js');

const places = [
  { id: 'miso', name: 'MISOJYU', name_ja: 'ミソジュウ', city: 'Tokyo', searchText: 'Токио', category: 'завтрак', notes: 'Утренний сет', priority: 'основной кандидат', tabelog_score: '3.48' },
  { id: 'ramen', name: 'Fuunji', city: 'Tokyo', category: 'ресторан', notes: 'Цукэмэн', priority: 'основной кандидат', tabelog_score: '3.76' },
  { id: 'kyoto', name: 'Cafe', city: 'Kyoto', category: 'завтрак', priority: 'альтернатива', tabelog_score: null }
];
const allowed = { tasks: ['visa'], places: ['miso', 'ramen'], days: ['2027-05-10'], budget: ['food', 'housing'] };

test('combines city, category, favorites and normalized search', () => {
  assert.deepEqual(core.filterPlaces(places, { city: 'Tokyo', category: 'завтрак', query: '  УТРЕННИЙ  ', favoritesOnly: true, favorites: ['miso'] }).map(p => p.id), ['miso']);
  assert.deepEqual(core.filterPlaces(places, { city: 'Kyoto', query: 'Fuunji' }), []);
  assert.equal(core.filterPlaces(places, { query: 'ミソジュウ' })[0].id, 'miso');
});

test('sorts missing scores last without mutating original data', () => {
  assert.deepEqual(core.filterPlaces(places, { sort: 'rating' }).map(p => p.id), ['ramen', 'miso', 'kyoto']);
  assert.equal(places[0].id, 'miso');
});

test('finds places by localized city names', () => {
  assert.deepEqual(core.filterPlaces(places, { query: 'ТОКИО' }).map(p => p.id), ['miso']);
});

test('calculates customized estimate and rejects invalid or foreign amounts', () => {
  assert.equal(core.calculateBudget({ food: 50000, housing: 176000 }, { food: 55000 }).total, 231000);
  assert.equal(core.calculateBudget({ food: 50000 }, { food: -1, hidden: 100 }).total, 50000);
  assert.equal(core.calculateBudget({ food: 50000 }, { food: 0 }).total, 0);
  assert.equal(core.calculateBudget({ food: 50000 }, { food: Infinity }).total, 50000);
});

test('restores only known records with valid values', () => {
  const restored = core.sanitizeState({ tasks: { visa: true, hacked: true }, favorites: ['miso', 'unknown', 'miso'], notes: { '2027-05-10': '<b>my note</b>', other: 'x' }, budget: { food: 55000, housing: -5, unknown: 100 }, surprise: 'x' }, allowed);
  assert.deepEqual(restored.tasks, { visa: true });
  assert.deepEqual(restored.favorites, ['miso']);
  assert.deepEqual(restored.notes, { '2027-05-10': '<b>my note</b>' });
  assert.deepEqual(restored.budget, { food: 55000 });
  assert.equal(restored.schemaVersion, 1);
  assert.equal(restored.surprise, undefined);
});

test('malformed state is replaced with safe defaults', () => {
  for (const value of [null, [], 42, { tasks: [], favorites: 'miso', notes: null, budget: { food: '55000' } }]) {
    assert.deepEqual(core.sanitizeState(value, allowed), { schemaVersion: 1, tasks: {}, favorites: [], notes: {}, budget: {} });
  }
});

test('storage survives corrupted JSON and exposes write failures', () => {
  const broken = { getItem() { return '{bad'; }, setItem() { throw new Error('quota'); } };
  const store = core.createStore(broken, allowed);
  assert.equal(store.read().schemaVersion, 1);
  assert.equal(store.write({ tasks: { visa: true } }), false);
});

test('state roundtrips through real JSON storage serialization', () => {
  const data = new Map();
  const storage = { getItem(key) { return data.get(key) ?? null; }, setItem(key, value) { data.set(key, value); } };
  const store = core.createStore(storage, allowed);
  assert.equal(store.write({ tasks: { visa: true }, favorites: ['ramen'], budget: { food: 55000 } }), true);
  assert.equal(store.read().tasks.visa, true);
  assert.deepEqual(store.read().favorites, ['ramen']);
  assert.equal(store.read().budget.food, 55000);
});

test('rejects incomplete or malformed imports before existing progress is replaced', () => {
  const valid = { schemaVersion: 1, tasks: { visa: true }, favorites: ['miso'], notes: { '2027-05-10': 'my note' }, budget: { food: 55000 } };
  let current = core.sanitizeState(valid, allowed);
  for (const invalid of [{ schemaVersion: 1 }, { ...valid, tasks: [] }, { ...valid, favorites: 'miso' }, { ...valid, notes: { '2027-05-10': 42 } }, { ...valid, budget: { food: -1 } }, { ...valid, schemaVersion: 2 }]) {
    assert.throws(() => { current = core.parseImport(invalid, allowed); }, /format/i);
    assert.equal(current.tasks.visa, true);
    assert.equal(current.budget.food, 55000);
    assert.equal(current.notes['2027-05-10'], 'my note');
  }
});

test('accepts a complete progress export and keeps note markup as plain text', () => {
  const input = { schemaVersion: 1, tasks: { visa: true }, favorites: ['miso'], notes: { '2027-05-10': '<b>my note</b>' }, budget: { food: 55000 } };
  assert.deepEqual(core.parseImport(input, allowed), input);
});
