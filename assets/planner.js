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

  const titles = ['Полёт в Японию', 'Здравствуй, Токио', 'Мэйдзи и энергия Сибуи', 'Тихая Асакуса', 'День в Disneyland', 'Сады Синдзюку', 'Токио или горный Никко', 'Гиндза и Маруноути', 'Из Токио в Хаконэ', 'День без спешки', 'Поезд в Киото', 'Тории и старые улицы', 'Бамбук Арасиямы', 'Дневная поездка в Нару', 'Огни Осаки', 'Домой через Кансай'];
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
  let taskFilter = 'all';
  let placeFilters = { city: 'all', category: 'all', query: '', sort: 'default' };
  let currentMap = null;
  let pendingFocus = null;
  const nav = [['overview', 'Обзор', 'overview'], ['itinerary', 'Маршрут', 'route'], ['places', 'Места и еда', 'bowl'], ['lodging', 'Жильё', 'bed'], ['estimate', 'Бюджет', 'wallet'], ['tasks', 'Чеклист', 'checklist'], ['reference', 'Справочник', 'book'], ['guide', 'Подробный план', 'book']];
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
  $('#primary-nav').innerHTML = nav.map(([key, title, symbol]) => `<a href="#${key}" data-nav="${key}">${icon(symbol)}<span>${title}</span>${key === 'tasks' ? '<span id="nav-task-count" class="nav-count"></span>' : ''}</a>`).join('') + '<button type="button" class="button" data-action="offline-help">Установка и офлайн</button>';
  $$('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

  function toast(message) {
    const node = $('#toast'); node.textContent = message; node.classList.add('visible');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('visible'), 5000);
  }
  function progress() {
    const done = tasks.filter(task => state.tasks[task.id]).length;
    tasks.forEach(task => { task.node.classList.toggle('done', !!state.tasks[task.id]); $('[data-task]', task.node).checked = !!state.tasks[task.id]; });
    $('#nav-task-count').textContent = tasks.length - done || '✓';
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

  function renderOverview() {
    const p = progress(); const remaining = tasks.filter(task => !state.tasks[task.id]);
    main.innerHTML = head('Япония ждёт.', '8–23 мая 2027 · первая поездка вдвоём') + `
      <section class="trip-hero"><span>日本 · JAPAN 2027</span><h2>В своём ритме.</h2><p>Токио, Хаконэ, Киото и Осака.</p><a class="button button-white" href="#itinerary">${icon('route')}Маршрут по дням</a></section>
      <div class="stat-grid"><div class="metric-card"><strong>16 дней</strong><span>14 ночей в Японии</span></div><div class="metric-card"><strong>${money(core.calculateBudget(trip.budget_rub).total)}</strong><span>Ориентир на двоих</span></div></div>
      <section class="overview-route">${sectionHead('Четыре города', 'itinerary', 'Все дни')}<div class="city-stages">${trip.lodgings.map(hotel => `<a href="#itinerary/${hotel.city}"><strong>${cityName(hotel.city)}</strong><span>${Number(hotel.checkin.slice(-2))}–${Number(hotel.checkout.slice(-2))} мая · ${hotel.nights} ${hotel.nights === 1 ? 'ночь' : hotel.nights < 5 ? 'ночи' : 'ночей'}</span>${icon('chevron')}</a>`).join('')}</div></section>
      <section class="preparation-preview">${sectionHead('Подготовка', 'tasks', 'Чеклист')}<p class="progress-copy">Выполнено ${p.done} из ${p.total}</p><div class="progress-track"><span style="width:${p.percent}%"></span></div>${remaining.slice(0, 2).map(taskRow).join('') || '<p>Все задачи выполнены.</p>'}</section>
      <section>${sectionHead('Впечатления', 'itinerary', 'Открыть маршрут')}<div class="day-preview-grid">${days.slice(2, 6).map(day => `<a class="day-preview" href="#day/${day.date}"><span>${dateLabel(day.date)}</span><strong>${day.title}</strong></a>`).join('')}</div></section>
      <p class="view-footnote">Жильё и билеты — плановые варианты. Цены указаны как ориентиры сметы.</p>`;
  }

  function timePlan(variant) {
    if (!variant) return '';
    const total = core.summarizeTiming(variant);
    const parts = [['walking', 'Внешняя ходьба'], ['transport', 'Переезды'], ['visit', 'На месте'], ['meal', 'Еда']].filter(([key]) => total.categories[key]?.[1]);
    const references = [...new Set([...(variant.sources || []), ...variant.blocks.flatMap(block => block.sources || [])])];
    return `<section class="time-plan"><div class="time-total"><span>Основная программа</span><strong>≈ ${duration(total.total, true)}</strong></div><div class="time-breakdown">${parts.map(([key, label]) => `<div><span>${label}</span><strong>${duration(total.categories[key])}</strong></div>`).join('')}</div><p class="free-time">${icon('sun')}${esc(variant.free_time)}</p></section>
      <ol class="program-blocks">${variant.blocks.map(block => `<li class="program-block ${block.optional ? 'optional' : ''}"><div><span class="block-kind">${kindLabels[block.kind] || 'Программа'}${block.optional ? ' · по желанию' : block.skippable ? ' · можно пропустить' : ''}</span><strong>${esc(block.title)}</strong>${bookingTag(block.booking)}</div><span class="block-duration">${duration(block.minutes)}</span>${block.note ? `<p>${esc(block.note)}</p>` : ''}</li>`).join('')}</ol>
      <details class="timing-method"><summary>Как посчитано время</summary><p>${esc(schedule.timing_note)}</p><ul>${references.map(url => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(url).hostname.replace(/^www\./, ''))}${url.includes('google.com/maps') ? ' · маршрут' : ''}</a></li>`).join('')}</ul></details>`;
  }
  function renderItinerary() {
    const filtered = days.filter(day => itineraryCity === 'all' || day.city === itineraryCity || (itineraryCity === 'Nara' && day.date === '2027-05-21'));
    if (!filtered.some(day => day.date === selectedDate)) selectedDate = filtered[0].date;
    const day = days.find(day => day.date === selectedDate); const variant = selectedVariant(day);
    variantId = variant?.id || '';
    const selectedWalks = variantWalks(day, variant);
    main.innerHTML = `<div class="itinerary-controls"><label><span>Город</span><select id="itinerary-city" aria-label="Город маршрута"><option value="all">Все города</option>${['Tokyo', 'Hakone', 'Kyoto', 'Nara', 'Osaka'].map(city => `<option value="${city}" ${itineraryCity === city ? 'selected' : ''}>${cityName(city)}</option>`).join('')}</select></label><label><span>День</span><select id="day-selector" aria-label="День поездки">${filtered.map(item => `<option value="${item.date}" ${item.date === day.date ? 'selected' : ''}>${dateLabel(item.date)} · ${item.title}</option>`).join('')}</select></label></div>
      <section class="day-detail"><div class="day-detail-top"><span>${dateLabel(day.date, { weekday: 'long' })} · ${dayCity(day)}</span><span class="pace-tag">${esc(day.pace)}</span></div><h2>${day.title}</h2>${day.variants.length > 1 ? `<label class="variant-label">Программа дня<select id="day-variant" aria-label="Вариант дня">${day.variants.map(item => `<option value="${item.id}" ${item.id === variantId ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>` : ''}<p class="day-description">${esc(variant?.summary || day.description)}</p>
      ${variant?.map_points?.length ? `<div class="day-map-entry">${button('Карта всего дня', 'data-action="day-map"', 'route')}<span class="map-mode-note">${variant.map_points.length} остановок</span></div>` : ''}
      ${timePlan(variant)}
      ${day.stay ? `<div class="stay-inline">${icon('bed')}<div><span>Ночёвка · плановый вариант</span><strong>${esc(day.stay.preferred)}</strong></div>${link('Жильё', 'lodging')}</div>` : ''}
      ${selectedWalks.length ? `<h3 class="walks-heading">Переходы и карты</h3>${selectedWalks.map(walk => {
        const timing = schedule.segments?.[walk.id];
        return `<details class="walk-card"><summary><strong>${esc(walk.title)}</strong>${timing ? `<span>${walk.mode === 'walking' ? 'Переходы' : 'Переезд'}: ${duration(timing.travel_minutes)}${timing.google_distance_km ? ' · ' + String(timing.google_distance_km).replace('.', ',') + ' км' : ''}</span>` : ''}</summary><p>${esc(walk.description_ru)}</p>${timing?.note ? `<p class="walk-time-note">${esc(timing.note)}</p>` : ''}<ol class="walk-stops">${walk.points.map((point, index) => `<li><button type="button" class="stop-name" data-walk-map="${walk.id}" data-point="${index}">${esc(point.name)}</button>${point.note ? `<p>${esc(point.note)}</p>` : ''}</li>`).join('')}</ol>${walk.cautions_ru ? `<p class="walk-caution">${esc(walk.cautions_ru)}</p>` : ''}<div class="walk-actions">${button('Карта остановок', `data-walk-map="${walk.id}"`, 'pin')}<a class="text-link" href="${esc(walk.google_maps_url)}" data-external-map target="_blank" rel="noopener noreferrer">Маршрут в Google Maps</a></div></details>`;
      }).join('')}` : ''}</section>`;
  }

  function renderPlaces() {
    main.innerHTML = head('Места и еда', 'Заведения по городам. Красная метка — нужна бронь.') + `<div class="places-toolbar"><div class="field-search">${icon('search')}<input id="place-query" type="search" value="${esc(placeFilters.query)}" placeholder="Блюдо, место или район" aria-label="Найти место"></div><select id="place-city" aria-label="Город еды"><option value="all">Все города</option>${[...new Set(places.map(place => place.city))].map(city => `<option value="${esc(city)}" ${placeFilters.city === city ? 'selected' : ''}>${cityName(city)}</option>`).join('')}</select><select id="place-category" aria-label="Тип места"><option value="all">Все типы</option>${[...new Set(places.map(place => place.category))].map(category => `<option ${placeFilters.category === category ? 'selected' : ''}>${esc(category)}</option>`).join('')}</select></div><div class="results-toolbar"><span id="place-results-count" role="status"></span><select id="place-sort" aria-label="Порядок мест"><option value="default">По плану</option><option value="rating">По оценке Tabelog</option><option value="name">По названию</option></select></div><div id="places-grid" class="places-grid"></div><p class="view-footnote"><a href="maps/japan-food-places.csv" download>CSV для My Maps</a> · ${link('Подробности питания', 'guide/food')}</p>`;
    $('#place-sort').value = placeFilters.sort;
    updatePlaces();
  }
  function updatePlaces() {
    const filtered = core.filterPlaces(places, placeFilters);
    $('#place-results-count').textContent = 'Показано ' + filtered.length + ' из ' + places.length;
    $('#places-grid').innerHTML = filtered.map(place => `<article class="place-card"><div class="place-card-top"><span>${cityName(place.city)} · ${esc(place.category)}</span>${place.tabelog_score ? `<a class="rating" href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog ${esc(place.tabelog_score)}</a>` : ''}</div><h3><button type="button" class="place-title" data-place="${place.id}">${esc(place.name)}</button></h3>${place.name_ja ? `<p class="place-japanese">${esc(place.name_ja)}</p>` : ''}${bookingTag(foodBookings[place.id])}<div class="place-card-bottom"><strong>${esc(place.budget_jpy_text || 'Цена не указана')}</strong>${button('Карта', `data-place-map="${place.id}"`, 'pin')}</div></article>`).join('') || `<div class="empty-state"><h3>Подходящих мест нет</h3><p>Попробуйте другой запрос или город.</p>${button('Снять фильтры', 'data-action="clear-place-filters"')}</div>`;
  }
  function renderLodging() {
    main.innerHTML = head('Где остановиться', '14 ночей. Все номера — плановые варианты, условия зависят от тарифа.') + `<div class="lodging-grid">${trip.lodgings.map((hotel, index) => {
      const row = hotelRows[index]; const temp = document.createElement('div'); temp.innerHTML = row[1];
      $$('a', temp).forEach(node => node.remove()); const room = temp.textContent.replace(hotel.preferred, '').trim();
      return `<article class="lodging-card"><div class="lodging-card-top"><strong>${cityName(hotel.city)}</strong><span>${dateLabel(hotel.checkin)} – ${dateLabel(hotel.checkout)} · ${hotel.nights} ${hotel.nights === 1 ? 'ночь' : hotel.nights < 5 ? 'ночи' : 'ночей'}</span></div><h3>${esc(hotel.preferred)}</h3>${bookingTag({label:"Нужна бронь",level:"required"})}<p class="lodging-room">${esc(room)}</p><div class="lodging-price"><span>Ориентир за проживание</span><strong>${row[2]}</strong></div><details><summary>Оплата, отмена и расположение</summary><div class="stay-terms">${row[3]}</div></details><div class="lodging-actions">${button('Карта', `data-hotel-map="${index}"`, 'pin')}${link('Подробности и альтернативы', 'guide/' + (hotel.city === 'Hakone' ? 'hakone' : 'stays'))}</div></article>`;
    }).join('')}</div>`;
  }
  function renderBudget() {
    const estimate = core.calculateBudget(trip.budget_rub);
    main.innerHTML = head('Смета поездки', 'Ориентиры на двоих. Это план расходов, а не оплаченные бронирования.') + `<section class="budget-card"><div class="budget-total-heading"><span>Общий ориентир</span><strong id="budget-total">${money(estimate.total)}</strong><p>Целевой диапазон: 500 000–600 000 ₽</p></div><dl class="budget-list">${Object.entries(estimate.categories).map(([key, amount]) => `<div><dt>${budgetLabels[key]}</dt><dd>${money(amount)}</dd></div>`).join('')}</dl></section><p class="view-footnote">Курс расчёта ¥100 ≈ 55 ₽. Шоппинг, Никко и резерв включены. ${link('Условия и сценарии сметы', 'guide/budget')}</p>`;
  }
  function renderReference() {
    const section = location.hash.split('/')[1] === 'phrases' ? 'phrases' : 'tokyo';
    main.innerHTML = window.TravelGuide.render(section);
    window.TravelGuide.mount();
  }
  function renderTasks() {
    const p = progress();
    const filtered = tasks.filter(task => taskFilter === 'all' || (taskFilter === 'done' ? state.tasks[task.id] : !state.tasks[task.id]));
    main.innerHTML = head('Подготовка к поездке', `Выполнено ${p.done} из ${p.total} задач`) + `<div class="progress-track"><span style="width:${p.percent}%"></span></div><div class="task-filters">${[['all', 'Все'], ['remaining', 'Осталось'], ['done', 'Готово']].map(([key, title]) => `<button type="button" class="filter-pill ${taskFilter === key ? 'active' : ''}" data-task-filter="${key}" aria-pressed="${taskFilter === key}">${title}</button>`).join('')}</div><section class="tasks-card">${filtered.map(taskRow).join('') || '<p>В этом списке пока нет задач.</p>'}</section><details class="checklist-transfer"><summary>Перенести чеклист</summary><p>Отметки хранятся в этом браузере. Скачайте их для переноса в установленное приложение или на другое устройство.</p><div>${button('Скачать чеклист', 'data-action="export-checklist"', 'download')}${button('Загрузить чеклист', 'data-action="import-checklist"', 'upload')}</div></details><section class="prep-calendar">${sectionHead('Когда готовиться')}<ol>${prepRows.map(row => `<li><strong>${row[0]}</strong><p>${row[1]}</p></li>`).join('')}</ol></section><div class="prep-shortcuts">${link('Виза и въезд', 'guide/visa', 'book')}${link('Приложения и карты', 'guide/apps', 'pin')}${link('Связь', 'guide/connectivity', 'people')}</div>`;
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
      let ancestor = node;
      while (ancestor && ancestor !== panel) { if (ancestor.tagName === 'DETAILS') ancestor.open = true; ancestor = ancestor.parentElement; }
      if (target !== guideKey && target !== 'panel-' + guideKey) requestAnimationFrame(() => { node.scrollIntoView({ block: 'start' }); focus(node.tagName === 'DETAILS' ? $('summary', node) : node); });
    }
  }
  function syncMenu() {
    const mobile = matchMedia('(max-width:800px)').matches;
    if (!mobile) document.body.classList.remove('menu-open');
    const open = mobile && document.body.classList.contains('menu-open');
    $('.menu-button').setAttribute('aria-expanded', String(open));
    $('.sidebar').inert = mobile && !open; $('.sidebar').setAttribute('aria-hidden', String(mobile && !open));
    $('.workspace').inert = open;
  }
  function closeMenu() { const open = document.body.classList.contains('menu-open'); document.body.classList.remove('menu-open'); syncMenu(); if (open) $('.menu-button').focus({ preventScroll: true }); }
  function focus(node) { if (!node) return; if (!node.matches('button,a,input,select,summary,[tabindex]')) node.tabIndex = -1; node.focus({ preventScroll: true }); }
  function navigate(hash, id) { pendingFocus = id || null; if (location.hash === '#' + hash) render(); else location.hash = hash; }
  function render(options = {}) {
    restoreGuide();
    let parts; try { parts = decodeURIComponent(location.hash.slice(1)).split('/'); } catch { parts = []; }
    const key = parts[0] || 'overview';
    activeView = nav.some(item => item[0] === key) ? key : key === 'day' ? 'itinerary' : 'guide';
    if (key === 'day') { itineraryCity = 'all'; if (days.some(day => day.date === parts[1])) selectedDate = parts[1]; variantId = ''; }
    if (key === 'itinerary') { itineraryCity = ['Tokyo', 'Hakone', 'Kyoto', 'Osaka', 'Nara'].includes(parts[1]) ? parts[1] : 'all'; if (days.some(day => day.date === parts[2])) selectedDate = parts[2]; variantId = parts[3] || ''; }
    ({ overview: renderOverview, itinerary: renderItinerary, places: renderPlaces, lodging: renderLodging, estimate: renderBudget, tasks: renderTasks, reference: renderReference, guide: () => renderGuide(key === 'guide' ? parts[1] || 'route' : key) })[activeView]();
    $$('[data-nav]').forEach(node => { if (node.dataset.nav === activeView) node.setAttribute('aria-current', 'page'); else node.removeAttribute('aria-current'); });
    const label = nav.find(item => item[0] === activeView)[1];
    $('#current-section').textContent = label;
    const day = days.find(item => item.date === selectedDate);
    $('#section-detail').textContent = activeView === 'itinerary' ? dateLabel(day.date) + ' · ' + dayCity(day) : activeView === 'reference' ? (parts[1] === 'phrases' ? 'Разговорник' : 'Районы Токио') : activeView === 'guide' ? trip.navigation_tabs.find(tab => tab.id === guideKey).label : 'Япония · 8–23 мая 2027';
    document.title = label + ' · Япония 2027'; closeMenu(); progress();
    if (!options.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
    if (pendingFocus) { focus(document.getElementById(pendingFocus)); pendingFocus = null; }
    else if (options.focus) focus(main);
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
    if (!navigator.onLine) { canvas.innerHTML = currentMap.overview || '<p class="offline-map-message">Сейчас нет интернета. Используйте адреса и список остановок в плане.</p>'; return; }
    if (currentMap.fullDay) {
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
  function showDayMap() {
    const day = days.find(item => item.date === selectedDate), variant = selectedVariant(day);
    const points = variant?.map_points;
    if (!points?.length) return;
    const locations = core.projectRoute(points);
    const groups = new Map();
    locations.forEach((point, index) => {
      const key = point.x.toFixed(2) + ',' + point.y.toFixed(2);
      if (!groups.has(key)) groups.set(key, {...point, numbers:[]});
      groups.get(key).numbers.push(index + 1);
    });
    const anchors = [...groups.values()];
    const labels = core.layoutRouteLabels(anchors);
    const svg = `<svg class="day-route-map" viewBox="0 0 360 360" role="img" aria-label="Все остановки дня на схеме"><polyline class="route-line" points="${locations.map(point => point.x + ',' + point.y).join(' ')}"/>${anchors.map((point,i) => `<g><line class="route-leader" x1="${point.x}" y1="${point.y}" x2="${labels[i].x}" y2="${labels[i].y}"/><circle class="route-anchor" cx="${point.x}" cy="${point.y}" r="3"/><circle cx="${labels[i].x}" cy="${labels[i].y}" r="14"/><text x="${labels[i].x}" y="${labels[i].y}">${point.numbers.join('/')}</text></g>`).join('')}<text x="335" y="18">С ↑</text></svg>`;
    const far = Math.max(...points.map(point => point.lat)) - Math.min(...points.map(point => point.lat)) > .7 || Math.max(...points.map(point => point.lng)) - Math.min(...points.map(point => point.lng)) > .7;
    openDialog(dateLabel(day.date) + ' · ' + variant.label, `<p class="map-mode-note">${far ? "Схема всех остановок. Пунктир показывает порядок посещения." : "Google показывает пешую линию. Участки на поезде и метро проходите по программе дня."}</p><div id="map-canvas">${svg}</div><div class="map-tabs">${button('Все остановки', 'data-action="day-map-overview"')}${points.length > 1 && !far ? button('Маршрут Google', 'data-action="load-map"') : ''}</div>${!far ? '<p class="map-mode-note">Google соединяет точки пешком. Участки на поезде и метро проходите по программе дня.</p>' : ''}${!far && points.length > 1 ? `<a class="button" data-external-map target="_blank" rel="noopener noreferrer" href="${esc(core.routeEmbedUrl(points).replace('output=embed&', ''))}">Открыть маршрут в Google Maps</a>` : ''}<ol class="day-map-stops">${points.map(point => `<li>${esc(point.name)}${point.optional ? ' · по желанию' : ''}</li>`).join('')}</ol>`);
    currentMap = {points,fullDay:true,overview:svg};
    if (!far && points.length > 1 && navigator.onLine) loadMap();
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
    ] : [{ hash: 'guide/visa', title: 'Виза и документы', label: 'Подготовка' }, { hash: 'day/2027-05-12', title: '12 мая · Disneyland', label: 'Маршрут' }, { hash: 'guide/transport-intercity', title: 'Поезда между городами', label: 'Транспорт' }];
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
    if (target.dataset.placeMap) showPlace(target.dataset.placeMap, true);
    if (target.dataset.walkMap) { const walk = walks.find(item => item.id === target.dataset.walkMap); if (walk) showMap(walk.points, walk.google_maps_url, walk.title, target.dataset.point === undefined ? -1 : Number(target.dataset.point)); }
    if (target.dataset.hotelMap !== undefined) { const hotel = trip.lodgings[Number(target.dataset.hotelMap)]; showMap([{ name: hotel.preferred, query: hotel.preferred }], 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(hotel.preferred), hotel.preferred); }
    if (target.dataset.taskFilter) { taskFilter = target.dataset.taskFilter; renderTasks(); focus($$('[data-task-filter]').find(node => node.dataset.taskFilter === taskFilter)); }
    const action = target.dataset.action;
    if (action === 'toggle-menu') { if (document.body.classList.contains('menu-open')) closeMenu(); else { document.body.classList.add('menu-open'); syncMenu(); focus($('#primary-nav [aria-current="page"]')); } }
    if (action === 'close-menu') closeMenu();
    if (action === 'search') showSearch();
    if (action === 'load-map') loadMap();
    if (action === 'day-map') showDayMap();
    if (action === 'day-map-overview') $('#map-canvas').innerHTML = currentMap.overview;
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
    if (event.key === 'Escape') closeMenu();
    if (event.key === 'Tab' && document.body.classList.contains('menu-open')) {
      const controls = $$('a[href],button', $('.sidebar')); const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  $$('dialog').forEach(node => node.addEventListener('click', event => { if (event.target === node) { const box = node.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) node.close(); } }));
  window.addEventListener('offline', () => { if (dialog.open && currentMap) loadMap(); });
  matchMedia('(max-width:800px)').addEventListener('change', syncMenu);
  window.addEventListener('hashchange', () => render({ focus: true }));
  render(); document.body.classList.add('app-ready');
}());
