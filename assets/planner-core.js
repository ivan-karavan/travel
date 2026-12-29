(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlannerCore = factory();
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const CHECKLIST_KEY = 'japan-2027-checklist-v1';
  const LEGACY_KEY = 'japan-2027-planner-v1';
  const cityNames = { Disneyland:'Disneyland', Tokyo:'Токио', Hakone:'Хаконэ', Kyoto:'Киото', Osaka:'Осака', Nara:'Нара', Nikko:'Никко', Moscow:'Москва', Disney:'Disneyland' };
  const cityName = city => cityNames[city] || city;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  // Strip Latin accents only. Removing combining marks globally changes Japanese kana.
  const normalizeSearch = value => String(value ?? '').normalize('NFKD').replace(/([a-z])\p{M}+/giu, '$1')
    .normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const placeText = place => normalizeSearch([place.name, place.name_ja, place.city,
    place.area, place.specialty, place.menu_ja, place.caption, place.searchText,
    place.address, place.category, place.notes, place.budget_jpy_text].join(' '));

  function filterPlaces(places, filters = {}) {
    const words = normalizeSearch(filters.query).split(' ').filter(Boolean);
    const {area, dish, date} = filters;
    const upperPrice = place => place.per_person_jpy?.at(-1) ?? Infinity;
    const limit = Number(filters.budget) || Infinity;
    const result = places.filter(place =>
      (!filters.city || filters.city === 'all' || place.city === filters.city) &&
      (!filters.category || filters.category === 'all' || place.category === filters.category) &&
      (!area || area === 'all' || place.area === area) &&
      (!dish || dish === 'all' || place.dishes?.includes(dish)) &&
      upperPrice(place) <= limit &&
      (!date || date === 'all' || (date === 'planned' ? place.dates?.length
        : date === 'extra' ? !place.dates?.length : place.dates?.includes(date))) &&
      (!words.length || words.every(word => (place.indexText ?? placeText(place)).includes(word)))
    );
    if (filters.sort === 'rating') result.sort((a, b) => (Number(b.tabelog_score) || 0) - (Number(a.tabelog_score) || 0));
    if (filters.sort === 'price') result.sort((a, b) => upperPrice(a) - upperPrice(b));
    if (filters.sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name));
    return result;
  }

  function calculateBudget(base) {
    const categories = { ...base };
    return { categories, total: Object.values(categories).reduce((sum, amount) => sum + amount, 0) };
  }

  // An explicit currency keeps dates, times and telephone numbers out of the calculator.
  function convertTripPrice(query, rubPerYen) {
    const text = query.normalize('NFKC').trim().toLowerCase();
    const match = text.match(/^(?:(¥|₽)\s*)?(\d+(?:[ ,]\d{3})*(?:[.,]\d{1,2})?)\s*(¥|₽|jpy|rub|[ий]ен(?:а|ы|у)?|руб(?:\.|ля|лей|ль)?)?$/u);
    if (!match || !!match[1] === !!match[3] || !(rubPerYen > 0)) return;
    const amount = Number(match[2].replace(/[ ,](?=\d{3}(?:[ ,.]|$))/g,'').replace(',','.'));
    const yen = /^(¥|jpy|[ий]ен)/.test(match[1] || match[3]);
    const converted = yen ? Math.round(amount * rubPerYen * 100) / 100 : Math.round(amount / rubPerYen);
    if (!Number.isSafeInteger(Math.round(amount)) || !Number.isSafeInteger(Math.round(converted))) return;
    return { amount, converted, yen };
  }

  function sanitizeChecklist(input, ids) {
    const tasks = {};
    if (record(input?.tasks)) for (const id of ids) if (input.tasks[id] === true) tasks[id] = true;
    return { schemaVersion: 2, tasks };
  }

  function parseChecklistImport(input, ids) {
    if (!record(input) || ![1, 2].includes(input.schemaVersion) || !record(input.tasks) || !Object.values(input.tasks).every(value => typeof value === 'boolean')) throw new Error('Invalid checklist file format');
    const keys = Object.keys(input.tasks);
    if (keys.length && !keys.some(key => ids.includes(key))) throw new Error('Unknown checklist tasks');
    return sanitizeChecklist(input, ids);
  }

  function createChecklistStore(storage, ids) {
    let known = sanitizeChecklist(null, ids);
    let pending = {};
    const taskKey = id => CHECKLIST_KEY + ':task:' + id;
    function stored() {
      try {
        let base = sanitizeChecklist(null, ids);
        for (const key of [CHECKLIST_KEY, LEGACY_KEY]) {
          const raw = storage.getItem(key);
          if (raw === null) continue;
          try {
            const value = JSON.parse(raw);
            if (record(value?.tasks)) { base = sanitizeChecklist(value, ids); break; }
          } catch { /* Try the previous checklist when a record is malformed. */ }
        }
        for (const id of ids) {
          const value = storage.getItem(taskKey(id));
          if (value === 'true') base.tasks[id] = true;
          if (value === 'false') delete base.tasks[id];
        }
        known = base;
      } catch { /* Keep the last readable checklist if storage is blocked. */ }
      return known;
    }
    function read() { return sanitizeChecklist({ tasks: { ...stored().tasks, ...pending } }, ids); }
    function save() {
      try {
        // Separate keys make independent task changes atomic across windows.
        // Persist false too, so unchecks override the legacy migration snapshot.
        for (const id of Object.keys(pending)) {
          storage.setItem(taskKey(id), JSON.stringify(pending[id]));
          if (pending[id]) known.tasks[id] = true;
          else delete known.tasks[id];
          delete pending[id];
        }
        return true;
      } catch { return false; }
    }
    return {
      read,
      setTask(id, checked) {
        if (!ids.includes(id) || typeof checked !== 'boolean') throw new Error('Invalid checklist task');
        pending[id] = checked;
        const saved = save();
        return { state: read(), saved };
      },
      write(value, { merge = false } = {}) {
        const state = sanitizeChecklist(value, ids);
        if (merge) Object.assign(pending, state.tasks);
        else pending = Object.fromEntries(ids.map(id => [id, state.tasks[id] === true]));
        return save();
      },
      hasPending() { return Object.keys(pending).length > 0; }
    };
  }

  // The trip starts and ends in Moscow. On the outbound overnight flight the next day
  // starts at midnight in Beijing, then dates follow Japan until the return flight.
  const dayIn = timeZone => new Intl.DateTimeFormat('sv-SE', { timeZone });
  const tokyo = dayIn('Asia/Tokyo'), beijing = dayIn('Asia/Shanghai'), moscow = dayIn('Europe/Moscow');
  function travelDate(days, now = new Date()) {
    const japan = tokyo.format(now);
    if (moscow.format(now) < days[0].date || japan > days.at(-1).date) return moscow.format(now);
    return japan <= days[1].date ? beijing.format(now) : japan;
  }

  function initialDay(days, now = new Date()) {
    const date = travelDate(days, now);
    return days.find(day => day.date === date)?.date || (date < days[0].date ? days[0] : days.at(-1)).date;
  }

  // Local offsets of the May 2027 itinerary. Durations include the whole flight
  // even when arrival is on another day or in a different time zone.
  const zoneOffsets = { Москва: '+03:00', Пекин: '+08:00', Шанхай: '+08:00', Токио: '+09:00', Осака: '+09:00' };
  const startsAt = (date, block) => Date.parse(date + 'T' + block.at + (zoneOffsets[block.zone] || '+09:00'));
  function currentStep(date, variant, now = new Date()) {
    return variant.blocks.find(block => {
      const start = startsAt(date, block);
      return start <= now && now < start + block.minutes[1] * 60000;
    });
  }

  function scheduleCue(days, planFor, now = new Date()) {
    const today = travelDate(days, now);
    const index = days.findIndex(day => day.date === today);
    if (index < 0) return;
    const day = days[index];
    const variant = planFor(day);
    const current = currentStep(day.date, variant, now);
    if (current) return { kind: 'now', day, variant, block: current };
    const next = variant.blocks.find(block => startsAt(day.date, block) > now);
    if (next) {
      // The date changes in Beijing while the flight from Moscow is still in the air.
      const prior = days[index - 1];
      const flight = prior && currentStep(prior.date, planFor(prior), now)?.kind === 'flight';
      return { kind: flight ? 'arrival' : 'next', day, variant, block: next };
    }
    const tomorrow = days[index + 1];
    if (!tomorrow) return;
    const plan = planFor(tomorrow);
    return { kind: 'tomorrow', day: tomorrow, variant: plan, block: plan.blocks[0] };
  }

  function stepsAtMarker(variant, {indices, point}) {
    const steps = variant.blocks.filter(block => indices.includes(block.point)
      || block.related_points?.some(index => indices.includes(index))
      || (point.sight && block.sights?.includes(point.sight)));
    if (steps.length) return steps;
    // A station may only be the endpoint of a transfer, without a separate visit.
    return variant.blocks.filter(({directions}) => directions
      && (indices.includes(directions.from) || indices.includes(directions.to)));
  }

  function summarizeTiming(variant) {
    const result = { total: [0, 0], optional: [0, 0], categories: {} };
    for (const block of variant.blocks) {
      const range = block.minutes;
      if (!Array.isArray(range) || range.length !== 2 || !range.every(value => Number.isFinite(value) && value >= 0) || range[0] > range[1]) throw new Error('Invalid duration range');
      const target = block.optional ? result.optional : result.total;
      for (let i = 0; i < 2; i++) target[i] += range[i];
      if (!block.optional) {
        result.categories[block.kind] ||= [0, 0];
        for (let i = 0; i < 2; i++) result.categories[block.kind][i] += range[i];
      }
    }
    return result;
  }

  function formatDuration(range, coarse = false) {
    let [low, high] = range;
    if (coarse) { low = Math.floor(low / 15) * 15; high = Math.ceil(high / 15) * 15; }
    const one = value => value < 60 ? value + ' мин' : Math.floor(value / 60) + ' ч' + (value % 60 ? ' ' + value % 60 + ' мин' : '');
    if (low === high) return one(low);
    if (high < 60) return low + '–' + high + ' мин';
    if (low % 60 === 0 && high % 60 === 0) return low / 60 + '–' + high / 60 + ' ч';
    return one(low) + ' – ' + one(high);
  }

  function directionsUrl(destination, origin, mode) {
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    if (origin) url.searchParams.set('origin', origin);
    url.searchParams.set('destination', destination);
    if (mode) url.searchParams.set('travelmode', mode);
    return url.href;
  }

  function mapEmbedUrl(query) {
    if (typeof query !== 'string' || !query.trim()) throw new Error('Missing map location');
    return 'https://maps.google.com/maps?output=embed&q=' + encodeURIComponent(query.trim());
  }

  function routeEmbedUrl(points) {
    if (!Array.isArray(points) || points.length < 2 || points.some(point => typeof point.query !== 'string' || !point.query.trim())) throw new Error('Missing route stops');
    const url = new URL('https://maps.google.com/maps');
    url.searchParams.set('output', 'embed');
    url.searchParams.set('saddr', points[0].query);
    url.searchParams.set('daddr', points.slice(1).map(point => point.query).join(' to:'));
    url.searchParams.set('dirflg', 'w');
    return url.href;
  }

  function projectRoute(points) {
    if (!points.length || points.some(point => !Number.isFinite(point.lat) || !Number.isFinite(point.lng))) throw new Error('Missing route coordinates');
    const latitude = points.reduce((sum, point) => sum + point.lat, 0) / points.length;
    const scale = Math.cos(latitude * Math.PI / 180);
    const xs = points.map(point => point.lng * scale), ys = points.map(point => -point.lat);
    const left = Math.min(...xs), top = Math.min(...ys);
    const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
    const factor = 280 / Math.max(width, height, .005);
    return points.map((point, index) => ({x: 40 + (280 - width * factor) / 2 + (xs[index] - left) * factor, y: 40 + (280 - height * factor) / 2 + (ys[index] - top) * factor}));
  }
  function layoutRouteLabels(points) {
    const placed = [];
    for (const point of points) {
      const candidates = [{x: Math.max(20, Math.min(340, point.x)), y: Math.max(20, Math.min(340, point.y))}];
      for (let x = 24; x <= 336; x += 32) for (let y = 24; y <= 336; y += 32) candidates.push({x,y});
      candidates.sort((a,b) => Math.hypot(a.x-point.x,a.y-point.y) - Math.hypot(b.x-point.x,b.y-point.y));
      const label = candidates.find(candidate => placed.every(other => Math.hypot(candidate.x-other.x,candidate.y-other.y) >= 32));
      if (!label) throw new Error('Too many route labels');
      placed.push(label);
    }
    return placed;
  }

  function matchPlace(point, places) {
    if (point?.kind !== 'food' || typeof point.name !== 'string') return undefined;
    const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const name = normalize(point.name);
    if (name.length < 3) return undefined;
    const query = normalize(point.query);
    if (query) {
      const words = new Set(query.split(' '));
      const byQuery = places.filter(place => [place.name, place.name_ja].some(alias => {
        const full = normalize(alias);
        if (!full) return false;
        if ((' ' + query + ' ').includes(' ' + full + ' ')) return true;
        // A branch suffix may be written as Honten or Main Store in map queries.
        const identity = full.split(' ').filter(word => !['honten','main','store'].includes(word));
        return identity.length >= 2 && identity.every(word => words.has(word));
      }));
      if (byQuery.length) return byQuery.length === 1 ? byQuery[0] : undefined;
    }
    const matches = places.filter(place => {
      const full = normalize(place.name);
      return full === name || (' ' + full + ' ').includes(' ' + name + ' ');
    });
    return matches.length === 1 ? matches[0] : undefined;
  }

  return { initialDay, travelDate, currentStep, scheduleCue, stepsAtMarker, CHECKLIST_KEY, cityName, normalizeSearch, placeText, filterPlaces, calculateBudget, convertTripPrice, sanitizeChecklist, parseChecklistImport, createChecklistStore, summarizeTiming, formatDuration, directionsUrl, mapEmbedUrl, routeEmbedUrl, projectRoute, layoutRouteLabels, matchPlace };
}));
