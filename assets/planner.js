(function () {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const json = id => JSON.parse(document.getElementById(id).textContent);
  const trip = json('trip-state');
  const places = json('places-data').places;
  const walks = json('walks-data').segments;
  const source = $('#source-document');
  const originalMain = $('#tab-content', source);
  const guidePanels = $$('.tab-panel', source);
  const core = window.PlannerCore;
  const money = amount => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(amount) + ' ₽';
  const dateLabel = (date, options = {}) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', ...options }).format(new Date(date + 'T12:00:00Z'));
  const cityNames = { Tokyo: 'Токио', Hakone: 'Хаконэ', Kyoto: 'Киото', Osaka: 'Осака', Nara: 'Нара', Nikko: 'Никко', Disney: 'Disneyland', 'Tokyo Disney Resort': 'Disneyland', Moscow: 'Москва' };
  const cityName = city => cityNames[city] || city;
  places.forEach(place => { place.searchText = cityName(place.city); });
  const paths = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    route: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M8 5h8a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h8"/>',
    pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    bed: '<path d="M3 19V5m18 14V9H3m0 7h18M6 9V6h5v3m2 0V6h5v3"/>',
    wallet: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8V5a2 2 0 0 1 2-2h12v2m4 6h-6v5h6"/><path d="M17 13.5h.01"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    checklist: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 8 1 1 2-2m-3 7 1 1 2-2m3-5h3m-3 6h3"/>',
    book: '<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15"/>',
    search: '<circle cx="10.8" cy="10.8" r="7.2"/><path d="m16 16 5 5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/>',
    people: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5v1"/>',
    heart: '<path d="M20.5 4.5a5 5 0 0 0-7 0L12 6l-1.5-1.5a5 5 0 0 0-7 7L12 20l8.5-8.5a5 5 0 0 0 0-7Z"/>',
    bowl: '<path d="M3 12h18a9 9 0 0 1-18 0Zm4 8h10M6 5l12 4M8 3l12 4"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
    printer: '<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6Z"/>',
    sparkles: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Zm7-1v4m-2-2h4"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
    mountain: '<path d="m2 20 7-14 5 9 3-6 5 11H2Zm4-8 3 1 2-3"/>',
    plane: '<path d="m22 3-8 18-3-8-8-3 19-7ZM11 13l5-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
    reset: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'
  };
  const icon = (name, className = '') => '<svg class="icon ' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.pin) + '</svg>';
  $$('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

  const titles = ['Полёт в Японию', 'Здравствуй, Токио', 'Мэйдзи и энергия Сибуи', 'Тихая Асакуса', 'День в Disneyland', 'Сады Синдзюку', 'Токио или горный Никко', 'Гиндза и Маруноути', 'Из Токио в Хаконэ', 'День без спешки', 'Поезд в Киото', 'Тории и старые улицы', 'Бамбук Арасиямы', 'Дневная поездка в Нару', 'Огни Осаки', 'Домой через Кансай'];
  const rows = $$('#route table', source)[0].tBodies[0].rows;
  const days = Array.from(rows).map((row, i) => {
    const date = '2027-05-' + String(i + 8).padStart(2, '0');
    const stay = trip.lodgings.find(hotel => date >= hotel.checkin && date < hotel.checkout);
    return { date, number: i + 1, title: titles[i], pace: row.cells[1].textContent.trim(), description: row.cells[2].textContent.trim(), city: stay ? stay.city : (i === 0 ? 'Moscow' : 'Osaka'), stay, walks: walks.filter(walk => walk.date === date) };
  });
  const taskNodes = $$('#next > ul.checklist > li', source);
  const hashText = text => Array.from(text).reduce((hash, char) => ((hash * 31 + char.charCodeAt(0)) >>> 0), 0).toString(36);
  const tasks = taskNodes.map(node => ({ id: 'task-' + hashText(node.textContent.trim()), html: node.innerHTML, text: node.textContent.trim(), node }));
  const budgetLabels = { housing: 'Жильё и купальни', flights: 'Международные перелёты', home_airport_transport: 'Москва ↔ Шереметьево', food: 'Еда', transport: 'Транспорт в Японии', activities: 'Disneyland и посещения', visa_insurance_connectivity: 'Виза, страховки и связь', shopping: 'Шоппинг', reserve: 'Резерв' };
  const budgetColors = { housing: '#246451', flights: '#73a08b', home_airport_transport: '#b7c8a9', food: '#d58a61', transport: '#79a7b3', activities: '#a49ac1', visa_insurance_connectivity: '#d2bd85', shopping: '#bd6c69', reserve: '#a8b3bf' };
  const allowed = { tasks: tasks.map(task => task.id), places: places.map(place => place.id), days: days.map(day => day.date), budget: Object.keys(trip.budget_rub) };
  let storage = null;
  try { storage = window.localStorage; } catch { /* The in-memory plan stays usable. */ }
  const store = core.createStore(storage, allowed);
  let state = store.read();
  let storageWarning = false;
  let unsavedChanges = false;
  let activeGuide = null;
  let guideSlot = null;
  let guideFocusTarget = null;
  let pendingFocus = null;
  let activeView = 'overview';
  let selectedDate = '2027-05-10';
  let itineraryCity = 'all';
  let taskFilter = 'all';
  let placeFilters = { city: 'all', category: 'all', query: '', sort: 'default', favoritesOnly: false };
  const guideIndex = guidePanels.map(panel => {
    const key = panel.id.replace('panel-', '');
    return { key, label: trip.navigation_tabs.find(tab => tab.id === key).label, text: panel.textContent.replace(/\s+/g, ' ').trim() };
  });
  const main = $('#workspace');
  const nav = [
    ['overview', 'Обзор поездки', 'overview'], ['itinerary', 'Маршрут по дням', 'route'], ['places', 'Места и еда', 'bowl'],
    ['lodging', 'Где остановиться', 'bed'], ['estimate', 'Бюджет', 'wallet'], ['tasks', 'Подготовка', 'checklist'], ['guide', 'Путеводитель', 'book']
  ];
  $('#primary-nav').innerHTML = nav.map(([key, title, symbol]) => '<a href="#' + key + '" data-nav="' + key + '">' + icon(symbol) + '<span>' + title + '</span>' + (key === 'places' ? '<span class="nav-count">43</span>' : '') + (key === 'tasks' ? '<span class="nav-count" id="nav-task-count"></span>' : '') + '</a>').join('');
  $$('a[href^="http"]', source).forEach(link => { link.target = '_blank'; link.rel = 'noopener noreferrer'; });

  function toast(message) {
    const node = $('#toast');
    node.textContent = message;
    node.classList.add('visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('visible'), 4200);
  }
  function persist() {
    const success = store.write(state);
    unsavedChanges = !success;
    if (!success && !storageWarning) {
      storageWarning = true;
      toast('Браузер не сохраняет прогресс. Экспортируйте его перед закрытием.');
    }
    updateProgress();
    return success;
  }
  window.addEventListener('tabi:before-update', event => {
    if (unsavedChanges) {
      event.preventDefault();
      toast('Обновление отложено: экспортируйте прогресс и откройте приложение заново.');
    }
  });
  function updateProgress() {
    const done = tasks.filter(task => state.tasks[task.id]).length;
    const count = $('#nav-task-count');
    if (count) count.textContent = (tasks.length - done) || '✓';
    tasks.forEach(task => task.node.classList.toggle('done', !!state.tasks[task.id]));
    return { done, total: tasks.length, percent: Math.round(done / tasks.length * 100) };
  }
  function pageHead(kicker, title, description, extra = '') {
    return '<div class="page-heading"><div><p class="app-eyebrow">' + kicker + '</p><h1>' + title + '</h1>' + (description ? '<p class="page-description">' + description + '</p>' : '') + '</div>' + extra + '</div>';
  }
  function sectionHead(title, link = '', label = '') {
    return '<div class="section-heading"><h2>' + title + '</h2>' + (link ? '<a class="text-link" href="#' + link + '">' + label + '</a>' : '') + '</div>';
  }
  function datePill() { return '<span class="date-pill">' + icon('calendar') + '8–23 мая 2027</span>'; }
  function cityPills(selected, purpose, cities) {
    return '<div class="filter-pills" aria-label="Город">' + [['all', 'Все города'], ...cities.map(city => [city, cityName(city)])].map(([value, name]) => '<button class="filter-pill ' + (selected === value ? 'active' : '') + '" type="button" data-' + purpose + '="' + escape(value) + '" aria-pressed="' + (selected === value) + '">' + name + '</button>').join('') + '</div>';
  }
  function paceClass(day) { return /Насыщ|насыщ/.test(day.pace) ? 'peach' : /Дорога|Переезд/.test(day.pace) ? 'blue' : 'green'; }
  function dayLink(day, compact = false) {
    return '<a class="day-preview ' + (compact ? 'compact' : '') + '" href="#day/' + day.date + '"><div class="day-preview-date"><strong>' + Number(day.date.slice(-2)) + '</strong><span>МАЯ · ' + dateLabel(day.date, { weekday: 'short' }).split(',')[0].replace('.', '') + '</span></div><span class="city-label">' + cityName(day.city) + '</span><h3>' + day.title + '</h3><span class="pace-tag ' + paceClass(day) + '">' + escape(day.pace) + '</span></a>';
  }
  function taskRow(task, compact = false) {
    const checked = !!state.tasks[task.id];
    return '<div class="task-row ' + (checked ? 'is-complete ' : '') + (compact ? 'compact' : '') + '"><input type="checkbox" id="check-' + task.id + '" data-task="' + task.id + '" ' + (checked ? 'checked' : '') + ' aria-label="' + escape(task.text) + '"><div class="task-copy">' + task.html + '</div></div>';
  }
  function journeyMap() {
    return '<div class="journey-map"><svg viewBox="0 0 640 270" role="img" aria-label="Схема маршрута по Хонсю: Токио, Хаконэ, Киото, Осака; выезд в Нару"><defs><pattern id="map-grid" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".75" fill="#d5dfd9"/></pattern></defs><rect width="640" height="270" fill="url(#map-grid)"/><path d="M615-20 586 21 569 33 565 58 547 75 533 84 537 109 516 121 492 127 479 148 453 144 428 158 394 162 380 175 355 171 329 184 310 179 289 194 263 194 252 217 232 226 207 224 193 239 168 232 160 219 138 227 128 247 103 249 83 263 61 254 73 237 96 227 103 211 125 206 148 193 177 185 198 174 222 173 238 160 261 153 285 157 307 143 337 145 357 130 386 134 408 120 433 119 451 103 470 106 489 85 510 75 521 47 545 36 548 14 570-8Z" fill="#dce7dc" stroke="#c6d6c6" stroke-width="1.3"/><path d="m221 236 28 3 15 13-27 4-24-8-27 6-8-8Z" fill="#e2eade"/><path d="M470 109Q450 135 410 141T267 175Q237 177 217 203" fill="none" stroke="#2b6b57" stroke-width="3" stroke-dasharray="5 5"/><path d="M267 175 285 216" fill="none" stroke="#b58a67" stroke-width="2" stroke-dasharray="3 4"/><circle cx="470" cy="109" r="11" fill="#fff"/><circle cx="470" cy="109" r="5" fill="#276651"/><circle cx="410" cy="141" r="9" fill="#fff"/><circle cx="410" cy="141" r="4" fill="#276651"/><circle cx="267" cy="175" r="9" fill="#fff"/><circle cx="267" cy="175" r="4" fill="#276651"/><circle cx="217" cy="203" r="9" fill="#fff"/><circle cx="217" cy="203" r="4" fill="#d7865e"/><circle cx="285" cy="216" r="4" fill="#b58a67"/><text x="470" y="83" text-anchor="middle">Токио</text><text x="414" y="175" text-anchor="middle">Хаконэ</text><text x="268" y="151" text-anchor="middle">Киото</text><text x="174" y="211" text-anchor="end">Осака</text><text x="303" y="222" class="map-secondary">Нара</text><text x="38" y="50" class="map-sea">ЯПОНСКОЕ МОРЕ</text><text x="440" y="238" class="map-sea">ТИХИЙ ОКЕАН</text><text x="51" y="86" class="map-japan">本州</text></svg><span class="map-caption">Схема маршрута</span></div>';
  }
  function renderOverview() {
    const progress = updateProgress();
    const remaining = tasks.filter(task => !state.tasks[task.id]);
    const total = core.calculateBudget(trip.budget_rub, state.budget).total;
    main.innerHTML = pageHead('ВАША СЛЕДУЮЩАЯ ИСТОРИЯ', 'Япония ждёт.', '', datePill()) +
      '<section class="trip-hero"><div class="hero-copy"><span class="hero-eyebrow">日本 · JAPAN 2027</span><h2>Мегаполисы. Горы.<br>Немного магии.</h2><p>Первое путешествие вдвоём.<br>От улиц Токио до тихих купален Хаконэ.</p><a class="button button-white" href="#itinerary">' + icon('route') + 'Открыть маршрут</a></div><span class="hero-stamp">旅</span><div class="hero-location">' + icon('pin') + 'Токио · Хаконэ · Киото · Осака</div></section>' +
      '<div class="stat-grid"><div class="metric-card"><span class="metric-icon sage">' + icon('calendar') + '</span><div><strong>16 <small>дней</small></strong><span>8–23 мая · 14 ночей</span></div></div><div class="metric-card"><span class="metric-icon sand">' + icon('pin') + '</span><div><strong>4 <small>города</small></strong><span>И один день в Наре</span></div></div><div class="metric-card"><span class="metric-icon lavender">' + icon('bowl') + '</span><div><strong>' + places.length + ' <small>места</small></strong><span>В вашей подборке еды</span></div></div><a class="metric-card" href="#estimate"><span class="metric-icon blue">' + icon('wallet') + '</span><div><strong>' + money(total) + '</strong><span>Ориентир сметы на двоих</span></div></a></div>' +
      '<div class="overview-columns"><section class="surface route-surface">' + sectionHead('Четыре главы путешествия', 'itinerary', 'Весь маршрут') + journeyMap() + '<div class="city-stages">' + trip.lodgings.map((hotel, i) => '<a href="#itinerary/' + hotel.city + '"><span class="stage-dot stage-' + i + '"></span><strong>' + cityName(hotel.city) + '</strong><span>' + hotel.nights + ' ' + (hotel.nights === 1 ? 'ночь' : hotel.nights < 5 ? 'ночи' : 'ночей') + ' · ' + Number(hotel.checkin.slice(-2)) + '–' + Number(hotel.checkout.slice(-2)) + ' мая</span></a>').join('') + '</div></section>' +
      '<section class="surface preparation-preview">' + sectionHead('До первого «конничива»', 'tasks', 'Все задачи') + '<div class="progress-summary"><div><strong>' + progress.percent + '%</strong><span>подготовки позади</span></div><span>' + progress.done + ' из ' + progress.total + '</span></div><div class="progress-track"><span style="width:' + progress.percent + '%"></span></div><div class="preview-task-list">' + (remaining.length ? remaining.slice(0, 3).map(task => taskRow(task, true)).join('') : '<div class="all-done">' + icon('check') + '<strong>Всё готово к путешествию</strong><p>Осталось дождаться вылета.</p></div>') + '</div><a class="preparation-link" href="#guide/visa">' + icon('calendar') + '<span><strong>Вторая половина февраля</strong><span>Подать визовые документы</span></span>' + icon('chevron') + '</a></section></div>' +
      '<section class="day-section">' + sectionHead('Каждый день — своя история', 'itinerary', 'Все 16 дней') + '<div class="day-preview-grid">' + days.slice(2, 6).map(day => dayLink(day)).join('') + '</div></section>' +
      '<div class="gentle-note">' + icon('info') + '<p>Жильё, билеты и активности — плановые варианты. Цены указаны как ориентиры сметы.</p><a href="#guide">Полный план</a></div>';
  }
  function renderItinerary() {
    const filtered = days.filter(day => itineraryCity === 'all' || day.city === itineraryCity || (itineraryCity === 'Nara' && day.date === '2027-05-21'));
    if (!filtered.some(day => day.date === selectedDate)) selectedDate = filtered[0]?.date || days[0].date;
    const selected = days.find(day => day.date === selectedDate);
    main.innerHTML = pageHead('ДЕНЬ ЗА ДНЁМ', 'Путешествие в своём ритме.', 'Прогулки, переезды и время просто побыть в Японии.', datePill()) + cityPills(itineraryCity, 'itinerary-city', ['Tokyo', 'Hakone', 'Kyoto', 'Osaka', 'Nara']) + '<div class="itinerary-layout"><div class="day-list" aria-label="Дни поездки">' + filtered.map(day => '<button type="button" class="day-list-item ' + (day.date === selectedDate ? 'selected' : '') + '" data-day="' + day.date + '" aria-pressed="' + (day.date === selectedDate) + '"><span class="day-date"><strong>' + Number(day.date.slice(-2)) + '</strong><span>' + dateLabel(day.date, { weekday: 'short' }).split(',')[0].replace('.', '') + '</span></span><span class="day-list-copy"><span>' + cityName(day.city) + ' · день ' + day.number + '</span><strong>' + day.title + '</strong></span><span class="day-indicator ' + paceClass(day) + '"></span></button>').join('') + '</div><section class="surface day-detail">' + dayDetail(selected) + '</section></div>';
    const list = $('.day-list');
    const selectedButton = $('.day-list-item.selected');
    if (selectedButton) {
      if (matchMedia('(max-width:620px)').matches) list.scrollLeft = selectedButton.offsetLeft - list.offsetLeft - (list.clientWidth - selectedButton.offsetWidth) / 2;
      else list.scrollTop = selectedButton.offsetTop - list.offsetTop - (list.clientHeight - selectedButton.offsetHeight) / 2;
    }
  }
  function dayDetail(day) {
    return '<div class="day-detail-top"><span class="app-eyebrow">ДЕНЬ ' + String(day.number).padStart(2, '0') + ' · ' + cityName(day.city).toLocaleUpperCase('ru') + '</span><span class="pace-tag ' + paceClass(day) + '">' + escape(day.pace) + '</span></div><p class="day-full-date">' + dateLabel(day.date, { weekday: 'long' }) + '</p><h2>' + day.title + '</h2><p class="day-description">' + escape(day.description) + '</p>' +
      (day.stay ? '<div class="stay-inline">' + icon('bed') + '<div><span>Остановиться · плановый вариант</span><strong>' + escape(day.stay.preferred) + '</strong></div><a class="icon-button" href="#lodging" aria-label="Открыть варианты жилья">' + icon('chevron') + '</a></div>' : '') +
      '<div class="walks-heading"><h3>' + (day.date === '2027-05-14' ? 'Варианты прогулок' : 'Прогулки на этот день') + '</h3><span>' + day.walks.length + '</span></div>' +
      (day.walks.length ? day.walks.map(walk => '<details class="walk-card"><summary><span class="walk-icon">' + icon('route') + '</span><span>' + escape(walk.title) + '</span><span class="summary-chevron">' + icon('chevron') + '</span></summary><p>' + escape(walk.description_ru) + '</p><ol class="walk-stops">' + walk.points.map(point => '<li><strong>' + escape(point.name) + '</strong>' + (point.note ? '<span>' + escape(point.note) + '</span>' : '') + '</li>').join('') + '</ol>' + (walk.cautions_ru ? '<p class="walk-caution">' + icon('info') + '<span>' + escape(walk.cautions_ru) + '</span></p>' : '') + '<a class="button button-outline" href="' + escape(walk.google_maps_url) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + 'Открыть в Google Maps</a></details>').join('') : '<div class="quiet-block">' + icon(day.date === trip.disneyland_date ? 'sparkles' : 'sun') + '<p>' + (day.date === trip.disneyland_date ? 'Билеты и Premier Access выбираются отдельно. Подробности и план дня — в путеводителе.' : 'Отдельный пеший маршрут не задан. Ориентируйтесь на программу дня и своё настроение.') + '</p><a class="text-link" href="#guide/' + (day.date === trip.disneyland_date ? 'disney' : 'route') + '">Читать подробности</a></div>') +
      '<div class="day-notes"><label for="day-note">' + icon('book') + 'Мои заметки</label><textarea id="day-note" maxlength="2000" rows="3" placeholder="Что хочется увидеть, адрес или идея для этого дня…" data-note="' + day.date + '">' + escape(state.notes[day.date] || '') + '</textarea><span class="note-status" id="note-status">Только в вашем браузере · можно перенести через экспорт</span></div>';
  }
  function renderPlaces() {
    main.innerHTML = pageHead('ВКУС ПУТЕШЕСТВИЯ', 'Хорошие места уже найдены.', '43 кандидата: от утреннего мисо-супа до окономияки в Осаке.', '<a class="button button-outline" href="maps/japan-food-places.csv" download>' + icon('download') + 'CSV для My Maps</a>') +
      cityPills(placeFilters.city, 'place-city', [...new Set(places.map(place => place.city))]) +
      '<div class="places-toolbar"><div class="field-search">' + icon('search') + '<input id="place-query" type="search" value="' + escape(placeFilters.query) + '" placeholder="Название, блюдо или район" aria-label="Найти место"></div><label class="sr-only" for="place-category">Тип места</label><select id="place-category"><option value="all">Все типы</option>' + [...new Set(places.map(place => place.category))].map(category => '<option ' + (placeFilters.category === category ? 'selected ' : '') + 'value="' + escape(category) + '">' + escape(category) + '</option>').join('') + '</select><button type="button" class="button favorite-filter ' + (placeFilters.favoritesOnly ? 'is-saved' : '') + '" data-action="favorite-filter" aria-pressed="' + placeFilters.favoritesOnly + '">' + icon('heart') + '<span>Избранное</span><span id="favorite-count">' + state.favorites.length + '</span></button></div><div class="results-toolbar"><span id="place-results-count" aria-live="polite"></span><label for="place-sort">Порядок <select id="place-sort"><option value="default">По плану</option><option value="rating">По оценке Tabelog</option><option value="name">По названию</option></select></label></div><div id="places-grid" class="places-grid"></div><p class="view-footnote">Цены — ориентиры. Подробности, часы и ограничения указаны в карточках и <a href="#guide/food">путеводителе</a>. Карта My Maps создаётся импортом CSV в вашем Google-аккаунте.</p>';
    $('#place-sort').value = placeFilters.sort;
    updatePlaces();
  }
  function updatePlaces() {
    const filtered = core.filterPlaces(places, { ...placeFilters, favorites: state.favorites });
    $('#place-results-count').textContent = 'Показано ' + filtered.length + ' из ' + places.length + ' мест';
    $('#places-grid').innerHTML = filtered.length ? filtered.map(place => {
      const saved = state.favorites.includes(place.id);
      const cityClass = ['Tokyo', 'Hakone', 'Kyoto', 'Osaka'].includes(place.city) ? place.city.toLowerCase() : 'other';
      return '<article class="place-card"><div class="place-card-top"><span class="place-symbol ' + cityClass + '">' + icon(/завтрак/.test(place.category) ? 'sun' : 'bowl') + '</span><span class="city-label">' + escape(cityName(place.city)) + '</span><button class="icon-button favorite-button ' + (saved ? 'is-saved' : '') + '" type="button" data-favorite="' + escape(place.id) + '" aria-label="' + escape((saved ? 'Убрать из избранного: ' : 'В избранное: ') + place.name) + '" aria-pressed="' + saved + '">' + icon('heart') + '</button></div><p class="place-japanese">' + escape(place.name_ja || place.category) + '</p><h2><button class="place-title" type="button" data-place="' + escape(place.id) + '">' + escape(place.name) + '</button></h2><div class="place-meta"><span class="place-priority">' + escape(place.priority) + '</span>' + (place.tabelog_score ? '<a class="rating" href="' + escape(place.tabelog_url) + '" target="_blank" rel="noopener noreferrer" aria-label="Tabelog: ' + escape(place.tabelog_score) + '">' + icon('star') + escape(place.tabelog_score) + '<small>Tabelog</small></a>' : '') + '</div><p class="place-notes">' + escape(place.notes) + '</p><div class="place-card-bottom"><span>' + escape(place.budget_jpy_text || 'Цена не указана') + '</span><a class="small-map-link" href="' + escape(place.google_maps_url) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + 'На карте</a></div></article>';
    }).join('') : '<div class="empty-state">' + icon(placeFilters.favoritesOnly ? 'heart' : 'search') + '<h2>' + (placeFilters.favoritesOnly ? 'Здесь будут любимые места' : 'Подходящих мест пока нет') + '</h2><p>' + (placeFilters.favoritesOnly ? 'Нажимайте на сердечко в карточке, чтобы сохранить место.' : 'Попробуйте другой запрос или снимите фильтры.') + '</p><button class="button button-primary" type="button" data-action="clear-place-filters">Показать все места</button></div>';
    $('#favorite-count').textContent = state.favorites.length;
  }
  function showPlace(id) {
    const place = places.find(item => item.id === id);
    if (!place) return;
    $('#place-dialog-content').innerHTML = '<div class="modal-symbol">' + icon('bowl') + '</div><p class="app-eyebrow">' + escape(cityName(place.city)) + ' · ' + escape(place.category) + '</p><h2 id="place-dialog-title">' + escape(place.name) + '</h2><p class="place-japanese">' + escape(place.name_ja) + '</p><span class="pace-tag green">' + escape(place.priority) + '</span><p class="modal-price">' + escape(place.budget_jpy_text || 'Цена не указана') + '</p><p>' + escape(place.notes) + '</p><p class="modal-address">' + icon('pin') + escape(place.address) + '</p><div class="modal-actions"><a class="button button-primary" href="' + escape(place.google_maps_url) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + 'Google Maps</a>' + (place.tabelog_url ? '<a class="button button-outline" href="' + escape(place.tabelog_url) + '" target="_blank" rel="noopener noreferrer">Tabelog' + (place.tabelog_score ? ' · ' + escape(place.tabelog_score) : '') + '</a>' : '') + (place.official_url ? '<a class="text-link" href="' + escape(place.official_url) + '" target="_blank" rel="noopener noreferrer">Сайт заведения</a>' : '') + '</div><p class="view-footnote">Плановый вариант · цена для сметы</p>';
    $('#place-dialog').showModal();
  }
  function renderLodging() {
    const hotelRows = Array.from($$('#stays table', source)[0].tBodies[0].rows);
    main.innerHTML = pageHead('ЧЕТЫРЕ МЕСТА, ГДЕ ВЫ ДОМА', 'Просыпаться в Японии.', '14 ночей: город, горы, традиционные улицы и последняя ночь у Namba.', '<span class="status-pill">' + icon('info') + 'Плановые варианты</span>') +
      '<div class="lodging-grid">' + trip.lodgings.map((hotel, i) => {
        const row = hotelRows[i];
        return '<article class="lodging-card"><div class="lodging-cover city-' + hotel.city.toLowerCase() + '"><span class="lodging-kanji" aria-hidden="true">' + ['東京', '箱根', '京都', '大阪'][i] + '</span><span class="lodging-city">' + cityName(hotel.city) + '</span><span class="lodging-nights">' + hotel.nights + ' ' + (hotel.nights === 1 ? 'ночь' : hotel.nights < 5 ? 'ночи' : 'ночей') + '</span></div><div class="lodging-copy"><p class="lodging-dates">' + icon('calendar') + dateLabel(hotel.checkin) + ' — ' + dateLabel(hotel.checkout) + '</p><h2>' + escape(hotel.preferred) + '</h2><div class="lodging-room">' + row.cells[1].innerHTML + '</div><div class="lodging-price"><span>Ориентир за всё проживание</span><strong>' + row.cells[2].innerHTML + '</strong></div><details><summary>Условия и расположение</summary><p>' + row.cells[3].innerHTML + '</p></details><div class="lodging-actions"><a class="text-link" href="https://www.google.com/maps/search/?api=1&amp;query=' + encodeURIComponent(hotel.preferred) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + 'Расположение</a><a class="text-link" href="#guide/' + (hotel.city === 'Hakone' ? 'hakone' : 'stays') + '">Все подробности</a></div></div></article>';
      }).join('') + '</div><div class="gentle-note">' + icon('info') + '<p>Условия зависят от выбранного тарифа. Сроки оплаты, отмены и местные сборы указаны в карточках.</p><a href="#guide/stays">Альтернативы жилья</a></div>';
  }
  function budgetChart(categories, total) {
    let position = 0;
    const colors = Object.entries(categories).map(([key, amount]) => {
      const start = position;
      position += total ? amount / total * 100 : 0;
      return budgetColors[key] + ' ' + start + '% ' + position + '%';
    });
    return '<div class="budget-donut" style="background:conic-gradient(' + (total ? colors.join(',') : '#e5e9e4') + ')" role="img" aria-label="Распределение сметы по категориям"><div><span>НА ДВОИХ</span><strong>' + money(total) + '</strong><small>ориентир сметы</small></div></div>';
  }
  function renderBudget() {
    const estimate = core.calculateBudget(trip.budget_rub, state.budget);
    main.innerHTML = pageHead('ВСЁ ПОД КОНТРОЛЕМ', 'Больше впечатлений в бюджете.', 'Настройте свою смету. Суммы сохраняются в этом браузере.', '<button class="button button-outline" type="button" data-action="reset-budget">' + icon('reset') + 'Исходная смета</button>') +
      '<div class="budget-layout"><section class="surface budget-chart-card"><p class="app-eyebrow">ОБЩИЙ ОРИЕНТИР</p><div id="budget-chart">' + budgetChart(estimate.categories, estimate.total) + '</div><div class="budget-target"><span>Целевой диапазон поездки</span><strong>500 000–600 000 ₽</strong></div><p class="view-footnote">Исходная смета: 594 000 ₽.<br>Шоппинг, Никко и резерв включены.</p></section><section class="surface budget-categories">' + sectionHead('Из чего складывается поездка') + '<div class="budget-table-head"><span>Статья расходов</span><span>На двоих, ₽</span></div>' + Object.entries(estimate.categories).map(([key, amount]) => '<div class="budget-row"><label for="budget-' + key + '"><span style="background:' + budgetColors[key] + '"></span>' + budgetLabels[key] + '</label><input id="budget-' + key + '" class="budget-input" data-budget="' + key + '" type="number" min="0" max="5000000" step="1" value="' + amount + '" inputmode="numeric"></div>').join('') + '<div class="budget-total"><strong>Итого</strong><strong id="budget-total">' + money(estimate.total) + '</strong></div><p class="view-footnote">Это планирование расходов, а не учёт оплаченных бронирований.</p></section></div>' +
      '<div class="budget-extra-grid"><section class="surface"><span class="metric-icon sand">' + icon('wallet') + '</span><h2>Курс для исходного расчёта</h2><p class="exchange-rate">¥100 <span>≈</span> 55 ₽</p><p class="view-footnote">Ориентир сметы. Не текущий обменный курс.</p><a class="text-link" href="#guide/budget-sensitivity">Сценарии при другом курсе</a></section><section class="surface"><span class="metric-icon sage">' + icon('bowl') + '</span><h2>Немного больше на еду</h2><p>В исходном плане питание на двоих — <strong>50 000 ₽</strong>. Вариант с <strong>55 000 ₽</strong> даёт общий ориентир <strong>599 000 ₽</strong>.</p><button class="text-button" type="button" data-action="food-budget">Поставить 55 000 ₽ на еду</button></section></div>';
  }
  function updateBudget() {
    const estimate = core.calculateBudget(trip.budget_rub, state.budget);
    $('#budget-total').textContent = money(estimate.total);
    $('#budget-chart').innerHTML = budgetChart(estimate.categories, estimate.total);
  }
  function renderTasks() {
    const progress = updateProgress();
    const calendar = $$('#next > .table-wrap table', source)[0];
    const calendarRows = calendar ? Array.from(calendar.tBodies[0].rows) : [];
    const filtered = tasks.filter(task => taskFilter === 'all' || (taskFilter === 'done' ? state.tasks[task.id] : !state.tasks[task.id]));
    main.innerHTML = pageHead('ПРЕДВКУШЕНИЕ ТОЖЕ ЧАСТЬ ПУТИ', 'Собраться без суеты.', 'Документы, бронирования и полезные мелочи — всё в одном месте.', '<div class="heading-actions"><button class="button button-outline" type="button" data-action="import">' + icon('upload') + 'Импорт</button><button class="button button-outline" type="button" data-action="export">' + icon('download') + 'Экспорт</button></div>') +
      '<div class="task-progress-card"><span class="progress-round" style="--progress:' + progress.percent + '%"><strong>' + progress.percent + '%</strong></span><div><h2>' + (progress.done === progress.total ? 'Вы готовы к путешествию' : 'Шаг за шагом к Японии') + '</h2><p>Выполнено ' + progress.done + ' из ' + progress.total + ' задач</p></div><span class="task-progress-illustration" aria-hidden="true">旅</span></div>' +
      '<div class="tasks-layout"><section class="surface tasks-card"><div class="section-heading"><h2>Ваш чеклист</h2><div class="task-filters">' + [['all', 'Все'], ['remaining', 'Осталось'], ['done', 'Готово']].map(([key, title]) => '<button type="button" class="filter-pill ' + (taskFilter === key ? 'active' : '') + '" data-task-filter="' + key + '" aria-pressed="' + (taskFilter === key) + '">' + title + '</button>').join('') + '</div></div>' + (filtered.length ? filtered.map(task => taskRow(task)).join('') : '<div class="empty-state small-empty">' + icon('check') + '<h3>' + (taskFilter === 'done' ? 'Первая галочка впереди' : 'Все задачи выполнены') + '</h3></div>') + '<p class="view-footnote">Прогресс хранится в этом браузере. Экспортируйте его, чтобы перенести на другое устройство.</p></section><section class="surface prep-calendar">' + sectionHead('Календарь подготовки') + '<ol>' + calendarRows.map(row => '<li><span class="calendar-dot"></span><strong>' + row.cells[0].innerHTML + '</strong><p>' + row.cells[1].innerHTML + '</p></li>').join('') + '</ol></section></div>' +
      '<div class="prep-shortcuts">' + [['visa', 'book', 'Виза и въезд', 'Документы, анкеты и Visit Japan Web'], ['apps', 'pin', 'Приложения и карты', 'Сохранить нужное в телефоне'], ['connectivity', 'people', 'Связь в поездке', 'eSIM и совместимость устройств']].map(([id, symbol, title, caption]) => '<a class="surface prep-shortcut" href="#guide/' + id + '"><span class="metric-icon sage">' + icon(symbol) + '</span><div><h3>' + title + '</h3><p>' + caption + '</p></div>' + icon('chevron') + '</a>').join('') + '</div>';
  }
  function restoreGuide() {
    if (activeGuide) { guideSlot.replaceWith(activeGuide); activeGuide = null; guideSlot = null; }
  }
  function renderGuide(target = 'route') {
    const node = document.getElementById(target) || document.getElementById('panel-' + target);
    const panel = node?.closest('.tab-panel') || guidePanels.find(item => item.id === 'panel-route');
    const key = panel.id.replace('panel-', '');
    main.innerHTML = pageHead('ВАШ ПОЛНЫЙ ПЛАН', 'Всё, что пригодится в пути.', 'Детали, ограничения, источники и варианты для каждого этапа поездки.', '<button class="button button-outline" type="button" data-action="print">' + icon('printer') + 'Печать / PDF</button>') +
      '<nav class="guide-tabs" aria-label="Разделы путеводителя">' + trip.navigation_tabs.map(tab => '<a href="#guide/' + tab.id + '" ' + (key === tab.id ? 'aria-current="page" class="active"' : '') + '>' + tab.label + '</a>').join('') + '</nav><div class="surface guide-content"></div><div class="photo-credit">Фото Токио: <a href="https://unsplash.com/photos/city-skyline-under-blue-sky-during-daytime-DhEBt1a0J2A" target="_blank" rel="noopener noreferrer">naoh cova / Unsplash</a></div>';
    panel.hidden = false;
    guideSlot = document.createComment('guide-panel-slot');
    panel.before(guideSlot);
    $('.guide-content').append(panel);
    activeGuide = panel;
    if (node && node !== panel) {
      let ancestor = node;
      while (ancestor && ancestor !== panel) { if (ancestor.tagName === 'DETAILS') ancestor.open = true; ancestor = ancestor.parentElement; }
      if (target !== key && target !== 'panel-' + key) {
        guideFocusTarget = node.tagName === 'DETAILS' ? $('summary', node) : node;
        requestAnimationFrame(() => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
      }
    }
  }
  function syncMenu() {
    const mobile = matchMedia('(max-width:800px)').matches;
    const open = mobile && document.body.classList.contains('menu-open');
    if (!mobile) document.body.classList.remove('menu-open');
    $('.menu-button').setAttribute('aria-expanded', String(open));
    $('.sidebar').inert = mobile && !open;
    $('.sidebar').setAttribute('aria-hidden', String(mobile && !open));
    $('.workspace').inert = mobile && open;
  }
  function closeMenu() {
    const wasOpen = document.body.classList.contains('menu-open');
    document.body.classList.remove('menu-open');
    $('.menu-button').setAttribute('aria-expanded', 'false');
    syncMenu();
    if (wasOpen) $('.menu-button').focus({ preventScroll: true });
  }
  function focusElement(node) {
    if (!node) return;
    if (!node.matches('a,button,input,textarea,select,summary,[tabindex]')) node.tabIndex = -1;
    node.focus({ preventScroll: true });
  }
  function renderWithFocus(renderer, attribute, value) {
    renderer();
    focusElement($$('[' + attribute + ']').find(node => node.getAttribute(attribute) === value));
  }
  function navigate(hash, attribute, value) {
    pendingFocus = attribute ? { attribute, value } : null;
    if (location.hash === '#' + hash) render({ focus: true });
    else location.hash = hash;
  }
  function render(options = {}) {
    restoreGuide();
    guideFocusTarget = null;
    const hash = location.hash.slice(1);
    let parts;
    try { parts = decodeURIComponent(hash).split('/'); } catch { parts = ['overview']; }
    const key = parts[0] || 'overview';
    activeView = nav.some(item => item[0] === key) ? key : key === 'day' ? 'itinerary' : 'guide';
    if (key === 'day' && days.some(day => day.date === parts[1])) { selectedDate = parts[1]; itineraryCity = 'all'; }
    if (key === 'itinerary') itineraryCity = ['Tokyo', 'Hakone', 'Kyoto', 'Osaka', 'Nara'].includes(parts[1]) ? parts[1] : 'all';
    if (key === 'itinerary' && days.some(day => day.date === parts[2])) selectedDate = parts[2];
    if (activeView === 'overview') renderOverview();
    if (activeView === 'itinerary') renderItinerary();
    if (activeView === 'places') renderPlaces();
    if (activeView === 'lodging') renderLodging();
    if (activeView === 'estimate') renderBudget();
    if (activeView === 'tasks') renderTasks();
    if (activeView === 'guide') renderGuide(key === 'guide' ? parts[1] || 'route' : key);
    $$('[data-nav]').forEach(link => { if (link.dataset.nav === activeView) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); });
    document.title = nav.find(item => item[0] === activeView)[1] + ' · Япония 2027';
    closeMenu();
    updateProgress();
    if (!options.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
    if (pendingFocus) {
      const { attribute, value } = pendingFocus;
      pendingFocus = null;
      focusElement($$('[' + attribute + ']').find(node => node.getAttribute(attribute) === value) || main);
    } else if (guideFocusTarget) focusElement(guideFocusTarget);
    else if (options.focus) main.focus({ preventScroll: true });
  }
  function showSearch() {
    $('#search-dialog').showModal();
    $('#global-query').value = '';
    updateSearch('');
    $('#global-query').focus();
  }
  function updateSearch(query) {
    const value = query.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
    let results = [];
    if (value) {
      results = days.filter(day => (day.title + ' ' + day.description + ' ' + dateLabel(day.date)).toLocaleLowerCase('ru').replace(/ё/g, 'е').includes(value)).slice(0, 4).map(day => ({ href: '#day/' + day.date, icon: 'calendar', title: dateLabel(day.date) + ' · ' + day.title, caption: cityName(day.city) }));
      results.push(...core.filterPlaces(places, { query }).slice(0, 4).map(place => ({ place: place.id, icon: 'bowl', title: place.name, caption: cityName(place.city) + ' · ' + place.category })));
      results.push(...guideIndex.filter(item => item.text.toLocaleLowerCase('ru').replace(/ё/g, 'е').includes(value)).slice(0, 4).map(item => ({ href: '#guide/' + item.key, icon: 'book', title: item.label, caption: 'Подробности в путеводителе' })));
    } else results = [{ href: '#guide/visa', icon: 'book', title: 'Виза и документы', caption: 'Подготовка к поездке' }, { href: '#day/2027-05-12', icon: 'sparkles', title: '12 мая · Tokyo Disneyland', caption: 'Билеты и Premier Access' }, { href: '#guide/transport-intercity', icon: 'route', title: 'Поезда между городами', caption: 'Переезды, билеты и багаж' }];
    $('#search-results').innerHTML = results.length ? '<p class="search-result-label">' + (value ? 'НАЙДЕНО В ПЛАНЕ' : 'БЫСТРЫЙ ДОСТУП') + '</p>' + results.map(result => '<' + (result.place ? 'button type="button" data-search-place="' + escape(result.place) + '"' : 'a href="' + result.href + '" data-search-link') + ' class="search-result">' + icon(result.icon) + '<span><strong>' + escape(result.title) + '</strong><span>' + escape(result.caption) + '</span></span>' + icon('chevron') + '</' + (result.place ? 'button' : 'a') + '>').join('') : '<div class="empty-state small-empty">' + icon('search') + '<h3>Ничего не нашлось</h3><p>Попробуйте название города, блюда или отеля.</p></div>';
  }
  function exportState() {
    const blob = new Blob([JSON.stringify(core.sanitizeState(state, allowed), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'japan-2027-progress.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Прогресс экспортирован в JSON');
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button, a, [data-action]');
    if (!target) return;
    if (target.matches('[data-close-dialog]')) target.closest('dialog').close();
    if (target.matches('[data-search-link]')) $('#search-dialog').close();
    if (target.dataset.searchPlace) { $('#search-dialog').close(); showPlace(target.dataset.searchPlace); }
    if (target.dataset.place) showPlace(target.dataset.place);
    if (target.classList.contains('skip-link')) { event.preventDefault(); main.focus(); return; }
    if (target.dataset.day) navigate('itinerary/' + itineraryCity + '/' + target.dataset.day, 'data-day', target.dataset.day);
    if (target.dataset.itineraryCity) navigate('itinerary/' + target.dataset.itineraryCity, 'data-itinerary-city', target.dataset.itineraryCity);
    if (target.dataset.placeCity) { placeFilters.city = target.dataset.placeCity; renderWithFocus(renderPlaces, 'data-place-city', placeFilters.city); }
    if (target.dataset.taskFilter) { taskFilter = target.dataset.taskFilter; renderWithFocus(renderTasks, 'data-task-filter', taskFilter); }
    if (target.dataset.favorite) {
      const id = target.dataset.favorite;
      state.favorites = state.favorites.includes(id) ? state.favorites.filter(item => item !== id) : [...state.favorites, id];
      persist(); updatePlaces();
      const next = $('[data-favorite="' + id + '"]') || $('[data-action="favorite-filter"]');
      if (next) next.focus({ preventScroll: true });
    }
    const action = target.dataset.action;
    if (action === 'toggle-menu') {
      if (document.body.classList.contains('menu-open')) closeMenu();
      else {
        document.body.classList.add('menu-open');
        target.setAttribute('aria-expanded', 'true');
        syncMenu();
        focusElement($('#primary-nav [aria-current="page"]'));
      }
    }
    if (action === 'close-menu') closeMenu();
    if (action === 'search') showSearch();
    if (action === 'export') exportState();
    if (action === 'import') $('#import-file').click();
    if (action === 'print') window.print();
    if (action === 'favorite-filter') { placeFilters.favoritesOnly = !placeFilters.favoritesOnly; renderWithFocus(renderPlaces, 'data-action', 'favorite-filter'); }
    if (action === 'clear-place-filters') { placeFilters = { city: 'all', category: 'all', query: '', sort: 'default', favoritesOnly: false }; renderPlaces(); focusElement($('#place-query')); }
    if (action === 'reset-budget') { state.budget = {}; persist(); renderWithFocus(renderBudget, 'data-action', 'reset-budget'); toast('Восстановлена исходная смета'); }
    if (action === 'food-budget') { state.budget.food = 55000; persist(); renderWithFocus(renderBudget, 'data-budget', 'food'); }
    if (target.tagName === 'A' && target.hash && target.origin === location.origin && target.pathname === location.pathname && target.hash === location.hash) {
      event.preventDefault(); render({ focus: true });
    }
  });
  document.addEventListener('input', event => {
    const target = event.target;
    if (target.id === 'place-query') { placeFilters.query = target.value; updatePlaces(); }
    if (target.id === 'global-query') updateSearch(target.value);
    if (target.dataset.note) { state.notes[target.dataset.note] = target.value; const saved = persist(); $('#note-status').textContent = saved ? 'Заметка сохранена в этом браузере' : 'Заметка в памяти страницы. Экспортируйте прогресс.'; }
    if (target.dataset.budget) {
      const value = Number(target.value);
      if (target.value !== '' && target.validity.valid && Number.isFinite(value)) { state.budget[target.dataset.budget] = value; persist(); updateBudget(); }
    }
  });
  document.addEventListener('change', async event => {
    const target = event.target;
    if (target.dataset.task) {
      const taskId = target.dataset.task;
      state.tasks[taskId] = target.checked;
      persist(); render({ keepScroll: true });
      const next = $('[data-task="' + taskId + '"]') || $('[data-task-filter].active') || main;
      next.focus({ preventScroll: true });
    }
    if (target.dataset.budget && (target.value === '' || !target.validity.valid)) {
      target.value = core.calculateBudget(trip.budget_rub, state.budget).categories[target.dataset.budget];
      toast('Введите целую сумму от 0 до 5 000 000 ₽');
    }
    if (target.id === 'place-category') { placeFilters.category = target.value; updatePlaces(); }
    if (target.id === 'place-sort') { placeFilters.sort = target.value; updatePlaces(); }
    if (target.id === 'import-file' && target.files[0]) {
      try {
        const file = target.files[0];
        if (file.size > 1000000) throw new Error('size');
        const imported = JSON.parse(await file.text());
        state = core.parseImport(imported, allowed);
        const saved = persist(); render({ keepScroll: true });
        toast(saved ? 'Прогресс импортирован и сохранён' : 'Прогресс импортирован в память страницы. Сохраните экспорт.');
      } catch { toast('Не удалось импортировать. Выберите JSON, экспортированный из планировщика.'); }
      target.value = '';
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (!$('#search-dialog').open) showSearch(); }
    if (event.key === 'Escape') closeMenu();
    if (event.key === 'Tab' && document.body.classList.contains('menu-open')) {
      const controls = $$('a[href],button', $('.sidebar'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  matchMedia('(max-width:800px)').addEventListener('change', syncMenu);
  $$('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  }));
  let printDetails = [];
  window.addEventListener('beforeprint', () => {
    restoreGuide();
    printDetails = $$('details', source).map(node => ({ node, open: node.open }));
    printDetails.forEach(item => { item.node.open = true; });
  });
  window.addEventListener('afterprint', () => {
    printDetails.forEach(item => { item.node.open = item.open; });
    printDetails = []; render({ keepScroll: true });
  });
  window.addEventListener('hashchange', () => render({ focus: true }));
  render();
  document.body.classList.add('app-ready');
}());
