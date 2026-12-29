// Mounted only for the two catalogues. The meal groups in a day have their own route.
window.PlaceCatalog = (function () {
  'use strict';
  const core = window.PlannerCore;
  const shared = { city:'auto', area:'all', date:'all' };
  const defaults = { query:'', category:'all', dish:'all', budget:'all', sort:'default' };
  const preferences = { food:{...defaults}, sights:{...defaults} };

  function mount({ main, mode, items, autoCity, day, days, dishes, esc, icon, dateLabel, mealLink, card, footer, resetScroll }) {
    const food = mode === 'food';
    const local = preferences[mode];
    const cities = [...new Set(items.map(item => item.city))].sort((a,b) => core.cityName(a).localeCompare(core.cityName(b),'ru'));
    const selectedDay = () => days.find(d => d.date === shared.date);
    const city = () => shared.city === 'auto' ? (selectedDay() ? 'all' : autoCity) : shared.city;
    const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
    const choices = values => [...new Set(values)].sort((a,b) => a.localeCompare(b,'ru')).map(value => option(value,value)).join('');
    const dates = new Set(items.flatMap(item => item.dates));
    const modeLink = (id, label, symbol) => `<a href="#places${id === 'food' ? '' : '/sights'}"
      ${id === mode ? 'aria-current="page"' : ''}>${icon(symbol)}${label}</a>`;
    main.innerHTML = `<div data-catalog="${mode}">
      <div class="catalog-head">
        <nav class="catalog-switch" aria-label="Разделы мест">
          ${modeLink('food','Где поесть','bowl')}${modeLink('sights','Что посмотреть','mountain')}
        </nav>
        <label class="field-search">${icon('search')}<input id="place-query" type="search" autocomplete="off"
          value="${esc(local.query)}" placeholder="${food ? 'Блюдо, место или район' : 'Название или район'}"
          aria-label="Найти место" aria-controls="places-grid" enterkeyhint="search"></label>
      </div>
      <div class="catalog-bar">
        <label class="catalog-city">${icon('pin')}<select id="place-city" aria-label="${food ? 'Город еды' : 'Город прогулки'}">
          ${option('all','Все города')}${cities.map(c => option(c,core.cityName(c))).join('')}
          ${option('auto','По выбранному дню')}</select></label>
        <label class="catalog-date">${icon('calendar')}<select id="place-date" aria-label="День маршрута">
          ${option('all','Все даты')}${option('planned','В плане')}${option('extra','Вне плана')}
          ${days.filter(d => dates.has(d.date) || d.date === shared.date).map(d => option(d.date,dateLabel(d.date))).join('')}</select></label>
        <details class="place-filters">
          <summary>${icon('sliders')}<span>Фильтры и сортировка</span></summary>
          <div class="places-toolbar">
            <label>Район<select id="place-area"></select></label>
            ${food ? `<label>Блюдо<select id="place-dish">${option('all','Все блюда')}${dishes.map(d=>option(d.id,d.name)).join('')}</select></label>` : ''}
            <label>Тип места<select id="place-category">${option('all','Все типы')}${choices(items.map(item => item.category))}</select></label>
            ${food ? `<label>На человека<select id="place-budget">${option('all','Любая цена')}
              ${[1000,1500,2000,3000].map(n=>option(n,'До ¥'+n.toLocaleString('ru-RU'))).join('')}</select></label>` : ''}
            <label>Сортировка<select id="place-sort" aria-label="Порядок мест">${option('default','По плану')}${food ? option('rating','По оценке Tabelog') + option('price','Сначала дешевле') : ''}${option('name','По названию')}</select></label>
          </div>
        </details>
      </div>
      <div class="catalog-tags"></div>
      <p class="catalog-prices" hidden></p>
      <div class="results-toolbar"><span id="place-results-count" role="status" aria-atomic="true"></span>
        <span class="catalog-shortcut"></span>
        <button type="button" class="button" data-action="clear-place-filters">Снять фильтры</button>
      </div>
      <div id="places-grid" class="places-grid"></div>
      <div class="empty-state" hidden></div>
      <div class="catalog-footer">${footer}</div>
    </div>`;

    const root = main.firstElementChild;
    const find = selector => root.querySelector(selector);
    const grid = find('#places-grid');
    const controls = Object.fromEntries([...root.querySelectorAll('select,input')].map(el=>[el.id.slice(6),el]));
    const count = find('#place-results-count');
    const reset = find('[data-action="clear-place-filters"]');
    const tags = find('.catalog-tags');
    const empty = find('.empty-state');
    const shortcut = find('.catalog-shortcut');
    const cache = new Map();
    let displayedDate;
    const context = () => [city(),shared.area,shared.date,day.date].join('/');
    if (local.context !== context()) resetScroll();

    // Remove only disappearing results. Keep matching buttons, images and focus intact.
    function showResults(results) {
      const missing = results.filter(item => !cache.has(item.id));
      if (missing.length) {
        const template = document.createElement('template');
        template.innerHTML = missing.map(item => card(item,displayedDate)).join('');
        for (const node of template.content.children) cache.set(node.dataset.entry,node);
        if (!grid.childElementCount && missing.length === results.length) {
          grid.append(template.content);
          return;
        }
      }
      const shown = new Set(results.map(item => item.id));
      for (const node of Array.from(grid.children)) {
        if (!shown.has(node.dataset.entry)) node.remove();
      }
      let next = grid.firstElementChild;
      const tail = [];
      for (const item of results) {
        const node = cache.get(item.id);
        if (!next) tail.push(node);
        else if (node !== next) grid.insertBefore(node,next);
        else next = next.nextElementSibling;
      }
      if (tail.length) grid.append(...tail);
    }

    function update() {
      const filters = {...local, ...shared, city:city()};
      const results = core.filterPlaces(items, filters);
      const n = results.length;
      count.textContent = n + (n === items.length ? ' мест' : ' из ' + items.length);
      reset.hidden = !local.query && filters.city === 'all' && shared.date === 'all' && !tags.childElementCount;
      shortcut.hidden = !!local.query || !!tags.childElementCount || !n;
      showResults(results);
      empty.hidden = !!n;
      if (n) return;
      const more = overrides => core.filterPlaces(items,{...filters,...overrides}).length;
      const areaMatches = shared.area !== 'all' && more({area:'all'});
      const cityMatches = filters.city !== 'all' && more({city:'all', area:'all'});
      const dateMatches = shared.date !== 'all' && more({date:'all'});
      const expand = (key,label) => `<button type="button" class="button" data-expand="${key}">${label}</button>`;
      empty.innerHTML = `<strong>Здесь ничего не нашлось</strong>
        ${areaMatches ? expand('area','Во всех районах · '+areaMatches)
          : cityMatches ? expand('city','Искать во всех городах · '+cityMatches)
          : dateMatches ? expand('date','Показать за все даты · '+dateMatches)
          : '<p>Измените запрос или снимите фильтры.</p>'}`;
    }

    function sync() {
      local.context = context();
      const selected = selectedDay() || day;
      if (displayedDate !== selected.date) {
        displayedDate = selected.date;
        cache.clear();
        grid.replaceChildren();
      }
      const currentCity = city();
      if (currentCity === 'all') delete document.body.dataset.city;
      else document.body.dataset.city = currentCity === 'Disneyland' ? 'tokyo' : currentCity.toLowerCase();
      const areas = items.filter(item => currentCity === 'all' || item.city === currentCity).map(item=>item.area);
      if (shared.area !== 'all') areas.push(shared.area);
      controls.area.innerHTML = option('all','Все районы') + choices(areas);
      const filters = {...local, ...shared, city:currentCity};
      for (const [key,control] of Object.entries(controls)) control.value = filters[key];
      tags.innerHTML = ['area','dish','category','budget','sort'].filter(key => controls[key] && filters[key] !== (defaults[key] || 'all'))
        .map(key => {
          const label = esc(controls[key].selectedOptions[0].textContent);
          return `<button type="button" data-expand="${key}" aria-label="Убрать фильтр · ${label}">${label}${icon('close')}</button>`;
        }).join('');
      const prices = find('.catalog-prices');
      prices.hidden = local.budget === 'all' && local.sort !== 'price';
      prices.textContent = local.budget !== 'all'
        ? 'По верхней границе сметы на человека. Места без такой оценки скрыты.'
        : 'По верхней границе сметы на человека. Места без такой оценки идут в конце.';
      shortcut.innerHTML = food && !['planned','extra'].includes(shared.date) &&
        (currentCity === 'all' || items.some(item => item.city === currentCity && item.dates.includes(selected.date)))
        ? mealLink(selected) : '';
      update();
    }

    controls.query.addEventListener('input', () => { local.query = controls.query.value; update(); });
    root.addEventListener('change', event => {
      if (!event.target.matches('select')) return;
      const key = event.target.id.slice(6);
      if (key === 'city') shared.area = 'all';
      (Object.hasOwn(shared,key) ? shared : local)[key] = event.target.value;
      sync();
    });
    root.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      const key = target.dataset.expand;
      if (target === reset) {
        Object.assign(local,defaults);
        Object.assign(shared,{city:'all', area:'all', date:'all'});
      } else if (key) {
        if (key === 'city') shared.area = 'all';
        if (key === 'date') shared.city = city();
        (Object.hasOwn(shared,key) ? shared : local)[key] = defaults[key] || 'all';
      } else return;
      sync();
      controls.query.focus({preventScroll:true});
    });
    sync();
  }
  // Skipped cards have estimated heights. A pixel offset alone drifts after a long scroll.
  function anchor(grid) {
    if (!grid || !window.scrollY) return;
    for (const card of grid.children) {
      const {top,bottom} = card.getBoundingClientRect();
      if (bottom > 80) return {id:card.dataset.entry,top};
    }
  }
  function restore(grid, saved) {
    const card = grid?.querySelector('[data-entry="' + CSS.escape(saved.id) + '"]');
    if (!card) return false;
    const align = () => window.scrollBy({top:card.getBoundingClientRect().top - saved.top,behavior:'instant'});
    align();
    // Let the browser lay out the newly visible rows before correcting their true height.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (card.isConnected) align(); }));
    return true;
  }
  return {mount,anchor,restore};
}());
