(() => {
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

  function mountTokyo(root, atlas) {
    const {points, defaultPoint} = getReference().tokyo;
    const options = {
      reference:true,
      selection: {tokyo:points.findIndex(point=>point.id===defaultPoint)},
      renderDetails:marker=>pointDetail(marker.point)
    };
    root.innerHTML = window.DayMap.render(points,atlas,options);
    for (const pin of root.querySelectorAll('[data-dm-point]')) {
      const point = points[Number(pin.dataset.dmPoint)];
      pin.classList.add('tg-map-point');
      pin.dataset.tgPoint = point.id;
      pin.setAttribute('aria-label', point.name + ' · ' + categories[point.type].name);
    }
    window.DayMap.mount(root,points,atlas,options);
  }

  function photos(ids, group) {
    if (!ids?.length) return '';
    const sights = getReference().sights;
    return `<div class="sight-strip">${ids.slice(0,3).map((id, i) => {
      const name = escapeHtml(sights[id].name);
      const more = i === 2 && ids.length > 3 ? '+' + (ids.length-3) : '';
      return `<button type="button" class="sight-photo" id="photo-${group}-${i}" data-tip data-photos="${ids.join(' ')}"
        data-slide="${i}" aria-label="Фото · ${name}${more ? ' '+more : ''}" aria-haspopup="dialog" aria-controls="route-tip">
        <img src="assets/sights/${id}.webp" loading="lazy" decoding="async" alt="${name}">
        ${more ? `<span>${more}</span>` : ''}
      </button>`;
    }).join('')}</div>`;
  }

  // Only the centre photo is announced. Its neighbours fill the edges during a drag.
  function mountGallery(preview, ids, initial, onChange) {
    const track = preview.querySelector('.sight-track');
    const image = track.querySelector('img');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const shift = percent => `translate3d(${percent}%, 0, 0)`;
    let index = initial;
    let motion, drag;

    function select(delta) {
      index = (index + delta + ids.length) % ids.length;
      // CSS resolves relative variables against the stylesheet, unlike img.src.
      const url = offset => new URL('assets/sights/' + ids[(index + offset + ids.length) % ids.length] + '.webp', document.baseURI).href;
      const sight = getReference().sights[ids[index]];
      image.alt = sight.name;
      image.src = url(0);
      if (ids.length > 1) {
        track.style.setProperty('--prev-photo', `url("${url(-1)}")`);
        track.style.setProperty('--next-photo', `url("${url(1)}")`);
        preview.querySelector('.slide-position').textContent = (index + 1) + ' из ' + ids.length;
      }
      onChange(sight);
    }

    function move(delta, offset = 0) {
      if (ids.length < 2) return;
      drag = null;
      motion?.cancel();
      if (delta) select(delta);
      track.style.transform = '';
      // Rebase on the new centre without moving the pixels under the finger.
      const start = delta * 100 + offset;
      if (!start || reduced.matches || !track.animate) return;
      motion = track.animate([{ transform:shift(start) }, { transform:shift(0) }], {
        duration:delta ? 240 : 170, easing:'cubic-bezier(.2,.7,.25,1)'
      });
    }

    select(0);
    if (ids.length === 1) return move;
    preview.addEventListener('pointerdown', event => {
      if (drag) move(0, drag.offset);
      if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
      motion?.cancel();
      drag = { id:event.pointerId, x:event.clientX, y:event.clientY, width:track.clientWidth, offset:0 };
      preview.setPointerCapture(event.pointerId);
    });
    preview.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.horizontal) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        if (Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
        drag.horizontal = true;
      }
      drag.offset = Math.max(-100, Math.min(100, 100 * dx / drag.width));
      if (!reduced.matches) track.style.transform = shift(drag.offset);
    });
    preview.addEventListener('pointerup', event => {
      if (event.pointerId !== drag?.id) return;
      const offset = drag.offset;
      move(Math.abs(offset) >= 16 ? -Math.sign(offset) : 0, offset);
    });
    preview.addEventListener('lostpointercapture', event => {
      if (event.pointerId === drag?.id) move(0, drag.offset);
    });
    return move;
  }

  function pointDetail(point) {
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point.query)}`;
    return `<div class="tg-detail-title">${icon(point.type)}<h3>${escapeHtml(point.name)}</h3></div>
      <p class="tg-detail-location">${escapeHtml(point.where)}</p>
      ${point.sight ? photos([point.sight], 'tokyo-' + point.id) : ''}
      <p class="tg-detail-note">${escapeHtml(point.note)}</p>
      <a class="tg-detail-link" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener">На карте</a>`;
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
          <div class="tg-map"></div>
          <details class="guide-notes"><summary>О карте</summary><p>${escapeHtml(tokyo.intro)}</p><ul class="tg-legend" aria-label="Условные обозначения">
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
          <div class="tg-readings"><span class="tg-pronunciation">${escapeHtml(phrase.ru)}</span>
            <span class="tg-romaji" lang="ja-Latn">${escapeHtml(phrase.romaji)}</span></div>
          ${phrase.use ? `<p class="tg-usage">${escapeHtml(phrase.use)}</p>` : ''}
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
    const detail = guide.querySelector("#tg-point-detail");
    if (button.classList.contains("tg-index-point")) {
      const pin = [...guide.querySelectorAll('.tg-map-point')].find(node=>node.dataset.tgPoint===id);
      if (!pin) return;
      window.StreetMap.reveal(pin);
      pin.focus({preventScroll:true});
      pin.click();
      return;
    }
    guide.querySelectorAll(".tg-index-point").forEach(control => {
      control.setAttribute("aria-pressed", control.dataset.tgPoint === id);
    });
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

  function mount(atlas) {
    window.FoodGuide?.mount();
    const map = document.querySelector('.tg-map');
    if (map) mountTokyo(map,atlas);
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

  window.TravelGuide = {render, mount, photos, mountGallery, getReference, mapCategories:categories, sectionLabel:section=>tabs[resolveSection(section)]};
})();
