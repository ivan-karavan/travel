(function () {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const json = id => JSON.parse(document.getElementById(id).textContent);
  const core = window.PlannerCore;
  const trip = json('trip-state');
  const places = json('places-data').places;
  const walks = json('walks-data').segments;
  const schedule = json('schedule-data');
  const cityAtlas = json('city-atlas-data');
  const source = $('#source-document');
  const sourceMain = $('#tab-content', source);
  const panels = $$('.tab-panel', source);
  const main = $('#workspace');
  const dialog = $('#place-dialog');
  const money = amount => new Intl.NumberFormat('ru-RU').format(amount) + ' ₽';
  const dateLabel = (date, options = {}) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', ...options }).format(new Date(date + 'T12:00:00Z'));
  const cityNames = { Tokyo: 'Токио', Hakone: 'Хаконэ', Kyoto: 'Киото', Osaka: 'Осака', Nara: 'Нара', Nikko: 'Никко', Moscow: 'Москва', Disney: 'Disneyland' };
  const cityName = city => cityNames[city] || city;
  const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (window.PlannerIcons[name] || window.PlannerIcons.pin) + '</svg>';
  const duration = (range, coarse = false) => core.formatDuration(range, coarse);
  places.forEach(place => { place.searchText = cityName(place.city); });

  const titles = ['Полёт в Японию', 'Здравствуй, Токио', 'Киёсуми и Асакуса', 'День в Disneyland', 'Сады Синдзюку', 'Мэйдзи и энергия Сибуи', 'Токио или горный Никко', 'Гиндза и Маруноути', 'Из Токио в Хаконэ', 'День без спешки', 'Поезд в Киото', 'Тории и старые улицы', 'Северная Арасияма', 'Дневная поездка в Нару', 'Осака и переезд в KIX', 'Домой через Кансай'];
  const dayRows = Array.from($('#route table', source).tBodies[0].rows);
  const days = dayRows.map((row, i) => {
    const date = '2027-05-' + String(i + 8).padStart(2, '0');
    const stay = trip.lodgings.find(hotel => date >= hotel.checkin && date < hotel.checkout);
    return { date, number: i + 1, title: titles[i], pace: row.cells[1].textContent.trim(), description: row.cells[2].textContent.trim(), city: stay?.city || (i === 0 ? 'Moscow' : 'Osaka'), stay, walks: walks.filter(walk => walk.date === date), variants: schedule.days?.find(day => day.date === date)?.variants || [] };
  });
  const hotelRows = Array.from($('#stays table', source).tBodies[0].rows).map(row => Array.from(row.cells).map(cell => cell.innerHTML));
  const prepRows = Array.from($('#next > .table-wrap table', source).tBodies[0].rows).map(row => Array.from(row.cells).map(cell => cell.innerHTML));
  const hashText = text => Array.from(text).reduce((hash, char) => ((hash * 31 + char.charCodeAt(0)) >>> 0), 0).toString(36);
  const tasks = $$('#next > ul.checklist > li', source).map(node => ({ id: 'task-' + hashText(node.textContent.trim()), text: node.textContent.trim(), html: node.innerHTML, node }));
  let storage = null;
  try { storage = localStorage; } catch { /* The checklist stays usable in memory. */ }
  const store = core.createChecklistStore(storage, tasks.map(task => task.id));
  let state = store.read();
  let activeView = 'overview';
  let selectedDate = '2027-05-10';
  let itineraryCity = 'all';
  let variantId = '';
  let guideKey = 'route';
  let activePanel = null;
  let panelSlot = null;
  let taskFilter = 'remaining';
  let placeFilters = { city: 'all', category: 'all', query: '', sort: 'default' };
  let itineraryMode = 'map';
  let placeCityChosen = false;
  let filtersOpen = false;
  const mapSelections = new Map();
  const viewSnapshots = new Map();
  let renderedKey = '';
  const utilityParking = $('#utility-parking');
  const settingsTools = $('#settings-tools');
  let currentMap = null;
  let pendingFocus = null;
  const nav = [['itinerary', 'Маршрут', 'route'], ['places', 'Места', 'bowl'], ['reference', 'Гид', 'book'], ['overview', 'Поездка', 'overview']];
  const viewLabels = {overview:'Поездка', itinerary:'Маршрут', places:'Места', lodging:'Жильё', estimate:'Бюджет', tasks:'Подготовка', reference:'Гид', guide:'Подробный план', settings:'Офлайн и настройки', days:'Все дни'};
  const budgetLabels = { housing: 'Жильё и купальни', flights: 'Международные перелёты', home_airport_transport: 'Москва ↔ Шереметьево', food: 'Еда', transport: 'Транспорт в Японии', activities: 'Disneyland и посещения', visa_insurance_connectivity: 'Виза, страховки и связь', shopping: 'Шоппинг', reserve: 'Резерв' };
  const kindLabels = { walking: 'Пешком', transport: 'Переезд', visit: 'На месте', meal: 'Еда', buffer: 'Запас времени', rest: 'Отдых' };

  tasks.forEach(task => {
    const text = document.createElement('span');
    text.className = 'task-copy';
    while (task.node.firstChild) text.append(task.node.firstChild);
    const input = document.createElement('input');
    input.type = 'checkbox'; input.dataset.task = task.id; input.id = 'reference-' + task.id;
    input.setAttribute('aria-label', task.text);
    task.node.classList.add('interactive-task');
    task.node.append(input, text);
  });
  $$('a[href^="http"]', source).forEach(link => { link.target = '_blank'; link.rel = 'noopener noreferrer'; });

  function moveContents(from, into) { while (from.firstChild) into.append(from.firstChild); }
  function adaptTables() {
    $$('table', source).forEach(table => {
      const headings = table.tHead ? Array.from(table.tHead.rows[table.tHead.rows.length - 1].cells).map(cell => cell.textContent.trim()) : [];
      const list = document.createElement('div');
      list.className = 'reference-list'; list.setAttribute('role', 'list');
      if (table.id) list.id = table.id;
      if (table.caption) {
        const caption = document.createElement('p'); caption.className = 'reference-caption';
        moveContents(table.caption, caption); list.append(caption);
      }
      const rows = Array.from(table.tBodies).flatMap(body => Array.from(body.rows));
      rows.forEach(row => {
        const cells = Array.from(row.cells);
        if (!cells.length) return;
        const card = document.createElement('article');
        card.className = 'reference-card' + (row.classList.contains('total') ? ' reference-total' : '');
        card.setAttribute('role', 'listitem');
        if (row.id) card.id = row.id;
        const title = document.createElement('div'); title.className = 'reference-card-heading';
        title.setAttribute('role', 'heading'); title.setAttribute('aria-level', '3');
        if (cells[0].id) title.id = cells[0].id;
        moveContents(cells[0], title); card.append(title);
        const details = document.createElement('dl');
        cells.slice(1).forEach((cell, index) => {
          const term = document.createElement('dt'); term.textContent = headings[index + 1] || 'Подробности';
          const value = document.createElement('dd'); value.className = 'reference-value';
          if (cell.id) value.id = cell.id;
          moveContents(cell, value); details.append(term, value);
        });
        card.append(details); list.append(card);
      });
      const wrapper = table.parentElement;
      table.replaceWith(list);
      if (wrapper.classList.contains('table-wrap')) { wrapper.classList.remove('table-wrap'); wrapper.classList.add('reference-group'); }
    });
  }
  adaptTables();
  const guideIndex = panels.map(panel => ({ key: panel.id.slice(6), label: trip.navigation_tabs.find(tab => panel.id === 'panel-' + tab.id).label, text: panel.textContent.replace(/\s+/g, ' ').trim() }));
  $('#primary-nav').innerHTML = nav.map(([key, title, symbol]) => `<a href="#${key}" data-nav="${key}">${icon(symbol)}<span>${title}</span></a>`).join('');
  $$('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

  function toast(message) {
    const node = $('#toast'); node.textContent = message; node.classList.add('visible');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('visible'), 5000);
  }
  function progress() {
    const done = tasks.filter(task => state.tasks[task.id]).length;
    tasks.forEach(task => { task.node.classList.toggle('done', !!state.tasks[task.id]); $('[data-task]', task.node).checked = !!state.tasks[task.id]; });
    return { done, total: tasks.length, percent: Math.round(done / tasks.length * 100) };
  }
  function head(title, description = '') { return `<div class="page-heading"><h2>${title}</h2>${description ? `<p>${description}</p>` : ''}</div>`; }
  function button(label, attrs = '', symbol = '') { return `<button type="button" class="button" ${attrs}>${symbol ? icon(symbol) : ''}${label}</button>`; }
  function link(label, hash, symbol = '') { return `<a class="text-link" href="#${hash}">${symbol ? icon(symbol) : ''}${label}</a>`; }
  function sectionHead(title, hash, label) { return `<div class="section-heading"><h2>${title}</h2>${hash ? link(label, hash) : ''}</div>`; }
  function taskRow(task) { return `<div class="task-row ${state.tasks[task.id] ? 'is-complete' : ''}"><input type="checkbox" id="check-${task.id}" data-task="${task.id}" aria-label="${esc(task.text)}" ${state.tasks[task.id] ? 'checked' : ''}><div class="task-copy">${task.html}</div></div>`; }
  function dayCity(day) { return day.date === '2027-05-21' ? 'Нара' : day.date === '2027-05-23' ? 'Кансай → Москва' : day.date === '2027-05-14' && variantId.startsWith('nikko') ? 'Никко' : cityName(day.city); }
  function selectedVariant(day) { return day.variants.find(item => item.id === variantId) || day.variants[0]; }
  function bookingTag(booking) { return booking ? `<span class="booking-tag booking-${booking.level === 'recommended' ? 'recommended' : 'required'}">${esc(booking.label)}</span>` : ''; }
  const foodBookings = { matsukume: {label:'Ужин: бронь накануне',level:'required'}, kaikaya_by_the_sea: {label:'Выходные вечером: нужна бронь',level:'required'} };
  function variantWalks(day, variant) {
    if (day.date === '2027-05-14') return day.walks.filter(walk => variant?.id === 'tokyo' ? !walk.id.startsWith('nikko') : variant?.id === 'nikko_yumoto' ? /yumoto|yunoko/.test(walk.id) : /chuzenji/.test(walk.id));
    if (day.date === '2027-05-22') return day.walks.filter(walk => variant?.id === 'short' ? walk.id === 'osaka-late-arrival' : walk.id !== 'osaka-late-arrival');
    return day.walks;
  }

  function menuRow(title, description, hash, symbol = 'chevron') {
    return `<a class="menu-row" href="#${hash}">${icon(symbol)}<span><strong>${title}</strong><small>${description}</small></span>${icon('chevron')}</a>`;
  }
  function renderOverview() {
    const p = progress();
    main.innerHTML = head('Япония', '8–23 мая 2027 · двое') + `<p class="trip-cities">Токио → Хаконэ → Киото → Осака</p><div class="menu-list">
      ${menuRow('Все дни', '16 дней · 14 ночей', 'days', 'route')}
      ${menuRow('Жильё', '4 плановых варианта', 'lodging', 'bed')}
      ${menuRow('Бюджет', money(core.calculateBudget(trip.budget_rub).total) + ' · ориентир на двоих', 'estimate', 'wallet')}
      ${menuRow('Подготовка', 'Выполнено ' + p.done + ' из ' + p.total, 'tasks', 'checklist')}
      ${menuRow('Офлайн и настройки', 'Тема, установка, перенос отметок', 'settings', 'download')}
      </div><p class="view-footnote">Жильё и билеты — плановые варианты. Цены указаны как ориентиры сметы.</p>`;
  }
  function renderDays() {
    main.innerHTML = `<p class="view-intro">8–23 мая 2027 · 16 дней</p><div class="days-list">${days.map(day => menuRow(dateLabel(day.date), esc(day.title) + (day.variants.length > 1 ? ' · есть варианты' : ''), 'day/' + day.date, 'route')).join('')}</div>`;
  }
  function offlineStatus() {
    const build = $('meta[name="app-build"]')?.content;
    if (!build || build === 'development' || !('serviceWorker' in navigator) || !window.isSecureContext || location.protocol === 'file:') return 'Офлайн-копия здесь недоступна. Для работы без сети установите опубликованное приложение.';
    return $('#pwa-status').textContent;
  }
  function renderSettings() {
    main.innerHTML = `<section class="settings-section"><h2>План на устройстве</h2><p id="settings-offline-status">${esc(offlineStatus())}</p>${button('Установка и офлайн', 'data-action="offline-help"', 'download')}<p class="view-footnote">Карта города, адреса и справочник доступны без сети. Для Google Maps и сайтов бронирования нужен интернет.</p></section><section class="settings-section"><h2>Внешний вид и установка</h2><div id="settings-controls"></div></section><div class="menu-list">${menuRow('Перенести чеклист', 'Скачать или загрузить отметки', 'tasks', 'checklist')}</div>`;
    $('#settings-controls').append(settingsTools);
  }
  function renderReferenceHub() {
    main.innerHTML = `<div class="menu-list">
      ${menuRow('Разговорник', 'Фразы и произношение', 'reference/phrases', 'people')}
      ${menuRow('Районы и карты', 'Ориентация в Токио', 'reference/tokyo', 'pin')}
      ${menuRow('Еда Японии', '20 блюд · названия, состав и иллюстрации', 'reference/food', 'bowl')}
      </div><h2 class="group-title">Практическое</h2><div class="menu-list">
      ${menuRow('Транспорт и аэропорты', 'Перелёты, поезда и метро', 'guide/transport')}
      ${menuRow('Покупки и tax-free', 'Магазины, багаж и ввоз', 'guide/shopping')}
      ${menuRow('Документы, деньги и связь', 'Въезд, страховка и интернет', 'guide/preparation')}
      ${menuRow('Помощь и контакты', 'Полезные номера и страховка', 'guide/money-insurance')}
      ${menuRow('Весь подробный план', 'Все главы, условия и источники', 'guide/route')}
      </div>`;
  }

  function timePlan(variant) {
    if (!variant) return '';
    const total = core.summarizeTiming(variant);
    const parts = [['walking', 'Внешняя ходьба'], ['transport', 'Переезды'], ['visit', 'На месте'], ['meal', 'Еда']].filter(([key]) => total.categories[key]?.[1]);
    const references = [...new Set([...(variant.sources || []), ...variant.blocks.flatMap(block => block.sources || [])])];
    return `<details class="time-plan"><summary>Основная программа · ≈ ${duration(total.total, true)}</summary><div class="time-breakdown">${parts.map(([key, label]) => `<div><span>${label}</span><strong>${duration(total.categories[key])}</strong></div>`).join('')}</div></details><p class="free-time">${esc(variant.free_time)}</p>
      <ol class="program-blocks">${variant.blocks.map(block => `<li class="program-block ${block.optional ? 'optional' : ''}"><div><span class="block-kind">${kindLabels[block.kind] || 'Программа'}${block.optional ? ' · по желанию' : block.skippable ? ' · можно пропустить' : ''}</span><strong>${esc(block.title)}</strong>${bookingTag(block.booking)}</div><span class="block-duration">${duration(block.minutes)}</span>${block.note ? `<p>${esc(block.note)}</p>` : ''}</li>`).join('')}</ol>
      <details class="timing-method"><summary>Как посчитано время</summary><p>${esc(schedule.timing_note)}</p><ul>${references.map(url => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(url).hostname.replace(/^www\./, ''))}${url.includes('google.com/maps') ? ' · маршрут' : ''}</a></li>`).join('')}</ul></details>`;
  }

  function mapCard(marker) {
    const point = marker.point;
    const place = core.matchPlace(point, places);
    const url = place?.google_maps_url || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point.query);
    if (!place && marker.type !== 'hotel') return undefined;
    return `<div class="map-card-heading"><strong>${esc(point.name)}</strong>${place?.tabelog_score ? `<a class="rating" href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog ${esc(place.tabelog_score)}</a>` : ''}</div><p class="map-card-meta">${esc(place?.category || 'Отель')} · № ${marker.numbers.join(', ')}${marker.optional ? ' · по желанию' : ''}</p><p class="map-card-price">${place ? esc(place.budget_jpy_text || 'Цена не указана') : 'Ночёвка · плановый вариант'}</p>${place ? bookingTag(foodBookings[place.id]) + `<p class="map-card-note">${esc(place.notes)}</p>` : ''}<div class="map-card-actions"><a class="button primary-button" href="${esc(url)}" data-external-map target="_blank" rel="noopener noreferrer">Маршрут</a>${place ? button('Подробнее', `data-place="${place.id}"`) : link('Жильё', 'lodging')}</div>`;
  }
  function itineraryMapOptions() {
    const key = selectedDate + '/' + variantId;
    if (!mapSelections.has(key)) mapSelections.set(key, {});
    return {idPrefix:'itinerary-', selection:mapSelections.get(key), renderDetails:mapCard, onSelect(marker, city) { mapSelections.get(key)[city] = marker.indices[0]; }};
  }
  function renderItinerary() {
    const filtered = days.filter(day => itineraryCity === 'all' || day.city === itineraryCity || (itineraryCity === 'Nara' && day.date === '2027-05-21'));
    if (!filtered.some(day => day.date === selectedDate)) { selectedDate = filtered[0].date; variantId = ''; }
    const day = days.find(day => day.date === selectedDate), variant = selectedVariant(day);
    variantId = variant?.id || '';
    const selectedWalks = variantWalks(day, variant);
    main.innerHTML = `<div class="day-picker"><label class="sr-only" for="day-selector">День поездки</label><select id="day-selector" aria-label="День поездки">${filtered.map(item => `<option value="${item.date}" ${item.date === day.date ? 'selected' : ''}>${dateLabel(item.date)} · ${item.date === day.date ? esc(dayCity(day)) : cityName(item.city)}</option>`).join('')}</select>${link('Все дни', 'days')}</div><h2 class="itinerary-title">${esc(day.title)}</h2>
      ${day.variants.length > 1 ? `<label class="variant-label">Программа дня<select id="day-variant" aria-label="Вариант дня">${day.variants.map(item => `<option value="${item.id}" ${item.id === variantId ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>` : ''}
      <div class="itinerary-tabs" aria-label="Вид маршрута">${[['map','Карта'],['program','Программа']].map(([mode,label]) => button(label, `data-itinerary-mode="${mode}" aria-pressed="${itineraryMode === mode}"`)).join('')}</div>
      <section id="itinerary-map" class="itinerary-map" ${itineraryMode !== 'map' ? 'hidden' : ''}>${variant?.map_points?.length ? window.DayMap.render(variant.map_points, cityAtlas, itineraryMapOptions()) : '<p>Для этого дня смотрите программу и переходы.</p>'}${button('Карта всего дня', 'data-action="day-map"', 'route')}</section>
      <section class="day-detail" ${itineraryMode !== 'program' ? 'hidden' : ''}><div class="day-detail-top"><span>${dateLabel(day.date, { weekday:'long' })} · ${dayCity(day)}</span><span class="pace-tag">${esc(day.pace)}</span></div><details class="day-summary"><summary>Описание дня</summary><p class="day-description">${esc(variant?.summary || day.description)}</p></details>${timePlan(variant)}
      ${selectedWalks.length ? `<h3 class="walks-heading">Переходы и карты</h3>${selectedWalks.map(walk => {
        const timing = schedule.segments?.[walk.id];
        return `<details class="walk-card"><summary><strong>${esc(walk.title)}</strong>${timing ? `<span>${walk.mode === 'walking' ? 'Переходы' : 'Переезд'}: ${duration(timing.travel_minutes)}${timing.google_distance_km ? ' · ' + String(timing.google_distance_km).replace('.', ',') + ' км' : ''}</span>` : ''}</summary><p>${esc(walk.description_ru)}</p>${timing?.note ? `<p class="walk-time-note">${esc(timing.note)}</p>` : ''}<ol class="walk-stops">${walk.points.map((point,index) => `<li><button type="button" class="stop-name" data-walk-map="${walk.id}" data-point="${index}">${esc(point.name)}</button>${point.note ? `<p>${esc(point.note)}</p>` : ''}</li>`).join('')}</ol>${walk.cautions_ru ? `<p class="walk-caution">${esc(walk.cautions_ru)}</p>` : ''}<div class="walk-actions">${button('Карта остановок', `data-walk-map="${walk.id}"`, 'pin')}<a class="text-link" href="${esc(walk.google_maps_url)}" data-external-map target="_blank" rel="noopener noreferrer">Маршрут в Google Maps</a></div></details>`;
      }).join('')}` : ''}</section>
      ${day.stay ? `<div class="stay-inline">${icon('bed')}<div><span>Ночёвка · плановый вариант</span><strong>${esc(day.stay.preferred)}</strong></div>${link('Жильё', 'lodging')}</div>` : ''}
      <details class="route-filter"><summary>Город маршрута</summary><select id="itinerary-city" aria-label="Город маршрута"><option value="all">Все города</option>${['Tokyo','Hakone','Kyoto','Nara','Osaka'].map(city => `<option value="${city}" ${itineraryCity === city ? 'selected' : ''}>${cityName(city)}</option>`).join('')}</select></details>`;
    if (variant?.map_points?.length) {
      const map = $('#itinerary-map');
      window.DayMap.mount(map, variant.map_points, cityAtlas, itineraryMapOptions());
      $('.dm-hint', map)?.remove();
      const legend = $('.dm-legend', map);
      if (legend) { const details = document.createElement('details'); details.className='map-legend'; details.innerHTML='<summary>Обозначения карты</summary>'; legend.replaceWith(details); details.append(legend); }
    }
  }

  function renderPlaces() {
    if (!placeCityChosen) {
      const day = days.find(item => item.date === selectedDate);
      const city = dayCity(day);
      placeFilters.city = places.find(place => cityName(place.city) === city)?.city || 'all';
      placeCityChosen = true;
    }
    main.innerHTML = `<div class="field-search">${icon('search')}<input id="place-query" type="search" value="${esc(placeFilters.query)}" placeholder="Блюдо, место или район" aria-label="Найти место"></div><details class="place-filters" ${filtersOpen ? 'open' : ''}><summary>Фильтры и сортировка</summary><div class="places-toolbar"><select id="place-city" aria-label="Город еды"><option value="all">Все города</option>${[...new Set(places.map(place => place.city))].map(city => `<option value="${esc(city)}" ${placeFilters.city === city ? 'selected' : ''}>${cityName(city)}</option>`).join('')}</select><select id="place-category" aria-label="Тип места"><option value="all">Все типы</option>${[...new Set(places.map(place => place.category))].map(category => `<option ${placeFilters.category === category ? 'selected' : ''}>${esc(category)}</option>`).join('')}</select><select id="place-sort" aria-label="Порядок мест"><option value="default">По плану</option><option value="rating">По оценке Tabelog</option><option value="name">По названию</option></select></div></details><div class="results-toolbar"><span id="place-results-count" role="status"></span>${button('Снять фильтры','data-action="clear-place-filters"')}</div><div id="places-grid" class="places-grid"></div><p class="view-footnote"><a href="maps/japan-food-places.csv" download>CSV для My Maps</a> · ${link('Подробности питания', 'guide/food')}</p>`;
    $('#place-sort').value = placeFilters.sort;
    $('.place-filters').addEventListener('toggle', event => { filtersOpen = event.currentTarget.open; });
    updatePlaces();
  }

  function updatePlaces() {
    const filtered = core.filterPlaces(places, placeFilters);
    const scope = [placeFilters.city === 'all' ? 'Все города' : cityName(placeFilters.city), placeFilters.category === 'all' ? '' : placeFilters.category, placeFilters.sort === 'rating' ? 'по Tabelog' : placeFilters.sort === 'name' ? 'по названию' : 'по плану'].filter(Boolean).join(' · ');
    $('#place-results-count').textContent = scope + ' · ' + filtered.length + ' из ' + places.length;
    $('#places-grid').innerHTML = filtered.map(place => `<article class="place-card"><div class="place-card-top"><h3><button type="button" class="place-title" data-place="${place.id}">${esc(place.name)}</button></h3>${place.tabelog_score ? `<a class="rating" href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog ${esc(place.tabelog_score)}</a>` : ''}</div><p class="place-meta">${cityName(place.city)} · ${esc(place.category)}</p><p class="place-list-price">${esc(place.budget_jpy_text || 'Цена не указана')}</p>${bookingTag(foodBookings[place.id])}<p class="place-conditions">${esc(place.notes)}</p></article>`).join('') || `<div class="empty-state"><h3>Подходящих мест нет</h3><p>Попробуйте другой запрос или город.</p>${button('Снять фильтры', 'data-action="clear-place-filters"')}</div>`;
  }

  function renderLodging() {
    main.innerHTML = head('Где остановиться', '14 ночей. Все номера — плановые варианты, условия зависят от тарифа.') + `<div class="lodging-grid">${trip.lodgings.map((hotel, index) => {
      const row = hotelRows[index]; const temp = document.createElement('div'); temp.innerHTML = row[1];
      const anchor = $('a', temp);
      const offer = anchor?.href;
      anchor?.remove();
      const room = temp.textContent.replace(hotel.preferred, '').trim();
      return `<article class="lodging-card"><div class="lodging-card-top"><strong>${cityName(hotel.city)}</strong><span>${dateLabel(hotel.checkin)} – ${dateLabel(hotel.checkout)} · ${hotel.nights} ${hotel.nights === 1 ? 'ночь' : hotel.nights < 5 ? 'ночи' : 'ночей'}</span></div><h3>${esc(hotel.preferred)}</h3>${bookingTag({label:"Нужна бронь",level:"required"})}<p class="lodging-room">${esc(room)}</p><div class="lodging-price"><span>Ориентир за проживание</span><strong>${row[2]}</strong></div><div class="stay-terms">${row[3]}</div><div class="lodging-actions">${button('Карта', `data-hotel-map="${index}"`, 'pin')}${offer ? `<a class="text-link" href="${esc(offer)}" target="_blank" rel="noopener noreferrer">Тарифы на даты</a>` : ''}${link('Подробности и альтернативы', 'guide/' + (hotel.city === 'Hakone' ? 'hakone' : 'stays'))}</div></article>`;
    }).join('')}</div>`;
  }
  function showBudgetScenario() {
    const yen = trip.budget_jpy, rub = trip.budget_rub;
    const field = (name, label, value, min = 0) =>
      `<label>${label}<input type="number" step="any" min="${min}" required name="${name}" value="${value}"></label>`;
    openDialog('Расчёт поездки', `<form class="budget-scenario">
      ${field('rate', 'Курс за ¥100, ₽', Math.round(trip.budget_conversion_rub_per_jpy * 10000) / 100, 0.01)}
      ${field('air', 'Перелёт за двоих, ₽', rub.flights)}
      ${field('stay', 'Жильё со сборами и купальнями, ¥', yen.housing)}
      ${field('food', 'Еда на двоих, ¥', yen.food)}
      ${field('shopping', 'Покупки, ₽', rub.shopping)}
      <label><input name="nikko" type="checkbox"> Включить Никко (+¥19 200)</label>
      <output aria-live="polite"></output>
      <p>Пробный расчёт не меняет основную смету. При закрытии значения сбросятся.</p>
    </form>`);
    const form = $('.budget-scenario', dialog);
    const result = $('output', form);
    function calculate() {
      if (!form.checkValidity()) { result.textContent = 'Заполните все поля допустимыми суммами.'; return; }
      const fields = form.elements;
      const japan = fields.stay.valueAsNumber + fields.food.valueAsNumber + yen.transport + yen.activities + (fields.nikko.checked ? yen.optional_nikko : 0);
      const base = fields.air.valueAsNumber + rub.home_airport_transport + rub.visa_insurance_connectivity + rub.reserve + japan * fields.rate.valueAsNumber / 100;
      const total = base + fields.shopping.valueAsNumber;
      const maxShopping = Math.floor(600000 - base);
      result.textContent = 'Итого ' + money(Math.round(total)) + '. ' + (maxShopping >= 0
        ? 'Лимит покупок при бюджете 600 000 ₽ — ' + money(maxShopping) + '.'
        : 'Даже без покупок сверх лимита ' + money(-maxShopping) + '.');
    }
    form.addEventListener('submit', event => event.preventDefault());
    form.addEventListener('input', calculate);
    calculate();
  }

  function renderBudget() {
    const estimate = core.calculateBudget(trip.budget_rub);
    main.innerHTML = head('Смета поездки', 'Ориентиры на двоих. Это план расходов, а не оплаченные бронирования.') + `<section class="budget-card"><div class="budget-total-heading"><span>Общий ориентир</span><strong id="budget-total">${money(estimate.total)}</strong><p>Целевой диапазон 500 000–600 000 ₽</p>${button('Рассчитать свой вариант', 'data-action="budget-scenario"')}</div><dl class="budget-list">${Object.entries(estimate.categories).map(([key, amount]) => `<div><dt>${budgetLabels[key]}</dt><dd>${money(amount)}</dd></div>`).join('')}</dl></section><p class="view-footnote">Курс расчёта ¥100 ≈ 55 ₽. Покупки и резерв включены. Никко — за отдельную плату. ${link('Условия и сценарии сметы', 'guide/budget')}</p>`;
  }
  function renderReference(section) {
    if (!section) { renderReferenceHub(); return; }
    main.innerHTML = window.TravelGuide.render(section);
    window.TravelGuide.mount();
  }
  function renderTasks() {
    const p = progress();
    const filtered = tasks.filter(task => taskFilter === 'all' || (taskFilter === 'done' ? state.tasks[task.id] : !state.tasks[task.id]));
    main.innerHTML = head('Подготовка к поездке', `Выполнено ${p.done} из ${p.total} задач`) + `<div class="progress-track"><span style="width:${p.percent}%"></span></div><div class="task-filters">${[['all', 'Все'], ['remaining', 'Осталось'], ['done', 'Готово']].map(([key, title]) => `<button type="button" class="filter-pill ${taskFilter === key ? 'active' : ''}" data-task-filter="${key}" aria-pressed="${taskFilter === key}">${title}</button>`).join('')}</div><section class="tasks-card">${filtered.map(taskRow).join('') || '<p>В этом списке пока нет задач.</p>'}</section><details class="checklist-transfer"><summary>Перенести чеклист</summary><p>Отметки хранятся в этом браузере. Скачайте их для переноса в установленное приложение или на другое устройство.</p><div>${button('Скачать чеклист', 'data-action="export-checklist"', 'download')}${button('Загрузить чеклист', 'data-action="import-checklist"', 'upload')}</div></details><details class="prep-calendar"><summary>Календарь подготовки</summary><ol>${prepRows.map(row => `<li><strong>${row[0]}</strong><p>${row[1]}</p></li>`).join('')}</ol></details><div class="prep-shortcuts">${link('Виза и въезд', 'guide/visa', 'book')}${link('Приложения и карты', 'guide/apps', 'pin')}${link('Связь', 'guide/connectivity', 'people')}</div>`;
  }

  function restoreGuide() { if (activePanel) { panelSlot.replaceWith(activePanel); activePanel = null; panelSlot = null; } }
  function renderGuide(target = 'route') {
    const node = document.getElementById(target) || document.getElementById('panel-' + target);
    const panel = node?.closest('.tab-panel') || panels.find(item => item.id === 'panel-route');
    guideKey = panel.id.slice(6);
    main.innerHTML = `<label class="guide-selector-label">Раздел<select id="guide-selector" aria-label="Раздел справочника">${trip.navigation_tabs.map(tab => `<option value="${tab.id}" ${tab.id === guideKey ? 'selected' : ''}>${tab.label}</option>`).join('')}</select></label><div class="guide-content"></div>`;
    panel.hidden = false; panelSlot = document.createComment('guide-panel-slot'); panel.before(panelSlot);
    $('.guide-content').append(panel); activePanel = panel;
    if (node && node !== panel) {
      if (target !== guideKey && target !== 'panel-' + guideKey) requestAnimationFrame(() => {
        if (!main.contains(node)) return;
        focus(node.tagName === 'DETAILS' ? $('summary', node) : node);
        node.scrollIntoView({ block: 'start' });
      });
    }
  }
  function focus(node) {
    if (!node) return;
    for (let ancestor = node.parentElement; ancestor && ancestor !== main; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === 'DETAILS') ancestor.open = true;
    }
    if (!node.matches('button,a,input,select,summary,[tabindex]')) node.tabIndex = -1;
    node.focus({ preventScroll: true });
    if (node.matches('button,a,input,select,summary')) node.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function navigate(hash, id) { pendingFocus = id || null; if (location.hash === '#' + hash) render(); else location.hash = hash; }
  function snapshotView() {
    if (!renderedKey) return;
    viewSnapshots.set(renderedKey, {scroll:window.scrollY, details:$$('details',main).map(node=>node.open), foodCategory:$('[data-fg-guide]',main)?.dataset.fgCategory, queries:$$('input[type="search"]',main).filter(node=>node.id).map(node=>[node.id,node.value])});
  }
  function render(options = {}) {
    snapshotView();
    restoreGuide();
    if (settingsTools.parentNode !== utilityParking) utilityParking.append(settingsTools);
    let parts; try { parts = decodeURIComponent(location.hash.slice(1)).split('/'); } catch { parts = []; }
    const key = parts[0] || 'itinerary';
    activeView = Object.hasOwn(viewLabels,key) ? key : key === 'day' ? 'itinerary' : 'guide';
    if (key === 'day' && days.some(day=>day.date===parts[1])) { itineraryCity='all'; variantId=''; selectedDate=parts[1]; }
    if (key === 'itinerary' && parts.length > 1) {
      itineraryCity=['Tokyo','Hakone','Kyoto','Osaka','Nara'].includes(parts[1])?parts[1]:'all';
      if(days.some(day=>day.date===parts[2])) { if(selectedDate!==parts[2])variantId=''; selectedDate=parts[2]; }
      variantId=parts[3]||'';
    }
    document.body.dataset.view=activeView;
    ({overview:renderOverview,itinerary:renderItinerary,places:renderPlaces,lodging:renderLodging,estimate:renderBudget,tasks:renderTasks,reference:()=>renderReference(parts[1]),guide:()=>renderGuide(key==='guide'?parts[1]||'route':key),settings:renderSettings,days:renderDays})[activeView]();
    const primary=['lodging','estimate','tasks','settings'].includes(activeView)?'overview':activeView==='guide'?'reference':activeView==='days'?'itinerary':activeView;
    $$('[data-nav]').forEach(node=>{if(node.dataset.nav===primary)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
    const label=viewLabels[activeView];
    $('#current-section').textContent=label;
    const day=days.find(item=>item.date===selectedDate);
    $('#section-detail').textContent=activeView==='itinerary'?dateLabel(day.date)+' · '+dayCity(day):activeView==='reference'&&parts[1]?window.TravelGuide.sectionLabel(parts[1]):activeView==='guide'?trip.navigation_tabs.find(tab=>tab.id===guideKey).label:'Япония · 8–23 мая 2027';
    document.title=label+' · Япония 2027'; progress();
    renderedKey=activeView==='itinerary'?[activeView,selectedDate,variantId,itineraryMode].join('/'):activeView==='reference'?[activeView,parts[1]||''].join('/'):activeView==='guide'?['guide',guideKey,key==='guide'?parts[1]||'route':key].join('/'):activeView;
    const snapshot=viewSnapshots.get(renderedKey);
    if(snapshot){
      $$('details',main).forEach((node,index)=>{node.open=!!snapshot.details[index];});
      if(snapshot.foodCategory)$('[data-fg-filter="'+snapshot.foodCategory+'"]',main)?.click();
      snapshot.queries.forEach(([id,value])=>{const input=document.getElementById(id);if(input&&main.contains(input)){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}});
    }
    if(!options.keepScroll)window.scrollTo({top:snapshot?.scroll||0,behavior:'instant'});
    if(pendingFocus){focus(document.getElementById(pendingFocus));pendingFocus=null;}
    else if(options.focus)focus(main);
  }

  function openDialog(title, html) {
    const heading = $('#place-dialog-title');
    heading.textContent = title; heading.tabIndex = -1;
    $('#place-dialog-content').innerHTML = html;
    if (!dialog.open) dialog.showModal();
    heading.focus({preventScroll:true}); dialog.scrollTop = 0;
  }
  function mapWidget(points, routeUrl, immediate) {
    currentMap = { points, routeUrl, index: 0 };
    const routeOption = new URL(routeUrl).searchParams.get('travelmode') === 'transit' ? '' : '<option value="route">Маршрут целиком</option>';
    return `${points.length > 1 ? `<label class="map-selector">Карта<select id="map-point" aria-label="Остановка на карте">${routeOption}${points.map((point, i) => `<option value="${i}">${esc(point.name)}</option>`).join('')}</select></label>` : ''}<div id="map-canvas" class="map-canvas"></div>${immediate ? '' : button('Показать карту Google', 'data-action="load-map"', 'pin')}<a class="button" href="${esc(routeUrl)}" data-external-map target="_blank" rel="noopener noreferrer">Открыть в Google Maps</a>`;
  }
  function loadMap() {
    const canvas = $('#map-canvas'); if (!canvas || !currentMap) return;
    if (!navigator.onLine) {
      if (currentMap.overview) {
        if (!canvas.querySelector('.dm-atlas')) showDayOverview();
        else setDayMapView('city');
      } else canvas.innerHTML = '<p class="offline-map-message">Сейчас нет интернета. Используйте адреса и список остановок в плане.</p>';
      return;
    }
    if (currentMap.fullDay) {
      setDayMapView('google');
      canvas.innerHTML = `<iframe id="map-frame" title="Google Maps · маршрут дня" src="${esc(core.routeEmbedUrl(currentMap.points))}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
      return;
    }
    const point = currentMap.points[currentMap.index];
    canvas.innerHTML = `<iframe id="map-frame" title="Google Maps · ${esc(point.name)}" src="${esc(core.mapEmbedUrl(point.query))}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
  }
  function showMap(points, routeUrl, title, index = -1) {
    const transit = new URL(routeUrl).searchParams.get('travelmode') === 'transit';
    openDialog(title, mapWidget(points, routeUrl, true)); currentMap.index = Math.max(index, 0); currentMap.fullDay = points.length > 1 && index < 0 && !transit;
    if ($('#map-point')) $('#map-point').value = currentMap.fullDay ? 'route' : String(currentMap.index);
    loadMap();
  }
  function setDayMapView(view) {
    if (!currentMap?.atlas) return;
    $('#day-map-description').textContent = view === 'google' ? 'Google показывает пешую линию. Участки на поезде и метро проходите по программе дня.' : 'Отель, посещаемые места и ключевые станции на схеме города.';
    $$('[data-day-view]', dialog).forEach(button => button.setAttribute('aria-pressed', String(button.dataset.dayView === view)));
  }
  function showDayOverview() {
    const canvas = $('#map-canvas');
    if (!canvas || !currentMap?.overview) return;
    canvas.innerHTML = currentMap.overview;
    if (currentMap.atlas) { window.DayMap.mount(canvas,currentMap.points,cityAtlas); setDayMapView('city'); }
  }
  function showDayMap() {
    const day = days.find(item => item.date === selectedDate), variant = selectedVariant(day);
    const points = variant?.map_points;
    if (!points?.length) return;
    const overview = window.DayMap.render(points,cityAtlas);
    const far = Math.max(...points.map(point => point.lat)) - Math.min(...points.map(point => point.lat)) > .7 || Math.max(...points.map(point => point.lng)) - Math.min(...points.map(point => point.lng)) > .7;
    openDialog(dateLabel(day.date) + ' · ' + variant.label, `<div class="map-tabs">${button('Карта города', 'data-action="day-map-overview" data-day-view="city" aria-pressed="true"')}${points.length > 1 && !far ? button('Маршрут Google', 'data-action="load-map" data-day-view="google" aria-pressed="false"') : ''}</div><p id="day-map-description" class="map-mode-note">Отель, посещаемые места и ключевые станции на схеме города.</p><div id="map-canvas"></div>${!far && points.length > 1 ? `<a class="button" data-external-map target="_blank" rel="noopener noreferrer" href="${esc(core.routeEmbedUrl(points).replace('output=embed&', ''))}">Открыть маршрут в Google Maps</a>` : ''}<ol class="day-map-stops">${points.map(point => `<li>${esc(point.name)}${point.optional ? ' · по желанию' : ''}</li>`).join('')}</ol>`);
    currentMap = {points,fullDay:true,overview,atlas:true};
    showDayOverview();
  }
  function showPlace(id, show = false) {
    const place = places.find(item => item.id === id); if (!place) return;
    const point = { name: place.name, query: place.location_query || place.name + ' ' + place.address };
    openDialog(place.name, `<p class="place-japanese">${esc(place.name_ja)}</p><p class="modal-price">${esc(place.budget_jpy_text || 'Цена не указана')}</p><p>${esc(place.notes)}</p><p class="modal-address">${esc(place.address)}</p>${bookingTag(foodBookings[place.id])}${mapWidget([point], place.google_maps_url, show)}<div class="modal-sources">${place.tabelog_url ? `<a href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog${place.tabelog_score ? ' · ' + esc(place.tabelog_score) : ''}</a>` : ''}${place.official_url ? `<a href="${esc(place.official_url)}" target="_blank" rel="noopener noreferrer">Сайт заведения</a>` : ''}</div><p class="view-footnote">Плановый вариант · цена для сметы</p>`);
    if (show) loadMap();
  }
  function mapFromLink(anchor) {
    if (anchor.hasAttribute('data-external-map')) return false;
    let url; try { url = new URL(anchor.href); } catch { return false; }
    if (!/(^|\.)google\.com$/.test(url.hostname) || !url.pathname.startsWith('/maps')) return false;
    const walk = walks.find(item => item.google_maps_url === anchor.href);
    if (walk) { showMap(walk.points, walk.google_maps_url, walk.title); return true; }
    const query = url.searchParams.get('query') || url.searchParams.get('q');
    if (query) { showMap([{ name: anchor.textContent.trim() || 'Место', query }], anchor.href, 'Место на карте'); return true; }
    return false;
  }

  function showSearch() { $('#search-dialog').showModal(); $('#global-query').value = ''; search(''); $('#global-query').focus(); }
  function search(query) {
    const value = query.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
    const results = value ? [
      ...days.filter(day => (day.title + ' ' + day.description + ' ' + dateLabel(day.date)).toLocaleLowerCase('ru').replace(/ё/g, 'е').includes(value)).slice(0, 4).map(day => ({ hash: 'day/' + day.date, title: dateLabel(day.date) + ' · ' + day.title, label: cityName(day.city) })),
      ...core.filterPlaces(places, { query }).slice(0, 4).map(place => ({ place: place.id, title: place.name, label: cityName(place.city) })),
      ...guideIndex.filter(item => item.text.toLocaleLowerCase('ru').replace(/ё/g, 'е').includes(value)).slice(0, 4).map(item => ({ hash: 'guide/' + item.key, title: item.label, label: 'Справочник' }))
    ] : [{ hash: 'guide/visa', title: 'Виза и документы', label: 'Подготовка' }, { hash: 'day/' + trip.disneyland_date, title: dateLabel(trip.disneyland_date) + ' · Disneyland', label: 'Маршрут' }, { hash: 'guide/transport-intercity', title: 'Поезда между городами', label: 'Транспорт' }];
    $('#search-results').innerHTML = results.map(result => result.place ? `<button type="button" class="search-result" data-search-place="${result.place}"><strong>${esc(result.title)}</strong><span>${esc(result.label)}</span></button>` : `<a class="search-result" data-search-link href="#${result.hash}"><strong>${esc(result.title)}</strong><span>${esc(result.label)}</span></a>`).join('') || '<p class="empty-state">Ничего не нашлось. Попробуйте другое название.</p>';
  }
  function exportChecklist() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(core.sanitizeChecklist(state, tasks.map(task => task.id)), null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'japan-2027-checklist.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Чеклист скачан');
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button,a,[data-action]'); if (!target) return;
    if (target.classList.contains('skip-link')) { event.preventDefault(); focus(main); return; }
    if (target.hasAttribute('data-close-dialog')) target.closest('dialog').close();
    if (target.hasAttribute('data-search-link')) $('#search-dialog').close();
    if (target.dataset.searchPlace) { $('#search-dialog').close(); showPlace(target.dataset.searchPlace); }
    if (target.dataset.place) showPlace(target.dataset.place);
    if (target.dataset.itineraryMode) { itineraryMode=target.dataset.itineraryMode; render({focus:true}); }
    if (target.dataset.placeMap) showPlace(target.dataset.placeMap, true);
    if (target.dataset.walkMap) { const walk = walks.find(item => item.id === target.dataset.walkMap); if (walk) showMap(walk.points, walk.google_maps_url, walk.title, target.dataset.point === undefined ? -1 : Number(target.dataset.point)); }
    if (target.dataset.hotelMap !== undefined) { const hotel = trip.lodgings[Number(target.dataset.hotelMap)]; showMap([{ name: hotel.preferred, query: hotel.preferred }], 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(hotel.preferred), hotel.preferred); }
    if (target.dataset.taskFilter) { taskFilter = target.dataset.taskFilter; renderTasks(); focus($$('[data-task-filter]').find(node => node.dataset.taskFilter === taskFilter)); }
    const action = target.dataset.action;

    if (action === 'search') showSearch();
    if (action === 'load-map') {
      if (currentMap?.atlas && !navigator.onLine) toast('Для Google Maps нужен интернет. Городская карта доступна без сети.');
      loadMap();
    }
    if (action === 'budget-scenario') showBudgetScenario();
    if (action === 'day-map') showDayMap();
    if (action === 'day-map-overview') showDayOverview();
    if (action === 'export-checklist') exportChecklist();
    if (action === 'import-checklist') $('#import-file').click();
    if (action === 'clear-place-filters') { placeFilters = { city: 'all', category: 'all', query: '', sort: 'default' }; renderPlaces(); focus($('#place-query')); }
    if (target.tagName === 'A') {
      if (mapFromLink(target)) { event.preventDefault(); return; }
      if (target.hash && target.origin === location.origin && target.pathname === location.pathname && target.hash === location.hash) { event.preventDefault(); render({ focus: true }); }
    }
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'place-query') { placeFilters.query = event.target.value; updatePlaces(); }
    if (event.target.id === 'global-query') search(event.target.value);
  });
  document.addEventListener('change', async event => {
    const target = event.target;
    if (target.dataset.task) {
      const result = store.setTask(target.dataset.task, target.checked); state = result.state;
      if (!result.saved) toast('Браузер не сохранил отметки. Скачайте чеклист перед закрытием.');
      const id = target.id; render({ keepScroll: true }); focus(document.getElementById(id) || $('.task-filters .active') || main);
    }
    if (target.id === 'itinerary-city') navigate('itinerary/' + target.value, 'itinerary-city');
    if (target.id === 'day-selector') navigate('itinerary/' + itineraryCity + '/' + target.value, 'day-selector');
    if (target.id === 'day-variant') navigate('itinerary/' + itineraryCity + '/' + selectedDate + '/' + target.value, 'day-variant');
    if (target.id === 'guide-selector') navigate('guide/' + target.value, 'guide-selector');
    if (target.id === 'place-city') { placeFilters.city = target.value; updatePlaces(); }
    if (target.id === 'place-category') { placeFilters.category = target.value; updatePlaces(); }
    if (target.id === 'place-sort') { placeFilters.sort = target.value; updatePlaces(); }
    if (target.id === 'map-point') { currentMap.fullDay = target.value === 'route'; currentMap.index = Number(target.value) || 0; loadMap(); }
    if (target.id === 'import-file' && target.files[0]) {
      try {
        if (target.files[0].size > 1000000) throw new Error('size');
        const imported = core.parseChecklistImport(JSON.parse(await target.files[0].text()), tasks.map(task => task.id));
        const saved = store.write(imported); state = store.read(); render({ keepScroll: true });
        toast(saved ? 'Чеклист загружен' : 'Чеклист открыт в памяти. Браузер не сохранил отметки.');
      } catch { toast('Выберите JSON-файл чеклиста. Текущие отметки сохранены.'); }
      target.value = '';
    }
  });
  window.addEventListener('tabi:before-update', event => { if (store.hasPending()) { event.preventDefault(); toast('Обновление отложено: скачайте чеклист и откройте приложение заново.'); } });
  window.addEventListener('storage', event => {
    if (event.key === core.CHECKLIST_KEY || event.key?.startsWith(core.CHECKLIST_KEY + ':task:') || event.key === null) {
      state = store.read();
      if (activeView === 'overview' || activeView === 'tasks') render({ keepScroll: true });
      else progress();
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (!$('#search-dialog').open) showSearch(); }

  });
  $$('dialog').forEach(node => node.addEventListener('click', event => { if (event.target === node) { const box = node.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) node.close(); } }));
  window.addEventListener('offline', () => { if (dialog.open && currentMap) loadMap(); });
  new MutationObserver(()=>{const status=$('#settings-offline-status');if(status)status.textContent=offlineStatus();}).observe($('#pwa-status'),{childList:true,subtree:true});
  window.addEventListener('hashchange', () => render({ focus: true }));
  render(); document.body.classList.add('app-ready');
}());
