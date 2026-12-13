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
  const cityNames = { Disneyland: 'Disneyland', Tokyo: 'Токио', Hakone: 'Хаконэ', Kyoto: 'Киото', Osaka: 'Осака', Nara: 'Нара', Nikko: 'Никко', Moscow: 'Москва', Disney: 'Disneyland' };
  const cityName = city => cityNames[city] || city;
  const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (window.PlannerIcons[name] || window.PlannerIcons.pin) + '</svg>';
  const duration = range => core.formatDuration(range.map(n => Math.round(n / 5) * 5));
  places.forEach(place => { place.searchText = cityName(place.city); });

  const areas = {moscow:'Москва', tokyo:'Токио', nikko:'Никко', hakone:'Хаконэ', kyoto:'Киото', nara:'Нара', osaka:'Осака', kix:'Кансай', beijing:'Пекин', shanghai:'Шанхай'};
  const days = schedule.days.map(day => ({
    ...day,
    stay: trip.lodgings.find(hotel => day.date >= hotel.checkin && day.date < hotel.checkout),
    walks: walks.filter(walk => walk.date === day.date)
  }));
  const weekday = date => new Intl.DateTimeFormat('ru-RU', {timeZone:'UTC',weekday:'short'}).format(new Date(date + 'T12:00:00Z'));
  const terms = json('reference-data').terms;
  // Reuse the dish descriptions so the guide and the glossary share the same definitions.
  for (const dish of json('food-guide-data').dishes) {
    const term = terms.find(item => item.name.toLowerCase() === dish.name.toLowerCase());
    if (term) term.aliases = [...new Set([...term.aliases, dish.ja, dish.romaji])];
    else terms.push({name:dish.name,aliases:[dish.ja,dish.romaji],meaning:dish.summary});
  }
  const normalize = value => value.toLocaleLowerCase('ru').replace(/ё/g, 'е');
  const termAliases = new Map(terms.flatMap(term => [term.name,...term.aliases].map(alias=>[normalize(alias),term])));
  const termPattern = new RegExp('(?<![\\p{L}\\p{N}])(' + [...termAliases.keys()]
    .sort((a,b)=>b.length-a.length).map(alias=>alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')(?![\\p{L}\\p{N}])','gu');

  function relatedTerms(text) {
    return [...new Set((normalize(text).match(termPattern) || []).map(alias => termAliases.get(alias)))];
  }
  function definitions(items) {
    return items.map(term => {
      const reading = /[a-z]/i.test(term.name) ? term.aliases.find(a => /[а-я]/i.test(a)) : term.aliases.find(a => /[a-z]/i.test(a));
      const original = term.aliases.find(a => /[一-龯ぁ-ヿ]/.test(a));
      const subtitle = [reading, original].filter(Boolean).join(' · ');
      return `<div class="definition"><dt>${esc(term.name)} <small>${esc(subtitle)}</small></dt><dd>${esc(term.meaning)}</dd></div>`;
    }).join('');
  }
  function dictionary(query) {
    const value = normalize(query.trim());
    const matches = terms.filter(term => [term.name,...term.aliases,term.meaning].some(x => normalize(x).includes(value)));
    if (value) matches.sort((a,b) => Number(normalize(b.name).startsWith(value)) - Number(normalize(a.name).startsWith(value)));
    $('#term-list').innerHTML = definitions(matches) || '<p>По этому запросу ничего нет.</p>';
  }
  function termButton(text, label) {
    const items = relatedTerms(text);
    if (!items.length) return '';
    return `<button type="button" class="term-info" data-terms="${items.map(item=>terms.indexOf(item)).join(',')}" aria-label="Что это · ${esc(label)}">${icon('info')}</button>`;
  }
  const hotelRows = Array.from($('#stays table', source).tBodies[0].rows, row => {
    const [, room, price, terms] = row.cells;
    return {
      offer: $('a', room)?.href,
      room: room.lastChild.textContent.trim(),
      price: price.lastChild.textContent.trim(),
      breakdown: price.firstChild.textContent.trim(),
      terms: $('.payment-terms', terms).textContent.trim()
    };
  });
  const prepRows = Array.from($('#next > .table-wrap table', source).tBodies[0].rows).map(row => Array.from(row.cells).map(cell => cell.innerHTML));
  const hashText = text => Array.from(text).reduce((hash, char) => ((hash * 31 + char.charCodeAt(0)) >>> 0), 0).toString(36);
  const tasks = $$('#next > ul.checklist > li', source).map(node => ({
    id: 'task-' + hashText(node.textContent.trim()), text: node.textContent.trim(),
    label: node.dataset.label, when: node.dataset.when, target: node.dataset.target, node
  }));
  let storage = null;
  try { storage = localStorage; } catch { /* The checklist stays usable in memory. */ }
  const store = core.createChecklistStore(storage, tasks.map(task => task.id));
  let state = store.read();
  let activeView = 'overview';
  const today = core.initialDay(days);
  let selectedDate = today;
  let itineraryCity = 'all';
  let variantId = '';
  let activeGuide = null;
  let taskFilter = 'remaining';
  let placeFilters = { city: 'all', category: 'all', query: '', sort: 'default' };
  let itineraryMode = 'program';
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
  const viewLabels = {overview:'Поездка', itinerary:'Маршрут', places:'Места', lodging:'Жильё', estimate:'Бюджет', tasks:'Подготовка', reference:'Гид', guide:'Подробный план', settings:'Офлайн и настройки', days:'Все дни', bookings:'Брони и решения'};
  const budgetLabels = { housing: 'Жильё и купальни', flights: 'Международные перелёты', home_airport_transport: 'Москва ↔ Шереметьево', food: 'Еда', transport: 'Транспорт в Японии', activities: 'Disneyland и посещения', visa_insurance_connectivity: 'Виза, страховки и связь', shopping: 'Шоппинг', reserve: 'Резерв' };
  const kindLabels = { walking: 'Пешком', transport: 'Переезд', flight:'Перелёт', visit: 'На месте', meal: 'Еда', buffer: 'Подготовка', rest: 'Отдых' };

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
        if (cells.length >= 4 && !row.classList.contains('total')) {
          const more = document.createElement('details');
          more.className = 'reference-more';
          const summary = document.createElement('summary');
          summary.textContent = 'Подробнее';
          const primary = document.createElement('dl');
          primary.append(details.children[0], details.children[1]);
          more.append(summary, details);
          card.append(primary, more);
        } else card.append(details);
        list.append(card);
      });
      const wrapper = table.parentElement;
      table.replaceWith(list);
      if (wrapper.classList.contains('table-wrap')) { wrapper.classList.remove('table-wrap'); wrapper.classList.add('reference-group'); }
    });
  }
  adaptTables();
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
  const kindIcons = { walking:'walk', transport:'train', flight:'plane', visit:'pin', meal:'bowl', rest:'sun', buffer:'clock' };
  function button(label, attrs = '', symbol = '') { return `<button type="button" class="button" ${attrs}>${symbol ? icon(symbol) : ''}${label}</button>`; }
  function link(label, hash, symbol = '') { return `<a class="text-link" href="#${hash}">${symbol ? icon(symbol) : ''}${label}</a>`; }
  function taskRow(task) {
    const checked = state.tasks[task.id];
    return `<div class="task-row ${checked ? 'is-complete' : ''}">
      <label><input type="checkbox" id="check-${task.id}" data-task="${task.id}" aria-label="${esc(task.text)}" ${checked ? 'checked' : ''}>
        <span class="task-copy">${esc(task.label || task.text)}${task.when ? `<small>${esc(task.when)}</small>` : ''}</span>
      </label>
      <a class="task-detail" href="#${esc(task.target)}" aria-label="Подробнее · ${esc(task.label)}">${icon('chevron')}</a>
    </div>`;
  }
  function areaOf(day) { return day.date === selectedDate ? selectedVariant(day).city || day.city : day.city; }
  function dayCity(day) { return areas[areaOf(day)]; }
  function cityTag(city) { return `<span class="city-tag" data-city="${city}">${areas[city]}</span>`; }
  function selectedVariant(day) { return day.variants.find(item => item.id === variantId) || day.variants[0]; }
  function bookingTag(booking) { return booking ? `<span class="booking-tag booking-${booking.level === 'recommended' ? 'recommended' : 'required'}">${esc(booking.label)}</span>` : ''; }
  const foodBookings = { matsukume: {label:'Ужин: бронь накануне',level:'required'}, kaikaya_by_the_sea: {label:'Выходные вечером: нужна бронь',level:'required'} };
  function variantWalks(day, variant) {
    if (day.date === '2027-05-14') return day.walks.filter(walk => variant?.id === 'tokyo' ? !walk.id.startsWith('nikko') : variant?.id === 'nikko_yumoto' ? /yumoto|yunoko/.test(walk.id) : /chuzenji/.test(walk.id));
    if (day.date === '2027-05-22') return day.walks.filter(walk => variant?.id === 'short' ? walk.id === 'osaka-late-arrival' : walk.id !== 'osaka-late-arrival');
    return day.walks;
  }

  function menuRow(title, description, hash, symbol) {
    return `<a class="menu-row" href="#${hash}">${icon(symbol)}<span><strong>${title}</strong>${description ? `<small>${description}</small>` : ''}</span>${icon('chevron')}</a>`;
  }
  function renderOverview() {
    const p = progress();
    main.innerHTML = `<div class="trip-heading"><h2>Япония</h2><span>8–23 мая 2027 · двое</span></div>
      <ol class="trip-stages">${trip.lodgings.map(h => `<li data-city="${h.city.toLowerCase()}"><strong>${cityName(h.city)}</strong><span>${h.nights} ${h.nights === 1 ? 'ночь' : h.nights < 5 ? 'ночи' : 'ночей'}</span></li>`).join('')}</ol>
      <div class="menu-list">
        ${menuRow('Подготовка', `${p.done} из ${p.total}<span class="progress-track"><span style="width:${p.percent}%"></span></span>`, 'tasks', 'checklist')}
        ${menuRow('Жильё', 'Отели, адреса и оплата', 'lodging', 'bed')}
        ${menuRow('Бюджет', money(core.calculateBudget(trip.budget_rub).total) + ' на двоих', 'estimate', 'wallet')}
        ${menuRow('Брони и решения', '', 'bookings', 'info')}
        ${menuRow('Офлайн и настройки', '', 'settings', 'download')}
      </div>`;
  }
  function renderBookings() {
    main.innerHTML = `<div class="menu-list">
      <p>Отели выбраны. Бронь и оплату подтверждают ваучеры и билеты. В чеклисте можно отмечать выполненные задачи.</p>
      ${trip.lodgings.map((hotel, i) => menuRow(esc(hotel.preferred),
        dateLabel(hotel.checkin) + ' · ' + (hotel.status === 'planned' ? 'Бронь не подтверждена' : 'Условия в ваучере'), 'lodging/' + i, 'bed')).join('')}
      ${menuRow('Авиабилеты', 'Проверить единый билет и сквозной багаж', 'guide/transport-flights', 'plane')}
      ${menuRow('Disneyland', 'Билеты и Premier Access', 'guide/disney', 'ticket')}
      ${menuRow('Купальня в Хаконэ', 'Запись на 16 и 17 мая', 'guide/hakone', 'sun')}
      ${menuRow('Что ещё решить', 'Документы, связь и личные предпочтения', 'guide/questions', 'checklist')}
      ${menuRow('Условия поездки', 'Даты, транспорт и выбор жилья', 'guide/decisions', 'info')}
    </div>`;
  }
  function renderDays() {
    main.innerHTML = `<div class="days-list">${days.map(day => {
      const plan = day.date === selectedDate ? selectedVariant(day) : day.variants[0];
      return `<a class="day-row" data-city="${areaOf(day)}" href="#itinerary/all/${day.date}/${plan.id}" ${day.date === selectedDate ? 'aria-current="date"' : ''}>
        <time datetime="${day.date}"><b>${Number(day.date.slice(-2))}</b> ${weekday(day.date)}</time>
        <span><small>${dayCity(day)} · ${plan.blocks[0].at}</small>${esc(plan.city === 'nikko' ? plan.label : day.title)}</span>${icon('chevron')}</a>`;
    }).join('')}</div>
    <div class="section-links">${link('Цветение в Никко','guide/sakura','mountain')}${link('Другие города','guide/options','pin')}</div>`;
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
  const topics = [
    ['Разговорник','reference/phrases','people'],
    ['Названия и слова','reference/terms','book'],
    ['Районы Токио','reference/tokyo','pin'],
    ['Еда Японии','reference/food','bowl'],
    ['Транспорт и аэропорты','guide/transport','train'],
    ['Достопримечательности','guide/activities','mountain'],
    ['Киото без толпы','guide/kyoto-crowds','pin'],
    ['Где поесть','guide/food','bowl'],
    ['Покупки и tax-free','guide/shopping','bag'],
    ['Документы, деньги и связь','guide/preparation','wallet'],
    ['Помощь и контакты','guide/money-insurance','help']
  ];
  const guideIndex = panels.filter(panel => panel.id !== 'panel-route').flatMap(panel => {
    // Index each passage only in its most specific linked topic.
    return [...$$('details[id]', panel), panel].map(node => {
      const key = node === panel ? panel.id.slice(6) : node.id;
      const label = topics.find(([,hash]) => hash === 'guide/' + key)?.[0]
        || (node === panel ? trip.navigation_tabs.find(tab => tab.id === key).label : $('summary', node).textContent.trim());
      let text = node.textContent;
      for (const child of $$('details[id]', node)) text = text.replace(child.textContent, ' ');
      return {key, label, text: normalize((label + ' ' + text).replace(/\s+/g, ' '))};
    });
  });
  function renderReferenceHub() {
    main.innerHTML = `<div class="menu-list topic-list">${topics.map(([title,hash,symbol]) =>
      menuRow(title, '', hash, symbol)).join('')}</div>`;
  }
  function mealChoices(ids) {
    if (!ids?.length) return '';
    const choices = ids.map(id => {
      const place = places.find(item => item.id === id);
      return `<button type="button" data-place="${esc(id)}">${esc(place.name)}<small>${esc(place.budget_jpy_text)}</small></button>`;
    });
    return `<details class="meal-choices"><summary>Где поесть · ${ids.length} варианта</summary>${choices.join('')}</details>`;
  }
  function timePlan(variant) {
    const references = [...new Set([...variant.sources,...variant.blocks.flatMap(block=>block.sources)])];
    const last = variant.arrival || 'Конец программы';
    return `<ol class="program-blocks">${variant.blocks.map(block => {
      const optional = block.optional ? '<span class="step-hint">По желанию</span>' : '';
      const mapButton = `<button type="button" class="step-symbol" data-stop="${block.point}" title="Показать на карте" aria-label="На карте · ${esc(block.title)}">${icon(kindIcons[block.kind])}<span class="sr-only">${kindLabels[block.kind]}</span></button>`;
      return `<li class="program-block step-${block.kind} ${block.optional ? 'optional' : ''}">
        <time datetime="${block.at}">${block.at}${block.zone ? `<small>${block.zone}</small>` : ''}</time>
        ${mapButton}
        <div class="step-body"><strong>${esc(block.title)}</strong>
          <p>${esc(block.note)}</p>${optional}${bookingTag(block.booking)}${mealChoices(block.place_ids)}</div>
        <div class="step-actions">${termButton(block.title+' '+block.note,block.title)}</div>
      </li>`;
    }).join('')}
    <li class="program-end"><time>${variant.finish}</time><span>${esc(last)}</span></li></ol>
    <details class="time-plan"><summary>${icon('info')}Время и варианты${icon('chevron')}</summary>
      <p class="day-description">${esc(variant.summary)}</p><p>${esc(variant.free_time)}</p>
      <p>${esc(schedule.timing_note)}</p>
      <details class="timing-method"><summary>Источники</summary><ul>${references.map(url=>`<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(url).hostname.replace(/^www\./,''))}${url.includes('google.com/maps')?' · маршрут':''}</a></li>`).join('')}</ul></details>
    </details>`;
  }
  function mapCard(marker, variant) {
    const point = marker.point;
    const place = core.matchPlace(point, places);
    const url = place?.google_maps_url || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point.query);
    if (!place && marker.type !== 'hotel') {
      const match = relatedTerms(point.name)[0];
      if (!match) return undefined;
      return `<div class="map-card-heading"><strong>${esc(point.name)}</strong></div><p class="map-card-note">${esc(match.meaning)}</p>
        <a class="dm-google-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-external-map>Открыть на карте ↗</a>`;
    }
    const index = trip.lodgings.findIndex(h => h.preferred === point.name);
    const hotel = trip.lodgings[index];
    const meal = place && variant.blocks.find(block => marker.indices.includes(block.point) && block.place_ids);
    return `<div class="map-card-heading"><strong>${esc(point.name)}</strong>${place?.tabelog_score ? `<a class="rating" href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog ${esc(place.tabelog_score)}</a>` : ''}</div>
      ${place ? `<p class="map-card-price">${esc(place.category)} · ${esc(place.budget_jpy_text)}${marker.optional ? ' · по желанию' : ''}</p>
        ${bookingTag(foodBookings[place.id])}<p class="map-card-note">${esc(place.notes)}</p>` : `<p class="map-card-meta">${esc(hotel?.access || point.query)}</p>`}
      <div class="map-card-actions"><a class="button primary-button" href="${esc(url)}" data-external-map target="_blank" rel="noopener noreferrer">${icon('route')}Маршрут</a>
      ${place ? button('Подробнее', `data-place="${place.id}"`) : link('Жильё', index >= 0 ? 'lodging/' + index : 'lodging','bed')}</div>
      ${mealChoices(meal?.place_ids)}`;
  }
  function itineraryMapOptions(variant) {
    const key = selectedDate + '/' + variantId;
    if (!mapSelections.has(key)) mapSelections.set(key, {});
    return {compact:true, idPrefix:'itinerary-', selection:mapSelections.get(key), renderDetails:marker=>mapCard(marker, variant), onSelect(marker, city) { mapSelections.get(key)[city] = marker.indices[0]; }};
  }
  function renderItinerary() {
    const filtered = days.filter(day => itineraryCity === 'all' || day.city === itineraryCity.toLowerCase() || (itineraryCity === 'Osaka' && day.city === 'kix'));
    if (!filtered.some(day => day.date === selectedDate)) { selectedDate = filtered[0].date; variantId = ''; }
    const day = days.find(day => day.date === selectedDate), variant = selectedVariant(day);
    variantId = variant?.id || '';
    const selectedWalks = variantWalks(day, variant);
    const variationLabels = {
      tokyo:'Прогулка по Токио', short:'Только ужин и Дотонбори', museum:'Музей и онсен',
      base:day.date === '2027-05-22' ? 'Намба и Синсайбаси' : day.date === '2027-05-17' ? 'Отдых у источников' : undefined
    };
    document.body.dataset.city = areaOf(day);
    main.innerHTML = `<div class="day-picker">
      <div class="day-ribbon" role="group" aria-label="Дни в мае">${filtered.map(item => `<a id="date-${item.date}" data-city="${areaOf(item)}" href="#itinerary/${itineraryCity}/${item.date}${item === day ? '/' + variant.id : ''}" aria-label="${dateLabel(item.date)} · ${dayCity(item)}" ${item === day ? 'aria-current="date"' : ''}>
        <small>${weekday(item.date)}</small><b>${Number(item.date.slice(-2))}</b></a>`).join('')}</div>
      ${link('Все дни', 'days', 'calendar')}
    </div>
    ${day.variants.length > 1 ? `<select id="day-variant" aria-label="Вариант дня">${day.variants.map(item => `<option value="${item.id}" ${item.id === variantId ? 'selected' : ''}>${esc(variationLabels[item.id] || item.label)}</option>`).join('')}</select>` : ''}
    <div class="itinerary-tabs" aria-label="Вид маршрута">${[['map','Карта','pin'],['program','Программа','checklist']].map(([mode,label,symbol]) => button(label, `data-itinerary-mode="${mode}" aria-pressed="${itineraryMode === mode}"`,symbol)).join('')}</div>
    <section id="itinerary-map" class="itinerary-map" ${itineraryMode !== 'map' ? 'hidden' : ''}>${window.DayMap.render(variant.map_points, cityAtlas, itineraryMapOptions(variant))}${button('Карта всего дня', 'data-action="day-map"', 'route')}</section>
    <section class="day-detail" ${itineraryMode !== 'program' ? 'hidden' : ''}>${timePlan(variant)}
      ${selectedWalks.map(walk => {
        const timing = schedule.segments?.[walk.id];
        return `<details class="walk-card"><summary><strong>${icon('route')}${esc(walk.title.replace(/^\d+ мая · /, ''))}</strong>${timing ? `<span>${walk.mode === 'walking' ? 'Переходы' : 'Переезд'}: ${duration(timing.travel_minutes)}${timing.google_distance_km ? ' · ' + String(timing.google_distance_km).replace('.', ',') + ' км' : ''}</span>` : ''}</summary><p>${esc(walk.description_ru)}</p><ol class="walk-stops">${walk.points.map((point,index) => `<li><button type="button" class="stop-name" data-walk-map="${walk.id}" data-point="${index}">${esc(point.name)}</button>${point.note ? `<p>${esc(point.note)}</p>` : ''}</li>`).join('')}</ol>${walk.cautions_ru ? `<p class="walk-caution">${esc(walk.cautions_ru)}</p>` : ''}<div class="walk-actions">${button('Карта остановок', `data-walk-map="${walk.id}"`, 'pin')}<a class="text-link" href="${esc(walk.google_maps_url)}" data-external-map target="_blank" rel="noopener noreferrer">Маршрут в Google Maps</a></div></details>`;
      }).join('')}</section>
      ${day.stay && itineraryMode === 'program' ? `<a class="stay-inline" href="#lodging/${trip.lodgings.indexOf(day.stay)}">${icon('bed')}<strong>${esc(day.stay.preferred)}</strong>${icon('chevron')}</a>` : ''}
      <details class="route-filter" ${itineraryCity === 'all' ? '' : 'open'}><summary>Город маршрута</summary><select id="itinerary-city" aria-label="Город маршрута"><option value="all">Все города</option>${['Tokyo','Hakone','Kyoto','Nara','Osaka'].map(city => `<option value="${city}" ${itineraryCity === city ? 'selected' : ''}>${cityName(city)}</option>`).join('')}</select></details>`;
    const ribbon = $('.day-ribbon');
    const chosen = $('[aria-current=date]', ribbon);
    const stride = chosen.offsetWidth + 6;
    const visible = Math.floor((ribbon.clientWidth + 6) / stride);
    ribbon.scrollLeft = chosen.offsetLeft - Math.floor(visible / 2) * stride;
    if (variant?.map_points?.length) {
      const map = $('#itinerary-map');
      window.DayMap.mount(map, variant.map_points, cityAtlas, itineraryMapOptions(variant));
      const legend = $('.dm-legend', map);
      const info = document.createElement('details');
      info.className = 'map-legend';
      info.innerHTML = `<summary>${icon('info')}О карте</summary>`;
      info.append(legend, $('.dm-caption', map), ...$$('.dm-sources', map));
      $('.dm-atlas', map).after(info);
    }
  }

  function renderPlaces() {
    if (!placeCityChosen) {
      const day = days.find(item => item.date === selectedDate);
      const city = day.date === trip.disneyland_date ? cityNames.Disney : dayCity(day);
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
    const scope = [placeFilters.city === 'all' ? 'Все города' : cityName(placeFilters.city), placeFilters.category === 'all' ? '' : placeFilters.category, placeFilters.sort === 'rating' ? 'по Tabelog' : placeFilters.sort === 'name' ? 'по названию' : ''].filter(Boolean).join(' · ');
    if (placeFilters.city !== 'all') document.body.dataset.city = placeFilters.city === 'Disneyland' ? 'tokyo' : placeFilters.city.toLowerCase();
    else delete document.body.dataset.city;
    $('#place-results-count').textContent = scope + ' · ' + filtered.length + ' из ' + places.length;
    $('#places-grid').innerHTML = filtered.map(place => `<article class="place-card" data-city="${place.city === 'Disneyland' ? 'tokyo' : place.city.toLowerCase()}">
      <div class="place-card-top"><button type="button" class="place-title" data-place="${place.id}">${esc(place.name)}</button>
        ${place.tabelog_score ? `<a class="rating" href="${esc(place.tabelog_url)}" aria-label="Tabelog ${esc(place.tabelog_score)}" target="_blank" rel="noopener noreferrer">${icon('star')}<span class="sr-only">Tabelog </span>${esc(place.tabelog_score)}</a>` : ''}</div>
      <p class="place-meta">${placeFilters.city === 'all' ? cityTag(place.city === 'Disneyland' ? 'tokyo' : place.city.toLowerCase()) + ' ' : ''}${esc(place.category)}</p>
      <p class="place-list-price">${esc(place.budget_jpy_text || 'Цена не указана')}</p>${bookingTag(foodBookings[place.id])}
      <p class="place-conditions">${esc(place.notes)}</p></article>`).join('') || `<div class="empty-state"><p>Попробуйте другой запрос или город.</p>${button('Снять фильтры', 'data-action="clear-place-filters"')}</div>`;
  }

  function renderLodging(selected) {
    main.innerHTML = `<div class="lodging-grid">${trip.lodgings.map((hotel, index) => {
      const row = hotelRows[index];
      const dates = Number(hotel.checkin.slice(-2)) + '–' + dateLabel(hotel.checkout);
      const nights = hotel.nights + ' ' + (hotel.nights === 1 ? 'ночь' : hotel.nights < 5 ? 'ночи' : 'ночей');
      const meal = {breakfast:'Завтрак', half_board:'Завтрак и ужин', room_only:'Без завтрака'}[hotel.meals];
      return `<article class="lodging-card" data-city="${hotel.city.toLowerCase()}" id="hotel-${index}">
        <div class="stay-dates">${icon('calendar')}${dates} · ${nights}${cityTag(hotel.city.toLowerCase())}</div>
        <h2>${esc(hotel.preferred)}</h2>
        <div class="stay-access">${icon('pin')}${esc(hotel.access)}</div>
        <div class="stay-tags"><span>${icon('bed')}${esc(hotel.beds)}</span><span>${icon('bowl')}${meal}</span></div>
        <div class="stay-terms">${esc(row.terms)}</div>
        <details class="stay-cost"><summary><span>Номер и адрес</span><strong>≈ ${money(hotel.estimate_rub)}</strong>${icon('chevron')}</summary>
          <p lang="ja">${esc(hotel.address)}</p>
          <p>${esc(row.room)}</p><p>${esc(row.breakdown)} · ${esc(row.price)}</p>
        </details>
        <div class="lodging-actions">${button('Карта', `data-hotel-map="${index}"`, 'pin')}
          <a class="text-link" href="${esc(row.offer)}" target="_blank" rel="noopener noreferrer">Тарифы на даты${icon('external')}</a></div>
      </article>`;
    }).join('')}</div>
    <div class="section-links">${link('Брони и решения','bookings','info')}${link('Сравнить отели','guide/stays','bed')}</div>`;
    if (trip.lodgings[selected]?.preferred) pendingFocus = 'hotel-' + selected;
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
      const change = Math.round(total) - trip.budget_total_rub;
      result.textContent = 'Итого ' + money(Math.round(total)) + '. ' + (change === 0
        ? 'Совпадает с основной сметой.'
        : (change > 0 ? 'Дороже' : 'Дешевле') + ' основной сметы на ' + money(Math.abs(change)) + '.');
    }
    form.addEventListener('submit', event => event.preventDefault());
    form.addEventListener('input', calculate);
    calculate();
  }

  function renderBudget() {
    const estimate = core.calculateBudget(trip.budget_rub);
    const symbols = { housing:'bed', flights:'plane', home_airport_transport:'route', food:'bowl', transport:'train', activities:'ticket', visa_insurance_connectivity:'book', shopping:'bag', reserve:'wallet' };
    main.innerHTML = `<section class="budget-card"><div class="budget-total-heading">
      <span>Смета на двоих · ¥100 ≈ ${Math.round(trip.budget_conversion_rub_per_jpy * 100)} ₽</span>
      <strong id="budget-total">${money(estimate.total)}</strong>
      <p>Ориентир — около ${money(trip.budget_target_rub)} с покупками и резервом.</p>
      ${button('Рассчитать свой вариант', 'data-action="budget-scenario"', 'wallet')}</div>
      <dl class="budget-list">${Object.entries(estimate.categories).map(([key, amount]) => `<div><dt>${icon(symbols[key])}${budgetLabels[key]}</dt><dd>${money(amount)}</dd></div>`).join('')}</dl>
    </section><div class="section-links">${link('Курс и поездка в Никко', 'guide/budget-sensitivity','info')}</div>`;
  }
  function renderReference(section, word) {
    if (!section) { renderReferenceHub(); return; }
    if (section === 'terms') {
      main.innerHTML = `<div class="field-search">${icon('search')}<input id="term-query" type="search" placeholder="Например, Синдзюку или Fuunji" aria-label="Найти название"></div><dl class="term-list" id="term-list"></dl>`;
      $('#term-query').value = word || '';
      dictionary(word || '');
      return;
    }
    main.innerHTML = window.TravelGuide.render(section);
    window.TravelGuide.mount();
  }
  function renderTasks() {
    const p = progress();
    const filtered = tasks.filter(task => taskFilter === 'all' || (taskFilter === 'done' ? state.tasks[task.id] : !state.tasks[task.id]));
    main.innerHTML = `<div class="task-count"><strong>${p.done} из ${p.total}</strong><span>выполнено</span></div><div class="progress-track"><span style="width:${p.percent}%"></span></div><div class="task-filters">${[['all', 'Все'], ['remaining', 'Осталось'], ['done', 'Готово']].map(([key, title]) => `<button type="button" class="filter-pill ${taskFilter === key ? 'active' : ''}" data-task-filter="${key}" aria-pressed="${taskFilter === key}">${title}</button>`).join('')}</div><section class="tasks-card">${filtered.map(taskRow).join('') || '<p>В этом списке пока нет задач.</p>'}</section><details class="prep-calendar"><summary>Календарь подготовки</summary><ol>${prepRows.map(row => `<li><strong>${row[0]}</strong><p>${row[1]}</p></li>`).join('')}</ol></details><details class="checklist-transfer"><summary>Перенести чеклист</summary><p>Отметки хранятся в этом браузере. Скачайте их для переноса в установленное приложение или на другое устройство.</p><div>${button('Скачать чеклист', 'data-action="export-checklist"', 'download')}${button('Загрузить чеклист', 'data-action="import-checklist"', 'upload')}</div></details><div class="prep-shortcuts">${link('Виза и въезд', 'guide/visa', 'book')}${link('Приложения и карты', 'guide/apps', 'pin')}${link('Связь', 'guide/connectivity', 'people')}</div>`;
  }

  function restoreGuide() {
    if (!activeGuide) return;
    // Chapters and standalone topics reuse the same nodes, but have separate snapshots.
    for (const detail of $$('details[open]', main)) detail.open = false;
    activeGuide.slot.replaceWith(activeGuide.content);
    activeGuide = null;
  }
  function renderGuide(node, panel) {
    const content = node.closest('details') || (panel.id === 'panel-route' ? node : panel);
    const slot = document.createComment('guide-slot');
    content.before(slot);
    main.innerHTML = '<div class="guide-content"></div>';
    content.hidden = false;
    $('.guide-content').append(content);
    activeGuide = {slot, content};
    if (node !== content && panel.id !== 'panel-' + node.id) requestAnimationFrame(() => {
      if (!main.contains(node)) return;
      focus(node);
      node.scrollIntoView({ block: 'start' });
    });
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
    let key = parts[0] || 'itinerary';
    const target = key === 'guide' ? parts[1] : key;
    if (['route','panel-route','google-walks'].includes(target)) key = 'days';
    if (target?.startsWith('walk-') && days.some(day=>day.date===target.slice(5))) {
      key = 'day'; parts[1] = target.slice(5); itineraryMode = 'program';
    }
    if (key === 'guide' && !parts[1]) key = 'reference';
    activeView = Object.hasOwn(viewLabels,key) ? key : key === 'day' ? 'itinerary' : 'guide';
    const guideNode = activeView === 'guide' ? document.getElementById(target) || document.getElementById('panel-' + target) : null;
    const panel = guideNode?.closest('.tab-panel');
    const guideKey = panel?.id.slice(6);
    if (activeView === 'guide' && !panel) {
      activeView = 'reference';
      parts = ['reference'];
    }
    if (key === 'day' && days.some(day=>day.date===parts[1])) { itineraryCity='all'; variantId=''; selectedDate=parts[1]; }
    if (key === 'itinerary' && parts.length > 1) {
      itineraryCity=['Tokyo','Hakone','Kyoto','Osaka','Nara'].includes(parts[1])?parts[1]:'all';
      if(days.some(day=>day.date===parts[2])) { if(selectedDate!==parts[2])variantId=''; selectedDate=parts[2]; }
      variantId=parts[3]||'';
    }
    document.body.dataset.view=activeView;
    delete document.body.dataset.city;
    ({overview:renderOverview,itinerary:renderItinerary,places:renderPlaces,lodging:()=>renderLodging(parts[1]),bookings:renderBookings,estimate:renderBudget,tasks:renderTasks,reference:()=>renderReference(parts[1],parts[2]),guide:()=>renderGuide(guideNode,panel),settings:renderSettings,days:renderDays})[activeView]();
    const tripTopic = activeView === 'guide' && ['housing','budget','checklist'].includes(guideKey);
    const primary = ['lodging','bookings','estimate','tasks','settings'].includes(activeView) || tripTopic
      ? 'overview' : activeView === 'guide' ? (guideKey === 'route' ? 'itinerary' : 'reference') : activeView === 'days' ? 'itinerary' : activeView;
    $$('[data-nav]').forEach(node=>{if(node.dataset.nav===primary)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
    const topic = topics.find(([,hash]) => hash === (key === 'reference' ? 'reference/' + parts[1] : 'guide/' + target));
    const guideTitle = guideKey === 'route' ? $('summary, h2', activeGuide.content)?.textContent
      : guideIndex.find(item => item.key === target)?.label || trip.navigation_tabs.find(tab => tab.id === guideKey)?.label;
    const label = topic?.[0] || (activeView === 'guide' ? guideTitle : viewLabels[activeView]);
    const back = $('#back-topic');
    back.hidden = !(activeView === 'guide' || activeView === 'days' || (activeView === 'reference' && parts[1]));
    const parent = activeGuide && guideKey === 'route' ? 'days' : primary;
    back.href = '#' + parent;
    back.setAttribute('aria-label','Назад · ' + viewLabels[parent]);
    $('#current-section').textContent = label;
    $('#current-section').classList.toggle('sr-only', activeView === 'itinerary');
    const day=days.find(item=>item.date===selectedDate);
    const dayTitle = selectedVariant(day).id.startsWith('nikko') ? 'Горные озёра Никко' : day.title;
    $('.itinerary-title').textContent = activeView === 'itinerary' ? dayTitle : '';
    const detail = $('#section-detail');
    const route = activeView === 'itinerary';
    detail.textContent = route ? dateLabel(day.date) + ' · ' + dayCity(day)
      : activeView === 'days' ? 'Май 2027' : label;
    detail.classList.toggle('sr-only', !route && activeView !== 'days');
    document.title=label+' · Япония 2027'; progress();
    renderedKey=activeView==='itinerary'?[activeView,selectedDate,variantId,itineraryMode].join('/'):activeView==='reference'?parts.join('/'):activeView==='guide'?['guide',guideKey,key==='guide'?parts[1]||'route':key].join('/'):activeView;
    const snapshot=viewSnapshots.get(renderedKey);
    if(snapshot){
      $$('details',main).forEach((node,index)=>{node.open=!!snapshot.details[index];});
      if(snapshot.foodCategory)$('[data-fg-filter="'+snapshot.foodCategory+'"]',main)?.click();
      snapshot.queries.forEach(([id,value])=>{const input=document.getElementById(id);if(input&&main.contains(input)){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}});
    }
    if (activeGuide?.content.tagName === 'DETAILS') activeGuide.content.open = true;
    if(!options.keepScroll)window.scrollTo({top:snapshot?.scroll||0,behavior:'instant'});
    if(pendingFocus){
      const target = document.getElementById(pendingFocus);
      focus(target);
      if (activeView === 'lodging' && target) {
        $('.stay-cost', target).open = true;
        target.scrollIntoView({block:'start'});
      }
      pendingFocus=null;
    }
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
    openDialog(place.name, `<p class="place-japanese">${esc(place.name_ja)}</p><p class="modal-price">${esc(place.budget_jpy_text || 'Цена не указана')}</p><p>${esc(place.notes)}</p><p class="modal-address">${esc(place.address)}</p>${bookingTag(foodBookings[place.id])}${mapWidget([point], place.google_maps_url, show)}<div class="modal-sources">${place.tabelog_url ? `<a href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog${place.tabelog_score ? ' · ' + esc(place.tabelog_score) : ''}</a>` : ''}${place.official_url ? `<a href="${esc(place.official_url)}" target="_blank" rel="noopener noreferrer">Сайт заведения</a>` : ''}</div>`);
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
    const value = normalize(query.trim());
    const results = value ? [
      ...terms.filter(term => [term.name,...term.aliases].some(alias=>normalize(alias).includes(value))).slice(0,3)
        .map(term => ({ hash:'reference/terms/'+encodeURIComponent(term.name), title:term.name, label:term.meaning })),
      ...days.filter(day => normalize([day.title,dateLabel(day.date),...day.variants.flatMap(v=>v.blocks.map(b=>b.title+' '+b.note))].join(' ')).includes(value)).slice(0,4)
        .map(day => ({ hash:'day/'+day.date,title:dateLabel(day.date)+' · '+day.title,label:dayCity(day) })),
      ...core.filterPlaces(places, { query }).slice(0, 4).map(place => ({ place: place.id, title: place.name, label: cityName(place.city) })),
      ...guideIndex.filter(item => item.text.includes(value)).slice(0, 4).map(item => ({ hash: 'guide/' + item.key, title: item.label, label: 'Справочник' }))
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
    if (target.dataset.terms) {
      const items = target.dataset.terms.split(',').map(index=>terms[index]);
      openDialog('Что это', `<dl class="term-list">${definitions(items)}</dl>`);
    }
    if (target.dataset.stop !== undefined) {
      const index = Number(target.dataset.stop);
      itineraryMode = 'map';
      render({keepScroll:true});
      const pin = $$('#itinerary-map [data-dm-visits]').find(node => node.dataset.dmVisits.split(',').includes(String(index + 1)));
      if (pin) {
        pin.click();
        pin.focus({preventScroll:true});
        pin.closest('.dm-city-card').scrollIntoView({block:'nearest'});
      }
    }
    if (target.dataset.itineraryMode) { itineraryMode=target.dataset.itineraryMode; render({focus:true}); }
    if (target.dataset.placeMap) showPlace(target.dataset.placeMap, true);
    if (target.dataset.walkMap) { const walk = walks.find(item => item.id === target.dataset.walkMap); if (walk) showMap(walk.points, walk.google_maps_url, walk.title, target.dataset.point === undefined ? -1 : Number(target.dataset.point)); }
    if (target.dataset.hotelMap !== undefined) {
      const hotel = trip.lodgings[Number(target.dataset.hotelMap)];
      const query = hotel.preferred + ', ' + hotel.address;
      showMap([{ name: hotel.preferred, query }], 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query), hotel.preferred);
    }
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
    if (event.target.id === 'term-query') dictionary(event.target.value);
  });
  document.addEventListener('change', async event => {
    const target = event.target;
    if (target.dataset.task) {
      const result = store.setTask(target.dataset.task, target.checked); state = result.state;
      if (!result.saved) toast('Браузер не сохранил отметки. Скачайте чеклист перед закрытием.');
      const id = target.id; render({ keepScroll: true }); focus(document.getElementById(id) || $('.task-filters .active') || main);
    }
    if (target.id === 'itinerary-city') navigate('itinerary/' + target.value, 'itinerary-city');

    if (target.id === 'day-variant') navigate('itinerary/' + itineraryCity + '/' + selectedDate + '/' + target.value, 'day-variant');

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
