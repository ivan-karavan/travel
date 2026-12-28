(() => {
  const mapWidth = 336;
  const mapHeight = 360;
  const categories = {
    temple: {name: "Буддийский храм", drawing: '<path d="M3 9c4 0 7-2 9-5 2 3 5 5 9 5M5 10h14m-12 0v5m10-5v5M3 16h18m-15 0v4h12v-4"/>'},
    shrine: {name: "Святилище", drawing: '<path d="M3 5c5 3 13 3 18 0M5 9h14M5 12h14M7 8v12m10-12v12m-5-11v3"/>'},
    garden: {name: "Сад", drawing: '<path d="M20 4c0 11-3 15-9 15a6 6 0 0 1-6-6C5 7 11 4 20 4ZM4 21l10-10"/>'},
    museum: {name: "Музей", drawing: '<path d="m3 9 9-5 9 5H3Zm1 11h16M6 12v5m6-5v5m6-5v5"/>'},
    view: {name: "Видовая точка", drawing: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>'},
    shopping: {name: "Покупки", drawing: '<path d="M5 8h14l1 12H4L5 8Zm4 2V7a3 3 0 0 1 6 0v3"/>'},
    hotel: {name: "Гостиница из плана", drawing: '<path d="M3 18V7m0 8h18v3m-14-3v-4h11a3 3 0 0 1 3 3v1"/><circle cx="7" cy="8" r="2"/>'},
    station: {name: "Вокзал", drawing: '<path d="M7 18h10a2 2 0 0 0 2-2V7a3 3 0 0 0-3-3H8a3 3 0 0 0-3 3v9a2 2 0 0 0 2 2ZM5 11h14m-2 7 2 3m-12-3-2 3M8 15h1m6 0h1"/>'}
  };
  const tabs = {tokyo: "Районы Токио", phrases: "Разговорник", food: "Еда Японии"};
  const resolveSection = section => Object.hasOwn(tabs,section) ? section : 'tokyo';
  const escapedCharacters = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
  let reference;
  let mounted = false;

  function getReference() {
    if (reference) return reference;
    const source = document.getElementById("reference-data");
    if (!source) return null;
    try {
      reference = JSON.parse(source.textContent);
      return reference;
    } catch {
      return null;
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => escapedCharacters[character]);
  }

  function icon(type) {
    return `<span class="tg-symbol tg-symbol--${type}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${categories[type].drawing}</svg>
    </span>`;
  }

  function sourceLinks(sources) {
    return `<ul class="tg-sources" aria-label="Источники">
      ${sources.map(source => `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener">${escapeHtml(source.name)}</a></li>`).join("")}
    </ul>`;
  }

  function mapPoint(point, selected) {
    const position = `left:${point.x / mapWidth * 100}%;top:${point.y / mapHeight * 100}%`;
    const label = `${point.name}. ${categories[point.type].name}`;
    return `<button class="tg-map-point" type="button" style="${position}"
      data-tg-point="${escapeHtml(point.id)}" aria-label="${escapeHtml(label)}"
      aria-controls="tg-point-detail" aria-pressed="${point.id === selected}">${icon(point.type)}</button>`;
  }

  function tokyoMap(tokyo, selected) {
    return `<figure class="tg-figure">
      <div class="tg-map-frame">
        <svg class="tg-map" viewBox="0 0 ${mapWidth} ${mapHeight}" role="img" aria-labelledby="tg-map-title">
          <title id="tg-map-title">Схема районов Токио. Север вверху, Токийский залив на юго-востоке.</title>
          <defs>
            <pattern id="tg-map-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M24 0H0v24" fill="none" stroke="currentColor" stroke-opacity=".14"/>
            </pattern>
          </defs>
          <rect class="tg-map-land" width="${mapWidth}" height="${mapHeight}"/>
          <rect class="tg-map-grid" width="${mapWidth}" height="${mapHeight}" fill="url(#tg-map-grid)"/>
          <path class="tg-map-park" d="M40 130q19-7 33 0l17 14-9 16-28 3-13-14Z"/>
          <path class="tg-map-park" d="m40 170 27 3 12 17-11 20-26 1-13-15Z"/>
          <path class="tg-map-park" d="m174 73 19-9 13 12 1 16-17 13-13-14Z"/>
          <path class="tg-map-park" d="m153 161 17-3 10 15-2 21-23 13-15-13Z"/>
          <path class="tg-map-waterline" d="M280-6c8 19 13 39 5 51-6 11-14 17-11 31 2 11 14 22 13 35-1 18-13 25-13 38 0 24-10 26-24 43-12 15-9 31-13 45-3 10-10 17-14 34"/>
          <path class="tg-map-bay" d="M336 244l-18 2-9 13-20 1-11 13-24-1-12 14-22-9-17 4-11-8-21 7-15 18-10 2-17 30-20 30h227Z"/>
          <path class="tg-map-island" d="m255 313 13-13 21 5 4 16-16 13-17-5Zm43-37 16-6 14 9-6 15-20 1-4-10Z"/>
          <g class="tg-map-compass" transform="translate(24 27)">
            <text text-anchor="middle" y="-8">С</text>
            <path d="M0 0l6 19-6-4-6 4Z"/>
          </g>
          <text class="tg-water-label" x="262" y="156" transform="rotate(-70 262 156)">Сумида</text>
          <text class="tg-water-label" x="151" y="326">Токийский залив</text>
          ${tokyo.labels.map(label => `<text class="tg-map-label" x="${label.x}" y="${label.y}" text-anchor="${label.align}">${escapeHtml(label.text)}</text>`).join("")}
        </svg>
        ${tokyo.points.map(point => mapPoint(point, selected)).join("")}
      </div>
    </figure>`;
  }

  function pointDetail(point) {
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point.query)}`;
    return `<div class="tg-detail-title">${icon(point.type)}<h3>${escapeHtml(point.name)}</h3></div>
      <p class="tg-detail-location">${escapeHtml(point.where)}</p>
      <p class="tg-detail-note">${escapeHtml(point.note)}</p>
      <a class="tg-detail-link" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener">Показать на карте</a>`;
  }

  function districtIndex(regions, pointsById, selected) {
    return `<section class="tg-index" aria-labelledby="tg-index-title">
      <h3 id="tg-index-title">Районы и места</h3>
      ${regions.map(region => `<div class="tg-region">
        <h4>${escapeHtml(region.title)}</h4>
        <ul class="tg-districts">
          ${region.districts.map(district => `<li class="tg-district">
            <p>${escapeHtml(district.name)}</p>
            ${district.points.map(id => {
              const point = pointsById.get(id);
              return `<button type="button" class="tg-index-point" data-tg-point="${escapeHtml(id)}"
                aria-controls="tg-point-detail" aria-pressed="${id === selected}">
                ${icon(point.type)}<span>${escapeHtml(point.name)}</span>
              </button>`;
            }).join("")}
          </li>`).join("")}
        </ul>
      </div>`).join("")}
    </section>`;
  }

  function renderTokyo(tokyo) {
    const pointsById = new Map(tokyo.points.map(point => [point.id, point]));
    const selected = tokyo.defaultPoint;
    return `
      <div class="tg-tokyo-layout">
        <div class="tg-map-column">
          ${tokyoMap(tokyo, selected)}
          <div class="tg-detail" id="tg-point-detail" aria-live="polite" aria-atomic="true">${pointDetail(pointsById.get(selected))}</div>
          <details class="guide-notes"><summary>О схеме</summary><p>${escapeHtml(tokyo.intro)}</p><ul class="tg-legend" aria-label="Условные обозначения">
            ${Object.entries(categories).map(([type, category]) => `<li>${icon(type)}<span>${category.name}</span></li>`).join("")}
          </ul></details>
        </div>
        ${districtIndex(tokyo.regions, pointsById, selected)}
      </div>
      ${sourceLinks(tokyo.sources)}`;
  }

  function renderPhrases(phrases) {
    const firstGroup = phrases.groups[0].id;
    return `
      <div class="field-search">
        <input id="phrase-query" type="search" aria-label="Найти фразу" placeholder="Поиск по всем фразам" autocomplete="off">
      </div>
      <div class="tg-phrase-switch" role="group" aria-label="Ситуации" data-group="${firstGroup}">
        ${phrases.groups.map(group => `<button class="tg-phrase-toggle" type="button"
          data-tg-group="${escapeHtml(group.id)}" aria-controls="tg-phrases-${escapeHtml(group.id)}"
          aria-pressed="${group.id === firstGroup}">${escapeHtml(group.title)}</button>`).join("")}
      </div>
      <p class="tg-phrase-status" role="status" hidden></p>
      ${phrases.groups.map(group => `<ul class="tg-phrases" id="tg-phrases-${escapeHtml(group.id)}"
        aria-label="${escapeHtml(group.title)}"${group.id === firstGroup ? "" : " hidden"}>
        ${group.items.map(phrase => `<li class="tg-phrase" data-phrase-search="${escapeHtml(window.PlannerCore.normalizeSearch([phrase.meaning, phrase.ja, phrase.romaji, phrase.ru].join(' ')))}">
          <strong class="tg-meaning">${escapeHtml(phrase.meaning)}</strong>
          <button type="button" class="tg-show-phrase" data-show-phrase>
            <span class="sr-only">Показать крупно · ${escapeHtml(phrase.meaning)}</span>
            <span class="tg-japanese" lang="ja">${escapeHtml(phrase.ja)}</span>
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg>
          </button>
          <span class="tg-romaji" lang="ja-Latn">${escapeHtml(phrase.romaji)}</span>
          <span class="tg-pronunciation">${escapeHtml(phrase.ru)}</span>
          <p class="tg-usage">${escapeHtml(phrase.use)}</p>
        </li>`).join("")}
      </ul>`).join("")}
      <details class="guide-notes"><summary>Произношение</summary><p>${escapeHtml(phrases.intro)}</p></details>${sourceLinks(phrases.sources)}`;
  }

  function render(section = "tokyo", foodGuide, places) {
    const data = getReference();
    const current = resolveSection(section);
    let content = '<p class="tg-intro">Справочник недоступен.</p>';
    if (data) content = current === "tokyo" ? renderTokyo(data.tokyo) : current === "phrases" ? renderPhrases(data.phrases) : window.FoodGuide.render(foodGuide, places);
    return `<div class="tg-guide" data-tg-guide>
      ${content}
    </div>`;
  }

  function selectPoint(button, guide) {
    const id = button.dataset.tgPoint;
    const point = getReference().tokyo.points.find(item => item.id === id);
    const detail = guide.querySelector("#tg-point-detail");
    if (!point || !detail) return;
    if (button.getAttribute("aria-pressed") !== "true") {
      guide.querySelectorAll("[data-tg-point]").forEach(control => {
        control.setAttribute("aria-pressed", control.dataset.tgPoint === id);
      });
      detail.innerHTML = pointDetail(point);
    }
    const {top, bottom} = detail.getBoundingClientRect();
    if (bottom > window.innerHeight || top < 72) {
      detail.scrollIntoView({block: "center"});
    }
  }

  function filterPhrases(guide, group) {
    const input = guide.querySelector('#phrase-query');
    const choices = guide.querySelector('.tg-phrase-switch');
    if (group) {
      choices.dataset.group = group;
      input.value = '';
    }
    const words = window.PlannerCore.normalizeSearch(input.value).split(' ').filter(Boolean);
    let count = 0;
    for (const control of choices.querySelectorAll('[data-tg-group]')) {
      const active = control.dataset.tgGroup === choices.dataset.group;
      control.setAttribute('aria-pressed', String(active && !words.length));
      const list = document.getElementById(control.getAttribute('aria-controls'));
      let matches = 0;
      for (const phrase of list.children) {
        phrase.hidden = !words.every(word => phrase.dataset.phraseSearch.includes(word));
        if (!phrase.hidden) matches++;
      }
      list.hidden = words.length ? !matches : !active;
      count += matches;
    }
    const status = guide.querySelector('.tg-phrase-status');
    status.hidden = !words.length;
    status.textContent = count ? 'По всем темам · ' + count : 'Такой фразы нет. Попробуйте другое слово.';
  }

  function mount() {
    window.FoodGuide?.mount();
    if (mounted) return;
    mounted = true;
    document.addEventListener('input', event => {
      if (event.target.id === 'phrase-query') filterPhrases(event.target.closest('[data-tg-guide]'));
    });
    document.addEventListener("click", event => {
      const control = event.target.closest("[data-tg-point], [data-tg-group]");
      const guide = control?.closest("[data-tg-guide]");
      if (!guide) return;
      if (control.hasAttribute("data-tg-point")) selectPoint(control, guide);
      else filterPhrases(guide, control.dataset.tgGroup);
    });
  }

  window.TravelGuide = {render, mount, getReference, mapCategories:categories, sectionLabel:section=>tabs[resolveSection(section)]};
})();
