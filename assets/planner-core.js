(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlannerCore = factory();
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
  const validAmount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 5000000;

  function filterPlaces(places, filters = {}) {
    const query = normalize(filters.query);
    const result = places.filter(place =>
      (!filters.city || filters.city === 'all' || place.city === filters.city) &&
      (!filters.category || filters.category === 'all' || place.category === filters.category) &&
      (!filters.favoritesOnly || (filters.favorites || []).includes(place.id)) &&
      (!query || normalize([place.name, place.name_ja, place.city, place.searchText, place.address, place.category, place.notes, place.budget_jpy_text].join(' ')).includes(query))
    );
    if (filters.sort === 'rating') result.sort((a, b) => (Number(b.tabelog_score) || 0) - (Number(a.tabelog_score) || 0));
    if (filters.sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name));
    return result;
  }

  function calculateBudget(base, overrides = {}) {
    const categories = Object.fromEntries(Object.entries(base).map(([key, amount]) => [key, validAmount(overrides[key]) ? Math.round(overrides[key]) : amount]));
    return { categories, total: Object.values(categories).reduce((sum, amount) => sum + amount, 0) };
  }

  function sanitizeState(input, allowed) {
    const source = record(input) ? input : {};
    const result = { schemaVersion: 1, tasks: {}, favorites: [], notes: {}, budget: {} };
    if (record(source.tasks)) for (const key of allowed.tasks) if (source.tasks[key] === true) result.tasks[key] = true;
    if (Array.isArray(source.favorites)) result.favorites = [...new Set(source.favorites.filter(id => allowed.places.includes(id)))];
    if (record(source.notes)) for (const key of allowed.days) if (typeof source.notes[key] === 'string') result.notes[key] = source.notes[key].slice(0, 2000);
    if (record(source.budget)) for (const key of allowed.budget) if (validAmount(source.budget[key])) result.budget[key] = Math.round(source.budget[key]);
    return result;
  }

  function createStore(storage, allowed) {
    const key = 'japan-2027-planner-v1';
    return {
      read() {
        try { return sanitizeState(JSON.parse(storage.getItem(key)), allowed); }
        catch { return sanitizeState(null, allowed); }
      },
      write(state) {
        try { storage.setItem(key, JSON.stringify(sanitizeState(state, allowed))); return true; }
        catch { return false; }
      }
    };
  }

  function parseImport(input, allowed) {
    if (!record(input) || input.schemaVersion !== 1 || !record(input.tasks) ||
        !Array.isArray(input.favorites) || !record(input.notes) || !record(input.budget) ||
        !Object.values(input.tasks).every(value => typeof value === 'boolean') ||
        !input.favorites.every(value => typeof value === 'string') ||
        !Object.values(input.notes).every(value => typeof value === 'string') ||
        !Object.values(input.budget).every(validAmount)) {
      throw new Error('Invalid progress file format');
    }
    return sanitizeState(input, allowed);
  }

  return { filterPlaces, calculateBudget, sanitizeState, createStore, parseImport };
}));
