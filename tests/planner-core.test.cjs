const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../assets/planner-core.js');
const places = [
  { id: 'miso', name: 'MISOJYU', name_ja: 'ミソジュウ', city: 'Tokyo', searchText: 'Токио', category: 'завтрак', notes: 'Утренний сет', tabelog_score: '3.48' },
  { id: 'ramen', name: 'Fuunji', city: 'Tokyo', category: 'ресторан', tabelog_score: '3.76' },
  { id: 'kyoto', name: 'Cafe', city: 'Kyoto', category: 'завтрак', tabelog_score: null }
];
test('combines navigation filters and normalized search', () => {
  assert.deepEqual(core.filterPlaces(places, { city: 'Tokyo', category: 'завтрак', query: '  УТРЕННИЙ  ' }).map(p => p.id), ['miso']);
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
test('always shows the canonical estimate, ignoring legacy edits', () => {
  assert.equal(core.calculateBudget({ food: 50000, housing: 176000 }, { food: 55000 }).total, 226000);
  assert.equal(core.calculateBudget({ food: 50000 }, { food: 0 }).total, 50000);
});

test('search matches separate words, macrons and punctuation without changing Japanese kana', () => {
  const branch = { id: 'tofu', name: 'Kyōto Tōfu', name_ja: 'ギオン', searchText: 'Киото мисо-суп' };
  for (const query of ['TOFU kyoto', '  КИОТО   мисо суп ', 'ギオン']) {
    assert.deepEqual(core.filterPlaces([branch], { query }), [branch], query);
  }
  assert.deepEqual(core.filterPlaces([branch], { query: 'キオン' }), []);
  assert.deepEqual(core.filterPlaces([branch], { query: 'ギオン осака' }), []);
});
