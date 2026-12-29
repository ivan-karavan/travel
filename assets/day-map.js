(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory({});
  else root.DayMap = factory(root.TravelGuide?.mapCategories || {});
}(typeof globalThis === 'object' ? globalThis : this, function (sharedSymbols) {
  'use strict';
  const WIDTH = 360, HEIGHT = 420;
  const typeNames = {hotel:'Отель',station:'Станция / остановка',airport:'Аэропорт',temple:'Буддийский храм',shrine:'Святилище',garden:'Парк / сад',museum:'Музей',view:'Достопримечательность',shopping:'Магазины / рынок',food:'Еда'};
  const extraSymbols = {
    airport:'<path d="m3 13 7-3V4a2 2 0 0 1 4 0v6l7 3v3l-7-2v5l3 2H7l3-2v-5l-7 2Z"/>',
    food:'<path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18m11 0V3c-4 3-4 10 0 10"/>'
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const number = value => Number(value.toFixed(2));
  const plural = new Intl.PluralRules('ru');
  const stopLabel = count => count + ' ' + ({one:'остановка',few:'остановки',many:'остановок',other:'остановки'}[plural.select(count)]);

  function classify(point) {
    if (point.kind === 'station' && /\b(?:airport|KIX|HND|SVO|PVG|PKX)\b|аэропорт|Ханэда|Кансай|Дасин|Шереметьево|Пудун/i.test(point.name + ' ' + point.query)) return 'airport';
    const type = point.kind || point.type;
    return Object.hasOwn(typeNames, type) ? type : 'view';
  }
  function contains(city, point) {
    const [west,south,east,north] = city.bounds;
    return point.lng >= west && point.lng <= east && point.lat >= south && point.lat <= north;
  }
  function viewport(points) {
    const lngs = points.map(point => point.lng), lats = points.map(point => point.lat);
    const centerLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const cos = Math.cos(centerLat * Math.PI / 180);
    let spanLat = Math.max(.022, (Math.max(...lats) - Math.min(...lats)) * 1.4);
    let spanLng = Math.max(.022, (Math.max(...lngs) - Math.min(...lngs)) * 1.4);
    if (spanLng * cos / spanLat > WIDTH / HEIGHT) spanLat = spanLng * cos * HEIGHT / WIDTH;
    else spanLng = spanLat * WIDTH / HEIGHT / cos;
    return {west:centerLng-spanLng/2,east:centerLng+spanLng/2,south:centerLat-spanLat/2,north:centerLat+spanLat/2};
  }
  function project(view, lat, lng) {
    return {x:number((lng-view.west)/(view.east-view.west)*WIDTH),y:number((view.north-lat)/(view.north-view.south)*HEIGHT)};
  }
  // OSRM and the local street layers both use the encoded polyline format (E5).
  function decodePath(encoded) {
    const points = [];
    let i = 0, lat = 0, lng = 0;
    function delta() {
      let value = 0, shift = 0, part;
      do {
        part = encoded.charCodeAt(i++) - 63;
        if (!(part >= 0 && part <= 63) || shift > 30) throw new Error('Invalid map path');
        value |= (part & 31) << shift;
        shift += 5;
      } while (part & 32);
      return value & 1 ? ~(value >>> 1) : value >>> 1;
    }
    while (i < encoded.length) {
      lat += delta();
      lng += delta();
      points.push({lat:lat / 1e5, lng:lng / 1e5});
    }
    return points;
  }
  function placeMarkers(markers, spacing = 52, groupNearby = false, bounds = {left:32,top:32,right:WIDTH-32,bottom:HEIGHT-32}) {
    const {left,top,right,bottom} = bounds;
    const placed = [];
    for (const marker of markers) {
      const {x,y} = marker.anchor;
      const candidates = [{x:Math.max(left,Math.min(right,x)),y:Math.max(top,Math.min(bottom,y))}];
      // Find the nearest clear touch target. The dot stays on the actual coordinates.
      for (let r=spacing/2; r<=spacing*(groupNearby ? .75 : 3); r+=spacing/4) {
        for (let a=0;a<16;a++) {
          const dx = x + r * Math.cos(a*Math.PI/8), dy = y + r * Math.sin(a*Math.PI/8);
          if (dx>=left && dx<=right && dy>=top && dy<=bottom) candidates.push({x:dx,y:dy});
        }
      }
      if (!groupNearby) {
        for (let dx=32;dx<=WIDTH-32;dx+=spacing) for (let dy=32;dy<=HEIGHT-32;dy+=spacing) candidates.push({x:dx,y:dy});
      }
      const position = candidates.find(c => placed.every(p => Math.hypot(p.position.x-c.x,p.position.y-c.y)>=spacing-.01));
      if (!position && groupNearby) {
        const distance = pin=>Math.hypot(pin.anchor.x-x,pin.anchor.y-y);
        const closest = placed.reduce((a,b)=>distance(a)<distance(b)?a:b);
        (closest.nearby ??= []).push(marker);
        continue;
      }
      if (!position) throw new Error('Too many stops in one city map');
      marker.position = position;
      placed.push(marker);
    }
  }
  function buildModel(points, atlas) {
    if (!Array.isArray(points) || !points.length) return {panels:[],journey:[]};
    if (points.some(point => !Number.isFinite(point.lat) || !Number.isFinite(point.lng))) throw new Error('Invalid map coordinates');
    const cities = atlas.cities || [];
    const grouped = new Map(), journey = [];
    let previous;
    points.forEach((point,index) => {
      const city = cities.filter(city => contains(city,point)).sort((a,b) => (a.bounds[2]-a.bounds[0])*(a.bounds[3]-a.bounds[1])-(b.bounds[2]-b.bounds[0])*(b.bounds[3]-b.bounds[1]))[0] || {id:'unknown',name:'Остановки в пути',areas:[],features:[],sources:[]};
      const stop = {point,index,type:classify(point)};
      if (!grouped.has(city.id)) grouped.set(city.id,{city,stops:[]});
      grouped.get(city.id).stops.push(stop);
      if (journey.at(-1)?.id !== city.id) journey.push({id:city.id,name:city.name,via:previous?.type==='airport' && stop.type==='airport' ? 'Перелёт' : 'Переезд'});
      previous = stop;
    });
    const weights = {hotel:.6,station:.3,airport:.3,food:.5};
    const panels = [...grouped.values()].map(panel => {
      const extentPoints = panel.stops.map(stop => stop.point);
      if (panel.stops.length <= 2 && panel.stops.every(stop=>['station','airport'].includes(stop.type))) extentPoints.push(...(panel.city.areas || []));
      panel.viewport = viewport(extentPoints);
      const markers = new Map();
      panel.stops.forEach(stop => {
        const key = stop.point.lat.toFixed(5)+','+stop.point.lng.toFixed(5);
        if (!markers.has(key)) markers.set(key,{point:stop.point,type:stop.type,numbers:[],indices:[],optional:true,anchor:project(panel.viewport,stop.point.lat,stop.point.lng)});
        const marker = markers.get(key);
        marker.numbers.push(stop.index+1); marker.indices.push(stop.index);
        marker.optional = marker.optional && !!stop.point.optional;
      });
      panel.markers = [...markers.values()];
      placeMarkers(panel.markers);
      panel.score = panel.markers.reduce((sum,marker) => sum+(weights[marker.type] ?? 1),0);
      return panel;
    }).sort((a,b) => b.score-a.score || a.stops[0].index-b.stops[0].index);
    return {panels,journey};
  }
  function symbol(type) {
    const drawing = extraSymbols[type] || sharedSymbols[type]?.drawing || globalThis.PlannerIcons?.[type] || '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2"/>';
    return `<svg class="dm-symbol" data-map-symbol="${type}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`;
  }
  function geographicLayer(panel) {
    const features = panel.city.features || [];
    const projectPair = pair => project(panel.viewport,pair[0],pair[1]);
    const priorities = {terrain:0,water:1,park:2,river:3,road:4,rail:5};
    const paths = [...features].sort((a,b) => priorities[a.kind]-priorities[b.kind]).map(feature => {
      const points = feature.points.map(projectPair).map(point => point.x+','+point.y).join(' ');
      const polygon = ['terrain','water','park'].includes(feature.kind);
      return `<${polygon?'polygon':'polyline'} class="dm-feature dm-feature-${feature.kind}" points="${points}"/>`;
    }).join('');
    return `<g class="dm-overview">${paths}</g>`;
  }
  function markerDetails(marker) {
    const label = typeNames[marker.type]+(marker.optional?' · по желанию':'');
    const href = 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(marker.point.query);
    return `<div class="dm-selected-name">${symbol(marker.type)}<div><strong>${escape(marker.point.name)}</strong><span>№ ${marker.numbers.join(', ')} · ${label}</span></div></div><a class="dm-google-link" href="${escape(href)}" data-external-map target="_blank" rel="noopener noreferrer">Место в Google Maps ↗</a>`;
  }
  function transitLayer(panel,ids) {
    const routes = (ids || []).map(id=>panel.city.transit?.[id]).filter(Boolean);
    const names = [...new Set(routes.map(route=>route.label))];
    return {
      label:names.map(escape).join(' · '),
      paths:routes.map(route=>{
        const path = svgPath(panel.viewport,decodePath(route.geometry));
        return `<path class="dm-transit-line" d="${path}"><title>${escape(route.label)}</title></path>`;
      }).join('')
    };
  }
  function initialStop(panel, options) {
    const saved = panel.stops.find(stop => stop.index === options.selection?.index)?.index
      ?? options.selection?.[panel.city.id]
      ?? panel.stops.find(stop => stop.index === options.currentPoint)?.index;
    if (saved != null) return {index:saved};
    const walks = panelWalks(panel,options);
    if (walks.length && (panel.viewport.north-panel.viewport.south > .052 || panel.markers.length > 11)) {
      return {index:walks[0].stops[0], walk:true};
    }
    const first = panel.markers.find(marker=>marker.type==='hotel')
      || panel.markers.find(marker=>!['station','airport','food'].includes(marker.type)) || panel.markers[0];
    return {index:first.indices[0]};
  }

  function cityPanel(panel,options,visit) {
    const walks = panelWalks(panel,options);
    const transit = transitLayer(panel,options.transit);
    const alternate = options.alternateTransit && walks.some(walk=>walk.alternate)
      ? transitLayer(panel,options.alternateTransit) : null;
    const {index,walk} = initialStop(panel,options);
    const selected = panel.markers.find(marker=>marker.indices.includes(visit ?? index));
    const {reference} = options;
    const icon = options.icon || symbol;
    const id = (reference ? 'tg-' : 'itinerary-') + panel.city.id;
    const detailId = reference ? 'tg-point-detail' : 'map-visit';
    const views = `<div class="dm-views" role="group" aria-label="Обзор и прогулки">
      <button type="button" data-map-fit="all" aria-pressed="true">Все точки</button>
      ${walks.map((walk,i)=>`<button type="button" data-map-fit="${i}" aria-pressed="false">
        ${icon('walk')}<span>${escape(walk.name)}<small>${distanceLabel(walk.meters)}</small></span></button>`).join('')}
    </div>`;
    const zoom = `<button type="button" data-zoom="1" aria-label="Приблизить" title="Приблизить">+</button>
      <button type="button" data-zoom="-1" aria-label="Отдалить" title="Отдалить" disabled>−</button>`;
    const locate = `<button type="button" data-locate aria-label="Где я" title="Где я" aria-describedby="${id}-location">
      ${icon('locate')}${reference?'Где я':''}</button>`;
    return `<section class="dm-city-card" data-city="${escape(panel.city.id)}" data-map-city="${escape(panel.city.id)}" aria-label="${escape(panel.city.name)}">
      <div class="dm-frame" ${walk && (visit == null || visit===index)?'data-open-walk':''}>
        ${reference ? `<div class="dm-tools">${views}${zoom}</div>` : walks.length ? `
          <button type="button" class="dm-walk-picker" data-toggle-walks aria-expanded="false" aria-controls="map-walks">
            ${icon('walk')}<span>Прогулки</span>${icon('chevron')}
          </button>
          <div class="dm-paths" id="map-walks">
            <div class="dm-tools">${views}</div>
            ${walks.some(walk=>walk.alternate) ? `<label class="dm-choice"><input type="checkbox" data-walk-choice><span>${escape(options.choice)}</span></label>` : ''}
          </div>` : ''}
        <div class="dm-surface">
          <div class="dm-city-canvas day-route-map" tabindex="0" role="group" aria-label="${escape(panel.city.name)}. Стрелки сдвигают карту, плюс и минус меняют масштаб.">
            <svg class="dm-map" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(panel.city.name)} · ${walks.length ? 'Пешие маршруты и остановки' : 'Остановки'}">
              <g data-streets></g>
              ${geographicLayer(panel)}
              ${transit.paths ? `<g class="dm-transit"><g>${transit.paths}</g>${alternate ? `<g>${alternate.paths}</g>` : ''}</g>` : ''}
              ${walks.map((walk,i)=>`<g data-walk="${i}"><path class="dm-walk-border" d="${walk.path}"/><path class="dm-walk-line" d="${walk.path}"/></g>`).join('')}
            </svg>
            <svg class="dm-overlay" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true"></svg>
            ${transit.label ? `<span class="dm-transit-key"><span>${transit.label}</span>${alternate ? `<span>${alternate.label}</span>` : ''}</span>` : ''}
            <span class="dm-scale"></span>
            ${panel.markers.map(marker=>`<button type="button" class="dm-pin dm-type-${marker.type}${marker.optional?' dm-optional':''}" data-dm-point="${marker.indices[0]}" data-dm-visits="${marker.numbers.join(',')}" aria-label="${marker.numbers.join(', ')}. ${escape(marker.point.name)} · ${typeNames[marker.type]}" aria-pressed="${marker===selected}" aria-controls="${detailId}">${symbol(marker.type)}<span>${marker.numbers.join('/')}</span></button>`).join('')}
          </div>
          ${reference ? '' : `<div class="dm-float">
            <button type="button" data-action="day-map" aria-label="На весь экран" title="На весь экран">${icon('expand')}${icon('collapse')}</button>
            ${zoom}${locate}
            <button type="button" data-reset-view aria-label="Показать весь город" title="Показать весь город">${icon('reset')}</button>
          </div>`}
          <div class="dm-attribution">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
            ${reference ? `<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Исправить карту</a>${locate}` : ''}
          </div>
          <div id="${id}-location" class="dm-location-note" role="status"></div>
        </div>
      </div>
      ${reference ? `<div class="dm-selected tg-detail" id="${detailId}" aria-live="polite">${options.renderDetails(selected,panel)}</div>${sources(panel)}` : ''}
    </section>`;
  }

  function sources(panel) {
    return `<details class="dm-sources"><summary>Источники · ${escape(panel.city.name)}</summary><ul>${(panel.city.sources||[]).map(url=>`<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(new URL(url).hostname.replace(/^www\./,''))}</a></li>`).join('')}</ul></details>`;
  }
  function legend(model) {
    const usedTypes = new Set(model.panels.flatMap(panel=>panel.markers.map(marker=>marker.type)));
    return `<div class="dm-legend" role="group" aria-label="Обозначения на карте">
        ${Object.keys(typeNames).filter(type=>usedTypes.has(type)).map(type=>`<span class="dm-type-${type}">${symbol(type)}${typeNames[type]}</span>`).join('')}
      </div>
      <p>Номера идут по порядку остановок. Два номера у одного места означают, что вы вернётесь сюда. Нажмите метку с плюсом, чтобы рассмотреть соседние места.</p>
      <p>Сплошная линия показывает путь пешком, пунктир — местный транспорт. Междугородние переезды и перелёты есть в программе дня.</p>
      <p>Подробные улицы есть вблизи остановок. Карта не учитывает временные перекрытия. В парках и храмах следуйте указателям.</p>
      <p>Улицы и пути — <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> и <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener noreferrer">OSRM</a>. <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Сообщить об ошибке</a></p>
      ${model.panels.map(sources).join('')}`;
  }
  // Geometry is immutable for a day variant. Rendering and event handling share it.
  const models = new WeakMap();
  function getModel(points, atlas) {
    const cached = models.get(points);
    if (cached?.atlas === atlas) return cached.model;
    const model = buildModel(points, atlas);
    models.set(points, {atlas, model});
    return model;
  }
  function distanceLabel(meters) {
    return meters < 1000 ? Math.round(meters/10)*10 + ' м' : String(Math.round(meters/100)/10).replace('.',',') + ' км';
  }
  function svgPath(view, points) {
    return 'M' + points.map(p=>{
      const {x,y} = project(view,p.lat,p.lng);
      return x+','+y;
    }).join(' ');
  }
  const paths = new WeakMap();
  function panelWalks(panel, options) {
    if (!options.walks) return [];
    if (paths.get(panel)?.source === options.walks) return paths.get(panel).walks;
    function prepare(walk) {
      const points = decodePath(walk.geometry);
      return {...walk,points,path:svgPath(panel.viewport,points),alternate:walk.alternate && prepare(walk.alternate)};
    }
    const walks = options.walks.filter(walk=>panel.stops.some(s=>s.index===walk.stops[0])).map(prepare);
    paths.set(panel,{source:options.walks,walks});
    return walks;
  }
  function panelFor(model,index) {
    return model.panels.find(panel=>panel.stops.some(stop=>stop.index===index)) || model.panels[0];
  }
  function stopList(model,options) {
    const stops = model.panels.flatMap(panel=>panel.stops.map(stop=>({...stop,city:panel.city}))).sort((a,b)=>a.index-b.index);
    return `<ol class="map-index" id="day-stops" aria-label="Остановки по порядку">${stops.map(({index,point,type,city},i)=>{
      const cityHeading = model.panels.length>1 && city!==stops[i-1]?.city;
      const time = options.visitTime?.(index);
      return `<li data-city="${escape(city.id)}">
        ${cityHeading ? `<div class="dm-list-city">${escape(options.cityName?.(city) || city.name)}</div>` : ''}
        <button type="button" data-map-stop="${index}" aria-pressed="false" aria-controls="map-visit">
          <span class="dm-number">${index+1}</span><span>${escape(point.name)}${point.optional?'<small>По желанию</small>':''}</span>
          ${time ? `<time>${escape(time)}</time>` : symbol(type)}
        </button>
      </li>`;
    }).join('')}</ol>`;
  }
  function render(points,atlas,options = {}) {
    const model = getModel(points,atlas);
    if (!model.panels.length) return '';
    const panel = panelFor(model,options.selection?.index ?? options.currentPoint);
    if (options.reference) return `<div class="dm-atlas">${cityPanel(panel,options)}</div>`;
    const icon = options.icon || symbol;
    const cities = [...new Set(model.journey.map(leg=>leg.id))].map(id=>model.panels.find(p=>p.city.id===id).city);
    return `<div class="dm-atlas dm-day">
      <div class="dm-stage">
        ${cities.length>1 ? `<div class="dm-cities" role="group" aria-label="Город на карте">${cities.map(city=>
          `<button type="button" data-switch-city="${city.id}" data-city="${city.id}" aria-pressed="${city===panel.city}">${escape(options.cityName?.(city) || city.name)}</button>`).join('')}</div>` : ''}
        <div class="dm-city-slot">${cityPanel(panel,options)}</div>
      </div>
      <div class="dm-backdrop" aria-hidden="true"></div>
      <aside class="dm-sidebar" aria-label="Остановки дня">
        <div class="dm-actions">
          <button type="button" data-toggle-stops aria-controls="day-stops" aria-expanded="false">${icon('list')}Остановки <span>${points.length}</span></button>
          <button type="button" data-close-list aria-label="Закрыть список">${icon('close')}</button>
          <h3>${stopLabel(points.length)}</h3>
          ${options.directions ? `<button type="button" data-action="day-directions">${icon('route')}Как добраться</button>` : ''}
          <button type="button" data-action="map-info" aria-label="О карте" title="О карте">${icon('info')}</button>
        </div>
        <div class="dm-current">
          <div class="dm-stepper">
            <button type="button" data-visit="-1" aria-label="Предыдущая остановка" title="Предыдущая остановка">${icon('chevron')}</button>
            <button type="button" data-visit="1" aria-label="Следующая остановка" title="Следующая остановка">${icon('chevron')}</button>
          </div>
          <div class="dm-selected" id="map-visit" aria-live="polite" aria-atomic="true"></div>
        </div>
        ${stopList(model,options)}
      </aside>
    </div>`;
  }

  function swipeVisits(detail,step) {
    let start;
    detail.addEventListener('pointerdown',event=>{
      if (event.pointerType!=='touch' || !event.isPrimary || event.target.closest('button,a,summary')) return;
      start = {id:event.pointerId,x:event.clientX,y:event.clientY};
      detail.setPointerCapture(event.pointerId);
    });
    detail.addEventListener('pointerup',event=>{
      if (event.pointerId!==start?.id) return;
      const dx = event.clientX-start.x, dy = event.clientY-start.y;
      if (Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.5) step(-Math.sign(dx));
      start = null;
    });
    detail.addEventListener('lostpointercapture',()=>{ start=null; });
  }

  // A visit is a position in the day's list. A pin can represent several visits.
  function mount(root,points,atlas,options = {}) {
    const model = getModel(points,atlas);
    const selection = options.selection || {};
    let currentIndex;
    const street = window.StreetMap;
    let panel = panelFor(model,selection.index ?? options.currentPoint);
    let card = root.querySelector('[data-map-city]');
    if (!card) return;
    const detail = root.querySelector('.dm-selected');
    const list = root.querySelector('.map-index');
    const rows = Array.from(root.querySelectorAll('[data-map-stop]'));
    const controls = Array.from(root.querySelectorAll('[data-visit]'));
    const cities = Array.from(root.querySelectorAll('[data-switch-city]'));
    const pinAt = index=>Array.from(card.querySelectorAll('[data-dm-visits]'))
      .find(pin=>pin.dataset.dmVisits.split(',').includes(String(index+1)));

    function select(index,{initial=false,fromPin=false} = {}) {
      const marker = panel.markers.find(marker=>marker.indices.includes(index));
      if (!marker) return;
      if (fromPin && marker.indices.includes(currentIndex)) index = currentIndex;
      currentIndex = index;
      if (!initial) selection.index = selection[panel.city.id] = index;
      for (const pin of card.querySelectorAll('[data-dm-point]')) {
        pin.setAttribute('aria-pressed',String(Number(pin.dataset.dmPoint)===marker.indices[0]));
      }
      detail.innerHTML = options.renderDetails?.(marker,panel,index) ?? markerDetails(marker);
      detail.scrollTop = 0;
      if (list) {
        rows.forEach((row,i)=>row.setAttribute('aria-pressed',String(i===index)));
        controls.forEach(button=>button.disabled = !points[index+Number(button.dataset.visit)]);
        root.querySelector('.dm-sidebar').dataset.city = panel.city.id;
        options.onSelect?.(root);
        revealRow();
      }
    }
    function revealRow() {
      const row = rows[currentIndex];
      if (!list.clientHeight) return;
      const top = row.offsetTop, bottom = top + row.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop+list.clientHeight) list.scrollTop = bottom-list.clientHeight;
    }
    function attach() {
      street.mount(card,panel,panelWalks(panel,options),select);
      const start = initialStop(panel,options);
      select(start.index,{initial:true});
      if (selection.index==null && start.index===options.currentPoint) street.reveal(pinAt(start.index));
    }
    function visit(index,focus = false) {
      const next = panelFor(model,index);
      if (panel!==next) {
        panel = next;
        const slot = root.querySelector('.dm-city-slot');
        slot.innerHTML = cityPanel(panel,options,index);
        card = slot.firstElementChild;
        cities.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.switchCity===panel.city.id)));
        street.mount(card,panel,panelWalks(panel,options),select);
      }
      const pin = pinAt(index);
      if (!pin) return;
      street.reveal(pin);
      select(index);
      if (focus) pin.focus({preventScroll:true});
    }
    attach();
    if (options.reference) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function step(delta) {
      const index = currentIndex + delta;
      if (!points[index]) return;
      visit(index);
      if (!reduced.matches) detail.animate([
        {transform:'translateX('+delta*18+'px)',opacity:.55}, {transform:'translateX(0)',opacity:1}
      ],{duration:160,easing:'ease-out'});
    }
    swipeVisits(detail,step);
    list.addEventListener('keydown',event=>{
      if (!event.target.matches('[data-map-stop]')) return;
      const index = Number(event.target.dataset.mapStop);
      const keys = {ArrowDown:index+1,ArrowUp:index-1,Home:0,End:rows.length-1};
      if (!Object.hasOwn(keys,event.key)) return;
      event.preventDefault();
      rows[keys[event.key]]?.focus();
    });
    root.addEventListener('click',event=>{
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.visit) step(Number(button.dataset.visit));
      if (button.dataset.mapStop != null) {
        const close = root.dataset.sheet==='stops';
        if (close) options.closeList();
        else button.focus({preventScroll:true});
        visit(Number(button.dataset.mapStop),close);
      }
      if (button.dataset.switchCity && button.dataset.switchCity!==panel.city.id) {
        const next = model.panels.find(p=>p.city.id===button.dataset.switchCity);
        visit(initialStop(next,options).index);
      }
    });
    return {visit, revealRow, legend:()=>legend(model)};
  }
  return {buildModel,getModel,project,classify,render,mount,markerDetails,stopLabel,decodePath,placeMarkers,svgPath,distanceLabel,streets:{}};
}));
