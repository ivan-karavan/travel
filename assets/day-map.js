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
  function placeMarkers(markers, spacing = 52, groupNearby = false) {
    const placed = [];
    for (const marker of markers) {
      const {x,y} = marker.anchor;
      const candidates = [{x:Math.max(32,Math.min(WIDTH-32,x)),y:Math.max(32,Math.min(HEIGHT-32,y))}];
      // Find the nearest clear touch target. The dot stays on the actual coordinates.
      for (let r=spacing/2; r<=spacing*(groupNearby ? .75 : 3); r+=spacing/4) {
        for (let a=0;a<16;a++) {
          const dx = x + r * Math.cos(a*Math.PI/8), dy = y + r * Math.sin(a*Math.PI/8);
          if (dx>=32 && dx<=WIDTH-32 && dy>=32 && dy<=HEIGHT-32) candidates.push({x:dx,y:dy});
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
    const drawing = extraSymbols[type] || sharedSymbols[type]?.drawing || '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2"/>';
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
  function cityPanel(panel,options) {
    const walks = panelWalks(panel,options);
    const transit = transitLayer(panel,options.transit);
    const alternate = options.alternateTransit && walks.some(walk=>walk.alternate)
      ? transitLayer(panel,options.alternateTransit) : null;
    const saved = options.selection?.[panel.city.id];
    const openWalk = options.compact && saved == null && walks.length && (panel.viewport.north-panel.viewport.south > .052 || panel.markers.length > 11);
    const index = openWalk ? walks[0].stops[0] : saved;
    const selected = panel.markers.find(marker=>marker.indices.includes(index)) || panel.markers.find(marker=>marker.type==='hotel') || panel.markers.find(marker=>!['station','airport','food'].includes(marker.type)) || panel.markers[0];
    const heading = options.reference || (options.compact && !options.multiple) ? '' : `<div class="dm-city-heading"><h3>${escape(panel.city.name)}</h3><span>${stopLabel(panel.stops.length)}</span></div>`;
    const tools = `<div class="dm-tools" role="group" aria-label="Масштаб и прогулки">
      <div class="dm-views">
        <button type="button" data-map-fit="all" aria-pressed="true">Все точки</button>
        ${walks.map((walk,i)=>`<button type="button" data-map-fit="${i}" aria-pressed="false">${escape(walk.name)} <small>${distanceLabel(walk.meters)}</small></button>`).join('')}
      </div>
      <button type="button" data-zoom="-1" aria-label="Отдалить" disabled>−</button>
      <button type="button" data-zoom="1" aria-label="Приблизить">+</button>
    </div>`;
    const id = (options.idPrefix || 'dm-')+panel.city.id;
    const detailId = options.reference ? 'tg-point-detail' : id+'-detail';
    const stops = options.compact ? `<button type="button" data-toggle-stops aria-expanded="false" aria-controls="${id}-stops">Остановки · ${panel.stops.length}</button><ol class="map-index" id="${id}-stops">${panel.stops.map(stop =>
      `<li><button type="button" data-map-stop="${stop.index}" aria-pressed="${selected.indices.includes(stop.index)}">
        <span>${stop.index+1}</span>${escape(stop.point.name)}</button></li>`).join('')}</ol>` : '';
    return `<section class="dm-city-card" data-city="${escape(panel.city.id)}" data-map-city="${escape(panel.city.id)}">${heading}
      <div class="dm-frame" ${openWalk?'data-open-walk':''}>
      ${tools}
      ${walks.some(walk=>walk.alternate) ? `<label class="dm-choice"><input type="checkbox" data-walk-choice>${escape(options.choice)}</label>` : ''}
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
      ${panel.markers.map(marker=>`<button type="button" class="dm-pin dm-type-${marker.type}${marker.optional?' dm-optional':''}" data-dm-point="${marker.indices[0]}" data-dm-visits="${marker.numbers.join(',')}" style="left:${marker.position.x/WIDTH*100}%;top:${marker.position.y/HEIGHT*100}%" aria-label="${marker.numbers.join(', ')}. ${escape(marker.point.name)} · ${typeNames[marker.type]}" aria-pressed="${marker===selected}" aria-controls="${detailId}">${symbol(marker.type)}<span>${marker.numbers.join('/')}</span></button>`).join('')}</div>
      <div class="dm-attribution">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
        <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Исправить карту</a>
        <button type="button" data-locate aria-describedby="${id}-location">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 0v4m0 16v4M0 12h4m16 0h4"/>
          </svg>Где я</button>
      </div>
      <div id="${id}-location" class="dm-location-note" role="status"></div>
      </div>
      <div class="dm-selected${options.reference?' tg-detail':''}" id="${detailId}" aria-live="polite">${options.renderDetails?.(selected,panel) ?? markerDetails(selected)}</div>${stops}<details class="dm-sources"><summary>Источники · ${escape(panel.city.name)}</summary><ul>${(panel.city.sources||[]).map(url=>`<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(new URL(url).hostname.replace(/^www\./,''))}</a></li>`).join('')}</ul></details></section>`;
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
  function render(points,atlas,options = {}) {
    const model = getModel(points,atlas);
    if (options.reference) return `<div class="dm-atlas">${cityPanel(model.panels[0],options)}</div>`;
    const usedTypes = new Set(model.panels.flatMap(panel=>panel.markers.map(marker=>marker.type)));
    const journey = model.journey.length>1 ? `<div class="dm-journey" role="group" aria-label="Переезды между городами">
      ${model.journey.map((leg,i)=>`${i?`<span class="dm-transfer">${leg.via==='Перелёт'?symbol('airport'):'→'}<small class="sr-only">${leg.via}</small></span>`:''}
        <span class="dm-journey-city" data-city="${escape(leg.id)}">${escape(leg.name)}</span>`).join('')}</div>` : '';
    return `<div class="dm-atlas">${journey}
      ${model.panels.map(panel=>cityPanel(panel,{...options,multiple:model.panels.length>1})).join('')}
      <div class="dm-legend" role="group" aria-label="Обозначения на карте">
        ${Object.keys(typeNames).filter(type=>usedTypes.has(type)).map(type=>`<span class="dm-type-${type}">${symbol(type)}${typeNames[type]}</span>`).join('')}
      </div>
      <p class="dm-caption">Номера показывают порядок остановок. Нажмите метку с плюсом, чтобы разделить близкие точки.
        Сплошная линия — пешком, пунктир — участки местного транспорта. Подробные улицы есть в районах остановок.
        Пути рассчитаны по данным <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
        и <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener noreferrer">OSRM</a>. На месте следуйте указателям и открытым проходам.</p>
    </div>`;
  }
  const roots = new WeakMap();
  function mount(root,points,atlas,options = {}) {
    if (!root) return;
    const model = getModel(points,atlas);
    for (const card of root.querySelectorAll('[data-map-city]')) {
      const panel = model.panels.find(p=>p.city.id===card.dataset.mapCity);
      window.StreetMap.mount(card,panel,panelWalks(panel,options));
    }
    if (roots.has(root)) {roots.set(root,{model,options});return;}
    roots.set(root,{model,options});
    root.addEventListener('click',event=>{
      const button = event.target.closest('[data-dm-point],[data-map-stop]');
      if (!button || !root.contains(button)) return;
      const panelNode = button.closest('[data-map-city]');
      const {model,options} = roots.get(root);
      const panel = model.panels.find(panel=>panel.city.id===panelNode.dataset.mapCity);
      const marker = panel.markers.find(marker=>marker.indices.includes(Number(button.dataset.dmPoint ?? button.dataset.mapStop)));
      panelNode.querySelectorAll('[data-dm-point],[data-map-stop]').forEach(node=>{
        const index = Number(node.dataset.dmPoint ?? node.dataset.mapStop);
        node.setAttribute('aria-pressed',String(marker.indices.includes(index)));
      });
      const selected = panelNode.querySelector('.dm-selected');
      selected.innerHTML = options.renderDetails?.(marker,panel) ?? markerDetails(marker);
      if (options.compact && matchMedia('(max-width:800px)').matches) {
        selected.scrollIntoView({block:'nearest'});
      }
      options.onSelect?.(marker,panel.city.id);
    });
  }
  return {buildModel,getModel,project,classify,render,mount,stopLabel,decodePath,placeMarkers,svgPath,distanceLabel,streets:{}};
}));
