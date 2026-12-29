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
  let cityAtlas;
  const foodGuide = json('food-guide-data');
  const reference = window.TravelGuide.getReference();
  const sightPhotos = window.TravelGuide.photos;
  // Only the active topic belongs in the live page. Keep the original nodes for deep links.
  const source = document.createDocumentFragment();
  source.append($('#source-document'));
  const main = $('#workspace');
  const dialog = $('#place-dialog');
  const tip = $('#route-tip');
  const numberFormat = new Intl.NumberFormat('ru-RU');
  const money = amount => numberFormat.format(amount) + ' ₽';
  const dateFormat = new Intl.DateTimeFormat('ru-RU', {timeZone:'UTC', day:'numeric', month:'long'});
  const weekdayFormat = new Intl.DateTimeFormat('ru-RU', {timeZone:'UTC', weekday:'short'});
  const dateLabel = date => dateFormat.format(new Date(date + 'T12:00:00Z'));
  const weekday = date => weekdayFormat.format(new Date(date + 'T12:00:00Z'));
  const cityName = core.cityName;
  const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (window.PlannerIcons[name] || window.PlannerIcons.pin) + '</svg>';
  const duration = range => core.formatDuration(range.map(n => Math.round(n / 5) * 5));
  const placesById = new Map(places.map(place => [place.id, place]));
  const dishesById = new Map(foodGuide.dishes.map(dish => [dish.id,dish]));
  function indexPlaces() {
    if (places[0]?.indexText) return;
    for (const place of places) {
      const dishes = foodGuide.dishes.filter(dish => dish.place_ids.includes(place.id));
      const slots = mealsByPlace.get(place.id) || [];
      place.dates = slots.map(({day}) => day.date);
      place.dishes = dishes.map(dish => dish.id);
      const names = relatedTerms([place.name, place.address, place.area, ...slots.map(({block}) => block.title)].join(' '));
      place.searchText = [cityName(place.city), ...names.flatMap(term => [term.name,...term.aliases]),
        ...slots.flatMap(({day,block}) => [dateLabel(day.date), block.title, block.at]),
        ...dishes.flatMap(dish =>
        [dish.name, dish.name.replace(/э/g, 'е'), dish.ja, dish.romaji, dish.id, ...(dish.aliases || [])])].join(' ');
      place.indexText = core.placeText(place);
    }
  }

  const areas = {moscow:'Москва', tokyo:'Токио', nikko:'Никко', hakone:'Хаконэ', kyoto:'Киото', nara:'Нара', osaka:'Осака', kix:'Кансай', beijing:'Пекин', shanghai:'Шанхай'};
  const days = schedule.days.map(day => ({
    ...day,
    stay: trip.lodgings.find(hotel => day.date >= hotel.checkin && day.date < hotel.checkout),
    walks: walks.filter(walk => walk.date === day.date)
  }));
  const terms = reference.terms;
  const dishTerms = new Map();
  // The glossary links to the full dish. Itinerary tips still work in place.
  for (const dish of foodGuide.dishes) {
    dishTerms.set(dish.name.toLowerCase(), dish);
    const term = terms.find(item => item.name.toLowerCase() === dish.name.toLowerCase());
    if (term) term.aliases = [...new Set([...term.aliases, dish.ja, dish.romaji])];
    else terms.push({name:dish.name,aliases:[dish.ja,dish.romaji],meaning:dish.summary,group:'Еда и магазины'});
  }
  const normalize = value => value.toLowerCase().replace(/ё/g, 'е');
  const termAliases = new Map(terms.flatMap(term => [term.name,...term.aliases].map(alias=>[normalize(alias),term])));
  const termPattern = new RegExp('(?<![\\p{L}\\p{N}])(' + [...termAliases.keys()]
    .sort((a,b)=>b.length-a.length).map(alias=>alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')(?![\\p{L}\\p{N}])','gu');

  function relatedTerms(text) {
    return [...new Set((normalize(text).match(termPattern) || []).map(alias => termAliases.get(alias)))];
  }
  function definitions(items, linkDishes = false) {
    return items.map(term => {
      const reading = /[a-z]/i.test(term.name) ? term.aliases.find(a => /[а-я]/i.test(a)) : term.aliases.find(a => /[a-z]/i.test(a));
      const original = term.aliases.find(a => /[一-龯ぁ-ヿ]/.test(a));
      const subtitle = [reading, original].filter(Boolean).join(' · ');
      const dish = linkDishes && dishTerms.get(term.name.toLowerCase());
      if (dish) {
        return `<div class="definition dish-term"><dt>${esc(term.name)} <small>${esc(subtitle)}</small></dt>
          <dd><a href="#reference/food/${esc(dish.id)}" aria-label="${esc(dish.gloss)} · ${esc(term.name)} · состав и места">${esc(dish.gloss)}${icon('chevron')}</a></dd></div>`;
      }
      return `<div class="definition"><dt>${esc(term.name)} <small>${esc(subtitle)}</small></dt><dd>${esc(term.meaning)}</dd></div>`;
    }).join('');
  }
  let termIndex;
  const pendingGroups = new WeakMap();
  function dictionary(query) {
    const list = $('#term-list');
    const value = core.normalizeSearch(query);
    if (value) {
      termIndex ??= terms.map(term => ({
        term, name:core.normalizeSearch(term.name),
        text:core.normalizeSearch([term.name, ...term.aliases, term.meaning, dishTerms.get(term.name.toLowerCase())?.gloss].join(' '))
      }));
      const words = value.split(' ');
      const matches = termIndex.filter(item => words.every(word => item.text.includes(word)));
      const rank = item => item.name === value ? 0 : item.name.startsWith(value) ? 1 : 2;
      matches.sort((a,b) => rank(a) - rank(b));
      list.innerHTML = matches.length
        ? `<dl>${definitions(matches.map(item => item.term), true)}</dl>`
        : '<p>Попробуйте другое название или часть слова.</p>';
      return;
    }

    const day = days.find(item => item.date === selectedDate);
    const plan = planFor(day);
    const onRoute = relatedTerms([plan.label, ...plan.map_points.map(point => point.name),
      ...plan.blocks.flatMap(block => [block.title, block.note, block.detail])].join(' '));
    const groups = new Map();
    if (onRoute.length) groups.set('В программе · ' + dateLabel(day.date), onRoute);
    for (const term of terms) {
      if (!groups.has(term.group)) groups.set(term.group, []);
      groups.get(term.group).push(term);
    }
    list.replaceChildren();
    for (const [label, items] of groups) {
      const group = document.createElement('details');
      group.innerHTML = `<summary>${esc(label)}<small>${items.length}</small>${icon('chevron')}</summary>`;
      pendingGroups.set(group, items);
      list.append(group);
    }
  }
  function termButton(block) {
    const items = relatedTerms([block.title,block.note,block.detail].join(' '));
    if (!items.length && !block.sights && !block.detail) return '';
    return `<button type="button" class="term-info" id="info-${block.at}" data-tip data-terms="${items.map(item=>terms.indexOf(item)).join(',')}"
      ${block.detail ? `data-explanation="${esc(block.detail)}"` : ''}
      ${block.sights ? `data-photos="${block.sights.join(' ')}"` : ''}
      aria-haspopup="dialog" aria-controls="route-tip" aria-label="Что это · ${esc(block.title)}">${icon('info')}</button>`;
  }
  function noticeButton(notice, id) {
    if (!notice) return '';
    return `<button type="button" class="step-notice" id="attention-${id}" data-tip data-notice="${esc(notice.text)}"
      aria-haspopup="dialog" aria-controls="route-tip">${icon('warning')}${esc(notice.label)}${icon('chevron')}</button>`;
  }
  let hotelRows;
  function prepareChapters() {
    if (hotelRows) return;
    // The fallback HTML is plain text in a scripting browser. Parse it off the page
    // only when the guide, a hotel or search needs it, keeping file:// support.
    const chapters = source.getElementById('guide-sections');
    const template = document.createElement('template');
    template.innerHTML = chapters.textContent;
    for (const image of $$('.photo-grid img', template.content)) {
      image.dataset.photo = image.getAttribute('src');
      image.removeAttribute('src');
      image.addEventListener('error', () => photoLink(image));
    }
    chapters.replaceWith(template.content);
    hotelRows = Array.from($('#stays table', source).tBodies[0].rows, row => {
      const [, room, price, terms] = row.cells;
      return {
        offer: $('a', room)?.href,
        room: room.lastChild.textContent.trim(),
        price: price.lastChild.textContent.trim(),
        breakdown: price.firstChild.textContent.trim(),
        terms: $('.payment-terms', terms).textContent.trim()
      };
    });
  }
  const prepRows = Array.from($('#next > .table-wrap table', source).tBodies[0].rows).map(row => Array.from(row.cells).map(cell => cell.innerHTML));
  const tasks = $$('#next > ul.checklist > li', source).map(node => ({
    id: node.dataset.taskId, text: node.textContent.trim(),
    label: node.dataset.label, when: node.dataset.when, target: node.dataset.target, node
  }));
  let storage = null;
  try { storage = localStorage; } catch { /* The checklist stays usable in memory. */ }
  const store = core.createChecklistStore(storage, tasks.map(task => task.id));
  let state = store.read();
  let activeView = 'overview';
  let selectedDate = core.initialDay(days);
  const variantChoices = new Map();
  const variantKey = date => 'japan-2027-variant:' + date;
  for (const day of days) {
    if (day.variants.length < 2) continue;
    try {
      const saved = storage?.getItem(variantKey(day.date));
      const plan = day.variants.find(item => item.id === saved);
      if (plan) variantChoices.set(day.date, plan);
    } catch { /* The in-memory choice still works with blocked storage. */ }
  }
  let nextParent;
  let itineraryCity = 'all';
  let variantId = variantChoices.get(selectedDate)?.id || '';
  let activeGuide = null;
  let taskFilter = 'remaining';
  let itineraryMode = 'program';
  const mapSelections = new Map();
  const viewSnapshots = new Map();
  let renderedKey = '';
  const utilityParking = $('#utility-parking');
  const settingsTools = $('#settings-tools');
  let currentMap = null;
  let pendingFocus = null;
  const nav = [['itinerary', 'Маршрут', 'route'], ['places', 'Места', 'pin'], ['reference', 'Гид', 'book'], ['overview', 'Поездка', 'overview']];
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
  function moveContents(from, into) { while (from.firstChild) into.append(from.firstChild); }
  let photoGroup = 0;
  const visits = new Map();
  const mealsByPlace = new Map();
  for (const day of days) for (const variant of day.variants) for (const block of variant.blocks) {
    // A snack along an optional walk can have its own pin without a meal group.
    const foodStops = block.place_ids || (block.optional ? [block.point,...(block.related_points || [])]
      .map(i=>variant.map_points[i]).filter(point=>point?.kind === 'food')
      .map(point=>core.matchPlace(point,places)?.id).filter(Boolean) : []);
    for (const id of foodStops) {
      if (!mealsByPlace.has(id)) mealsByPlace.set(id, []);
      mealsByPlace.get(id).push({ day, variant, block });
    }
    for (const id of block.sights || []) {
      if (!visits.has(id)) visits.set(id, {
        hash:['itinerary','all',day.date,variant.id,block.at].join('/'),
        label:dateLabel(day.date)+' · '+block.at,
        optional:variant!==day.variants[0] || block.optional
      });
    }
  }
  function foodGuideRow(card, row, place, list, cities) {
    card.classList.add('food-guide-row');
    const name = esc(place.name);
    const label = place.guide_name || place.name;
    const id = esc(place.id);
    if (row.dataset.foodPin) {
      if (!cities.has(place.city)) {
        const section = document.createElement('section');
        section.innerHTML = `<h3>${esc(cityName(place.city))}</h3>`;
        list.append(section);
        cities.set(place.city, {section, districts:new Map()});
      }
      const {section, districts} = cities.get(place.city);
      if (!districts.has(place.area)) {
        const heading = document.createElement('h4');
        heading.textContent = place.area;
        const group = document.createElement('div');
        group.className = 'reference-list';
        group.setAttribute('role', 'list');
        group.setAttribute('aria-label', cityName(place.city) + ' · ' + place.area);
        section.append(heading, group);
        districts.set(place.area, group);
      }
      card.innerHTML = `<button type="button" data-place="${id}" aria-label="Меню и адрес · ${name}" aria-haspopup="dialog">${icon('info')}</button>`;
      const map = $('a', row);
      map.setAttribute('aria-label', place.name);
      map.textContent = label;
      card.prepend(map);
      districts.get(place.area).append(card);
    } else {
      card.classList.add('food-pick');
      card.innerHTML = `<button type="button" data-place="${id}" aria-label="${name}" aria-haspopup="dialog">
        ${esc(label)}${icon('chevron')}</button>`;
      const score = $('a', row.cells[0]);
      if (score) {
        score.setAttribute('aria-label', score.textContent);
        score.textContent = score.textContent.replace('Tabelog ', '★ ');
        card.append(score);
      }
      const note = document.createElement('p');
      moveContents(row.cells[1], note);
      card.append(note);
      list.append(card);
    }
  }
  function adaptTables(content) {
    $$('table', content).forEach(table => {
      const headings = table.tHead ? Array.from(table.tHead.rows[table.tHead.rows.length - 1].cells).map(cell => cell.textContent.trim()) : [];
      const list = document.createElement('div');
      list.className = 'reference-list'; list.setAttribute('role', 'list');
      if (table.id) list.id = table.id;
      if (table.caption) {
        const caption = document.createElement('p'); caption.className = 'reference-caption';
        moveContents(table.caption, caption); list.append(caption);
      }
      const rows = Array.from(table.tBodies).flatMap(body => Array.from(body.rows));
      const cities = new Map();
      if (rows[0]?.dataset.foodPin) {
        list.className = 'food-directory';
        list.removeAttribute('role');
      }
      const visitOf = row => visits.get(row.dataset.sights?.split(' ')[0]);
      if (rows[0]?.dataset.sights) {
        const order = row => visitOf(row)?.hash || 'z';
        rows.sort((a,b)=>order(a).localeCompare(order(b)));
      }
      rows.forEach(row => {
        const cells = Array.from(row.cells);
        if (!cells.length) return;
        const card = document.createElement('article');
        card.className = 'reference-card' + (row.classList.contains('total') ? ' reference-total' : '');
        card.setAttribute('role', 'listitem');
        if (row.id) card.id = row.id;
        const restaurant = placesById.get(row.dataset.foodPin || row.dataset.restaurant);
        if (restaurant) return foodGuideRow(card, row, restaurant, list, cities);
        const title = document.createElement('div'); title.className = 'reference-card-heading';
        title.setAttribute('role', 'heading'); title.setAttribute('aria-level', '3');
        if (cells[0].id) title.id = cells[0].id;
        const originalName = $('.sight-original', cells[0]);
        originalName?.remove();
        moveContents(cells[0], title); card.append(title);
        if (row.dataset.sights) {
          const [, when, rating, cost, note] = cells;
          const visit = visitOf(row);
          const date = visit ? link(visit.label + (visit.optional ? ' · по желанию' : ''), visit.hash, 'calendar') : when.innerHTML;
          card.insertAdjacentHTML('beforeend', sightPhotos(row.dataset.sights.split(' '), 'guide-' + photoGroup++) +
            `<div class="reference-value">${date}</div>
            <details class="reference-more"><summary>${esc(originalName?.textContent || 'Цены и часы')}</summary>
              <p>${cost.innerHTML}</p><p>${note.innerHTML}</p>
              ${rating.textContent.trim() === '—' ? '' : `<p class="sight-rating" aria-label="Оценка из пяти">★ ${rating.innerHTML}</p>`}
            </details>`);
          list.append(card);
          return;
        }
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
  $('#primary-nav').innerHTML = nav.map(([key, title, symbol]) => `<a href="#${key}" data-nav="${key}">${icon(symbol)}<span>${title}</span></a>`).join('');
  $$('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

  function toast(message, undo) {
    const node = $('#toast');
    node.textContent = message;
    const dismiss = () => { node.classList.remove('visible'); node.replaceChildren(); };
    if (undo) {
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = 'Отменить';
      action.addEventListener('click', () => { dismiss(); undo(); });
      node.append(action);
    }
    node.classList.add('visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(dismiss, undo ? 8000 : 5000);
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
    const multiple = $$('a', task.node).length > 1;
    const action = multiple ? `<button type="button" class="task-detail" data-task-links="${task.id}" aria-label="Что сделать · ${esc(task.label)}">${icon('chevron')}</button>`
      : `<a class="task-detail" href="#${esc(task.target)}" aria-label="Подробнее · ${esc(task.label)}">${icon('chevron')}</a>`;
    return `<div class="task-row ${checked ? 'is-complete' : ''}">
      <label><input type="checkbox" id="check-${task.id}" data-task="${task.id}" aria-label="${esc(task.text)}" ${checked ? 'checked' : ''}>
        <span class="task-copy">${esc(task.label || task.text)}${task.when ? `<small>${esc(task.when)}</small>` : ''}</span>
      </label>
      ${action}
    </div>`;
  }
  function planFor(day) {
    return day.date === selectedDate ? selectedVariant(day) : variantChoices.get(day.date) || day.variants[0];
  }
  function areaOf(day) { return planFor(day).city || day.city; }
  function dayCity(day) { return areas[areaOf(day)]; }
  function cityTag(city) { return `<span class="city-tag" data-city="${city}">${areas[city]}</span>`; }
  function selectedVariant(day) { return day.variants.find(item => item.id === variantId) || day.variants[0]; }
  function bookingTag(booking) {
    if (!booking) return '';
    const kind = 'booking-tag booking-' + (booking.level === 'recommended' ? 'recommended' : 'required');
    if (!booking.url) return `<span class="${kind}">${esc(booking.label)}</span>`;
    return `<a class="${kind}" data-ticket-url="${esc(booking.url)}" data-guide="${esc(booking.guide)}" rel="noopener noreferrer">${esc(booking.label)}</a>`;
  }
  function updateTicketLinks() {
    for (const ticket of $$('[data-ticket-url]', main)) {
      ticket.href = navigator.onLine ? ticket.dataset.ticketUrl : '#guide/' + ticket.dataset.guide;
      ticket.target = navigator.onLine ? '_blank' : '_self';
      ticket.title = navigator.onLine ? 'Официальный сайт' : 'Открыть в гиде';
      $('svg', ticket)?.remove();
      ticket.insertAdjacentHTML('beforeend', icon(navigator.onLine ? 'external' : 'book'));
    }
    for (const website of $$('.ticket-list .ticket-site', main)) website.hidden = !navigator.onLine;
  }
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
      <ol class="trip-stages">${trip.lodgings.map((h, i) => `<li data-city="${h.city.toLowerCase()}"><a href="#lodging/${i}"><strong>${cityName(h.city)}</strong><span>${h.nights} ${h.nights === 1 ? 'ночь' : h.nights < 5 ? 'ночи' : 'ночей'}</span></a></li>`).join('')}</ol>
      <div class="menu-list">
        ${menuRow('Подготовка', `${p.done} из ${p.total}<span class="progress-track"><span style="width:${p.percent}%"></span></span>`, 'tasks', 'checklist')}
        ${menuRow('Жильё', 'Адреса, оплата и отмена', 'lodging', 'bed')}
        ${menuRow('Бюджет', '≈ ' + money(core.calculateBudget(trip.budget_rub).total) + ' на двоих', 'estimate', 'wallet')}
        ${menuRow('Брони и решения', 'Отели, билеты и купальни', 'bookings', 'info')}
        ${menuRow('Офлайн и настройки', 'Установка, копия плана и тема', 'settings', 'download')}
      </div>`;
  }
  function renderBookings() {
    const tickets = new Map();
    for (const day of days) for (const variant of day.variants) for (const block of variant.blocks) {
      const item = block.booking;
      if (!item) continue;
      if (!tickets.has(item.url)) tickets.set(item.url, { ...item, dates:new Set(), optional:true });
      const ticket = tickets.get(item.url);
      ticket.dates.add(day.date);
      if (variant === day.variants[0] && !block.optional) ticket.optional = false;
    }
    main.innerHTML = `<div class="menu-list booking-list">
      <h2>Проживание</h2>
      <p>Подтверждения и сроки оплаты смотрите в ваучерах и билетах.</p>
      ${trip.lodgings.map((hotel, i) => menuRow(esc(hotel.preferred),
        dateLabel(hotel.checkin) + ' · ' + (hotel.status === 'planned' ? 'Бронь не подтверждена' : 'Условия в ваучере'), 'lodging/' + i, 'bed')).join('')}
      <h2>Билеты и запись</h2>
      ${menuRow('Авиабилеты', 'Единый билет, пересадки и сквозной багаж', 'guide/transport-flights', 'plane')}
      <div class="ticket-list">${Array.from(tickets.values(), ticket => {
        const dates = Array.from(ticket.dates, date => Number(date.slice(-2))).join(' и ') + ' мая';
        return `<div class="ticket-row">
          ${menuRow(esc(ticket.title), dates + (ticket.optional ? ' · по желанию' : ''), 'guide/' + ticket.guide, 'ticket')}
          <a class="ticket-site" href="${esc(ticket.url)}" target="_blank" rel="noopener noreferrer"
            title="${esc(ticket.title)}">Сайт${icon('external')}</a>
        </div>`;
      }).join('')}</div>
      <h2>Решения</h2>
      ${menuRow('Что ещё решить', 'Документы, связь и личные предпочтения', 'guide/questions', 'checklist')}
      ${menuRow('Условия поездки', 'Даты, транспорт и выбор жилья', 'guide/decisions', 'info')}
    </div>`;
    updateTicketLinks();
  }
  function preparationLink() {
    const { done, total, percent } = progress();
    const next = tasks.find(task => !state.tasks[task.id]);
    return `<a class="prep-link" href="#tasks">
      ${icon(next ? 'checklist' : 'check')}<span><strong>Подготовка · ${done} из ${total}</strong>
      <small>${next ? esc(next.label) : 'Все задачи выполнены'}</small>
      <span class="progress-track"><span style="width:${percent}%"></span></span></span>${icon('chevron')}
    </a>`;
  }

  function cueLabel({ kind, block }) {
    const labels = { now:'Сейчас по плану', next:'Дальше по плану', arrival:'После перелёта', tomorrow:'Завтра' };
    return [labels[kind], block.at, block.zone, block.optional && 'по желанию'].filter(Boolean).join(' · ');
  }

  function stepHash({ day, variant, block }) {
    return ['itinerary', 'all', day.date, variant.id, block.at].join('/');
  }

  function updateDayStatus(refresh = false) {
    if (activeView !== 'itinerary') return;
    const day = days.find(item => item.date === selectedDate);
    const now = new Date();
    const today = core.travelDate(days, now);
    const todayLink = $('#today-link');
    const currentDay = days.find(item => item.date === today);
    todayLink.hidden = !currentDay || currentDay === day;
    if (!todayLink.hidden) todayLink.href = '#itinerary/all/' + today + '/' + planFor(currentDay).id;
    const status = $('#day-status');
    if (!status) return;
    const cue = currentDay === day ? core.scheduleCue(days, planFor, now) : null;
    const active = cue?.kind === 'now' && document.getElementById('step-' + cue.block.at);
    const prev = $('.program-block[aria-current=step]', main);
    if (prev && prev !== active) prev.removeAttribute('aria-current');
    if (cue) {
      if (active) active.setAttribute('aria-current', 'step');
      const key = cue.kind + '/' + stepHash(cue);
      if (status.firstElementChild?.dataset.cue === key) return;
      const content = `${icon('clock')}<span><small>${esc(cueLabel(cue))}</small>${esc(cue.block.title)}</span>${icon('chevron')}`;
      status.innerHTML = cue.day === day
        ? `<button type="button" class="step-now" data-cue="${key}" data-program-at="${cue.block.at}">${content}</button>`
        : `<a class="step-now" data-cue="${key}" href="#${stepHash(cue)}">${content}</a>`;
    } else if (today < days[0].date && day === days[0]) {
      if (refresh || !$('.prep-link', status)) status.innerHTML = preparationLink();
    } else {
      status.replaceChildren();
    }
  }

  function renderDays() {
    main.innerHTML = `<div class="days-list">${days.map(day => {
      const plan = planFor(day);
      return `<a class="day-row" data-city="${areaOf(day)}" href="#itinerary/all/${day.date}/${plan.id}" ${day.date === selectedDate ? 'aria-current="date"' : ''}>
        <time datetime="${day.date}"><b>${Number(day.date.slice(-2))}</b> ${weekday(day.date)}</time>
        <span><small>${dayCity(day)} · ${plan.blocks[0].at}${plan.arrival ? '' : '–' + plan.finish}${day.variants.length > 1 ? ' · ' + day.variants.length + ' варианта' : ''}</small>${esc(plan !== day.variants[0] ? plan.label : day.title)}</span>${icon('chevron')}</a>`;
    }).join('')}</div>
    <div class="section-links">${link('Цветение в Никко','guide/sakura','mountain')}${link('Другие города','guide/options','pin')}</div>`;
  }
  function offlineStatus() {
    const build = $('meta[name="app-build"]')?.content;
    if (!build || build === 'development' || !('serviceWorker' in navigator) || !window.isSecureContext || location.protocol === 'file:') return 'Здесь план не сохраняется автоматически. Откройте опубликованную версию с интернетом.';
    return $('#pwa-status').textContent;
  }
  function renderSettings() {
    main.innerHTML = `<section class="settings-section">
      <h2>План на устройстве</h2><p id="settings-offline-status" role="status">${esc(offlineStatus())}</p>
      <p class="view-footnote">Без сети доступны маршрут, карты прогулок, фото достопримечательностей, адреса и гид. Для Google Maps и бронирования нужен интернет.</p>
      ${button('Установка и офлайн', 'data-action="offline-help"', 'download')}
    </section>
    <section class="settings-section"><h2>Тема и установка</h2><div id="settings-controls"></div></section>
    <div class="menu-list">${menuRow('Перенести чеклист', 'Скачать или загрузить отметки', 'tasks/transfer', 'checklist')}</div>`;
    $('#settings-controls').append(settingsTools);
  }
  const topics = [
    ['Разговорник','reference/phrases','people'],
    ['Названия и слова','reference/terms','book'],
    ['Помощь и контакты','guide/money-insurance','help'],
    ['Районы Токио','reference/tokyo','pin'],
    ['Транспорт и аэропорты','guide/transport','train'],
    ['Достопримечательности','guide/activities','mountain'],
    ['Киото без толпы','guide/kyoto-crowds','pin'],
    ['Еда Японии','reference/food','bowl'],
    ['Где поесть','guide/food','bowl'],
    ['Покупки и tax-free','guide/shopping','bag'],
    ['Документы, деньги и связь','guide/preparation','wallet']
  ];
  let guideIndex;
  function indexGuide() {
    if (guideIndex) return guideIndex;
    prepareChapters();
    guideIndex = $$('.tab-panel', source).filter(panel => panel.id !== 'panel-route').flatMap(panel => {
      // Index each passage only in its most specific linked topic.
      return [...$$('details[id]', panel), panel].map(node => {
        const key = node === panel ? panel.id.slice(6) : node.id;
        const label = topics.find(([,hash]) => hash === 'guide/' + key)?.[0]
          || (node === panel ? trip.navigation_tabs.find(tab => tab.id === key).label : $('summary', node).textContent.trim());
        let text = node.textContent;
        for (const child of $$('details[id]', node)) text = text.replace(child.textContent, ' ');
        // Meal links can say just “соба” while their labels name the exact branch.
        if (key === 'food-by-day') text += ' ' + $$('a[aria-label]', node).map(a => a.getAttribute('aria-label')).join(' ');
        return {key, label, text};
      });
    });
    return guideIndex;
  }
  function renderReferenceHub() {
    main.innerHTML = `<div class="menu-list topic-list">${topics.map(([title,hash,symbol]) =>
      menuRow(title, '', hash, symbol)).join('')}</div>`;
  }
  function mealChoices(ids) {
    if (!ids?.length) return '';
    const choices = ids.map(id => {
      const place = placesById.get(id);
      return `<button type="button" data-place="${esc(id)}">${esc(place.name)}<small>${esc(place.budget_jpy_text)}${place.tabelog_score ? ` · Tabelog ${esc(place.tabelog_score)}` : ''}</small></button>`;
    });
    return `<details class="meal-choices"><summary>Где поесть · ${ids.length} варианта</summary>${choices.join('')}</details>`;
  }
  function timePlan(variant) {
    const last = variant.arrival || 'Конец программы';
    return `<ol class="program-blocks">${variant.blocks.map(block => {
      const destination = block.hotel_address && trip.lodgings.find(hotel => hotel.city === block.hotel_address);
      const address = destination ? button('Адрес в ' + cityName(destination.city), `data-hotel-address="${trip.lodgings.indexOf(destination)}"`, 'bed') : '';
      const optional = block.optional ? '<span class="step-hint">По желанию</span>' : '';
      const mapButton = `<button type="button" class="step-symbol" data-stop="${block.point}" title="Показать на карте" aria-label="На карте · ${esc(block.title)}">${icon(kindIcons[block.kind])}<span class="sr-only">${kindLabels[block.kind]}</span></button>`;
      return `<li id="step-${block.at}" class="program-block step-${block.kind} ${block.optional ? 'optional' : ''}">
        <time datetime="${block.at}">${block.at}${block.zone ? `<small>${block.zone}</small>` : ''}</time>
        ${mapButton}
        <div class="step-body"><strong>${esc(block.title)}</strong>
          ${block.note ? `<p>${esc(block.note)}</p>` : ''}${optional}${bookingTag(block.booking)}${noticeButton(block.notice,block.at)}${address}${mealChoices(block.place_ids)}
          ${sightPhotos(block.sights, 'step-' + block.at)}</div>
        <div class="step-actions">${termButton(block)}</div>
      </li>`;
    }).join('')}
    <li id="step-finish" class="program-end"><time>${variant.finish}</time><span>${esc(last)}</span></li></ol>`;
  }
  function timeNotes(variant) {
    const references = [...new Set([...variant.sources, ...variant.blocks.flatMap(block => block.sources)])];
    return `<details class="time-plan"><summary>${icon('info')}Время и варианты${icon('chevron')}</summary>
      <p class="day-description">${esc(variant.summary)}</p><p>${esc(variant.free_time)}</p>
      <p>${esc(schedule.timing_note)}</p>
      <details class="timing-method"><summary>Источники</summary><ul>${references.map(url=>`<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(url).hostname.replace(/^www\./,''))}${url.includes('google.com/maps')?' · маршрут':''}</a></li>`).join('')}</ul></details>
    </details>`;
  }
  function mapCard(marker, variant, index) {
    const { indices, point } = marker;
    const steps = core.stepsAtMarker(variant, marker);
    const arrival = variant.arrival && indices.includes(variant.map_points.length - 1);
    const times = arrival
      ? `<button type="button" data-program-at="finish">${variant.finish} · ${esc(variant.arrival)}${icon('chevron')}</button>`
      : steps.map(block =>
        `<button type="button" data-program-at="${block.at}" aria-label="В программе · ${block.at} · ${esc(block.title)}">
          ${block.at}${icon('chevron')}</button>`).join('');
    const place = core.matchPlace(point, places);
    const hotel = trip.lodgings.find(h => h.preferred===point.name);
    const transfer = !place && !hotel && !point.sight && (
      variant.blocks.find(block=>block.directions && indices.includes(block.directions.to))
      || variant.blocks.find(block=>block.directions && indices.includes(block.directions.from)));
    const photo = point.sight ? sightPhotos([point.sight], 'map-'+index) : '';
    let url = core.directionsUrl(place?.location_query || point.query);
    let note, extra = '';
    if (place) {
      const meal = steps.find(block=>block.place_ids);
      note = `<p class="map-card-price">${esc(place.category)} · ${esc(place.budget_jpy_text)}</p>
        ${bookingTag(foodBookings[place.id])}<p class="map-card-note">${esc(place.notes)}</p>`;
      extra = button('Подробнее', 'data-place="'+place.id+'"') + mealChoices(meal?.place_ids);
    } else if (hotel) {
      note = `<p class="map-card-meta">${esc(hotel.access || point.query)}</p>`;
      extra = addressCard(hotel.address,true) + link('Жильё', 'lodging/'+trip.lodgings.indexOf(hotel), 'bed');
    } else if (transfer) {
      const {from,to,mode} = transfer.directions;
      url = core.directionsUrl(variant.map_points[to].query, variant.map_points[from]?.query, mode);
      note = `<p class="map-card-note">${steps.includes(transfer) ? '' : transfer.at + ' · '}${esc(transfer.note)}</p>`;
    } else {
      const caption = reference.sights[point.sight]?.caption || relatedTerms(point.name).sort((a,b)=>b.name.length-a.name.length)[0]?.meaning;
      note = `<p class="map-card-note">${esc(caption || point.query)}</p>`;
    }
    const rating = place?.tabelog_score ? `<a class="rating" href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog ${esc(place.tabelog_score)}</a>` : '';
    return `<div class="map-card-heading"><span class="dm-number">${index+1}</span><strong>${esc(point.name)}</strong></div>
      <div class="map-card-overview">
        ${photo}
        <div class="map-times">${times?`<span>В программе</span>${times}`:''}</div>
        <div class="map-card-links">
          <a class="dm-google-link" href="${esc(url)}" data-external-map target="_blank" rel="noopener noreferrer" aria-label="${transfer?'Переезд':'Маршрут'} в Google Maps">Google Maps${icon('external')}</a>
          ${rating}
          <button type="button" data-map-more aria-expanded="false" aria-controls="map-card-body"><span>О месте</span>${icon('chevron')}</button>
        </div>
      </div>
      <div class="map-card-body" id="map-card-body">${marker.optional?'<small>по желанию</small>':''}${note}<div class="map-card-actions">${extra}</div></div>`;
  }
  function pathOptions(variant) {
    return {walks:variant.walking_paths,choice:variant.walk_option,
      transit:variant.transit_paths,alternateTransit:variant.alternate_transit_paths};
  }
  function renderItinerary(mapPlace) {
    const filtered = days.filter(day => itineraryCity === 'all' || day.city === itineraryCity.toLowerCase() || (itineraryCity === 'Osaka' && day.city === 'kix'));
    if (!filtered.some(day => day.date === selectedDate)) {
      selectedDate = filtered[0].date;
      variantId = variantChoices.get(selectedDate)?.id || '';
    }
    const day = days.find(day => day.date === selectedDate), variant = selectedVariant(day);
    variantId = variant.id;
    const point = mapPlace ? variant.map_points.findIndex(p => mapPlaceId(p) === mapPlace) : -1;
    if (point >= 0) itineraryMode = 'map';
    if (day.variants.length > 1) variantChoices.set(day.date, variant);
    const selectedWalks = variantWalks(day, variant);
    const next = filtered[filtered.indexOf(day) + 1];
    const variationLabels = {
      tokyo:'Прогулка по Токио', short:'Только ужин и Дотонбори', museum:'Музей и онсен',
      base:day.date === '2027-05-22' ? 'Намба и Синсайбаси' : day.date === '2027-05-17' ? 'Отдых у источников' : undefined
    };
    document.body.dataset.city = areaOf(day);
    main.innerHTML = `<div class="itinerary-navigation"><div class="day-picker">
      <div class="day-ribbon" role="group" aria-label="Дни в мае">${filtered.map(item => `<a id="date-${item.date}" data-city="${areaOf(item)}" href="#itinerary/${itineraryCity}/${item.date}${item.variants.length > 1 ? '/' + planFor(item).id : ''}" ${item === day ? 'aria-current="date"' : ''}>
        <small>${weekday(item.date)}</small> <b>${Number(item.date.slice(-2))}</b><span class="sr-only"> мая · ${dayCity(item)}</span></a>`).join('')}</div>
      ${link('Все дни', 'days', 'calendar')}
    </div>
    <div class="itinerary-tabs" role="group" aria-label="Вид маршрута">${[['program','Программа','checklist'],['map','Карта','pin']].map(([mode,label,symbol]) => button(label, `data-itinerary-mode="${mode}" aria-pressed="${itineraryMode === mode}"`,symbol)).join('')}</div></div>
    ${day.variants.length > 1 ? `<select id="day-variant" aria-label="Вариант дня">${day.variants.map(item => `<option value="${item.id}" ${item.id === variantId ? 'selected' : ''}>${esc(variationLabels[item.id] || item.label)}</option>`).join('')}</select>` : ''}
    <section id="itinerary-map" class="itinerary-map" ${itineraryMode !== 'map' ? 'hidden' : ''}></section>
    <section class="day-detail" ${itineraryMode !== 'program' ? 'hidden' : ''}>
      <div class="day-tools">
        <div id="day-status"></div>
        <div class="day-actions">
          ${day.stay ? button('Адрес отеля', `data-hotel-address="${trip.lodgings.indexOf(day.stay)}"`, 'bed') : link('Перелёт и багаж', 'guide/transport-flights', 'plane')}
          ${mealLink(day, variant) || link('Документы', 'guide/preparation', 'book')}
        </div>
      ${noticeButton(variant.notice,'day')}
      ${variant.city === 'nikko' ? `<a class="nikko-cost" href="#estimate">${icon('wallet')}Никко · ещё около ${money(trip.budget_jpy.optional_nikko * trip.budget_conversion_rub_per_jpy)} на двоих${icon('chevron')}</a>` : ''}
      </div>
      ${timePlan(variant)}
      <div class="day-more">
      ${variant.blocks.some(block => block.directions) || selectedWalks.length ? button('Как добраться', 'data-action="day-directions"', 'route') : ''}
      ${timeNotes(variant)}
      ${selectedWalks.map(walk => {
        const timing = schedule.segments?.[walk.id];
        return `<details class="walk-card"><summary><strong>${icon('route')}${esc(walk.title.replace(/^\d+ мая · /, ''))}</strong>${timing ? `<span>${walk.mode === 'walking' ? 'Переходы' : 'Переезд'}: ${duration(timing.travel_minutes)}${timing.google_distance_km ? ' · ' + String(timing.google_distance_km).replace('.', ',') + ' км' : ''}</span>` : ''}</summary><p>${esc(walk.description_ru)}</p><ol class="walk-stops">${walk.points.map((point,index) => `<li><button type="button" class="stop-name" data-walk-map="${walk.id}" data-point="${index}">${esc(point.name)}</button>${point.note ? `<p>${esc(point.note)}</p>` : ''}</li>`).join('')}</ol>${walk.cautions_ru ? `<p class="walk-caution">${esc(walk.cautions_ru)}</p>` : ''}<div class="walk-actions">${button('Карта остановок', `data-walk-map="${walk.id}"`, 'pin')}<a class="text-link" href="${esc(walk.google_maps_url)}" data-external-map target="_blank" rel="noopener noreferrer">Маршрут в Google Maps</a></div></details>`;
      }).join('')}
      ${day.stay ? `<a class="stay-inline" href="#lodging/${trip.lodgings.indexOf(day.stay)}">${icon('bed')}<strong>${esc(day.stay.preferred)}</strong>${icon('chevron')}</a>` : ''}
      </div>
      <div class="day-footer">${next
        ? `<a href="#itinerary/${itineraryCity}/${next.date}/${planFor(next).id}" data-city="${areaOf(next)}">
          <span><small>Следующий день · ${dateLabel(next.date)}</small>${esc(planFor(next) === next.variants[0] ? next.title : planFor(next).label)}</span>${icon('chevron')}
        </a>`
        : link('Вернуться ко всем дням', 'days', 'calendar')}</div>
    </section>
      <details class="route-filter" ${itineraryCity === 'all' ? '' : 'open'}><summary>Город маршрута</summary><select id="itinerary-city" aria-label="Город маршрута"><option value="all">Все города</option>${['Tokyo','Hakone','Kyoto','Nara','Osaka'].map(city => `<option value="${city}" ${itineraryCity === city ? 'selected' : ''}>${cityName(city)}</option>`).join('')}</select></details>`;
    if (itineraryMode === 'map') {
      prepareDayMap(variant, point >= 0 ? point : undefined);
      if (point >= 0) dayMap.visit(point);
    }
    updateTicketLinks();
  }

  function centerDate() {
    const ribbon = $('.day-ribbon');
    if (!ribbon) return;
    const chosen = $('[aria-current=date]', ribbon);
    ribbon.scrollLeft = chosen.offsetLeft - (ribbon.clientWidth - chosen.offsetWidth) / 2;
  }

  function positionVariant() {
    const select = $('#day-variant');
    if (!select) return;
    if (itineraryMode==='map') $('.section-context').prepend(select);
    else $('.itinerary-navigation').after(select);
  }

  function itinerarySubtitle(day) {
    const plan = selectedVariant(day);
    const hours = plan.blocks.some(block => block.zone) ? 'местное время' : plan.blocks[0].at + '–' + plan.finish;
    const city = itineraryMode==='map' && $('#itinerary-map [data-map-city]')?.dataset.mapCity;
    return [dateLabel(day.date),areas[city] || dayCity(day),hours].join(' · ');
  }

  let dayMap, mapOriginStep, pendingTime;
  const itineraryKey = () => ['itinerary', itineraryCity, selectedDate, variantId, itineraryMode].join('/');

  function prepareDayMap(variant,point) {
    const map = $('#itinerary-map');
    if (map.firstElementChild) return;
    cityAtlas ??= json('city-atlas-data');
    const key = selectedDate + '/' + variantId;
    if (!mapSelections.has(key)) mapSelections.set(key, {});
    if (point!=null) mapSelections.get(key).index = point;
    const day = days.find(item=>item.date===selectedDate);
    const options = {
      icon, ...pathOptions(variant),
      selection:mapSelections.get(key),
      currentPoint:core.currentStep(selectedDate, variant)?.point,
      cityName:city=>areas[city.id] || city.name,
      directions:variant.blocks.some(block=>block.directions) || variantWalks(day,variant).length,
      visitTime:index=>variant.arrival && index===variant.map_points.length-1 ? variant.finish
        : variant.blocks.find(block=>block.point===index)?.at,
      renderDetails:(marker,panel,index)=>mapCard(marker,variant,index),
      onSelect:root=>{
        updateMapLabels(root);
        const subtitle = itinerarySubtitle(day);
        if ($('#section-detail').textContent!==subtitle) $('#section-detail').textContent = subtitle;
      },
      closeList:()=>{ if (history.state?.tabiSheet) history.back(); }
    };
    map.innerHTML = window.DayMap.render(variant.map_points, cityAtlas, options);
    dayMap = window.DayMap.mount(map, variant.map_points, cityAtlas, options);
  }

  // Pins and camera changes belong to the same history entry. Only opening a
  // different surface (map, full screen, sheet or dialog) adds a Back step.
  function rememberRoute() {
    const tabiRoute = {hash:location.hash,day:selectedDate,variant:variantId,city:itineraryCity,mode:itineraryMode};
    history.replaceState({...history.state,tabiRoute},'');
  }
  function showDayMap(step) {
    if (itineraryMode==='map') return;
    const tabiRoute = {...history.state.tabiRoute,mode:'map'};
    history.pushState({...history.state,tabiRoute,tabiMap:{step:step?.id}},'');
    const point = step && Number($('[data-stop]',step).dataset.stop);
    switchItineraryMode('map',point);
    syncMapLayers();
    if (point!=null) dayMap.visit(point,true);
  }
  function setMapLayer(key,value) {
    if (history.state?.[key]===value) {
      history.back();
      return;
    }
    const state = {...history.state,[key]:value};
    if (history.state?.[key]) history.replaceState(state,'');
    else history.pushState(state,'');
    syncMapLayers();
  }
  function updateMapLabels(map) {
    const expand = $('[data-action=day-map]',map);
    const more = $('[data-map-more]',map);
    const title = map.hasAttribute('data-expanded') ? 'Свернуть карту' : 'На весь экран';
    expand.title = title;
    expand.setAttribute('aria-label',title);
    const details = map.dataset.sheet==='details';
    more.setAttribute('aria-expanded',String(details));
    $('span',more).textContent = details?'Свернуть':'О месте';
  }
  function syncMapLayers() {
    const map = $('#itinerary-map');
    if (!map || map.hidden) return;
    mapOriginStep = history.state?.tabiMap?.step;
    const sheet = history.state?.tabiSheet;
    const stops = $('[data-toggle-stops]',map);
    const more = $('[data-map-more]',map);
    const walks = $('[data-toggle-walks]',map);
    map.toggleAttribute('data-expanded',!!history.state?.tabiFull);
    const previous = map.dataset.sheet;
    map.dataset.sheet = sheet || '';
    updateMapLabels(map);
    stops.setAttribute('aria-expanded',String(sheet==='stops'));
    walks?.setAttribute('aria-expanded',String(sheet==='walks'));
    if (previous!==map.dataset.sheet) {
      if (sheet==='stops') {
        dayMap.revealRow();
        $('[data-map-stop][aria-pressed=true]',map).focus({preventScroll:true});
      } else if (sheet==='walks') {
        ($('[data-map-fit][aria-pressed=true]',map) || $('[data-map-fit]',map)).focus({preventScroll:true});
      } else if (previous==='walks') walks?.focus({preventScroll:true});
      else if (previous==='stops' && !document.activeElement?.matches('.dm-pin')) stops.focus({preventScroll:true});
      else if (previous==='details') {
        $('.dm-selected',map).scrollTop = 0;
        more.focus({preventScroll:true});
      }
    }
  }
  function restoreRoute() {
    const route = history.state?.tabiRoute;
    if (activeView!=='itinerary' || route?.hash!==location.hash || route.day!==selectedDate || route.variant!==variantId) return;
    const fromMap = itineraryMode==='map';
    const mode = pendingTime!==undefined ? 'program' : route.mode;
    switchItineraryMode(mode);
    if (mode==='map') syncMapLayers();
    else if (fromMap) {
      const at = pendingTime;
      pendingTime = undefined;
      if (at) {
        goToProgramStep(at);
      } else {
        const step = mapOriginStep && document.getElementById(mapOriginStep);
        const control = step && $('[data-stop]',step);
        (control || $('[data-itinerary-mode=map]')).focus({preventScroll:true});
      }
    }
  }
  function showProgram(at = null) {
    const state = history.state;
    const depth = [state?.tabiMap,state?.tabiFull,state?.tabiSheet].filter(Boolean).length;
    if (depth) {
      pendingTime = at;
      history.go(-depth);
      return;
    }
    switchItineraryMode('program');
    if (at) goToProgramStep(at);
  }
  function goToProgramStep(at) {
    const step = document.getElementById('step-' + at);
    if (!step) return;
    focus(step);
    step.scrollIntoView({block:'center', behavior:'instant'});
  }
  function switchItineraryMode(mode,point) {
    if (mode === itineraryMode) return;
    snapshotView();
    itineraryMode = mode;
    positionVariant();
    $('#itinerary-map').hidden = mode !== 'map';
    $('.day-detail').hidden = mode !== 'program';
    const day = days.find(day => day.date === selectedDate);
    if (mode === 'map') prepareDayMap(selectedVariant(day),point);
    $('#section-detail').textContent = itinerarySubtitle(day);
    for (const tab of $$('[data-itinerary-mode]')) {
      tab.setAttribute('aria-pressed', String(mode === tab.dataset.itineraryMode));
    }
    renderedKey = itineraryKey();
    if (history.state?.tabiRoute?.mode!==mode) rememberRoute();
    restoreSnapshot();
    centerDate();
  }

  function mealEstimate(place) {
    if (!place.per_person_jpy) return '';
    const range = rate => place.per_person_jpy.map(value => numberFormat.format(Math.round(value * 2 * rate))).join('–');
    return `<p class="meal-estimate">На двоих ≈ ¥${range(1)} · ${range(trip.budget_conversion_rub_per_jpy)} ₽</p>`;
  }

  function placeArea(place) {
    return `<span class="place-area"><span class="city-tag">${esc(cityName(place.city))}</span> · ${esc(place.area)}</span>`;
  }

  function slotLink(item, date, isFood) {
    if (!item.slots?.length) return '';
    const slot = item.slots.find(s => s.day.date === date) || item.slots[0];
    const label = dateLabel(slot.day.date) + ' · ' + slot.block.at;
    const hash = stepHash(slot) + (isFood && slot.block.place_ids ? '/' + item.id : '');
    return `<a class="place-time" href="#${esc(hash)}" aria-label="${label} · ${esc(slot.block.title)}">${icon('calendar')}${label}</a>`;
  }

  function placeCard(place, date) {
    const city = place.city === 'Disneyland' ? 'tokyo' : place.city.toLowerCase();
    const type = place.category === 'ресторан в парке' ? 'в парке' : place.category === 'практический запас' ? 'запас' : place.category;
    const rating = place.tabelog_score
      ? icon('star') + '<span class="sr-only">Tabelog </span>' + esc(place.tabelog_score)
      : 'Tabelog ' + icon('external');
    return `<article class="place-card" data-city="${city}" data-entry="${place.id}">
      <div class="place-card-top">
        <div class="place-art"><img alt="" loading="lazy" decoding="async" src="${window.FoodGuide.thumbnail(place.illustration || place.dishes[0])}">
          <span>${esc(type)}</span></div>
        <div>${placeArea(place)}
          <button type="button" class="place-title" data-place="${place.id}" aria-haspopup="dialog">${esc(place.name)}</button>
        </div>
        ${place.tabelog_url ? `<a class="rating" href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">${rating}</a>` : ''}
      </div>
      <p class="place-specialty">${esc(place.specialty)}</p>
      ${place.budget_jpy_text?.includes('¥') ? `<p class="place-list-price">${esc(place.budget_jpy_text)}</p>` : ''}
      ${bookingTag(foodBookings[place.id])}
      <p class="place-conditions">${esc(place.notes)}</p>
      <div class="place-meta">
        ${slotLink(place,date,true) || `<span>${!date ? esc(place.menu_ja) : mealsByPlace.has(place.id) ? 'Другой вариант' : 'Вне маршрута'}</span>`}
        <button type="button" data-place-map="${place.id}" aria-label="Адрес и карта · ${esc(place.name)}">${icon('pin')}Адрес и карта</button>
      </div>
    </article>`;
  }

  function mealLink(day, variant, title = 'Еда по пути') {
    return variant.blocks.some(block => block.place_ids?.length)
      ? link(title, 'places/day/' + day.date + '/' + variant.id, 'bowl') : '';
  }

  function renderDayMeals(day, variant) {
    indexPlaces();
    const groups = variant.blocks.filter(block => block.place_ids?.length);
    document.body.dataset.city = variant.city || day.city;
    main.innerHTML = `<div class="meal-day-title"><strong>${dateLabel(day.date)} · ${esc(variant.label)}</strong>
      ${link('Каталог мест', 'places', 'bowl')}</div>
      ${groups.map(block => `
        <section class="meal-group">
          <h2><time>${block.at}</time> ${esc(block.title)}</h2>
          <p>${esc(block.note)}${block.detail ? ' ' + esc(block.detail) : ''}</p>
          ${noticeButton(block.notice,'meal-'+block.at)}
          <div class="places-grid">${block.place_ids.map(id => placeCard(placesById.get(id))).join('')}</div>
        </section>`).join('')}`;
  }

  // Group alternate views of one landmark without counting a second visit.
  let sightIndex;
  function catalogueSights() {
    if (sightIndex) return sightIndex;
    sightIndex = new Map();
    for (const [id, sight] of Object.entries(reference.sights)) {
      if (!sight.photo_of) sightIndex.set(id, {...sight, id, photos:[id], visits:[]});
    }
    for (const [id, sight] of Object.entries(reference.sights)) {
      if (sight.photo_of) sightIndex.get(sight.photo_of).photos.push(id);
    }
    for (const day of days) for (const variant of day.variants) for (const block of variant.blocks) {
      for (const id of block.sights || []) {
        const sight = sightIndex.get(id);
        if (!sight) continue;
        sight.visits.push({day,variant,block});
        const point = variant.map_points.find(p => sight.photos.includes(p.sight));
        if (point) sight.query = point.query;
      }
    }
    for (const sight of sightIndex.values()) {
      const names = relatedTerms(sight.name + ' ' + sight.area);
      sight.searchText = [cityName(sight.city), sight.query, sight.alias, ...names.flatMap(term => [term.name,...term.aliases]),
        ...sight.visits.flatMap(({day,block}) => [dateLabel(day.date), block.title, block.at])].join(' ');
      sight.indexText = core.placeText(sight);
    }
    return sightIndex;
  }

  function sightCard(sight, date) {
    const city = sight.city === 'Disneyland' ? 'tokyo' : sight.city.toLowerCase();
    const state = sight.closed ? 'Закрыто в поездку' : sight.visits.length ? 'Другой вариант' : 'Вне маршрута';
    return `<article class="sight-card" data-city="${city}" data-entry="${sight.id}">
      <button type="button" class="catalog-photo" data-tip data-photos="${sight.photos.join(' ')}"
        id="place-photo-${sight.id}" aria-haspopup="dialog" aria-controls="route-tip" aria-label="Фото · ${esc(sight.name)}">
        <img loading="lazy" decoding="async" src="assets/sights/${sight.id}.webp" alt="">
        <span>${sight.photos.length > 1 ? '1 / ' + sight.photos.length : icon('expand')}</span>
      </button>
      <div class="sight-card-body">
        ${placeArea(sight)}
        <button type="button" class="place-title" data-sight-open="${sight.id}" aria-haspopup="dialog">${esc(sight.name)}</button>
        <p class="place-conditions">${esc(sight.caption)}</p>
        <div class="place-meta">
          ${slotLink(sight,date,false) || `<span class="sight-state">${state}</span>`}
          <span>${esc(sight.category)}</span>
        </div>
      </div>
    </article>`;
  }

  function districtFor(id) {
    const food = placesById.get(id);
    const origin = food || reference.sights[id];
    if (!origin?.area) return;
    const entries = food ? Object.values(reference.sights) : places;
    const nearby = entries.filter(entry => !entry.closed && entry.city === origin.city && entry.area === origin.area);
    if (!nearby.length) return;
    return {origin, count:nearby.length, sightseeing:!!food, label:food ? 'Что посмотреть' : 'Где поесть'};
  }
  function districtLink(id) {
    if (activeView !== 'places' || renderedKey.startsWith('places/area/')) return '';
    const district = districtFor(id);
    return district ? link(district.label+' в этом районе · '+district.count,'places/area/'+id,district.sightseeing ? 'mountain' : 'bowl') : '';
  }
  function renderPlaces(sightseeing, district) {
    // Back restores the list the traveler left. A fresh tab visit follows the itinerary.
    const saved = history.state?.tabiCatalog;
    const day = days.find(item => item.date === saved?.date) || days.find(item => item.date === selectedDate);
    const variant = day.variants.find(item => item.id === saved?.variant) || planFor(day);
    if (!saved) history.replaceState({...history.state,tabiCatalog:{date:day.date,variant:variant.id}},'');
    const catalogPlan = d => d === day ? variant : planFor(d);
    const city = day.date === trip.disneyland_date ? 'Disneyland' : day.city === 'kix' ? 'Осака' : areas[variant.city || day.city];
    const autoCity = places.find(place => cityName(place.city) === city)?.city || 'all';
    const key = sightseeing ? 'places/sights' : 'places';
    if (!district) $('[data-nav=places]').href = '#' + key;
    if (!sightseeing) indexPlaces();
    let list = sightseeing ? [...catalogueSights().values()] : places;
    if (district) {
      const {city,area} = district.origin;
      list = list.filter(item => !item.closed && item.city === city && item.area === area);
    }
    // The global search includes every variant. Only the chosen itinerary belongs to a date filter.
    const items = list.map(item => {
      const visits = sightseeing ? item.visits : mealsByPlace.get(item.id) || [];
      const slots = visits.filter(slot => slot.variant === catalogPlan(slot.day));
      const first = slots.find(slot => slot.day === day) || slots[0];
      const order = first ? (first.day === day ? '0' : first.day.date) + first.block.at : 'z';
      return {...item, slots, dates:slots.map(slot => slot.day.date), order};
    }).sort((a,b) => a.order.localeCompare(b.order));
    const card = sightseeing ? sightCard : placeCard;
    if (district) {
      main.innerHTML = `<div class="meal-day-title"><strong>${esc(cityName(district.origin.city))} · ${esc(district.origin.area)}</strong>
        ${link('Каталог мест',key,'pin')}</div>
        <div id="places-grid" class="places-grid">${items.map(item => card(item,day.date)).join('')}</div>`;
      return;
    }
    window.PlaceCatalog.mount({
      main, items, day, days, autoCity, esc, icon, dateLabel, dishes:foodGuide.dishes,
      mode:sightseeing ? 'sights' : 'food', card,
      mealLink:d => mealLink(d,catalogPlan(d),'Еда по пути · ' + dateLabel(d.date)),
      resetScroll:() => viewSnapshots.delete(key),
      footer:sightseeing ? link('Достопримечательности по городам','guide/activities','book')
        : `${link('Еда Японии','reference/food','bowl')}${link('Подробности питания','guide/food','book')}
          <a class="text-link" href="maps/japan-food-places.csv" download>${icon('download')}CSV для My Maps</a>`
    });
  }

  function renderLodging(selected) {
    prepareChapters();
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
          ${addressCard(hotel.address, true)}
          <p>${esc(row.room)}</p><p>${esc(row.breakdown)} · ${esc(row.price)}</p>
        </details>
        <div class="lodging-actions">${button('Карта', `data-hotel-map="${index}"`, 'pin')}
          <a class="text-link" href="${esc(row.offer)}" target="_blank" rel="noopener noreferrer">Тарифы на даты${icon('external')}</a></div>
      </article>`;
    }).join('')}</div>
    <div class="section-links">${link('Брони и решения','bookings','info')}${link('Сравнить отели','guide/stays','bed')}</div>`;
    if (trip.lodgings[selected]?.preferred) pendingFocus = 'hotel-' + selected;
  }
  function showBudgetScenario(includeNikko = false) {
    const yen = trip.budget_jpy, rub = trip.budget_rub;
    const field = (name, label, value, min = 0) =>
      `<label>${label}<input type="number" inputmode="decimal" step="any" min="${min}" required name="${name}" value="${value}"></label>`;
    openDialog('Расчёт поездки', `<form class="budget-scenario">
      <div class="budget-fields">
        ${field('rate', 'Курс за ¥100, ₽', Math.round(trip.budget_conversion_rub_per_jpy * 10000) / 100, 0.01)}
        ${field('air', 'Перелёт за двоих, ₽', rub.flights)}
        ${field('stay', 'Жильё со сборами и купальнями, ¥', yen.housing)}
        ${field('food', 'Еда на двоих, ¥', yen.food)}
        ${field('shopping', 'Покупки, ₽', rub.shopping)}
        <label><input name="nikko" type="checkbox" ${includeNikko ? 'checked' : ''}> Включить Никко (+¥${numberFormat.format(yen.optional_nikko)})</label>
      </div>
      <output aria-live="polite"></output>
      <p>Расчёт сбросится при закрытии.</p>
    </form>`);
    const form = $('.budget-scenario', dialog);
    const result = $('output', form);
    function calculate() {
      if (!form.checkValidity()) { result.textContent = 'Заполните все поля допустимыми суммами.'; return; }
      const fields = form.elements;
      const japan = fields.stay.valueAsNumber + fields.food.valueAsNumber + yen.transport + yen.activities + (fields.nikko.checked ? yen.optional_nikko : 0);
      const base = fields.air.valueAsNumber + rub.home_airport_transport + rub.visa_insurance_connectivity + rub.reserve + japan * fields.rate.valueAsNumber / 100;
      const total = base + fields.shopping.valueAsNumber;
      if (!Number.isSafeInteger(Math.round(total))) { result.textContent = 'Сумма слишком велика для расчёта.'; return; }
      const change = Math.round(total) - trip.budget_total_rub;
      result.textContent = 'Итого ' + money(Math.round(total)) + (change === 0
        ? ' · по смете'
        : ' · на ' + money(Math.abs(change)) + (change > 0 ? ' выше сметы' : ' ниже сметы'));
    }
    form.addEventListener('submit', event => event.preventDefault());
    form.addEventListener('input', calculate);
    calculate();
  }

  function renderBudget() {
    const estimate = core.calculateBudget(trip.budget_rub);
    const nikko = Math.round(trip.budget_jpy.optional_nikko * trip.budget_conversion_rub_per_jpy);
    const symbols = { housing:'bed', flights:'plane', home_airport_transport:'route', food:'bowl', transport:'train', activities:'ticket', visa_insurance_connectivity:'book', shopping:'bag', reserve:'wallet' };
    main.innerHTML = `<section class="budget-card"><div class="budget-total-heading">
      <span>Смета на двоих · ¥100 ≈ ${Math.round(trip.budget_conversion_rub_per_jpy * 100)} ₽</span>
      <strong id="budget-total">${money(estimate.total)}</strong>
      <p>С покупками и резервом, без Никко. Ориентир — ${money(trip.budget_target_rub)}.</p>
      ${button('Рассчитать свой вариант', 'data-action="budget-scenario"', 'wallet')}</div>
      <button type="button" class="budget-nikko" data-action="budget-nikko">
        <span>С поездкой в Никко<small>Ещё ≈ ${money(nikko)} на двоих</small></span><strong>≈ ${money(estimate.total + nikko)}</strong>${icon('chevron')}
      </button>
      <dl class="budget-list">${Object.entries(estimate.categories).map(([key, amount]) => `<div><dt>${icon(symbols[key])}${budgetLabels[key]}</dt><dd>${money(amount)}</dd></div>`).join('')}</dl>
    </section><div class="section-links">${link('Курс и поездка в Никко', 'guide/budget-sensitivity','info')}</div>`;
  }
  function renderReference(section, word) {
    if (!section) { renderReferenceHub(); return; }
    if (section === 'terms') {
      main.innerHTML = `<div class="field-search">${icon('search')}<input id="term-query" type="search" placeholder="Название или значение" aria-label="Найти название" aria-controls="term-list"></div><div class="term-list" id="term-list"></div>`;
      $('#term-query').value = word || '';
      dictionary(word || '');
      return;
    }
    main.innerHTML = window.TravelGuide.render(section, foodGuide, places);
    if (section === 'tokyo') cityAtlas ??= json('city-atlas-data');
    window.TravelGuide.mount(cityAtlas);
    if (section === 'phrases' && word) {
      const input = $('#phrase-query', main);
      input.value = word;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (section === 'food' && word) {
      const dish = foodGuide.dishes.find(item => item.id === word);
      if (!dish) return;
      const card = $$('[data-fg-dish]', main).find(item => item.dataset.fgDish === dish.id);
      card.id = 'dish-' + dish.id;
      $('.fg-full', card).open = true;
      pendingFocus = card.id;
    }
  }
  function renderTasks() {
    const p = progress();
    const filtered = tasks.filter(task => taskFilter === 'all' || (taskFilter === 'done' ? state.tasks[task.id] : !state.tasks[task.id]));
    const empty = taskFilter === 'done' ? 'Пока нет выполненных задач.' : 'Всё готово к поездке.';
    main.innerHTML = `
      <div class="task-count"><strong>${p.done} из ${p.total}</strong><span>выполнено</span></div>
      <div class="progress-track"><span style="width:${p.percent}%"></span></div>
      <div class="task-filters" role="group" aria-label="Задачи">
        ${[['all','Все'], ['remaining','Осталось'], ['done','Готово']].map(([key,title]) =>
          `<button type="button" class="filter-pill ${taskFilter === key ? 'active' : ''}" data-task-filter="${key}" aria-pressed="${taskFilter === key}">${title}</button>`).join('')}
      </div>
      <section class="tasks-card">${filtered.map(taskRow).join('') || `<p class="empty-state">${empty}</p>`}</section>
      <details class="prep-calendar"><summary>Календарь подготовки</summary>
        <ol>${prepRows.map(row => `<li><strong>${row[0]}</strong><p>${row[1]}</p></li>`).join('')}</ol>
      </details>
      <details class="checklist-transfer"><summary id="checklist-transfer">Перенести чеклист</summary>
        <p>Отметки хранятся на устройстве. Для переноса скачайте JSON и загрузите его на другом устройстве.</p>
        <div>${button('Скачать чеклист', 'data-action="export-checklist"', 'download')}
          ${button('Загрузить чеклист', 'data-action="import-checklist"', 'upload')}</div>
      </details>
      <div class="prep-shortcuts">${link('Виза и въезд', 'guide/visa', 'book')}${link('Приложения и карты', 'guide/apps', 'pin')}${link('Связь', 'guide/connectivity', 'people')}</div>`;
  }

  function changeTask(id, checked, allowUndo = true) {
    const result = store.setTask(id, checked);
    state = result.state;
    const task = tasks.find(item => item.id === id);
    if (activeView === 'tasks') {
      const row = document.getElementById('check-' + id)?.closest('.task-row');
      const sibling = row?.nextElementSibling || row?.previousElementSibling;
      const fallbackId = sibling && $('input', sibling).id;
      snapshotView();
      renderTasks();
      restoreSnapshot(true);
      const next = document.getElementById('check-' + id) || document.getElementById(fallbackId) || $('.task-filters .active');
      next?.focus({preventScroll:true});
    } else if (activeView === 'overview') renderOverview();
    else if (activeView === 'itinerary') updateDayStatus(true);
    else progress();
    if (!result.saved) toast('Браузер не сохранил отметки. Скачайте чеклист перед закрытием.');
    else if (allowUndo && activeView === 'tasks' && taskFilter !== 'all') {
      toast((checked ? 'Готово · ' : 'Снова в списке · ') + task.label, () => changeTask(id, !checked, false));
    }
  }

  function previewChecklist(imported) {
    const initial = state;
    const changes = (before, after) => tasks.filter(task => !before.tasks[task.id] && after.tasks[task.id]);
    const additions = changes(state, imported);
    const removals = changes(imported, state);
    const list = items => `<ul>${items.map(task => `<li>${esc(task.label)}</li>`).join('')}</ul>`;
    if (!additions.length && !removals.length) { toast('Отметки в файле и на устройстве совпадают.'); return; }
    openDialog('Загрузить чеклист', `<div class="checklist-preview">
      ${additions.length ? `<strong>Будут отмечены</strong>${list(additions)}` : '<p>Новых отметок в файле нет.</p>'}
      ${removals.length ? `<strong>При замене пропадут отметки</strong>${list(removals)}` : ''}
      <div class="import-actions">
        ${additions.length ? button('Объединить отметки', 'data-import="merge"') : ''}
        ${removals.length ? button('Заменить отметки', 'data-import="replace"') : ''}
        ${button('Отмена', 'data-close-dialog')}
      </div></div>`);
    for (const action of $$('[data-import]', dialog)) action.addEventListener('click', () => {
      const merge = action.dataset.import === 'merge';
      const latest = store.read();
      if (!merge && (changes(initial, latest).length || changes(latest, initial).length)) {
        dialog.close();
        state = latest;
        previewChecklist(imported);
        return;
      }
      const saved = store.write(imported, { merge });
      state = store.read();
      dialog.close();
      render({keepScroll:true});
      toast(saved ? 'Чеклист загружен' : 'Отметки открыты в памяти. Скачайте чеклист перед закрытием.');
    });
  }

  function photoLink(image) {
    if (image.hidden) return;
    image.hidden = true;
    image.removeAttribute('src');
    const caption = document.createElement('span');
    caption.className = 'photo-link';
    caption.textContent = 'Фото на сайте отеля';
    image.after(caption);
  }

  async function showPhotos(content) {
    const images = $$('.photo-grid img[data-photo]', content);
    if (!images.length) return;
    let available;
    if (!navigator.onLine) {
      // Opaque cross-origin photos can be displayed by their original URL via the worker.
      const cacheName = 'travel-app:' + new URL('./', location.href).pathname + ':media';
      for (const image of images) if (!image.naturalWidth) photoLink(image);
      try {
        if (!navigator.serviceWorker?.controller || !await caches.has(cacheName)) return;
        const cache = await caches.open(cacheName);
        available = new Set((await cache.keys()).map(request => request.url));
      } catch { return; }
    }
    for (const image of images) {
      if (image.src || (available && !available.has(image.dataset.photo))) continue;
      $('.photo-link', image.parentElement)?.remove();
      image.hidden = false;
      image.src = image.dataset.photo;
    }
  }

  function showDetails(group) {
    if (!group.open) return;
    const items = pendingGroups.get(group);
    if (items) {
      group.insertAdjacentHTML('beforeend', `<dl>${definitions(items, true)}</dl>`);
      pendingGroups.delete(group);
    }
    if (!activeGuide) return;
    for (const slot of $$('template[data-guide-table]', group)) {
      if (slot.closest('details') !== group) continue;
      adaptTables(slot.content);
      slot.replaceWith(slot.content);
    }
  }
  main.addEventListener('toggle', event => showDetails(event.target), true);

  function restoreGuide() {
    if (!activeGuide) return;
    // Chapters and standalone topics reuse the same nodes, but have separate snapshots.
    for (const detail of $$('details[open]', main)) detail.open = false;
    for (const slot of $$('template[data-guide-table]', main)) slot.replaceWith(slot.content);
    activeGuide.slot.replaceWith(activeGuide.content);
    activeGuide = null;
  }
  function renderGuide(node, panel) {
    indexGuide(); // Read nested topics before moving the first one out of its chapter.
    if (panel.id === 'panel-activities') indexSightNotes();
    const content = node.closest('details') || (panel.id === 'panel-route' ? node : panel);
    if (content === panel) {
      panel.setAttribute('role', 'region');
      panel.setAttribute('aria-labelledby', 'current-section');
      panel.removeAttribute('tabindex');
    }
    $$('a[href^="http"]', content).forEach(link => { link.target = '_blank'; link.rel = 'noopener noreferrer'; });
    // Keep the search index complete, but only build and mount cards for visible topics.
    for (const wrapper of $$('.table-wrap, .reference-group', content)) {
      const owner = wrapper.closest('details');
      if (!owner || owner === content || owner.open) continue;
      const slot = document.createElement('template');
      slot.dataset.guideTable = '';
      wrapper.replaceWith(slot);
      slot.content.append(wrapper);
    }
    adaptTables(content);
    const slot = document.createComment('guide-slot');
    content.before(slot);
    main.innerHTML = '<div class="guide-content"></div>';
    content.hidden = false;
    $('.guide-content').append(content);
    showPhotos(content);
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
    viewSnapshots.set(renderedKey, {
      scroll: window.scrollY,
      place: activeView === 'places' && window.PlaceCatalog.anchor($('#places-grid')),
      // Unlike rebuilt screens, a chapter keeps its actual nodes. Its card count
      // changes as topics open, so an array index cannot identify an open row.
      details: activeGuide ? $$('details[open]', main) : viewDetails().map(node => node.open),
      guideFocus: activeGuide && main.contains(document.activeElement) ? document.activeElement : null,
      foodCategory: $('[data-fg-guide]', main)?.dataset.fgCategory,
      phraseGroup: $('.tg-phrase-switch', main)?.dataset.group,
      queries: $$('input[type="search"][id]:not(#place-query)', main).map(node => [node.id, node.value])
    });
  }
  function viewDetails() {
    if (activeView !== 'itinerary') return $$('details', main);
    return $$('.day-detail:not([hidden]) details, .itinerary-map:not([hidden]) details, .route-filter', main);
  }
  function restoreSnapshot(keepScroll = false) {
    const snapshot = viewSnapshots.get(renderedKey);
    if (snapshot) {
      const details = activeGuide ? snapshot.details : viewDetails();
      details.forEach((node, index) => {
        node.open = activeGuide ? true : !!snapshot.details[index];
        // A native toggle event would arrive after scroll restoration.
        if (node.open) showDetails(node);
      });
      if (snapshot.foodCategory) $('[data-fg-filter="' + snapshot.foodCategory + '"]', main)?.click();
      if (snapshot.phraseGroup) $('[data-tg-group="' + snapshot.phraseGroup + '"]', main)?.click();
      for (const [id, value] of snapshot.queries) {
        const input = document.getElementById(id);
        if (!input || !main.contains(input) || input.value === value) continue;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    if (activeGuide?.content.tagName === 'DETAILS') activeGuide.content.open = true;
    if (!keepScroll && snapshot?.place && window.PlaceCatalog.restore($('#places-grid'),snapshot.place)) return;
    if (!keepScroll) window.scrollTo({ top: snapshot?.scroll || 0, behavior: 'instant' });
  }
  function render(options = {}) {
    snapshotView();
    $('.section-context #day-variant')?.remove();
    restoreGuide();
    if (settingsTools.parentNode !== utilityParking) utilityParking.append(settingsTools);
    let parts; try { parts = location.hash.slice(1).split('/').map(decodeURIComponent); } catch { parts = []; }
    let key = parts[0] || 'itinerary';
    const target = key === 'guide' ? parts[1] : key;
    if (['route','panel-route','google-walks'].includes(target)) key = 'days';
    if (target?.startsWith('walk-') && days.some(day=>day.date===target.slice(5))) {
      key = 'day'; parts[1] = target.slice(5); itineraryMode = 'program';
    }
    if (key === 'guide' && !parts[1]) key = 'reference';
    if (key === 'reference' && !topics.some(([, hash]) => hash === 'reference/' + parts[1])) parts = ['reference'];
    activeView = Object.hasOwn(viewLabels,key) ? key : key === 'day' ? 'itinerary' : 'guide';
    if (activeView === 'guide') prepareChapters();
    const guideNode = activeView === 'guide' ? source.getElementById(target) || source.getElementById('panel-' + target) : null;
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
      if (/^\d\d:\d\d$/.test(parts[4])) {
        itineraryMode = 'program';
        pendingFocus = 'step-' + parts[4];
      }
    }
    const savedRoute = history.state?.tabiRoute;
    if (activeView==='itinerary' && savedRoute?.hash===location.hash) {
      selectedDate=savedRoute.day;
      variantId=savedRoute.variant;
      itineraryCity=savedRoute.city;
      itineraryMode=savedRoute.mode;
      if (itineraryMode==='map') pendingFocus=null;
    }
    const district = activeView === 'places' && parts[1] === 'area' && districtFor(parts[2]);
    const sightseeing = activeView === 'places' && (parts[1] === 'sights' || district?.sightseeing);
    const mealDay = activeView === 'places' && parts[1] === 'day' && days.find(day => day.date === parts[2]);
    const meals = mealDay && mealDay.variants.find(variant => variant.id === parts[3] && variant.blocks.some(block => block.place_ids?.length));
    if (activeView === 'tasks' && parts[1] === 'transfer' && !options.keepScroll) pendingFocus = 'checklist-transfer';
    document.body.dataset.view=activeView;
    delete document.body.dataset.city;
    const mapPlace = !savedRoute && parts[4] === 'map' ? parts[5] : null;
    ({overview:renderOverview,itinerary:()=>renderItinerary(mapPlace),places:()=>meals ? renderDayMeals(mealDay, meals) : renderPlaces(sightseeing,district),lodging:()=>renderLodging(parts[1]),bookings:renderBookings,estimate:renderBudget,tasks:renderTasks,reference:()=>renderReference(parts[1],parts[2]),guide:()=>renderGuide(guideNode,panel),settings:renderSettings,days:renderDays})[activeView]();
    const tripTopic = activeView === 'guide' && ['housing','budget','checklist'].includes(guideKey);
    const primary = ['lodging','bookings','estimate','tasks','settings'].includes(activeView) || tripTopic
      ? 'overview' : activeView === 'guide' ? (guideKey === 'route' ? 'itinerary' : 'reference') : activeView === 'days' ? 'itinerary' : activeView;
    $$('[data-nav]').forEach(node=>{if(node.dataset.nav===primary)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
    const topic = topics.find(([,hash]) => hash === (key === 'reference' ? 'reference/' + parts[1] : 'guide/' + target));
    const guideTitle = guideKey === 'route' ? $('summary, h2', activeGuide.content)?.textContent
      : guideIndex?.find(item => item.key === target)?.label || trip.navigation_tabs.find(tab => tab.id === guideKey)?.label;
    const label = meals ? 'Еда по пути' : district?.label || topic?.[0] || (activeView === 'guide' ? guideTitle : viewLabels[activeView]);
    const back = $('#back-topic');
    back.hidden = !meals && !district && activeView === primary && !(activeView === 'reference' && parts[1]);
    const parent = activeGuide && guideKey === 'route' ? 'days' : primary;
    const origin = history.state?.tabiParent;
    back.href = origin?.hash || '#' + parent;
    back.setAttribute('aria-label', 'Назад · ' + (origin?.label || viewLabels[parent]));
    $('#current-section').textContent = label;
    const topicHeading = $('.guide-content > details > summary', main);
    if (topicHeading && topicHeading.textContent.trim() === label) $('.guide-content').classList.add('single-topic');
    $('#current-section').classList.toggle('sr-only', activeView === 'itinerary');
    const day=days.find(item=>item.date===selectedDate);
    const dayTitle = selectedVariant(day).id.startsWith('nikko') ? 'Горные озёра Никко' : day.title;
    $('.itinerary-title').textContent = activeView === 'itinerary' ? dayTitle : '';
    const detail = $('#section-detail');
    const route = activeView === 'itinerary';
    detail.textContent = route ? itinerarySubtitle(day)
      : activeView === 'days' ? 'Май 2027' : label;
    detail.classList.toggle('sr-only', !route && activeView !== 'days');
    document.title = (route ? dateLabel(day.date) + ' · ' + dayTitle : label) + ' · Япония 2027';
    $('#today-link').hidden = true;
    if (route) updateDayStatus();
    if (activeView === 'guide' && guideKey === 'checklist') progress();
    renderedKey = activeView;
    if (sightseeing) renderedKey = 'places/sights';
    if (route) renderedKey = itineraryKey();
    if (activeView === 'reference' || meals || district) renderedKey = parts.join('/');
    if (activeView === 'guide') renderedKey = ['guide', guideKey, target].join('/');
    if (referenceTarget === location.hash) viewSnapshots.delete(renderedKey);
    referenceTarget = null;
    restoreSnapshot(options.keepScroll);
    if (route) {
      if (!savedRoute || savedRoute.hash!==location.hash) rememberRoute();
      positionVariant();
      centerDate();
    }
    if(pendingFocus){
      const target = document.getElementById(pendingFocus);
      const meal = target?.classList.contains('program-block') && parts[5]
        ? $$('[data-place]', target).find(button => button.dataset.place === parts[5]) : null;
      focus(meal || target);
      if (activeView === 'lodging' && target) {
        $('.stay-cost', target).open = true;
        target.scrollIntoView({block:'start'});
      } else if (target?.id === 'checklist-transfer') {
        target.closest('details').scrollIntoView({ block:'center', behavior:'instant' });
      } else if (target?.matches('.program-block, .fg-card')) {
        (meal || target).scrollIntoView({block:'center', behavior:'instant'});
      }
      pendingFocus=null;
    }
    else if (options.focus) {
      const previous = activeGuide && viewSnapshots.get(renderedKey)?.guideFocus;
      if (previous && main.contains(previous)) previous.focus({preventScroll:true});
      else focus(main);
    }
  }

  let tipAnchor, movePhoto;
  function positionTip() {
    if (!tip.open || !tipAnchor?.isConnected) return;
    const anchor = tipAnchor.getBoundingClientRect();
    const {width, height} = tip.getBoundingClientRect();
    const gap = 14;
    const maxLeft = document.documentElement.clientWidth - width - gap;
    const maxTop = window.innerHeight - height - gap;
    const beside = anchor.right + gap <= maxLeft;
    const left = beside ? anchor.right + gap : anchor.right - width;
    // Keep the frame still when a longer photo caption wraps to another line.
    const galleryTop = parseFloat(tip.style.top) || (window.innerHeight - height) / 2;
    const top = $('.slide-position', tip) ? galleryTop
      : beside ? anchor.top - 8 : anchor.bottom <= maxTop ? anchor.bottom
      : anchor.top - height >= gap ? anchor.top - height : (window.innerHeight - height) / 2;
    tip.style.left = Math.max(gap, Math.min(left, maxLeft)) + 'px';
    tip.style.top = Math.max(gap, Math.min(top, maxTop)) + 'px';
  }
  function renderPhotoCaption(sight) {
    $('#route-tip-title').textContent = sight.name;
    $('.sight-caption', tip).textContent = sight.caption;
    $('.sight-credit', tip).innerHTML = `Фото · <a href="${esc(sight.source)}" target="_blank" rel="noopener noreferrer">${esc(sight.author)}</a> ·
      <a href="${esc(sight.license_url)}" target="_blank" rel="noopener noreferrer">${esc(sight.license)}</a>`;
    tip.scrollTop = 0;
  }
  function showTip(trigger, remember = true) {
    const items = trigger.dataset.terms ? trigger.dataset.terms.split(',').map(index => terms[index]) : [];
    const glossary = items.length ? `<dl class="term-list">${definitions(items)}</dl>` : '';
    const explanation = trigger.dataset.explanation ? `<p class="tip-explanation">${esc(trigger.dataset.explanation)}</p>` : '';
    tipAnchor = trigger;
    movePhoto = null;
    tip.style.top = '';
    if (trigger.dataset.notice) {
      $('#route-tip-title').textContent = trigger.textContent.trim();
      $('#route-tip-body').textContent = trigger.dataset.notice;
    } else if (trigger.dataset.photos) {
      const ids = trigger.dataset.photos.split(' ');
      const multiple = ids.length > 1;
      $('#route-tip-body').innerHTML = `<div class="sight-preview" ${multiple ? 'role="group" aria-label="Фотографии"' : ''}>
        <div class="sight-track"><img alt="" draggable="false"></div>
          ${multiple ? `<button type="button" data-shift="-1" aria-label="Предыдущее фото">${icon('chevron')}</button>
            <button type="button" data-shift="1" aria-label="Следующее фото">${icon('chevron')}</button>
            <span class="slide-position" aria-live="polite"></span>` : ''}
        </div><p class="sight-caption" aria-live="polite"></p>${explanation}<small class="sight-credit"></small>
        ${glossary ? `<details class="tip-terms"><summary>Названия и слова</summary>${glossary}</details>` : ''}`;
      movePhoto = window.TravelGuide.mountGallery($('.sight-preview', tip), ids, Number(trigger.dataset.slide || 0), renderPhotoCaption);
    } else {
      $('#route-tip-title').textContent = trigger.closest('.program-block').querySelector('.step-body strong').textContent;
      $('#route-tip-body').innerHTML = explanation + glossary;
    }
    // Same URL, one Back press. The program and its scroll position stay mounted.
    if (remember) history.pushState({...history.state, tabiTip:{view:renderedKey, id:trigger.id}}, '');
    trigger.focus({preventScroll:true});
    tip.showModal();
    $('#route-tip-title').focus({preventScroll:true});
    tip.scrollTop = 0;
    positionTip();
  }
  function syncTip() {
    const saved = history.state?.tabiTip;
    const trigger = saved?.view === renderedKey ? document.getElementById(saved.id) : null;
    if (trigger?.matches('[data-tip]')) showTip(trigger, false);
    else if (tip.open) tip.close();
  }
  function dismiss(modal) {
    if ((modal === tip && history.state?.tabiTip) || (modal === dialog && history.state?.tabiDialog)) history.back();
    else modal.close();
  }
  for (const modal of [tip,dialog]) {
    modal.addEventListener('cancel', event => {
      event.preventDefault();
      dismiss(modal);
    });
  }
  tip.addEventListener('keydown', event => {
    if (!movePhoto || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    movePhoto(event.key === 'ArrowRight' ? 1 : -1);
  });
  tip.addEventListener('close', () => {
    if (tip.open) return;
    tipAnchor = null;
    movePhoto = null;
    $('#route-tip-body').replaceChildren();
  });
  function restoreLayers() {
    const saved = history.state?.tabiDialog;
    if (!saved && dialog.open) {
      dialog.close();
      // A dish opened from a restaurant may already be the current hash.
      // Dismissing that dialog pops history without firing hashchange.
      if (referenceTarget === location.hash) render({focus:true});
    }
    restoreRoute();
    if (saved?.view===renderedKey && !dialog.open) {
      if (saved.kind==='directions') showDirections();
      if (saved.kind==='map-info') showMapInfo();
      if (saved.kind==='hotel' && trip.lodgings[saved.index]) showHotel(saved.index,saved.map);
      if (saved.kind==='place') showPlace(saved.id,saved.map);
      if (saved.kind==='sight') showSight(saved.id);
      if (saved.kind==='phrase') showPhrase(saved.index);
      if (saved.kind==='walk') {
        const walk = walks.find(item=>item.id===saved.id);
        if (walk) showMap(walk.points,walk.google_maps_url,walk.title,saved.index);
      }
    }
    syncTip();
  }
  window.addEventListener('popstate', restoreLayers);
  window.addEventListener('resize', () => { tip.style.top = ''; positionTip(); });
  new ResizeObserver(positionTip).observe(tip);

  function openDialog(title, html, entry) {
    const heading = $('#place-dialog-title');
    heading.textContent = title; heading.tabIndex = -1;
    $('#place-dialog-content').innerHTML = html;
    if (!dialog.open) {
      if (entry && !history.state?.tabiDialog) history.pushState({...history.state,tabiDialog:{...entry,view:renderedKey}}, '');
      dialog.showModal();
    }
    heading.focus({preventScroll:true}); dialog.scrollTop = 0;
  }
  function showPhrase(index) {
    const phrase = $$('.tg-phrase', main)[index];
    if (!phrase) return;
    openDialog($('.tg-meaning', phrase).textContent, `<div class="show-phrase">
      <p lang="ja">${esc($('.tg-japanese', phrase).textContent)}</p>
      <p>${esc($('.tg-pronunciation', phrase).textContent)}</p>
    </div>`, {kind:'phrase',index});
  }
  function addressCard(value, japanese = false) {
    return `<div class="address-card">
      <p class="modal-address" ${japanese ? 'lang="ja"' : ''}>${esc(value)}</p>
      ${button('Скопировать адрес', 'data-action="copy-address"', 'copy')}
      <span class="copy-status" role="status"></span>
    </div>`;
  }

  async function copyAddress(control) {
    const card = control.closest('.address-card');
    const address = $('.modal-address', card);
    const status = $('.copy-status', card);
    try {
      await navigator.clipboard.writeText(address.textContent);
      status.textContent = 'Адрес скопирован';
    } catch {
      if (!address.isConnected) return;
      window.getSelection()?.selectAllChildren(address);
      status.textContent = 'Выберите «Скопировать» в меню выделенного текста.';
    }
  }

  function showHotel(index, showMap) {
    const hotel = trip.lodgings[index];
    const query = hotel.preferred + ', ' + hotel.address;
    const url = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
    openDialog(hotel.preferred, `<p class="modal-access">${icon('pin')}${esc(cityName(hotel.city))} · ${esc(hotel.access)}</p>
      ${addressCard(hotel.address, true)}
      ${mapWidget([{name:hotel.preferred, query}], url)}
      <div class="modal-sources">${link('Номер и условия проживания', 'lodging/' + index, 'bed')}</div>`, {kind:'hotel',index,map:showMap});
    if (showMap || !navigator.onLine) loadMap();
  }

  function mapWidget(points, routeUrl) {
    currentMap = { points, index: 0 };
    const routeOption = new URL(routeUrl).searchParams.get('travelmode') === 'transit' ? '' : '<option value="route">Маршрут целиком</option>';
    return `${points.length > 1 ? `<label class="map-selector">Карта
      <select id="map-point" aria-label="Остановка на карте">${routeOption}
        ${points.map((point, i) => `<option value="${i}">${esc(point.name)}</option>`).join('')}
      </select></label>` : ''}
      <div id="map-canvas" class="map-canvas"></div>
      <div class="google-actions">
        ${button('Показать карту Google', 'data-action="load-map"', 'pin')}
        <a class="button" href="${esc(routeUrl)}" data-external-map target="_blank" rel="noopener noreferrer" ${navigator.onLine ? '' : 'hidden'}>Открыть в Google Maps${icon('external')}</a>
      </div>`;
  }
  function loadMap() {
    if (currentMap?.directions) {
      updateDirections();
      return;
    }
    const canvas = $('#map-canvas'); if (!canvas || !currentMap) return;
    const actions = $('.google-actions', dialog);
    actions.hidden = !navigator.onLine;
    $('button', actions).hidden = navigator.onLine;
    if (!navigator.onLine) {
      const point = currentMap.points[currentMap.index];
      const fallback = $('.address-card', dialog) ? '' : currentMap.fullDay
        ? `<ol>${currentMap.points.map(item => `<li>${esc(item.name)}</li>`).join('')}</ol>`
        : `<p>${esc(point.query)}</p>`;
      canvas.innerHTML = `<p class="offline-map-message" role="status">Сейчас нет интернета. Откройте Google Maps, когда появится связь.</p>${fallback}`;
      return;
    }
    if (currentMap.fullDay) {
      canvas.innerHTML = `<iframe id="map-frame" title="Google Maps · маршрут дня" src="${esc(core.routeEmbedUrl(currentMap.points))}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
      return;
    }
    const point = currentMap.points[currentMap.index];
    canvas.innerHTML = `<iframe id="map-frame" title="Google Maps · ${esc(point.name)}" src="${esc(core.mapEmbedUrl(point.query))}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
  }
  function showMap(points, routeUrl, title, index = -1) {
    const transit = new URL(routeUrl).searchParams.get('travelmode') === 'transit';
    const walk = walks.find(item=>item.points===points);
    openDialog(title, mapWidget(points, routeUrl), walk && {kind:'walk',id:walk.id,index});
    currentMap.index = Math.max(index, 0); currentMap.fullDay = points.length > 1 && index < 0 && !transit;
    if ($('#map-point')) $('#map-point').value = currentMap.fullDay ? 'route' : String(currentMap.index);
    loadMap();
  }
  function routeLinks(day, variant) {
    const points = variant.map_points;
    const transfers = variant.blocks.filter(block => block.directions).map(block => {
      const {from, to, mode} = block.directions;
      const origin = points[from];
      const destination = points[to];
      const endpoints = (origin?.name || 'Ваша точка') + ' → ' + destination.name;
      const url = core.directionsUrl(destination.query, origin?.query, mode);
      return `<li><strong>${block.at} · ${esc(block.title)}</strong><p>${esc(block.note)}</p>
        <a href="${esc(url)}" data-external-map target="_blank" rel="noopener noreferrer">
          ${esc(endpoints)} ${icon('external')}</a></li>`;
    });
    const walks = variantWalks(day, variant).filter(walk => walk.mode === 'walking');
    const sections = [];
    if (transfers.length) sections.push(`<h3>Переезды</h3><ol>${transfers.join('')}</ol>`);
    if (walks.length) sections.push(`<h3>Пешком</h3><ol>${walks.map(walk =>
      `<li><a href="${esc(walk.google_maps_url)}" data-external-map target="_blank" rel="noopener noreferrer">
        ${esc(walk.title.replace(/^\d+ мая · /, ''))} ${icon('external')}</a>
        <p>${walk.points.map(point => esc(point.name)).join(' → ')}</p>
        ${button('Показать здесь', `data-preview-walk="${esc(walk.id)}" aria-expanded="false"`, 'pin')}</li>`).join('')}</ol>`);
    if (!sections.length) sections.push(`<h3>Остановки</h3><p>${points.map(point => esc(point.name)).join(' → ')}</p>`);
    return sections.join('');
  }

  function updateDirections() {
    const online = navigator.onLine;
    $('#day-map-description').textContent = online ? 'Выберите участок, чтобы открыть его в Google Maps.'
      : 'Подсказки по маршруту доступны без сети. Для Google Maps нужен интернет.';
    if (!online) previewWalk(null);
    for (const control of $$('[data-preview-walk]', dialog)) control.hidden = !online;
  }
  function previewWalk(trigger) {
    const active = $('#day-directions [aria-expanded=true]', dialog);
    if (active) {
      $('#day-directions iframe', dialog)?.remove();
      active.setAttribute('aria-expanded','false');
      active.innerHTML = icon('pin') + 'Показать здесь';
    }
    if (!trigger || active === trigger || !navigator.onLine) return;
    const walk = walks.find(item => item.id === trigger.dataset.previewWalk && item.mode === 'walking');
    if (!walk) return;
    trigger.setAttribute('aria-expanded','true');
    trigger.innerHTML = icon('close') + 'Скрыть карту';
    trigger.insertAdjacentHTML('afterend', `<iframe id="map-frame" title="Google Maps · ${esc(walk.title)}"
      src="${esc(core.routeEmbedUrl(walk.points))}" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`);
  }

  function showDirections() {
    const day = days.find(item=>item.date===selectedDate);
    const variant = selectedVariant(day);
    openDialog('Как добраться · '+dateLabel(day.date), `
      <p id="day-map-description" class="map-mode-note"></p>
      <div id="day-directions">${routeLinks(day,variant)}</div>`,{kind:'directions'});
    currentMap = {directions:true};
    updateDirections();
  }
  function showMapInfo() {
    openDialog('Как читать карту',`<div class="map-legend">${dayMap.legend()}</div>`,{kind:'map-info'});
  }

  function mapPlaceId(point) {
    if (point.sight) return reference.sights[point.sight].photo_of || point.sight;
    if (point.kind === 'food') return core.matchPlace(point, places)?.id;
  }
  function mapPlaceLink(id, slots) {
    if (!['places', 'guide', 'reference'].includes(activeView)) return '';
    const slot = slots.find(s => renderedKey === 'places/day/' + s.day.date + '/' + s.variant.id)
      || slots.find(s => s.variant === planFor(s.day)) || slots[0];
    if (!slot || !slot.variant.map_points.some(p => mapPlaceId(p) === id)) return '';
    return link('На карте дня', ['itinerary','all',slot.day.date,slot.variant.id,'map',id].join('/'),'pin');
  }
  function visitLinks(slots, placeId) {
    const links = [];
    for (const slot of slots) {
      const {day, variant, block} = slot;
      const hash = stepHash(slot) + (placeId && block.place_ids ? '/' + placeId : '');
      const status = variant !== planFor(day) ? 'Другой вариант · ' : block.optional ? 'По желанию · ' : '';
      const label = status + (day.variants.length > 1 ? variant.label : block.title);
      links.push(`<a href="#${esc(hash)}"><span>${dateLabel(day.date)} · ${block.at}<small>${esc(label)}</small></span>${icon('chevron')}</a>`);
    }
    return links.length ? `<div class="meal-times"><h3>${placeId ? 'Вариант в программе' : 'Шаг программы'}</h3>${links.join('')}</div>` : '';
  }

  // Read the canonical rows once, before the guide turns their cells into responsive cards.
  let sightNotes;
  function indexSightNotes() {
    if (sightNotes) return;
    prepareChapters();
    sightNotes = new Map();
    for (const row of $$('#panel-activities tr[data-sights]',source)) {
      const [name,when,,cost] = row.cells;
      const entry = { city:row.closest('details').id, title:name.firstChild.textContent.trim(),
        when:when.textContent, cost:cost.innerHTML };
      for (const id of row.dataset.sights.split(' ')) {
        if (!sightNotes.has(id)) sightNotes.set(id,[]);
        sightNotes.get(id).push(entry);
      }
    }
  }
  function showSight(id) {
    const sight = catalogueSights().get(id);
    if (!sight) return;
    indexSightNotes();
    const chapter = sight.city === 'Disneyland' ? 'disney' : 'sights-' + sight.city.toLowerCase();
    const notes = sight.photos.flatMap(photo => sightNotes.get(photo) || []).filter(note => note.city === chapter);
    const point = {name:sight.name, query:sight.name_ja + ', ' + sight.city + ', Japan'};
    const url = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point.query);
    openDialog(sight.name, `<div class="sight-info">
      <p class="place-japanese" lang="ja">${esc(sight.name_ja)}</p>
      <p>${esc(sight.caption)}</p>
      ${visitLinks(sight.visits) || `<strong>${esc(notes[0]?.when || 'Вне маршрута')}</strong>`}
      ${[...new Set(notes)].map(note => `<div class="sight-cost"><strong>${esc(note.title)}</strong><p>${note.cost}</p></div>`).join('')}
      <div class="catalog-actions">${districtLink(id)}${mapPlaceLink(id,sight.visits)}
        ${link(sight.city === 'Disneyland' ? 'Билеты и аттракционы' : 'Гид · ' + cityName(sight.city), 'guide/' + chapter,'book')}</div>
      </div>${mapWidget([point],url)}`, {kind:'sight',id});
    for (const a of $$('.sight-cost a[href^="http"]',dialog)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    if (!navigator.onLine) loadMap();
  }
  function showPlace(id, show = false) {
    const place = placesById.get(id); if (!place) return;
    indexPlaces();
    const point = { name: place.name, query: place.location_query || place.name + ' ' + place.address };
    const slots = mealsByPlace.get(id) || [];
    const directions = `${addressCard(place.address || point.query)}
      <div class="catalog-actions">${mapPlaceLink(id,slots)}${districtLink(id)}</div>
      ${mapWidget([point], place.google_maps_url)}`;
    const menu = `<div class="menu-cue"><strong>${esc(place.specialty)}</strong><span lang="ja">${esc(place.menu_ja)}</span></div>
      <p class="modal-price">${esc(place.budget_jpy_text || 'Цена не указана')}</p>${mealEstimate(place)}
      ${bookingTag(foodBookings[place.id])}<p>${esc(place.notes)}</p>`;
    openDialog(place.name, `
      <div class="food-info">
        <div class="place-locality">${esc(cityName(place.city))} · ${esc(place.area)} · ${esc(place.category)}</div>
        <p class="place-japanese" lang="ja">${esc(place.name_ja)}</p>
        ${show ? directions + menu : menu + directions}
      </div>
      ${visitLinks(slots,id)}
      ${place.dishes.length ? `<div class="dish-links"><strong>В гиде</strong>${place.dishes.map(key => link(esc(dishesById.get(key).name),'reference/food/'+key,'bowl')).join('')}</div>` : ''}
      <div class="modal-sources">
        ${place.tabelog_url ? `<a href="${esc(place.tabelog_url)}" target="_blank" rel="noopener noreferrer">Tabelog${place.tabelog_score ? ' · ' + esc(place.tabelog_score) : ''}</a>` : ''}
        ${place.official_url ? `<a href="${esc(place.official_url)}" target="_blank" rel="noopener noreferrer">Сайт заведения</a>` : ''}
        ${place.menu_source ? `<a href="${esc(place.menu_source)}" target="_blank" rel="noopener noreferrer">О блюде</a>` : ''}
      </div>`, {kind:'place',id,map:show});
    if (show) loadMap();
  }
  function mapFromLink(anchor) {
    if (anchor.hasAttribute('data-external-map')) return false;
    let url; try { url = new URL(anchor.href); } catch { return false; }
    if (!/(^|\.)google\.com$/.test(url.hostname) || !url.pathname.startsWith('/maps')) return false;
    if (anchor.closest('#food-map-points, #food-by-day')) {
      const place = places.find(item => item.google_maps_url === anchor.href);
      if (place) { showPlace(place.id, true); return true; }
    }
    const walk = walks.find(item => item.google_maps_url === anchor.href);
    if (walk) { showMap(walk.points, walk.google_maps_url, walk.title); return true; }
    const query = url.searchParams.get('query') || url.searchParams.get('q');
    if (query) { showMap([{ name: anchor.textContent.trim() || 'Место', query }], anchor.href, 'Место на карте'); return true; }
    return false;
  }

  const searchDialog = $('#search-dialog');
  const searchInput = $('#global-query');
  const searchResults = $('#search-results');
  let findResults;
  let referenceTarget;

  function showSearch() {
    if (tip.open || dialog.open || $('#pwa-dialog').open) return;
    if (!searchDialog.open) {
      searchInput.value = '';
      search('');
      searchDialog.showModal();
    }
    searchInput.focus();
  }

  function scheduleResult(cue) {
    return {hash:stepHash(cue), title:cue.block.title, label:cueLabel(cue), icon:'clock'};
  }

  function quickLinks() {
    const cue = core.scheduleCue(days, planFor);
    const day = days.find(item => item.date === selectedDate);
    const plan = planFor(day);
    const hotel = day.stay;
    return [
      ...(cue ? [scheduleResult(cue)] : []),
      ...(hotel ? [{ hash: 'lodging/' + trip.lodgings.indexOf(hotel), title: 'Адрес отеля', label: hotel.preferred, icon: 'bed' }] : []),
      ...(plan.blocks.some(block => block.place_ids?.length)
        ? [{hash:'places/day/' + day.date + '/' + plan.id, title:'Еда по пути', label:dateLabel(day.date) + ' · ' + plan.label, icon:'bowl'}] : []),
      { hash: 'reference/phrases', title: 'Разговорник', label: 'В кафе, в дороге, за помощью', icon: 'people' },
      { hash: 'guide/money-insurance', title: 'Помощь и контакты', label: 'Телефоны и страховка', icon: 'help' },
      { hash: 'guide/visa', title: 'Виза и документы', label: 'Подготовка', icon: 'book' },
      { hash: 'guide/transport-intercity', title: 'Поезда между городами', label: 'Транспорт', icon: 'train' }
    ];
  }

  function prepareSearch() {
    if (findResults) return;
    indexPlaces();
    findResults = window.TripSearch({
      days, places, lodgings: trip.lodgings, phrases: reference.phrases, dishes: foodGuide.dishes,
      terms, guide: indexGuide(), topics, areas, cityName, dateLabel,
      screens: [['Все дни','days','calendar'], ['Места','places','pin'], ['Жильё','lodging','bed'],
        ['Бюджет','estimate','wallet'], ['Подготовка','tasks','checklist'], ['Брони и решения','bookings','ticket'],
        ['Офлайн и настройки','settings','download']]
    });
  }

  function searchDate(token) {
    if (token === 'сегодня' || token === 'завтра') {
      const date = new Date(core.travelDate(days));
      if (token === 'завтра') date.setUTCDate(date.getUTCDate() + 1);
      return date.toISOString().slice(0,10);
    }
    if (token.startsWith('2027-')) return token;
    return '2027-05-' + String(parseInt(token, 10)).padStart(2, '0');
  }

  function searchTrip(query) {
    if (!query) return quickLinks();
    const rate = trip.budget_conversion_rub_per_jpy;
    const price = core.convertTripPrice(query, rate);
    if (price) {
      const {amount, converted, yen} = price;
      const title = yen ? '¥' + numberFormat.format(amount) + ' ≈ ' + money(converted)
        : money(amount) + ' ≈ ¥' + numberFormat.format(converted);
      return [{hash:'estimate', icon:'wallet', title, label:'По курсу сметы · ¥100 ≈ ' + money(rate * 100)}];
    }
    // Extract the date before normalizing punctuation, so 10.05 cannot match 10:05.
    const raw = query.toLowerCase();
    const dated = raw.match(/(?:^|\s)(сегодня|завтра|2027-05-\d{2}|\d{1,2}(?:[./]0?5(?:[./]2027)?|\s+мая(?:\s+2027)?))(?=[\s,?!]|$)/u);
    const date = dated ? searchDate(dated[1]) : selectedDate;
    const day = days.find(item => item.date === date);
    if (!day) return [];
    const value = core.normalizeSearch(dated ? raw.replace(dated[0], ' ') : raw);
    const plan = planFor(day);
    if (dated && !value) {
      return [plan, ...day.variants.filter(item => item !== plan)].map(variant => ({
        hash:'itinerary/all/' + day.date + '/' + variant.id, icon:'calendar',
        title:dateLabel(day.date) + ' · ' + (variant === day.variants[0] ? day.title : variant.label),
        label:areas[variant.city || day.city] + ' · ' + variant.blocks[0].at
      }));
    }
    if (['сейчас','что дальше','дальше'].includes(value)) {
      const cue = core.scheduleCue(days, planFor);
      return cue ? [scheduleResult(cue)] : [];
    }
    prepareSearch();
    const matches = findResults(value, day, plan, !!dated);
    if (['адрес','отель','адрес отеля'].includes(value) && day.stay) {
      const hash = 'lodging/' + trip.lodgings.indexOf(day.stay);
      const hotel = {hash, title:day.stay.preferred, label:'Адрес отеля · ' + dateLabel(day.date), icon:'bed'};
      return [hotel, ...matches.filter(item => item.hash !== hash)];
    }
    return matches;
  }

  function search(query, limit = 16) {
    const value = query.trim();
    const results = searchTrip(value);
    const entries = results.slice(0, limit).map(result => {
      const content = icon(result.icon) + `<span><strong>${esc(result.title)}</strong><small>${esc(result.label)}</small></span>`;
      return result.place
        ? `<button type="button" class="search-result" data-search-place="${esc(result.place)}">${content}</button>`
        : `<a class="search-result" data-search-link href="#${esc(result.hash)}">${content}</a>`;
    });
    const extra = results.length - limit;
    if (extra > 0) entries.push(button('Ещё ' + extra, 'data-action="more-results"'));
    searchResults.innerHTML = entries.join('') || `<div class="empty-state"><p>Попробуйте часть названия или дату, например 10.05.</p>
      ${button('Сбросить поиск', 'data-action="reset-search"')}</div>`;
    $('#search-count').textContent = value ? (results.length ? 'Найдено · ' + results.length : 'Ничего не найдено') : 'Быстрый доступ';
    if (limit === Infinity) $$('.search-result', searchResults)[16]?.focus();
    else searchResults.scrollTop = 0;
  }

  searchDialog.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
    const items = $$('.search-result, [data-action="more-results"]', searchResults);
    if (event.key === 'Escape') {
      event.preventDefault();
      searchDialog.close();
    } else if (event.key === 'Enter' && event.target === searchInput && searchInput.value.trim()) {
      event.preventDefault();
      items[0]?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const index = items.indexOf(event.target);
      const next = index < 0 && event.key === 'ArrowUp' ? items.length - 1 : index + (event.key === 'ArrowUp' ? -1 : 1);
      (items[next] || searchInput).focus();
    }
  });

  function exportChecklist() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(core.sanitizeChecklist(state, tasks.map(task => task.id)), null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'japan-2027-checklist.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Чеклист скачан');
  }

  document.addEventListener('click', event => {
    if (event.target.matches('.dm-backdrop,[data-close-list],[data-close-list] *')) { history.back(); return; }
    const target = event.target.closest('button,a,[data-action]'); if (!target) return;
    // Give native dialogs a return target even when a pointer click didn't focus the button.
    if (target.tagName === 'BUTTON' && document.activeElement !== target && !target.hasAttribute('data-map-stop')) target.focus({preventScroll:true});
    if (target.classList.contains('skip-link')) { event.preventDefault(); focus(main); return; }
    if (target.hasAttribute('data-close-dialog')) dismiss(target.closest('dialog'));
    if (target.hasAttribute('data-search-link')) {
      searchDialog.close();
      if (/^#(itinerary|day)\//.test(target.hash)) itineraryMode = 'program';
    }
    if (target.hasAttribute('data-show-phrase')) {
      showPhrase($$('.tg-phrase', main).indexOf(target.closest('.tg-phrase')));
    }
    if (target.dataset.searchPlace) { $('#search-dialog').close(); showPlace(target.dataset.searchPlace); }
    if (target.dataset.place) showPlace(target.dataset.place);
    if (target.dataset.sightOpen) showSight(target.dataset.sightOpen);
    if (target.hasAttribute('data-tip')) showTip(target);
    if (target.dataset.shift) movePhoto?.(Number(target.dataset.shift));
    if (target.dataset.stop !== undefined) showDayMap(target.closest('.program-block'));
    if (target.dataset.itineraryMode==='map') showDayMap();
    if (target.dataset.itineraryMode==='program') showProgram();
    if (target.dataset.placeMap) showPlace(target.dataset.placeMap, true);
    if (target.dataset.walkMap) { const walk = walks.find(item => item.id === target.dataset.walkMap); if (walk) showMap(walk.points, walk.google_maps_url, walk.title, target.dataset.point === undefined ? -1 : Number(target.dataset.point)); }
    if (target.dataset.hotelMap !== undefined) showHotel(target.dataset.hotelMap, true);
    if (target.dataset.hotelAddress !== undefined) showHotel(target.dataset.hotelAddress, false);
    if (target.dataset.taskLinks) {
      const task = tasks.find(item => item.id === target.dataset.taskLinks);
      openDialog(task.label, `<p>${esc(task.when)}</p>
        <div class="menu-list">${$$('a', task.node).map(anchor => {
          return menuRow(esc(anchor.textContent), '', 'guide/' + anchor.hash.slice(1), 'book');
        }).join('')}</div>`);
    }
    if (target.dataset.taskFilter) { taskFilter = target.dataset.taskFilter; renderTasks(); focus($$('[data-task-filter]').find(node => node.dataset.taskFilter === taskFilter)); }
    const action = target.dataset.action;

    if (action === 'search') showSearch();
    if (action === 'reset-search') { searchInput.value = ''; search(''); searchInput.focus(); }
    if (action === 'more-results') search(searchInput.value, Infinity);
    if (action === 'copy-address') copyAddress(target);
    if (action === 'load-map') loadMap();
    if (target.dataset.programAt) showProgram(target.dataset.programAt);
    if (action === 'budget-scenario' || action === 'budget-nikko') showBudgetScenario(action === 'budget-nikko');
    if (action === 'day-map') setMapLayer('tabiFull',true);
    if (action === 'day-directions') showDirections();
    if (action === 'map-info') showMapInfo();
    if (target.hasAttribute('data-toggle-stops')) setMapLayer('tabiSheet','stops');
    if (target.hasAttribute('data-map-more')) setMapLayer('tabiSheet','details');
    if (target.hasAttribute('data-toggle-walks')) setMapLayer('tabiSheet','walks');
    if (target.hasAttribute('data-map-fit') && history.state?.tabiSheet==='walks') history.back();
    if (target.dataset.previewWalk) previewWalk(target);
    if (action === 'export-checklist') exportChecklist();
    if (action === 'import-checklist') $('#import-file').click();
    if (target.tagName === 'A') {
      if (target.hasAttribute('data-external-map') && !navigator.onLine) {
        event.preventDefault();
        if (dialog.open && currentMap) loadMap();
        else toast('Для Google Maps нужен интернет. Карта дня доступна без сети.');
        return;
      }
      if (mapFromLink(target)) { event.preventDefault(); return; }
      if (!target.hash || target.origin !== location.origin || target.pathname !== location.pathname ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || target.target === '_blank') return;
      // Following an explicit reference must reveal its target even if a
      // previous visit left it filtered out. Back keeps the caller's filters.
      if (target.id !== 'back-topic' && target.hash.startsWith('#reference/') &&
          (target.hasAttribute('data-search-link') || target.hash.split('/').length > 2)) {
        referenceTarget = target.hash;
      }
      if (dialog.contains(target)) {
        // A link out of a card replaces its history entry. Back returns to the caller.
        if (history.state?.tabiDialog) {
          event.preventDefault();
          if (target.hash === location.hash) { dismiss(dialog); return; }
          nextParent = {to:target.hash,hash:location.hash || '#itinerary',label:$('#current-section').textContent};
          dialog.close();
          location.replace(target.href);
          return;
        }
        dialog.close();
      }
      if (target.dataset.nav === activeView && (activeView === 'itinerary' || target.hash === location.hash)) {
        event.preventDefault();
        window.scrollTo({ top:0, behavior:'instant' });
        focus(main);
        centerDate();
      } else if (target.id === 'back-topic' && history.state?.tabiParent) {
        event.preventDefault();
        history.back();
      } else if (target.hash === location.hash) {
        event.preventDefault();
        render({ focus: true });
      } else if (!target.dataset.nav && target.id !== 'back-topic') {
        nextParent = { to: target.hash, hash: location.hash || '#itinerary', label: $('#current-section').textContent };
      }
    }
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'global-query') search(event.target.value);
    if (event.target.id === 'term-query') dictionary(event.target.value);
  });
  document.addEventListener('change', async event => {
    const target = event.target;
    if (target.dataset.task) changeTask(target.dataset.task, target.checked);
    if (target.id === 'itinerary-city') navigate('itinerary/' + target.value, 'itinerary-city');

    if (target.id === 'day-variant') {
      // Following a link to another variant must not overwrite this preference.
      try { storage?.setItem(variantKey(selectedDate), target.value); } catch { /* Session only. */ }
      navigate('itinerary/' + itineraryCity + '/' + selectedDate + '/' + target.value, 'day-variant');
    }

    if (target.id === 'map-point') { currentMap.fullDay = target.value === 'route'; currentMap.index = Number(target.value) || 0; loadMap(); }
    if (target.id === 'import-file' && target.files[0]) {
      try {
        if (target.files[0].size > 1000000) throw new Error('size');
        const imported = core.parseChecklistImport(JSON.parse(await target.files[0].text()), tasks.map(task => task.id));
        previewChecklist(imported);
      } catch {
        toast('Файл не подходит. Выберите JSON этой поездки. Отметки не изменились.');
      }
      target.value = '';
    }
  });
  window.addEventListener('tabi:before-update', event => { if (store.hasPending()) { event.preventDefault(); toast('Обновление отложено: скачайте чеклист и откройте приложение заново.'); } });
  window.addEventListener('storage', event => {
    if (event.key === core.CHECKLIST_KEY || event.key?.startsWith(core.CHECKLIST_KEY + ':task:') || event.key === null) {
      state = store.read();
      if (activeView === 'overview' || activeView === 'tasks') render({ keepScroll: true });
      else if (activeView === 'itinerary') updateDayStatus(true);
      else progress();
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && (event.key.toLowerCase() === 'k' || event.code === 'KeyK')) { event.preventDefault(); showSearch(); }
    if (event.key==='Escape' && !$('dialog[open]') && (history.state?.tabiSheet || history.state?.tabiFull || history.state?.tabiMap)) {
      event.preventDefault();
      history.back();
    }
  });
  $$('dialog').forEach(node => node.addEventListener('click', event => {
    if (event.target !== node) return;
    const box = node.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dismiss(node);
  }));
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    currentMap = null;
    $('#place-dialog-content').replaceChildren();
  });
  window.addEventListener('offline', () => {
    updateTicketLinks();
    if (dialog.open && currentMap) loadMap();
    if (activeGuide) showPhotos(activeGuide.content);
  });
  window.addEventListener('online', () => {
    if (activeGuide) showPhotos(activeGuide.content);
    updateTicketLinks();
    if (dialog.open && currentMap?.directions) updateDirections();
    const actions = $('.google-actions', dialog);
    if (actions) {
      actions.hidden = false;
      $('a', actions).hidden = false;
    }
    const message = $('.offline-map-message', dialog);
    if (message) message.textContent = 'Связь восстановлена. Можно открыть карту Google.';
  });
  new MutationObserver(()=>{const status=$('#settings-offline-status');if(status)status.textContent=offlineStatus();}).observe($('#pwa-status'),{childList:true,subtree:true});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateDayStatus(); });
  setInterval(() => { if (!document.hidden) updateDayStatus(); }, 30000);
  window.addEventListener('resize', centerDate);
  window.addEventListener('hashchange', () => {
    if (nextParent?.to === location.hash) {
      history.replaceState({ tabiParent: nextParent }, '');
    }
    nextParent = null;
    for (const modal of $$('dialog[open]')) modal.close();
    dayMap = null;
    render({ focus: true });
    restoreLayers();
  });
  document.body.classList.add('app-ready');
  render();
  restoreLayers();
  // Give the program a frame before preparing search. Each stage also works on demand.
  const warmup = [prepareChapters, indexPlaces, indexGuide, prepareSearch];
  function scheduleSearch() {
    if (findResults || !warmup.length || document.hidden) return;
    const run = () => {
      if (findResults) return;
      const step = warmup.shift();
      step();
      scheduleSearch();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(run);
    else setTimeout(run, 80);
  }
  requestAnimationFrame(() => requestAnimationFrame(scheduleSearch));
}());
