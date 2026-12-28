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
    return Object.hasOwn(typeNames, point.kind) ? point.kind : 'view';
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
  function placeMarkers(markers) {
    const placed = [];
    for (const marker of markers) {
      const candidates = [{x:Math.max(32,Math.min(328,marker.anchor.x)),y:Math.max(32,Math.min(388,marker.anchor.y))}];
      for (let x=32;x<=328;x+=52) for (let y=32;y<=388;y+=52) candidates.push({x,y});
      candidates.sort((a,b) => Math.hypot(a.x-marker.anchor.x,a.y-marker.anchor.y)-Math.hypot(b.x-marker.anchor.x,b.y-marker.anchor.y));
      const position = candidates.find(candidate => placed.every(other => Math.hypot(other.x-candidate.x,other.y-candidate.y)>=52));
      if (!position) throw new Error('Too many stops in one city map');
      marker.position = position; placed.push(position);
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
  const inside = point => point.x>8 && point.x<WIDTH-8 && point.y>12 && point.y<HEIGHT-12;
  function geographicLayer(panel) {
    const features = panel.city.features || [];
    const projectPair = pair => project(panel.viewport,pair[0],pair[1]);
    const priorities = {terrain:0,water:1,park:2,river:3,road:4,rail:5};
    const paths = [...features].sort((a,b) => priorities[a.kind]-priorities[b.kind]).map(feature => {
      const points = feature.points.map(projectPair).map(point => point.x+','+point.y).join(' ');
      const polygon = ['terrain','water','park'].includes(feature.kind);
      return `<${polygon?'polygon':'polyline'} class="dm-feature dm-feature-${feature.kind}" points="${points}"/>`;
    }).join('');
    const labels = [];
    const positions = [];
    function label(name,position,kind) {
      if (!inside(position)) return;
      const width = Math.min(115,name.length*6);
      const candidates = [{x:position.x,y:position.y-18},{x:position.x,y:position.y+23},{x:position.x,y:position.y-40}];
      const placed = candidates.find(candidate => candidate.x-width/2>=4 && candidate.x+width/2<=WIDTH-4 && inside(candidate) && panel.markers.every(marker => Math.abs(marker.position.x-candidate.x)>width/2+20 || Math.abs(marker.position.y-candidate.y)>25) && positions.every(other => Math.abs(other.x-candidate.x)>(other.width+width)/2+5 || Math.abs(other.y-candidate.y)>18));
      if (!placed) return;
      positions.push({...placed,width});
      labels.push(`<text class="dm-${kind}-label" x="${number(placed.x)}" y="${number(placed.y)}">${escape(name)}</text>`);
    }
    for (const area of panel.city.areas || []) label(area.name,project(panel.viewport,area.lat,area.lng),'area');
    for (const feature of features) if (feature.label && !['road','rail'].includes(feature.kind)) label(feature.name,projectPair(feature.label),'water');
    return paths+labels.join('');
  }
  function markerDetails(marker) {
    const label = typeNames[marker.type]+(marker.optional?' · по желанию':'');
    const href = 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(marker.point.query);
    return `<div class="dm-selected-name">${symbol(marker.type)}<div><strong>${escape(marker.point.name)}</strong><span>№ ${marker.numbers.join(', ')} · ${label}</span></div></div><a class="dm-google-link" href="${escape(href)}" data-external-map target="_blank" rel="noopener noreferrer">Место в Google Maps ↗</a>`;
  }
  function cityPanel(panel,options) {
    const selected = panel.markers.find(marker=>marker.indices.includes(options.selection?.[panel.city.id])) || panel.markers.find(marker=>marker.type==='hotel') || panel.markers.find(marker=>!['station','airport','food'].includes(marker.type)) || panel.markers[0];
    const heading = options.compact && !options.multiple ? '' : `<div class="dm-city-heading"><h3>${escape(panel.city.name)}</h3><span>${stopLabel(panel.stops.length)}</span></div>`;
    const route = panel.stops.map(stop=>project(panel.viewport,stop.point.lat,stop.point.lng));
    const localSegments = [];
    for (let i=1;i<panel.stops.length;i++) if (panel.stops[i].index===panel.stops[i-1].index+1) localSegments.push(`<path class="dm-route-line" d="M${route[i-1].x} ${route[i-1].y}L${route[i].x} ${route[i].y}"/>`);
    const id = (options.idPrefix || 'dm-')+panel.city.id;
    const stops = options.compact ? `<ol class="map-index">${panel.stops.map(stop =>
      `<li><button type="button" data-map-stop="${stop.index}" aria-pressed="${selected.indices.includes(stop.index)}">
        <span>${stop.index+1}</span>${escape(stop.point.name)}</button></li>`).join('')}</ol>` : '';
    return `<section class="dm-city-card" data-city="${escape(panel.city.id)}" data-map-city="${escape(panel.city.id)}">${heading}
      <div class="dm-city-canvas day-route-map"><svg class="dm-map" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Карта ${escape(panel.city.name)} с районами и маршрутом"><defs><pattern id="${id}-grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none"/></pattern><clipPath id="${id}-clip"><rect width="360" height="420"/></clipPath></defs><rect class="dm-land" width="360" height="420"/><rect class="dm-grid" width="360" height="420" fill="url(#${id}-grid)"/><g clip-path="url(#${id}-clip)">${geographicLayer(panel)}${localSegments.join('')}${panel.markers.map(marker=>`<line class="dm-leader" x1="${marker.anchor.x}" y1="${marker.anchor.y}" x2="${marker.position.x}" y2="${marker.position.y}"/><circle class="dm-anchor" cx="${marker.anchor.x}" cy="${marker.anchor.y}" r="2.5"/>`).join('')}</g><g class="dm-compass" transform="translate(18 15)"><text x="0" y="1">С</text><path d="M0 8 4 20 0 17-4 20Z"/></g></svg>
      ${panel.markers.map(marker=>`<button type="button" class="dm-pin dm-type-${marker.type}${marker.optional?' dm-optional':''}" data-dm-point="${marker.indices[0]}" data-dm-visits="${marker.numbers.join(',')}" style="left:${marker.position.x/WIDTH*100}%;top:${marker.position.y/HEIGHT*100}%" aria-label="${marker.numbers.join(', ')}. ${escape(marker.point.name)} · ${typeNames[marker.type]}" aria-pressed="${marker===selected}" aria-controls="${id}-detail">${symbol(marker.type)}<span>${marker.numbers.join('/')}</span></button>`).join('')}</div>
      <div class="dm-selected" id="${id}-detail" aria-live="polite">${options.renderDetails?.(selected,panel) ?? markerDetails(selected)}</div>${stops}<details class="dm-sources"><summary>Источники · ${escape(panel.city.name)}</summary><ul>${(panel.city.sources||[]).map(url=>`<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(new URL(url).hostname.replace(/^www\./,''))}</a></li>`).join('')}</ul></details></section>`;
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
  function render(points,atlas,options = {}) {
    const model = getModel(points,atlas);
    const usedTypes = new Set(model.panels.flatMap(panel=>panel.markers.map(marker=>marker.type)));
    return `<div class="dm-atlas">${model.journey.length>1?`<div class="dm-journey" role="group" aria-label="Переезды между городами">${model.journey.map((leg,i)=>`${i?`<span class="dm-transfer">${leg.via==='Перелёт'?symbol('airport'):'→'}<small class="sr-only">${leg.via}</small></span>`:''}<span class="dm-journey-city" data-city="${escape(leg.id)}">${escape(leg.name)}</span>`).join('')}</div>`:''}${options.compact ? '' : '<p class="dm-hint">Номера обозначают порядок остановок.</p>'}${model.panels.map(panel=>cityPanel(panel,{...options,multiple:model.panels.length>1})).join('')}<div class="dm-legend" role="group" aria-label="Обозначения на карте">${Object.keys(typeNames).filter(type=>usedTypes.has(type)).map(type=>`<span class="dm-type-${type}">${symbol(type)}${typeNames[type]}</span>`).join('')}</div><p class="dm-caption">Номера и линия показывают порядок остановок. Схема не учитывает повороты улиц.</p></div>`;
  }
  const roots = new WeakMap();
  function mount(root,points,atlas,options = {}) {
    if (!root) return;
    const model = getModel(points,atlas);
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
    return {buildModel,getModel,project,classify,render,mount,stopLabel};
}));
